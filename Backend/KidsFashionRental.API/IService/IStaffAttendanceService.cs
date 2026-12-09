using KidsFashionRental.API.Common;
using KidsFashionRental.API.Model;

namespace KidsFashionRental.API.IService;

public interface IStaffAttendanceService
{
    Task<ApiResult> GetMyStatusAsync(int userId);
    Task<ApiResult> PunchInAsync(int userId, int? companyId, int? branchId, string? notes);
    Task<ApiResult> PunchOutAsync(int userId, string? notes);
    Task<ApiResult> GetListAsync(int? companyId, int? branchId, int? filterUserId, DateTime? fromDate, DateTime? toDate);
}
