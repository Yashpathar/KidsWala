import { Component, OnInit, inject } from '@angular/core';
import { CommonModule, CurrencyPipe, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../../core/services/api.service';
import { AuthService } from '../../../core/services/auth.service';
import { DamagePicService } from '../../../core/services/damage-pic.service';
import { ImageLightboxService } from '../../../core/services/image-lightbox.service';
import { asArray, normalizeRow, pickField, pickId } from '../../../core/models/api.models';
import { CustomDatePickerComponent } from '../../../shared/components/custom-date-picker/custom-date-picker.component';

export interface DamagePenaltyRow {
  bookingID: number;
  bookingNo: string;
  customerName: string;
  productCode: string;
  productName: string;
  bookingDate: string;
  returnDate: string;
  actualReturnDate: string;
  bookingStatus: string;
  depositAmount: number;
  extraDays: number;
  extraChargeAmount: number;
  damageDeductionAmount: number;
  totalPenaltyDamage: number;
  finalRefundAmount: number;
  notes: string;
  images: string[];
}

@Component({
  selector: 'app-damage-pics',
  standalone: true,
  imports: [CommonModule, CurrencyPipe, DatePipe, FormsModule, RouterLink, CustomDatePickerComponent],
  templateUrl: './damage-pics.component.html',
  styleUrl: './damage-pics.component.scss'
})
export class DamagePicsComponent implements OnInit {
  private api = inject(ApiService);
  private auth = inject(AuthService);
  private damagePic = inject(DamagePicService);
  lightbox = inject(ImageLightboxService);

  rows: DamagePenaltyRow[] = [];
  loading = false;
  search = '';
  fromDate = '';
  toDate = '';
  filterMode: 'cases' | 'damage' | 'penalty' | 'returned' = 'cases';

  ngOnInit() {
    this.load();
  }

  load() {
    this.loading = true;
    this.api.get<unknown>('/booking', {
      companyId: this.auth.currentUser()?.companyID
    }).subscribe({
      next: r => {
        this.loading = false;
        if (r.success) {
          this.rows = asArray<unknown>(r.data)
            .map(row => this.mapRow(row))
            .sort((a, b) => b.bookingID - a.bookingID);
        } else {
          this.rows = [];
        }
      },
      error: () => {
        this.loading = false;
        this.rows = [];
      }
    });
  }

  private mapRow(raw: unknown): DamagePenaltyRow {
    const r = normalizeRow(raw);
    const rawImg = pickField(r, 'damageImage', 'DamageImage');
    const extraCharge = Number(pickField(r, 'extraChargeAmount', 'ExtraChargeAmount') ?? 0);
    const damageCut = Number(pickField(r, 'damageDeductionAmount', 'DamageDeductionAmount') ?? 0);
    return {
      bookingID: pickId(r, 'bookingID', 'BookingID'),
      bookingNo: String(pickField(r, 'bookingNo', 'BookingNo') ?? ''),
      customerName: String(pickField(r, 'customerName', 'CustomerName') ?? ''),
      productCode: String(pickField(r, 'productCode', 'ProductCode') ?? ''),
      productName: String(pickField(r, 'productName', 'ProductName') ?? ''),
      bookingDate: String(pickField(r, 'bookingDate', 'BookingDate') ?? ''),
      returnDate: String(pickField(r, 'returnDate', 'ReturnDate') ?? ''),
      actualReturnDate: String(pickField(r, 'actualReturnDate', 'ActualReturnDate') ?? ''),
      bookingStatus: String(pickField(r, 'bookingStatus', 'BookingStatus') ?? 'Booked'),
      depositAmount: Number(pickField(r, 'depositAmount', 'DepositAmount') ?? 0),
      extraDays: Number(pickField(r, 'extraDays', 'ExtraDays') ?? 0),
      extraChargeAmount: extraCharge,
      damageDeductionAmount: damageCut,
      totalPenaltyDamage: extraCharge + damageCut,
      finalRefundAmount: Number(pickField(r, 'finalRefundAmount', 'FinalRefundAmount') ?? 0),
      notes: String(pickField(r, 'notes', 'Notes') ?? ''),
      images: this.damagePic.parseDamageImages(rawImg)
    };
  }

  private isDamageOrPenaltyCase(r: DamagePenaltyRow): boolean {
    return r.damageDeductionAmount > 0 || r.extraChargeAmount > 0 || r.extraDays > 0 || r.images.length > 0;
  }

  private isReturnedRow(r: DamagePenaltyRow): boolean {
    const s = r.bookingStatus.toLowerCase();
    return s === 'returned' || s === 'late returned' || !!r.actualReturnDate;
  }

  get allCases(): DamagePenaltyRow[] {
    return this.rows.filter(r => this.isDamageOrPenaltyCase(r));
  }

  get damageCount(): number {
    return this.rows.filter(r => r.damageDeductionAmount > 0 || r.images.length > 0).length;
  }

  get penaltyCount(): number {
    return this.rows.filter(r => r.extraChargeAmount > 0 || r.extraDays > 0).length;
  }

  get returnedCount(): number {
    return this.rows.filter(r => this.isReturnedRow(r)).length;
  }

  get totalDamageAmount(): number {
    return this.filteredRows.reduce((s, r) => s + r.damageDeductionAmount, 0);
  }

  get totalPenaltyAmount(): number {
    return this.filteredRows.reduce((s, r) => s + r.extraChargeAmount, 0);
  }

  get totalCombinedAmount(): number {
    return this.filteredRows.reduce((s, r) => s + r.totalPenaltyDamage, 0);
  }

  get filteredRows(): DamagePenaltyRow[] {
    let list = this.rows;
    if (this.filterMode === 'cases') {
      list = list.filter(r => this.isDamageOrPenaltyCase(r));
    } else if (this.filterMode === 'damage') {
      list = list.filter(r => r.damageDeductionAmount > 0 || r.images.length > 0);
    } else if (this.filterMode === 'penalty') {
      list = list.filter(r => r.extraChargeAmount > 0 || r.extraDays > 0);
    } else if (this.filterMode === 'returned') {
      list = list.filter(r => this.isReturnedRow(r));
    }

    if (this.fromDate || this.toDate) {
      list = list.filter(r => {
        const d = (r.actualReturnDate || r.returnDate || '').slice(0, 10);
        if (!d) return false;
        return (!this.fromDate || d >= this.fromDate) && (!this.toDate || d <= this.toDate);
      });
    }

    const q = this.search.trim().toLowerCase();
    if (q) {
      list = list.filter(r =>
        r.bookingNo.toLowerCase().includes(q) ||
        r.customerName.toLowerCase().includes(q) ||
        r.productCode.toLowerCase().includes(q) ||
        r.productName.toLowerCase().includes(q) ||
        r.notes.toLowerCase().includes(q)
      );
    }
    return list;
  }

  clearDates() {
    this.fromDate = '';
    this.toDate = '';
  }

  photoUrl(path: string): string {
    return this.damagePic.imageUrl(path);
  }

  statusClass(s: string): string {
    const k = (s || '').toLowerCase();
    if (k.includes('late')) return 'late';
    if (k.includes('return')) return 'returned';
    if (k.includes('deliver')) return 'delivered';
    return 'booked';
  }
}
