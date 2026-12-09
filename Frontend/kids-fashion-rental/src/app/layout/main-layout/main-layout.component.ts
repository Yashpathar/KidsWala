import { Component, OnInit, HostListener, ViewChild, ElementRef, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { AppNotification, NotificationService } from '../../core/services/notification.service';
import { ImageLightboxService } from '../../core/services/image-lightbox.service';
import { getImageUrl, handleImageError } from '../../core/utils/image.utils';

interface QuickNavItem {
  label: string;
  route: string;
  icon: string;
  menuKey: string;
  keywords: string;
}

const QUICK_NAV_ITEMS: QuickNavItem[] = [
  { label: 'Dashboard', route: '/dashboard', icon: 'bi-grid-1x2-fill', menuKey: 'dashboard', keywords: 'home summary stats' },
  { label: 'Add Booking', route: '/booking/add', icon: 'bi-plus-circle-fill', menuKey: 'bookingAdd', keywords: 'new booking create customer rent' },
  { label: 'Booking List', route: '/booking/list', icon: 'bi-journal-text', menuKey: 'bookingList', keywords: 'bookings orders delivery return invoice' },
  { label: 'Bill Search', route: '/booking/bill-search', icon: 'bi-receipt-cutoff', menuKey: 'billSearch', keywords: 'bill number search lookup invoice bk' },
  { label: 'Damage & Penalty', route: '/booking/damage-pics', icon: 'bi-shield-exclamation', menuKey: 'damagePics', keywords: 'damage penalty late return photo tear stain' },
  { label: 'Rental Calendar', route: '/booking/calendar', icon: 'bi-calendar3', menuKey: 'bookingCalendar', keywords: 'calendar schedule delivery return month' },
  { label: 'Availability Check', route: '/booking/availability-check', icon: 'bi-calendar-check-fill', menuKey: 'availabilityCheck', keywords: 'product check dates free' },
  { label: 'Product Master', route: '/masters/product', icon: 'bi-bag-check', menuKey: 'product', keywords: 'products items blazer dress' },
  { label: 'Bulk Product Add', route: '/masters/bulk-product', icon: 'bi-file-earmark-excel', menuKey: 'product', keywords: 'excel import bulk' },
  { label: 'Category Master', route: '/masters/category', icon: 'bi-folder2-open', menuKey: 'category', keywords: 'categories' },
  { label: 'Size Master', route: '/masters/size', icon: 'bi-rulers', menuKey: 'size', keywords: 'sizes' },
  { label: 'Color Master', route: '/masters/color', icon: 'bi-palette', menuKey: 'color', keywords: 'colors' },
  { label: 'Today Delivery', route: '/reports/delivery', icon: 'bi-truck', menuKey: 'reportDelivery', keywords: 'delivery report today' },
  { label: 'Today Return', route: '/reports/return', icon: 'bi-arrow-return-left', menuKey: 'reportReturn', keywords: 'return report refund' },
  { label: 'Payment Report', route: '/reports/payments', icon: 'bi-credit-card-2-front', menuKey: 'reportPayment', keywords: 'payments cash online' },
  { label: 'All Reports', route: '/reports', icon: 'bi-bar-chart-line-fill', menuKey: 'reportBooking', keywords: 'reports analytics' },
  { label: 'Company Master', route: '/masters/company', icon: 'bi-building', menuKey: 'company', keywords: 'companies' },
  { label: 'Branch Master', route: '/masters/branch', icon: 'bi-shop', menuKey: 'branch', keywords: 'branches' },
  { label: 'User Master', route: '/masters/user', icon: 'bi-people', menuKey: 'user', keywords: 'users staff' },
  { label: 'Role Master', route: '/masters/role', icon: 'bi-shield-check', menuKey: 'role', keywords: 'roles' },
  { label: 'Role Rights', route: '/masters/role-rights', icon: 'bi-shield-lock', menuKey: 'roleRights', keywords: 'permissions rights' },
  { label: 'Staff Attendance', route: '/system/attendance', icon: 'bi-fingerprint', menuKey: 'staffAttendance', keywords: 'attendance punch in out staff booking count' },
  { label: 'Backup Data', route: '/system/backup', icon: 'bi-cloud-arrow-down-fill', menuKey: 'systemBackup', keywords: 'system backup data export sql zip download' },
  { label: 'WhatsApp API', route: '/system/whatsapp', icon: 'bi-whatsapp', menuKey: 'whatsappSettings', keywords: 'whatsapp api pdf meta ultramsg wati twilio' }
];

@Component({
  selector: 'app-main-layout',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './main-layout.component.html',
  styleUrl: './main-layout.component.scss'
})
export class MainLayoutComponent implements OnInit {
  @ViewChild('quickSearchInput') quickSearchInput?: ElementRef<HTMLInputElement>;

  sidebarOpen = true;
  mobileSidebarOpen = false;
  auth = inject(AuthService);
  notifService = inject(NotificationService);
  lightbox = inject(ImageLightboxService);
  private router = inject(Router);

  notifOpen = false;
  allNotifModalOpen = false;
  notifFilter: 'all' | 'unseen' | 'seen' = 'all';

  quickSearch = '';
  quickSearchOpen = false;

  imageUrl(path?: string): string {
    return getImageUrl(path, 'logo');
  }

  onImgError(event: Event) {
    handleImageError(event, 'logo');
  }

  ngOnInit() {
    this.loadNotifications();
    if (this.auth.isLoggedIn()) {
      this.auth.loadMenuRights().subscribe();
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent) {
    const target = event.target as HTMLElement | null;
    if (this.notifOpen && target && !target.closest('.notif-wrap')) {
      this.notifOpen = false;
    }
    if (this.quickSearchOpen && target && !target.closest('.search-wrap')) {
      this.quickSearchOpen = false;
    }
  }

  @HostListener('document:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.quickSearchOpen = true;
      setTimeout(() => this.quickSearchInput?.nativeElement.focus(), 0);
      return;
    }
    if (event.key === 'Escape') {
      if (this.lightbox.isOpen()) {
        this.lightbox.close();
      } else if (this.allNotifModalOpen) {
        this.closeAllNotificationsModal();
      } else if (this.notifOpen) {
        this.notifOpen = false;
      } else if (this.quickSearchOpen) {
        this.quickSearchOpen = false;
      }
    }
  }

  get billLookupCandidate(): string {
    if (!this.auth.canViewAnyMenu(['billSearch', 'bookingList', 'bookingAdd'])) return '';
    const cleaned = this.quickSearch.trim().replace(/^#+/, '').trim();
    return /^(?:bk)?\d{1,}$/i.test(cleaned) ? cleaned : '';
  }

  searchBillQuick(billNo: string) {
    this.quickSearch = '';
    this.quickSearchOpen = false;
    this.router.navigate(['/booking/bill-search'], { queryParams: { bill: billNo } });
  }

  get filteredQuickNav(): QuickNavItem[] {
    const q = this.quickSearch.trim().toLowerCase();
    const allowed = QUICK_NAV_ITEMS.filter(item => this.auth.canViewMenu(item.menuKey));
    if (!q) return allowed.slice(0, 6);
    return allowed.filter(
      item => item.label.toLowerCase().includes(q) || item.keywords.includes(q)
    );
  }

  navigateQuick(item: QuickNavItem) {
    this.quickSearch = '';
    this.quickSearchOpen = false;
    this.router.navigateByUrl(item.route);
  }

  onQuickSearchEnter() {
    if (this.billLookupCandidate) {
      this.searchBillQuick(this.billLookupCandidate);
      return;
    }
    const first = this.filteredQuickNav[0];
    if (first) this.navigateQuick(first);
  }

  get notifications(): AppNotification[] {
    return this.notifService.headerNotifications();
  }

  get filteredAllNotifications(): AppNotification[] {
    const all = this.notifService.allNotifications();
    if (this.notifFilter === 'unseen') return all.filter(n => !n.isSeen);
    if (this.notifFilter === 'seen') return all.filter(n => n.isSeen);
    return all;
  }

  loadNotifications() {
    this.notifService.loadHeaderNotifications();
  }

  unreadCount() {
    return this.notifService.unseenCount();
  }

  toggleNotif(event: Event) {
    event.stopPropagation();
    this.notifOpen = !this.notifOpen;
    if (this.notifOpen) {
      this.loadNotifications();
    }
  }

  markRead(n: AppNotification, event?: Event) {
    event?.stopPropagation();
    this.notifService.markAsSeen(n);
  }

  markAllSeen(event: Event) {
    event.stopPropagation();
    this.notifService.markAllTodaySeen();
  }

  openAllNotificationsModal(event: Event) {
    event.stopPropagation();
    this.notifOpen = false;
    this.notifFilter = 'all';
    this.allNotifModalOpen = true;
    this.notifService.loadAllNotifications();
  }

  closeAllNotificationsModal() {
    this.allNotifModalOpen = false;
  }

  toggleSeen(n: AppNotification) {
    this.notifService.toggleSeenStatus(n);
  }

  toggleSidebar() {
    if (window.innerWidth <= 992) {
      this.mobileSidebarOpen = !this.mobileSidebarOpen;
    } else {
      this.sidebarOpen = !this.sidebarOpen;
    }
  }

  closeMobileSidebar() {
    this.mobileSidebarOpen = false;
  }
}
