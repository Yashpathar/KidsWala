import { inject, Injectable } from '@angular/core';
import { Observable, of, switchMap, throwError } from 'rxjs';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';
import { ApiResult, extractErrorMessage, normalizeRow, pickField } from '../models/api.models';

export interface ProcessDeliveryPayload {
  bookingID: number;
  companyID?: number;
  deliveryDate: string;
  returnDate: string;
  rentDays: number;
  totalRentAmount: number;
  depositAmount: number;
  advanceAmount: number;
  totalAmount: number;
  deliveryRentPart: number;
  deliveryDepositPart: number;
  collectAmount: number;
  paymentMode: 'Cash' | 'Online';
  transactionNo?: string;
  notes?: string;
}

export interface ProcessReturnPayload {
  bookingID: number;
  actualReturnDate: string;
  damageDeductionAmount: number;
  returnNotes?: string;
  damageImage?: string;
  refundAmount: number;
  paymentMode: 'Cash' | 'Online';
  transactionNo?: string;
}

@Injectable({ providedIn: 'root' })
export class BookingReturnService {
  private api = inject(ApiService);
  private auth = inject(AuthService);

  processDelivery(payload: ProcessDeliveryPayload): Observable<ApiResult<unknown>> {
    const user = this.auth.currentUser();
    if (!user?.userID) {
      throw new Error('Not logged in');
    }

    const update = {
      bookingID: payload.bookingID,
      deliveryDate: payload.deliveryDate,
      returnDate: payload.returnDate,
      rentDays: payload.rentDays || 1,
      totalRentAmount: payload.totalRentAmount,
      depositAmount: payload.depositAmount,
      advanceAmount: payload.advanceAmount + payload.deliveryRentPart,
      remainingAmount: 0,
      totalAmount: payload.totalAmount,
      bookingStatus: 'Delivered',
      paymentStatus: 'Paid',
      notes: payload.notes ?? ''
    };

    return this.api.put<unknown>('/booking', update).pipe(
      switchMap(upRes => {
        if (!upRes.success) {
          return throwError(() => new Error(upRes.message || extractErrorMessage(upRes.data) || 'Delivery update failed'));
        }
        return this.api.post('/booking/payment', {
          companyID: payload.companyID || user.companyID || 1,
          bookingID: payload.bookingID,
          paymentType: 'Delivery Payment',
          paymentMode: payload.paymentMode,
          paymentAmount: payload.collectAmount,
          transactionNo: payload.transactionNo || '',
          notes: `Rent ${payload.deliveryRentPart} + Deposit ${payload.deliveryDepositPart}`,
          createdBy: user.userID
        });
      })
    );
  }

  processReturn(payload: ProcessReturnPayload): Observable<ApiResult<unknown>> {
    const user = this.auth.currentUser();
    if (!user?.userID) {
      throw new Error('Not logged in');
    }

    return this.api
      .post<unknown>('/booking/process-return', {
        bookingID: payload.bookingID,
        actualReturnDate: payload.actualReturnDate,
        damageDeductionAmount: payload.damageDeductionAmount,
        returnNotes: payload.returnNotes,
        damageImage: payload.damageImage || undefined
      })
      .pipe(
        switchMap(r => {
          if (!r.success) {
            return throwError(() => new Error(r.message || extractErrorMessage(r.data) || 'Return failed'));
          }
          const data = normalizeRow(r.data);
          const refund =
            payload.refundAmount ||
            Number(pickField(data, 'finalRefundAmount', 'FinalRefundAmount') ?? 0);

          if (refund <= 0) {
            return of({ ...r, message: r.message || 'Return processed (no refund)' } as ApiResult<unknown>);
          }

          return this.api.post('/booking/payment', {
            companyID: user.companyID || 1,
            bookingID: payload.bookingID,
            paymentType: 'Deposit Refund',
            paymentMode: payload.paymentMode,
            paymentAmount: refund,
            transactionNo: payload.transactionNo || '',
            notes: payload.returnNotes || 'Deposit refund after return',
            createdBy: user.userID
          });
        })
      );
  }
}
