namespace KidsFashionRental.API.IService;

public class BackupTableStat
{
    public string TableName { get; set; } = string.Empty;
    public int RowCount { get; set; }
}

public class BackupFileInfoModel
{
    public string FileName { get; set; } = string.Empty;
    public long SizeBytes { get; set; }
    public DateTime CreatedAt { get; set; }
    public string CreatedBy { get; set; } = string.Empty;
    public string Scope { get; set; } = string.Empty;
    public int TableCount { get; set; }
    public int TotalRows { get; set; }
    public int MediaFileCount { get; set; }
    public bool IncludesMedia { get; set; }
}

public class BackupSummaryModel
{
    public string DatabaseName { get; set; } = string.Empty;
    public string ScopeLabel { get; set; } = string.Empty;
    public int TotalTables { get; set; }
    public int TotalRows { get; set; }
    public int MediaFileCount { get; set; }
    public long MediaTotalBytes { get; set; }
    public List<BackupTableStat> Tables { get; set; } = new();
    public List<BackupFileInfoModel> Backups { get; set; } = new();
}

public interface ISystemBackupService
{
    Task<BackupSummaryModel> GetSummaryAsync(int? scopeCompanyId);
    Task<BackupFileInfoModel> CreateBackupAsync(bool includeMedia, string createdBy, int? scopeCompanyId);
    Task<(byte[] Bytes, string FileName)?> GetBackupFileAsync(string fileName);
    bool DeleteBackupFile(string fileName);
}
