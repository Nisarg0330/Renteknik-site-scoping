// Single photos for zones, panels and items: the system camera or the photo library.
// (The breaker loop uses the in-app camera in app/capture.) iOS is asked for JPEG, since Storage refuses HEIC.
import type { Shot } from '@renteknik/data';
import * as IP from 'expo-image-picker';
import { keep } from './data';
import { toast } from './ui';

const opts: IP.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, preferredAssetRepresentationMode: IP.UIImagePickerPreferredAssetRepresentationMode.Compatible };

export async function fromCamera(): Promise<Shot[]> {
  const p = await IP.requestCameraPermissionsAsync();
  if (!p.granted) { toast('Camera access is off. Turn it on in Settings › Site Scoping.'); return []; }
  const r = await IP.launchCameraAsync(opts);
  return r.canceled ? [] : Promise.all(r.assets.map(keep));
}

export async function fromLibrary(): Promise<Shot[]> {
  const r = await IP.launchImageLibraryAsync({ ...opts, allowsMultipleSelection: true, selectionLimit: 0 });
  return r.canceled ? [] : Promise.all(r.assets.map(keep));
}
