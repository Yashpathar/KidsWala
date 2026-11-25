import { environment } from '../../../environments/environment';

export const DEFAULT_PRODUCT_IMAGE = `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 24 24" fill="none" stroke="%2394a3b8" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="background:%23f1f5f9;border-radius:8px"><path d="M20.38 3.46L16 2a4 4 0 0 0-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"/></svg>`;

export const DEFAULT_LOGO_IMAGE = `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 24 24" fill="none" stroke="%23dc9750" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="background:%23fdf5eb;border-radius:8px"><path d="M3 21h18"/><path d="M9 8h1"/><path d="M9 12h1"/><path d="M9 16h1"/><path d="M14 8h1"/><path d="M14 12h1"/><path d="M14 16h1"/><path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16"/></svg>`;

export function getImageUrl(path?: string, type: 'product' | 'logo' = 'product'): string {
  if (!path || !path.trim()) {
    return type === 'logo' ? DEFAULT_LOGO_IMAGE : DEFAULT_PRODUCT_IMAGE;
  }
  if (path.startsWith('http') || path.startsWith('data:')) {
    return path;
  }
  const base = environment.apiUrl.replace(/\/api\/?$/, '');
  return `${base}${path.startsWith('/') ? path : '/' + path}`;
}

export function handleImageError(event: Event, type: 'product' | 'logo' = 'product'): void {
  const imgElement = event.target as HTMLImageElement;
  if (imgElement) {
    imgElement.src = type === 'logo' ? DEFAULT_LOGO_IMAGE : DEFAULT_PRODUCT_IMAGE;
  }
}

/**
 * Automatically compresses and optimizes image files before uploading.
 * - Allows any size image (even 20MB-50MB smartphone photos) to upload quickly and cleanly.
 * - Caps maximum dimension to 2048px (preserving crisp HD product detail).
 * - Exports as high-quality JPEG (or WebP) with 0.88 quality.
 * - Bypasses vector / animations like SVG or GIF.
 */
export async function compressImageFile(
  file: File,
  maxDimension: number = 2048,
  quality: number = 0.88
): Promise<File> {
  if (!file || !file.type.startsWith('image/') || file.type.includes('svg') || file.type.includes('gif')) {
    return file;
  }

  // If already under 750KB and already JPEG or WebP, no recompression needed
  if (file.size <= 750 * 1024 && (file.type === 'image/jpeg' || file.type === 'image/webp')) {
    return file;
  }

  return new Promise<File>((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          return resolve(file);
        }

        // Fill white background in case image had transparency converted to jpeg
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, width, height);

        const mimeType = file.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              return resolve(file);
            }
            if (blob.size < file.size) {
              const dotIndex = file.name.lastIndexOf('.');
              const baseName = dotIndex > 0 ? file.name.substring(0, dotIndex) : file.name;
              const ext = mimeType === 'image/webp' ? '.webp' : '.jpg';
              const compressedFile = new File([blob], `${baseName}${ext}`, {
                type: mimeType,
                lastModified: Date.now()
              });
              resolve(compressedFile);
            } else {
              resolve(file);
            }
          },
          mimeType,
          quality
        );
      };
      img.onerror = () => resolve(file);
      img.src = e.target?.result as string;
    };
    reader.onerror = () => resolve(file);
    reader.readAsDataURL(file);
  });
}

