import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';
import { asArray, normalizeRow, pickField, pickId } from '../models/api.models';

export interface AppNotification {
  notificationID: number;
  title: string;
  message: string;
  notificationType: string;
  referenceID: number | null;
  isRead: boolean;
  isSeen: boolean;
  seenStatus: 'Seen' | 'Not Seen';
  createdDate: string;
}

@Injectable({ providedIn: 'root' })
export class NotificationService {
  private api = inject(ApiService);
  private auth = inject(AuthService);

  headerNotifications = signal<AppNotification[]>([]);
  allNotifications = signal<AppNotification[]>([]);
  loadingHeader = signal(false);
  loadingAll = signal(false);

  unseenCount = computed(() => this.headerNotifications().filter(n => !n.isSeen).length);

  private mapRow(raw: unknown): AppNotification {
    const row = normalizeRow(raw);
    const isRead = !!(row['isRead'] ?? row['IsRead'] ?? row['isSeen'] ?? row['IsSeen']);
    const refRaw = pickField<number | string | null>(row, 'referenceID', 'ReferenceID');
    return {
      notificationID: pickId(row, 'notificationID', 'NotificationID'),
      title: String(pickField(row, 'title', 'Title') ?? ''),
      message: String(pickField(row, 'message', 'Message') ?? ''),
      notificationType: String(pickField(row, 'notificationType', 'NotificationType') ?? ''),
      referenceID: refRaw != null && refRaw !== '' ? Number(refRaw) : null,
      isRead,
      isSeen: isRead,
      seenStatus: isRead ? 'Seen' : 'Not Seen',
      createdDate: String(pickField(row, 'createdDate', 'CreatedDate') ?? '')
    };
  }

  loadHeaderNotifications() {
    if (!this.auth.isLoggedIn()) return;
    this.loadingHeader.set(true);
    this.api.get<unknown>('/notification', {
      companyId: this.auth.currentUser()?.companyID,
      top: 20,
      onlyToday: true,
      onlyUnseen: true
    }).subscribe({
      next: r => {
        this.loadingHeader.set(false);
        if (r.success) {
          const mapped = asArray(r.data)
            .map(x => this.mapRow(x))
            .filter(n => !n.isSeen);
          this.headerNotifications.set(mapped);
        }
      },
      error: () => this.loadingHeader.set(false)
    });
  }

  loadAllNotifications() {
    if (!this.auth.isLoggedIn()) return;
    this.loadingAll.set(true);
    this.api.get<unknown>('/notification', {
      companyId: this.auth.currentUser()?.companyID,
      top: 100,
      onlyToday: false,
      onlyUnseen: false
    }).subscribe({
      next: r => {
        this.loadingAll.set(false);
        if (r.success) {
          this.allNotifications.set(asArray(r.data).map(x => this.mapRow(x)));
        }
      },
      error: () => this.loadingAll.set(false)
    });
  }

  markAsSeen(n: AppNotification) {
    // Remove from header notifications immediately after marking Seen
    this.headerNotifications.update(list =>
      list.filter(item => item.notificationID !== n.notificationID)
    );
    this.allNotifications.update(list =>
      list.map(item =>
        item.notificationID === n.notificationID
          ? { ...item, isRead: true, isSeen: true, seenStatus: 'Seen' }
          : item
      )
    );

    this.api.post(`/notification/${n.notificationID}/seen`, { isSeen: true }).subscribe({
      next: r => {
        if (!r.success) {
          this.loadHeaderNotifications();
        }
      },
      error: () => this.loadHeaderNotifications()
    });
  }

  toggleSeenStatus(n: AppNotification) {
    const nextSeen = !n.isSeen;
    this.allNotifications.update(list =>
      list.map(item =>
        item.notificationID === n.notificationID
          ? { ...item, isRead: nextSeen, isSeen: nextSeen, seenStatus: nextSeen ? 'Seen' : 'Not Seen' }
          : item
      )
    );
    if (nextSeen) {
      this.headerNotifications.update(list =>
        list.filter(item => item.notificationID !== n.notificationID)
      );
    }

    this.api.post(`/notification/${n.notificationID}/seen`, { isSeen: nextSeen }).subscribe({
      next: () => this.loadHeaderNotifications(),
      error: () => {
        this.loadAllNotifications();
        this.loadHeaderNotifications();
      }
    });
  }

  markAllTodaySeen() {
    this.headerNotifications.set([]);
    this.allNotifications.update(list =>
      list.map(item => ({ ...item, isRead: true, isSeen: true, seenStatus: 'Seen' }))
    );

    const companyId = this.auth.currentUser()?.companyID;
    const qs = companyId ? `?companyId=${companyId}&onlyToday=true` : '?onlyToday=true';
    this.api.post(`/notification/read-all${qs}`, {}).subscribe({
      next: () => this.loadHeaderNotifications(),
      error: () => this.loadHeaderNotifications()
    });
  }
}
