import { CommonModule, CurrencyPipe, DatePipe } from '@angular/common';
import { Component, HostListener, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AlertService } from '../../../core/services/alert.service';
import { ApiService } from '../../../core/services/api.service';
import { AuthService } from '../../../core/services/auth.service';
import { BookingReturnService } from '../../../core/services/booking-return.service';
import { DamagePicService } from '../../../core/services/damage-pic.service';
import { ImageLightboxService } from '../../../core/services/image-lightbox.service';
import { computeReturnRefund } from '../../../core/utils/booking-return.util';
import { getImageUrl, handleImageError } from '../../../core/utils/image.utils';
import { CustomDatePickerComponent } from '../../../shared/components/custom-date-picker/custom-date-picker.component';
import { DamagePicUploaderComponent } from '../../../shared/components/damage-pic-uploader/damage-pic-uploader.component';
import { asArray, normalizeRow, pickField, pickId } from '../../../core/models/api.models';

export interface CalendarBookingItem {
  bookingID: number;
  bookingNo: string;
  customerName: string;
  bookedByName: string;
  productCode: string;
  productName: string;
  bookingDate: string;
  deliveryDate: string;
  returnDate: string;
  actualReturnDate: string;
  deliverySession: string;
  returnSession: string;
  totalRentAmount: number;
  depositAmount: number;
  advanceAmount: number;
  extraChargePerDay: number;
  totalAmount: number;
  remainingAmount: number;
  bookingStatus: string;
  paymentStatus: string;
  damageImage: string;
  notes: string;
  companyID?: number;
}

export interface CalendarDayCell {
  dateKey: string;
  dateObj: Date;
  dayNumber: number;
  dayShort: string;
  dayLong: string;
  inCurrentMonth: boolean;
  isToday: boolean;
  deliveryCount: number;
  deliveryDoneCount: number;
  deliveryPendingCount: number;
  returnCount: number;
  returnDoneCount: number;
  returnPendingCount: number;
  bookedCount: number;
  totalActivity: number;
  hasPendingWork: boolean;
  isAllDone: boolean;
}

@Component({
  selector: 'app-booking-calendar',
  standalone: true,
  imports: [CommonModule, CurrencyPipe, DatePipe, FormsModule, RouterLink, CustomDatePickerComponent, DamagePicUploaderComponent],
  templateUrl: './booking-calendar.component.html',
  styleUrl: './booking-calendar.component.scss'
})
export class BookingCalendarComponent implements OnInit {
  private api = inject(ApiService);
  private bookingReturn = inject(BookingReturnService);
  private damagePic = inject(DamagePicService);
  private alert = inject(AlertService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  auth = inject(AuthService);
  lightbox = inject(ImageLightboxService);

  readonly weekDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  loading = false;
  allBookings: CalendarBookingItem[] = [];

  currentYear = new Date().getFullYear();
  currentMonth = new Date().getMonth(); // 0-indexed
  mobileActiveOnly = false;

  selectedDateKey = '';
  dayFilterTab: 'all' | 'delivery' | 'return' | 'booked' = 'all';

  deliveryOpen = false;
  returnOpen = false;
  flowSaving = false;
  activeBooking: CalendarBookingItem | null = null;
  activeBookingItems: any[] = [];
  activeBookingRentDays = 1;

  deliveryAmount = 0;
  deliveryRentPart = 0;
  deliveryDepositPart = 0;
  deliveryMode: 'Cash' | 'Online' = 'Cash';
  deliveryTxn = '';

  scheduledReturnDate = '';
  returnDate = '';
  damageDeduction = 0;
  returnNotes = '';
  modalDamageImages: string[] = [];
  lateCharge = 0;
  extraDays = 0;
  returnIsEarly = false;
  returnIsLate = false;
  refundAmount = 0;
  refundManual = false;
  returnMode: 'Cash' | 'Online' = 'Cash';
  returnTxn = '';

  @HostListener('document:keydown.escape')
  onEsc() {
    if ((this.deliveryOpen || this.returnOpen) && !this.flowSaving) {
      this.closeFlowModal();
    }
  }

  ngOnInit() {
    this.route.queryParamMap.subscribe(params => {
      const d = (params.get('date') || '').trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(d)) {
        this.selectedDateKey = d;
        const parsed = new Date(d + 'T00:00:00');
        if (!Number.isNaN(parsed.getTime())) {
          this.currentYear = parsed.getFullYear();
          this.currentMonth = parsed.getMonth();
        }
      } else {
        this.selectedDateKey = '';
      }
    });

    this.loadBookings();
  }

  loadBookings() {
    this.loading = true;
    this.api.get<unknown>('/booking', {
      companyId: this.auth.currentUser()?.companyID
    }).subscribe({
      next: r => {
        this.loading = false;
        if (r.success) {
          this.allBookings = asArray<unknown>(r.data).map(row => this.mapRow(row));
        } else {
          this.allBookings = [];
        }
      },
      error: () => {
        this.loading = false;
        this.allBookings = [];
      }
    });
  }

  private mapRow(raw: unknown): CalendarBookingItem {
    const r = normalizeRow(raw);
    return {
      bookingID: pickId(r, 'bookingID', 'BookingID'),
      bookingNo: String(pickField<string>(r, 'bookingNo', 'BookingNo') ?? ''),
      customerName: String(pickField<string>(r, 'customerName', 'CustomerName') ?? ''),
      bookedByName: String(pickField<string>(r, 'bookedByName', 'BookedByName') ?? ''),
      productCode: String(pickField<string>(r, 'productCode', 'ProductCode') ?? ''),
      productName: String(pickField<string>(r, 'productName', 'ProductName') ?? ''),
      bookingDate: String(pickField(r, 'bookingDate', 'BookingDate') ?? '').slice(0, 10),
      deliveryDate: String(pickField(r, 'deliveryDate', 'DeliveryDate') ?? '').slice(0, 10),
      returnDate: String(pickField(r, 'returnDate', 'ReturnDate') ?? '').slice(0, 10),
      actualReturnDate: String(pickField(r, 'actualReturnDate', 'ActualReturnDate') ?? '').slice(0, 10),
      deliverySession: String(pickField<string>(r, 'deliverySession', 'DeliverySession') ?? ''),
      returnSession: String(pickField<string>(r, 'returnSession', 'ReturnSession') ?? ''),
      totalRentAmount: Number(pickField(r, 'totalRentAmount', 'TotalRentAmount') ?? 0),
      depositAmount: Number(pickField(r, 'depositAmount', 'DepositAmount') ?? 0),
      advanceAmount: Number(pickField(r, 'advanceAmount', 'AdvanceAmount') ?? 0),
      extraChargePerDay: Number(pickField(r, 'extraChargePerDay', 'ExtraChargePerDay') ?? 150),
      totalAmount: Number(pickField(r, 'totalAmount', 'TotalAmount') ?? 0),
      remainingAmount: Number(pickField(r, 'remainingAmount', 'RemainingAmount') ?? 0),
      bookingStatus: String(pickField<string>(r, 'bookingStatus', 'BookingStatus') ?? 'Booked'),
      paymentStatus: String(pickField<string>(r, 'paymentStatus', 'PaymentStatus') ?? 'Pending'),
      damageImage: String(pickField<string>(r, 'damageImage', 'DamageImage') ?? ''),
      notes: String(pickField<string>(r, 'notes', 'Notes') ?? ''),
      companyID: Number(pickField(r, 'companyID', 'CompanyID') ?? 0) || undefined
    };
  }

  get monthTitle(): string {
    return new Date(this.currentYear, this.currentMonth, 1).toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric'
    });
  }

  get calendarCells(): CalendarDayCell[] {
    const firstOfMonth = new Date(this.currentYear, this.currentMonth, 1);
    const startOffset = firstOfMonth.getDay();
    const gridStart = new Date(this.currentYear, this.currentMonth, 1 - startOffset);
    const todayKey = this.toDateKey(new Date());

    const deliveryCounts = new Map<string, number>();
    const deliveryDoneCounts = new Map<string, number>();
    const returnCounts = new Map<string, number>();
    const returnDoneCounts = new Map<string, number>();
    const bookedCounts = new Map<string, number>();

    for (const b of this.allBookings) {
      if (String(b.bookingStatus).toLowerCase() === 'cancelled') continue;
      if (b.deliveryDate) {
        deliveryCounts.set(b.deliveryDate, (deliveryCounts.get(b.deliveryDate) ?? 0) + 1);
        if (this.isDeliveryDone(b)) {
          deliveryDoneCounts.set(b.deliveryDate, (deliveryDoneCounts.get(b.deliveryDate) ?? 0) + 1);
        }
      }
      if (b.returnDate) {
        returnCounts.set(b.returnDate, (returnCounts.get(b.returnDate) ?? 0) + 1);
        if (this.isReturnDone(b)) {
          returnDoneCounts.set(b.returnDate, (returnDoneCounts.get(b.returnDate) ?? 0) + 1);
        }
      }
      if (b.bookingDate) {
        bookedCounts.set(b.bookingDate, (bookedCounts.get(b.bookingDate) ?? 0) + 1);
      }
    }

    const cells: CalendarDayCell[] = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
      const key = this.toDateKey(d);
      const del = deliveryCounts.get(key) ?? 0;
      const delDone = deliveryDoneCounts.get(key) ?? 0;
      const delPending = Math.max(0, del - delDone);
      const ret = returnCounts.get(key) ?? 0;
      const retDone = returnDoneCounts.get(key) ?? 0;
      const retPending = Math.max(0, ret - retDone);
      const bkd = bookedCounts.get(key) ?? 0;
      const hasOps = del > 0 || ret > 0;
      cells.push({
        dateKey: key,
        dateObj: d,
        dayNumber: d.getDate(),
        dayShort: this.weekDays[d.getDay()],
        dayLong: d.toLocaleDateString('en-US', { weekday: 'long' }),
        inCurrentMonth: d.getMonth() === this.currentMonth,
        isToday: key === todayKey,
        deliveryCount: del,
        deliveryDoneCount: delDone,
        deliveryPendingCount: delPending,
        returnCount: ret,
        returnDoneCount: retDone,
        returnPendingCount: retPending,
        bookedCount: bkd,
        totalActivity: del + ret + bkd,
        hasPendingWork: hasOps && (delPending > 0 || retPending > 0),
        isAllDone: hasOps && delPending === 0 && retPending === 0
      });
    }
    return cells;
  }

  get currentMonthDays(): CalendarDayCell[] {
    const days = this.calendarCells.filter(c => c.inCurrentMonth);
    return this.mobileActiveOnly ? days.filter(d => d.deliveryCount > 0 || d.returnCount > 0 || d.isToday) : days;
  }

  get monthTotalDeliveries(): number {
    return this.calendarCells.filter(c => c.inCurrentMonth).reduce((s, c) => s + c.deliveryCount, 0);
  }

  get monthDeliveriesDone(): number {
    return this.calendarCells.filter(c => c.inCurrentMonth).reduce((s, c) => s + c.deliveryDoneCount, 0);
  }

  get monthTotalReturns(): number {
    return this.calendarCells.filter(c => c.inCurrentMonth).reduce((s, c) => s + c.returnCount, 0);
  }

  get monthReturnsDone(): number {
    return this.calendarCells.filter(c => c.inCurrentMonth).reduce((s, c) => s + c.returnDoneCount, 0);
  }

  get monthActiveDays(): number {
    return this.calendarCells.filter(c => c.inCurrentMonth && (c.deliveryCount > 0 || c.returnCount > 0)).length;
  }

  prevMonth() {
    if (this.currentMonth === 0) {
      this.currentMonth = 11;
      this.currentYear--;
    } else {
      this.currentMonth--;
    }
  }

  nextMonth() {
    if (this.currentMonth === 11) {
      this.currentMonth = 0;
      this.currentYear++;
    } else {
      this.currentMonth++;
    }
  }

  goToday() {
    const now = new Date();
    this.currentYear = now.getFullYear();
    this.currentMonth = now.getMonth();
    if (this.selectedDateKey) {
      this.openDay(this.toDateKey(now));
    }
  }

  openDay(dateKey: string) {
    this.dayFilterTab = 'all';
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { date: dateKey },
      queryParamsHandling: 'merge'
    });
  }

  backToCalendar() {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { date: null },
      queryParamsHandling: 'merge'
    });
  }

  stepSelectedDay(deltaDays: number) {
    if (!this.selectedDateKey) return;
    const d = new Date(this.selectedDateKey + 'T00:00:00');
    d.setDate(d.getDate() + deltaDays);
    this.openDay(this.toDateKey(d));
  }

  get selectedDateDisplay(): string {
    if (!this.selectedDateKey) return '';
    const d = new Date(this.selectedDateKey + 'T00:00:00');
    return d.toLocaleDateString('en-IN', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric'
    });
  }

  get dayDeliveryBookings(): CalendarBookingItem[] {
    if (!this.selectedDateKey) return [];
    return this.allBookings.filter(
      b => b.deliveryDate === this.selectedDateKey && String(b.bookingStatus).toLowerCase() !== 'cancelled'
    );
  }

  get dayReturnBookings(): CalendarBookingItem[] {
    if (!this.selectedDateKey) return [];
    return this.allBookings.filter(
      b => b.returnDate === this.selectedDateKey && String(b.bookingStatus).toLowerCase() !== 'cancelled'
    );
  }

  get dayBookedOnDate(): CalendarBookingItem[] {
    if (!this.selectedDateKey) return [];
    return this.allBookings.filter(b => b.bookingDate === this.selectedDateKey);
  }

  get dayAllUniqueBookings(): CalendarBookingItem[] {
    const map = new Map<number, CalendarBookingItem>();
    for (const b of [...this.dayDeliveryBookings, ...this.dayReturnBookings]) {
      if (!map.has(b.bookingID)) map.set(b.bookingID, b);
    }
    return Array.from(map.values()).sort((a, b) => b.bookingID - a.bookingID);
  }

  get displayedDayBookings(): CalendarBookingItem[] {
    switch (this.dayFilterTab) {
      case 'delivery':
        return this.dayDeliveryBookings;
      case 'return':
        return this.dayReturnBookings;
      case 'booked':
        return this.dayBookedOnDate;
      default:
        return this.dayAllUniqueBookings;
    }
  }

  get dayTotalRent(): number {
    return this.dayAllUniqueBookings.reduce((s, b) => s + b.totalRentAmount, 0);
  }

  activityLabel(b: CalendarBookingItem): string {
    const isDel = b.deliveryDate === this.selectedDateKey;
    const isRet = b.returnDate === this.selectedDateKey;
    if (isDel && isRet) return 'Delivery & Return';
    if (isDel) return 'Delivery Due';
    if (isRet) return 'Return Due';
    return 'Booked';
  }

  activityClass(b: CalendarBookingItem): string {
    const isDel = b.deliveryDate === this.selectedDateKey;
    const isRet = b.returnDate === this.selectedDateKey;
    if (isDel && isRet) return 'both';
    if (isDel) return 'delivery';
    if (isRet) return 'return';
    return 'booked';
  }

  statusClass(s?: string): string {
    const x = String(s || '').toLowerCase();
    if (x === 'delivered') return 'delivered';
    if (x === 'returned') return 'returned';
    if (x === 'late returned') return 'late';
    if (x === 'cancelled') return 'cancelled';
    return 'booked';
  }

  get dayDeliveryDoneCount(): number {
    return this.dayDeliveryBookings.filter(b => this.isDeliveryDone(b)).length;
  }

  get dayDeliveryPendingCount(): number {
    return Math.max(0, this.dayDeliveryBookings.length - this.dayDeliveryDoneCount);
  }

  get dayReturnDoneCount(): number {
    return this.dayReturnBookings.filter(b => this.isReturnDone(b)).length;
  }

  get dayReturnPendingCount(): number {
    return Math.max(0, this.dayReturnBookings.length - this.dayReturnDoneCount);
  }

  isDeliveryDone(b: CalendarBookingItem): boolean {
    const s = String(b.bookingStatus || '').toLowerCase();
    return s === 'delivered' || s === 'returned' || s === 'late returned' || s === 'late' || !!b.actualReturnDate;
  }

  isReturnDone(b: CalendarBookingItem): boolean {
    const s = String(b.bookingStatus || '').toLowerCase();
    return s === 'returned' || s === 'late returned' || !!b.actualReturnDate;
  }

  canDeliver(b: CalendarBookingItem): boolean {
    return String(b.bookingStatus || '').toLowerCase() === 'booked';
  }

  canReturn(b: CalendarBookingItem): boolean {
    const s = String(b.bookingStatus || '').toLowerCase();
    return (s === 'delivered' || s === 'late') && !b.actualReturnDate;
  }

  openDelivery(b: CalendarBookingItem) {
    this.activeBooking = b;
    this.activeBookingItems = [];
    this.activeBookingRentDays = 1;
    const rentDue = Math.max(0, b.totalRentAmount - b.advanceAmount);
    this.deliveryRentPart = rentDue;
    this.deliveryDepositPart = b.depositAmount;
    this.deliveryAmount = b.remainingAmount > 0 ? b.remainingAmount : (rentDue + b.depositAmount);
    this.deliveryMode = 'Cash';
    this.deliveryTxn = '';
    this.returnOpen = false;
    this.deliveryOpen = true;

    this.api.get<any>(`/booking/${b.bookingID}`).subscribe({
      next: res => {
        if (res.success && res.data) {
          this.activeBookingItems = res.data.items || res.data.Items || [];
          const h = normalizeRow(res.data.header || res.data.Header || res.data);
          this.activeBookingRentDays = Number(pickField(h, 'rentDays', 'RentDays') ?? 1) || 1;
        }
      }
    });
  }

  adjustDelivery(delta: number) {
    this.deliveryAmount = Math.max(0, this.deliveryAmount + delta);
  }

  confirmDelivery() {
    if (!this.activeBooking || this.flowSaving) return;
    const b = this.activeBooking;
    this.flowSaving = true;

    this.bookingReturn.processDelivery({
      bookingID: b.bookingID,
      companyID: b.companyID,
      deliveryDate: b.deliveryDate || this.toDateKey(new Date()),
      returnDate: b.returnDate || b.deliveryDate || this.toDateKey(new Date()),
      rentDays: this.activeBookingRentDays,
      totalRentAmount: b.totalRentAmount,
      depositAmount: b.depositAmount,
      advanceAmount: b.advanceAmount,
      totalAmount: b.totalAmount,
      deliveryRentPart: this.deliveryRentPart,
      deliveryDepositPart: this.deliveryDepositPart,
      collectAmount: this.deliveryAmount,
      paymentMode: this.deliveryMode,
      transactionNo: this.deliveryTxn,
      notes: b.notes
    }).subscribe({
      next: res => {
        this.flowSaving = false;
        if (res.success) {
          this.alert.toastSuccess('Delivery confirmed & payment recorded!');
          this.closeFlowModal();
          this.loadBookings();
        } else {
          this.alert.toastError(res.message || 'Delivery failed');
        }
      },
      error: err => {
        this.flowSaving = false;
        this.alert.toastError(err?.message || 'Delivery confirmation failed');
      }
    });
  }

  openReturn(b: CalendarBookingItem) {
    this.activeBooking = b;
    this.scheduledReturnDate = b.returnDate;
    this.returnDate = this.toDateKey(new Date());
    this.damageDeduction = 0;
    this.returnNotes = '';
    this.modalDamageImages = this.damagePic.parseDamageImages(b.damageImage);
    this.refundManual = false;
    this.returnMode = 'Cash';
    this.returnTxn = '';
    this.deliveryOpen = false;
    this.returnOpen = true;
    this.recalcReturn();
  }

  onReturnDateChange() {
    this.recalcReturn();
  }

  onDamageChange() {
    this.recalcReturn();
  }

  adjustDamage(delta: number) {
    this.damageDeduction = Math.max(0, this.damageDeduction + delta);
    this.refundManual = false;
    this.recalcReturn();
  }

  adjustRefund(delta: number) {
    this.refundManual = true;
    this.refundAmount = Math.max(0, this.refundAmount + delta);
  }

  recalcReturn() {
    if (!this.activeBooking) return;
    const calc = computeReturnRefund(
      this.activeBooking.depositAmount,
      this.scheduledReturnDate,
      this.returnDate,
      this.activeBooking.extraChargePerDay,
      this.damageDeduction
    );
    this.lateCharge = calc.lateCharge;
    this.extraDays = calc.extraDays;
    this.returnIsEarly = calc.isEarly;
    this.returnIsLate = calc.isLate;
    this.damageDeduction = calc.damageDeduction;
    if (!this.refundManual) {
      this.refundAmount = calc.refundAmount;
    }
  }

  confirmReturn() {
    if (!this.activeBooking || this.flowSaving) return;
    const notes = this.returnNotes.trim()
      ? `Return: ${this.returnNotes.trim()}${this.damageDeduction > 0 ? ` | Damage: ₹${this.damageDeduction}` : ''}`
      : this.damageDeduction > 0
        ? `Product damage deduction: ₹${this.damageDeduction}`
        : undefined;

    this.flowSaving = true;
    this.bookingReturn.processReturn({
      bookingID: this.activeBooking.bookingID,
      actualReturnDate: this.returnDate,
      damageDeductionAmount: this.damageDeduction,
      returnNotes: notes,
      damageImage: this.damagePic.serializeDamageImages(this.modalDamageImages),
      refundAmount: this.refundAmount,
      paymentMode: this.returnMode,
      transactionNo: this.returnTxn
    }).subscribe({
      next: res => {
        this.flowSaving = false;
        if (res.success) {
          this.alert.toastSuccess(res.message || 'Return processed & deposit settled!');
          this.closeFlowModal();
          this.loadBookings();
        } else {
          this.alert.toastError(res.message || 'Return failed');
        }
      },
      error: err => {
        this.flowSaving = false;
        this.alert.toastError(err?.message || 'Return processing failed');
      }
    });
  }

  closeFlowModal() {
    this.deliveryOpen = false;
    this.returnOpen = false;
    this.activeBooking = null;
  }

  productImageUrl(path?: string): string {
    return getImageUrl(path, 'product');
  }

  onProductImgError(event: Event) {
    handleImageError(event, 'product');
  }

  isPair(item: any): boolean {
    return !!(item?.isFullSet || item?.topCode || item?.bottomCode || item?.topSize || item?.bottomSize);
  }

  private toDateKey(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
}
