using KidsFashionRental.API.Common;

namespace KidsFashionRental.API.IRepository;

public interface INotificationRepository
{
    Task<ApiResult> GetAsync(int? companyId, int? userId, int top, bool onlyToday = true, bool onlyUnseen = true);
    Task<ApiResult> MarkReadAsync(int notificationId);
    Task<ApiResult> SetSeenStatusAsync(int notificationId, bool isSeen);
    Task<ApiResult> MarkAllReadAsync(int? companyId, int? userId, bool onlyToday = true);
}
