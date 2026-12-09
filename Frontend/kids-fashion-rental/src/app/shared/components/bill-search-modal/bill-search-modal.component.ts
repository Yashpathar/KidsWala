import {
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  ViewChild,
  inject
} from '@angular/core';
import { CommonModule, CurrencyPipe, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { BillLookupService, BillSuggestion } from '../../../core/services/bill-lookup.service';
import { DamagePicService } from '../../../core/services/damage-pic.service';
import { ImageLightboxService } from '../../../core/services/image-lightbox.service';
import { DamagePicUploaderComponent } from '../damage-pic-uploader/damage-pic-uploader.component';
import { getImageUrl, handleImageError } from '../../../core/utils/image.utils';

@Component({
  selector: 'app-bill-search-modal',
  standalone: true,
  imports: [CommonModule, CurrencyPipe, DatePipe, FormsModule, RouterLink, DamagePicUploaderComponent],
  templateUrl: './bill-search-modal.component.html',
  styleUrl: './bill-search-modal.component.scss'
})
export class BillSearchModalComponent implements OnChanges {
  @Input() open = false;
  @Input() initialBillNo = '';
  @Output() closed = new EventEmitter<void>();

  @ViewChild('billModalInput') billModalInput?: ElementRef<HTMLInputElement>;

  private billLookup = inject(BillLookupService);
  private damagePic = inject(DamagePicService);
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

  ngOnChanges(changes: SimpleChanges) {
    if (changes['open'] && this.open) {
      this.loadSuggestions('', false);
      const digits = this.billLookup.extractBillDigits(this.initialBillNo || '');
      if (digits) {
        this.billQuery = digits;
        this.searchBill();
      } else {
        setTimeout(() => this.billModalInput?.nativeElement.focus(), 60);
      }
    }
  }

  @HostListener('document:keydown.escape')
  onEscape() {
    if (!this.open || this.lightbox.isOpen()) return;
    if (this.showSuggestions) {
      this.showSuggestions = false;
      return;
    }
    this.close();
  }

  close() {
    this.showSuggestions = false;
    this.closed.emit();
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
      if (openDropdown && seq === this.suggestSeq && document.activeElement?.classList.contains('modal-bill-input')) {
        this.showSuggestions = list.length > 0;
      }
    });
  }

  selectSuggestion(item: BillSuggestion) {
    this.billQuery = this.billLookup.extractBillDigits(item.bookingNo);
    this.showSuggestions = false;
    this.searchBill();
  }

  searchBill() {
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
        this.errorMessage = 'Failed to load bill details. Please try again.';
      }
    });
  }

  resetSearch() {
    this.billQuery = '';
    this.searched = false;
    this.errorMessage = '';
    this.booking = null;
    this.items = [];
    this.payments = [];
    this.damageImages = [];
    this.loadSuggestions('');
    setTimeout(() => this.billModalInput?.nativeElement.focus(), 20);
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

  get isReturned(): boolean {
    const status = String(this.booking?.bookingStatus || '').toLowerCase();
    return !!(this.booking?.actualReturnDate || status === 'returned' || status === 'late returned');
  }

  get canEditBooking(): boolean {
    return !this.isReturned && this.auth.canViewAnyMenu(['bookingList', 'bookingAdd']);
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
