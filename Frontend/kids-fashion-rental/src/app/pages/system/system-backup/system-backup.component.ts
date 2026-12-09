import { CommonModule, DatePipe } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AlertService } from '../../../core/services/alert.service';
import { BackupFileInfo, BackupSummary, SystemBackupService } from '../../../core/services/system-backup.service';

@Component({
  selector: 'app-system-backup',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, DatePipe],
  templateUrl: './system-backup.component.html',
  styleUrl: './system-backup.component.scss'
})
export class SystemBackupComponent implements OnInit {
  private backupService = inject(SystemBackupService);
  private alert = inject(AlertService);

  loading = true;
  creating = false;
  downloadingFile = '';
  deletingFile = '';
  includeMedia = true;
  errorMessage = '';
  lastCreatedFile: BackupFileInfo | null = null;
  summary: BackupSummary | null = null;

  ngOnInit() {
    this.loadSummary();
  }

  loadSummary() {
    this.loading = true;
    this.errorMessage = '';
    this.backupService.getSummary().subscribe({
      next: res => {
        this.loading = false;
        if (res.success && res.data) {
          this.summary = res.data;
        } else {
          this.errorMessage = res.message || 'Unable to load backup overview.';
        }
      },
      error: () => {
        this.loading = false;
        this.errorMessage = 'Failed to connect to the backup service.';
      }
    });
  }

  runBackupData() {
    if (this.creating) return;
    this.creating = true;
    this.errorMessage = '';

    this.backupService.createBackup(this.includeMedia).subscribe({
      next: res => {
        this.creating = false;
        if (res.success && res.file) {
          this.lastCreatedFile = res.file;
          if (this.summary) {
            this.summary = {
              ...this.summary,
              backups: [res.file, ...this.summary.backups.filter(b => b.fileName !== res.file!.fileName)]
            };
          }
          this.alert.success('Backup Complete', `${res.file.fileName} is ready and downloading now.`);
          this.downloadFile(res.file.fileName);
        } else {
          this.errorMessage = res.message || 'Backup failed.';
          this.alert.error(this.errorMessage);
        }
      },
      error: () => {
        this.creating = false;
        this.errorMessage = 'Backup failed. Please verify backend server is running.';
        this.alert.error(this.errorMessage);
      }
    });
  }

  downloadFile(fileName: string) {
    if (!fileName || this.downloadingFile) return;
    this.downloadingFile = fileName;
    this.backupService.downloadBackup(fileName).subscribe({
      next: blob => {
        this.downloadingFile = '';
        this.backupService.triggerBrowserDownload(blob, fileName);
      },
      error: () => {
        this.downloadingFile = '';
        this.alert.error('Unable to download backup archive.');
      }
    });
  }

  async deleteFile(file: BackupFileInfo) {
    const ok = await this.alert.confirmDelete(`backup "${file.fileName}"`);
    if (!ok) return;

    this.deletingFile = file.fileName;
    this.backupService.deleteBackup(file.fileName).subscribe({
      next: res => {
        this.deletingFile = '';
        if (res.success) {
          if (this.summary) {
            this.summary = {
              ...this.summary,
              backups: this.summary.backups.filter(b => b.fileName !== file.fileName)
            };
          }
          this.alert.success('Deleted', 'Backup file removed from server storage.');
        } else {
          this.alert.error(res.message || 'Could not delete backup file.');
        }
      },
      error: () => {
        this.deletingFile = '';
        this.alert.error('Failed to delete backup file.');
      }
    });
  }

  formatSize(bytes: number): string {
    return this.backupService.formatBytes(bytes);
  }
}
