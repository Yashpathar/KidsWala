using Dapper;
using KidsFashionRental.API.Common;
using KidsFashionRental.API.IRepository;
using KidsFashionRental.API.Model;
using System.Text.Json;

namespace KidsFashionRental.API.Repository;

public class BookingRepository : IBookingRepository
{
    private static bool _dbInitialized = false;
    private static readonly object _dbLock = new();

    public BookingRepository()
    {
        EnsureDbInitialized();
    }

    private void EnsureDbInitialized()
    {
        lock (_dbLock)
        {
            try
            {
                using var conn = new Microsoft.Data.SqlClient.SqlConnection(AppConfiguration.ConnectionString);
                conn.Open();

                using (var cmd = conn.CreateCommand())
                {
                    cmd.CommandText = @"
                        IF COL_LENGTH('tblBookings', 'BranchID') IS NULL
                            ALTER TABLE tblBookings ADD BranchID INT NULL;
                        IF COL_LENGTH('tblBookings', 'ExtraDays') IS NULL
                            ALTER TABLE tblBookings ADD ExtraDays INT DEFAULT 0;
                        IF COL_LENGTH('tblBookings', 'ExtraChargeAmount') IS NULL
                            ALTER TABLE tblBookings ADD ExtraChargeAmount DECIMAL(18,2) DEFAULT 0;
                        IF COL_LENGTH('tblBookings', 'DeliverySession') IS NULL
                            ALTER TABLE tblBookings ADD DeliverySession VARCHAR(20) NULL;
                        IF COL_LENGTH('tblBookings', 'ReturnSession') IS NULL
                            ALTER TABLE tblBookings ADD ReturnSession VARCHAR(20) NULL;
                        IF COL_LENGTH('tblBookings', 'DamageImage') IS NULL
                            ALTER TABLE tblBookings ADD DamageImage NVARCHAR(MAX) NULL;";
                    cmd.ExecuteNonQuery();
                }

                using (var cmd = conn.CreateCommand())
                {
                    cmd.CommandText = @"
CREATE OR ALTER PROCEDURE SP_AddBooking
    @CompanyID INT = NULL,
    @BranchID INT = NULL,
    @BookingNo VARCHAR(50),
    @CustomerID INT,
    @BookingCreatedBy INT,
    @BookingDate DATE,
    @StartDate DATE,
    @EndDate DATE,
    @DeliveryDate DATE,
    @ReturnDate DATE,
    @RentDays INT = 0,
    @TotalRentAmount DECIMAL(18,2) = 0,
    @DiscountAmount DECIMAL(18,2) = 0,
    @DepositAmount DECIMAL(18,2) = 0,
    @AdvanceAmount DECIMAL(18,2) = 0,
    @RemainingAmount DECIMAL(18,2) = 0,
    @TotalAmount DECIMAL(18,2) = 0,
    @ExtraChargePerDay DECIMAL(18,2) = 0,
    @ExtraDays INT = 0,
    @ExtraChargeAmount DECIMAL(18,2) = 0,
    @BookingStatus VARCHAR(50) = 'Booked',
    @PaymentStatus VARCHAR(50) = 'Pending',
    @DeliverySession VARCHAR(20) = NULL,
    @ReturnSession VARCHAR(20) = NULL,
    @Notes NVARCHAR(MAX) = NULL,
    @BookingDetailsJson NVARCHAR(MAX)
AS
BEGIN
    SET NOCOUNT ON;
    BEGIN TRY
        BEGIN TRANSACTION;

        INSERT INTO tblBookings(CompanyID, BranchID, BookingNo, CustomerID, BookingCreatedBy, BookingDate, StartDate, EndDate,
            DeliveryDate, ReturnDate, RentDays, TotalRentAmount, DiscountAmount, DepositAmount, AdvanceAmount,
            RemainingAmount, TotalAmount, ExtraChargePerDay, ExtraDays, ExtraChargeAmount, BookingStatus, PaymentStatus, Notes,
            DeliverySession, ReturnSession)
        VALUES(@CompanyID, @BranchID, @BookingNo, @CustomerID, @BookingCreatedBy, @BookingDate, @StartDate, @EndDate,
            @DeliveryDate, @ReturnDate, @RentDays, @TotalRentAmount, @DiscountAmount, @DepositAmount, @AdvanceAmount,
            @RemainingAmount, @TotalAmount, @ExtraChargePerDay, @ExtraDays, @ExtraChargeAmount, @BookingStatus, @PaymentStatus, @Notes,
            @DeliverySession, @ReturnSession);

        DECLARE @BookingID INT = SCOPE_IDENTITY();

        INSERT INTO tblBookingDetails(
            BookingID, ProductID, ProductCode, ProductName, Size, Color,
            RentAmount, DepositAmount, DiscountPercent, FinalRentAmount,
            IsFullSet, TopCode, TopSize, BottomCode, BottomSize
        )
        SELECT @BookingID,
            COALESCE(j.ProductID, j.productID),
            COALESCE(j.ProductCode, j.productCode),
            COALESCE(j.ProductName, j.productName),
            COALESCE(j.Size, j.size),
            COALESCE(j.Color, j.color),
            COALESCE(j.RentAmount, j.rentAmount, 0),
            COALESCE(j.DepositAmount, j.depositAmount, 0),
            COALESCE(j.DiscountPercent, j.discountPercent, 0),
            COALESCE(j.FinalRentAmount, j.finalRentAmount, 0),
            ISNULL(COALESCE(j.IsFullSet, j.isFullSet), 0),
            COALESCE(j.TopCode, j.topCode),
            COALESCE(j.TopSize, j.topSize),
            COALESCE(j.BottomCode, j.bottomCode),
            COALESCE(j.BottomSize, j.bottomSize)
        FROM OPENJSON(@BookingDetailsJson)
        WITH (
            ProductID INT '$.ProductID', productID INT '$.productID',
            ProductCode VARCHAR(50) '$.ProductCode', productCode VARCHAR(50) '$.productCode',
            ProductName VARCHAR(200) '$.ProductName', productName VARCHAR(200) '$.productName',
            Size VARCHAR(50) '$.Size', size VARCHAR(50) '$.size',
            Color VARCHAR(50) '$.Color', color VARCHAR(50) '$.color',
            RentAmount DECIMAL(18,2) '$.RentAmount', rentAmount DECIMAL(18,2) '$.rentAmount',
            DepositAmount DECIMAL(18,2) '$.DepositAmount', depositAmount DECIMAL(18,2) '$.depositAmount',
            DiscountPercent DECIMAL(18,2) '$.DiscountPercent', discountPercent DECIMAL(18,2) '$.discountPercent',
            FinalRentAmount DECIMAL(18,2) '$.FinalRentAmount', finalRentAmount DECIMAL(18,2) '$.finalRentAmount',
            IsFullSet BIT '$.IsFullSet', isFullSet BIT '$.isFullSet',
            TopCode VARCHAR(50) '$.TopCode', topCode VARCHAR(50) '$.topCode',
            TopSize VARCHAR(50) '$.TopSize', topSize VARCHAR(50) '$.topSize',
            BottomCode VARCHAR(50) '$.BottomCode', bottomCode VARCHAR(50) '$.bottomCode',
            BottomSize VARCHAR(50) '$.BottomSize', bottomSize VARCHAR(50) '$.bottomSize'
        ) j;

        UPDATE P SET IsAvailable = 0, CurrentBookingID = @BookingID, NextAvailableDate = DATEADD(DAY,1,@ReturnDate)
        FROM tblProducts P
        INNER JOIN tblBookingDetails BD ON P.ProductID = BD.ProductID
        WHERE BD.BookingID = @BookingID;

        IF OBJECT_ID('tblNotifications', 'U') IS NOT NULL
        BEGIN
            INSERT INTO tblNotifications(CompanyID, Title, Message, NotificationType, ReferenceID, UserID)
            VALUES(@CompanyID, 'New Booking', 'Booking ' + @BookingNo + ' created', 'Booking', @BookingID, @BookingCreatedBy);
        END

        COMMIT TRANSACTION;
        SELECT 1 AS Success, 'Booking Added Successfully' AS Message, @BookingID AS ID, @BookingNo AS BookingNo;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        SELECT 0 AS Success, ERROR_MESSAGE() AS Message, 0 AS ID, '' AS BookingNo;
    END CATCH
END";
                    cmd.ExecuteNonQuery();
                }

                using (var cmd = conn.CreateCommand())
                {
                    cmd.CommandText = @"
CREATE OR ALTER PROCEDURE SP_UpdateBooking
    @BookingID INT,
    @CustomerID INT = NULL,
    @CustomerName VARCHAR(200) = NULL,
    @ContactNo1 VARCHAR(20) = NULL,
    @ContactNo2 VARCHAR(20) = NULL,
    @Address NVARCHAR(500) = NULL,
    @City VARCHAR(100) = NULL,
    @BookingDate DATE = NULL,
    @StartDate DATE = NULL,
    @EndDate DATE = NULL,
    @DeliveryDate DATE,
    @ReturnDate DATE,
    @DeliverySession VARCHAR(20) = NULL,
    @ReturnSession VARCHAR(20) = NULL,
    @RentDays INT = 0,
    @TotalRentAmount DECIMAL(18,2) = 0,
    @DiscountAmount DECIMAL(18,2) = 0,
    @DepositAmount DECIMAL(18,2) = 0,
    @AdvanceAmount DECIMAL(18,2) = 0,
    @RemainingAmount DECIMAL(18,2) = 0,
    @TotalAmount DECIMAL(18,2) = 0,
    @ExtraChargePerDay DECIMAL(18,2) = 0,
    @ExtraDays INT = 0,
    @ExtraChargeAmount DECIMAL(18,2) = 0,
    @BookingStatus VARCHAR(50) = 'Booked',
    @PaymentStatus VARCHAR(50) = 'Pending',
    @Notes NVARCHAR(MAX) = NULL,
    @BookingDetailsJson NVARCHAR(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    BEGIN TRY
        BEGIN TRANSACTION;

        IF @CustomerID IS NOT NULL AND @CustomerID > 0
        BEGIN
            UPDATE tblCustomers SET
                FullName = ISNULL(@CustomerName, FullName),
                ContactNo1 = ISNULL(@ContactNo1, ContactNo1),
                ContactNo2 = @ContactNo2,
                Address = ISNULL(@Address, Address),
                City = ISNULL(@City, City)
            WHERE CustomerID = @CustomerID;
        END

        UPDATE tblBookings SET
            CustomerID = ISNULL(@CustomerID, CustomerID),
            BookingDate = ISNULL(@BookingDate, BookingDate),
            StartDate = ISNULL(@StartDate, StartDate),
            EndDate = ISNULL(@EndDate, EndDate),
            DeliveryDate = @DeliveryDate,
            ReturnDate = @ReturnDate,
            DeliverySession = @DeliverySession,
            ReturnSession = @ReturnSession,
            RentDays = @RentDays,
            TotalRentAmount = @TotalRentAmount,
            DiscountAmount = @DiscountAmount,
            DepositAmount = @DepositAmount,
            AdvanceAmount = @AdvanceAmount,
            RemainingAmount = @RemainingAmount,
            TotalAmount = @TotalAmount,
            ExtraChargePerDay = @ExtraChargePerDay,
            ExtraDays = @ExtraDays,
            ExtraChargeAmount = @ExtraChargeAmount,
            BookingStatus = @BookingStatus,
            PaymentStatus = @PaymentStatus,
            Notes = @Notes
        WHERE BookingID = @BookingID;

        IF @BookingDetailsJson IS NOT NULL AND LEN(TRIM(@BookingDetailsJson)) > 2
        BEGIN
            UPDATE P SET IsAvailable = 1, CurrentBookingID = NULL, NextAvailableDate = NULL
            FROM tblProducts P
            INNER JOIN tblBookingDetails BD ON P.ProductID = BD.ProductID
            WHERE BD.BookingID = @BookingID;

            DELETE FROM tblBookingDetails WHERE BookingID = @BookingID;

            INSERT INTO tblBookingDetails(
                BookingID, ProductID, ProductCode, ProductName, Size, Color,
                RentAmount, DepositAmount, DiscountPercent, FinalRentAmount,
                IsFullSet, TopCode, TopSize, BottomCode, BottomSize
            )
            SELECT @BookingID,
                COALESCE(j.ProductID, j.productID),
                COALESCE(j.ProductCode, j.productCode),
                COALESCE(j.ProductName, j.productName),
                COALESCE(j.Size, j.size),
                COALESCE(j.Color, j.color),
                COALESCE(j.RentAmount, j.rentAmount, 0),
                COALESCE(j.DepositAmount, j.depositAmount, 0),
                COALESCE(j.DiscountPercent, j.discountPercent, 0),
                COALESCE(j.FinalRentAmount, j.finalRentAmount, 0),
                ISNULL(COALESCE(j.IsFullSet, j.isFullSet), 0),
                COALESCE(j.TopCode, j.topCode),
                COALESCE(j.TopSize, j.topSize),
                COALESCE(j.BottomCode, j.bottomCode),
                COALESCE(j.BottomSize, j.bottomSize)
            FROM OPENJSON(@BookingDetailsJson)
            WITH (
                ProductID INT '$.ProductID', productID INT '$.productID',
                ProductCode VARCHAR(50) '$.ProductCode', productCode VARCHAR(50) '$.productCode',
                ProductName VARCHAR(200) '$.ProductName', productName VARCHAR(200) '$.productName',
                Size VARCHAR(50) '$.Size', size VARCHAR(50) '$.size',
                Color VARCHAR(50) '$.Color', color VARCHAR(50) '$.color',
                RentAmount DECIMAL(18,2) '$.RentAmount', rentAmount DECIMAL(18,2) '$.rentAmount',
                DepositAmount DECIMAL(18,2) '$.DepositAmount', depositAmount DECIMAL(18,2) '$.depositAmount',
                DiscountPercent DECIMAL(18,2) '$.DiscountPercent', discountPercent DECIMAL(18,2) '$.discountPercent',
                FinalRentAmount DECIMAL(18,2) '$.FinalRentAmount', finalRentAmount DECIMAL(18,2) '$.finalRentAmount',
                IsFullSet BIT '$.IsFullSet', isFullSet BIT '$.isFullSet',
                TopCode VARCHAR(50) '$.TopCode', topCode VARCHAR(50) '$.topCode',
                TopSize VARCHAR(50) '$.TopSize', topSize VARCHAR(50) '$.topSize',
                BottomCode VARCHAR(50) '$.BottomCode', bottomCode VARCHAR(50) '$.bottomCode',
                BottomSize VARCHAR(50) '$.BottomSize', bottomSize VARCHAR(50) '$.bottomSize'
            ) j;

            UPDATE P SET IsAvailable = 0, CurrentBookingID = @BookingID, NextAvailableDate = DATEADD(DAY,1,@ReturnDate)
            FROM tblProducts P
            INNER JOIN tblBookingDetails BD ON P.ProductID = BD.ProductID
            WHERE BD.BookingID = @BookingID;
        END

        COMMIT TRANSACTION;
        SELECT 1 AS Success, 'Booking updated successfully' AS Message, @BookingID AS ID;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        SELECT 0 AS Success, ERROR_MESSAGE() AS Message, 0 AS ID;
    END CATCH
END";
                    cmd.ExecuteNonQuery();
                }

                using (var cmd = conn.CreateCommand())
                {
                    cmd.CommandText = @"
CREATE OR ALTER PROCEDURE SP_GetAllBookings
    @CompanyID INT = NULL, @Search VARCHAR(100) = NULL, @Status VARCHAR(50) = NULL,
    @BranchID INT = NULL, @FromDate DATE = NULL, @ToDate DATE = NULL, @FilterUserID INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT B.BookingID, B.BookingNo, C.FullName AS CustomerName, B.BookingDate, B.DeliveryDate, B.ReturnDate,
           B.TotalAmount, B.TotalRentAmount, B.DepositAmount, B.ExtraChargePerDay, B.DamageDeductionAmount,
           B.AdvanceAmount, B.RemainingAmount, B.BookingStatus, B.PaymentStatus,
           B.ExtraDays, B.ExtraChargeAmount, B.FinalRefundAmount, B.FinalProfitAmount, B.CompanyID,
           B.BookingCreatedBy, ISNULL(U.FullName, U.Username) AS BookedByName,
           B.DeliverySession, B.ReturnSession
    FROM tblBookings B
    INNER JOIN tblCustomers C ON B.CustomerID = C.CustomerID
    LEFT JOIN tblUsers U ON B.BookingCreatedBy = U.UserID
    WHERE B.IsDeleted = 0
      AND (@CompanyID IS NULL OR @CompanyID = 0 OR B.CompanyID = @CompanyID)
      AND (@BranchID IS NULL OR @BranchID = 0 OR B.BranchID = @BranchID)
      AND (@Status IS NULL OR @Status = '' OR B.BookingStatus = @Status)
      AND (@FilterUserID IS NULL OR @FilterUserID = 0 OR B.BookingCreatedBy = @FilterUserID)
      AND (@FromDate IS NULL OR CAST(B.BookingDate AS DATE) >= @FromDate)
      AND (@ToDate IS NULL OR CAST(B.BookingDate AS DATE) <= @ToDate)
      AND (@Search IS NULL OR @Search = '' OR B.BookingNo LIKE '%'+@Search+'%' OR C.FullName LIKE '%'+@Search+'%' OR EXISTS(SELECT 1 FROM tblBookingDetails BD WHERE BD.BookingID = B.BookingID AND BD.ProductCode LIKE '%'+@Search+'%'))
    ORDER BY B.BookingDate DESC, B.BookingNo;
END";
                    cmd.ExecuteNonQuery();
                }

                using (var cmd = conn.CreateCommand())
                {
                    cmd.CommandText = @"
CREATE OR ALTER PROCEDURE SP_TodayDeliveryReport
    @CompanyID INT = NULL,
    @ReportDate DATE = NULL,
    @BranchID INT = NULL,
    @FromDate DATE = NULL,
    @ToDate DATE = NULL,
    @FilterUserID INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Start DATE = ISNULL(@FromDate, @ReportDate);
    DECLARE @End DATE = ISNULL(@ToDate, ISNULL(@ReportDate, @FromDate));

    SELECT B.BookingID, B.BookingNo, C.FullName AS CustomerName,
           STRING_AGG(BD.ProductCode, ', ') AS ProductCode,
           STRING_AGG(BD.ProductName, ', ') AS ProductName,
           B.DeliveryDate,
           B.DepositAmount,
           B.TotalRentAmount,
           B.AdvanceAmount,
           B.RemainingAmount AS PendingAmount,
           B.PaymentStatus,
           B.BookingStatus AS DeliveryStatus,
           B.DeliverySession,
           B.ReturnSession
    FROM tblBookings B
    INNER JOIN tblCustomers C ON B.CustomerID = C.CustomerID
    LEFT JOIN tblBookingDetails BD ON B.BookingID = BD.BookingID
    WHERE B.IsDeleted = 0
      AND (@Start IS NULL OR CAST(B.DeliveryDate AS DATE) >= @Start)
      AND (@End IS NULL OR CAST(B.DeliveryDate AS DATE) <= @End)
      AND (@CompanyID IS NULL OR @CompanyID = 0 OR B.CompanyID = @CompanyID)
      AND (@BranchID IS NULL OR @BranchID = 0 OR B.BranchID = @BranchID)
      AND (@FilterUserID IS NULL OR @FilterUserID = 0 OR B.BookingCreatedBy = @FilterUserID)
    GROUP BY B.BookingID, B.BookingNo, C.FullName, B.DeliveryDate, B.DepositAmount,
             B.TotalRentAmount, B.AdvanceAmount, B.RemainingAmount, B.PaymentStatus,
             B.BookingStatus, B.DeliverySession, B.ReturnSession
    ORDER BY B.DeliveryDate ASC, B.BookingNo;
END";
                    cmd.ExecuteNonQuery();
                }

                using (var cmd = conn.CreateCommand())
                {
                    cmd.CommandText = @"
CREATE OR ALTER PROCEDURE SP_TodayReturnReport
    @CompanyID INT = NULL,
    @ReportDate DATE = NULL,
    @BranchID INT = NULL,
    @FromDate DATE = NULL,
    @ToDate DATE = NULL,
    @FilterUserID INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Start DATE = ISNULL(@FromDate, @ReportDate);
    DECLARE @End DATE = ISNULL(@ToDate, ISNULL(@ReportDate, @FromDate));

    SELECT B.BookingID, B.BookingNo, C.FullName AS CustomerName,
           STRING_AGG(BD.ProductCode, ', ') AS ProductCode,
           STRING_AGG(BD.ProductName, ', ') AS ProductName,
           B.ReturnDate,
           B.DepositAmount,
           B.ExtraChargePerDay,
           B.BookingStatus,
           B.ExtraDays,
           B.ExtraChargeAmount,
           B.DamageDeductionAmount,
           B.FinalRefundAmount,
           B.FinalProfitAmount,
           B.DeliverySession,
           B.ReturnSession,
           B.ActualReturnDate,
           B.DamageImage
    FROM tblBookings B
    INNER JOIN tblCustomers C ON B.CustomerID = C.CustomerID
    LEFT JOIN tblBookingDetails BD ON B.BookingID = BD.BookingID
    WHERE B.IsDeleted = 0
      AND (@Start IS NULL OR CAST(B.ReturnDate AS DATE) >= @Start)
      AND (@End IS NULL OR CAST(B.ReturnDate AS DATE) <= @End)
      AND (@CompanyID IS NULL OR @CompanyID = 0 OR B.CompanyID = @CompanyID)
      AND (@BranchID IS NULL OR @BranchID = 0 OR B.BranchID = @BranchID)
      AND (@FilterUserID IS NULL OR @FilterUserID = 0 OR B.BookingCreatedBy = @FilterUserID)
    GROUP BY B.BookingID, B.BookingNo, C.FullName, B.ReturnDate, B.DepositAmount,
             B.ExtraChargePerDay, B.BookingStatus, B.ExtraDays, B.ExtraChargeAmount,
             B.DamageDeductionAmount, B.FinalRefundAmount, B.FinalProfitAmount,
             B.DeliverySession, B.ReturnSession, B.ActualReturnDate, B.DamageImage
    ORDER BY B.ReturnDate ASC, B.BookingNo;
END";
                    cmd.ExecuteNonQuery();
                }

                _dbInitialized = true;
            }
            catch (Exception)
            {
                // Silently bypass
            }
        }
    }

    private static DateTime? CleanDate(DateTime? dt) =>
        dt.HasValue && dt.Value.Year >= 1753 && dt.Value.Year <= 9999 ? dt.Value : null;

    /// <summary>SQL OPENJSON WITH clause expects PascalCase keys matching C# property names.</summary>
    private static readonly JsonSerializerOptions SqlJsonOptions = new()
    {
        PropertyNamingPolicy = null,
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.Never
    };

    private class BookingNoRow
    {
        public string BookingNo { get; set; } = string.Empty;
    }
    public async Task<ApiResult> GetAllAsync(ReportFilterModel filter)
    {
        var result = new ApiResult();
        try
        {
            var reportDate = CleanDate(filter.ReportDate);
            var fromDate = CleanDate(filter.FromDate) ?? reportDate;
            var toDate = CleanDate(filter.ToDate) ?? reportDate;

            var p = new DynamicParameters();
            p.Add("CompanyID", filter.CompanyID);
            p.Add("BranchID", filter.BranchID);
            p.Add("Search", filter.Search);
            p.Add("Status", filter.Status);
            p.Add("FromDate", fromDate);
            p.Add("ToDate", toDate);
            p.Add("FilterUserID", filter.FilterUserID);
            const string query = @"
SELECT B.BookingID, B.BookingNo, C.FullName AS CustomerName,
       STUFF((
           SELECT ', ' + BD.ProductCode
           FROM tblBookingDetails BD
           WHERE BD.BookingID = B.BookingID
           FOR XML PATH(''), TYPE
       ).value('.', 'NVARCHAR(MAX)'), 1, 2, '') AS ProductCode,
       STUFF((
           SELECT ', ' + BD.ProductName
           FROM tblBookingDetails BD
           WHERE BD.BookingID = B.BookingID
           FOR XML PATH(''), TYPE
       ).value('.', 'NVARCHAR(MAX)'), 1, 2, '') AS ProductName,
       B.BookingDate, B.DeliveryDate, B.ReturnDate, B.ActualReturnDate,
       B.TotalAmount, B.TotalRentAmount, B.DepositAmount, B.ExtraChargePerDay,
       B.AdvanceAmount, B.RemainingAmount, B.BookingStatus, B.PaymentStatus,
       B.ExtraDays, B.ExtraChargeAmount, B.DamageDeductionAmount,
       B.FinalRefundAmount, B.FinalProfitAmount, B.CompanyID,
       B.BookingCreatedBy, ISNULL(U.FullName, U.Username) AS BookedByName,
       B.DeliverySession, B.ReturnSession, B.DamageImage, B.Notes
FROM tblBookings B
INNER JOIN tblCustomers C ON B.CustomerID = C.CustomerID
LEFT JOIN tblUsers U ON B.BookingCreatedBy = U.UserID
WHERE B.IsDeleted = 0
  AND (@CompanyID IS NULL OR @CompanyID = 0 OR B.CompanyID = @CompanyID)
  AND (@BranchID IS NULL OR @BranchID = 0 OR B.BranchID = @BranchID)
  AND (@Status IS NULL OR @Status = '' OR B.BookingStatus = @Status)
  AND (@FilterUserID IS NULL OR @FilterUserID = 0 OR B.BookingCreatedBy = @FilterUserID)
  AND (@FromDate IS NULL OR B.BookingDate >= @FromDate)
  AND (@ToDate IS NULL OR B.BookingDate < DATEADD(DAY, 1, @ToDate))
  AND (@Search IS NULL OR @Search = '' OR B.BookingNo LIKE '%'+@Search+'%'
       OR C.FullName LIKE '%'+@Search+'%'
       OR EXISTS (
           SELECT 1
           FROM tblBookingDetails BD
           WHERE BD.BookingID = B.BookingID AND BD.ProductCode LIKE '%'+@Search+'%'
       ))
ORDER BY B.BookingDate DESC, B.BookingNo;";
            using var conn = new Microsoft.Data.SqlClient.SqlConnection(AppConfiguration.ConnectionString);
            var data = (await conn.QueryAsync<BookingListModel>(query, p)).ToList();
            result.Success = true;
            result.Message = "Bookings retrieved";
            result.Data = data;
        }
        catch (Exception ex) { result.Message = ex.Message; }
        return result;
    }

    public async Task<ApiResult> GetByIdAsync(BookingByIdModel model)
    {
        var result = new ApiResult();
        try
        {
            var p = new DynamicParameters();
            p.Add("BookingID", model.BookingID);
            using var multi = await BaseDataProvider.QueryMultipleAsync("SP_GetBookingByID", p);
            var header = await multi.ReadFirstOrDefaultAsync<object>();
            var items = (await multi.ReadAsync<object>()).ToList();
            var payments = (await multi.ReadAsync<object>()).ToList();
            result.Success = header != null;
            result.Message = result.Success ? "Booking found" : "Not found";
            result.Data = new { header, items, payments };
        }
        catch (Exception ex) { result.Message = ex.Message; }
        return result;
    }

    public async Task<ApiResult> GetByBillNoAsync(string billNo, ReportFilterModel filter)
    {
        var result = new ApiResult();
        try
        {
            var cleaned = (billNo ?? string.Empty).Trim().TrimStart('#').Trim();
            if (string.IsNullOrWhiteSpace(cleaned))
            {
                result.Message = "Please enter a valid bill number.";
                return result;
            }

            var p = new DynamicParameters();
            p.Add("BillNo", cleaned);
            p.Add("CompanyID", filter.CompanyID);
            p.Add("BranchID", filter.BranchID);
            p.Add("FilterUserID", filter.FilterUserID);

            const string sql = @"
DECLARE @FoundBookingID INT;

SELECT TOP 1 @FoundBookingID = B.BookingID
FROM tblBookings B
WHERE B.IsDeleted = 0
  AND (@CompanyID IS NULL OR @CompanyID = 0 OR B.CompanyID = @CompanyID)
  AND (@BranchID IS NULL OR @BranchID = 0 OR B.BranchID = @BranchID)
  AND (@FilterUserID IS NULL OR @FilterUserID = 0 OR B.BookingCreatedBy = @FilterUserID)
  AND (
      UPPER(LTRIM(RTRIM(B.BookingNo))) = UPPER(@BillNo)
      OR (UPPER(@BillNo) NOT LIKE 'BK%' AND UPPER(LTRIM(RTRIM(B.BookingNo))) = UPPER('BK' + @BillNo))
  )
ORDER BY CASE WHEN UPPER(LTRIM(RTRIM(B.BookingNo))) = UPPER(@BillNo) THEN 0 ELSE 1 END, B.BookingID DESC;

SELECT B.*,
       C.FullName AS CustomerName, C.ContactNo1, C.ContactNo2, C.Address, C.City, C.Notes AS CustomerNotes,
       U.FullName AS CreatedByName,
       CMP.CompanyName, CMP.MobileNo AS CompanyMobile, CMP.Email AS CompanyEmail,
       CMP.Address AS CompanyAddress, CMP.GSTNo AS CompanyGSTNo, CMP.LogoImage AS CompanyLogo,
       BR.BranchName, BR.BranchCode, BR.MobileNo AS BranchMobile, BR.Address AS BranchAddress
FROM tblBookings B
INNER JOIN tblCustomers C ON B.CustomerID = C.CustomerID
LEFT JOIN tblUsers U ON B.BookingCreatedBy = U.UserID
LEFT JOIN tblCompany CMP ON B.CompanyID = CMP.CompanyID
LEFT JOIN tblBranch BR ON B.BranchID = BR.BranchID
WHERE B.BookingID = @FoundBookingID;

SELECT BD.*,
       P.ProductImage, P.StandardRentalDays, P.CategoryName, P.AgeGroup,
       P.RentAmount AS CatalogRentAmount, P.DepositAmount AS CatalogDepositAmount,
       P.ExtraChargePerDay AS CatalogExtraChargePerDay
FROM tblBookingDetails BD
LEFT JOIN tblProducts P ON BD.ProductID = P.ProductID
WHERE BD.BookingID = @FoundBookingID
ORDER BY BD.BookingDetailID;

SELECT Pay.*,
       PU.FullName AS CollectedByName
FROM tblPayments Pay
LEFT JOIN tblUsers PU ON Pay.CreatedBy = PU.UserID
WHERE Pay.BookingID = @FoundBookingID
ORDER BY Pay.PaymentDate DESC, Pay.PaymentID DESC;";

            using var conn = new Microsoft.Data.SqlClient.SqlConnection(AppConfiguration.ConnectionString);
            using var multi = await conn.QueryMultipleAsync(sql, p);
            var header = await multi.ReadFirstOrDefaultAsync<object>();
            var items = (await multi.ReadAsync<object>()).ToList();
            var payments = (await multi.ReadAsync<object>()).ToList();

            if (header == null)
            {
                result.Success = false;
                result.Message = $"No bill found for bill number \"{cleaned}\".";
                return result;
            }

            result.Success = true;
            result.Message = "Bill details retrieved";
            result.Data = new { header, items, payments };
        }
        catch (Exception ex)
        {
            result.Success = false;
            result.Message = ex.Message;
        }
        return result;
    }

    public async Task<ApiResult> GetBillSuggestionsAsync(string? query, ReportFilterModel filter)
    {
        var result = new ApiResult();
        try
        {
            var cleaned = (query ?? string.Empty).Trim().TrimStart('#').Trim();
            var p = new DynamicParameters();
            p.Add("Q", cleaned);
            p.Add("CompanyID", filter.CompanyID);
            p.Add("BranchID", filter.BranchID);
            p.Add("FilterUserID", filter.FilterUserID);

            const string sql = @"
SELECT TOP 10
       B.BookingID, B.BookingNo, B.BookingDate, B.DeliveryDate, B.ReturnDate,
       B.BookingStatus, B.PaymentStatus, B.TotalAmount,
       C.FullName AS CustomerName, C.ContactNo1
FROM tblBookings B
INNER JOIN tblCustomers C ON B.CustomerID = C.CustomerID
WHERE B.IsDeleted = 0
  AND (@CompanyID IS NULL OR @CompanyID = 0 OR B.CompanyID = @CompanyID)
  AND (@BranchID IS NULL OR @BranchID = 0 OR B.BranchID = @BranchID)
  AND (@FilterUserID IS NULL OR @FilterUserID = 0 OR B.BookingCreatedBy = @FilterUserID)
  AND (
      @Q = ''
      OR B.BookingNo LIKE '%' + @Q + '%'
      OR C.FullName LIKE '%' + @Q + '%'
      OR C.ContactNo1 LIKE '%' + @Q + '%'
  )
ORDER BY CASE WHEN UPPER(B.BookingNo) LIKE UPPER(@Q) + '%' THEN 0 ELSE 1 END, B.BookingID DESC;";

            using var conn = new Microsoft.Data.SqlClient.SqlConnection(AppConfiguration.ConnectionString);
            var rows = (await conn.QueryAsync<object>(sql, p)).ToList();
            result.Success = true;
            result.Message = "Suggestions retrieved";
            result.Data = rows;
        }
        catch (Exception ex)
        {
            result.Success = false;
            result.Message = ex.Message;
        }
        return result;
    }

    public async Task<ApiResult> CreateAsync(BookingCreateModel model)
    {
        var result = new ApiResult();
        try
        {
            var bookingNoRow = await BaseDataProvider.QuerySingleAsync<BookingNoRow>("SP_GetNextBookingNo");
            var bookingNo = !string.IsNullOrWhiteSpace(bookingNoRow?.BookingNo)
                ? bookingNoRow!.BookingNo
                : $"BK{DateTime.Now:yyyyMMddHHmmss}";

            var p = new DynamicParameters();
            p.Add("CompanyID", model.CompanyID);
            p.Add("BranchID", model.BranchID > 0 ? model.BranchID : (int?)null);
            p.Add("BookingNo", bookingNo);
            p.Add("CustomerID", model.CustomerID);
            p.Add("BookingCreatedBy", model.BookingCreatedBy);
            p.Add("BookingDate", model.BookingDate.Date);
            p.Add("StartDate", model.StartDate.Date);
            p.Add("EndDate", model.EndDate.Date);
            p.Add("DeliveryDate", model.DeliveryDate.Date);
            p.Add("ReturnDate", model.ReturnDate.Date);
            p.Add("RentDays", model.RentDays);
            p.Add("TotalRentAmount", model.TotalRentAmount);
            p.Add("DiscountAmount", model.DiscountAmount);
            p.Add("DepositAmount", model.DepositAmount);
            p.Add("AdvanceAmount", model.AdvanceAmount);
            p.Add("RemainingAmount", model.RemainingAmount);
            p.Add("TotalAmount", model.TotalAmount);
            p.Add("ExtraChargePerDay", model.ExtraChargePerDay);
            p.Add("ExtraDays", model.ExtraDays);
            p.Add("ExtraChargeAmount", model.ExtraChargeAmount);
            p.Add("BookingStatus", model.BookingStatus);
            p.Add("PaymentStatus", model.PaymentStatus);
            p.Add("DeliverySession", model.DeliverySession);
            p.Add("ReturnSession", model.ReturnSession);
            p.Add("Notes", model.Notes);
            p.Add("BookingDetailsJson", JsonSerializer.Serialize(model.Items, SqlJsonOptions));

            var response = await BaseDataProvider.QuerySingleAsync<SpResponse>("SP_AddBooking", p);
            result.Success = response != null && response.Success == 1;
            result.Message = string.IsNullOrWhiteSpace(response?.Message)
                ? (result.Success ? "Booking saved" : "Booking save failed")
                : response!.Message;
            result.Data = response;
        }
        catch (Exception ex)
        {
            result.Success = false;
            result.Message = ex.Message;
        }
        return result;
    }

    public async Task<ApiResult> UpdateAsync(BookingUpdateModel model)
    {
        var result = new ApiResult();
        try
        {
            var deliveryDate = CleanDate(model.DeliveryDate) ?? DateTime.Today;
            var returnDate = CleanDate(model.ReturnDate) ?? deliveryDate.AddDays(1);
            var bookingDate = CleanDate(model.BookingDate) ?? DateTime.Today;
            var startDate = CleanDate(model.StartDate) ?? deliveryDate;
            var endDate = CleanDate(model.EndDate) ?? returnDate;

            var p = new DynamicParameters();
            p.Add("BookingID", model.BookingID);
            p.Add("CustomerID", model.CustomerID);
            p.Add("CustomerName", model.CustomerName);
            p.Add("ContactNo1", model.ContactNo1);
            p.Add("ContactNo2", model.ContactNo2);
            p.Add("Address", model.Address);
            p.Add("City", model.City);
            p.Add("BookingDate", bookingDate.Date);
            p.Add("StartDate", startDate.Date);
            p.Add("EndDate", endDate.Date);
            p.Add("DeliveryDate", deliveryDate.Date);
            p.Add("ReturnDate", returnDate.Date);
            p.Add("DeliverySession", model.DeliverySession);
            p.Add("ReturnSession", model.ReturnSession);
            p.Add("RentDays", model.RentDays);
            p.Add("TotalRentAmount", model.TotalRentAmount);
            p.Add("DiscountAmount", model.DiscountAmount);
            p.Add("DepositAmount", model.DepositAmount);
            p.Add("AdvanceAmount", model.AdvanceAmount);
            p.Add("RemainingAmount", model.RemainingAmount);
            p.Add("TotalAmount", model.TotalAmount);
            p.Add("ExtraChargePerDay", model.ExtraChargePerDay);
            p.Add("ExtraDays", model.ExtraDays);
            p.Add("ExtraChargeAmount", model.ExtraChargeAmount);
            p.Add("BookingStatus", model.BookingStatus);
            p.Add("PaymentStatus", model.PaymentStatus);
            p.Add("Notes", model.Notes);
            p.Add("BookingDetailsJson", model.Items?.Count > 0 ? JsonSerializer.Serialize(model.Items, SqlJsonOptions) : null);

            var response = await BaseDataProvider.QuerySingleAsync<SpResponse>("SP_UpdateBooking", p);
            result.Success = response?.Success == 1;
            result.Message = response?.Message ?? "Update failed";
            result.Data = response;
        }
        catch (Exception ex) { result.Message = ex.Message; }
        return result;
    }

    public async Task<ApiResult> DeleteAsync(BookingByIdModel model)
    {
        var result = new ApiResult();
        try
        {
            var p = new DynamicParameters();
            p.Add("BookingID", model.BookingID);
            var response = await BaseDataProvider.QuerySingleAsync<SpResponse>("SP_DeleteBooking", p);
            result.Success = response?.Success == 1;
            result.Message = response?.Message ?? "Delete failed";
        }
        catch (Exception ex) { result.Message = ex.Message; }
        return result;
    }

    public async Task<ApiResult> ProcessReturnAsync(ReturnProcessModel model)
    {
        var result = new ApiResult();
        try
        {
            var p = new DynamicParameters();
            p.Add("BookingID", model.BookingID);
            p.Add("ActualReturnDate", model.ActualReturnDate.Date);
            p.Add("DamageDeductionAmount", model.DamageDeductionAmount);
            p.Add("ReturnNotes", model.ReturnNotes);
            p.Add("DamageImage", model.DamageImage);
            var response = await BaseDataProvider.QuerySingleAsync<SpResponse>("SP_ProcessReturn", p);
            result.Success = response?.Success == 1;
            result.Message = response?.Message ?? (result.Success ? "Return processed" : "Return failed");
            result.Data = response;
        }
        catch (Exception ex) { result.Message = ex.Message; }
        return result;
    }

    public async Task<ApiResult> UpdateDamageImageAsync(DamagePicUpdateModel model)
    {
        var result = new ApiResult();
        try
        {
            const string sql = @"
UPDATE tblBookings
SET DamageImage = NULLIF(LTRIM(RTRIM(@DamageImage)), '')
WHERE BookingID = @BookingID AND IsDeleted = 0;";
            using var conn = new Microsoft.Data.SqlClient.SqlConnection(AppConfiguration.ConnectionString);
            var rows = await conn.ExecuteAsync(sql, new { model.BookingID, model.DamageImage });
            result.Success = rows > 0;
            result.Message = result.Success ? "Damage photos updated" : "Booking not found";
            result.Data = new { model.BookingID, model.DamageImage };
        }
        catch (Exception ex) { result.Message = ex.Message; }
        return result;
    }

    public async Task<ApiResult> CheckAvailabilityAsync(AvailabilityRequestModel model)
    {
        var result = new ApiResult();
        try
        {
            var p = new DynamicParameters();
            p.Add("ProductCode", model.ProductCode);
            p.Add("DeliveryDate", model.DeliveryDate.Date);
            p.Add("ReturnDate", model.ReturnDate.Date);
            p.Add("ExcludeBookingID", model.ExcludeBookingID);
            var response = await BaseDataProvider.QuerySingleAsync<AvailabilityResponseModel>("SP_CheckProductAvailability", p);
            result.Success = response != null;
            result.Message = response?.Message ?? "Check failed";
            result.Data = response;
        }
        catch (Exception ex) { result.Message = ex.Message; }
        return result;
    }

    public async Task<ApiResult> GetProductStatusByCodeAsync(string code, DateTime? deliveryDate = null, DateTime? returnDate = null)
    {
        var result = new ApiResult();
        try
        {
            var p = new DynamicParameters();
            p.Add("ProductCode", code);
            p.Add("DeliveryDate", deliveryDate?.Date);
            p.Add("ReturnDate", returnDate?.Date);
            using var multi = await BaseDataProvider.QueryMultipleAsync("SP_GetProductStatusByCode", p);
            var product = await multi.ReadFirstOrDefaultAsync<dynamic>();
            var currentBooking = await multi.ReadFirstOrDefaultAsync<dynamic>();
            var bookings = (await multi.ReadAsync<dynamic>()).ToList();

            result.Success = true;
            result.Data = new
            {
                Product = product,
                IsAvailable = currentBooking == null,
                Status = currentBooking == null ? "Available" : "Not Available",
                CurrentBooking = currentBooking,
                AllBookings = bookings
            };
        }
        catch (Exception ex) { result.Message = ex.Message; }
        return result;
    }

    public async Task<ApiResult> GetNextBookingNoAsync()
    {
        var result = new ApiResult();
        try
        {
            var data = await BaseDataProvider.QuerySingleAsync<dynamic>("SP_GetNextBookingNo");
            result.Success = true;
            result.Data = data;
        }
        catch (Exception ex) { result.Message = ex.Message; }
        return result;
    }

    public async Task<ApiResult> AddPaymentAsync(PaymentCreateModel model)
    {
        var result = new ApiResult();
        try
        {
            var p = new DynamicParameters();
            p.Add("CompanyID", model.CompanyID);
            p.Add("BookingID", model.BookingID);
            p.Add("PaymentType", model.PaymentType);
            p.Add("PaymentMode", model.PaymentMode);
            p.Add("PaymentAmount", model.PaymentAmount);
            p.Add("TransactionNo", model.TransactionNo);
            p.Add("Notes", model.Notes);
            p.Add("CreatedBy", model.CreatedBy);
            var response = await BaseDataProvider.QuerySingleAsync<SpResponse>("SP_AddPayment", p);
            result.Success = response?.Success == 1;
            result.Message = response?.Message ?? "Payment failed";
            result.Data = response;
        }
        catch (Exception ex) { result.Message = ex.Message; }
        return result;
    }
}
