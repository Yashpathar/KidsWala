using Dapper;
using KidsFashionRental.API.Common;
using KidsFashionRental.API.IRepository;
using KidsFashionRental.API.Model;
using Microsoft.Data.SqlClient;

namespace KidsFashionRental.API.Repository;

public class DashboardRepository : IDashboardRepository
{
    private static bool _paymentProcEnsured;
    private static readonly object _procLock = new();

    private static DateTime? CleanDate(DateTime? dt) =>
        dt.HasValue && dt.Value.Year >= 1753 && dt.Value.Year <= 9999 ? dt.Value : null;

    private static void EnsurePaymentReportProc()
    {
        if (_paymentProcEnsured) return;
        lock (_procLock)
        {
            if (_paymentProcEnsured) return;
            using var conn = new SqlConnection(AppConfiguration.ConnectionString);
            conn.Open();
            using var checkCmd = conn.CreateCommand();
            checkCmd.CommandText = @"
SELECT COUNT(*)
FROM INFORMATION_SCHEMA.PARAMETERS
WHERE SPECIFIC_NAME = 'SP_PaymentReport' AND PARAMETER_NAME = '@BranchID';";
            var hasBranchParam = Convert.ToInt32(checkCmd.ExecuteScalar() ?? 0) > 0;
            if (!hasBranchParam)
            {
                using var alterCmd = conn.CreateCommand();
                alterCmd.CommandText = @"
CREATE OR ALTER PROCEDURE dbo.SP_PaymentReport
    @CompanyID INT = NULL,
    @BranchID INT = NULL,
    @ReportDate DATE = NULL,
    @FilterUserID INT = NULL,
    @FromDate DATE = NULL,
    @ToDate DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF @FromDate IS NOT NULL AND @FromDate < '1753-01-01' SET @FromDate = NULL;
    IF @ToDate IS NOT NULL AND @ToDate < '1753-01-01' SET @ToDate = NULL;
    IF @ReportDate IS NOT NULL AND @ReportDate < '1753-01-01' SET @ReportDate = NULL;

    IF @FromDate IS NULL AND @ToDate IS NULL AND @ReportDate IS NOT NULL
    BEGIN
        SET @FromDate = @ReportDate;
        SET @ToDate = @ReportDate;
    END

    SELECT P.PaymentID, B.BookingNo, P.PaymentType, P.PaymentMode, P.PaymentAmount,
           P.PaymentDate, P.TransactionNo
    FROM tblPayments P
    INNER JOIN tblBookings B ON P.BookingID = B.BookingID
    WHERE ISNULL(B.IsDeleted, 0) = 0
      AND (@FromDate IS NULL OR CAST(P.PaymentDate AS DATE) >= @FromDate)
      AND (@ToDate IS NULL OR CAST(P.PaymentDate AS DATE) <= @ToDate)
      AND (@CompanyID IS NULL OR @CompanyID = 0 OR P.CompanyID = @CompanyID OR B.CompanyID = @CompanyID)
      AND (@BranchID IS NULL OR @BranchID = 0 OR B.BranchID = @BranchID)
      AND (@FilterUserID IS NULL OR @FilterUserID = 0 OR B.BookingCreatedBy = @FilterUserID)
    ORDER BY P.PaymentDate DESC, P.PaymentID DESC;
END";
                alterCmd.ExecuteNonQuery();
            }
            _paymentProcEnsured = true;
        }
    }

    public async Task<ApiResult> GetCountsAsync(ReportFilterModel filter)
    {
        var result = new ApiResult();
        try
        {
            var p = new DynamicParameters();
            p.Add("CompanyID", filter.CompanyID);
            p.Add("BranchID", filter.BranchID);
            p.Add("FilterUserID", filter.FilterUserID);
            var data = await BaseDataProvider.QuerySingleAsync<DashboardCountsModel>("SP_DashboardCounts", p);
            result.Success = true;
            result.Data = data;
            result.Message = "Dashboard loaded";
        }
        catch (Exception ex) { result.Message = ex.Message; }
        return result;
    }

    public async Task<ApiResult> GetMonthlyIncomeAsync(ReportFilterModel filter)
    {
        var result = new ApiResult();
        try
        {
            var p = new DynamicParameters();
            p.Add("CompanyID", filter.CompanyID);
            p.Add("BranchID", filter.BranchID);
            p.Add("FilterUserID", filter.FilterUserID);
            var data = await BaseDataProvider.QueryAsync<ChartDataModel>("SP_MonthlyIncome", p);
            result.Success = true;
            result.Data = data;
        }
        catch (Exception ex) { result.Message = ex.Message; }
        return result;
    }

    public async Task<ApiResult> GetBookingStatusChartAsync(ReportFilterModel filter)
    {
        var result = new ApiResult();
        try
        {
            var p = new DynamicParameters();
            p.Add("CompanyID", filter.CompanyID);
            p.Add("BranchID", filter.BranchID);
            p.Add("FilterUserID", filter.FilterUserID);
            var data = await BaseDataProvider.QueryAsync<ChartDataModel>("SP_BookingStatusChart", p);
            result.Success = true;
            result.Data = data;
        }
        catch (Exception ex) { result.Message = ex.Message; }
        return result;
    }

    public async Task<ApiResult> TodayDeliveryReportAsync(ReportFilterModel filter)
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
            p.Add("ReportDate", reportDate);
            p.Add("FromDate", fromDate);
            p.Add("ToDate", toDate);
            p.Add("FilterUserID", filter.FilterUserID);
            var data = await BaseDataProvider.QueryAsync<object>("SP_TodayDeliveryReport", p);
            result.Success = true;
            result.Data = data;
            result.Message = "Delivery report loaded";
        }
        catch (Exception ex) { result.Message = ex.Message; }
        return result;
    }

    public async Task<ApiResult> TodayReturnReportAsync(ReportFilterModel filter)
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
            p.Add("ReportDate", reportDate);
            p.Add("FromDate", fromDate);
            p.Add("ToDate", toDate);
            p.Add("FilterUserID", filter.FilterUserID);
            var data = await BaseDataProvider.QueryAsync<TodayReturnReportModel>("SP_TodayReturnReport", p);
            result.Success = true;
            result.Data = data;
            result.Message = "Return report loaded";
        }
        catch (Exception ex) { result.Message = ex.Message; }
        return result;
    }

    public async Task<ApiResult> GetTopProductsAsync(ReportFilterModel filter, int topN = 5)
    {
        var result = new ApiResult();
        try
        {
            var p = new DynamicParameters();
            p.Add("CompanyID", filter.CompanyID);
            p.Add("BranchID", filter.BranchID);
            p.Add("FilterUserID", filter.FilterUserID);
            p.Add("TopN", topN);
            var data = await BaseDataProvider.QueryAsync<TopProductModel>("SP_TopProducts", p);
            result.Success = true;
            result.Data = data;
        }
        catch (Exception ex) { result.Message = ex.Message; }
        return result;
    }

    public async Task<ApiResult> GetSummaryAsync(ReportFilterModel filter)
    {
        var result = new ApiResult();
        try
        {
            var reportDate = CleanDate(filter.ReportDate) ?? DateTime.Today;

            var p = new DynamicParameters();
            p.Add("CompanyID", filter.CompanyID);
            p.Add("BranchID", filter.BranchID);
            p.Add("ReportDate", reportDate);
            p.Add("FromDate", reportDate);
            p.Add("ToDate", reportDate);
            p.Add("FilterUserID", filter.FilterUserID);

            var counts = await GetCountsAsync(filter);
            var income = await GetMonthlyIncomeAsync(filter);
            var status = await GetBookingStatusChartAsync(filter);
            var top = await GetTopProductsAsync(filter, 5);
            var deliveries = await BaseDataProvider.QueryAsync<TodayDeliveryDashModel>("SP_TodayDeliveryReport", p);
            var returnRows = await BaseDataProvider.QueryAsync<TodayReturnDashModel>("SP_TodayReturnReport", p);

            var countsModel = counts.Data as DashboardCountsModel ?? new DashboardCountsModel();
            countsModel.NetProfit = countsModel.TotalIncome - countsModel.TotalExpenses;

            result.Success = counts.Success;
            result.Message = counts.Message;
            result.Data = new DashboardSummaryModel
            {
                Counts = countsModel,
                MonthlyIncome = income.Data as List<ChartDataModel> ?? [],
                BookingStatus = status.Data as List<ChartDataModel> ?? [],
                TopProducts = top.Data as List<TopProductModel> ?? [],
                TodayDeliveries = deliveries,
                TodayReturns = returnRows
            };
        }
        catch (Exception ex) { result.Message = ex.Message; }
        return result;
    }

    public Task<ApiResult> PaymentReportAsync(ReportFilterModel filter)
    {
        EnsurePaymentReportProc();
        var reportDate = CleanDate(filter.ReportDate);
        var fromDate = CleanDate(filter.FromDate) ?? reportDate;
        var toDate = CleanDate(filter.ToDate) ?? reportDate;

        var p = new DynamicParameters();
        p.Add("CompanyID", filter.CompanyID);
        p.Add("BranchID", filter.BranchID);
        p.Add("ReportDate", reportDate);
        p.Add("FromDate", fromDate);
        p.Add("ToDate", toDate);
        p.Add("FilterUserID", filter.FilterUserID);
        return RepositoryHelper.QueryListAsync<object>("SP_PaymentReport", p);
    }
}
