/// <reference lib="webworker" />
// Off the main thread: SHA-256 of the untouched original + a ~400 px preview.
// ponytail: JPEG previews instead of the spec's WebP (Safari's OffscreenCanvas can't
// encode WebP); no 1600 px medium — the viewer zooms the original. Add medium if
// item screens feel slow on 12 MP originals.

export interface PhotoJob { id: string; file: Blob }
export type PhotoResult =
  | { id: string; ok: true; sha256: string; width: number; height: number; preview: Blob }
  | { id: string; ok: false; error: string };

const MAX = 400;

self.onmessage = async (e: MessageEvent<PhotoJob>) => {
  const { id, file } = e.data;
  try {
    const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    const sha256 = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const s = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
    const c = new OffscreenCanvas(Math.round(bmp.width * s), Math.round(bmp.height * s));
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    const preview = await c.convertToBlob({ type: 'image/jpeg', quality: 0.7 });
    const out: PhotoResult = { id, ok: true, sha256, width: bmp.width, height: bmp.height, preview };
    bmp.close();
    self.postMessage(out);
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err) } satisfies PhotoResult);
  }
};
