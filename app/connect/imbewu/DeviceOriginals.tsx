'use client';
import { useEffect, useRef, useState } from 'react';
import { originalChecksum, originalService } from '@/lib/studio-photo-history';

type Props = {
  site: { id: string; name: string };
  user: { getIdToken(): Promise<string> };
  onSaved(): void;
};
const formats: Record<string,string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf',
};

export default function DeviceOriginals({site,user,onSaved}: Props) {
  const [files, select] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, report] = useState('');
  const [error, fail] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const transfer = useRef<AbortController>();
  useEffect(() => () => transfer.current?.abort(), []);

  async function send() {
    if (!files.length || transfer.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    transfer.current = controller;
    setBusy(true); fail('');
    let saved = 0, duplicates = 0;
    try {
      // Only one original in memory at once, even for a whole phone album.
      for (const file of files) {
        report(`Checking file ${saved+1} of ${files.length}…`);
        const mime = file.type || formats[file.name.split('.').pop()?.toLowerCase() ?? ''];
        if (!Object.values(formats).includes(mime)) throw Error('Choose a JPEG, PNG, WebP or PDF. For HEIC, export a JPEG copy and keep the original.');
        if (file.size < 1 || file.size > 25 * 1024 * 1024) throw Error('Choose a non-empty file up to 25 MiB.');
        const checksum = await originalChecksum(file);
        if (signal.aborted) return;
        report(`Saving file ${saved+1} of ${files.length}…`);
        const response = await fetch(originalService() + '/device-original', {
          method:'POST', cache:'no-store', signal, body:file,
          headers:{
            Authorization:'Bearer ' + await user.getIdToken(),
            'Content-Type':'application/octet-stream',
            'X-Garden-Site':site.id, 'X-Original-Name':encodeURIComponent(file.name),
            'X-Original-Type':mime, 'X-Original-Sha256':checksum,
          },
        });
        if (!response.ok) throw Error(response.status === 401 ? 'Sign in again and retry.' :
          response.status === 422 ? 'The file could not be verified. Choose an original photo or PDF.' :
          'Could not confirm the upload. Check your connection and try again.');
        const receipt = await response.json();
        if (signal.aborted) return;
        if (receipt.status !== 'complete' || receipt.siteId !== site.id ||
          receipt.size !== file.size || receipt.sha256 !== checksum) throw Error('The saved original could not be verified.');
        if (receipt.deduplicated) duplicates++;
        saved++;
      }
    } catch (e) {
      if (!signal.aborted) fail((files[saved]?.name ?? 'File') + ' — ' + (e instanceof Error ? e.message : 'Try again.'));
    } finally {
      if (!signal.aborted) {
        transfer.current = undefined; setBusy(false);
        report(saved ? `${saved} verified in ${site.name}. ${duplicates ? duplicates + ' already saved.' : ''}` : '');
        select(files.slice(saved));
        if (picker.current) picker.current.value = '';
        if (saved) onSaved();
      }
    }
  }

  return <div className="space-y-3 rounded-xl border p-3 break-words">
    <label className="block font-semibold">Add photos or reports
      <input ref={picker} type="file" multiple disabled={busy}
        className="mt-2 block w-full min-w-0 max-w-full text-base file:mr-2 file:min-h-11 file:px-3 file:rounded-lg file:border file:bg-white file:text-black"
        accept="image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf"
        onChange={e => {select(Array.from(e.target.files ?? []));report('');fail('');}} />
    </label>
    <p className="text-sm">JPEG, PNG, WebP or PDF up to 25 MiB each. Saved files may include private location data. Assistants with access to this garden can read them.</p>
    {!!files.length && <button type="button" disabled={busy} onClick={send}
      className="min-h-12 w-full rounded-xl bg-[#20452d] p-3 font-semibold text-white disabled:opacity-60">
      {busy ? 'Saving…' : `Save ${files.length} ${files.length === 1 ? 'file' : 'files'} to ${site.name}`}
    </button>}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert" className="break-all">{error}</p>}
  </div>;
}
