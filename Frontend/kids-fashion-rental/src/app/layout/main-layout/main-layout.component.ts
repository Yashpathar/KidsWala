import { Component, OnInit, HostListener, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { AppNotification, NotificationService } from '../../core/services/notification.service';
import { ImageLightboxService } from '../../core/services/image-lightbox.service';
import { getImageUrl, handleImageError } from '../../core/utils/image.utils';

@Component({
  selector: 'app-main-layout',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './main-layout.component.html',
  styleUrl: './main-layout.component.scss'
})
export class MainLayoutComponent implements OnInit {
  sidebarOpen = true;
  mobileSidebarOpen = false;
  auth = inject(AuthService);
  notifService = inject(NotificationService);
  lightbox = inject(ImageLightboxService);
  notifOpen = false;
  allNotifModalOpen = false;
  notifFilter: 'all' | 'unseen' | 'seen' = 'all';

  imageUrl(path?: string): string {
    return getImageUrl(path, 'logo');
  }

  onImgError(event: Event) {
    handleImageError(event, 'logo');
  }

  ngOnInit() {
    this.loadNotifications();
    if (this.auth.isLoggedIn() && !this.auth.hasMenuRights()) {
      this.auth.loadMenuRights().subscribe();
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent) {
    const target = event.target as HTMLElement | null;
    if (this.notifOpen && target && !target.closest('.notif-wrap')) {
      this.notifOpen = false;
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey() {
    if (this.lightbox.isOpen()) {
      this.lightbox.close();
    } else if (this.allNotifModalOpen) {
      this.closeAllNotificationsModal();
    } else if (this.notifOpen) {
      this.notifOpen = false;
    }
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
