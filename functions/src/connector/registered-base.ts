import type { Transaction } from 'firebase-admin/firestore';
import { coversStudioFrame, registeredBaseId, registeredBasePrefix } from '../../../lib/assistant-registration';
import type { StudioFrame } from '../../../lib/studio-projection';
import { fail, hash } from './policy';
import type { ConnectorStorage } from './storage';

type Base = { url: string; mPerPx: number; uploadedAt: string; dx?: number; dy?: number; rotationDeg?: number; scale?: number };
type Design = {siteId:string; frame: StudioFrame; baseMode?: string; useCustomBase?: boolean; customBase?: Base; scaleFactor?: number};

// Never reinterpret the metres of a drawing to make an aerial image fit.
// The registration reprojects the photograph onto the existing ground frame.
export async function selectRegisteredBase(store:ConnectorStorage, tx:Transaction, uid:string, state:Design,
  choice:{mode:'satellite'}|{mode:'registered_photo';registrationId:string;sourceSha256:string}) {
  const { siteId, frame, customBase } = state;
  const previous = typeof customBase?.url === 'string' ? registeredBaseId(customBase.url) : null;
  const mode = state.baseMode ?? (state.useCustomBase ? 'photo' : 'satellite');
  if ((state.scaleFactor ?? 1) !== 1 || (mode !== 'satellite' && mode !== 'photo') ||
      (mode === 'photo' && !previous) || (customBase && (!previous || customBase.mPerPx !== frame.mPerPx ||
       (customBase.scale ?? 1) !== 1 || customBase.dx || customBase.dy || customBase.rotationDeg)))
    fail('Keep this calibrated or adjusted base. Review the background in Design Studio.',409);
  if (choice.mode === 'satellite') {
    if (!previous || mode !== 'photo') fail('There is no active registered photograph to switch off.',409);
    state.baseMode = 'satellite';
    state.useCustomBase = false;
    return {id:previous, background:'satellite', previous, retainedRegistration:true};
  }
  const {registrationId:id, sourceSha256} = choice;
  if (previous === id && mode === 'photo') fail('That photograph is already active.',409);
  const photo = (await tx.get(store.ref('registrations',id))).data();
  if (!photo || photo.id !== id || photo.uid !== uid || photo.siteId !== siteId ||
      photo.sourceSha256 !== sourceSha256 || photo.status !== 'needs-visual-review' ||
      photo.purpose !== 'historical-site-evidence' || photo.frameFingerprint !== hash(JSON.stringify(frame)) ||
      !coversStudioFrame(photo.matrix,photo.sourceWidth,photo.sourceHeight,frame))
    fail('Choose an upright, full-frame registration for this exact garden and map. Partial views remain in Photo history.',409);
  const asset = (await tx.get(store.ref('assets',photo.assetId))).data();
  if (!asset || asset.id !== photo.assetId || asset.uid !== uid || asset.siteId !== siteId ||
      asset.sha256 !== sourceSha256 || !Number.isFinite(Date.parse(asset.importedAt)) || !['image/jpeg','image/webp','image/png'].includes(asset.mime))
    fail('The attached original no longer matches the reviewed photograph.',409);
  state.baseMode = 'photo';
  state.useCustomBase = true;
  state.customBase = {url:registeredBasePrefix+id,mPerPx:frame.mPerPx,uploadedAt:asset.importedAt,scale:1,dx:0,dy:0,rotationDeg:0};
  return {id, background:'registered_photo', previous:previous ?? null, sourceSha256,
    rmsPixels:photo.rmsPixels,maxErrorPixels:photo.maxErrorPixels,controls:photo.controls.length,
    note:'Approximate photo alignment. Measurements stay on the original satellite scale.'};
}
