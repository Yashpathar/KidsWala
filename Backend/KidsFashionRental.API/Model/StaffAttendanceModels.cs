namespace KidsFashionRental.API.Model;

public class AttendancePunchRequest
{
    public string? Notes { get; set; }
}

public class StaffAttendanceRecordModel
{
    public int AttendanceID { get; set; }
    public int CompanyID { get; set; }
    public int? BranchID { get; set; }
    public int UserID { get; set; }
    public string FullName { get; set; } = string.Empty;
    public string Username { get; set; } = string.Empty;
    public string RoleName { get; set; } = string.Empty;
    public string BranchName { get; set; } = string.Empty;
    public DateTime AttendanceDate { get; set; }
    public DateTime PunchInTime { get; set; }
    public DateTime? PunchOutTime { get; set; }
    public int? WorkingMinutes { get; set; }
    public int BookingCount { get; set; }
    public decimal TotalRentAmount { get; set; }
    public string? Notes { get; set; }
}

public class StaffAttendanceSummaryModel
{
    public int UserID { get; set; }
    public string FullName { get; set; } = string.Empty;
    public string RoleName { get; set; } = string.Empty;
    public int PresentDays { get; set; }
    public int TotalShifts { get; set; }
    public bool ActiveNow { get; set; }
    public int TotalWorkingMinutes { get; set; }
    public int BookingCount { get; set; }
    public decimal TotalRentAmount { get; set; }
}

public class StaffAttendanceStatusModel
{
    public bool IsPunchedIn { get; set; }
    public int TodayBookingCount { get; set; }
    public int TodayShiftCount { get; set; }
    public int MonthPresentDays { get; set; }
    public StaffAttendanceRecordModel? ActiveShift { get; set; }
    public StaffAttendanceRecordModel? LatestTodayShift { get; set; }
}

public class StaffAttendanceListResponse
{
    public List<StaffAttendanceRecordModel> Records { get; set; } = [];
    public List<StaffAttendanceSummaryModel> StaffSummary { get; set; } = [];
}
