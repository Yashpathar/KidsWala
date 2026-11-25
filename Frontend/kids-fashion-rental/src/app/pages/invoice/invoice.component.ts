import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CurrencyPipe, DatePipe, CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { asArray, asRecord, normalizeRow, normalizeRows, pickField } from '../../core/models/api.models';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-invoice',
  standalone: true,
  imports: [CommonModule, CurrencyPipe, DatePipe, FormsModule, RouterLink],
  templateUrl: './invoice.component.html',
  styleUrl: './invoice.component.scss'
})
export class InvoiceComponent implements OnInit {
  booking: any = null;
  items: any[] = [];
  payments: any[] = [];
  company: any = null;
  loading = true;
  showWhatsAppBox = false;
  copied = false;
  whatsappPhone = '';
  whatsappMsg = '';
  auth = inject(AuthService);

  constructor(private route: ActivatedRoute, private api: ApiService) {}

  ngOnInit() {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.api.get<any>(`/booking/${id}`).subscribe({
        next: r => {
          this.loading = false;
          if (r.success) {
            const d = asRecord(r.data);
            const header = d['header'] ?? d['Header'];
            this.booking = normalizeRow(header);
            this.items = normalizeRows(d['items'] ?? d['Items']);
            this.payments = normalizeRows(d['payments'] ?? d['Payments']);
            this.loadCompany(this.booking?.companyID || this.auth.currentUser()?.companyID);
            this.buildWhatsApp();
          }
        },
        error: () => {
          this.loading = false;
        }
      });
    } else {
      this.loading = false;
    }
  }

  loadCompany(companyId?: number) {
    this.api.get<any>('/company').subscribe(r => {
      if (r.success) {
        const rows = asArray<any>(r.data);
        if (companyId) {
          this.company = rows.find((c: any) => (c.companyID ?? c.CompanyID) === companyId) || rows[0];
        } else if (rows.length) {
          this.company = rows[0];
        }
        this.buildWhatsApp();
      }
    });
  }

  imageUrl(path?: string): string {
    if (!path) return '';
    if (path.startsWith('http')) return path;
    const base = environment.apiUrl.replace(/\/api\/?$/, '');
    return `${base}${path.startsWith('/') ? path : '/' + path}`;
  }

  toggleWhatsApp() {
    this.showWhatsAppBox = !this.showWhatsAppBox;
  }

  copyWhatsAppText() {
    if (!this.whatsappMsg) return;
    navigator.clipboard.writeText(this.whatsappMsg).then(() => {
      this.copied = true;
      setTimeout(() => this.copied = false, 2500);
    });
  }

  buildWhatsApp() {
    const b = this.booking;
    if (!b) return;
    this.whatsappPhone = String(pickField(b, 'contactNo1', 'ContactNo1') ?? '');
    const name = pickField<string>(b, 'customerName', 'CustomerName') ?? '';
    const bookingNo = pickField<string>(b, 'bookingNo', 'BookingNo') ?? '';
    const rentDays = pickField(b, 'rentDays', 'RentDays') || 0;
    const delivery = pickField<string>(b, 'deliveryDate', 'DeliveryDate');
    const ret = pickField<string>(b, 'returnDate', 'ReturnDate');
    const delSession = pickField<string>(b, 'deliverySession', 'DeliverySession') || 'Day';
    const retSession = pickField<string>(b, 'returnSession', 'ReturnSession') || 'Day';
    const totalRent = pickField(b, 'totalRentAmount', 'TotalRentAmount') || 0;
    const deposit = pickField(b, 'depositAmount', 'DepositAmount') || 0;
    const advance = pickField(b, 'advanceAmount', 'AdvanceAmount') || 0;
    const remaining = pickField(b, 'remainingAmount', 'RemainingAmount') || 0;
    const cName = this.company?.companyName || this.auth.currentUser()?.companyName || 'Kids Wala Fashion Rental';
    const cPhone = this.company?.mobileNo || '';

    const itemList = this.items.map((it, idx) => {
      const pName = it.productName || it.ProductName || 'Outfit';
      const pCode = it.productCode || it.ProductCode || '';
      return `${idx + 1}. *${pName}* (${pCode})`;
    }).join('\n');

    this.whatsappMsg = `🌟 *${cName.toUpperCase()}* 🌟\n` +
      `✨ *Rental Booking Invoice #${bookingNo}* ✨\n\n` +
      `Dear *${name}*,\n` +
      `Thank you for booking with us! Here are your rental booking details:\n\n` +
      `📦 *Items Booked:*\n${itemList}\n\n` +
      `📅 *Delivery Date:* ${this.formatDate(delivery)} (${delSession})\n` +
      `🔄 *Return Due:* ${this.formatDate(ret)} (${retSession})\n` +
      `⏱️ *Total Rental Duration:* ${rentDays} Days\n\n` +
      `💰 *Payment Breakdown:*\n` +
      `• Total Rent: ₹${totalRent}\n` +
      `• Security Deposit (Refundable): ₹${deposit}\n` +
      `• Advance Received: ₹${advance}\n` +
      `👉 *Due at Delivery:* *₹${remaining}*\n\n` +
      `ℹ️ *Note:* Security deposit of ₹${deposit} will be fully refunded when outfits are safely returned.\n\n` +
      `📞 For any queries, contact us at ${cPhone || 'our store'}.\n` +
      `Thank you for choosing ${cName}! ✨`;
  }

  formatDate(dateStr?: string | null): string {
    if (!dateStr) return '';
    const m = String(dateStr).match(/^(\d{4})[-/](\d{2})[-/](\d{2})/);
    if (m) return `${m[3]}-${m[2]}-${m[1]}`;
    return String(dateStr);
  }

  print() { window.print(); }

  sendWhatsApp() {
    if (!this.whatsappPhone) return;
    const cleanPhone = this.whatsappPhone.replace(/\D/g, '').slice(-10);
    const url = `https://wa.me/91${cleanPhone}?text=${encodeURIComponent(this.whatsappMsg)}`;
    window.open(url, '_blank');
  }

  isReturned(): boolean {
    return !!(this.booking?.actualReturnDate || this.booking?.bookingStatus === 'Returned');
  }

  isPair(item: any): boolean {
    if (!item) return false;
    return !!(
      item.isFullSet || item.IsFullSet ||
      item.topCode || item.TopCode ||
      (item.size && (item.size.includes('|') || item.size.toLowerCase().includes('blazer') || item.size.toLowerCase().includes('pant')))
    );
  }

  getTopInfo(item: any): { size: string; code: string } {
    if (!item) return { size: '1', code: '' };
    let size = item.topSize || item.TopSize || '';
    let code = item.topCode || item.TopCode || '';
    if ((!size || !code) && item.size && item.size.includes('|')) {
      const parts = item.size.split('|');
      const m = parts[0]?.match(/Blazer:\s*([^(]+)(?:\(([^)]+)\))?/i);
      if (m) {
        if (!size) size = m[1]?.trim() || '';
        if (!code) code = m[2]?.trim() || '';
      }
    }
    if (!code && item.productCode) {
      code = `${item.productCode}-TOP`;
    }
    return { size: size || '1', code: code || '' };
  }

  getBottomInfo(item: any): { size: string; code: string } {
    if (!item) return { size: '1', code: '' };
    let size = item.bottomSize || item.BottomSize || '';
    let code = item.bottomCode || item.BottomCode || '';
    if ((!size || !code) && item.size && item.size.includes('|')) {
      const parts = item.size.split('|');
      const m = parts[1]?.match(/Pant:\s*([^(]+)(?:\(([^)]+)\))?/i);
      if (m) {
        if (!size) size = m[1]?.trim() || '';
        if (!code) code = m[2]?.trim() || '';
      }
    }
    if (!code && item.productCode) {
      code = `${item.productCode}-BTM`;
    }
    return { size: size || '1', code: code || '' };
  }

  getTotalRent(): number {
    return this.items.reduce((acc, item) => acc + (Number(item.finalRentAmount || item.rentAmount) || 0), 0);
  }

  getTotalDeposit(): number {
    return this.items.reduce((acc, item) => acc + (Number(item.depositAmount) || 0), 0);
  }

  getTotalItemsAmount(): number {
    return this.getTotalRent() + this.getTotalDeposit();
  }
}
