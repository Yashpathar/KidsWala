using System.Text.Json;
using Dapper;
using KidsFashionRental.API.Common;
using KidsFashionRental.API.IRepository;
using KidsFashionRental.API.Model;
using Microsoft.Data.SqlClient;

namespace KidsFashionRental.API.Repository;

public class MasterRepository : IMasterRepository
{
    private static bool _dbInitialized = false;
    private static readonly object _dbLock = new();

    public MasterRepository()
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
                using var cmd = conn.CreateCommand();
                cmd.CommandText = @"
CREATE OR ALTER PROCEDURE SP_GetCustomerByMobile
    @CompanyID INT = NULL,
    @BranchID INT = NULL,
    @MobileNo VARCHAR(20)
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @M VARCHAR(20) = RIGHT(
        REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(LTRIM(RTRIM(ISNULL(@MobileNo, ''))), ' ', ''), '-', ''), '+', ''), '(', ''), ')', ''),
        10);

    IF LEN(@M) < 10
    BEGIN
        SELECT CAST(NULL AS INT) AS CustomerID WHERE 1 = 0;
        RETURN;
    END

    SELECT TOP 1
           C.CustomerID, C.CompanyID, C.BranchID, BR.BranchName,
           C.FullName, C.ContactNo1, C.ContactNo2, C.Address, C.City, C.Notes
    FROM tblCustomers C
    LEFT JOIN tblBranch BR ON C.BranchID = BR.BranchID
    WHERE ISNULL(C.IsDeleted, 0) = 0
      AND (@CompanyID IS NULL OR @CompanyID = 0 OR C.CompanyID = @CompanyID)
      AND (@BranchID IS NULL OR @BranchID = 0 OR C.BranchID IS NULL OR C.BranchID = @BranchID)
      AND (
            RIGHT(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(ISNULL(C.ContactNo1, ''), ' ', ''), '-', ''), '+', ''), '(', ''), ')', ''), 10) = @M
         OR RIGHT(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(ISNULL(C.ContactNo2, ''), ' ', ''), '-', ''), '+', ''), '(', ''), ')', ''), 10) = @M
      )
    ORDER BY
      CASE WHEN @BranchID IS NOT NULL AND @BranchID > 0 AND C.BranchID = @BranchID THEN 0 ELSE 1 END,
      C.CustomerID DESC;
END";
                cmd.ExecuteNonQuery();

                using (var rrCmd = conn.CreateCommand())
                {
                    rrCmd.CommandText = @"
IF COL_LENGTH('tblRoleRights', 'IsView') IS NULL
    ALTER TABLE tblRoleRights ADD IsView BIT NOT NULL DEFAULT 0;
IF COL_LENGTH('tblRoleRights', 'IsCreate') IS NULL
    ALTER TABLE tblRoleRights ADD IsCreate BIT NOT NULL DEFAULT 0;
IF COL_LENGTH('tblRoleRights', 'IsUpdate') IS NULL
    ALTER TABLE tblRoleRights ADD IsUpdate BIT NOT NULL DEFAULT 0;
IF COL_LENGTH('tblRoleRights', 'IsDelete') IS NULL
    ALTER TABLE tblRoleRights ADD IsDelete BIT NOT NULL DEFAULT 0;";
                    rrCmd.ExecuteNonQuery();
                }

                using (var getRrCmd = conn.CreateCommand())
                {
                    getRrCmd.CommandText = @"
CREATE OR ALTER PROCEDURE SP_GetRoleRights @RoleID INT
AS
BEGIN
    SET NOCOUNT ON;
    SELECT MenuKey,
           CanAccess,
           ISNULL(IsView, CanAccess) AS IsView,
           ISNULL(IsCreate, CanAccess) AS IsCreate,
           ISNULL(IsUpdate, CanAccess) AS IsUpdate,
           ISNULL(IsDelete, CanAccess) AS IsDelete
    FROM tblRoleRights
    WHERE RoleID = @RoleID;
END";
                    getRrCmd.ExecuteNonQuery();
                }

                using (var saveRrCmd = conn.CreateCommand())
                {
                    saveRrCmd.CommandText = @"
CREATE OR ALTER PROCEDURE SP_SaveRoleRights
    @RoleID INT,
    @RightsJson NVARCHAR(MAX)
AS
BEGIN
    SET NOCOUNT ON;
    DELETE FROM tblRoleRights WHERE RoleID = @RoleID;

    INSERT INTO tblRoleRights(RoleID, MenuKey, CanAccess, IsView, IsCreate, IsUpdate, IsDelete)
    SELECT @RoleID,
           j.MenuKey,
           CASE WHEN ISNULL(j.IsView, 0) = 1 OR ISNULL(j.IsCreate, 0) = 1 OR ISNULL(j.IsUpdate, 0) = 1 OR ISNULL(j.IsDelete, 0) = 1 THEN 1 ELSE 0 END,
           ISNULL(j.IsView, 0),
           ISNULL(j.IsCreate, 0),
           ISNULL(j.IsUpdate, 0),
           ISNULL(j.IsDelete, 0)
    FROM OPENJSON(@RightsJson)
    WITH (
        MenuKey VARCHAR(100) '$.menuKey',
        IsView BIT '$.isView',
        IsCreate BIT '$.isCreate',
        IsUpdate BIT '$.isUpdate',
        IsDelete BIT '$.isDelete'
    ) j
    WHERE j.MenuKey IS NOT NULL AND LTRIM(RTRIM(j.MenuKey)) <> '';

    SELECT 1 AS Success, 'Rights saved' AS Message;
END";
                    saveRrCmd.ExecuteNonQuery();
                }
                _dbInitialized = true;
            }
            catch
            {
                // Silently bypass if DB is temporarily unreachable at startup
            }
        }
    }
    public async Task<ApiResult> GetProductsAsync(int? companyId)
    {
        var result = new ApiResult();
        try
        {
            var p = new DynamicParameters();
            p.Add("CompanyID", companyId);
            var data = await BaseDataProvider.QueryAsync<ProductModel>("SP_GetAllProducts", p);
            result.Success = true;
            result.Data = data;
            result.Message = "Products loaded";
        }
        catch (Exception ex) { result.Message = ex.Message; }
        return result;
    }

    public async Task<ApiResult> GetProductByCodeAsync(string productCode)
    {
        var result = new ApiResult();
        try
        {
            var p = new DynamicParameters();
            p.Add("ProductCode", productCode);
            var data = await BaseDataProvider.QuerySingleAsync<ProductModel>("SP_GetProductByCode", p);
            result.Success = data != null;
            result.Data = data;
            result.Message = result.Success ? "Product found" : "Not found";
        }
        catch (Exception ex) { result.Message = ex.Message; }
        return result;
    }

    public Task<ApiResult> GetCustomersAsync(int? companyId, int? branchId = null)
    {
        var p = new DynamicParameters();
        p.Add("CompanyID", companyId);
        p.Add("BranchID", branchId);
        return RepositoryHelper.QueryListAsync<CustomerModel>("SP_GetAllCustomers", p);
    }

    public async Task<ApiResult> InsertCustomerAsync(CustomerModel model)
    {
        var result = new ApiResult();
        try
        {
            var p = new DynamicParameters();
            p.Add("CompanyID", model.CompanyID);
            p.Add("BranchID", model.BranchID);
            p.Add("FullName", model.FullName);
            p.Add("ContactNo1", model.ContactNo1);
            p.Add("ContactNo2", model.ContactNo2);
            p.Add("Address", model.Address);
            p.Add("City", model.City);
            p.Add("Notes", model.Notes);
            var response = await BaseDataProvider.QuerySingleAsync<SpResponse>("SP_InsertCustomer", p);
            result.Success = response?.Success == 1;
            result.Message = response?.Message ?? "Failed";
            result.Data = response?.ID;
        }
        catch (Exception ex) { result.Message = ex.Message; }
        return result;
    }

    public async Task<ApiResult> GetCustomerByMobileAsync(string mobile, int? companyId, int? branchId = null)
    {
        var result = new ApiResult();
        try
        {
            var p = new DynamicParameters();
            p.Add("CompanyID", companyId);
            p.Add("BranchID", branchId);
            p.Add("MobileNo", mobile);
            var data = await BaseDataProvider.QuerySingleAsync<CustomerModel>("SP_GetCustomerByMobile", p);
            result.Success = data != null;
            result.Data = data;
            result.Message = result.Success ? "Customer found" : "Customer not found";
        }
        catch (Exception ex) { result.Message = ex.Message; }
        return result;
    }

    public Task<ApiResult> GetRolesAsync() =>
        RepositoryHelper.QueryListAsync<RoleModel>("SP_GetAllRoles");

    public Task<ApiResult> GetRoleRightsAsync(int roleId)
    {
        var p = new DynamicParameters();
        p.Add("RoleID", roleId);
        return RepositoryHelper.QueryListAsync<RoleRightModel>("SP_GetRoleRights", p);
    }

    public async Task<ApiResult> SaveRoleRightsAsync(RoleRightsSaveModel model)
    {
        var result = new ApiResult();
        try
        {
            // Validate incoming rights to prevent DB inserts with null MenuKey
            if (model.Rights == null || model.Rights.Count == 0)
            {
                result.Message = "No rights provided";
                return result;
            }

            if (model.Rights.Any(r => string.IsNullOrWhiteSpace(r.MenuKey)))
            {
                result.Message = "Invalid rights: MenuKey is required for each right";
                return result;
            }

            var p = new DynamicParameters();
            p.Add("RoleID", model.RoleID);
            p.Add("RightsJson", JsonSerializer.Serialize(model.Rights, new JsonSerializerOptions
            {
                PropertyNamingPolicy = JsonNamingPolicy.CamelCase
            }));
            var response = await BaseDataProvider.QuerySingleAsync<SpResponse>("SP_SaveRoleRights", p);
            result.Success = response?.Success == 1;
            result.Message = response?.Message ?? "Failed";
        }
        catch (Exception ex) { result.Message = ex.Message; }
        return result;
    }

    public async Task<ApiResult> InsertRoleAsync(RoleInsertModel model)
    {
        var result = new ApiResult();
        try
        {
            var p = new DynamicParameters();
            p.Add("RoleName", model.RoleName);
            p.Add("Description", model.Description);
            p.Add("DataScope", model.DataScope ?? "CompanyAll");
            var response = await BaseDataProvider.QuerySingleAsync<SpResponse>("SP_InsertRole", p);
            result.Success = response?.Success == 1;
            result.Message = response?.Message ?? "Failed";
            result.Data = response;
        }
        catch (Exception ex) { result.Message = ex.Message; }
        return result;
    }

    public async Task<ApiResult> UpdateRoleAsync(RoleUpdateModel model)
    {
        var result = new ApiResult();
        try
        {
            var p = new DynamicParameters();
            p.Add("RoleID", model.RoleID);
            p.Add("RoleName", model.RoleName);
            p.Add("Description", model.Description);
            p.Add("DataScope", model.DataScope ?? "CompanyAll");
            p.Add("IsActive", model.IsActive);
            var response = await BaseDataProvider.QuerySingleAsync<SpResponse>("SP_UpdateRole", p);
            result.Success = response?.Success == 1;
            result.Message = response?.Message ?? "Failed";
            result.Data = response;
        }
        catch (Exception ex) { result.Message = ex.Message; }
        return result;
    }

    public async Task<ApiResult> DeleteRoleAsync(int roleId)
    {
        var result = new ApiResult();
        try
        {
            var p = new DynamicParameters();
            p.Add("RoleID", roleId);
            var response = await BaseDataProvider.QuerySingleAsync<SpResponse>("SP_DeleteRole", p);
            result.Success = response?.Success == 1;
            result.Message = response?.Message ?? "Failed";
        }
        catch (Exception ex) { result.Message = ex.Message; }
        return result;
    }
}
