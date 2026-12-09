using KidsFashionRental.API.Common;
using KidsFashionRental.API.IService;
using KidsFashionRental.API.Model;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace KidsFashionRental.API.Controllers;

[ApiController]
[Authorize]
[Route("api/staff-attendance")]
public class StaffAttendanceController : ControllerBase
{
    private readonly IStaffAttendanceService _service;

    public StaffAttendanceController(IStaffAttendanceService service)
    {
        _service = service;
    }

    [HttpGet("status")]
    public async Task<IActionResult> GetMyStatus()
    {
        var userId = ControllerHelper.GetUserId(User);
        if (userId is not > 0) return Ok(ApiResult.Fail("Invalid user session"));
        return Ok(await _service.GetMyStatusAsync(userId.Value));
    }

    [HttpPost("punch-in")]
    public async Task<IActionResult> PunchIn([FromBody] AttendancePunchRequest? request)
    {
        var userId = ControllerHelper.GetUserId(User);
        if (userId is not > 0) return Ok(ApiResult.Fail("Invalid user session"));

        var cid = ControllerHelper.GetCompanyId(User);
        var bid = ControllerHelper.GetBranchId(User);
        return Ok(await _service.PunchInAsync(userId.Value, cid > 0 ? cid : null, bid > 0 ? bid : null, request?.Notes));
    }

    [HttpPost("punch-out")]
    public async Task<IActionResult> PunchOut([FromBody] AttendancePunchRequest? request)
    {
        var userId = ControllerHelper.GetUserId(User);
        if (userId is not > 0) return Ok(ApiResult.Fail("Invalid user session"));
        return Ok(await _service.PunchOutAsync(userId.Value, request?.Notes));
    }

    [HttpGet("list")]
    public async Task<IActionResult> GetList(
        [FromQuery] int? companyId,
        [FromQuery] int? branchId,
        [FromQuery] int? userId,
        [FromQuery] DateTime? fromDate,
        [FromQuery] DateTime? toDate)
    {
        var filter = new ReportFilterModel();
        ControllerHelper.ApplyReportFilter(User, filter, companyId, branchId);
        var resolvedUserId = filter.FilterUserID ?? (userId is > 0 ? userId : null);

        return Ok(await _service.GetListAsync(
            filter.CompanyID,
            filter.BranchID,
            resolvedUserId,
            fromDate,
            toDate));
    }
}
