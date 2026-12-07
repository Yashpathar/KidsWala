-- Company-wise data, customer by mobile, notifications, role rights

IF OBJECT_ID('tblRoleRights','U') IS NULL
BEGIN
    CREATE TABLE tblRoleRights (
        RoleRightID INT IDENTITY(1,1) PRIMARY KEY,
        RoleID INT NOT NULL,
        MenuKey VARCHAR(100) NOT NULL,
        CanAccess BIT NOT NULL DEFAULT 0,
        FOREIGN KEY(RoleID) REFERENCES tblRole(RoleID)
    );
    INSERT INTO tblRoleRights(RoleID, MenuKey, CanAccess)
    SELECT 1, m.MenuKey, 1 FROM (VALUES
        ('dashboard'),('category'),('size'),('color'),('product'),('company'),('roleRights'),
        ('bookingAdd'),('bookingList'),('reportDelivery'),('reportReturn'),('reportBooking'),('reportPayment')
    ) m(MenuKey);
    INSERT INTO tblRoleRights(RoleID, MenuKey, CanAccess)
    SELECT 2, m.MenuKey, 1 FROM (VALUES
        ('dashboard'),('category'),('size'),('color'),('product'),
        ('bookingAdd'),('bookingList'),('reportDelivery'),('reportReturn'),('reportBooking'),('reportPayment')
    ) m(MenuKey);
END
GO

CREATE OR ALTER PROCEDURE SP_GetAllRoles
AS
BEGIN
    SELECT RoleID, RoleName, Description FROM tblRole WHERE IsDeleted = 0 ORDER BY RoleID;
END
GO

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
END
GO

CREATE OR ALTER PROCEDURE SP_GetAllCompanies
AS
BEGIN
    SELECT CompanyID, CompanyName, CompanyCode, BusinessType, Address, MobileNo, Email, GSTNo, LogoImage, IsActive
    FROM tblCompany WHERE IsDeleted = 0 ORDER BY CompanyName;
END
GO

CREATE OR ALTER PROCEDURE SP_InsertCompany
    @CompanyName VARCHAR(200), @CompanyCode VARCHAR(50), @BusinessType VARCHAR(100),
    @Address NVARCHAR(500), @MobileNo VARCHAR(20), @Email VARCHAR(200), @GSTNo VARCHAR(50),
    @LogoImage NVARCHAR(MAX) = NULL
AS
BEGIN
    INSERT INTO tblCompany(CompanyName, CompanyCode, BusinessType, Address, MobileNo, Email, GSTNo, LogoImage)
    VALUES(@CompanyName, @CompanyCode, @BusinessType, @Address, @MobileNo, @Email, @GSTNo, @LogoImage);
    SELECT 1 AS Success, 'Company added' AS Message, SCOPE_IDENTITY() AS ID;
END
GO

CREATE OR ALTER PROCEDURE SP_UpdateCompany
    @CompanyID INT, @CompanyName VARCHAR(200), @CompanyCode VARCHAR(50), @BusinessType VARCHAR(100),
    @Address NVARCHAR(500), @MobileNo VARCHAR(20), @Email VARCHAR(200), @GSTNo VARCHAR(50),
    @LogoImage NVARCHAR(MAX) = NULL, @IsActive BIT = 1
AS
BEGIN
    UPDATE tblCompany SET
        CompanyName=@CompanyName, CompanyCode=@CompanyCode, BusinessType=@BusinessType,
        Address=@Address, MobileNo=@MobileNo, Email=@Email, GSTNo=@GSTNo, LogoImage=@LogoImage, IsActive=@IsActive
    WHERE CompanyID=@CompanyID;
    SELECT 1 AS Success, 'Company updated' AS Message, @CompanyID AS ID;
END
GO

CREATE OR ALTER PROCEDURE SP_GetRoleRights @RoleID INT
AS
BEGIN
    SELECT MenuKey, CanAccess FROM tblRoleRights WHERE RoleID = @RoleID;
END
GO

CREATE OR ALTER PROCEDURE SP_SaveRoleRights @RoleID INT, @RightsJson NVARCHAR(MAX)
AS
BEGIN
    DELETE FROM tblRoleRights WHERE RoleID = @RoleID;
    INSERT INTO tblRoleRights(RoleID, MenuKey, CanAccess)
    SELECT @RoleID, MenuKey, CanAccess
    FROM OPENJSON(@RightsJson)
    WITH (MenuKey VARCHAR(100), CanAccess BIT);
    SELECT 1 AS Success, 'Rights saved' AS Message;
END
GO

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
END
GO

CREATE OR ALTER PROCEDURE SP_MarkNotificationRead @NotificationID INT
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE tblNotifications SET IsRead = 1 WHERE NotificationID = @NotificationID;
    SELECT 1 AS Success, 'Marked as seen' AS Message;
END
GO

CREATE OR ALTER PROCEDURE SP_SetNotificationSeenStatus
    @NotificationID INT,
    @IsSeen BIT = 1
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE tblNotifications SET IsRead = @IsSeen WHERE NotificationID = @NotificationID;
    SELECT 1 AS Success,
           CASE WHEN @IsSeen = 1 THEN 'Marked as seen' ELSE 'Marked as not seen' END AS Message;
END
GO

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
END
GO

CREATE OR ALTER PROCEDURE SP_PaymentReport @CompanyID INT = NULL, @FromDate DATE = NULL, @ToDate DATE = NULL
AS
BEGIN
    SET @FromDate = ISNULL(@FromDate, DATEADD(MONTH, -1, GETDATE()));
    SET @ToDate = ISNULL(@ToDate, GETDATE());
    SELECT P.PaymentID, B.BookingNo, P.PaymentType, P.PaymentMode, P.PaymentAmount,
           P.PaymentDate, P.TransactionNo
    FROM tblPayments P
    INNER JOIN tblBookings B ON P.BookingID = B.BookingID
    WHERE CAST(P.PaymentDate AS DATE) BETWEEN @FromDate AND @ToDate
      AND (@CompanyID IS NULL OR P.CompanyID = @CompanyID)
    ORDER BY P.PaymentDate DESC;
END
GO
