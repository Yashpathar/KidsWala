using System.Security.Claims;
using KidsFashionRental.API.Common;
using KidsFashionRental.API.IService;
using KidsFashionRental.API.Model;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace KidsFashionRental.API.Controllers;

[ApiController]
[Authorize]
[Route("api/whatsapp")]
public class WhatsAppController : ControllerBase
{
    private readonly IWhatsAppService _service;

    public WhatsAppController(IWhatsAppService service)
    {
        _service = service;
    }

    private static bool CanManageConfig(ClaimsPrincipal user) =>
        ControllerHelper.CanManagePlatform(user) || ControllerHelper.IsCompanyScope(user);

    private static int? ResolveCompanyScope(ClaimsPrincipal user, int? requestedCompanyId)
    {
        if (ControllerHelper.CanManagePlatform(user))
            return requestedCompanyId ?? 0;

        var cid = ControllerHelper.GetCompanyId(user);
        return cid > 0 ? cid : 0;
    }

    [HttpGet("status")]
    public async Task<IActionResult> GetStatus([FromQuery] int? companyId = null)
    {
        var cid = ResolveCompanyScope(User, companyId);
        return Ok(await _service.GetStatusAsync(cid));
    }

    [HttpGet("config")]
    public async Task<IActionResult> GetConfig([FromQuery] int? companyId = null)
    {
        if (!CanManageConfig(User))
            return Ok(ApiResult.Fail("Access denied. Administrator permission required."));

        var cid = ResolveCompanyScope(User, companyId);
        return Ok(await _service.GetConfigAsync(cid));
    }

    [HttpPost("config")]
    public async Task<IActionResult> SaveConfig([FromBody] SaveWhatsAppConfigModel model)
    {
        if (!CanManageConfig(User))
            return Ok(ApiResult.Fail("Access denied. Administrator permission required."));

        model.CompanyID = ResolveCompanyScope(User, model.CompanyID);
        var updatedBy = User.FindFirstValue(ClaimTypes.Name)
                        ?? User.FindFirstValue("FullName")
                        ?? ControllerHelper.GetRoleName(User)
                        ?? "Administrator";

        return Ok(await _service.SaveConfigAsync(model, updatedBy));
    }

    [HttpPost("test")]
    public async Task<IActionResult> SendTest([FromBody] TestWhatsAppModel model)
    {
        if (!CanManageConfig(User))
            return Ok(ApiResult.Fail("Access denied. Administrator permission required."));

        model.CompanyID = ResolveCompanyScope(User, model.CompanyID);
        return Ok(await _service.SendTestMessageAsync(model));
    }

    [HttpPost("send-invoice-pdf")]
    [RequestSizeLimit(25_000_000)]
    public async Task<IActionResult> SendInvoicePdf([FromForm] SendWhatsAppInvoicePdfForm form)
    {
        form.CompanyId = ResolveCompanyScope(User, form.CompanyId);
        var sentBy = User.FindFirstValue(ClaimTypes.Name)
                     ?? User.FindFirstValue("FullName")
                     ?? ControllerHelper.GetRoleName(User)
                     ?? "Staff";

        return Ok(await _service.SendInvoicePdfAsync(form, sentBy));
    }
}
