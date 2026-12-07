import { Injectable, signal } from '@angular/core';
import { getImageUrl } from '../utils/image.utils';

@Injectable({ providedIn: 'root' })
export class ImageLightboxService {
  isOpen = signal(false);
  imageUrl = signal('');
  title = signal('');

  open(pathOrUrl?: string | null, title?: string, event?: Event) {
    event?.stopPropagation();
    if (!pathOrUrl) return;
    const resolved = pathOrUrl.startsWith('http') || pathOrUrl.startsWith('data:')
      ? pathOrUrl
      : getImageUrl(pathOrUrl, 'product');
    if (!resolved) return;
    this.imageUrl.set(resolved);
    this.title.set(title || 'Product Image');
    this.isOpen.set(true);
  }

  close() {
    this.isOpen.set(false);
  }
}
