import { Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DamagePicService } from '../../../core/services/damage-pic.service';
import { AlertService } from '../../../core/services/alert.service';
import { ImageLightboxService } from '../../../core/services/image-lightbox.service';

@Component({
  selector: 'app-damage-pic-uploader',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './damage-pic-uploader.component.html',
  styleUrl: './damage-pic-uploader.component.scss'
})
export class DamagePicUploaderComponent {
  @Input() images: string[] = [];
  @Input() bookingId = 0;
  @Input() autoSave = false;
  @Input() readonly = false;
  @Input() title = 'Damage Photos';
  @Output() imagesChange = new EventEmitter<string[]>();

  private damagePic = inject(DamagePicService);
  private alert = inject(AlertService);
  lightbox = inject(ImageLightboxService);

  uploading = false;
  saving = false;

  photoUrl(path: string): string {
    return this.damagePic.imageUrl(path);
  }

  onFilesSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (!input.files?.length) return;
    const files = input.files;
    this.uploading = true;

    this.damagePic.uploadFiles(files).subscribe({
      next: ({ uploaded, failedCount }) => {
        this.uploading = false;
        input.value = '';
        if (!uploaded.length) {
          this.alert.toastError(failedCount > 0 ? 'Failed to upload damage photo' : 'Please select valid image files');
          return;
        }
        const nextList = [...this.images, ...uploaded];
        this.commitImages(nextList, `${uploaded.length} damage photo${uploaded.length > 1 ? 's' : ''} added`);
        if (failedCount > 0) {
          this.alert.toastWarning(`${failedCount} file(s) failed to upload.`);
        }
      },
      error: () => {
        this.uploading = false;
        input.value = '';
        this.alert.toastError('Image upload failed');
      }
    });
  }

  removePhoto(index: number) {
    const nextList = this.images.filter((_, i) => i !== index);
    this.commitImages(nextList, 'Damage photo removed');
  }

  private commitImages(nextList: string[], toastMsg: string) {
    this.images = nextList;
    this.imagesChange.emit(nextList);

    if (this.autoSave && this.bookingId > 0) {
      this.saving = true;
      this.damagePic.saveBookingDamagePics(this.bookingId, nextList).subscribe({
        next: res => {
          this.saving = false;
          if (res.success) {
            this.alert.toastSuccess(toastMsg);
          } else {
            this.alert.toastError(res.message || 'Could not save damage photos');
          }
        },
        error: () => {
          this.saving = false;
          this.alert.toastError('Failed to save damage photos');
        }
      });
    }
  }
}
