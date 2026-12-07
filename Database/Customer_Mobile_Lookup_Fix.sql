-- Better mobile match for customer auto-fill on booking
USE DB_A6B32D_LabelManagement;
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
