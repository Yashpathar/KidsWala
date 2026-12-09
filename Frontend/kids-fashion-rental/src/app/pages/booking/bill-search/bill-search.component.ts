import { Component, HostListener, OnInit, inject } from '@angular/core';
import { CommonModule, CurrencyPipe, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AlertService } from '../../../core/services/alert.service';
import { AuthService } from '../../../core/services/auth.service';
import { BillLookupService, BillSuggestion } from '../../../core/services/bill-lookup.service';
import { BookingReturnService } from '../../../core/services/booking-return.service';
import { DamagePicService } from '../../../core/services/damage-pic.service';
import { ImageLightboxService } from '../../../core/services/image-lightbox.service';
import { CustomDatePickerComponent } from '../../../shared/components/custom-date-picker/custom-date-picker.component';
import { DamagePicUploaderComponent } from '../../../shared/components/damage-pic-uploader/damage-pic-uploader.component';
import { computeReturnRefund } from '../../../core/utils/booking-return.util';
import { getImageUrl, handleImageError } from '../../../core/utils/image.utils';

@Component({
  selector: 'app-bill-search',
  standalone: true,
  imports: [CommonModule, CurrencyPipe, DatePipe, FormsModule, RouterLink, CustomDatePickerComponent, DamagePicUploaderComponent],
  templateUrl: './bill-search.component.html',
  styleUrl: './bill-search.component.scss'
})
export class BillSearchComponent implements OnInit {
  private billLookup = inject(BillLookupService);
  private bookingReturn = inject(BookingReturnService);
  private damagePic = inject(DamagePicService);
  private alert = inject(AlertService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  auth = inject(AuthService);
  lightbox = inject(ImageLightboxService);

  billQuery = '';
  loading = false;
  searched = false;
  errorMessage = '';

  booking: any = null;
  items: any[] = [];
  payments: any[] = [];
  damageImages: string[] = [];

  suggestions: BillSuggestion[] = [];
  recentBills: BillSuggestion[] = [];
  showSuggestions = false;
  private suggestTimer?: ReturnType<typeof setTimeout>;
  private suggestSeq = 0;

  deliveryOpen = false;
  returnOpen = false;
  flowSaving = false;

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
  onEscapeKey() {
    if ((this.deliveryOpen || this.returnOpen) && !this.flowSaving) {
      this.closeFlowModal();
    }
  }

  ngOnInit() {
    this.loadSuggestions('', false);
    this.route.queryParamMap.subscribe(params => {
      const q = (params.get('bill') || '').trim();
      const digits = this.billLookup.extractBillDigits(q);
      if (digits && digits !== this.billLookup.extractBillDigits(this.billQuery)) {
        this.billQuery = digits;
        this.searchBill(false);
      } else if (digits && !this.searched) {
        this.billQuery = digits;
        this.searchBill(false);
      }
    });
  }

  onInputChange() {
    this.errorMessage = '';
    const cleaned = this.billLookup.extractBillDigits(this.billQuery);
    if (cleaned !== this.billQuery) {
      this.billQuery = cleaned;
    }
    if (this.suggestTimer) clearTimeout(this.suggestTimer);
    this.suggestTimer = setTimeout(() => {
      this.loadSuggestions(this.billQuery, true);
    }, 180);
  }

  onInputFocus() {
    this.showSuggestions = this.suggestions.length > 0;
    this.loadSuggestions(this.billQuery, true);
  }

  hideSuggestionsDelayed() {
    setTimeout(() => {
      this.showSuggestions = false;
    }, 200);
  }

  loadSuggestions(q: string, openDropdown = false) {
    const query = this.billLookup.extractBillDigits(q);
    const seq = ++this.suggestSeq;
    this.billLookup.getSuggestions(query).subscribe(list => {
      this.suggestions = list;
      if (!query && list.length) {
        this.recentBills = list.slice(0, 6);
      }
      if (openDropdown && seq === this.suggestSeq && document.activeElement?.classList.contains('bill-search-input')) {
        this.showSuggestions = list.length > 0;
      }
    });
  }

  selectSuggestion(item: BillSuggestion) {
    this.billQuery = this.billLookup.extractBillDigits(item.bookingNo);
    this.showSuggestions = false;
    this.searchBill(true);
  }

  searchBill(updateUrl = true) {
    if (this.suggestTimer) clearTimeout(this.suggestTimer);
    this.suggestSeq++;
    this.showSuggestions = false;
    const digits = this.billLookup.extractBillDigits(this.billQuery);
    if (!digits) {
      this.errorMessage = 'Please enter a Bill Number (e.g. 1001, 1002, 1003).';
      return;
    }
    this.billQuery = digits;
    const fullBillNo = this.billLookup.formatFullBillNo(digits);

    if (updateUrl) {
      this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { bill: fullBillNo },
        queryParamsHandling: 'merge',
        replaceUrl: true
      });
    }

    this.loading = true;
    this.searched = true;
    this.errorMessage = '';
    this.booking = null;
    this.items = [];
    this.payments = [];
    this.damageImages = [];

    this.billLookup.getByBillNo(fullBillNo).subscribe({
      next: res => {
        this.loading = false;
        if (res.success && res.booking) {
          this.booking = res.booking;
          this.items = res.items;
          this.payments = res.payments;
          this.damageImages = this.damagePic.parseDamageImages(this.booking['damageImage']);
          if (this.booking['bookingNo']) {
            this.billQuery = this.billLookup.extractBillDigits(String(this.booking['bookingNo']));
          }
        } else {
          this.errorMessage = res.message;
        }
      },
      error: () => {
        this.loading = false;
        this.errorMessage = 'Failed to fetch bill details. Please try again.';
      }
    });
  }

  clearSearch() {
    this.billQuery = '';
    this.searched = false;
    this.errorMessage = '';
    this.booking = null;
    this.items = [];
    this.payments = [];
    this.damageImages = [];
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { bill: null },
      queryParamsHandling: 'merge',
      replaceUrl: true
    });
    this.loadSuggestions('');
  }

  productImageUrl(path?: string): string {
    return getImageUrl(path, 'product');
  }

  companyLogoUrl(path?: string): string {
    return getImageUrl(path, 'logo');
  }

  onProductImgError(event: Event) {
    handleImageError(event, 'product');
  }

  onLogoImgError(event: Event) {
    handleImageError(event, 'logo');
  }

  isPair(item: any): boolean {
    return !!(item?.isFullSet || item?.topCode || item?.bottomCode || item?.topSize || item?.bottomSize);
  }

  get totalItemsRent(): number {
    return this.items.reduce((s, it) => s + Number(it?.finalRentAmount ?? it?.rentAmount ?? 0), 0);
  }

  get totalItemsDeposit(): number {
    return this.items.reduce((s, it) => s + Number(it?.depositAmount ?? 0), 0);
  }

  get totalPaymentsCollected(): number {
    return this.payments.reduce((s, p) => s + Number(p?.paymentAmount ?? 0), 0);
  }

  get isReturned(): boolean {
    const status = String(this.booking?.bookingStatus || '').toLowerCase();
    return !!(this.booking?.actualReturnDate || status === 'returned' || status === 'late returned');
  }

  get canEditBooking(): boolean {
    return !this.isReturned && this.auth.canViewAnyMenu(['bookingList', 'bookingAdd']);
  }

  get canDeliverBill(): boolean {
    if (!this.booking) return false;
    const status = String(this.booking['bookingStatus'] || '').toLowerCase();
    return status === 'booked' && this.auth.canViewAnyMenu(['bookingList', 'reportDelivery', 'bookingAdd']);
  }

  get canReturnBill(): boolean {
    if (!this.booking) return false;
    const status = String(this.booking['bookingStatus'] || '').toLowerCase();
    return (status === 'delivered' || status === 'late') && !this.isReturned && this.auth.canViewAnyMenu(['bookingList', 'reportReturn', 'bookingAdd']);
  }

  openDeliveryModal() {
    if (!this.booking) return;
    const totalRent = Number(this.booking['totalRentAmount'] ?? 0);
    const advance = Number(this.booking['advanceAmount'] ?? 0);
    const deposit = Number(this.booking['depositAmount'] ?? 0);
    const remaining = Number(this.booking['remainingAmount'] ?? 0);
    const rentDue = Math.max(0, totalRent - advance);

    this.deliveryRentPart = rentDue;
    this.deliveryDepositPart = deposit;
    this.deliveryAmount = remaining > 0 ? remaining : (rentDue + deposit);
    this.deliveryMode = 'Cash';
    this.deliveryTxn = '';
    this.returnOpen = false;
    this.deliveryOpen = true;
  }

  adjustDelivery(delta: number) {
    this.deliveryAmount = Math.max(0, this.deliveryAmount + delta);
  }

  confirmDelivery() {
    if (!this.booking || this.flowSaving) return;
    this.flowSaving = true;

    const b = this.booking;
    const deliveryDateStr = String(b['deliveryDate'] || new Date().toISOString().substring(0, 10)).substring(0, 10);
    const returnDateStr = String(b['returnDate'] || deliveryDateStr).substring(0, 10);

    this.bookingReturn.processDelivery({
      bookingID: Number(b['bookingID']),
      companyID: Number(b['companyID'] ?? 0) || undefined,
      deliveryDate: deliveryDateStr,
      returnDate: returnDateStr,
      rentDays: Number(b['rentDays'] ?? 1) || 1,
      totalRentAmount: Number(b['totalRentAmount'] ?? 0),
      depositAmount: Number(b['depositAmount'] ?? 0),
      advanceAmount: Number(b['advanceAmount'] ?? 0),
      totalAmount: Number(b['totalAmount'] ?? 0),
      deliveryRentPart: this.deliveryRentPart,
      deliveryDepositPart: this.deliveryDepositPart,
      collectAmount: this.deliveryAmount,
      paymentMode: this.deliveryMode,
      transactionNo: this.deliveryTxn,
      notes: String(b['notes'] ?? '')
    }).subscribe({
      next: res => {
        this.flowSaving = false;
        if (res.success) {
          this.alert.toastSuccess('Delivery confirmed & payment recorded!');
          this.closeFlowModal();
          this.searchBill(false);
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

  openReturnModal() {
    if (!this.booking) return;
    this.scheduledReturnDate = String(this.booking['returnDate'] || '').substring(0, 10);
    this.returnDate = new Date().toISOString().substring(0, 10);
    this.damageDeduction = 0;
    this.returnNotes = '';
    this.modalDamageImages = [...this.damageImages];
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
    if (!this.booking) return;
    const deposit = Number(this.booking['depositAmount'] ?? 0);
    const extraPerDay = Number(this.booking['extraChargePerDay'] ?? 150);
    const calc = computeReturnRefund(
      deposit,
      this.scheduledReturnDate,
      this.returnDate,
      extraPerDay,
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
    if (!this.booking || this.flowSaving) return;
    const notes = this.returnNotes.trim()
      ? `Return: ${this.returnNotes.trim()}${this.damageDeduction > 0 ? ` | Damage: ₹${this.damageDeduction}` : ''}`
      : this.damageDeduction > 0
        ? `Product damage deduction: ₹${this.damageDeduction}`
        : undefined;

    this.flowSaving = true;
    this.bookingReturn.processReturn({
      bookingID: Number(this.booking['bookingID']),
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
          this.searchBill(false);
        } else {
          this.alert.toastError(res.message || 'Return processing failed');
        }
      },
      error: err => {
        this.flowSaving = false;
        this.alert.toastError(err?.message || 'Return failed');
      }
    });
  }

  closeFlowModal() {
    this.deliveryOpen = false;
    this.returnOpen = false;
  }

  statusClass(status?: string): string {
    const s = String(status || '').toLowerCase();
    if (s === 'delivered') return 'status-delivered';
    if (s === 'returned') return 'status-returned';
    if (s === 'late returned') return 'status-late';
    if (s === 'cancelled') return 'status-cancelled';
    return 'status-booked';
  }

  paymentClass(status?: string): string {
    const s = String(status || '').toLowerCase();
    if (s === 'completed' || s === 'paid') return 'pay-completed';
    if (s === 'partial') return 'pay-partial';
    return 'pay-pending';
  }
}
