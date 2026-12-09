import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CurrencyPipe, DatePipe, CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { AlertService } from '../../core/services/alert.service';
import { WhatsAppService, WhatsAppStatus } from '../../core/services/whatsapp.service';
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
  pdfGenerating = false;
  apiSending = false;
  showWhatsAppBox = false;
  copied = false;
  logoLoadFailed = false;
  popupBlockedUrl: string | null = null;
  waStatus: WhatsAppStatus | null = null;
  whatsappPhone = '';
  whatsappMsg = '';
  auth = inject(AuthService);
  private alert = inject(AlertService);
  private waService = inject(WhatsAppService);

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
        this.logoLoadFailed = false;
        this.buildWhatsApp();
      }
    });
  }

  imageUrl(path?: string): string {
    if (!path) return '';
    if (path.startsWith('http') || path.startsWith('data:')) return path;
    const base = environment.apiUrl.replace(/\/api\/?$/, '');
    return `${base}${path.startsWith('/') ? path : '/' + path}`;
  }

  getResolvedLogoPath(): string {
    if (this.logoLoadFailed) return '';
    return this.company?.logoImage || this.company?.LogoImage || this.auth.currentUser()?.companyLogo || '';
  }

  getCompanyDisplayName(): string {
    return this.company?.companyName || this.auth.currentUser()?.companyName || 'RentRiwaaz';
  }

  onLogoError() {
    this.logoLoadFailed = true;
  }

  toggleWhatsApp() {
    this.showWhatsAppBox = !this.showWhatsAppBox;
    this.popupBlockedUrl = null;
    if (this.showWhatsAppBox) {
      if (!this.whatsappMsg) this.buildWhatsApp();
      this.loadWhatsAppStatus();
    }
  }

  loadWhatsAppStatus() {
    const cid = this.booking?.companyID || this.auth.currentUser()?.companyID || undefined;
    this.waService.getStatus(cid).subscribe(r => {
      if (r.success && r.data) {
        this.waStatus = r.data;
      }
    });
  }

  async sendPdfViaGateway() {
    const cleanPhone = this.cleanPhoneNumber();
    if (!cleanPhone) {
      this.alert.toastWarning('Please enter a valid 10-digit customer mobile number.');
      return;
    }
    if (this.apiSending || this.pdfGenerating) return;

    this.apiSending = true;
    try {
      const { blob, fileName } = await this.generateInvoicePdf();
      const res = await firstValueFrom(
        this.waService.sendInvoicePdf({
          bookingId: this.booking?.bookingID,
          companyId: this.booking?.companyID || this.auth.currentUser()?.companyID,
          phone: cleanPhone,
          caption: this.whatsappMsg,
          fileName,
          pdfBlob: blob
        })
      );
      if (res.success) {
        this.alert.toastSuccess(res.message || `Invoice PDF (${fileName}) sent directly to customer WhatsApp!`);
        this.showWhatsAppBox = false;
      } else {
        this.alert.error('WhatsApp API Send Failed', res.message || 'Check your gateway configuration.');
      }
    } catch (err) {
      console.error('Gateway PDF send failed:', err);
      this.alert.toastError('Could not dispatch PDF via WhatsApp API. Check network or settings.');
    } finally {
      this.apiSending = false;
    }
  }

  copyWhatsAppText() {
    if (!this.whatsappMsg) return;
    navigator.clipboard.writeText(this.whatsappMsg).then(() => {
      this.copied = true;
      this.alert.toastSuccess('WhatsApp message copied to clipboard.');
      setTimeout(() => (this.copied = false), 2500);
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
    const totalRent = Number(pickField(b, 'totalRentAmount', 'TotalRentAmount') || 0);
    const deposit = Number(pickField(b, 'depositAmount', 'DepositAmount') || 0);
    const advance = Number(pickField(b, 'advanceAmount', 'AdvanceAmount') || 0);
    const remaining = Number(pickField(b, 'remainingAmount', 'RemainingAmount') || 0);
    const cName = this.getCompanyDisplayName();
    const cPhone = this.company?.mobileNo || '';

    const itemList = this.items.map((it, idx) => {
      const pName = it.productName || it.ProductName || 'Outfit';
      const pCode = it.productCode || it.ProductCode || '';
      const sizeText = this.isPair(it)
        ? `Blazer ${this.getTopInfo(it).size} / Pant ${this.getBottomInfo(it).size}`
        : (it.size || it.Size || 'Standard');
      return `${idx + 1}. *${pName}*${pCode ? ` (${pCode})` : ''} — Size: ${sizeText}`;
    }).join('\n');

    this.whatsappMsg =
      `*${cName.toUpperCase()}*\n` +
      `*Rental Booking Invoice #${bookingNo}*\n\n` +
      `Dear *${name}*,\n` +
      `Thank you for booking with us! Please find your rental invoice PDF attached along with your summary:\n\n` +
      `*Items Booked:*\n${itemList}\n\n` +
      `*Delivery Date:* ${this.formatDate(delivery)} (${delSession})\n` +
      `*Return Due:* ${this.formatDate(ret)} (${retSession})\n` +
      `*Duration:* ${rentDays} Days\n\n` +
      `*Payment Breakdown:*\n` +
      `• Total Rent: ₹${totalRent.toLocaleString('en-IN')}\n` +
      `• Security Deposit (Refundable): ₹${deposit.toLocaleString('en-IN')}\n` +
      `• Advance Received: ₹${advance.toLocaleString('en-IN')}\n` +
      `• *Due at Delivery: ₹${remaining.toLocaleString('en-IN')}*\n\n` +
      `Note: Security deposit of ₹${deposit.toLocaleString('en-IN')} is 100% refundable upon safe return of the outfits.\n\n` +
      `For queries, contact us at ${cPhone || 'our store'}.\n` +
      `Thank you for choosing ${cName}!`;
  }

  formatDate(dateStr?: string | null): string {
    if (!dateStr) return '';
    const m = String(dateStr).match(/^(\d{4})[-/](\d{2})[-/](\d{2})/);
    if (m) return `${m[3]}-${m[2]}-${m[1]}`;
    return String(dateStr);
  }

  getPdfFileName(): string {
    const raw = (this.booking?.bookingNo || 'Invoice').toString().replace(/[^A-Za-z0-9_-]/g, '');
    return `Invoice_${raw}.pdf`;
  }

  get canNativeShareFiles(): boolean {
    return typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof navigator.canShare === 'function';
  }

  print() {
    window.print();
  }

  async downloadPdf() {
    if (this.pdfGenerating) return;
    this.pdfGenerating = true;
    try {
      const { blob, fileName } = await this.generateInvoicePdf();
      this.triggerDownload(blob, fileName);
      this.alert.toastSuccess(`${fileName} downloaded cleanly in A4 layout.`);
    } catch (err) {
      console.error('PDF generation failed:', err);
      this.alert.toastError('Could not generate PDF. Please try Print -> Save as PDF.');
    } finally {
      this.pdfGenerating = false;
    }
  }

  async sendWhatsAppWithPdf() {
    const cleanPhone = this.cleanPhoneNumber();
    if (!cleanPhone) {
      this.alert.toastWarning('Please enter a valid 10-digit customer mobile number.');
      return;
    }
    if (this.pdfGenerating) return;

    const waUrl = this.buildWhatsAppUrl(cleanPhone);
    this.popupBlockedUrl = null;

    // Pre-open synchronously inside user gesture so browser popup blockers do not block after await
    const waTab = window.open('about:blank', '_blank');
    if (waTab) {
      try {
        waTab.document.write(
          '<!doctype html><html><head><title>Opening WhatsApp...</title></head>' +
          '<body style="font-family:system-ui,sans-serif;display:grid;place-items:center;height:100vh;margin:0;background:#faf8f4;color:#1e2640;">' +
          '<div style="text-align:center;"><h3>Preparing Invoice PDF...</h3><p>Redirecting to WhatsApp chat shortly.</p></div>' +
          '</body></html>'
        );
        waTab.document.close();
      } catch {
        // Ignore cross-origin document write issues
      }
    }

    this.pdfGenerating = true;
    try {
      const { blob, fileName } = await this.generateInvoicePdf();
      this.triggerDownload(blob, fileName);

      if (waTab && !waTab.closed) {
        waTab.location.replace(waUrl);
        this.alert.toastSuccess(`${fileName} downloaded! Attach the PDF in the opened WhatsApp chat and send.`);
      } else {
        this.popupBlockedUrl = waUrl;
        this.alert.toastWarning(`${fileName} downloaded! Click "Open WhatsApp Chat" below (popup blocked by browser).`);
      }
    } catch (err) {
      console.error('WhatsApp PDF flow failed:', err);
      if (waTab && !waTab.closed) {
        waTab.location.replace(waUrl);
      } else {
        this.popupBlockedUrl = waUrl;
      }
      this.alert.toastError('Could not generate invoice PDF. Opening WhatsApp message...');
    } finally {
      this.pdfGenerating = false;
    }
  }

  async sharePdfDirect() {
    if (this.pdfGenerating) return;
    this.pdfGenerating = true;
    try {
      const { blob, fileName } = await this.generateInvoicePdf();
      const file = new File([blob], fileName, { type: 'application/pdf' });
      if (this.canNativeShareFiles && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `${this.getCompanyDisplayName()} - ${this.booking?.bookingNo || 'Invoice'}`,
          text: this.whatsappMsg,
          files: [file]
        });
        this.alert.toastSuccess('Shared invoice PDF!');
      } else {
        this.triggerDownload(blob, fileName);
        this.alert.toastInfo('Direct file share is not supported in this browser; PDF downloaded instead.');
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        console.error('Share PDF failed:', err);
        this.alert.toastError('Unable to open share dialog on this browser.');
      }
    } finally {
      this.pdfGenerating = false;
    }
  }

  sendWhatsAppTextOnly() {
    const cleanPhone = this.cleanPhoneNumber();
    if (!cleanPhone) {
      this.alert.toastWarning('Please enter a valid 10-digit customer mobile number.');
      return;
    }
    const waUrl = this.buildWhatsAppUrl(cleanPhone);
    const tab = window.open(waUrl, '_blank');
    if (!tab) {
      this.popupBlockedUrl = waUrl;
      this.alert.toastWarning('Browser blocked the popup. Click "Open WhatsApp Chat" below.');
    }
  }

  getWhatsAppUrl(): string {
    const cleanPhone = this.cleanPhoneNumber();
    return cleanPhone ? this.buildWhatsAppUrl(cleanPhone) : '';
  }

  private cleanPhoneNumber(): string {
    const digits = (this.whatsappPhone || '').replace(/\D/g, '');
    if (digits.length < 10) return '';
    return digits.slice(-10);
  }

  private buildWhatsAppUrl(tenDigitPhone: string): string {
    return `https://api.whatsapp.com/send?phone=91${tenDigitPhone}&text=${encodeURIComponent(this.whatsappMsg)}`;
  }

  private triggerDownload(blob: Blob, fileName: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 15000);
  }

  /**
   * Renders the invoice sheet from a fixed 860px A4 off-screen container so
   * generated PDFs fit cleanly onto 1 A4 page on standard bookings.
   */
  private async generateInvoicePdf(): Promise<{ blob: Blob; fileName: string }> {
    const source = document.getElementById('invoice');
    if (!source) {
      throw new Error('Invoice element not found');
    }

    const exportWidth = 860;
    const hostWrapper = document.createElement('div');
    hostWrapper.style.position = 'fixed';
    hostWrapper.style.left = '-12000px';
    hostWrapper.style.top = '0';
    hostWrapper.style.width = `${exportWidth}px`;
    hostWrapper.style.background = '#ffffff';
    hostWrapper.style.zIndex = '-1';
    hostWrapper.style.pointerEvents = 'none';

    const clone = source.cloneNode(true) as HTMLElement;
    clone.id = 'invoice-pdf-clone';
    clone.classList.add('pdf-export-sheet');
    clone.style.width = `${exportWidth}px`;
    clone.style.maxWidth = `${exportWidth}px`;
    clone.style.margin = '0';
    clone.style.borderRadius = '0';
    clone.style.border = 'none';
    clone.style.boxShadow = 'none';

    hostWrapper.appendChild(clone);
    document.body.appendChild(hostWrapper);

    try {
      await this.inlineImagesForCanvas(clone);
      if ((document as any).fonts?.ready) {
        await (document as any).fonts.ready;
      }

      const canvas = await html2canvas(clone, {
        scale: 2,
        useCORS: true,
        allowTaint: false,
        backgroundColor: '#ffffff',
        width: exportWidth,
        windowWidth: exportWidth,
        scrollX: 0,
        scrollY: 0,
        logging: false
      });

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
        compress: true
      });

      const pageWidthMm = 210;
      const pageHeightMm = 297;
      const marginMm = 7;
      const usableWidthMm = pageWidthMm - marginMm * 2;
      const usableHeightMm = pageHeightMm - marginMm * 2;

      const totalImgHeightMm = (canvas.height * usableWidthMm) / canvas.width;

      // Keep standard invoices cleanly on 1 single A4 page (only paginate long multi-item bills)
      if (totalImgHeightMm <= usableHeightMm * 1.25) {
        const fitScale = Math.min(1, usableHeightMm / totalImgHeightMm);
        const fitWidthMm = usableWidthMm * fitScale;
        const fitHeightMm = totalImgHeightMm * fitScale;
        const offsetX = (pageWidthMm - fitWidthMm) / 2;
        const imgData = canvas.toDataURL('image/png');
        pdf.addImage(imgData, 'PNG', offsetX, marginMm, fitWidthMm, fitHeightMm);
      } else {
        const pageSliceHeightPx = Math.floor((usableHeightMm / usableWidthMm) * canvas.width);
        let offsetY = 0;
        let pageIndex = 0;

        while (offsetY < canvas.height) {
          const sliceHeight = Math.min(pageSliceHeightPx, canvas.height - offsetY);
          const pageCanvas = document.createElement('canvas');
          pageCanvas.width = canvas.width;
          pageCanvas.height = sliceHeight;
          const ctx = pageCanvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
            ctx.drawImage(canvas, 0, offsetY, canvas.width, sliceHeight, 0, 0, canvas.width, sliceHeight);
          }

          if (pageIndex > 0) {
            pdf.addPage();
          }
          const sliceImgHeightMm = (sliceHeight * usableWidthMm) / canvas.width;
          pdf.addImage(pageCanvas.toDataURL('image/png'), 'PNG', marginMm, marginMm, usableWidthMm, sliceImgHeightMm);

          offsetY += sliceHeight;
          pageIndex++;
        }
      }

      const blob = pdf.output('blob');
      return { blob, fileName: this.getPdfFileName() };
    } finally {
      if (hostWrapper.parentNode) {
        hostWrapper.parentNode.removeChild(hostWrapper);
      }
    }
  }

  private async inlineImagesForCanvas(root: HTMLElement): Promise<void> {
    const imgs = Array.from(root.querySelectorAll('img'));
    await Promise.all(
      imgs.map(async img => {
        const src = img.getAttribute('src') || '';
        if (!src || src.startsWith('data:')) return;
        try {
          const resp = await fetch(src, { mode: 'cors' });
          if (!resp.ok) throw new Error('Image fetch failed');
          const blob = await resp.blob();
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });
          img.src = dataUrl;
        } catch {
          // Hide remote logo in cloned sheet only if CORS fetch fails so canvas stays untainted
          img.style.display = 'none';
        }
      })
    );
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
