using KidsFashionRental.API.Common;
using KidsFashionRental.API.Model;

namespace KidsFashionRental.API.IService;

public interface IWhatsAppService
{
    Task<ApiResult> GetStatusAsync(int? companyId);
    Task<ApiResult> GetConfigAsync(int? companyId);
    Task<ApiResult> SaveConfigAsync(SaveWhatsAppConfigModel model, string updatedBy);
    Task<ApiResult> SendTestMessageAsync(TestWhatsAppModel model);
    Task<ApiResult> SendInvoicePdfAsync(SendWhatsAppInvoicePdfForm form, string sentBy);
}
