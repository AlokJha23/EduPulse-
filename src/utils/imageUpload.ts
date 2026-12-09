/**
 * Reads any image file selected by the user (PNG, JPG, JPEG, WebP, SVG, GIF, BMP, ICO, AVIF, etc.),
 * compresses oversized raster photos into lightweight WebP/JPEG/PNG Data URLs, and returns a clean
 * URL suitable for persistent storage, <img> rendering, and PDF report cards.
 *
 * - Preserves SVG / GIF / small images (< 120 KB) without unnecessary re-encoding.
 * - Downscales oversized raster images to fit within maxDim x maxDim.
 * - Uses WebP/JPEG compression when transparency is absent, preserving PNG alpha for stamps/logos.
 */
function canvasHasTransparency(ctx: CanvasRenderingContext2D, width: number, height: number): boolean {
  try {
    const sampleW = Math.min(width, 128);
    const sampleH = Math.min(height, 128);
    const data = ctx.getImageData(0, 0, sampleW, sampleH).data;
    for (let i = 3; i < data.length; i += 16) {
      if (data[i] < 250) return true;
    }
  } catch {
    // Default to preserving PNG if pixel read fails
  }
  return false;
}

export async function readImageFileAsDataUrl(file: File, maxDim = 512): Promise<string> {
  const isImageMime = file.type && file.type.startsWith('image/');
  const isImageExt = /\.(png|jpe?g|webp|gif|svg|bmp|ico|avif|tiff?|jfif|heic|heif)$/i.test(file.name);

  if (!isImageMime && !isImageExt) {
    throw new Error('Please choose a valid image file (PNG, JPG, WebP, SVG, GIF, BMP, etc.).');
  }

  const maxBytes = 12 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error('Image file is too large (max 12MB). Please select a smaller image.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read the selected image file.'));
    reader.readAsDataURL(file);
  });

  // Preserve SVG, GIF, or compact images (< 120KB) directly
  const isSvgOrGif =
    file.type === 'image/svg+xml' ||
    file.type === 'image/gif' ||
    /\.svg$/i.test(file.name) ||
    /\.gif$/i.test(file.name);

  if (isSvgOrGif || file.size <= 120 * 1024) {
    return rawDataUrl;
  }

  // Downscale and compress raster photos/logos while preserving transparency for PNG stamps/logos
  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const { width, height } = img;
        if (!width || !height) {
          resolve(rawDataUrl);
          return;
        }

        const needsResize = width > maxDim || height > maxDim;
        const scale = needsResize ? Math.min(maxDim / width, maxDim / height) : 1;
        const targetW = Math.max(1, Math.round(width * scale));
        const targetH = Math.max(1, Math.round(height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }

        ctx.drawImage(img, 0, 0, targetW, targetH);

        const hasAlpha =
          (file.type === 'image/png' || /\.png$/i.test(file.name)) &&
          canvasHasTransparency(ctx, targetW, targetH);

        const candidates: string[] = [];
        if (hasAlpha) {
          candidates.push(canvas.toDataURL('image/webp', 0.84));
          candidates.push(canvas.toDataURL('image/png'));
        } else {
          candidates.push(canvas.toDataURL('image/webp', 0.8));
          candidates.push(canvas.toDataURL('image/jpeg', 0.82));
        }

        const bestCompressed = candidates
          .filter((c) => c.startsWith('data:image/'))
          .sort((a, b) => a.length - b.length)[0];

        if (bestCompressed && bestCompressed.length < rawDataUrl.length) {
          resolve(bestCompressed);
        } else {
          resolve(rawDataUrl);
        }
      } catch {
        resolve(rawDataUrl);
      }
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}
