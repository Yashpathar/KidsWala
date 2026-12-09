import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';
import { asArray, asRecord, normalizeRow, normalizeRows } from '../models/api.models';

export interface BillSuggestion {
  bookingID: number;
  bookingNo: string;
  customerName: string;
  contactNo1?: string;
  bookingDate?: string;
  deliveryDate?: string;
  returnDate?: string;
  bookingStatus: string;
  paymentStatus: string;
  totalAmount: number;
}

export interface BillLookupResponse {
  success: boolean;
  message: string;
  booking: any | null;
  items: any[];
  payments: any[];
}

@Injectable({ providedIn: 'root' })
export class BillLookupService {
  private api = inject(ApiService);
  private auth = inject(AuthService);

  /** Strip leading '#', whitespace, and fixed 'BK' prefix so only the numeric/suffix portion remains. */
  extractBillDigits(raw: string): string {
    const trimmed = (raw || '').trim().replace(/^#+\s*/, '');
    return trimmed.replace(/^bk[\s-]*/i, '').replace(/\s+/g, '');
  }

  /** Format user input into full BK-prefixed booking number (e.g. '1003' -> 'BK1003'). */
  formatFullBillNo(raw: string): string {
    const suffix = this.extractBillDigits(raw);
    return suffix ? `BK${suffix.toUpperCase()}` : '';
  }

  getSuggestions(query = ''): Observable<BillSuggestion[]> {
    const cleaned = this.extractBillDigits(query);
    return this.api.get<unknown>('/booking/bill-suggestions', {
      q: cleaned || undefined,
      companyId: this.auth.currentUser()?.companyID
    }).pipe(
      map(r => {
        if (!r.success) return [];
        return asArray<unknown>(r.data).map(row => {
          const x = normalizeRow(row);
          return {
            bookingID: Number(x['bookingID'] ?? 0),
            bookingNo: String(x['bookingNo'] ?? ''),
            customerName: String(x['customerName'] ?? ''),
            contactNo1: String(x['contactNo1'] ?? ''),
            bookingDate: String(x['bookingDate'] ?? ''),
            deliveryDate: String(x['deliveryDate'] ?? ''),
            returnDate: String(x['returnDate'] ?? ''),
            bookingStatus: String(x['bookingStatus'] ?? 'Booked'),
            paymentStatus: String(x['paymentStatus'] ?? 'Pending'),
            totalAmount: Number(x['totalAmount'] ?? 0)
          };
        });
      })
    );
  }

  getByBillNo(billNo: string): Observable<BillLookupResponse> {
    const cleaned = this.formatFullBillNo(billNo);
    return this.api.get<unknown>('/booking/by-bill', {
      billNo: cleaned,
      companyId: this.auth.currentUser()?.companyID
    }).pipe(
      map(r => {
        if (!r.success || !r.data) {
          return {
            success: false,
            message: r.message || `No bill found matching "${cleaned}".`,
            booking: null,
            items: [],
            payments: []
          };
        }
        const d = asRecord(r.data);
        const header = d['header'] ?? d['Header'];
        if (!header) {
          return {
            success: false,
            message: r.message || `No bill found matching "${cleaned}".`,
            booking: null,
            items: [],
            payments: []
          };
        }
        return {
          success: true,
          message: r.message || 'Bill details retrieved',
          booking: normalizeRow(header),
          items: normalizeRows(d['items'] ?? d['Items']),
          payments: normalizeRows(d['payments'] ?? d['Payments'])
        };
      })
    );
  }
}
