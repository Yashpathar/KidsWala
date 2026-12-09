using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Text.Json;
using Dapper;
using KidsFashionRental.API.Common;
using KidsFashionRental.API.IService;
using Microsoft.Data.SqlClient;

namespace KidsFashionRental.API.Service;

public class SystemBackupService : ISystemBackupService
{
    private readonly IWebHostEnvironment _env;

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        WriteIndented = true,
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase
    };

    public SystemBackupService(IWebHostEnvironment env)
    {
        _env = env;
    }

    private string BackupsDirectory
    {
        get
        {
            var dir = Path.Combine(_env.ContentRootPath, "App_Data", "Backups");
            Directory.CreateDirectory(dir);
            return dir;
        }
    }

    private string UploadsDirectory =>
        Path.Combine(_env.WebRootPath ?? Path.Combine(_env.ContentRootPath, "wwwroot"), "uploads");

    public async Task<BackupSummaryModel> GetSummaryAsync(int? scopeCompanyId)
    {
        var summary = new BackupSummaryModel
        {
            ScopeLabel = scopeCompanyId is > 0 ? $"Company #{scopeCompanyId}" : "Full System (All Companies)"
        };

        await using (var conn = new SqlConnection(AppConfiguration.ConnectionString))
        {
            await conn.OpenAsync();
            summary.DatabaseName = conn.Database;

            var tables = await GetUserTablesAsync(conn);
            foreach (var (schema, tableName) in tables)
            {
                var columns = await GetTableColumnsAsync(conn, schema, tableName);
                var (whereSql, param) = BuildScopeFilter(columns, scopeCompanyId);
                var countSql = $"SELECT COUNT(*) FROM {QuoteIdent(schema)}.{QuoteIdent(tableName)}{whereSql}";
                try
                {
                    var count = await conn.ExecuteScalarAsync<int>(countSql, param);
                    summary.Tables.Add(new BackupTableStat { TableName = tableName, RowCount = count });
                    summary.TotalRows += count;
                }
                catch
                {
                    // Skip unreadable objects
                }
            }
            summary.TotalTables = summary.Tables.Count;
        }

        if (Directory.Exists(UploadsDirectory))
        {
            var files = Directory.GetFiles(UploadsDirectory, "*", SearchOption.AllDirectories);
            summary.MediaFileCount = files.Length;
            summary.MediaTotalBytes = files.Sum(f => new FileInfo(f).Length);
        }

        summary.Backups = ListExistingBackups();
        return summary;
    }

    public async Task<BackupFileInfoModel> CreateBackupAsync(bool includeMedia, string createdBy, int? scopeCompanyId)
    {
        var now = DateTime.Now;
        var fileName = $"RentRiwaaz_Backup_{now:yyyyMMdd_HHmmss}.zip";
        var zipPath = Path.Combine(BackupsDirectory, fileName);

        var sqlBuilder = new StringBuilder();
        var jsonTables = new Dictionary<string, object?>();
        var tableStats = new List<BackupTableStat>();
        int totalRows = 0;
        string databaseName = string.Empty;
        string scopeLabel = scopeCompanyId is > 0 ? $"Company #{scopeCompanyId}" : "Full System";

        await using (var conn = new SqlConnection(AppConfiguration.ConnectionString))
        {
            await conn.OpenAsync();
            databaseName = conn.Database;

            sqlBuilder.AppendLine("-- ==========================================================");
            sqlBuilder.AppendLine($"-- RentRiwaaz Data Backup");
            sqlBuilder.AppendLine($"-- Database : {databaseName}");
            sqlBuilder.AppendLine($"-- Scope    : {scopeLabel}");
            sqlBuilder.AppendLine($"-- Created  : {now:yyyy-MM-dd HH:mm:ss} by {createdBy}");
            sqlBuilder.AppendLine("-- ==========================================================");
            sqlBuilder.AppendLine();

            var tables = await GetUserTablesAsync(conn);
            foreach (var (schema, tableName) in tables)
            {
                var columns = await GetTableColumnsAsync(conn, schema, tableName);
                if (columns.Count == 0) continue;

                var (whereSql, param) = BuildScopeFilter(columns, scopeCompanyId);
                var colListSql = string.Join(", ", columns.Select(c => QuoteIdent(c.ColumnName)));
                var selectSql = $"SELECT {colListSql} FROM {QuoteIdent(schema)}.{QuoteIdent(tableName)}{whereSql}";

                List<IDictionary<string, object?>> rows;
                try
                {
                    var raw = await conn.QueryAsync(selectSql, param);
                    rows = raw.Select(r => (IDictionary<string, object?>)r).ToList();
                }
                catch
                {
                    continue;
                }

                tableStats.Add(new BackupTableStat { TableName = tableName, RowCount = rows.Count });
                totalRows += rows.Count;
                jsonTables[tableName] = rows;

                sqlBuilder.AppendLine($"-- Table: {schema}.{tableName} ({rows.Count} rows)");
                if (rows.Count == 0)
                {
                    sqlBuilder.AppendLine();
                    continue;
                }

                var hasIdentity = columns.Any(c => c.IsIdentity);
                var fullTable = $"{QuoteIdent(schema)}.{QuoteIdent(tableName)}";

                if (hasIdentity)
                {
                    sqlBuilder.AppendLine($"SET IDENTITY_INSERT {fullTable} ON;");
                }

                foreach (var row in rows)
                {
                    var values = columns.Select(c =>
                    {
                        row.TryGetValue(c.ColumnName, out var val);
                        return FormatSqlLiteral(val);
                    });
                    sqlBuilder.AppendLine($"INSERT INTO {fullTable} ({colListSql}) VALUES ({string.Join(", ", values)});");
                }

                if (hasIdentity)
                {
                    sqlBuilder.AppendLine($"SET IDENTITY_INSERT {fullTable} OFF;");
                }
                sqlBuilder.AppendLine();
            }
        }

        int mediaCount = 0;
        var manifest = new BackupFileInfoModel
        {
            FileName = fileName,
            CreatedAt = now,
            CreatedBy = createdBy,
            Scope = scopeLabel,
            TableCount = tableStats.Count,
            TotalRows = totalRows,
            IncludesMedia = includeMedia
        };

        await using (var fs = new FileStream(zipPath, FileMode.Create, FileAccess.Write, FileShare.None))
        using (var zip = new ZipArchive(fs, ZipArchiveMode.Create))
        {
            // 1. SQL Dump
            var sqlEntry = zip.CreateEntry("database-backup.sql", CompressionLevel.Optimal);
            await using (var writer = new StreamWriter(sqlEntry.Open(), new UTF8Encoding(false)))
            {
                await writer.WriteAsync(sqlBuilder.ToString());
            }

            // 2. JSON Snapshot
            var jsonEntry = zip.CreateEntry("database-backup.json", CompressionLevel.Optimal);
            await using (var stream = jsonEntry.Open())
            {
                var payload = new
                {
                    databaseName,
                    scope = scopeLabel,
                    createdAt = now,
                    createdBy,
                    tableCount = tableStats.Count,
                    totalRows,
                    tables = jsonTables
                };
                await JsonSerializer.SerializeAsync(stream, payload, JsonOptions);
            }

            // 3. Uploaded Images & Documents
            if (includeMedia && Directory.Exists(UploadsDirectory))
            {
                var files = Directory.GetFiles(UploadsDirectory, "*", SearchOption.AllDirectories);
                foreach (var file in files)
                {
                    var rel = Path.GetRelativePath(UploadsDirectory, file).Replace('\\', '/');
                    zip.CreateEntryFromFile(file, $"uploads/{rel}", CompressionLevel.Fastest);
                    mediaCount++;
                }
            }

            manifest.MediaFileCount = mediaCount;

            // 4. Backup Manifest
            var manifestEntry = zip.CreateEntry("backup-manifest.json", CompressionLevel.Optimal);
            await using (var stream = manifestEntry.Open())
            {
                await JsonSerializer.SerializeAsync(stream, manifest, JsonOptions);
            }
        }

        manifest.SizeBytes = new FileInfo(zipPath).Length;
        return manifest;
    }

    public async Task<(byte[] Bytes, string FileName)?> GetBackupFileAsync(string fileName)
    {
        var path = ResolveSafeBackupPath(fileName);
        if (path == null || !File.Exists(path)) return null;
        var bytes = await File.ReadAllBytesAsync(path);
        return (bytes, Path.GetFileName(path));
    }

    public bool DeleteBackupFile(string fileName)
    {
        var path = ResolveSafeBackupPath(fileName);
        if (path == null || !File.Exists(path)) return false;
        File.Delete(path);
        return true;
    }

    private string? ResolveSafeBackupPath(string fileName)
    {
        var safeName = Path.GetFileName(fileName ?? string.Empty);
        if (string.IsNullOrWhiteSpace(safeName) || !safeName.EndsWith(".zip", StringComparison.OrdinalIgnoreCase))
            return null;

        var root = Path.GetFullPath(BackupsDirectory);
        var full = Path.GetFullPath(Path.Combine(root, safeName));
        if (!full.StartsWith(root, StringComparison.OrdinalIgnoreCase))
            return null;

        return full;
    }

    private List<BackupFileInfoModel> ListExistingBackups()
    {
        var list = new List<BackupFileInfoModel>();
        if (!Directory.Exists(BackupsDirectory)) return list;

        var files = new DirectoryInfo(BackupsDirectory)
            .GetFiles("*.zip")
            .OrderByDescending(f => f.CreationTimeUtc);

        foreach (var fi in files)
        {
            var item = new BackupFileInfoModel
            {
                FileName = fi.Name,
                SizeBytes = fi.Length,
                CreatedAt = fi.LastWriteTime,
                CreatedBy = "System",
                Scope = "Full System"
            };

            try
            {
                using var zip = ZipFile.OpenRead(fi.FullName);
                var entry = zip.GetEntry("backup-manifest.json");
                if (entry != null)
                {
                    using var stream = entry.Open();
                    var meta = JsonSerializer.Deserialize<BackupFileInfoModel>(stream, JsonOptions);
                    if (meta != null)
                    {
                        item.CreatedAt = meta.CreatedAt != default ? meta.CreatedAt : fi.LastWriteTime;
                        item.CreatedBy = string.IsNullOrWhiteSpace(meta.CreatedBy) ? "System" : meta.CreatedBy;
                        item.Scope = string.IsNullOrWhiteSpace(meta.Scope) ? "Full System" : meta.Scope;
                        item.TableCount = meta.TableCount;
                        item.TotalRows = meta.TotalRows;
                        item.MediaFileCount = meta.MediaFileCount;
                        item.IncludesMedia = meta.IncludesMedia;
                    }
                }
            }
            catch
            {
                // Ignore corrupt manifest read; keep basic file metadata
            }

            list.Add(item);
        }

        return list;
    }

    private static async Task<List<(string Schema, string TableName)>> GetUserTablesAsync(SqlConnection conn)
    {
        const string sql = @"
            SELECT TABLE_SCHEMA, TABLE_NAME
            FROM INFORMATION_SCHEMA.TABLES
            WHERE TABLE_TYPE = 'BASE TABLE'
              AND TABLE_NAME NOT LIKE 'sys%'
              AND TABLE_NAME <> '__EFMigrationsHistory'
            ORDER BY TABLE_NAME";
        var rows = await conn.QueryAsync<(string TABLE_SCHEMA, string TABLE_NAME)>(sql);
        return rows.Select(r => (r.TABLE_SCHEMA, r.TABLE_NAME)).ToList();
    }

    private static async Task<List<ColumnMeta>> GetTableColumnsAsync(SqlConnection conn, string schema, string tableName)
    {
        const string sql = @"
            SELECT c.COLUMN_NAME AS ColumnName,
                   CAST(ISNULL(COLUMNPROPERTY(OBJECT_ID(QUOTENAME(c.TABLE_SCHEMA) + '.' + QUOTENAME(c.TABLE_NAME)), c.COLUMN_NAME, 'IsIdentity'), 0) AS BIT) AS IsIdentity
            FROM INFORMATION_SCHEMA.COLUMNS c
            WHERE c.TABLE_SCHEMA = @Schema AND c.TABLE_NAME = @TableName
            ORDER BY c.ORDINAL_POSITION";
        var rows = await conn.QueryAsync<ColumnMeta>(sql, new { Schema = schema, TableName = tableName });
        return rows.ToList();
    }

    private static (string WhereSql, object? Param) BuildScopeFilter(List<ColumnMeta> columns, int? scopeCompanyId)
    {
        if (scopeCompanyId is not > 0)
            return (string.Empty, null);

        var hasCompanyId = columns.Any(c => string.Equals(c.ColumnName, "CompanyID", StringComparison.OrdinalIgnoreCase));
        if (hasCompanyId)
            return (" WHERE [CompanyID] = @CompanyId", new { CompanyId = scopeCompanyId.Value });

        var hasBookingId = columns.Any(c => string.Equals(c.ColumnName, "BookingID", StringComparison.OrdinalIgnoreCase));
        if (hasBookingId)
            return (" WHERE [BookingID] IN (SELECT [BookingID] FROM [dbo].[tblBookings] WHERE [CompanyID] = @CompanyId)", new { CompanyId = scopeCompanyId.Value });

        return (string.Empty, null);
    }

    private static string QuoteIdent(string ident) => $"[{ident.Replace("]", "]]")}]";

    private static string FormatSqlLiteral(object? value)
    {
        if (value == null || value == DBNull.Value) return "NULL";

        return value switch
        {
            bool b => b ? "1" : "0",
            byte or sbyte or short or ushort or int or uint or long or ulong or float or double or decimal
                => Convert.ToString(value, CultureInfo.InvariantCulture) ?? "0",
            DateTime dt => $"'{dt:yyyy-MM-ddTHH:mm:ss.fff}'",
            DateTimeOffset dto => $"'{dto:yyyy-MM-ddTHH:mm:ss.fffzzz}'",
            Guid g => $"'{g}'",
            byte[] bytes => "0x" + Convert.ToHexString(bytes),
            _ => $"N'{value.ToString()!.Replace("'", "''")}'"
        };
    }

    private sealed class ColumnMeta
    {
        public string ColumnName { get; set; } = string.Empty;
        public bool IsIdentity { get; set; }
    }
}
