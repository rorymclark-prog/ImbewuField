'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import PhotoRegistrationPreview, { type RegistrationPreview } from '@/components/PhotoRegistrationPreview';
import { useRegisterBackControl } from '@/components/BackControl';
import { numberLabel } from '@/lib/format-figures';
import { useAuth } from '@/lib/auth';
import DeviceOriginals from './DeviceOriginals';
import { LiveAssistantSwitch } from '@/components/assistant/LiveAssistantSwitch';
import { DeviceCopyHistory } from '@/components/assistant/DeviceCopyHistory';
import { verifiedOriginal } from '@/lib/studio-photo-history';
import { coordinateSiteIdParts } from '@/lib/site-id';

import { accessData, button, card, ConnectionPanel, empty, GardenChoice, primary, type Choice, type Connection, type Permissions } from './GardenAccess';

type Account = Permissions & { profile: { id: string; name: string; role: string; organizationId: string | null } };
type SurveyRenewal = { id: string; expectedRevision: number; siteIds: string[]; scopes: string[] };
type Consent = {
  clientName: string;
  callbackHost: string;
  scopes: { id: string; description: string; optional?: boolean }[];
  surveyRenewals?: SurveyRenewal[];
  roleName?: string;
  /** False for a role with no garden pages, so there is no garden to choose. */
  gardens?: boolean;
  /** One tap for this role. Null when the assistant asked for too little to need one. */
  bundle?: RoleBundle | null;
  notForRole?: number;
};
type RoleBundle = { name: string; summary: string; gardens: boolean; scopes: string[] };
type Attachment = { id: string; name: string; mime: string; size: number; sha256: string; importedAt: string; source: { reference: string; authorisation: string } };

function ReviewSurveyAccess({ account, consent, busy, approve }: {
  account: Account;
  consent: Consent;
  busy: boolean;
  approve: (renewal: SurveyRenewal) => void;
}) {
  return (consent.surveyRenewals ?? []).map(renewal => {
    const gardens = account.sites.filter(site => renewal.siteIds.includes(site.id));
    const ready = gardens.length === renewal.siteIds.length;
    return (
      <div key={renewal.id} className="space-y-3 rounded-xl border border-[#8da47e] bg-[var(--bg-2)] p-4">
        <h2 className="text-lg font-semibold">Review survey access for selected gardens</h2>
        <p>Gardens on connection {renewal.id.slice(0, 8)}</p>
        <ul className="list-disc space-y-1 pl-5">
          {gardens.map(site => <li key={site.id}>{site.name}</li>)}
        </ul>
        <p>Permissions for the new connection</p>
        <ul className="list-disc space-y-1 pl-5">
          {consent.scopes.filter(scope => renewal.scopes.includes(scope.id))
            .map(scope => <li key={scope.id}>{scope.description}</li>)}
        </ul>
        {!ready && <p role="alert">A selected garden is no longer available. Choose gardens again to continue.</p>}
        <button type="button" className={primary} disabled={busy || !ready} onClick={() => approve(renewal)}>
          Approve survey access
        </button>
      </div>
    );
  });
}

/** One approval for a whole role, with every permission in it spelled out above the
 * button. Anything the assistant also asked for is named as left out. */
function RoleAccess({ consent, bundle, busy, approve }: {
  consent: Consent;
  bundle: RoleBundle;
  busy: boolean;
  approve: () => void;
}) {
  const left = consent.scopes.filter(scope => !bundle.scopes.includes(scope.id));
  return (
    <div className="space-y-3 rounded-xl border border-[#8da47e] bg-[var(--bg-2)] p-4">
      <h2 className="text-lg font-semibold">{bundle.name} access</h2>
      <p>{bundle.summary}</p>
      <p className="font-semibold">This allows the assistant to</p>
      <ul className="list-disc space-y-1 pl-5">
        {consent.scopes.filter(scope => bundle.scopes.includes(scope.id))
          .map(scope => <li key={scope.id}>{scope.description}</li>)}
      </ul>
      {left.length > 0 && <>
        <p className="font-semibold">Left out unless you add it yourself</p>
        <ul className="list-disc space-y-1 pl-5 text-sm">{left.map(scope => <li key={scope.id}>{scope.description}</li>)}</ul>
      </>}
      <button type="button" disabled={busy} className={primary+' w-full'} onClick={approve}>
        Allow {bundle.name.toLowerCase()} access
      </button>
    </div>
  );
}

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
  const [fileRevision, reloadFiles] = useState(0);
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
  const revision = useRef(0);
  const refresh = useCallback(async () => {
    const current = ++revision.current;
    const a: Account = await api('account');
    if (revision.current !== current || a.profile.id !== user?.uid) return;
    setAccount(a);
    const params = new URLSearchParams(window.location.search);
    const request = params.get('request') ?? ''; setRequestId(request);
    if (request) {
      const next = await api(`consent?request=${encodeURIComponent(request)}`);
      if (revision.current !== current) return;
      setConsent(next);
    }
    const wanted = params.get('site');
    setSite(old => a.sites.some(s => s.id === old) ? old :
      (wanted ? a.sites.find(s => s.id === wanted)?.id ?? '' : a.sites[0]?.id ?? ''));
  }, [api,user]);
  useEffect(() => {
    let current = true;
    setAccount(null); setConsent(null); setPick(empty); setCustom(false); setMessage('');
    setSite(''); setError(''); setOptionalScopes([]); setAttachments([]);
    if (user) void refresh().catch(e => { if (current) setError(e.message); });
    return () => { current = false; revision.current++; };
  }, [user, refresh]);
  useEffect(() => {
    let current = true;
    setAttachments([]); setRegistrations([]); setPreview(null); setActiveRegistration(null); setRegistrationDesign(null);
    if (user && account?.profile.id === user.uid && site && !requestId) {
      void Promise.all([api(`site-assets?site=${encodeURIComponent(site)}`), api(`site-registrations?site=${encodeURIComponent(site)}`)])
        .then(([a,r]) => {
          if (!current) return;
          setAttachments(a.assets); setRegistrations(r.registrations); setRegistrationDesign(r.design);
        }).catch(e => { if (current) setError(e.message); });
    }
    return () => { current = false; };
  }, [user, account?.profile.id, site, requestId, api, fileRevision]);
  useEffect(() => {
    if (account && !requestId && location.hash === '#originals') document.getElementById('originals')?.scrollIntoView();
  }, [account, requestId]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);
  const opening = useRef<AbortController>();
  useEffect(() => {
    if (opening.current?.signal.aborted) {
      opening.current = undefined;
      setBusy(false);
    }
    return () => opening.current?.abort();
  }, [site,user]);
  async function openOriginal(a: Attachment) {
    if (!user) return;
    const controller = new AbortController();
    opening.current = controller;
    setBusy(true); setError('');
    try {
      const blob = await verifiedOriginal(a, await user.getIdToken(), controller.signal);
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      if (a.mime.startsWith('image/')) setPreview({ url, name: a.name });
      else { const link = document.createElement('a'); link.href = url; link.download = a.name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 60_000); }
    } catch (e) {
      if (!controller.signal.aborted) setError((e as Error).message);
    } finally {
      if (!controller.signal.aborted) { opening.current = undefined; setBusy(false); }
    }
  }
  const gardenPin = coordinateSiteIdParts(site);
  const surveyAvailable=!!consent?.surveyRenewals?.length;
  // The server works out the bundle from the signed-in role and this request.
  const bundle=surveyAvailable?null:consent?.bundle??null;
  const noGardens=consent?.gardens===false;
  const chosen=noGardens?{siteIds:[]}:account&&accessData(pick,account);
  async function decision(approved:boolean,full=false,surveyRenewal?:SurveyRenewal) {
    if(!consent||!account||busy||(full&&!bundle))return;
    const selection=surveyRenewal
      ? {siteIds:[],surveyRenewal:{id:surveyRenewal.id,expectedRevision:surveyRenewal.expectedRevision}}
      : full&&bundle?{...(bundle.gardens?{access:{mode:'all'}}:{}),siteIds:[]}:approved?chosen:{siteIds:[]};
    if(!selection)return;
    const extras=surveyRenewal?undefined:full&&bundle?bundle.scopes.filter(s=>s!=='field:read'):approved?optionalScopes:[];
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
          result.status==='cancelled'?'Approval request cancelled.':
          result.status==='survey-approval'?'Approve survey access from your assistant.':
          result.status==='direct-on'?'Saving requested design changes is on.':
          result.status==='direct-off'?'Saving requested design changes is off.':'');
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
  return <main tabIndex={0} aria-labelledby="connections-title" className="fixed inset-0 h-dvh overflow-y-auto overscroll-contain [scrollbar-gutter:stable] [overflow-wrap:anywhere]">
    <div className={'mx-auto max-w-3xl pb-32 '+(consent?'space-y-3 px-3 pt-2 sm:px-5 sm:pt-5':'space-y-6 px-5 pt-10')}>
    <a href="/account" className="inline-block min-h-11 py-3 underline">Back to Account</a>
    {!consent && <>
    <div className="flex items-center gap-4"><img src="/icon-192.png" width="64" height="64" alt="" /><div><p className="text-sm">ImbewuField</p><h1 id="connections-title" className="text-3xl font-semibold">Assistant connections</h1></div></div>
    <p>Choose what your assistant can do with your gardens. Change or stop access here at any time.</p></>}
    {(error||message)&&<p role={error?'alert':'status'} className="sticky top-1 z-10 rounded-xl border border-[var(--border)] bg-[var(--bg-1)] p-3 text-[var(--text-primary)]">{error||message}</p>}
    {loading ? <p role="status">Checking your account…</p> : !user ? <section className="space-y-4 rounded-2xl border p-5">
      <h2 className="text-xl font-semibold">Sign in to your ImbewuField account</h2><p>Your assistant receives its own scoped connection. It does not receive your password.</p>
      <button className={button} onClick={() => { void signInWithGoogle().then(e => e && setError(e)); }}>Continue with Google</button>
      <form className="grid gap-3" onSubmit={e => { e.preventDefault(); void signIn(email, password).then(e => e && setError(e)); }}>
        <label>Email<input className="mt-1 block min-h-12 w-full rounded-lg border bg-transparent px-3" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required /></label>
        <label>Password<input className="mt-1 block min-h-12 w-full rounded-lg border bg-transparent px-3" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required /></label>
        <button className={button} type="submit">Sign in</button>
      </form>
    </section> : !account || account.profile.id !== user.uid ? <p role="status">Loading your sites and connections…</p> : <>
      {consent ? <p className="px-1 text-sm"><strong>ImbewuField · {account.profile.name || 'Your account'}</strong> · {account.profile.organizationId || 'Personal account'}</p> :
      <section className="rounded-2xl border p-5"><h2 className="text-xl font-semibold">{account.profile.name || 'Your account'}</h2><p>{account.profile.role} · {account.profile.organizationId || 'Personal account'}</p></section>}
      {consent ? <section className={card+' space-y-3'}>
        <h1 id="connections-title" className="text-2xl font-semibold">Connect {consent.clientName}</h1>
        <p>Continue only if you started this connection. You’ll return to <strong>{consent.callbackHost}</strong>.</p>
        {surveyAvailable&&!custom?<div className="space-y-3">
          <ReviewSurveyAccess account={account} consent={consent} busy={busy}
            approve={renewal=>void decision(true,false,renewal)}/>
          <button type="button" className={button} disabled={busy} onClick={()=>setCustom(true)}>
            Choose different gardens or permissions
          </button>
        </div>:bundle&&!custom?<div className="space-y-4">
          <RoleAccess consent={consent} bundle={bundle} busy={busy} approve={()=>void decision(true,true)}/>
          <button className={button+' w-full'} disabled={busy} onClick={()=>setCustom(true)}>{noGardens?'Choose permissions one by one':'Choose sites or limit permissions'}</button>
        </div>:<>
          {surveyAvailable?<button className="min-h-11 underline" onClick={()=>setCustom(false)} disabled={busy}>Back to survey approval</button>:
            bundle?<button className="min-h-11 underline" onClick={()=>setCustom(false)} disabled={busy}>Back to {bundle.name.toLowerCase()} access</button>:
            consent.scopes.every(s=>s.id==='field:read')&&<p className="rounded-xl bg-[var(--bg-1)] p-3">This assistant requested read-only access. For editing, start a new connection from the assistant with the garden permissions enabled.</p>}
          {!noGardens&&<GardenChoice account={account} pick={pick} setPick={setPick} busy={busy} save={saveAccess} error={error}/>}
          <ul className="list-disc space-y-2 pl-5">{consent.scopes.filter(s=>!s.optional).map(s=><li key={s.id}>{s.description}</li>)}</ul>
          {consent.scopes.some(s=>s.optional)&&<fieldset className="space-y-3" disabled={busy}>
            <legend className="mb-2 text-lg font-semibold">Optional permissions</legend>
            {!noGardens&&<p>{!consent.scopes.some(s=>s.id==='field:operator') && 'Leave these off for read-only garden access. '}Financial, harvest and learning permissions apply across your account.</p>}
            {bundle&&<button type="button" className={button} onClick={()=>setOptionalScopes(bundle.scopes.filter(id=>id!=='field:read'))}>Tick everything in {bundle.name.toLowerCase()} access</button>}
            {consent.scopes.filter(s=>s.optional).map(s=><label key={s.id} className="flex min-h-12 items-center gap-3 rounded-xl border border-[#bcae91] p-3">
              <input className="h-5 w-5 shrink-0 accent-[#1f4d2b]" type="checkbox" checked={optionalScopes.includes(s.id)}
                onChange={e=>setOptionalScopes(v=>e.target.checked?[...v,s.id]:v.filter(id=>id!==s.id))}/>
              <span>{s.description}</span>
            </label>)}
          </fieldset>}
          <button className={primary} disabled={busy||!chosen} onClick={()=>void decision(true)}>Allow selected access</button>
        </>}
        {!!consent.notForRole&&<p className="text-sm">{consent.notForRole===1?'1 other permission it asked for is':`${consent.notForRole} other permissions it asked for are`} not used by {(consent.roleName??'these').toLowerCase()} accounts and will not be given.</p>}
        <button className={button} disabled={busy} onClick={()=>void decision(false)}>Cancel connection</button>
        <p className="text-sm">The connection expires after 90 days. It gives no access to your Gmail, Drive or computer.</p>
      </section> : <>
        <ConnectionPanel key={panel} account={account} busy={busy} disconnect={disconnect} save={saveAccess} error={error}/>
        <LiveAssistantSwitch uid={user.uid} />
        <DeviceCopyHistory owner={user} />
        <section id="originals" className="space-y-3 rounded-2xl border p-5 scroll-mt-24"><h2 className="text-xl font-semibold">Site originals</h2><p>Save full-size photos and reports with a garden. Sign in with the same account to open them on another device.</p><label className="block">Site<select className="mt-1 block h-12 w-full max-w-full rounded-lg border bg-transparent px-3 text-base" value={site} onChange={e => setSite(e.target.value)}>{!site && <option value="">Choose a saved garden</option>}{account.sites.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          {account.profile.id === user.uid && account.sites.filter(s => s.id === site).map(s =>
            <DeviceOriginals key={user.uid + ':' + site} site={s} user={user} onSaved={() => reloadFiles(v=>v+1)} />)}
          {gardenPin && <a className="inline-flex min-h-11 items-center underline" href={`/design?lat=${gardenPin.lat}&lon=${gardenPin.lon}`}>Open this garden in Design Studio</a>}
          <p>Photos stay in the garden. To compare one with the map, first line it up with known landmarks.</p>{attachments.length ? <ul className="space-y-4">{attachments.map(a => <li key={a.id} className="space-y-2 rounded-xl border p-4"><h3 className="font-semibold break-all">{a.name}</h3><p>{numberLabel(a.size)} bytes · {a.mime}</p><p className="break-all">Source: {a.source.reference}</p><p className="text-sm">Import authorisation: {a.source.authorisation}</p><p className="break-all text-xs">SHA-256: {a.sha256}</p><button className={button} disabled={busy} onClick={() => { setActiveRegistration(null); void openOriginal(a); }}>Open original {a.name}</button></li>)}</ul> : <p>No originals are attached to this site.</p>}{registrations.map(r => <div key={r.id} className="rounded-xl border p-4"><h3 className="font-semibold">Historical photo registration draft</h3><p>{r.note}</p><button className={button} disabled={busy} onClick={() => { const a = attachments.find(a => a.id === r.assetId); if (a) {setActiveRegistration(r); void openOriginal(a);} }}>Review registered photograph</button>{gardenPin && <a className="block underline mt-3" href={`/design?lat=${gardenPin.lat}&lon=${gardenPin.lon}&flight=${encodeURIComponent(r.id)}`}>Compare in Design Studio</a>}</div>)}{preview && activeRegistration ? <PhotoRegistrationPreview originalUrl={preview.url} registration={activeRegistration} design={registrationDesign} /> : preview && <figure><img src={preview.url} alt={preview.name} className="max-h-[70vh] w-full rounded-xl object-contain" /><figcaption>{preview.name} · Original bytes verified</figcaption></figure>}</section>
        <section className="space-y-3 rounded-2xl border p-5"><h2 className="text-xl font-semibold">Connect an MCP-compatible assistant</h2><p>Use the ImbewuField private plugin, or add the following Streamable HTTP endpoint in a host that supports OAuth and remote MCP:</p><code className="block break-all rounded-lg border p-3">https://imbewufield.vercel.app/api/assistant/mcp</code><p>Your host should open this app’s sign-in and site-selection page. An installed plugin card alone does not mean the connection is authenticated.</p></section>
      </>}
    </>}
    </div>
  </main>;
}
