-- Run after CompanyBranch_Structure.sql
USE DB_A6B32D_LabelManagement;
GO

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
END
GO
