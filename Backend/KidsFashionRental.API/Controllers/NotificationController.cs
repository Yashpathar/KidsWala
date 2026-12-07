using KidsFashionRental.API.Common;
using KidsFashionRental.API.IRepository;
using KidsFashionRental.API.Model;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace KidsFashionRental.API.Controllers;

[ApiController]
[Authorize]
[Route("api/[controller]")]
public class NotificationController : ControllerBase
{
    private readonly INotificationRepository _repo;
    public NotificationController(INotificationRepository repo) => _repo = repo;

    [HttpGet]
    public async Task<IActionResult> GetAll(
        [FromQuery] int? companyId,
        [FromQuery] int top = 20,
        [FromQuery] bool onlyToday = true,
        [FromQuery] bool onlyUnseen = true)
    {
        var resolvedCompanyId = ControllerHelper.GetCompanyId(User, companyId);
        var resolvedUserId = ControllerHelper.GetFilterUserId(User);
        return Ok(await _repo.GetAsync(resolvedCompanyId == 0 ? null : resolvedCompanyId, resolvedUserId, top, onlyToday, onlyUnseen));
    }

    [HttpPost("{id}/read")]
    public async Task<IActionResult> MarkRead(int id)
        => Ok(await _repo.MarkReadAsync(id));

    [HttpPost("{id}/seen")]
    public async Task<IActionResult> SetSeen(int id, [FromBody] NotificationSeenRequest? req)
        => Ok(await _repo.SetSeenStatusAsync(id, req?.IsSeen ?? true));

    [HttpPost("read-all")]
    public async Task<IActionResult> MarkAllRead([FromQuery] int? companyId, [FromQuery] bool onlyToday = true)
    {
        var resolvedCompanyId = ControllerHelper.GetCompanyId(User, companyId);
        var resolvedUserId = ControllerHelper.GetFilterUserId(User);
        return Ok(await _repo.MarkAllReadAsync(resolvedCompanyId == 0 ? null : resolvedCompanyId, resolvedUserId, onlyToday));
    }
}
