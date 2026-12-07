using Dapper;
using KidsFashionRental.API.Common;
using KidsFashionRental.API.IRepository;
using KidsFashionRental.API.Model;
using Microsoft.Data.SqlClient;

namespace KidsFashionRental.API.Repository;

public class NotificationRepository : INotificationRepository
{
    private static bool _dbInitialized = false;
    private static readonly object _dbLock = new();

    public NotificationRepository()
    {
        EnsureDbInitialized();
    }

    private void EnsureDbInitialized()
    {
        if (_dbInitialized) return;
        lock (_dbLock)
        {
            if (_dbInitialized) return;
            try
            {
                using var conn = new SqlConnection(AppConfiguration.ConnectionString);
                conn.Open();

                using (var cmd = conn.CreateCommand())
                {
                    cmd.CommandText = @"
CREATE OR ALTER PROCEDURE SP_GetNotifications
    @CompanyID INT = NULL,
    @UserID INT = NULL,
    @TopN INT = 20,
    @OnlyToday BIT = 1,
    @OnlyUnseen BIT = 1
AS
BEGIN
    SET NOCOUNT ON;
    SELECT TOP (@TopN)
           NotificationID,
           Title,
           Message,
           NotificationType,
           ReferenceID,
           ISNULL(IsRead, 0) AS IsRead,
           CreatedDate
    FROM tblNotifications
    WHERE ISNULL(IsDeleted, 0) = 0
      AND (@CompanyID IS NULL OR @CompanyID = 0 OR CompanyID = @CompanyID)
      AND (@UserID IS NULL OR @UserID = 0 OR UserID IS NULL OR UserID = @UserID)
      AND (@OnlyToday = 0 OR CAST(CreatedDate AS DATE) = CAST(GETDATE() AS DATE))
      AND (@OnlyUnseen = 0 OR ISNULL(IsRead, 0) = 0)
    ORDER BY CreatedDate DESC;
END";
                    cmd.ExecuteNonQuery();
                }

                using (var cmd = conn.CreateCommand())
                {
                    cmd.CommandText = @"
CREATE OR ALTER PROCEDURE SP_MarkNotificationRead
    @NotificationID INT
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE tblNotifications SET IsRead = 1 WHERE NotificationID = @NotificationID;
    SELECT 1 AS Success, 'Marked as seen' AS Message;
END";
                    cmd.ExecuteNonQuery();
                }

                using (var cmd = conn.CreateCommand())
                {
                    cmd.CommandText = @"
CREATE OR ALTER PROCEDURE SP_SetNotificationSeenStatus
    @NotificationID INT,
    @IsSeen BIT = 1
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE tblNotifications SET IsRead = @IsSeen WHERE NotificationID = @NotificationID;
    SELECT 1 AS Success,
           CASE WHEN @IsSeen = 1 THEN 'Marked as seen' ELSE 'Marked as not seen' END AS Message;
END";
                    cmd.ExecuteNonQuery();
                }

                using (var cmd = conn.CreateCommand())
                {
                    cmd.CommandText = @"
CREATE OR ALTER PROCEDURE SP_MarkAllNotificationsRead
    @CompanyID INT = NULL,
    @UserID INT = NULL,
    @OnlyToday BIT = 1
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE tblNotifications
    SET IsRead = 1
    WHERE ISNULL(IsDeleted, 0) = 0
      AND ISNULL(IsRead, 0) = 0
      AND (@CompanyID IS NULL OR @CompanyID = 0 OR CompanyID = @CompanyID)
      AND (@UserID IS NULL OR @UserID = 0 OR UserID IS NULL OR UserID = @UserID)
      AND (@OnlyToday = 0 OR CAST(CreatedDate AS DATE) = CAST(GETDATE() AS DATE));
    SELECT 1 AS Success, 'All notifications marked as seen' AS Message;
END";
                    cmd.ExecuteNonQuery();
                }

                _dbInitialized = true;
            }
            catch
            {
                // Silently bypass if DB is temporarily unreachable at startup
            }
        }
    }

    public Task<ApiResult> GetAsync(int? companyId, int? userId, int top, bool onlyToday = true, bool onlyUnseen = true)
    {
        EnsureDbInitialized();
        var p = new DynamicParameters();
        p.Add("CompanyID", companyId);
        p.Add("UserID", userId);
        p.Add("TopN", top);
        p.Add("OnlyToday", onlyToday);
        p.Add("OnlyUnseen", onlyUnseen);
        return RepositoryHelper.QueryListAsync<NotificationModel>("SP_GetNotifications", p);
    }

    public async Task<ApiResult> MarkReadAsync(int notificationId)
    {
        EnsureDbInitialized();
        var result = new ApiResult();
        try
        {
            var p = new DynamicParameters();
            p.Add("NotificationID", notificationId);
            var response = await BaseDataProvider.QuerySingleAsync<SpResponse>("SP_MarkNotificationRead", p);
            result.Success = response?.Success == 1;
            result.Message = response?.Message ?? "Failed";
        }
        catch (Exception ex) { result.Message = ex.Message; }
        return result;
    }

    public async Task<ApiResult> SetSeenStatusAsync(int notificationId, bool isSeen)
    {
        EnsureDbInitialized();
        var result = new ApiResult();
        try
        {
            var p = new DynamicParameters();
            p.Add("NotificationID", notificationId);
            p.Add("IsSeen", isSeen);
            var response = await BaseDataProvider.QuerySingleAsync<SpResponse>("SP_SetNotificationSeenStatus", p);
            result.Success = response?.Success == 1;
            result.Message = response?.Message ?? "Failed";
        }
        catch (Exception ex) { result.Message = ex.Message; }
        return result;
    }

    public async Task<ApiResult> MarkAllReadAsync(int? companyId, int? userId, bool onlyToday = true)
    {
        EnsureDbInitialized();
        var result = new ApiResult();
        try
        {
            var p = new DynamicParameters();
            p.Add("CompanyID", companyId);
            p.Add("UserID", userId);
            p.Add("OnlyToday", onlyToday);
            var response = await BaseDataProvider.QuerySingleAsync<SpResponse>("SP_MarkAllNotificationsRead", p);
            result.Success = response?.Success == 1;
            result.Message = response?.Message ?? "Failed";
        }
        catch (Exception ex) { result.Message = ex.Message; }
        return result;
    }
}
