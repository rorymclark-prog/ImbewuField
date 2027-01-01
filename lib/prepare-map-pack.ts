import { makeIllustrationGuide } from './ai-render/illustration-guide';
import { pageTitle, type IllustrationGuide } from './ai-render/whole-page';
import type { ExactPlanSheetKey } from './glossy-filters';
import { getFirebase } from '@/lib/firebase/init';
import { ref, uploadBytes } from 'firebase/storage';
import { isSampleMode } from '@/lib/sample-mode';
import { UserFacingError } from '@/lib/user-facing-error';
import { releaseCanvas } from '@/lib/release-canvas';
import type { PreparedRenderSceneSnapshot } from '@/lib/render-scene';

// No provider is contacted here. Freeze the exact Studio sheets once, in order,
// so the worker and both engines can use the same bytes after the tab closes.
export async function prepareMapPack(
  owner: string,
  scene: PreparedRenderSceneSnapshot,
  style: string,
  view: 'top-down' | 'oblique',
  current: () => boolean,
  attribution?: string,
) {
  const fb = getFirebase();
  const user = fb?.auth.currentUser;
  const packId = crypto.randomUUID();
  const imagery = JSON.parse(scene.sceneJson).underlay;
  const sheets: { key: string; sha256: string }[] = [];
  // One guide per sheet. Without its own, a sheet would send the finished drawing to be traced.
  const guides: ({ key: string } & IllustrationGuide)[] = [];
  let reference: { sha256: string; width: number; height: number } | undefined;
  function check() {
    if (
      !fb ||
      !user ||
      user.uid !== owner ||
      fb.auth.currentUser?.uid !== owner ||
      !current() ||
      isSampleMode()
    )
      throw new UserFacingError('The drawing, background or account changed. Prepare the sheets again. No AI charge.');
    return { storage: fb.storage, user };
  }
  check();
  async function upload(key: string, image: string) {
    const source = new Image();
    source.src = image;
    await source.decode();
    const canvas = document.createElement('canvas');
    try {
      canvas.width = source.naturalWidth;
      canvas.height = source.naturalHeight;
      if (canvas.width * canvas.height > 16 * 1024 * 1024)
        throw new UserFacingError('This sheet is too large. Choose Standard print quality and try again. No AI charge.');
      const ctx = canvas.getContext('2d');
      if (!ctx) throw Error('Canvas unavailable.');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(source, 0, 0);
      const png = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(Error('PNG unavailable.'))), 'image/png'),
      );
      if (png.size >= 12 * 1024 * 1024) throw new UserFacingError('This sheet is too large to upload. Try Standard print quality. No AI charge.');
      const digest = await crypto.subtle.digest('SHA-256', await png.arrayBuffer());
      const sha256 = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
      await uploadBytes(ref(check().storage, `renders/${owner}/prepared-${packId}/${key}.png`), png, {
        contentType: 'image/png',
      });
      return { sha256, width: canvas.width, height: canvas.height };
    } finally {
      releaseCanvas(canvas);
    }
  }
  return {
    async addReference(image: string) {
      reference = await upload('reference', image);
    },
    async add(cacheKey: string, image: string, zoneZero?: string) {
      check();
      const key = cacheKey.split(':')[0].replace(/-exact$/, '');
      const { sha256, width, height } = await upload(key, image);
      // An inventory too long for the page brief stops here, while preparation is still free.
      const draft = await makeIllustrationGuide(scene, width, height, key as ExactPlanSheetKey, {
        label: pageTitle(key), style: style.replace(/_/g, ' '), background: imagery,
        view: view === 'top-down' ? 'overhead' : view, credit: attribution,
      }, { zoneZero }).catch((cause) => {
        throw new UserFacingError(pageTitle(key) + ': ' + (cause instanceof Error ? cause.message : 'The illustration guide could not be drawn.') + ' No AI charge.');
      });
      const uploaded = await upload('guide-' + key, draft.image);
      guides.push({ key, sha256: uploaded.sha256, features: draft.features });
      sheets.push({ key, sha256 });
    },
    async finish() {
      const token = await check().user.getIdToken();
      check();
      const response = await fetch('/api/assistant/map-pack', {
        method: 'POST',
        cache: 'no-store',
        redirect: 'error',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          packId,
          reference,
          guides,
          sheets,
          style,
          view: view === 'top-down' ? 'overhead' : view,
          sceneJson: scene.sceneJson,
          designRevision: scene.designRevision,
        }),
      });
      if (!response.ok) throw new UserFacingError('Studio could not confirm the sheet set. Check the prepared sets in ChatGPT before trying Standard print quality. No render was requested.');
      return sheets.length;
    },
  };
}
