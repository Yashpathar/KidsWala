/*==============================================================================
  Notification_Seen_Today_Fix.sql
  - Header notifications show only current day & unseen (Not Seen) notifications
  - Support Seen / Not Seen status toggle and Mark All Seen
==============================================================================*/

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

CREATE OR ALTER PROCEDURE SP_MarkNotificationRead
    @NotificationID INT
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
