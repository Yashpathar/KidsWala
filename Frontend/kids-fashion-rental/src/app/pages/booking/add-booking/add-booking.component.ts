import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Subject, debounceTime, distinctUntilChanged, takeUntil } from 'rxjs';
import { ApiService } from '../../../core/services/api.service';
import { AuthService } from '../../../core/services/auth.service';
import { ProductApiService, SizeApiService } from '../../../core/services/masters.service';
import { AlertService } from '../../../core/services/alert.service';
import { NotificationService } from '../../../core/services/notification.service';
import { ImageLightboxService } from '../../../core/services/image-lightbox.service';
import {
  AvailabilityResult,
  BookingItem,
  Product,
  asArray,
  asRecord,
  extractErrorMessage,
  normalizeRow,
  normalizeRows,
  parseAvailability,
  pickField,
  pickId
} from '../../../core/models/api.models';
import { environment } from '../../../../environments/environment';
import { CustomDatePickerComponent } from '../../../shared/components/custom-date-picker/custom-date-picker.component';

@Component({
  selector: 'app-add-booking',
  standalone: true,
  imports: [ReactiveFormsModule, FormsModule, CurrencyPipe, DatePipe, RouterLink, CustomDatePickerComponent],
  templateUrl: './add-booking.component.html',
  styleUrl: './add-booking.component.scss',
  host: { class: 'add-booking-host' }
})
export class AddBookingComponent implements OnInit, OnDestroy {
  private fb = inject(FormBuilder);
  private api = inject(ApiService);
  private productApi = inject(ProductApiService);
  private sizeApi = inject(SizeApiService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private alert = inject(AlertService);
  private notifService = inject(NotificationService);
  lightbox = inject(ImageLightboxService);
  private destroy$ = new Subject<void>();
  private productSearch$ = new Subject<string>();
  private mobileLookup$ = new Subject<string>();
  auth = inject(AuthService);

  isEditMode = false;
  editBookingId: number | null = null;
  bookingNo = '';
  bookingCreatedByName = '';
  loadingBooking = false;

  customerFound = false;
  showNewCustomer = false;
  customerLookupLoading = false;
  allProducts: Product[] = [];
  productSuggestions: Product[] = [];
  selectedProduct: (Product & { productImage?: string; availableQuantity?: number }) | null = null;
  availability: AvailabilityResult | null = null;
  availabilityModalOpen = false;
  items: BookingItem[] = [];
  saving = false;
  message = '';
  messageType: 'success' | 'error' = 'success';

  productSearch = '';
  showSuggestions = false;
  discountPercent = 0;
  itemQty = 1;
  duplicateProductMsg = '';
  /** Highlights row/card briefly after add */
  lastAddedProductId: number | null = null;

  selectedIsFullSet = false;
  selectedTopCode = '';
  selectedTopSize = '';
  selectedBottomCode = '';
  selectedBottomSize = '';

  sizesMasterList: any[] = [];
  sizeValidationError = '';

  /** partial = 50% rent advance; full = pay all rent at booking */
  payMode: 'partial' | 'full' = 'partial';
  advanceAmount = 0;
  advanceManual = false;
  bookingPaymentMode: 'Cash' | 'Online' = 'Cash';
  extraChargePerDay = 150;

  customerForm = this.fb.group({
    customerID: [null as number | null],
    fullName: ['', Validators.required],
    contactNo1: ['', [Validators.required, Validators.minLength(10)]],
    contactNo2: [''],
    address: [''],
    city: ['Ahmedabad'],
    notes: ['']
  });

  bookingForm = this.fb.group({
    bookingDate: [this.today(), Validators.required],
    deliveryDate: [this.today(), Validators.required],
    deliverySession: ['Day', Validators.required],
    returnDate: [this.addDays(4), Validators.required],
    returnSession: ['Day', Validators.required],
    bookingStatus: ['Booked'],
    paymentStatus: ['Partial'],
    notes: ['']
  });

  ngOnInit() {
    const companyId = this.auth.currentUser()?.companyID;
    this.productApi.list(companyId).subscribe(r => {
      if (r.success) {
        this.allProducts = asArray<unknown>(r.data).map(p => this.mapProduct(p));
      }
    });

    this.sizeApi.list(companyId).subscribe(r => {
      if (r.success) {
        this.sizesMasterList = asArray(r.data);
      }
    });

    this.bookingForm.valueChanges.pipe(takeUntil(this.destroy$)).subscribe(() => {
      this.checkAvailabilityIfReady();
      this.recalcAdvance();
    });

    this.productSearch$.pipe(debounceTime(350), distinctUntilChanged(), takeUntil(this.destroy$)).subscribe(q => {
      this.onProductQuery(q);
    });

    this.mobileLookup$.pipe(debounceTime(250), distinctUntilChanged(), takeUntil(this.destroy$)).subscribe(mobile => {
      if (mobile.length === 10) this.lookupCustomerByPhone(mobile);
    });

    const routeId = this.route.snapshot.paramMap.get('id');
    if (routeId) {
      this.isEditMode = true;
      this.editBookingId = Number(routeId);
      this.loadBookingForEdit(this.editBookingId);
    } else {
      this.recalcAdvance();
    }
  }

  ngOnDestroy() {
    this.destroy$.next();
    this.destroy$.complete();
  }

  onProductInput() {
    this.productSearch$.next(this.productSearch.trim());
  }

  private onProductQuery(q: string) {
    this.duplicateProductMsg = '';
    if (!q) {
      this.productSuggestions = [];
      this.showSuggestions = false;
      this.selectedProduct = null;
      this.availability = null;
      return;
    }
    const lower = q.toLowerCase();
    const matches = this.allProducts.filter(
      p =>
        p.productCode?.toLowerCase().includes(lower) ||
        p.productName?.toLowerCase().includes(lower)
    );
    this.productSuggestions = matches.filter(p => !this.isProductInBooking(p)).slice(0, 8);
    this.showSuggestions = matches.length > 0;

    const exact = this.allProducts.find(
      p => p.productCode?.toLowerCase() === lower || p.productName?.toLowerCase() === lower
    );
    if (exact) {
      if (this.isProductInBooking(exact)) {
        this.duplicateProductMsg = `${exact.productCode} is already in this booking.`;
        this.selectedProduct = null;
        this.availability = null;
        return;
      }
      this.selectProduct(exact);
    }
  }

  isProductInBooking(p: Product | BookingItem): boolean {
    const id = pickId(p, 'productID', 'ProductID');
    if (!id) return false;
    return this.items.some(i => i.productID === id);
  }

  selectProduct(p: Product) {
    if (this.isProductInBooking(p)) {
      this.duplicateProductMsg = `${p.productCode} is already added — each product once per booking.`;
      this.selectedProduct = null;
      this.availability = null;
      return;
    }
    this.duplicateProductMsg = '';
    this.selectedProduct = this.mapProduct(p);
    this.productSearch = p.productCode;
    this.showSuggestions = false;
    this.discountPercent = Number(p.discountPercent) || 0;
    this.extraChargePerDay = Number(p.extraChargePerDay) || 150;

    this.selectedIsFullSet = true;
    this.selectedTopCode = p.topCode || p.productCode || '';
    this.selectedTopSize = p.topSize || p.size || '';
    const bCodeDefault = p.productCode
      ? (p.productCode.includes('-') ? p.productCode.replace(/-([^-]+)$/, 'P-$1') : `${p.productCode}P`)
      : '';
    this.selectedBottomCode = p.bottomCode || bCodeDefault;
    this.selectedBottomSize = p.bottomSize || p.size || '';

    this.onPairSizeChange();
    this.checkAvailability();
  }

  get computedTopCode(): string {
    if (!this.selectedProduct) return '';
    return this.selectedTopCode || this.selectedProduct.productCode || '';
  }

  get computedBottomCode(): string {
    if (!this.selectedProduct) return '';
    if (this.selectedBottomCode) return this.selectedBottomCode;
    const base = this.selectedProduct.productCode;
    return base ? (base.includes('-') ? base.replace(/-([^-]+)$/, 'P-$1') : `${base}P`) : '';
  }

  get isPantInStock(): boolean {
    return true;
  }

  onPairSizeChange() {
    this.sizeValidationError = '';
  }

  private mapProduct(row: unknown): Product & { productImage?: string; availableQuantity?: number } {
    const r = normalizeRow(row);
    return {
      productID: pickId(r, 'productID', 'ProductID'),
      productCode: String(pickField<string>(r, 'productCode', 'ProductCode') ?? ''),
      productName: String(pickField<string>(r, 'productName', 'ProductName') ?? ''),
      categoryName: String(pickField<string>(r, 'categoryName', 'CategoryName') ?? ''),
      size: String(pickField<string>(r, 'size', 'Size') ?? ''),
      color: String(pickField<string>(r, 'color', 'Color') ?? ''),
      rentAmount: Number(pickField(r, 'rentAmount', 'RentAmount') ?? 0),
      depositAmount: Number(pickField(r, 'depositAmount', 'DepositAmount') ?? 0),
      discountPercent: Number(pickField(r, 'discountPercent', 'DiscountPercent') ?? 0),
      standardRentalDays: Number(pickField(r, 'standardRentalDays', 'StandardRentalDays') ?? 4),
      extraChargePerDay: Number(pickField(r, 'extraChargePerDay', 'ExtraChargePerDay') ?? 150),
      productImage: String(pickField<string>(r, 'productImage', 'ProductImage') ?? ''),
      availableQuantity: Number(pickField(r, 'availableQuantity', 'AvailableQuantity') ?? 1),
      isFullSet: !!(pickField(r, 'isFullSet', 'IsFullSet') ?? false),
      topCode: String(pickField<string>(r, 'topCode', 'TopCode') ?? ''),
      topSize: String(pickField<string>(r, 'topSize', 'TopSize') ?? ''),
      bottomCode: String(pickField<string>(r, 'bottomCode', 'BottomCode') ?? ''),
      bottomSize: String(pickField<string>(r, 'bottomSize', 'BottomSize') ?? '')
    };
  }

  productImageUrl(path?: string): string {
    if (!path) return '';
    if (path.startsWith('http')) return path;
    const base = environment.apiUrl.replace(/\/api\/?$/, '');
    return `${base}${path.startsWith('/') ? path : '/' + path}`;
  }

  get rentDays(): number {
    const d = this.bookingForm.value.deliveryDate;
    const r = this.bookingForm.value.returnDate;
    if (!d || !r) return 0;
    const date1 = new Date(d + 'T00:00:00');
    const date2 = new Date(r + 'T00:00:00');
    const diffTime = date2.getTime() - date1.getTime();
    const diffDays = Math.round(diffTime / 86400000);
    return Math.max(1, diffDays + 1);
  }

  setDeliverySession(session: 'Day' | 'Night') {
    this.bookingForm.patchValue({ deliverySession: session });
  }

  setReturnSession(session: 'Day' | 'Night') {
    this.bookingForm.patchValue({ returnSession: session });
  }

  /** Standard rental days from added products (default 4) */
  get standardDays(): number {
    if (!this.items.length) {
      return this.selectedProduct?.standardRentalDays ?? 4;
    }
    const days = this.items.map(i => {
      const p = this.allProducts.find(
        ap => ap.productCode === i.productCode || pickId(ap, 'productID', 'ProductID') === i.productID
      );
      return Number(p?.standardRentalDays) || 4;
    });
    return Math.max(...days, 4);
  }

  /** Days beyond product standard package */
  get extraDays(): number {
    return Math.max(0, this.rentDays - this.standardDays);
  }

  get effectiveExtraChargePerDay(): number {
    if (!this.items.length) {
      return this.selectedProduct?.extraChargePerDay ?? this.extraChargePerDay;
    }
    const rates = this.items.map(i => {
      const p = this.allProducts.find(
        ap => ap.productCode === i.productCode || pickId(ap, 'productID', 'ProductID') === i.productID
      );
      return Number(p?.extraChargePerDay) || this.extraChargePerDay;
    });
    return Math.max(...rates, this.extraChargePerDay);
  }

  get calc() {
    const totalRent = this.items.reduce((s, i) => s + i.finalRentAmount, 0);
    const totalDeposit = this.items.reduce((s, i) => s + i.depositAmount, 0);
    const discountAmt = this.items.reduce(
      (s, i) => s + (i.rentAmount * i.discountPercent) / 100,
      0
    );
    const extraCharge = this.extraDays * this.effectiveExtraChargePerDay;
    const rentWithExtra = totalRent + extraCharge;
    const grandTotal = rentWithExtra + totalDeposit;
    const defaultAdvance = this.payMode === 'full' ? rentWithExtra : rentWithExtra * 0.5;
    const advance = this.advanceManual ? this.advanceAmount : defaultAdvance;
    const dueAtDelivery = Math.max(0, rentWithExtra - advance) + totalDeposit;
    return {
      totalRent,
      totalDeposit,
      discountAmt,
      extraCharge,
      rentWithExtra,
      grandTotal,
      advance,
      dueAtDelivery,
      bookingPayNow: advance
    };
  }

  get totals() {
    return this.calc;
  }

  recalcAdvance() {
    if (!this.advanceManual) {
      this.advanceAmount = this.calc.advance;
    }
  }

  setPayMode(mode: 'partial' | 'full') {
    this.payMode = mode;
    this.advanceManual = false;
    this.recalcAdvance();
    this.bookingForm.patchValue({
      paymentStatus: mode === 'full' ? 'Paid' : 'Partial'
    });
  }

  adjustAdvance(delta: number) {
    this.advanceManual = true;
    this.advanceAmount = Math.max(0, (this.advanceAmount || this.calc.advance) + delta);
    this.bookingForm.patchValue({
      paymentStatus: this.advanceAmount >= this.calc.rentWithExtra ? 'Paid' : 'Partial'
    });
  }

  /** Keep digits only; use last 10 for Indian mobile */
  normalizeMobile(value: string): string {
    const digits = (value || '').replace(/\D/g, '');
    return digits.length > 10 ? digits.slice(-10) : digits;
  }

  onMobileInput() {
    const raw = String(this.customerForm.get('contactNo1')?.value ?? '');
    const mobile = this.normalizeMobile(raw);
    if (mobile !== raw) {
      this.customerForm.patchValue({ contactNo1: mobile }, { emitEvent: false });
    }
    if (mobile.length < 10) {
      this.customerFound = false;
      this.showNewCustomer = mobile.length > 0;
      if (mobile.length === 0) {
        this.showNewCustomer = false;
        this.customerForm.patchValue({ customerID: null }, { emitEvent: false });
      }
      this.mobileLookup$.next(mobile);
      return;
    }
    this.mobileLookup$.next(mobile);
  }

  onMobileBlur() {
    const mobile = this.normalizeMobile(String(this.customerForm.value.contactNo1 ?? ''));
    if (mobile.length === 10 && !this.customerFound && !this.customerLookupLoading) {
      this.lookupCustomerByPhone(mobile);
    }
  }

  lookupCustomerByPhone(mobileArg?: string) {
    const mobile = mobileArg ?? this.normalizeMobile(String(this.customerForm.value.contactNo1 ?? ''));
    if (mobile.length < 10) {
      this.customerFound = false;
      this.showNewCustomer = false;
      this.customerLookupLoading = false;
      return;
    }
    const companyId = this.auth.currentUser()?.companyID;
    this.customerLookupLoading = true;
    this.api.get<unknown>('/master/customers/by-mobile', { mobile, companyId }).subscribe({
      next: r => {
        this.customerLookupLoading = false;
        if (r.success && r.data) {
          const row = normalizeRow(r.data);
          this.customerFound = true;
          this.showNewCustomer = false;
          this.customerForm.patchValue(
            {
              customerID: pickId(row, 'customerID', 'CustomerID'),
              fullName: String(pickField<string>(row, 'fullName', 'FullName') ?? ''),
              contactNo1: this.normalizeMobile(String(pickField<string>(row, 'contactNo1', 'ContactNo1') ?? mobile)),
              contactNo2: String(pickField<string>(row, 'contactNo2', 'ContactNo2') ?? ''),
              address: String(pickField<string>(row, 'address', 'Address') ?? ''),
              city: String(pickField<string>(row, 'city', 'City') ?? 'Ahmedabad'),
              notes: String(pickField<string>(row, 'notes', 'Notes') ?? '')
            },
            { emitEvent: false }
          );
        } else {
          this.customerFound = false;
          this.showNewCustomer = true;
          this.customerForm.patchValue({ customerID: null }, { emitEvent: false });
        }
      },
      error: () => {
        this.customerLookupLoading = false;
        this.customerFound = false;
        this.showNewCustomer = true;
      }
    });
  }

  checkAvailability() {
    if (!this.selectedProduct) return;
    const { deliveryDate, returnDate } = this.bookingForm.value;
    const params: any = {
      productCode: this.selectedProduct.productCode,
      deliveryDate,
      returnDate
    };
    if (this.isEditMode && this.editBookingId) {
      params.excludeBookingID = this.editBookingId;
    }
    this.api.get<AvailabilityResult>('/booking/check-availability', params).subscribe(r => {
      this.availability = parseAvailability(r.data) ?? {
        success: 0,
        message: r.message || 'Could not check availability'
      };
    });
  }

  checkAvailabilityIfReady() {
    if (this.selectedProduct) this.checkAvailability();
  }

  addItem() {
    if (!this.selectedProduct || this.availability?.success === 0) return;
    const p = this.selectedProduct;
    const productId = pickId(p, 'productID', 'ProductID');
    if (!productId) {
      this.showMsg('Invalid product', 'error');
      return;
    }
    if (this.isProductInBooking(p)) {
      this.showMsg(`${p.productCode} is already in this booking`, 'error');
      return;
    }
    const finalRent =
      (p.rentAmount - (p.rentAmount * this.discountPercent) / 100) * this.itemQty;
    const deposit = p.depositAmount * this.itemQty;

    const displaySize = this.selectedIsFullSet
      ? `Blazer: ${this.selectedTopSize || p.size || '-'} (${this.computedTopCode}) | Pant: ${this.selectedBottomSize || p.size || '-'} (${this.computedBottomCode})`
      : p.size;

    this.items.push({
      productID: productId,
      productCode: p.productCode,
      productName: p.productName,
      size: displaySize,
      color: p.color,
      rentAmount: p.rentAmount * this.itemQty,
      depositAmount: deposit,
      discountPercent: this.discountPercent,
      finalRentAmount: finalRent,
      productImage: p.productImage || '',
      isFullSet: this.selectedIsFullSet,
      topCode: this.computedTopCode,
      topSize: this.selectedTopSize || p.size,
      bottomCode: this.computedBottomCode,
      bottomSize: this.selectedBottomSize || p.size
    });
    this.lastAddedProductId = productId;
    setTimeout(() => {
      if (this.lastAddedProductId === productId) this.lastAddedProductId = null;
    }, 700);
    this.selectedProduct = null;
    this.productSearch = '';
    this.availability = null;
    this.duplicateProductMsg = '';
    this.discountPercent = 0;
    this.itemQty = 1;
    this.advanceManual = false;
    this.recalcAdvance();
  }

  removeItem(i: number) {
    this.items.splice(i, 1);
    this.duplicateProductMsg = '';
    this.recalcAdvance();
  }

  itemLineTotal(item: BookingItem): number {
    return item.finalRentAmount + item.depositAmount;
  }

  saveBooking() {
    this.customerForm.markAllAsTouched();
    if (!this.customerForm.value.contactNo1 || !this.customerForm.value.fullName) {
      this.showMsg('Enter mobile number and customer name', 'error');
      return;
    }
    if (!this.items.length) {
      this.showMsg('Add at least one product', 'error');
      return;
    }
    const user = this.auth.currentUser();
    if (!user?.userID) {
      this.showMsg('Session expired. Please login again.', 'error');
      return;
    }

    this.saving = true;

    // Handle Edit Booking Mode
    if (this.isEditMode && this.editBookingId) {
      const doUpdateBooking = (customerId: number) => {
        const b = this.bookingForm.value;
        const c = this.calc;
        const cf = this.customerForm.value;
        const updatePayload = {
          bookingID: this.editBookingId,
          customerID: customerId,
          customerName: cf.fullName,
          contactNo1: cf.contactNo1,
          contactNo2: cf.contactNo2,
          address: cf.address,
          city: cf.city,
          bookingDate: b.bookingDate,
          startDate: b.deliveryDate,
          endDate: b.returnDate,
          deliveryDate: b.deliveryDate,
          returnDate: b.returnDate,
          deliverySession: b.deliverySession || 'Day',
          returnSession: b.returnSession || 'Day',
          rentDays: this.rentDays,
          totalRentAmount: c.rentWithExtra,
          discountAmount: c.discountAmt,
          depositAmount: c.totalDeposit,
          advanceAmount: c.advance,
          remainingAmount: c.dueAtDelivery,
          totalAmount: c.grandTotal,
          extraChargePerDay: this.effectiveExtraChargePerDay,
          extraDays: this.extraDays,
          extraChargeAmount: c.extraCharge,
          bookingStatus: b.bookingStatus || 'Booked',
          paymentStatus: b.paymentStatus || 'Partial',
          notes: cf.notes || b.notes,
          items: this.items
        };

        this.api.put<{ success?: boolean; message?: string }>('/booking', updatePayload).subscribe({
          next: r => {
            if (r.success) {
              this.afterSave(r.message || 'Booking updated successfully');
            } else {
              this.saving = false;
              this.showMsg(r.message?.trim() || extractErrorMessage(r.data) || 'Update failed', 'error');
            }
          },
          error: () => {
            this.saving = false;
            this.showMsg('Update request failed', 'error');
          }
        });
      };

      const existingId = Number(this.customerForm.value.customerID);
      if (existingId) {
        doUpdateBooking(existingId);
      } else {
        const cf = this.customerForm.value;
        this.api.post<{ id?: number }>('/master/customers', {
          companyID: user.companyID || 1,
          fullName: cf.fullName,
          contactNo1: cf.contactNo1,
          contactNo2: cf.contactNo2,
          address: cf.address,
          city: cf.city,
          notes: cf.notes
        }).subscribe({
          next: cr => {
            if (!cr.success) {
              this.saving = false;
              this.showMsg(cr.message || 'Could not create customer', 'error');
              return;
            }
            const newId = pickId(cr.data, 'id', 'ID', 'customerID', 'CustomerID');
            if (!newId) {
              this.saving = false;
              this.showMsg('Customer saved but ID missing', 'error');
              return;
            }
            this.customerForm.patchValue({ customerID: newId }, { emitEvent: false });
            doUpdateBooking(newId);
          },
          error: () => {
            this.saving = false;
            this.showMsg('Customer save failed', 'error');
          }
        });
      }
      return;
    }

    const saveBookingData = (customerId: number) => {
    const b = this.bookingForm.value;
    const c = this.calc;
    const payload = {
      companyID: user.companyID || 1,
      customerID: customerId,
      bookingCreatedBy: user.userID,
      bookingDate: b.bookingDate,
      startDate: b.deliveryDate,
      endDate: b.returnDate,
      deliveryDate: b.deliveryDate,
      returnDate: b.returnDate,
      deliverySession: b.deliverySession || 'Day',
      returnSession: b.returnSession || 'Day',
      rentDays: this.rentDays,
      totalRentAmount: c.rentWithExtra,
      discountAmount: c.discountAmt,
      depositAmount: c.totalDeposit,
      advanceAmount: c.advance,
      remainingAmount: c.dueAtDelivery,
      totalAmount: c.grandTotal,
      extraChargePerDay: this.effectiveExtraChargePerDay,
      extraDays: this.extraDays,
      extraChargeAmount: c.extraCharge,
      bookingStatus: b.bookingStatus || 'Booked',
      paymentStatus: b.paymentStatus || 'Partial',
      notes: this.customerForm.value.notes || b.notes,
      items: this.items
    };

    this.api.post<{ id?: number; bookingNo?: string }>('/booking', payload).subscribe({
      next: r => {
        if (r.success) {
          const data = normalizeRow(r.data);
          const bookingId = pickId(data, 'id', 'ID', 'bookingID', 'BookingID');
          const payPayload = {
            companyID: user.companyID || 1,
            bookingID: bookingId,
            paymentType: 'Booking Advance',
            paymentMode: this.bookingPaymentMode,
            paymentAmount: c.advance,
            transactionNo: '',
            notes: `Booking payment (${this.payMode})`,
            createdBy: user.userID
          };
          if (bookingId && c.advance > 0) {
            this.api.post('/booking/payment', payPayload).subscribe({
              complete: () => this.afterSave(r.message)
            });
          } else {
            this.afterSave(r.message);
          }
        } else {
          this.saving = false;
          this.showMsg(r.message?.trim() || extractErrorMessage(r.data) || 'Save failed', 'error');
        }
      },
      error: () => {
        this.saving = false;
        this.showMsg('Save request failed', 'error');
      }
    });
    };

    const existingId = Number(this.customerForm.value.customerID);
    if (existingId) {
      saveBookingData(existingId);
      return;
    }
    const cf = this.customerForm.value;
    this.api.post<{ id?: number }>('/master/customers', {
      companyID: user.companyID || 1,
      fullName: cf.fullName,
      contactNo1: cf.contactNo1,
      contactNo2: cf.contactNo2,
      address: cf.address,
      city: cf.city,
      notes: cf.notes
    }).subscribe({
      next: cr => {
        if (!cr.success) {
          this.saving = false;
          this.showMsg(cr.message || 'Could not create customer', 'error');
          return;
        }
        const newId = pickId(cr.data, 'id', 'ID', 'customerID', 'CustomerID');
        if (!newId) {
          this.saving = false;
          this.showMsg('Customer saved but ID missing. Contact support.', 'error');
          return;
        }
        this.customerForm.patchValue({ customerID: newId }, { emitEvent: false });
        saveBookingData(newId);
      },
      error: () => {
        this.saving = false;
        this.showMsg('Customer save failed', 'error');
      }
    });
  }

  loadBookingForEdit(id: number) {
    this.loadingBooking = true;
    this.api.get<any>(`/booking/${id}`).subscribe({
      next: r => {
        this.loadingBooking = false;
        if (!r.success || !r.data) {
          this.showMsg('Booking not found', 'error');
          return;
        }
        const d = asRecord(r.data);
        const header = normalizeRow(d['header'] ?? d['Header']);
        const items = normalizeRows(d['items'] ?? d['Items']);
        const payments = normalizeRows(d['payments'] ?? d['Payments']);

        this.bookingNo = String(pickField<string>(header, 'bookingNo', 'BookingNo') ?? '');
        this.bookingCreatedByName = String(pickField<string>(header, 'createdByName', 'CreatedByName') ?? '');

        // Customer details
        const customerId = pickId(header, 'customerID', 'CustomerID');
        this.customerFound = true;
        this.showNewCustomer = false;
        this.customerForm.patchValue({
          customerID: customerId,
          fullName: String(pickField<string>(header, 'customerName', 'CustomerName', 'fullName', 'FullName') ?? ''),
          contactNo1: this.normalizeMobile(String(pickField<string>(header, 'contactNo1', 'ContactNo1') ?? '')),
          contactNo2: String(pickField<string>(header, 'contactNo2', 'ContactNo2') ?? ''),
          address: String(pickField<string>(header, 'address', 'Address') ?? ''),
          city: String(pickField<string>(header, 'city', 'City') ?? 'Ahmedabad'),
          notes: String(pickField<string>(header, 'customerNotes', 'notes', 'Notes') ?? '')
        }, { emitEvent: false });

        // Dates & Sessions
        const bDate = this.formatDateForInput(pickField<string>(header, 'bookingDate', 'BookingDate'));
        const dDate = this.formatDateForInput(pickField<string>(header, 'deliveryDate', 'DeliveryDate', 'startDate', 'StartDate'));
        const rDate = this.formatDateForInput(pickField<string>(header, 'returnDate', 'ReturnDate', 'endDate', 'EndDate'));
        const dSess = String(pickField<string>(header, 'deliverySession', 'DeliverySession') ?? 'Day');
        const rSess = String(pickField<string>(header, 'returnSession', 'ReturnSession') ?? 'Day');
        const bStatus = String(pickField<string>(header, 'bookingStatus', 'BookingStatus') ?? 'Booked');
        const pStatus = String(pickField<string>(header, 'paymentStatus', 'PaymentStatus') ?? 'Partial');

        this.bookingForm.patchValue({
          bookingDate: bDate || this.today(),
          deliveryDate: dDate || this.today(),
          deliverySession: dSess,
          returnDate: rDate || this.addDays(4),
          returnSession: rSess,
          bookingStatus: bStatus,
          paymentStatus: pStatus,
          notes: String(pickField<string>(header, 'notes', 'Notes') ?? '')
        }, { emitEvent: false });

        // Items
        this.items = items.map(it => {
          const row = normalizeRow(it);
          const isFull = !!(pickField(row, 'isFullSet', 'IsFullSet') ?? false);
          const topC = String(pickField<string>(row, 'topCode', 'TopCode') ?? '');
          const topS = String(pickField<string>(row, 'topSize', 'TopSize') ?? '');
          const botC = String(pickField<string>(row, 'bottomCode', 'BottomCode') ?? '');
          const botS = String(pickField<string>(row, 'bottomSize', 'BottomSize') ?? '');
          const baseSize = String(pickField<string>(row, 'size', 'Size') ?? '');

          let displaySize = baseSize;
          if (isFull || topC || botC) {
            displaySize = `Blazer: ${topS || baseSize || '-'} (${topC}) | Pant: ${botS || baseSize || '-'} (${botC})`;
          }

          return {
            productID: pickId(row, 'productID', 'ProductID'),
            productCode: String(pickField<string>(row, 'productCode', 'ProductCode') ?? ''),
            productName: String(pickField<string>(row, 'productName', 'ProductName') ?? ''),
            size: displaySize,
            color: String(pickField<string>(row, 'color', 'Color') ?? ''),
            rentAmount: Number(pickField(row, 'rentAmount', 'RentAmount') ?? 0),
            depositAmount: Number(pickField(row, 'depositAmount', 'DepositAmount') ?? 0),
            discountPercent: Number(pickField(row, 'discountPercent', 'DiscountPercent') ?? 0),
            finalRentAmount: Number(pickField(row, 'finalRentAmount', 'FinalRentAmount') ?? 0),
            productImage: String(pickField<string>(row, 'productImage', 'ProductImage') ?? ''),
            isFullSet: isFull,
            topCode: topC,
            topSize: topS || baseSize,
            bottomCode: botC,
            bottomSize: botS || baseSize
          };
        });

        // Extra charge per day & Advance
        this.extraChargePerDay = Number(pickField(header, 'extraChargePerDay', 'ExtraChargePerDay') ?? 150);
        this.advanceAmount = Number(pickField(header, 'advanceAmount', 'AdvanceAmount') ?? 0);
        this.advanceManual = true;

        if (payments.length > 0) {
          const p = normalizeRow(payments[0]);
          const mode = String(pickField<string>(p, 'paymentMode', 'PaymentMode') ?? 'Cash');
          if (mode === 'Online' || mode === 'Cash') {
            this.bookingPaymentMode = mode;
          }
        }

        const totalRent = Number(pickField(header, 'totalRentAmount', 'TotalRentAmount') ?? 0);
        this.payMode = (this.advanceAmount >= totalRent && totalRent > 0) ? 'full' : 'partial';
      },
      error: () => {
        this.loadingBooking = false;
        this.showMsg('Failed to load booking details', 'error');
      }
    });
  }

  private formatDateForInput(dateStr?: string | null): string {
    if (!dateStr) return '';
    const str = String(dateStr).trim();
    const match = str.match(/^(\d{4}-\d{2}-\d{2})/);
    if (match) {
      return match[1];
    }
    const ddmmyyyy = str.match(/^(\d{2})-(\d{2})-(\d{4})/);
    if (ddmmyyyy) {
      return `${ddmmyyyy[3]}-${ddmmyyyy[2]}-${ddmmyyyy[1]}`;
    }
    try {
      const d = new Date(str);
      if (isNaN(d.getTime())) return '';
      return this.formatDateLocal(d);
    } catch {
      return '';
    }
  }

  private formatDateLocal(d: Date): string {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  private afterSave(msg?: string) {
    this.saving = false;
    if (!this.isEditMode) {
      this.notifService.loadHeaderNotifications();
    }
    this.showMsg(msg || (this.isEditMode ? 'Booking updated successfully' : 'Booking saved successfully'), 'success');
    setTimeout(() => this.router.navigate(['/booking/list']), 1200);
  }

  private showMsg(text: string, type: 'success' | 'error') {
    this.message = text;
    this.messageType = type;
    if (type === 'success') {
      this.alert.toastSuccess(text);
      setTimeout(() => { if (this.message === text) this.message = ''; }, 4000);
    } else {
      this.alert.toastError(text);
    }
  }

  private today() {
    return this.formatDateLocal(new Date());
  }

  private addDays(n: number) {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return this.formatDateLocal(d);
  }
}
