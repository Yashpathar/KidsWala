using Microsoft.AspNetCore.Http;

namespace KidsFashionRental.API.Model;

public class WhatsAppConfigDto
{
    public int ConfigID { get; set; }
    public int CompanyID { get; set; }
    public string Provider { get; set; } = "MetaCloud"; // MetaCloud | UltraMsg | WATI | Twilio
    public bool IsEnabled { get; set; }
    public string DefaultCountryCode { get; set; } = "91";
    public string ApiBaseUrl { get; set; } = string.Empty;
    public string PhoneNumberId { get; set; } = string.Empty;
    public string InstanceId { get; set; } = string.Empty;
    public string FromNumber { get; set; } = string.Empty;
    public string PublicBaseUrl { get; set; } = string.Empty;
    public bool HasAccessToken { get; set; }
    public string MaskedToken { get; set; } = string.Empty;
    public DateTime? UpdatedDate { get; set; }
}

public class SaveWhatsAppConfigModel
{
    public int? CompanyID { get; set; }
    public string Provider { get; set; } = "MetaCloud";
    public bool IsEnabled { get; set; } = true;
    public string DefaultCountryCode { get; set; } = "91";
    public string? ApiBaseUrl { get; set; }
    public string? PhoneNumberId { get; set; }
    public string? InstanceId { get; set; }
    public string? AccessToken { get; set; }
    public string? FromNumber { get; set; }
    public string? PublicBaseUrl { get; set; }
}

public class TestWhatsAppModel
{
    public int? CompanyID { get; set; }
    public string Phone { get; set; } = string.Empty;
    public string? Message { get; set; }
}

public class SendWhatsAppInvoicePdfForm
{
    public int? BookingId { get; set; }
    public int? CompanyId { get; set; }
    public string Phone { get; set; } = string.Empty;
    public string? Caption { get; set; }
    public string? FileName { get; set; }
    public IFormFile? PdfFile { get; set; }
}
