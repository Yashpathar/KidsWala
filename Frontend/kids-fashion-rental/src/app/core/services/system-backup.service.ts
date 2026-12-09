import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ApiService } from './api.service';
import { asArray, asRecord, normalizeRow, normalizeRows } from '../models/api.models';

export interface BackupTableStat {
  tableName: string;
  rowCount: number;
}

export interface BackupFileInfo {
  fileName: string;
  sizeBytes: number;
  createdAt: string;
  createdBy: string;
  scope: string;
  tableCount: number;
  totalRows: number;
  mediaFileCount: number;
  includesMedia: boolean;
}

export interface BackupSummary {
  databaseName: string;
  scopeLabel: string;
  totalTables: number;
  totalRows: number;
  mediaFileCount: number;
  mediaTotalBytes: number;
  tables: BackupTableStat[];
  backups: BackupFileInfo[];
}

@Injectable({ providedIn: 'root' })
export class SystemBackupService {
  private api = inject(ApiService);

  getSummary(): Observable<{ success: boolean; message: string; data: BackupSummary | null }> {
    return this.api.get<unknown>('/system/backup/summary').pipe(
      map(r => {
        if (!r.success || !r.data) {
          return { success: false, message: r.message || 'Failed to load backup summary.', data: null };
        }
        const d = normalizeRow(asRecord(r.data));
        const tables = normalizeRows(asArray(d['tables'])).map(t => ({
          tableName: String(t['tableName'] ?? ''),
          rowCount: Number(t['rowCount'] ?? 0)
        }));
        const backups = normalizeRows(asArray(d['backups'])).map(b => this.mapBackupRow(b));
        return {
          success: true,
          message: r.message,
          data: {
            databaseName: String(d['databaseName'] ?? ''),
            scopeLabel: String(d['scopeLabel'] ?? 'Full System'),
            totalTables: Number(d['totalTables'] ?? tables.length),
            totalRows: Number(d['totalRows'] ?? 0),
            mediaFileCount: Number(d['mediaFileCount'] ?? 0),
            mediaTotalBytes: Number(d['mediaTotalBytes'] ?? 0),
            tables,
            backups
          }
        };
      })
    );
  }

  createBackup(includeMedia = true): Observable<{ success: boolean; message: string; file: BackupFileInfo | null }> {
    return this.api.post<unknown>(`/system/backup/create?includeMedia=${includeMedia}`, {}).pipe(
      map(r => {
        if (!r.success || !r.data) {
          return { success: false, message: r.message || 'Backup creation failed.', file: null };
        }
        const row = normalizeRow(asRecord(r.data));
        return {
          success: true,
          message: r.message || 'Backup completed.',
          file: this.mapBackupRow(row)
        };
      })
    );
  }

  downloadBackup(fileName: string): Observable<Blob> {
    return this.api.downloadBlob(`/system/backup/download/${encodeURIComponent(fileName)}`);
  }

  deleteBackup(fileName: string) {
    return this.api.delete<unknown>(`/system/backup/${encodeURIComponent(fileName)}`);
  }

  triggerBrowserDownload(blob: Blob, fileName: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  formatBytes(bytes: number): string {
    if (!bytes || bytes <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    const val = bytes / Math.pow(1024, i);
    return `${val >= 10 || i === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[i]}`;
  }

  private mapBackupRow(b: Record<string, unknown>): BackupFileInfo {
    return {
      fileName: String(b['fileName'] ?? ''),
      sizeBytes: Number(b['sizeBytes'] ?? 0),
      createdAt: String(b['createdAt'] ?? ''),
      createdBy: String(b['createdBy'] ?? 'System'),
      scope: String(b['scope'] ?? 'Full System'),
      tableCount: Number(b['tableCount'] ?? 0),
      totalRows: Number(b['totalRows'] ?? 0),
      mediaFileCount: Number(b['mediaFileCount'] ?? 0),
      includesMedia: Boolean(b['includesMedia'])
    };
  }
}
