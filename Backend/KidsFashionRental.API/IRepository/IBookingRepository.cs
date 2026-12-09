using KidsFashionRental.API.Common;
using KidsFashionRental.API.Model;

namespace KidsFashionRental.API.IRepository;

public interface IBookingRepository
{
    Task<ApiResult> GetAllAsync(ReportFilterModel filter);
    Task<ApiResult> GetByIdAsync(BookingByIdModel model);
    Task<ApiResult> GetByBillNoAsync(string billNo, ReportFilterModel filter);
    Task<ApiResult> GetBillSuggestionsAsync(string? query, ReportFilterModel filter);
    Task<ApiResult> CreateAsync(BookingCreateModel model);
    Task<ApiResult> UpdateAsync(BookingUpdateModel model);
    Task<ApiResult> DeleteAsync(BookingByIdModel model);
    Task<ApiResult> ProcessReturnAsync(ReturnProcessModel model);
    Task<ApiResult> UpdateDamageImageAsync(DamagePicUpdateModel model);
    Task<ApiResult> CheckAvailabilityAsync(AvailabilityRequestModel model);
    Task<ApiResult> GetProductStatusByCodeAsync(string code, DateTime? deliveryDate = null, DateTime? returnDate = null);
    Task<ApiResult> GetNextBookingNoAsync();
    Task<ApiResult> AddPaymentAsync(PaymentCreateModel model);
}
