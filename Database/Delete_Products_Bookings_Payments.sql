/*==============================================================================
  DELETE ALL PRODUCTS, BOOKINGS, AND PAYMENT HISTORY
  - Clears:
      1) tblBookingDetails
      2) tblPayments
      3) tblBookings
      4) tblNotifications (booking notifications)
      5) tblProducts
  - Reseeds identities to 0
  - PRESERVES:
      - tblCompany, tblBranch, tblUsers, tblRole, tblRoleRights
      - tblCategory, tblSize, tblColor
      - tblCustomers
==============================================================================*/

USE DB_A6B32D_LabelManagement;
GO

SET NOCOUNT ON;

BEGIN TRY
    BEGIN TRANSACTION;

    PRINT '1. Deleting tblBookingDetails...';
    IF OBJECT_ID('tblBookingDetails', 'U') IS NOT NULL
        DELETE FROM tblBookingDetails;

    PRINT '2. Deleting tblPayments...';
    IF OBJECT_ID('tblPayments', 'U') IS NOT NULL
        DELETE FROM tblPayments;

    PRINT '3. Deleting tblBookings...';
    IF OBJECT_ID('tblBookings', 'U') IS NOT NULL
        DELETE FROM tblBookings;

    PRINT '4. Deleting booking notifications from tblNotifications...';
    IF OBJECT_ID('tblNotifications', 'U') IS NOT NULL
        DELETE FROM tblNotifications;

    PRINT '5. Deleting tblProducts...';
    IF OBJECT_ID('tblProducts', 'U') IS NOT NULL
        DELETE FROM tblProducts;

    -- Reseed IDs
    IF OBJECT_ID('tblBookingDetails', 'U') IS NOT NULL AND EXISTS (SELECT 1 FROM sys.identity_columns WHERE object_id = OBJECT_ID('tblBookingDetails'))
        DBCC CHECKIDENT ('tblBookingDetails', RESEED, 0);

    IF OBJECT_ID('tblPayments', 'U') IS NOT NULL AND EXISTS (SELECT 1 FROM sys.identity_columns WHERE object_id = OBJECT_ID('tblPayments'))
        DBCC CHECKIDENT ('tblPayments', RESEED, 0);

    IF OBJECT_ID('tblBookings', 'U') IS NOT NULL AND EXISTS (SELECT 1 FROM sys.identity_columns WHERE object_id = OBJECT_ID('tblBookings'))
        DBCC CHECKIDENT ('tblBookings', RESEED, 0);

    IF OBJECT_ID('tblNotifications', 'U') IS NOT NULL AND EXISTS (SELECT 1 FROM sys.identity_columns WHERE object_id = OBJECT_ID('tblNotifications'))
        DBCC CHECKIDENT ('tblNotifications', RESEED, 0);

    IF OBJECT_ID('tblProducts', 'U') IS NOT NULL AND EXISTS (SELECT 1 FROM sys.identity_columns WHERE object_id = OBJECT_ID('tblProducts'))
        DBCC CHECKIDENT ('tblProducts', RESEED, 0);

    COMMIT TRANSACTION;
    PRINT 'Successfully deleted all Products, Bookings, and Payment History.';
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    PRINT 'Error occurred during deletion: ' + ERROR_MESSAGE();
    THROW;
END CATCH;
GO
