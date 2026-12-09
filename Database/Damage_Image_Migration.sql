/* Add DamageImage support to tblBookings, SP_ProcessReturn, and SP_TodayReturnReport */
USE DB_A6B32D_LabelManagement;
GO

IF COL_LENGTH('tblBookings', 'DamageImage') IS NULL
    ALTER TABLE tblBookings ADD DamageImage NVARCHAR(MAX) NULL;
GO

CREATE OR ALTER PROCEDURE SP_ProcessReturn
    @BookingID INT,
    @ActualReturnDate DATE,
    @DamageDeductionAmount DECIMAL(18,2) = 0,
    @ReturnNotes NVARCHAR(MAX) = NULL,
    @DamageImage NVARCHAR(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @ReturnDate DATE, @ExtraChargePerDay DECIMAL(18,2),
                @TotalRent DECIMAL(18,2), @Deposit DECIMAL(18,2),
                @ExtraDays INT = 0, @LateCharge DECIMAL(18,2) = 0,
                @Damage DECIMAL(18,2) = 0, @Refund DECIMAL(18,2), @Profit DECIMAL(18,2),
                @Status VARCHAR(50), @BookingStatus VARCHAR(50);

        SELECT @ReturnDate = ReturnDate,
               @ExtraChargePerDay = ISNULL(ExtraChargePerDay, 0),
               @TotalRent = TotalRentAmount,
               @Deposit = DepositAmount,
               @BookingStatus = BookingStatus
        FROM tblBookings
        WHERE BookingID = @BookingID AND IsDeleted = 0;

        IF @BookingStatus IS NULL
        BEGIN
            SELECT 0 AS Success, 'Booking not found' AS Message;
            ROLLBACK;
            RETURN;
        END

        IF @BookingStatus <> 'Delivered'
        BEGIN
            SELECT 0 AS Success, 'Only delivered bookings can be returned' AS Message;
            ROLLBACK;
            RETURN;
        END

        SET @Damage = CASE WHEN @DamageDeductionAmount < 0 THEN 0
                           WHEN @DamageDeductionAmount > @Deposit THEN @Deposit
                           ELSE @DamageDeductionAmount END;

        IF @ActualReturnDate > @ReturnDate
        BEGIN
            SET @ExtraDays = DATEDIFF(DAY, @ReturnDate, @ActualReturnDate);
            SET @LateCharge = @ExtraDays * @ExtraChargePerDay;
            SET @TotalRent = @TotalRent + @LateCharge;
            SET @Status = 'Late Returned';
        END
        ELSE
            SET @Status = 'Returned';

        SET @Refund = @Deposit - @LateCharge - @Damage;
        IF @Refund < 0 SET @Refund = 0;
        SET @Profit = @TotalRent;

        UPDATE tblBookings SET
            ActualReturnDate = @ActualReturnDate,
            ExtraDays = @ExtraDays,
            ExtraChargeAmount = @LateCharge,
            DamageDeductionAmount = @Damage,
            TotalRentAmount = @TotalRent,
            FinalRefundAmount = @Refund,
            FinalProfitAmount = @Profit,
            BookingStatus = @Status,
            PaymentStatus = 'Completed',
            DamageImage = CASE
                WHEN @DamageImage IS NOT NULL AND LTRIM(RTRIM(@DamageImage)) <> '' THEN @DamageImage
                ELSE DamageImage
            END,
            Notes = CASE
                WHEN @ReturnNotes IS NOT NULL AND LTRIM(RTRIM(@ReturnNotes)) <> ''
                THEN ISNULL(Notes + CHAR(10), '') + @ReturnNotes
                ELSE Notes
            END
        WHERE BookingID = @BookingID;

        UPDATE P SET IsAvailable = 1, CurrentBookingID = NULL, NextAvailableDate = GETDATE()
        FROM tblProducts P
        INNER JOIN tblBookingDetails BD ON P.ProductID = BD.ProductID
        WHERE BD.BookingID = @BookingID;

        COMMIT;
        SELECT 1 AS Success, 'Return Processed' AS Message,
               @ExtraDays AS ExtraDays,
               @LateCharge AS ExtraChargeAmount,
               @Damage AS DamageDeductionAmount,
               @Refund AS FinalRefundAmount,
               @Profit AS FinalProfitAmount;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK;
        SELECT 0 AS Success, ERROR_MESSAGE() AS Message;
    END CATCH
END
GO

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
END
GO
