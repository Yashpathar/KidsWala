using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Dapper;
using KidsFashionRental.API.Common;
using KidsFashionRental.API.IService;
using KidsFashionRental.API.Model;
using Microsoft.Data.SqlClient;

namespace KidsFashionRental.API.Service;

public class WhatsAppService : IWhatsAppService
{
    private static bool _schemaReady;
    private static readonly object _schemaLock = new();

    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IWebHostEnvironment _env;

    public WhatsAppService(IHttpClientFactory httpClientFactory, IWebHostEnvironment env)
    {
        _httpClientFactory = httpClientFactory;
        _env = env;
        EnsureSchema();
    }

    private sealed class WhatsAppConfigEntity
    {
        public int ConfigID { get; set; }
        public int CompanyID { get; set; }
        public string Provider { get; set; } = "MetaCloud";
        public bool IsEnabled { get; set; }
        public string DefaultCountryCode { get; set; } = "91";
        public string? ApiBaseUrl { get; set; }
        public string? PhoneNumberId { get; set; }
        public string? InstanceId { get; set; }
        public string? AccessToken { get; set; }
        public string? FromNumber { get; set; }
        public string? PublicBaseUrl { get; set; }
        public DateTime? UpdatedDate { get; set; }
    }

    private static void EnsureSchema()
    {
        if (_schemaReady) return;
        lock (_schemaLock)
        {
            if (_schemaReady) return;
            using var conn = new SqlConnection(AppConfiguration.ConnectionString);
            conn.Open();
            using var cmd = conn.CreateCommand();
            cmd.CommandText = @"
IF OBJECT_ID('dbo.tblWhatsAppConfig', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.tblWhatsAppConfig (
        ConfigID INT IDENTITY(1,1) PRIMARY KEY,
        CompanyID INT NOT NULL DEFAULT 0,
        Provider NVARCHAR(40) NOT NULL DEFAULT 'MetaCloud',
        IsEnabled BIT NOT NULL DEFAULT 0,
        DefaultCountryCode NVARCHAR(10) NOT NULL DEFAULT '91',
        ApiBaseUrl NVARCHAR(300) NULL,
        PhoneNumberId NVARCHAR(120) NULL,
        InstanceId NVARCHAR(120) NULL,
        AccessToken NVARCHAR(1000) NULL,
        FromNumber NVARCHAR(60) NULL,
        PublicBaseUrl NVARCHAR(300) NULL,
        UpdatedBy NVARCHAR(100) NULL,
        UpdatedDate DATETIME NOT NULL DEFAULT GETDATE()
    );
    CREATE UNIQUE INDEX UX_tblWhatsAppConfig_CompanyID ON dbo.tblWhatsAppConfig (CompanyID);
END

IF OBJECT_ID('dbo.tblRoleRights', 'U') IS NOT NULL
BEGIN
    INSERT INTO dbo.tblRoleRights (RoleID, MenuKey, CanAccess, IsView, IsCreate, IsUpdate, IsDelete)
    SELECT R.RoleID, 'whatsappSettings', 1, 1, 1, 1, 1
    FROM dbo.tblRole R
    WHERE R.RoleID IN (1, 2)
      AND NOT EXISTS (
          SELECT 1 FROM dbo.tblRoleRights RR
          WHERE RR.RoleID = R.RoleID AND RR.MenuKey = 'whatsappSettings'
      );
END";
            cmd.ExecuteNonQuery();
            _schemaReady = true;
        }
    }

    private async Task<WhatsAppConfigEntity?> ResolveEffectiveConfigAsync(int? companyId)
    {
        await using var conn = new SqlConnection(AppConfiguration.ConnectionString);
        await conn.OpenAsync();
        const string sql = @"
SELECT TOP 1 *
FROM dbo.tblWhatsAppConfig
WHERE CompanyID = @CompanyID OR CompanyID = 0
ORDER BY CASE WHEN CompanyID = @CompanyID THEN 0 ELSE 1 END;";
        return await conn.QueryFirstOrDefaultAsync<WhatsAppConfigEntity>(sql, new { CompanyID = companyId ?? 0 });
    }

    private static bool HasRequiredCredentials(WhatsAppConfigEntity? cfg)
    {
        if (cfg == null || !cfg.IsEnabled) return false;
        var provider = (cfg.Provider ?? "").Trim().ToLowerInvariant();
        return provider switch
        {
            "metacloud" => !string.IsNullOrWhiteSpace(cfg.PhoneNumberId) && !string.IsNullOrWhiteSpace(cfg.AccessToken),
            "ultramsg" => !string.IsNullOrWhiteSpace(cfg.InstanceId) && !string.IsNullOrWhiteSpace(cfg.AccessToken),
            "wati" => !string.IsNullOrWhiteSpace(cfg.ApiBaseUrl) && !string.IsNullOrWhiteSpace(cfg.AccessToken),
            "twilio" => !string.IsNullOrWhiteSpace(cfg.InstanceId) && !string.IsNullOrWhiteSpace(cfg.AccessToken) && !string.IsNullOrWhiteSpace(cfg.FromNumber),
            _ => false
        };
    }

    private static string MaskSecret(string? token)
    {
        if (string.IsNullOrWhiteSpace(token)) return string.Empty;
        var t = token.Trim();
        if (t.Length <= 8) return new string('*', t.Length);
        return $"{t[..4]}****{t[^4..]}";
    }

    private static string FormatPhone(string rawPhone, string defaultCountryCode)
    {
        var digits = new string((rawPhone ?? string.Empty).Where(char.IsDigit).ToArray());
        var cc = new string((defaultCountryCode ?? "91").Where(char.IsDigit).ToArray());
        if (string.IsNullOrWhiteSpace(cc)) cc = "91";

        if (digits.Length == 11 && digits.StartsWith("0"))
            digits = digits[1..];
        if (digits.Length == 10)
            return cc + digits;
        return digits;
    }

    public async Task<ApiResult> GetStatusAsync(int? companyId)
    {
        var cfg = await ResolveEffectiveConfigAsync(companyId);
        var isConfigured = HasRequiredCredentials(cfg);
        return ApiResult.Ok("WhatsApp status fetched.", new
        {
            isConfigured,
            isEnabled = cfg?.IsEnabled ?? false,
            provider = cfg?.Provider ?? "MetaCloud"
        });
    }

    public async Task<ApiResult> GetConfigAsync(int? companyId)
    {
        var cid = companyId ?? 0;
        await using var conn = new SqlConnection(AppConfiguration.ConnectionString);
        await conn.OpenAsync();

        var cfg = await conn.QueryFirstOrDefaultAsync<WhatsAppConfigEntity>(
            "SELECT TOP 1 * FROM dbo.tblWhatsAppConfig WHERE CompanyID = @CompanyID",
            new { CompanyID = cid });

        cfg ??= new WhatsAppConfigEntity { CompanyID = cid, Provider = "MetaCloud", DefaultCountryCode = "91", IsEnabled = false };

        var dto = new WhatsAppConfigDto
        {
            ConfigID = cfg.ConfigID,
            CompanyID = cfg.CompanyID,
            Provider = cfg.Provider,
            IsEnabled = cfg.IsEnabled,
            DefaultCountryCode = string.IsNullOrWhiteSpace(cfg.DefaultCountryCode) ? "91" : cfg.DefaultCountryCode,
            ApiBaseUrl = cfg.ApiBaseUrl ?? string.Empty,
            PhoneNumberId = cfg.PhoneNumberId ?? string.Empty,
            InstanceId = cfg.InstanceId ?? string.Empty,
            FromNumber = cfg.FromNumber ?? string.Empty,
            PublicBaseUrl = cfg.PublicBaseUrl ?? string.Empty,
            HasAccessToken = !string.IsNullOrWhiteSpace(cfg.AccessToken),
            MaskedToken = MaskSecret(cfg.AccessToken),
            UpdatedDate = cfg.UpdatedDate
        };

        return ApiResult.Ok("WhatsApp configuration loaded.", dto);
    }

    public async Task<ApiResult> SaveConfigAsync(SaveWhatsAppConfigModel model, string updatedBy)
    {
        var cid = model.CompanyID ?? 0;
        var provider = string.IsNullOrWhiteSpace(model.Provider) ? "MetaCloud" : model.Provider.Trim();
        var cc = string.IsNullOrWhiteSpace(model.DefaultCountryCode) ? "91" : new string(model.DefaultCountryCode.Where(char.IsDigit).ToArray());
        if (string.IsNullOrWhiteSpace(cc)) cc = "91";

        await using var conn = new SqlConnection(AppConfiguration.ConnectionString);
        await conn.OpenAsync();

        var existing = await conn.QueryFirstOrDefaultAsync<WhatsAppConfigEntity>(
            "SELECT TOP 1 * FROM dbo.tblWhatsAppConfig WHERE CompanyID = @CompanyID",
            new { CompanyID = cid });

        var effectiveToken = !string.IsNullOrWhiteSpace(model.AccessToken)
            ? model.AccessToken.Trim()
            : existing?.AccessToken;

        if (existing == null)
        {
            const string insertSql = @"
INSERT INTO dbo.tblWhatsAppConfig
    (CompanyID, Provider, IsEnabled, DefaultCountryCode, ApiBaseUrl, PhoneNumberId, InstanceId, AccessToken, FromNumber, PublicBaseUrl, UpdatedBy, UpdatedDate)
VALUES
    (@CompanyID, @Provider, @IsEnabled, @DefaultCountryCode, @ApiBaseUrl, @PhoneNumberId, @InstanceId, @AccessToken, @FromNumber, @PublicBaseUrl, @UpdatedBy, GETDATE());";
            await conn.ExecuteAsync(insertSql, new
            {
                CompanyID = cid,
                Provider = provider,
                model.IsEnabled,
                DefaultCountryCode = cc,
                ApiBaseUrl = model.ApiBaseUrl?.Trim(),
                PhoneNumberId = model.PhoneNumberId?.Trim(),
                InstanceId = model.InstanceId?.Trim(),
                AccessToken = effectiveToken,
                FromNumber = model.FromNumber?.Trim(),
                PublicBaseUrl = model.PublicBaseUrl?.Trim(),
                UpdatedBy = updatedBy
            });
        }
        else
        {
            const string updateSql = @"
UPDATE dbo.tblWhatsAppConfig
SET Provider = @Provider,
    IsEnabled = @IsEnabled,
    DefaultCountryCode = @DefaultCountryCode,
    ApiBaseUrl = @ApiBaseUrl,
    PhoneNumberId = @PhoneNumberId,
    InstanceId = @InstanceId,
    AccessToken = @AccessToken,
    FromNumber = @FromNumber,
    PublicBaseUrl = @PublicBaseUrl,
    UpdatedBy = @UpdatedBy,
    UpdatedDate = GETDATE()
WHERE CompanyID = @CompanyID;";
            await conn.ExecuteAsync(updateSql, new
            {
                CompanyID = cid,
                Provider = provider,
                model.IsEnabled,
                DefaultCountryCode = cc,
                ApiBaseUrl = model.ApiBaseUrl?.Trim(),
                PhoneNumberId = model.PhoneNumberId?.Trim(),
                InstanceId = model.InstanceId?.Trim(),
                AccessToken = effectiveToken,
                FromNumber = model.FromNumber?.Trim(),
                PublicBaseUrl = model.PublicBaseUrl?.Trim(),
                UpdatedBy = updatedBy
            });
        }

        return await GetConfigAsync(cid);
    }

    public async Task<ApiResult> SendTestMessageAsync(TestWhatsAppModel model)
    {
        var cfg = await ResolveEffectiveConfigAsync(model.CompanyID);
        if (!HasRequiredCredentials(cfg))
            return ApiResult.Fail("WhatsApp API is not enabled or required credentials are missing. Please configure & save first.");

        var phone = FormatPhone(model.Phone, cfg!.DefaultCountryCode);
        if (phone.Length < 10)
            return ApiResult.Fail("Please enter a valid customer phone number (minimum 10 digits).");

        var text = string.IsNullOrWhiteSpace(model.Message)
            ? "Test message from Kids Fashion Rental WhatsApp API — connection verified!"
            : model.Message.Trim();

        try
        {
            var provider = cfg.Provider.Trim().ToLowerInvariant();
            return provider switch
            {
                "metacloud" => await SendMetaTextAsync(cfg, phone, text),
                "ultramsg" => await SendUltraMsgTextAsync(cfg, phone, text),
                "wati" => await SendWatiTextAsync(cfg, phone, text),
                "twilio" => await SendTwilioMessageAsync(cfg, phone, text, mediaUrl: null),
                _ => ApiResult.Fail($"Unsupported provider: {cfg.Provider}")
            };
        }
        catch (Exception ex)
        {
            return ApiResult.Fail($"WhatsApp test failed: {ex.Message}");
        }
    }

    public async Task<ApiResult> SendInvoicePdfAsync(SendWhatsAppInvoicePdfForm form, string sentBy)
    {
        if (form.PdfFile == null || form.PdfFile.Length == 0)
            return ApiResult.Fail("Invoice PDF file is missing.");

        var cfg = await ResolveEffectiveConfigAsync(form.CompanyId);
        if (!HasRequiredCredentials(cfg))
        {
            return ApiResult.Fail(
                "Official WhatsApp API is not configured yet. Go to System -> WhatsApp API to enter your Meta Cloud / UltraMsg / WATI / Twilio credentials.");
        }

        var phone = FormatPhone(form.Phone, cfg!.DefaultCountryCode);
        if (phone.Length < 10)
            return ApiResult.Fail("Please provide a valid 10-digit WhatsApp phone number.");

        var fileName = string.IsNullOrWhiteSpace(form.FileName) ? "Invoice.pdf" : Path.GetFileName(form.FileName.Trim());
        if (!fileName.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase))
            fileName += ".pdf";

        await using var ms = new MemoryStream();
        await form.PdfFile.CopyToAsync(ms);
        var pdfBytes = ms.ToArray();
        var caption = form.Caption ?? string.Empty;

        try
        {
            var provider = cfg.Provider.Trim().ToLowerInvariant();
            return provider switch
            {
                "metacloud" => await SendMetaDocumentAsync(cfg, phone, pdfBytes, fileName, caption),
                "ultramsg" => await SendUltraMsgDocumentAsync(cfg, phone, pdfBytes, fileName, caption),
                "wati" => await SendWatiDocumentAsync(cfg, phone, pdfBytes, fileName, caption),
                "twilio" => await SendTwilioDocumentAsync(cfg, phone, pdfBytes, fileName, caption),
                _ => ApiResult.Fail($"Unsupported provider: {cfg.Provider}")
            };
        }
        catch (Exception ex)
        {
            return ApiResult.Fail($"Failed to send WhatsApp PDF via {cfg.Provider}: {ex.Message}");
        }
    }

    private async Task<ApiResult> SendMetaTextAsync(WhatsAppConfigEntity cfg, string phone, string text)
    {
        var client = _httpClientFactory.CreateClient();
        var baseUrl = string.IsNullOrWhiteSpace(cfg.ApiBaseUrl) ? "https://graph.facebook.com/v21.0" : cfg.ApiBaseUrl.TrimEnd('/');
        var url = $"{baseUrl}/{cfg.PhoneNumberId}/messages";
        using var req = new HttpRequestMessage(HttpMethod.Post, url);
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", cfg.AccessToken);
        var payload = new
        {
            messaging_product = "whatsapp",
            recipient_type = "individual",
            to = phone,
            type = "text",
            text = new { body = text }
        };
        req.Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");
        var res = await client.SendAsync(req);
        var body = await res.Content.ReadAsStringAsync();
        return res.IsSuccessStatusCode
            ? ApiResult.Ok("Test message sent via Meta WhatsApp Cloud API.", body)
            : ApiResult.Fail($"Meta Cloud API error ({(int)res.StatusCode}): {ExtractErrorMessage(body)}");
    }

    private async Task<ApiResult> SendMetaDocumentAsync(WhatsAppConfigEntity cfg, string phone, byte[] pdfBytes, string fileName, string caption)
    {
        var client = _httpClientFactory.CreateClient();
        var baseUrl = string.IsNullOrWhiteSpace(cfg.ApiBaseUrl) ? "https://graph.facebook.com/v21.0" : cfg.ApiBaseUrl.TrimEnd('/');

        // 1. Upload PDF to Meta Graph Media endpoint
        var uploadUrl = $"{baseUrl}/{cfg.PhoneNumberId}/media";
        using var uploadForm = new MultipartFormDataContent();
        uploadForm.Add(new StringContent("whatsapp"), "messaging_product");
        uploadForm.Add(new StringContent("application/pdf"), "type");
        var fileContent = new ByteArrayContent(pdfBytes);
        fileContent.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
        uploadForm.Add(fileContent, "file", fileName);

        using var uploadReq = new HttpRequestMessage(HttpMethod.Post, uploadUrl);
        uploadReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", cfg.AccessToken);
        uploadReq.Content = uploadForm;
        var uploadRes = await client.SendAsync(uploadReq);
        var uploadBody = await uploadRes.Content.ReadAsStringAsync();
        if (!uploadRes.IsSuccessStatusCode)
            return ApiResult.Fail($"Meta Media Upload error ({(int)uploadRes.StatusCode}): {ExtractErrorMessage(uploadBody)}");

        string? mediaId = null;
        using (var doc = JsonDocument.Parse(uploadBody))
        {
            if (doc.RootElement.TryGetProperty("id", out var idEl))
                mediaId = idEl.GetString();
        }
        if (string.IsNullOrWhiteSpace(mediaId))
            return ApiResult.Fail("Meta Cloud API did not return a media id after PDF upload.");

        // 2. Send WhatsApp document message referencing the uploaded media id
        var msgUrl = $"{baseUrl}/{cfg.PhoneNumberId}/messages";
        using var msgReq = new HttpRequestMessage(HttpMethod.Post, msgUrl);
        msgReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", cfg.AccessToken);
        var payload = new
        {
            messaging_product = "whatsapp",
            recipient_type = "individual",
            to = phone,
            type = "document",
            document = new
            {
                id = mediaId,
                filename = fileName,
                caption = TruncateCaption(caption, 1024)
            }
        };
        msgReq.Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");
        var msgRes = await client.SendAsync(msgReq);
        var msgBody = await msgRes.Content.ReadAsStringAsync();
        return msgRes.IsSuccessStatusCode
            ? ApiResult.Ok($"Invoice PDF ({fileName}) sent via Meta WhatsApp Cloud API!", msgBody)
            : ApiResult.Fail($"Meta Send Document error ({(int)msgRes.StatusCode}): {ExtractErrorMessage(msgBody)}");
    }

    private async Task<ApiResult> SendUltraMsgTextAsync(WhatsAppConfigEntity cfg, string phone, string text)
    {
        var client = _httpClientFactory.CreateClient();
        var baseUrl = string.IsNullOrWhiteSpace(cfg.ApiBaseUrl) ? "https://api.ultramsg.com" : cfg.ApiBaseUrl.TrimEnd('/');
        var url = $"{baseUrl}/{cfg.InstanceId}/messages/chat";
        var res = await client.PostAsync(url, new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["token"] = cfg.AccessToken!,
            ["to"] = phone,
            ["body"] = text
        }));
        var body = await res.Content.ReadAsStringAsync();
        return res.IsSuccessStatusCode && !body.Contains("\"error\"", StringComparison.OrdinalIgnoreCase)
            ? ApiResult.Ok("Test message sent via UltraMsg.", body)
            : ApiResult.Fail($"UltraMsg error: {ExtractErrorMessage(body)}");
    }

    private async Task<ApiResult> SendUltraMsgDocumentAsync(WhatsAppConfigEntity cfg, string phone, byte[] pdfBytes, string fileName, string caption)
    {
        var client = _httpClientFactory.CreateClient();
        var baseUrl = string.IsNullOrWhiteSpace(cfg.ApiBaseUrl) ? "https://api.ultramsg.com" : cfg.ApiBaseUrl.TrimEnd('/');
        var url = $"{baseUrl}/{cfg.InstanceId}/messages/document";
        var res = await client.PostAsync(url, new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["token"] = cfg.AccessToken!,
            ["to"] = phone,
            ["filename"] = fileName,
            ["document"] = Convert.ToBase64String(pdfBytes),
            ["caption"] = TruncateCaption(caption, 1024)
        }));
        var body = await res.Content.ReadAsStringAsync();
        return res.IsSuccessStatusCode && !body.Contains("\"error\"", StringComparison.OrdinalIgnoreCase)
            ? ApiResult.Ok($"Invoice PDF ({fileName}) sent via UltraMsg!", body)
            : ApiResult.Fail($"UltraMsg PDF send error: {ExtractErrorMessage(body)}");
    }

    private async Task<ApiResult> SendWatiTextAsync(WhatsAppConfigEntity cfg, string phone, string text)
    {
        var client = _httpClientFactory.CreateClient();
        var baseUrl = cfg.ApiBaseUrl!.TrimEnd('/');
        var url = $"{baseUrl}/api/v1/sendSessionMessage/{phone}?messageText={Uri.EscapeDataString(text)}";
        using var req = new HttpRequestMessage(HttpMethod.Post, url);
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", cfg.AccessToken);
        var res = await client.SendAsync(req);
        var body = await res.Content.ReadAsStringAsync();
        return res.IsSuccessStatusCode
            ? ApiResult.Ok("Test message sent via WATI.", body)
            : ApiResult.Fail($"WATI error ({(int)res.StatusCode}): {ExtractErrorMessage(body)}");
    }

    private async Task<ApiResult> SendWatiDocumentAsync(WhatsAppConfigEntity cfg, string phone, byte[] pdfBytes, string fileName, string caption)
    {
        var client = _httpClientFactory.CreateClient();
        var baseUrl = cfg.ApiBaseUrl!.TrimEnd('/');
        var url = $"{baseUrl}/api/v1/sendSessionFile/{phone}?caption={Uri.EscapeDataString(TruncateCaption(caption, 1024))}";
        using var form = new MultipartFormDataContent();
        var fileContent = new ByteArrayContent(pdfBytes);
        fileContent.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
        form.Add(fileContent, "file", fileName);

        using var req = new HttpRequestMessage(HttpMethod.Post, url);
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", cfg.AccessToken);
        req.Content = form;
        var res = await client.SendAsync(req);
        var body = await res.Content.ReadAsStringAsync();
        return res.IsSuccessStatusCode
            ? ApiResult.Ok($"Invoice PDF ({fileName}) sent via WATI!", body)
            : ApiResult.Fail($"WATI PDF send error ({(int)res.StatusCode}): {ExtractErrorMessage(body)}");
    }

    private async Task<ApiResult> SendTwilioDocumentAsync(WhatsAppConfigEntity cfg, string phone, byte[] pdfBytes, string fileName, string caption)
    {
        if (string.IsNullOrWhiteSpace(cfg.PublicBaseUrl) || cfg.PublicBaseUrl.Contains("localhost", StringComparison.OrdinalIgnoreCase))
        {
            return ApiResult.Fail(
                "Twilio requires a public HTTPS PublicBaseUrl so Twilio servers can download the PDF MediaUrl. Configure PublicBaseUrl (e.g. your hosted domain or ngrok HTTPS URL) in WhatsApp API settings.");
        }

        var webRoot = _env.WebRootPath ?? Path.Combine(_env.ContentRootPath, "wwwroot");
        var dir = Path.Combine(webRoot, "uploads", "invoices");
        Directory.CreateDirectory(dir);
        var uniqueName = $"{Path.GetFileNameWithoutExtension(fileName)}_{DateTime.UtcNow:yyyyMMddHHmmss}.pdf";
        var fullPath = Path.Combine(dir, uniqueName);
        await File.WriteAllBytesAsync(fullPath, pdfBytes);

        var mediaUrl = $"{cfg.PublicBaseUrl.TrimEnd('/')}/uploads/invoices/{Uri.EscapeDataString(uniqueName)}";
        return await SendTwilioMessageAsync(cfg, phone, TruncateCaption(caption, 1600), mediaUrl);
    }

    private async Task<ApiResult> SendTwilioMessageAsync(WhatsAppConfigEntity cfg, string phone, string text, string? mediaUrl)
    {
        var client = _httpClientFactory.CreateClient();
        var sid = cfg.InstanceId!.Trim();
        var token = cfg.AccessToken!.Trim();
        var url = $"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json";

        var fromVal = cfg.FromNumber!.Trim();
        if (!fromVal.StartsWith("whatsapp:", StringComparison.OrdinalIgnoreCase))
            fromVal = "whatsapp:" + (fromVal.StartsWith("+") ? fromVal : "+" + fromVal);

        var toVal = "whatsapp:+" + phone.TrimStart('+');

        var formFields = new List<KeyValuePair<string, string>>
        {
            new("From", fromVal),
            new("To", toVal),
            new("Body", text)
        };
        if (!string.IsNullOrWhiteSpace(mediaUrl))
            formFields.Add(new("MediaUrl", mediaUrl));

        using var req = new HttpRequestMessage(HttpMethod.Post, url);
        var basicBytes = Encoding.ASCII.GetBytes($"{sid}:{token}");
        req.Headers.Authorization = new AuthenticationHeaderValue("Basic", Convert.ToBase64String(basicBytes));
        req.Content = new FormUrlEncodedContent(formFields);

        var res = await client.SendAsync(req);
        var body = await res.Content.ReadAsStringAsync();
        return res.IsSuccessStatusCode
            ? ApiResult.Ok(mediaUrl != null ? "Invoice PDF sent via Twilio WhatsApp!" : "Test message sent via Twilio WhatsApp!", body)
            : ApiResult.Fail($"Twilio error ({(int)res.StatusCode}): {ExtractErrorMessage(body)}");
    }

    private static string TruncateCaption(string? caption, int maxLen)
    {
        if (string.IsNullOrEmpty(caption)) return string.Empty;
        return caption.Length <= maxLen ? caption : caption[..(maxLen - 3)] + "...";
    }

    private static string ExtractErrorMessage(string raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return "Unknown gateway error.";
        try
        {
            using var doc = JsonDocument.Parse(raw);
            if (doc.RootElement.TryGetProperty("error", out var err))
            {
                if (err.ValueKind == JsonValueKind.Object && err.TryGetProperty("message", out var msg))
                    return msg.GetString() ?? raw;
                if (err.ValueKind == JsonValueKind.String)
                    return err.GetString() ?? raw;
            }
            if (doc.RootElement.TryGetProperty("message", out var topMsg))
                return topMsg.GetString() ?? raw;
        }
        catch
        {
            // Non-JSON payload
        }
        return raw.Length > 260 ? raw[..260] : raw;
    }
}
