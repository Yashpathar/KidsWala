import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, map, of, switchMap } from 'rxjs';
import { from } from 'rxjs';
import { ApiService } from './api.service';
import { ApiResult } from '../models/api.models';
import { compressImageFile, getImageUrl } from '../utils/image.utils';

@Injectable({ providedIn: 'root' })
export class DamagePicService {
  private api = inject(ApiService);

  parseDamageImages(raw: unknown): string[] {
    if (!raw) return [];
    if (Array.isArray(raw)) {
      return raw.map(x => String(x || '').trim()).filter(Boolean);
    }
    const text = String(raw).trim();
    if (!text) return [];
    if (text.startsWith('[')) {
      try {
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed)) {
          return parsed.map(x => String(x || '').trim()).filter(Boolean);
        }
      } catch {
        // Fallback below
      }
    }
    return text.split(',').map(s => s.trim()).filter(Boolean);
  }

  serializeDamageImages(images: string[]): string {
    const clean = (images || []).map(x => String(x || '').trim()).filter(Boolean);
    if (!clean.length) return '';
    return clean.length === 1 ? clean[0] : JSON.stringify(clean);
  }

  imageUrl(path?: string): string {
    return getImageUrl(path, 'product');
  }

  uploadFile(file: File): Observable<ApiResult<string>> {
    return from(compressImageFile(file)).pipe(
      switchMap(compressed => this.api.uploadFile<string>('/upload/image', compressed))
    );
  }

  uploadFiles(files: FileList | File[]): Observable<{ uploaded: string[]; failedCount: number }> {
    const list = Array.from(files || []).filter(f => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(f.name));
    if (!list.length) return of({ uploaded: [], failedCount: 0 });

    return forkJoin(list.map(f => this.uploadFile(f))).pipe(
      map(results => {
        const uploaded: string[] = [];
        let failedCount = 0;
        for (const r of results) {
          if (r.success && r.data) {
            uploaded.push(String(r.data));
          } else {
            failedCount++;
          }
        }
        return { uploaded, failedCount };
      })
    );
  }

  saveBookingDamagePics(bookingId: number, images: string[]): Observable<ApiResult<unknown>> {
    return this.api.post<unknown>('/booking/damage-pic', {
      bookingID: bookingId,
      damageImage: this.serializeDamageImages(images)
    });
  }
}
