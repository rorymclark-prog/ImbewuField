'use client';

import { useCallback, useEffect, useState } from 'react';
import PhotoRegistrationPreview, { type RegistrationPreview } from '@/components/PhotoRegistrationPreview';
import { useRegisterBackControl } from '@/components/BackControl';
import { numberLabel } from '@/lib/format-figures';
import { useAuth } from '@/lib/auth';

import { accessData, button, card, ConnectionPanel, empty, GardenChoice, primary, type Choice, type Connection, type Permissions } from './GardenAccess';

type Account = Permissions & { profile: { id: string; name: string; role: string; organizationId: string | null } };
type Consent = { clientName: string; callbackHost: string; scopes: { id: string; description: string; optional?: boolean }[] };
type Attachment = { id: string; name: string; mime: string; size: number; sha256: string; importedAt: string; source: { reference: string; authorisation: string } };


export default function ImbewuConnection() {
  useRegisterBackControl();
  const { user, loading, signInWithGoogle, signIn } = useAuth();
  const [account, setAccount] = useState<Account | null>(null);
  const [consent, setConsent] = useState<Consent | null>(null);
  const [requestId, setRequestId] = useState('');
  const [optionalScopes, setOptionalScopes] = useState<string[]>([]);
  const [pick,setPick]=useState<Choice>(empty);
  const [message,setMessage]=useState('');
  const [custom,setCustom]=useState(false);
  const [panel,setPanel]=useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [site, setSite] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [registrations, setRegistrations] = useState<RegistrationPreview[]>([]);
  const [registrationDesign, setRegistrationDesign] = useState<any>(null);
  const [activeRegistration, setActiveRegistration] = useState<RegistrationPreview | null>(null);
  const [preview, setPreview] = useState<{ url: string; name: string } | null>(null);
  const api = useCallback(async (path: string, body?: object) => {
    if (!user) throw Error('Sign in to ImbewuField first.');
    const r = await fetch(`/api/assistant/${path}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${await user.getIdToken()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), cache: 'no-store' });
    const value = await r.json(); if (!r.ok) throw Error(value.error ?? 'The app could not confirm this action.'); return value;
  }, [user]);
  const refresh = useCallback(async () => {
    const a: Account = await api('account'); setAccount(a);
    const params = new URLSearchParams(window.location.search);
    const request = params.get('request') ?? ''; setRequestId(request);
    if (request) setConsent(await api(`consent?request=${encodeURIComponent(request)}`));
    const wanted = params.get('site'); setSite(old => old || (a.sites.some(s => s.id === wanted) ? wanted! : a.sites[0]?.id ?? ''));
  }, [api]);
  useEffect(() => { setAccount(null); setConsent(null); setPick(empty);setCustom(false);setMessage(''); setOptionalScopes([]); setAttachments([]); if (user) void refresh().catch(e => setError(e.message)); }, [user, refresh]);
  useEffect(() => { setAttachments([]); setRegistrations([]); setPreview(null); setActiveRegistration(null); if (user && site && !requestId) void Promise.all([api(`site-assets?site=${encodeURIComponent(site)}`),api(`site-registrations?site=${encodeURIComponent(site)}`)]).then(([a,r]) => {setAttachments(a.assets);setRegistrations(r.registrations);setRegistrationDesign(r.design);}).catch(e => setError(e.message)); }, [user, site, requestId, api]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);
  async function openOriginal(a: Attachment) {
    if (!user) return;
    setBusy(true); setError('');
    try {
      const base = process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATOR === '1' ? (process.env.NEXT_PUBLIC_ASSISTANT_EMULATOR_ORIGIN ?? 'http://127.0.0.1:5001/fieldproof-sa/europe-west1/imbewuConnector') : 'https://europe-west1-fieldproof-sa.cloudfunctions.net/imbewuConnector';
      const r = await fetch(`${base}/account-attachment?asset=${encodeURIComponent(a.id)}`, { headers: { Authorization: `Bearer ${await user.getIdToken()}` } });
      if (!r.ok) throw Error('The original could not be opened. Try again after signing in.');
      const blob = await r.blob();
      const checksum = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))].map(n => n.toString(16).padStart(2, '0')).join('');
      if (checksum !== a.sha256 || blob.size !== a.size) throw Error('Original file verification failed.');
      const url = URL.createObjectURL(blob);
      if (a.mime.startsWith('image/')) setPreview({ url, name: a.name });
      else { const link = document.createElement('a'); link.href = url; link.download = a.name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 60_000); }
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const gardenScopes=account?.gardenScopes??[];
  const available=!!consent && gardenScopes.length>0 && gardenScopes.every(scope=>consent.scopes.some(s=>s.id===scope))
    && !consent.scopes.some(s=>!s.optional&&s.id!=='field:read');
  const chosen=account&&accessData(pick,account);
  async function decision(approved:boolean,full=false) {
    if(!consent||!account||busy||(full&&!available))return;
    const selection=full?{access:{mode:'all'},siteIds:[]}:approved?chosen:{siteIds:[]};
    if(!selection)return;
    const extras=full?gardenScopes.filter(s=>s!=='field:read'):approved?optionalScopes:[];
    setBusy(true);setError('');setMessage('');
    try {
      const r=await api('consent',{request:requestId,...selection,approved,optionalScopes:extras});
      window.location.assign(r.redirect);
    }catch(e){setError((e as Error).message);setBusy(false);}
  }
  async function saveAccess(path:string,body:object) {
    if(busy)return;
    setBusy(true);setError('');setMessage('');
    try{
      const result=await api(path,body);
      await refresh();
      if(path==='garden-access'){
        setPanel(n=>n+1);
        setMessage(result.status==='enabled'?'Full garden access is on.':
          result.status==='paused'?'Garden editing is off.':
          result.status==='cancelled'?'Approval request cancelled.':'');
      }else if(path==='connection-sites'){
        setPanel(n=>n+1);
        setMessage('Garden access saved. Your assistant can check the list again now.');
      }else{
        setMessage('Garden project saved.');
        if(pick.mode==='project')setPick({...pick,projectId:result.id});
      }
    }catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  }
  async function disconnect(c: Connection) {
    setBusy(true); setError(''); try { await api('disconnect', { id: c.id }); await refresh(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  // The app shell locks body scrolling. Keep the whole viewport scrollable,
  // including the gutters beside the site list on a wide screen.
  return <main tabIndex={0} aria-labelledby="connections-title" className="h-dvh overflow-y-auto overscroll-contain [overflow-wrap:anywhere]">
    <div className={'mx-auto max-w-3xl pb-32 '+(consent?'space-y-3 px-3 pt-2 sm:px-5 sm:pt-5':'space-y-6 px-5 pt-10')}>
    <a href="/account" className="inline-block min-h-11 py-3 underline">Back to Account</a>
    {!consent && <>
    <div className="flex items-center gap-4"><img src="/icon-192.png" width="64" height="64" alt="" /><div><p className="text-sm">ImbewuField</p><h1 id="connections-title" className="text-3xl font-semibold">Assistant connections</h1></div></div>
    <p>Choose what your assistant can do with your gardens. Change or stop access here at any time.</p></>}
    {(error||message)&&<p role={error?'alert':'status'} className="sticky top-1 z-10 rounded-xl border bg-white p-3">{error||message}</p>}
    {loading ? <p role="status">Checking your account…</p> : !user ? <section className="space-y-4 rounded-2xl border p-5">
      <h2 className="text-xl font-semibold">Sign in to your ImbewuField account</h2><p>Your assistant receives its own scoped connection. It does not receive your password.</p>
      <button className={button} onClick={() => { void signInWithGoogle().then(e => e && setError(e)); }}>Continue with Google</button>
      <form className="grid gap-3" onSubmit={e => { e.preventDefault(); void signIn(email, password).then(e => e && setError(e)); }}>
        <label>Email<input className="mt-1 block min-h-12 w-full rounded-lg border bg-transparent px-3" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required /></label>
        <label>Password<input className="mt-1 block min-h-12 w-full rounded-lg border bg-transparent px-3" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required /></label>
        <button className={button} type="submit">Sign in</button>
      </form>
    </section> : !account ? <p role="status">Loading your sites and connections…</p> : <>
      {consent ? <p className="px-1 text-sm"><strong>ImbewuField · {account.profile.name || 'Your account'}</strong> · {account.profile.organizationId || 'Personal account'}</p> :
      <section className="rounded-2xl border p-5"><h2 className="text-xl font-semibold">{account.profile.name || 'Your account'}</h2><p>{account.profile.role} · {account.profile.organizationId || 'Personal account'}</p></section>}
      {consent ? <section className={card+' space-y-3'}>
        <h1 id="connections-title" className="text-2xl font-semibold">Connect {consent.clientName}</h1>
        <p>Continue only if you started this connection. You’ll return to <strong>{consent.callbackHost}</strong>.</p>
        {available&&!custom?<div className="space-y-4">
          <div className="space-y-2 rounded-xl border border-[#8da47e] bg-[#edf4e9] p-4">
            <h3 className="text-lg font-semibold">All my gardens</h3>
            <p>Include my current and future gardens. Let this assistant create sites, edit plans and notes, attach files and save surveys.</p>
            <p className="text-sm">This leaves out financial records, harvests, learning and organisation data.</p>
            <button disabled={busy} className={primary+' w-full'} onClick={()=>void decision(true,true)}>Allow full garden access</button>
          </div>
          <button className={button+' w-full'} disabled={busy} onClick={()=>setCustom(true)}>Choose sites or limit permissions</button>
        </div>:<>
          {available?<button className="min-h-11 underline" onClick={()=>setCustom(false)} disabled={busy}>Back to full garden access</button>:
            consent.scopes.every(s=>s.id==='field:read')&&<p className="rounded-xl bg-white p-3">This assistant requested read-only access. For editing, start a new connection from the assistant with the garden permissions enabled.</p>}
          <GardenChoice account={account} pick={pick} setPick={setPick} busy={busy} save={saveAccess}/>
          <ul className="list-disc space-y-2 pl-5">{consent.scopes.filter(s=>!s.optional).map(s=><li key={s.id}>{s.description}</li>)}</ul>
          {consent.scopes.some(s=>s.optional)&&<fieldset className="space-y-3" disabled={busy}>
            <legend className="mb-2 text-lg font-semibold">Optional permissions</legend>
            <p>{!consent.scopes.some(s=>s.id==='field:operator') && 'Leave these off for read-only garden access. '}Financial, harvest and learning permissions apply across your account.</p>
            {consent.scopes.filter(s=>s.optional).map(s=><label key={s.id} className="flex min-h-12 items-center gap-3 rounded-xl border border-[#bcae91] p-3">
              <input className="h-5 w-5 shrink-0 accent-[#1f4d2b]" type="checkbox" checked={optionalScopes.includes(s.id)}
                onChange={e=>setOptionalScopes(v=>e.target.checked?[...v,s.id]:v.filter(id=>id!==s.id))}/>
              <span>{s.description}</span>
            </label>)}
          </fieldset>}
          <button className={primary} disabled={busy||!chosen} onClick={()=>void decision(true)}>Allow selected access</button>
        </>}
        <button className={button} disabled={busy} onClick={()=>void decision(false)}>Cancel connection</button>
        <p className="text-sm">The connection expires after 90 days. It gives no access to your Gmail, Drive or computer.</p>
      </section> : <>
        <ConnectionPanel key={panel} account={account} busy={busy} disconnect={disconnect} save={saveAccess}/>
        <section className="space-y-3 rounded-2xl border p-5"><h2 className="text-xl font-semibold">Site originals</h2><p>Imported originals keep their source, byte count and fingerprint. They are separate from the small evidence thumbnails stored on a device.</p><label className="block">Site<select className="mt-1 block min-h-12 w-full max-w-full rounded-lg border bg-transparent px-3" value={site} onChange={e => setSite(e.target.value)}>{account.sites.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label><p>Completed imports remain in ImbewuField after the chat closes.</p>{attachments.length ? <ul className="space-y-4">{attachments.map(a => <li key={a.id} className="space-y-2 rounded-xl border p-4"><h3 className="font-semibold">{a.name}</h3><p>{numberLabel(a.size)} bytes · {a.mime}</p><p>Source: {a.source.reference}</p><p className="text-sm">Import authorisation: {a.source.authorisation}</p><p className="break-all text-xs">SHA-256: {a.sha256}</p><button className={button} disabled={busy} onClick={() => { setActiveRegistration(null); void openOriginal(a); }}>Open original {a.name}</button></li>)}</ul> : <p>No originals are attached to this site.</p>}{registrations.map(r => <div key={r.id} className="rounded-xl border p-4"><h3 className="font-semibold">Historical photo registration draft</h3><p>{r.note}</p><button className={button} disabled={busy} onClick={() => { const a = attachments.find(a => a.id === r.assetId); if (a) {setActiveRegistration(r); void openOriginal(a);} }}>Review registered photograph</button></div>)}{preview && activeRegistration ? <PhotoRegistrationPreview originalUrl={preview.url} registration={activeRegistration} design={registrationDesign} /> : preview && <figure><img src={preview.url} alt={preview.name} className="max-h-[70vh] w-full rounded-xl object-contain" /><figcaption>{preview.name} · Original bytes verified</figcaption></figure>}</section>
        <section className="space-y-3 rounded-2xl border p-5"><h2 className="text-xl font-semibold">Connect an MCP-compatible assistant</h2><p>Use the ImbewuField private plugin, or add the following Streamable HTTP endpoint in a host that supports OAuth and remote MCP:</p><code className="block break-all rounded-lg border p-3">https://imbewufield.vercel.app/api/assistant/mcp</code><p>Your host should open this app’s sign-in and site-selection page. An installed plugin card alone does not mean the connection is authenticated.</p></section>
      </>}
    </>}
    </div>
  </main>;
}
