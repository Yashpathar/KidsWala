import { CommonModule, CurrencyPipe, DatePipe } from '@angular/common';
import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AlertService } from '../../../core/services/alert.service';
import { AuthService } from '../../../core/services/auth.service';
import {
  AttendanceRecord,
  AttendanceStatus,
  StaffAttendanceService,
  StaffAttendanceSummaryItem
} from '../../../core/services/staff-attendance.service';
import { CustomDatePickerComponent } from '../../../shared/components/custom-date-picker/custom-date-picker.component';

@Component({
  selector: 'app-staff-attendance',
  standalone: true,
  imports: [CommonModule, CurrencyPipe, DatePipe, FormsModule, RouterLink, CustomDatePickerComponent],
  templateUrl: './staff-attendance.component.html',
  styleUrl: './staff-attendance.component.scss'
})
export class StaffAttendanceComponent implements OnInit, OnDestroy {
  private attendanceService = inject(StaffAttendanceService);
  private alert = inject(AlertService);
  auth = inject(AuthService);

  status: AttendanceStatus | null = null;
  allRecords: AttendanceRecord[] = [];
  staffSummary: StaffAttendanceSummaryItem[] = [];

  fromDate = this.todayStr();
  toDate = this.todayStr();
  selectedUserId: number | null = null;
  punchNotes = '';

  loadingStatus = true;
  loadingList = true;
  punchSaving = false;
  now = new Date();
  private clockTimer?: ReturnType<typeof setInterval>;

  ngOnInit() {
    this.loadStatus();
    this.loadList();
    this.clockTimer = setInterval(() => {
      this.now = new Date();
    }, 1000);
  }

  ngOnDestroy() {
    if (this.clockTimer) clearInterval(this.clockTimer);
  }

  get filteredRecords(): AttendanceRecord[] {
    if (this.selectedUserId === null) return this.allRecords;
    return this.allRecords.filter(r => r.userID === this.selectedUserId);
  }

  get activeStaffCount(): number {
    return this.staffSummary.filter(s => s.activeNow).length;
  }

  get totalBookingsInRange(): number {
    if (this.selectedUserId !== null) {
      return this.staffSummary.find(s => s.userID === this.selectedUserId)?.bookingCount ?? 0;
    }
    return this.staffSummary.reduce((sum, s) => sum + s.bookingCount, 0);
  }

  get totalMinutesInRange(): number {
    if (this.selectedUserId !== null) {
      return this.staffSummary.find(s => s.userID === this.selectedUserId)?.totalWorkingMinutes ?? 0;
    }
    return this.staffSummary.reduce((sum, s) => sum + s.totalWorkingMinutes, 0);
  }

  get activeElapsedLabel(): string {
    const startStr = this.status?.activeShift?.punchInTime;
    if (!startStr) return '00:00:00';
    const startMs = new Date(startStr).getTime();
    if (Number.isNaN(startMs)) return '00:00:00';
    const diffSec = Math.max(0, Math.floor((this.now.getTime() - startMs) / 1000));
    const h = Math.floor(diffSec / 3600);
    const m = Math.floor((diffSec % 3600) / 60);
    const s = diffSec % 60;
    return [h, m, s].map(v => String(v).padStart(2, '0')).join(':');
  }

  loadStatus() {
    this.loadingStatus = true;
    this.attendanceService.getMyStatus().subscribe({
      next: res => {
        this.loadingStatus = false;
        if (res.success && res.data) {
          this.status = res.data;
        }
      },
      error: () => {
        this.loadingStatus = false;
      }
    });
  }

  loadList() {
    this.loadingList = true;
    this.attendanceService.getList({
      companyId: this.auth.currentUser()?.companyID,
      branchId: this.auth.currentUser()?.branchID,
      fromDate: this.fromDate,
      toDate: this.toDate
    }).subscribe({
      next: res => {
        this.loadingList = false;
        if (res.success) {
          this.allRecords = res.records;
          this.staffSummary = res.staffSummary;
        } else {
          this.allRecords = [];
          this.staffSummary = [];
        }
      },
      error: () => {
        this.loadingList = false;
      }
    });
  }

  onPunchIn() {
    if (this.punchSaving) return;
    this.punchSaving = true;
    this.attendanceService.punchIn(this.punchNotes).subscribe({
      next: res => {
        this.punchSaving = false;
        if (res.success) {
          if (res.data) this.status = res.data;
          this.punchNotes = '';
          this.alert.toastSuccess(res.message || 'Punched in successfully!');
          this.loadList();
        } else {
          this.alert.toastError(res.message || 'Punch in failed.');
        }
      },
      error: () => {
        this.punchSaving = false;
        this.alert.toastError('Unable to punch in right now.');
      }
    });
  }

  onPunchOut() {
    if (this.punchSaving) return;
    this.punchSaving = true;
    this.attendanceService.punchOut(this.punchNotes).subscribe({
      next: res => {
        this.punchSaving = false;
        if (res.success) {
          if (res.data) this.status = res.data;
          this.punchNotes = '';
          this.alert.toastSuccess(res.message || 'Punched out successfully!');
          this.loadList();
        } else {
          this.alert.toastError(res.message || 'Punch out failed.');
        }
      },
      error: () => {
        this.punchSaving = false;
        this.alert.toastError('Unable to punch out right now.');
      }
    });
  }

  toggleStaff(userId: number) {
    this.selectedUserId = this.selectedUserId === userId ? null : userId;
  }

  setToday() {
    const t = this.todayStr();
    this.fromDate = t;
    this.toDate = t;
    this.loadList();
  }

  setThisMonth() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    this.fromDate = `${y}-${m}-01`;
    this.toDate = this.todayStr();
    this.loadList();
  }

  formatDuration(minutes?: number | null): string {
    return this.attendanceService.formatDuration(minutes);
  }

  liveShiftMinutes(r: AttendanceRecord): number {
    if (r.workingMinutes != null) return r.workingMinutes;
    const startMs = new Date(r.punchInTime).getTime();
    if (Number.isNaN(startMs)) return 0;
    return Math.max(0, Math.round((this.now.getTime() - startMs) / 60000));
  }

  private todayStr(): string {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
}
