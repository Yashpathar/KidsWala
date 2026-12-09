using System.Security.Claims;
using KidsFashionRental.API.Common;
using KidsFashionRental.API.IService;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace KidsFashionRental.API.Controllers;

[ApiController]
[Authorize]
[Route("api/system/backup")]
public class SystemBackupController : ControllerBase
{
    private readonly ISystemBackupService _service;

    public SystemBackupController(ISystemBackupService service)
    {
        _service = service;
    }

    private static bool CanAccessBackup(ClaimsPrincipal user) =>
        ControllerHelper.CanManagePlatform(user) || ControllerHelper.IsCompanyScope(user);

    private static int? ResolveScopeCompanyId(ClaimsPrincipal user)
    {
        if (ControllerHelper.CanManagePlatform(user)) return null;
        var cid = ControllerHelper.GetCompanyId(user);
        return cid > 0 ? cid : null;
    }

    [HttpGet("summary")]
    public async Task<IActionResult> GetSummary()
    {
        if (!CanAccessBackup(User))
            return Ok(ApiResult.Fail("Access denied. Administrator permission required."));

        var data = await _service.GetSummaryAsync(ResolveScopeCompanyId(User));
        return Ok(ApiResult.Ok("System backup overview retrieved.", data));
    }

    [HttpPost("create")]
    public async Task<IActionResult> CreateBackup([FromQuery] bool includeMedia = true)
    {
        if (!CanAccessBackup(User))
            return Ok(ApiResult.Fail("Access denied. Administrator permission required."));

        var createdBy = User.FindFirstValue(ClaimTypes.Name)
                        ?? User.FindFirstValue("FullName")
                        ?? ControllerHelper.GetRoleName(User)
                        ?? "Administrator";

        var manifest = await _service.CreateBackupAsync(includeMedia, createdBy, ResolveScopeCompanyId(User));
        return Ok(ApiResult.Ok("System data backup completed successfully.", manifest));
    }

    [HttpGet("download/{fileName}")]
    public async Task<IActionResult> DownloadBackup(string fileName)
    {
        if (!CanAccessBackup(User))
            return Forbid();

        var file = await _service.GetBackupFileAsync(fileName);
        if (file == null)
            return NotFound(ApiResult.Fail("Backup file not found."));

        return File(file.Value.Bytes, "application/zip", file.Value.FileName);
    }

    [HttpDelete("{fileName}")]
    public IActionResult DeleteBackup(string fileName)
    {
        if (!CanAccessBackup(User))
            return Ok(ApiResult.Fail("Access denied. Administrator permission required."));

        var deleted = _service.DeleteBackupFile(fileName);
        return deleted
            ? Ok(ApiResult.Ok("Backup file deleted."))
            : Ok(ApiResult.Fail("Backup file not found."));
    }
}
