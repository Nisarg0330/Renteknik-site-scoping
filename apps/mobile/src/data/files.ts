// Photo files on the phone. Shots are moved out of the camera's cache (which the OS may clear)
// into the app's documents folder before they're recorded, so an unsynced photo is never lost.
import type { Bytes, PhotoResult, Shot } from '@renteknik/data';
import { CryptoDigestAlgorithm, digest } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { newId } from '@renteknik/domain';

const PREVIEW = 400;
const dir = (name: string) => {
  const d = new Directory(Paths.document, name);
  if (!d.exists) d.create({ intermediates: true });
  return d;
};

type Picked = { uri: string; mimeType?: string | null; fileName?: string | null };

/** Camera or gallery result → a Shot whose bytes live in documents/photos. */
export async function keep(p: Picked): Promise<Shot> {
  const type = p.mimeType || 'image/jpeg';
  const ext = type === 'image/png' ? 'png' : type.includes('hei') ? 'heic' : 'jpg';
  const src = new File(p.uri);
  const dest = new File(dir('photos'), `${newId()}.${ext}`);
  await src.copy(dest); // copy, not move: gallery picks must stay in the gallery
  return { uri: dest.uri, size: dest.size, type, name: p.fileName ?? undefined, lastModified: Date.now() };
}

export const uriOf = (b: Bytes | null | undefined) => (b && 'uri' in b ? b.uri : null);

/** Shared sync engine's processPhoto: SHA-256 of the original + a ~400 px JPEG preview. */
export async function processPhoto(original: Bytes): Promise<PhotoResult> {
  try {
    const uri = uriOf(original);
    if (!uri) return { ok: false, error: 'not a file' };
    const bytes = await new File(uri).bytes();
    const sha256 = [...new Uint8Array(await digest(CryptoDigestAlgorithm.SHA256, bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
    const full = await ImageManipulator.manipulate(uri).renderAsync();
    const { width, height } = full;
    const ctx = ImageManipulator.manipulate(uri);
    if (Math.max(width, height) > PREVIEW) ctx.resize(width >= height ? { width: PREVIEW } : { height: PREVIEW });
    const small = await (await ctx.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.7 });
    const dest = new File(dir('previews'), `${newId()}.jpg`);
    await new File(small.uri).move(dest);
    return { ok: true, sha256, width, height, preview: { uri: dest.uri, size: dest.size, type: 'image/jpeg' } };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

/** For Supabase Storage uploads. */
export const readBytes = async (b: Bytes) => {
  const uri = uriOf(b);
  return uri ? new File(uri).arrayBuffer() : (b as Blob);
};
