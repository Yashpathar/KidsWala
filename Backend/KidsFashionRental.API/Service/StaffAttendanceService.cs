using Dapper;
using KidsFashionRental.API.Common;
using KidsFashionRental.API.IService;
using KidsFashionRental.API.Model;
using Microsoft.Data.SqlClient;

namespace KidsFashionRental.API.Service;

public class StaffAttendanceService : IStaffAttendanceService
{
    private static bool _schemaReady;
    private static readonly object _schemaLock = new();

    public StaffAttendanceService()
    {
        EnsureSchema();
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
IF OBJECT_ID('dbo.tblStaffAttendance', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.tblStaffAttendance (
        AttendanceID INT IDENTITY(1,1) PRIMARY KEY,
        CompanyID INT NULL,
        BranchID INT NULL,
        UserID INT NOT NULL,
        AttendanceDate DATE NOT NULL,
        PunchInTime DATETIME NOT NULL,
        PunchOutTime DATETIME NULL,
        WorkingMinutes INT NULL,
        Notes NVARCHAR(500) NULL,
        CreatedDate DATETIME NOT NULL DEFAULT GETDATE()
    );
    CREATE INDEX IX_tblStaffAttendance_UserDate ON dbo.tblStaffAttendance (UserID, AttendanceDate DESC);
END";
            cmd.ExecuteNonQuery();
            _schemaReady = true;
        }
    }

    public async Task<ApiResult> GetMyStatusAsync(int userId)
    {
        try
        {
            var today = DateTime.Today;
            var monthStart = new DateTime(today.Year, today.Month, 1);

            await using var conn = new SqlConnection(AppConfiguration.ConnectionString);
            await conn.OpenAsync();

            const string shiftSql = @"
SELECT TOP 1
    A.AttendanceID, ISNULL(A.CompanyID, 0) AS CompanyID, A.BranchID, A.UserID,
    ISNULL(U.FullName, U.Username) AS FullName, U.Username,
    ISNULL(R.RoleName, '') AS RoleName, ISNULL(BR.BranchName, 'All Branches') AS BranchName,
    A.AttendanceDate, A.PunchInTime, A.PunchOutTime, A.WorkingMinutes, A.Notes,
    ISNULL(BK.Cnt, 0) AS BookingCount, ISNULL(BK.RentSum, 0) AS TotalRentAmount
FROM dbo.tblStaffAttendance A
INNER JOIN tblUsers U ON A.UserID = U.UserID
LEFT JOIN tblRole R ON U.RoleID = R.RoleID
LEFT JOIN tblBranch BR ON A.BranchID = BR.BranchID
OUTER APPLY (
    SELECT COUNT(*) AS Cnt, ISNULL(SUM(TotalRentAmount), 0) AS RentSum
    FROM tblBookings B
    WHERE B.IsDeleted = 0
      AND B.BookingCreatedBy = A.UserID
      AND CAST(B.BookingDate AS DATE) = A.AttendanceDate
) BK
WHERE A.UserID = @UserID AND A.AttendanceDate = @Today AND A.PunchOutTime IS NULL
ORDER BY A.PunchInTime DESC;

SELECT TOP 1
    A.AttendanceID, ISNULL(A.CompanyID, 0) AS CompanyID, A.BranchID, A.UserID,
    ISNULL(U.FullName, U.Username) AS FullName, U.Username,
    ISNULL(R.RoleName, '') AS RoleName, ISNULL(BR.BranchName, 'All Branches') AS BranchName,
    A.AttendanceDate, A.PunchInTime, A.PunchOutTime, A.WorkingMinutes, A.Notes,
    ISNULL(BK.Cnt, 0) AS BookingCount, ISNULL(BK.RentSum, 0) AS TotalRentAmount
FROM dbo.tblStaffAttendance A
INNER JOIN tblUsers U ON A.UserID = U.UserID
LEFT JOIN tblRole R ON U.RoleID = R.RoleID
LEFT JOIN tblBranch BR ON A.BranchID = BR.BranchID
OUTER APPLY (
    SELECT COUNT(*) AS Cnt, ISNULL(SUM(TotalRentAmount), 0) AS RentSum
    FROM tblBookings B
    WHERE B.IsDeleted = 0
      AND B.BookingCreatedBy = A.UserID
      AND CAST(B.BookingDate AS DATE) = A.AttendanceDate
) BK
WHERE A.UserID = @UserID AND A.AttendanceDate = @Today
ORDER BY A.PunchInTime DESC;

SELECT
    (SELECT COUNT(*) FROM dbo.tblStaffAttendance WHERE UserID = @UserID AND AttendanceDate = @Today) AS TodayShiftCount,
    (SELECT COUNT(DISTINCT AttendanceDate) FROM dbo.tblStaffAttendance WHERE UserID = @UserID AND AttendanceDate >= @MonthStart AND AttendanceDate <= @Today) AS MonthPresentDays,
    (SELECT COUNT(*) FROM tblBookings WHERE IsDeleted = 0 AND BookingCreatedBy = @UserID AND CAST(BookingDate AS DATE) = @Today) AS TodayBookingCount;";

            using var multi = await conn.QueryMultipleAsync(shiftSql, new { UserID = userId, Today = today, MonthStart = monthStart });
            var activeShift = await multi.ReadFirstOrDefaultAsync<StaffAttendanceRecordModel>();
            var latestTodayShift = await multi.ReadFirstOrDefaultAsync<StaffAttendanceRecordModel>();
            var counts = await multi.ReadFirstOrDefaultAsync();

            var status = new StaffAttendanceStatusModel
            {
                IsPunchedIn = activeShift != null,
                ActiveShift = activeShift,
                LatestTodayShift = latestTodayShift,
                TodayShiftCount = (int)(counts?.TodayShiftCount ?? 0),
                MonthPresentDays = (int)(counts?.MonthPresentDays ?? 0),
                TodayBookingCount = (int)(counts?.TodayBookingCount ?? 0)
            };

            return ApiResult.Ok("Attendance status loaded", status);
        }
        catch (Exception ex)
        {
            return ApiResult.Fail(ex.Message);
        }
    }

    public async Task<ApiResult> PunchInAsync(int userId, int? companyId, int? branchId, string? notes)
    {
        try
        {
            var now = DateTime.Now;
            var today = now.Date;

            await using var conn = new SqlConnection(AppConfiguration.ConnectionString);
            await conn.OpenAsync();

            const string checkOpenSql = @"
SELECT TOP 1 AttendanceID
FROM dbo.tblStaffAttendance
WHERE UserID = @UserID AND PunchOutTime IS NULL AND AttendanceDate = @Today;";

            var openId = await conn.ExecuteScalarAsync<int?>(checkOpenSql, new { UserID = userId, Today = today });
            if (openId is > 0)
            {
                return ApiResult.Fail("You are already punched in for today. Please punch out first.");
            }

            const string insertSql = @"
INSERT INTO dbo.tblStaffAttendance (CompanyID, BranchID, UserID, AttendanceDate, PunchInTime, Notes, CreatedDate)
VALUES (@CompanyID, @BranchID, @UserID, @AttendanceDate, @PunchInTime, @Notes, @PunchInTime);";

            await conn.ExecuteAsync(insertSql, new
            {
                CompanyID = companyId is > 0 ? companyId : null,
                BranchID = branchId is > 0 ? branchId : null,
                UserID = userId,
                AttendanceDate = today,
                PunchInTime = now,
                Notes = string.IsNullOrWhiteSpace(notes) ? null : notes.Trim()
            });

            var statusRes = await GetMyStatusAsync(userId);
            return ApiResult.Ok($"Punched in at {now:hh:mm tt}", statusRes.Data);
        }
        catch (Exception ex)
        {
            return ApiResult.Fail(ex.Message);
        }
    }

    public async Task<ApiResult> PunchOutAsync(int userId, string? notes)
    {
        try
        {
            var now = DateTime.Now;

            await using var conn = new SqlConnection(AppConfiguration.ConnectionString);
            await conn.OpenAsync();

            const string findSql = @"
SELECT TOP 1 AttendanceID, PunchInTime, Notes
FROM dbo.tblStaffAttendance
WHERE UserID = @UserID AND PunchOutTime IS NULL
ORDER BY PunchInTime DESC;";

            var openShift = await conn.QueryFirstOrDefaultAsync<(int AttendanceID, DateTime PunchInTime, string? Notes)>(findSql, new { UserID = userId });
            if (openShift.AttendanceID <= 0)
            {
                return ApiResult.Fail("No active punch-in shift found. Please punch in first.");
            }

            var mins = Math.Max(0, (int)Math.Round((now - openShift.PunchInTime).TotalMinutes));
            var mergedNotes = string.IsNullOrWhiteSpace(notes)
                ? openShift.Notes
                : string.IsNullOrWhiteSpace(openShift.Notes)
                    ? notes.Trim()
                    : $"{openShift.Notes} | Out: {notes.Trim()}";

            const string updateSql = @"
UPDATE dbo.tblStaffAttendance
SET PunchOutTime = @PunchOutTime,
    WorkingMinutes = @WorkingMinutes,
    Notes = @Notes
WHERE AttendanceID = @AttendanceID;";

            await conn.ExecuteAsync(updateSql, new
            {
                openShift.AttendanceID,
                PunchOutTime = now,
                WorkingMinutes = mins,
                Notes = mergedNotes
            });

            var statusRes = await GetMyStatusAsync(userId);
            return ApiResult.Ok($"Punched out at {now:hh:mm tt}", statusRes.Data);
        }
        catch (Exception ex)
        {
            return ApiResult.Fail(ex.Message);
        }
    }

    public async Task<ApiResult> GetListAsync(int? companyId, int? branchId, int? filterUserId, DateTime? fromDate, DateTime? toDate)
    {
        try
        {
            var start = (fromDate ?? DateTime.Today).Date;
            var end = (toDate ?? DateTime.Today).Date;
            if (end < start) (start, end) = (end, start);

            await using var conn = new SqlConnection(AppConfiguration.ConnectionString);
            await conn.OpenAsync();

            const string sql = @"
SELECT
    A.AttendanceID, ISNULL(A.CompanyID, 0) AS CompanyID, A.BranchID, A.UserID,
    ISNULL(U.FullName, U.Username) AS FullName, U.Username,
    ISNULL(R.RoleName, '') AS RoleName, ISNULL(BR.BranchName, 'All Branches') AS BranchName,
    A.AttendanceDate, A.PunchInTime, A.PunchOutTime, A.WorkingMinutes, A.Notes,
    ISNULL(BK.Cnt, 0) AS BookingCount, ISNULL(BK.RentSum, 0) AS TotalRentAmount
FROM dbo.tblStaffAttendance A
INNER JOIN tblUsers U ON A.UserID = U.UserID AND U.IsDeleted = 0
LEFT JOIN tblRole R ON U.RoleID = R.RoleID
LEFT JOIN tblBranch BR ON A.BranchID = BR.BranchID
OUTER APPLY (
    SELECT COUNT(*) AS Cnt, ISNULL(SUM(TotalRentAmount), 0) AS RentSum
    FROM tblBookings B
    WHERE B.IsDeleted = 0
      AND B.BookingCreatedBy = A.UserID
      AND CAST(B.BookingDate AS DATE) = A.AttendanceDate
) BK
WHERE A.AttendanceDate >= @FromDate AND A.AttendanceDate <= @ToDate
  AND (@CompanyID IS NULL OR @CompanyID = 0 OR ISNULL(A.CompanyID, U.CompanyID) = @CompanyID)
  AND (@BranchID IS NULL OR @BranchID = 0 OR ISNULL(A.BranchID, U.BranchID) = @BranchID)
  AND (@FilterUserID IS NULL OR @FilterUserID = 0 OR A.UserID = @FilterUserID)
ORDER BY A.AttendanceDate DESC, A.PunchInTime DESC;

SELECT
    U.UserID,
    ISNULL(U.FullName, U.Username) AS FullName,
    ISNULL(R.RoleName, 'Staff') AS RoleName,
    ISNULL(ATT.PresentDays, 0) AS PresentDays,
    ISNULL(ATT.TotalShifts, 0) AS TotalShifts,
    CAST(ISNULL(ATT.ActiveNow, 0) AS BIT) AS ActiveNow,
    ISNULL(ATT.TotalWorkingMinutes, 0) AS TotalWorkingMinutes,
    ISNULL(BKS.BookingCount, 0) AS BookingCount,
    ISNULL(BKS.TotalRentAmount, 0) AS TotalRentAmount
FROM tblUsers U
LEFT JOIN tblRole R ON U.RoleID = R.RoleID
OUTER APPLY (
    SELECT
        COUNT(DISTINCT A.AttendanceDate) AS PresentDays,
        COUNT(*) AS TotalShifts,
        MAX(CASE WHEN A.PunchOutTime IS NULL AND A.AttendanceDate = @Today THEN 1 ELSE 0 END) AS ActiveNow,
        ISNULL(SUM(ISNULL(A.WorkingMinutes, CASE WHEN A.PunchOutTime IS NULL THEN DATEDIFF(MINUTE, A.PunchInTime, @Now) ELSE 0 END)), 0) AS TotalWorkingMinutes
    FROM dbo.tblStaffAttendance A
    WHERE A.UserID = U.UserID
      AND A.AttendanceDate >= @FromDate AND A.AttendanceDate <= @ToDate
) ATT
OUTER APPLY (
    SELECT
        COUNT(*) AS BookingCount,
        ISNULL(SUM(B.TotalRentAmount), 0) AS TotalRentAmount
    FROM tblBookings B
    WHERE B.IsDeleted = 0
      AND B.BookingCreatedBy = U.UserID
      AND CAST(B.BookingDate AS DATE) >= @FromDate
      AND CAST(B.BookingDate AS DATE) <= @ToDate
) BKS
WHERE U.IsDeleted = 0 AND U.IsActive = 1
  AND (@CompanyID IS NULL OR @CompanyID = 0 OR U.CompanyID = @CompanyID)
  AND (@BranchID IS NULL OR @BranchID = 0 OR U.BranchID = @BranchID)
  AND (@FilterUserID IS NULL OR @FilterUserID = 0 OR U.UserID = @FilterUserID)
ORDER BY BookingCount DESC, PresentDays DESC, FullName ASC;";

            using var multi = await conn.QueryMultipleAsync(sql, new
            {
                CompanyID = companyId,
                BranchID = branchId,
                FilterUserID = filterUserId,
                FromDate = start,
                ToDate = end,
                Today = DateTime.Today,
                Now = DateTime.Now
            });

            var records = (await multi.ReadAsync<StaffAttendanceRecordModel>()).ToList();
            var summary = (await multi.ReadAsync<StaffAttendanceSummaryModel>()).ToList();

            return ApiResult.Ok("Attendance list retrieved", new StaffAttendanceListResponse
            {
                Records = records,
                StaffSummary = summary
            });
        }
        catch (Exception ex)
        {
            return ApiResult.Fail(ex.Message);
        }
    }
}
