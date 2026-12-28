import { coversStudioFrame, registeredBaseId } from '@/lib/assistant-registration';
import { frameKey, studioPhotos, verifiedOriginal } from '@/lib/studio-photo-history';
import { BASE_PHOTO_EXPORT_SCALE } from '@/lib/design-canvas';
import { deviceBakeScale } from '@/lib/device-grade';
import { drainCanvasToDataUrl } from '@/lib/release-canvas';
import type { StudioFrame } from '@/lib/studio-projection';

type SignedIn = { getIdToken(): Promise<string> };

// Keep credentials off the saved canvas. Recheck the owner, frame and original
// even when opening a design that was cached by another device.
export async function registeredPhotoPixels(url:string, siteId:string, frame:StudioFrame, user:SignedIn|null|undefined) {
  const id = registeredBaseId(url);
  if (!id || !user) throw Error('Sign in to open a registered photograph.');
  const token = await user.getIdToken();
  const read = async (path:string) => {
    const response = await fetch('/api/assistant/'+path+'?site='+encodeURIComponent(siteId), {
      headers: { Authorization: 'Bearer '+token }, cache:'no-store',
    });
    if (!response.ok) throw Error('The saved photograph is unavailable.');
    return response.json();
  };
  const [history,assets] = await Promise.all([read('site-registrations'),read('site-assets')]);
  const saved = history.design?.frame;
  if (!saved || frameKey(saved) !== frameKey(frame)) throw Error('This map frame has changed.');
  const row = studioPhotos(siteId,saved,history.registrations,assets.assets).find(item => item.draft.id === id);
  if (!row) throw Error('Check the registration and original image.');
  const {matrix,sourceWidth,sourceHeight} = row.draft;
  if (!coversStudioFrame(matrix,sourceWidth,sourceHeight,frame)) throw Error('This photo covers only part of the map.');
  const blob = await verifiedOriginal(row.original,token);
  const objectUrl = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = objectUrl;
    await image.decode();
    if (image.naturalWidth !== sourceWidth || image.naturalHeight !== sourceHeight) throw Error('Photo dimensions have changed.');
    const canvas = document.createElement('canvas');
    const scale = deviceBakeScale(BASE_PHOTO_EXPORT_SCALE);
    canvas.width = frame.imgW * scale;
    canvas.height = frame.imgH * scale;
    const context = canvas.getContext('2d');
    if (!context) throw Error('Could not open this photo. Try the satellite view.');
    context.scale(scale,scale);
    context.transform(...matrix);
    context.imageSmoothingQuality = 'high';
    context.drawImage(image,0,0);
    return drainCanvasToDataUrl(canvas,'image/jpeg',0.92);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
