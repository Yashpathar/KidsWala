import { Component, OnInit, inject } from '@angular/core';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../../core/services/api.service';
import { AuthService } from '../../../core/services/auth.service';
import { AlertService } from '../../../core/services/alert.service';
import { asArray, normalizeRow, pickField } from '../../../core/models/api.models';
import { CustomDatePickerComponent } from '../../../shared/components/custom-date-picker/custom-date-picker.component';

interface PaymentRow {
  bookingNo: string;
  paymentType: string;
  paymentMode: string;
  paymentAmount: number;
  paymentDate: string;
}

@Component({
  selector: 'app-payment-report',
  standalone: true,
  imports: [CurrencyPipe, DatePipe, FormsModule, CustomDatePickerComponent, RouterLink],
  template: `
    <div class="report-page slide-up">
      <div class="report-header">
        <div class="header-info">
          <span class="header-tag"><i class="bi bi-credit-card-2-front"></i> Payments & Collections</span>
          <h2>Payment Report</h2>
          <p class="breadcrumb"><a routerLink="/dashboard" class="crumb-home"><i class="bi bi-house-door-fill"></i> Home</a> / <a routerLink="/reports">REPORTS</a> / <strong>Payment Report</strong></p>
        </div>

        <div class="report-toolbar no-print">
          <div class="date-pair-row">
            <app-custom-datepicker label="From:" [(ngModel)]="fromDate" (dateChange)="load()"></app-custom-datepicker>
            <app-custom-datepicker label="To:" [(ngModel)]="toDate" (dateChange)="load()"></app-custom-datepicker>
          </div>
          <div class="toolbar-btns">
            <button type="button" class="btn-primary btn-tb" (click)="load()" [disabled]="loading">
              <i class="bi bi-arrow-clockwise" [class.spin]="loading"></i> Refresh
            </button>
            <button type="button" class="btn-outline btn-tb" [class.active-btn]="fromDate === toDate && !!fromDate" (click)="setToday()">Today</button>
            <button type="button" class="btn-outline btn-tb" [class.active-btn]="!fromDate && !toDate" (click)="clearDates()">All Dates</button>
            <button type="button" class="btn-outline btn-tb" (click)="print()"><i class="bi bi-printer"></i> Print</button>
          </div>
        </div>
      </div>

      <!-- Summary KPI Row -->
      <div class="kpi-grid no-print">
        <div class="kpi-card ui-card" [class.active-kpi]="modeFilter === 'all'" (click)="modeFilter = 'all'">
          <div class="kpi-icon navy"><i class="bi bi-receipt-cutoff"></i></div>
          <div class="kpi-body">
            <span>Transactions</span>
            <h3>{{ rows.length }}</h3>
            <em class="sub">Selected period</em>
          </div>
        </div>

        <div class="kpi-card ui-card gold-card">
          <div class="kpi-icon gold"><i class="bi bi-currency-rupee"></i></div>
          <div class="kpi-body">
            <span>Total Collected</span>
            <h3>{{ total | currency:'INR':'symbol':'1.0-0' }}</h3>
            <em class="sub accent">Gross receipts</em>
          </div>
        </div>

        <div class="kpi-card ui-card" [class.active-kpi]="modeFilter === 'cash'" (click)="modeFilter = 'cash'">
          <div class="kpi-icon emerald"><i class="bi bi-cash-stack"></i></div>
          <div class="kpi-body">
            <span>Cash</span>
            <h3>{{ cashTotal | currency:'INR':'symbol':'1.0-0' }}</h3>
            <em class="sub positive">Cash payments</em>
          </div>
        </div>

        <div class="kpi-card ui-card" [class.active-kpi]="modeFilter === 'online'" (click)="modeFilter = 'online'">
          <div class="kpi-icon blue"><i class="bi bi-phone"></i></div>
          <div class="kpi-body">
            <span>Online / UPI</span>
            <h3>{{ onlineTotal | currency:'INR':'symbol':'1.0-0' }}</h3>
            <em class="sub">Digital payments</em>
          </div>
        </div>
      </div>

      <!-- Mode Filter Bar -->
      <div class="filter-bar ui-card no-print">
        <div class="filter-tabs">
          <button type="button" class="tab-pill" [class.active]="modeFilter === 'all'" (click)="modeFilter = 'all'">All ({{ rows.length }})</button>
          <button type="button" class="tab-pill" [class.active]="modeFilter === 'cash'" (click)="modeFilter = 'cash'">Cash</button>
          <button type="button" class="tab-pill" [class.active]="modeFilter === 'online'" (click)="modeFilter = 'online'">Online</button>
        </div>
        <span class="total-badge">Showing Total: <strong>{{ filteredTotal | currency:'INR':'symbol':'1.0-0' }}</strong></span>
      </div>

      <!-- Desktop Table -->
      <div class="ui-card table-card desktop-table">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Booking</th>
                <th>Type</th>
                <th>Mode</th>
                <th class="money">Amount</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              @if (loading) {
                <tr><td colspan="5" class="empty-row">Loading...</td></tr>
              } @else if (!filteredRows.length) {
                <tr><td colspan="5" class="empty-row">No payments found for selected date range</td></tr>
              }
              @for (r of filteredRows; track $index) {
                <tr>
                  <td>
                    <a [routerLink]="['/booking/bill-search']" [queryParams]="{ bill: r.bookingNo }" class="code-badge text-decoration-none">
                      {{ r.bookingNo }}
                    </a>
                  </td>
                  <td>{{ r.paymentType }}</td>
                  <td>
                    <span class="mode-badge" [class.online]="isOnline(r.paymentMode)">
                      <i class="bi" [class.bi-phone]="isOnline(r.paymentMode)" [class.bi-cash]="!isOnline(r.paymentMode)"></i>
                      {{ r.paymentMode }}
                    </span>
                  </td>
                  <td class="money"><strong>{{ r.paymentAmount | currency:'INR' }}</strong></td>
                  <td>{{ r.paymentDate | date:'dd-MM-yyyy' }}</td>
                </tr>
              }
            </tbody>
            @if (filteredRows.length) {
              <tfoot>
                <tr>
                  <td colspan="3"><strong>Total</strong></td>
                  <td class="money"><strong>{{ filteredTotal | currency:'INR' }}</strong></td>
                  <td></td>
                </tr>
              </tfoot>
            }
          </table>
        </div>
      </div>

      <!-- Mobile Card List -->
      <div class="mobile-cards-list no-print">
        @if (loading) {
          <div class="ui-card empty-card">Loading...</div>
        } @else if (!filteredRows.length) {
          <div class="ui-card empty-card">
            <i class="bi bi-credit-card"></i>
            <p>No payments found for selected date range</p>
          </div>
        }
        @for (r of filteredRows; track $index) {
          <div class="ui-card pay-mobile-card">
            <div class="pmc-top">
              <strong class="code-badge">{{ r.bookingNo }}</strong>
              <span class="mode-badge" [class.online]="isOnline(r.paymentMode)">
                {{ r.paymentMode }}
              </span>
            </div>
            <div class="pmc-mid">
              <span>{{ r.paymentType }}</span>
              <strong>{{ r.paymentAmount | currency:'INR' }}</strong>
            </div>
            <div class="pmc-date"><i class="bi bi-calendar3"></i> {{ r.paymentDate | date:'dd-MM-yyyy' }}</div>
          </div>
        }
      </div>
    </div>
  `,
  styles: [`
    .report-page { width: 100%; max-width: 1560px; margin: 0 auto; }

    .report-header {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 1rem;
      margin-bottom: 1.25rem;
    }

    .header-info {
      .header-tag {
        display: inline-flex;
        align-items: center;
        gap: 0.35rem;
        padding: 0.22rem 0.7rem;
        background: var(--primary-soft);
        border: 1px solid var(--primary-light);
        border-radius: 99px;
        font-size: 0.72rem;
        font-weight: 700;
        color: var(--primary-dark);
        text-transform: uppercase;
        letter-spacing: 0.04em;
        margin-bottom: 0.35rem;
      }
      h2 { margin: 0; font-size: 1.6rem; font-weight: 800; color: var(--secondary); }
      .breadcrumb { margin: 0.25rem 0 0; font-size: 0.84rem; color: var(--text-muted); strong { color: var(--secondary); } }
    }

    .report-toolbar {
      display: flex;
      align-items: flex-end;
      flex-wrap: wrap;
      gap: 0.65rem;
    }

    .date-pair-row {
      display: grid;
      grid-template-columns: repeat(2, minmax(145px, 165px));
      gap: 0.55rem;
    }

    .toolbar-btns {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.45rem;
    }

    .btn-tb {
      padding: 0.52rem 0.9rem;
      font-size: 0.83rem;
      border-radius: 10px;
      white-space: nowrap;
      &.active-btn {
        background: var(--primary-soft);
        border-color: var(--primary);
        color: var(--primary-dark);
        font-weight: 700;
      }
    }

    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 1rem;
      margin-bottom: 1rem;
      > * { min-width: 0; }
    }

    .kpi-card {
      padding: 1.1rem 1.2rem;
      display: flex;
      align-items: center;
      gap: 0.95rem;
      cursor: pointer;
      &.active-kpi {
        border-color: var(--primary);
        box-shadow: 0 6px 16px var(--primary-glow);
      }
      &.gold-card {
        background: linear-gradient(135deg, #ffffff 0%, var(--primary-soft) 100%);
        border-color: var(--primary-light);
      }
    }

    .kpi-icon {
      width: 46px;
      height: 46px;
      border-radius: 12px;
      display: grid;
      place-items: center;
      font-size: 1.25rem;
      flex-shrink: 0;
      &.navy { background: rgba(22, 30, 52, 0.08); color: var(--secondary); }
      &.gold { background: rgba(212, 139, 62, 0.16); color: var(--primary-dark); }
      &.emerald { background: rgba(16, 185, 129, 0.12); color: #059669; }
      &.blue { background: #eff6ff; color: #2563eb; }
    }

    .kpi-body {
      min-width: 0;
      span { display: block; font-size: 0.72rem; font-weight: 700; text-transform: uppercase; color: var(--text-muted); letter-spacing: 0.04em; }
      h3 { margin: 0.2rem 0 0.1rem; font-size: 1.38rem; font-weight: 800; color: var(--secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .sub { font-style: normal; font-size: 0.74rem; color: var(--text-muted); &.accent { color: var(--primary-dark); font-weight: 700; } &.positive { color: #059669; font-weight: 700; } }
    }

    .filter-bar {
      padding: 0.75rem 1.1rem;
      margin-bottom: 1rem;
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 0.75rem;
    }

    .filter-tabs {
      display: flex;
      gap: 0.45rem;
      flex-wrap: wrap;
      .tab-pill {
        border: 1px solid var(--border);
        background: #fff;
        color: var(--text-muted);
        padding: 0.35rem 0.85rem;
        border-radius: 99px;
        font-size: 0.8rem;
        font-weight: 700;
        cursor: pointer;
        transition: all var(--transition);
        &.active {
          background: var(--secondary);
          color: #fff;
          border-color: var(--secondary);
        }
      }
    }

    .total-badge {
      font-size: 0.84rem;
      color: var(--text-muted);
      strong { color: var(--primary-dark); font-size: 0.95rem; }
    }

    .code-badge {
      background: var(--primary-soft);
      color: var(--primary-dark);
      border: 1px solid var(--primary-light);
      padding: 0.18rem 0.5rem;
      border-radius: 6px;
      font-family: monospace;
      font-size: 0.82rem;
    }

    .mode-badge {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
      padding: 0.2rem 0.55rem;
      border-radius: 99px;
      font-size: 0.75rem;
      font-weight: 700;
      background: #f0fdf4;
      color: #15803d;
      border: 1px solid #bbf7d0;
      &.online {
        background: #eff6ff;
        color: #1d4ed8;
        border-color: #bfdbfe;
      }
    }

    tfoot td {
      padding: 0.85rem 1.1rem;
      background: var(--surface-tint);
      border-top: 2px solid var(--border);
      font-size: 0.92rem;
      color: var(--secondary);
    }

    .empty-row { text-align: center; padding: 2.25rem !important; color: var(--text-muted); }

    .mobile-cards-list { display: none; }
    .pay-mobile-card {
      padding: 0.95rem 1.05rem;
      margin-bottom: 0.75rem;
      .pmc-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.5rem; }
      .pmc-mid { display: flex; justify-content: space-between; align-items: center; font-size: 0.9rem; margin-bottom: 0.35rem; strong { font-size: 1.05rem; color: var(--secondary); } }
      .pmc-date { font-size: 0.78rem; color: var(--text-muted); display: flex; align-items: center; gap: 0.35rem; }
    }
    .empty-card {
      padding: 2rem 1rem;
      text-align: center;
      color: var(--text-muted);
      i { font-size: 1.8rem; color: var(--primary); display: block; margin-bottom: 0.4rem; }
      p { margin: 0; font-size: 0.88rem; }
    }

    @media (max-width: 1100px) {
      .kpi-grid { grid-template-columns: repeat(2, 1fr); }
    }

    @media (max-width: 768px) {
      .desktop-table { display: none; }
      .mobile-cards-list { display: block; }
      .report-toolbar { width: 100%; }
      .date-pair-row { width: 100%; grid-template-columns: 1fr 1fr; }
      .toolbar-btns {
        width: 100%;
        display: grid;
        grid-template-columns: repeat(2, 1fr);
        gap: 0.45rem;
        .btn-tb { width: 100%; justify-content: center; }
      }
    }

    @media (max-width: 576px) {
      .kpi-grid { gap: 0.7rem; }
      .kpi-card {
        flex-direction: column;
        align-items: flex-start;
        padding: 0.9rem;
        gap: 0.55rem;
      }
      .kpi-icon { width: 38px; height: 38px; font-size: 1.05rem; }
      .kpi-body {
        width: 100%;
        span { font-size: 0.7rem; }
        h3 { font-size: 1.25rem; }
        .sub { font-size: 0.72rem; white-space: normal; }
      }
      .header-info h2 { font-size: 1.35rem; }
    }

    @media print { .no-print { display: none !important; } }
  `]
})
export class PaymentReportComponent implements OnInit {
  private api = inject(ApiService);
  private auth = inject(AuthService);
  private alert = inject(AlertService);

  fromDate = this.localToday();
  toDate = this.localToday();
  loading = false;
  modeFilter: 'all' | 'cash' | 'online' = 'all';
  rows: PaymentRow[] = [];

  private localToday(): string {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  get total() { return this.rows.reduce((s, r) => s + r.paymentAmount, 0); }
  get cashTotal() { return this.rows.filter(r => !this.isOnline(r.paymentMode)).reduce((s, r) => s + r.paymentAmount, 0); }
  get onlineTotal() { return this.rows.filter(r => this.isOnline(r.paymentMode)).reduce((s, r) => s + r.paymentAmount, 0); }
  get filteredRows() {
    if (this.modeFilter === 'cash') return this.rows.filter(r => !this.isOnline(r.paymentMode));
    if (this.modeFilter === 'online') return this.rows.filter(r => this.isOnline(r.paymentMode));
    return this.rows;
  }
  get filteredTotal() { return this.filteredRows.reduce((s, r) => s + r.paymentAmount, 0); }

  isOnline(mode: string): boolean {
    const m = (mode || '').toLowerCase();
    return m.includes('online') || m.includes('upi') || m.includes('card');
  }

  ngOnInit() { this.load(); }

  setToday() {
    const today = this.localToday();
    this.fromDate = today;
    this.toDate = today;
    this.load();
  }

  clearDates() {
    this.fromDate = '';
    this.toDate = '';
    this.load();
  }

  load() {
    this.loading = true;
    this.api.get<unknown>('/report/payments', {
      companyId: this.auth.currentUser()?.companyID,
      fromDate: this.fromDate || undefined,
      toDate: this.toDate || undefined
    }).subscribe({
      next: r => {
        this.loading = false;
        if (r.success) {
          this.rows = asArray(r.data).map(x => {
            const row = normalizeRow(x);
            return {
              bookingNo: String(pickField(row, 'bookingNo', 'BookingNo') ?? ''),
              paymentType: String(pickField(row, 'paymentType', 'PaymentType') ?? ''),
              paymentMode: String(pickField(row, 'paymentMode', 'PaymentMode') ?? ''),
              paymentAmount: Number(pickField(row, 'paymentAmount', 'PaymentAmount') ?? 0),
              paymentDate: String(pickField(row, 'paymentDate', 'PaymentDate') ?? '')
            };
          });
        } else {
          this.rows = [];
          this.alert.toastError(r.message || 'Could not load payment report.');
        }
      },
      error: () => {
        this.loading = false;
        this.rows = [];
        this.alert.toastError('Failed to load payment report.');
      }
    });
  }

  print() { window.print(); }
}
