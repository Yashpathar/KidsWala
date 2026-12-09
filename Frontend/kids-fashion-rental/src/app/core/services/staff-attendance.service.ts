import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ApiService } from './api.service';
import { asArray, asRecord, normalizeRow, normalizeRows } from '../models/api.models';

export interface AttendanceRecord {
  attendanceID: number;
  companyID: number;
  branchID?: number;
  userID: number;
  fullName: string;
  username: string;
  roleName: string;
  branchName: string;
  attendanceDate: string;
  punchInTime: string;
  punchOutTime?: string;
  workingMinutes?: number;
  bookingCount: number;
  totalRentAmount: number;
  notes?: string;
}

export interface StaffAttendanceSummaryItem {
  userID: number;
  fullName: string;
  roleName: string;
  presentDays: number;
  totalShifts: number;
  activeNow: boolean;
  totalWorkingMinutes: number;
  bookingCount: number;
  totalRentAmount: number;
}

export interface AttendanceStatus {
  isPunchedIn: boolean;
  todayBookingCount: number;
  todayShiftCount: number;
  monthPresentDays: number;
  activeShift: AttendanceRecord | null;
  latestTodayShift: AttendanceRecord | null;
}

@Injectable({ providedIn: 'root' })
export class StaffAttendanceService {
  private api = inject(ApiService);

  getMyStatus(): Observable<{ success: boolean; message: string; data: AttendanceStatus | null }> {
    return this.api.get<unknown>('/staff-attendance/status').pipe(
      map(r => ({
        success: r.success,
        message: r.message,
        data: r.success && r.data ? this.mapStatus(r.data) : null
      }))
    );
  }

  punchIn(notes?: string): Observable<{ success: boolean; message: string; data: AttendanceStatus | null }> {
    return this.api.post<unknown>('/staff-attendance/punch-in', { notes: notes || '' }).pipe(
      map(r => ({
        success: r.success,
        message: r.message,
        data: r.success && r.data ? this.mapStatus(r.data) : null
      }))
    );
  }

  punchOut(notes?: string): Observable<{ success: boolean; message: string; data: AttendanceStatus | null }> {
    return this.api.post<unknown>('/staff-attendance/punch-out', { notes: notes || '' }).pipe(
      map(r => ({
        success: r.success,
        message: r.message,
        data: r.success && r.data ? this.mapStatus(r.data) : null
      }))
    );
  }

  getList(params: {
    companyId?: number;
    branchId?: number;
    userId?: number | null;
    fromDate?: string;
    toDate?: string;
  }): Observable<{ success: boolean; message: string; records: AttendanceRecord[]; staffSummary: StaffAttendanceSummaryItem[] }> {
    return this.api.get<unknown>('/staff-attendance/list', {
      companyId: params.companyId,
      branchId: params.branchId,
      userId: params.userId || undefined,
      fromDate: params.fromDate || undefined,
      toDate: params.toDate || undefined
    }).pipe(
      map(r => {
        if (!r.success || !r.data) {
          return { success: false, message: r.message || 'Failed to load attendance.', records: [], staffSummary: [] };
        }
        const d = normalizeRow(asRecord(r.data));
        const records = normalizeRows(asArray(d['records'])).map(x => this.mapRecord(x));
        const staffSummary = normalizeRows(asArray(d['staffSummary'])).map(x => ({
          userID: Number(x['userID'] ?? 0),
          fullName: String(x['fullName'] ?? ''),
          roleName: String(x['roleName'] ?? 'Staff'),
          presentDays: Number(x['presentDays'] ?? 0),
          totalShifts: Number(x['totalShifts'] ?? 0),
          activeNow: Boolean(x['activeNow']),
          totalWorkingMinutes: Number(x['totalWorkingMinutes'] ?? 0),
          bookingCount: Number(x['bookingCount'] ?? 0),
          totalRentAmount: Number(x['totalRentAmount'] ?? 0)
        }));
        return { success: true, message: r.message, records, staffSummary };
      })
    );
  }

  formatDuration(minutes?: number | null): string {
    const mins = Math.max(0, Math.round(Number(minutes ?? 0)));
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h > 0 && m > 0) return `${h}h ${m}m`;
    if (h > 0) return `${h}h`;
    return `${m}m`;
  }

  private mapStatus(raw: unknown): AttendanceStatus {
    const d = normalizeRow(asRecord(raw));
    const activeRaw = d['activeShift'];
    const latestRaw = d['latestTodayShift'];
    return {
      isPunchedIn: Boolean(d['isPunchedIn']),
      todayBookingCount: Number(d['todayBookingCount'] ?? 0),
      todayShiftCount: Number(d['todayShiftCount'] ?? 0),
      monthPresentDays: Number(d['monthPresentDays'] ?? 0),
      activeShift: activeRaw ? this.mapRecord(normalizeRow(asRecord(activeRaw))) : null,
      latestTodayShift: latestRaw ? this.mapRecord(normalizeRow(asRecord(latestRaw))) : null
    };
  }

  private mapRecord(x: Record<string, unknown>): AttendanceRecord {
    return {
      attendanceID: Number(x['attendanceID'] ?? 0),
      companyID: Number(x['companyID'] ?? 0),
      branchID: x['branchID'] != null ? Number(x['branchID']) : undefined,
      userID: Number(x['userID'] ?? 0),
      fullName: String(x['fullName'] ?? ''),
      username: String(x['username'] ?? ''),
      roleName: String(x['roleName'] ?? ''),
      branchName: String(x['branchName'] ?? 'All Branches'),
      attendanceDate: String(x['attendanceDate'] ?? ''),
      punchInTime: String(x['punchInTime'] ?? ''),
      punchOutTime: x['punchOutTime'] ? String(x['punchOutTime']) : undefined,
      workingMinutes: x['workingMinutes'] != null ? Number(x['workingMinutes']) : undefined,
      bookingCount: Number(x['bookingCount'] ?? 0),
      totalRentAmount: Number(x['totalRentAmount'] ?? 0),
      notes: x['notes'] ? String(x['notes']) : undefined
    };
  }
}
