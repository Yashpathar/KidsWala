/* Fix Role Rights GET/SAVE SPs so IsView, IsCreate, IsUpdate, IsDelete load and persist properly */
USE DB_A6B32D_LabelManagement;
GO

IF COL_LENGTH('tblRoleRights', 'IsView') IS NULL
    ALTER TABLE tblRoleRights ADD IsView BIT NOT NULL DEFAULT 0;
IF COL_LENGTH('tblRoleRights', 'IsCreate') IS NULL
    ALTER TABLE tblRoleRights ADD IsCreate BIT NOT NULL DEFAULT 0;
IF COL_LENGTH('tblRoleRights', 'IsUpdate') IS NULL
    ALTER TABLE tblRoleRights ADD IsUpdate BIT NOT NULL DEFAULT 0;
IF COL_LENGTH('tblRoleRights', 'IsDelete') IS NULL
    ALTER TABLE tblRoleRights ADD IsDelete BIT NOT NULL DEFAULT 0;
GO

/* Backfill rows where CanAccess = 1 but granular flags are all 0 */
UPDATE tblRoleRights
SET IsView = 1, IsCreate = 1, IsUpdate = 1, IsDelete = 1
WHERE CanAccess = 1
  AND ISNULL(IsView, 0) = 0
  AND ISNULL(IsCreate, 0) = 0
  AND ISNULL(IsUpdate, 0) = 0
  AND ISNULL(IsDelete, 0) = 0;
GO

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
END
GO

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
END
GO

CREATE OR ALTER PROCEDURE SP_GetUserMenuRights @RoleID INT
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
END
GO

/* Seed billSearch menu right for existing roles */
INSERT INTO tblRoleRights(RoleID, MenuKey, CanAccess, IsView, IsCreate, IsUpdate, IsDelete)
SELECT R.RoleID, 'billSearch',
       CASE WHEN R.RoleID IN (1, 2, 3) THEN 1 ELSE 0 END,
       CASE WHEN R.RoleID IN (1, 2, 3) THEN 1 ELSE 0 END,
       0, 0, 0
FROM tblRole R
WHERE ISNULL(R.IsDeleted, 0) = 0
  AND NOT EXISTS (
      SELECT 1 FROM tblRoleRights RR WHERE RR.RoleID = R.RoleID AND RR.MenuKey = 'billSearch'
  );
GO
