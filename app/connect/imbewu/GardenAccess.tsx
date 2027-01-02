'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

export type Site = { id: string; name: string; lat: number; lon: number; hasDesign: boolean };
type Project = { id: string; name: string; siteIds: string[]; revision: number };
export type Choice = { mode: 'all' | 'selected' | 'project'; siteIds: string[]; projectId?: string };
export type Connection = {
  id: string;
  clientName: string;
  scopes: string[];
  siteIds: string[];
  accessMode?: Choice['mode'];
  projectId?: string | null;
  accessRevision?: number;
  expiresAt: number;
  revoked: boolean;
  createdAt?: number;
  gardenEditingPaused?: boolean;
  directDesignEdits?: boolean;
  restoresSelection?: boolean;
  upgradeUntil?: number;
  upgradeKind?: 'survey' | null;
};
export type Permissions = {
  projects?: Project[];
  sites: Site[];
  gardenScopes?: string[];
  connections: Connection[];
};
type Save = (path: string, body: object) => Promise<void>;
export const card = 'rounded-2xl border border-[#bcae91] bg-[var(--bg-1)] p-4 sm:p-5';
export const button = 'min-h-12 rounded-xl border border-[#766d59] px-4 py-3 text-left disabled:opacity-50';
export const primary =
  'min-h-12 rounded-xl bg-[#1f4d2b] text-white px-5 py-3 font-semibold disabled:opacity-50';
export const empty: Choice = { mode: 'selected', siteIds: [] };

/** A bounded editor, not a second page scroll lock. Its actions never scroll
 * with a long garden list; the native modal also keeps keyboard focus out of
 * the underlying permission controls. */
export function ConnectionEditor({ title, children, actions, busy, onCancel, error }: {
  title: string;
  children: ReactNode;
  actions: ReactNode;
  busy: boolean;
  onCancel: () => void;
  error?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    node.showModal();
    heading.current?.focus();
    return () => {
      if (node.open) node.close();
      // A successful save can replace the entire connection panel; in that
      // case return to the page's keyboard-scrollable main region instead.
      queueMicrotask(() => {
        if (opener?.isConnected && opener !== document.body) opener.focus({ preventScroll: true });
        else if (!document.querySelector('dialog[open]') && document.activeElement === document.body) {
          document.querySelector<HTMLElement>('main[aria-labelledby="connections-title"]')?.focus({ preventScroll: true });
        }
      });
    };
  }, []);
  return (
    <dialog ref={dialog} aria-labelledby={titleId}
      onCancel={e => { e.preventDefault(); if (!busy) onCancel(); }}
      className="fixed inset-0 m-auto h-[calc(100dvh-1rem)] max-h-[calc(100dvh-1rem)] w-full max-w-none overflow-hidden border border-[var(--border)] bg-[var(--bg-1)] text-[var(--text-primary)] backdrop:bg-black/50 sm:h-[min(90dvh,48rem)] sm:w-[min(95vw,48rem)] sm:rounded-2xl">
      <div className="flex h-full min-h-0 flex-col">
        <header className="shrink-0 border-b border-[var(--border)] px-4 py-3">
          <h2 id={titleId} ref={heading} tabIndex={-1} className="text-lg font-semibold">{title}</h2>
        </header>
        <div tabIndex={0} role="region" aria-label={`${title} options`}
          className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-4 [overflow-wrap:anywhere]">
          {children}
        </div>
        <footer className="shrink-0 space-y-2 border-t border-[var(--border)] bg-[var(--bg-1)] px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {error && <p role="alert" className="max-h-[20dvh] overflow-y-auto rounded-lg border border-[var(--border)] p-2 text-sm">{error}</p>}
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">{actions}
            <button type="button" className={button} disabled={busy} onClick={onCancel}>Cancel</button>
          </div>
        </footer>
      </div>
    </dialog>
  );
}

export function accessData(pick: Choice, account: Permissions) {
  if (pick.mode === 'project') {
    const project = account.projects?.find((p) => p.id === pick.projectId);
    if (!project) return null;
    return {
      access: { mode: pick.mode, projectId: project.id, projectRevision: project.revision },
      siteIds: [],
    };
  }
  return { access: { mode: pick.mode }, siteIds: pick.mode === 'all' ? [] : pick.siteIds };
}
function GardenList({
  sites,
  ids,
  change,
}: {
  sites: Site[];
  ids: string[];
  change: (ids: string[]) => void;
}) {
  return (
    <div className="space-y-2">
      {sites.length === 0 ? (
        <p>There are no synced gardens yet.</p>
      ) : (
        <p className="text-sm">
          {ids.length} of {sites.length} selected
        </p>
      )}
      {sites.map((s) => (
        <label key={s.id} className="flex min-h-12 items-center gap-3 rounded-xl border border-[#bcae91] p-3">
          <input
            className="h-5 w-5 shrink-0 accent-[#1f4d2b]"
            type="checkbox"
            checked={ids.includes(s.id)}
            onChange={(e) => change(e.target.checked ? [...ids, s.id] : ids.filter((id) => id !== s.id))}
          />
          <span>
            {s.name}
            <small className="block">
              {s.lat.toFixed(5)}, {s.lon.toFixed(5)}
              {s.hasDesign ? ' · Saved design' : ''}
            </small>
          </span>
        </label>
      ))}
    </div>
  );
}
function ProjectForm({ account, project, busy, save, error }: {
  account: Permissions;
  project?: Project;
  busy: boolean;
  save: Save;
  error?: string;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(project?.name ?? '');
  const [ids, setIds] = useState(() => account.sites.filter(s => project?.siteIds.includes(s.id)).map(s => s.id));
  const connections = project
    ? account.connections.filter(c => c.projectId === project.id && !c.revoked && c.expiresAt > Date.now())
    : [];
  const title = project ? 'Edit ' + project.name : 'Create a garden project';
  return <>
    <button type="button" className={button+' w-full'} disabled={busy} onClick={() => {
      setName(project?.name ?? '');
      setIds(account.sites.filter(s => project?.siteIds.includes(s.id)).map(s => s.id));
      setOpen(true);
    }}>{title}</button>
    {open && <ConnectionEditor title={title} busy={busy} error={error} onCancel={() => setOpen(false)} actions={
      <button type="button" className={primary} disabled={busy || !name.trim()} onClick={() =>
        void save('garden-project', {
          projectId: project?.id,
          name,
          siteIds: ids,
          expectedRevision: project?.revision ?? 0,
        })
      }>{project ? 'Save project changes' : 'Save new project'}</button>
    }>
      <label className="block">Project name
        <input className="block min-h-12 w-full rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3"
          maxLength={100} value={name} onChange={e => setName(e.target.value)} />
      </label>
      <GardenList sites={account.sites} ids={ids} change={setIds} />
      {connections.length > 0 && <p>Changes apply immediately to every connection using this project ({connections.map(c => c.clientName).join(', ')}).</p>}
    </ConnectionEditor>}
  </>;
}
export function GardenChoice({
  account,
  pick,
  setPick,
  busy,
  save,
  error,
}: {
  account: Permissions;
  pick: Choice;
  setPick: (p: Choice) => void;
  busy: boolean;
  save: Save;
  error?: string;
}) {
  const group = useId();
  const projects = account.projects ?? [];
  const project = projects.find((p) => p.id === pick.projectId);
  const modes = [
    ['all', 'All my gardens', 'Include every garden on my account now and in future.'],
    ['project', 'One project', 'Follow the gardens I add to or remove from this group.'],
    ['selected', 'Selected gardens', 'I choose each garden myself.'],
  ] as const;
  return (
    <fieldset className="space-y-3" disabled={busy}>
      <legend className="font-semibold">Garden access</legend>
      {modes.map(([mode, title, detail]) => (
        <label
          key={mode}
          className={
            'flex min-h-12 items-start gap-3 rounded-xl border p-3 ' +
            (pick.mode === mode ? 'border-[#1f4d2b] bg-[var(--bg-2)]' : 'border-[#bcae91]')
          }
        >
          <input
            name={group}
            type="radio"
            className="mt-0.5 h-5 w-5 shrink-0 accent-[#1f4d2b]"
            checked={pick.mode === mode}
            onChange={() => setPick({ ...pick, mode })}
          />
          <span>
            <strong className="block">{title}</strong>
            <span className="text-sm">{detail}</span>
          </span>
        </label>
      ))}
      {pick.mode === 'selected' && (
        <GardenList
          sites={account.sites}
          ids={pick.siteIds}
          change={(siteIds) => setPick({ ...pick, siteIds })}
        />
      )}
      {pick.mode === 'project' && (
        <>
          {projects.length > 0 && (
            <label className="block">
              Choose a project
              <select
                className="block min-h-12 w-full max-w-full rounded-xl border border-[#bcae91] bg-[var(--input-bg)] px-2"
                value={pick.projectId ?? ''}
                onChange={(e) => setPick({ ...pick, projectId: e.target.value })}
              >
                <option value="">Select a project</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.siteIds.length})
                  </option>
                ))}
              </select>
            </label>
          )}
          {project && (
            <p>
              Gardens included now —{' '}
              {account.sites
                .filter((s) => project.siteIds.includes(s.id))
                .map((s) => s.name)
                .join(', ') || 'None'}
            </p>
          )}
          <ProjectForm key={projects.length} account={account} busy={busy} save={save} error={error} />
        </>
      )}
    </fieldset>
  );
}

function usePendingApproval(until = 0) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!until) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, until - Date.now()) + 100);
    return () => window.clearTimeout(timer);
  }, [until]);
  return until > now;
}

function FullGardenSwitch({
  connection: c,
  approved,
  busy,
  save,
}: {
  connection: Connection;
  approved: boolean;
  busy: boolean;
  save: Save;
}) {
  const hint = useId();
  const pending = usePendingApproval(c.upgradeUntil);
  const on = approved && c.accessMode === 'all' && !c.gardenEditingPaused;
  const surveyPending = pending && c.upgradeKind === 'survey';
  const waiting = !approved && pending && !surveyPending;
  const change = (action: 'enable' | 'pause' | 'cancel') =>
    void save('garden-access', { id: c.id, expectedRevision: c.accessRevision ?? 0, action });
  return (
    <div
      className={
        'space-y-2 rounded-xl border p-3 ' +
        (on ? 'border-[#73966c] bg-[var(--bg-2)]' : 'border-[#bcae91] bg-[var(--bg-1)]')
      }
    >
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-describedby={hint}
        disabled={busy || waiting || surveyPending}
        className="flex min-h-12 w-full items-center justify-between gap-2 rounded-lg text-left font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1f4d2b]"
        onClick={() => change(on ? 'pause' : 'enable')}
      >
        Full garden access
        <span aria-hidden="true" className="flex shrink-0 items-center gap-2 text-sm">
          {waiting ? 'Pending' : on ? 'On' : 'Off'}
          <span
            className={
              'flex h-7 w-12 items-center rounded-full p-1 ' +
              (on ? 'justify-end bg-[#1f4d2b]' : 'justify-start bg-[#696960]')
            }
          >
            <span className="h-5 w-5 rounded-full bg-white shadow-sm" />
          </span>
        </span>
      </button>
      <p id={hint} className="text-sm">
        {waiting
          ? 'Waiting for approval. Your current permissions are unchanged.'
          : on
            ? c.restoresSelection
              ? 'Turn off to pause garden editing and return to your previous garden list.'
              : 'Turn off to pause garden editing. The assistant can still view your gardens.'
            : 'Let this assistant create gardens, edit plans and notes, attach files and save surveys for all your current and future gardens.'}{' '}
        {!waiting && 'Other permissions stay the same.'}
      </p>
      {waiting ? (
        <div className="space-y-2 border-t border-[#bcae91] pt-3">
          <p role="status">
            Ask your assistant “Check my ImbewuField connection”. Approve the access that
            includes all your gardens when prompted.
          </p>
          <p className="text-sm">
            If no prompt appears, reconnect ImbewuField from your assistant. Refresh to see the new connection
            at the top.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={primary}
              disabled={busy}
              onClick={() => window.location.reload()}
            >
              Refresh connections
            </button>
            <button type="button" className={button} disabled={busy} onClick={() => change('cancel')}>
              Cancel request
            </button>
          </div>
        </div>
      ) : (
        !approved && !surveyPending && (
          <p className="text-sm font-semibold">This connection needs one approval in your assistant.</p>
        )
      )}
    </div>
  );
}

function SelectedSurveyAccess({ connection: c, sites, busy, save }: {
  connection: Connection;
  sites: Site[];
  busy: boolean;
  save: Save;
}) {
  const pending = usePendingApproval(c.upgradeUntil);
  const waiting = pending && c.upgradeKind === 'survey';
  const active = c.scopes.includes('field:survey') && !c.gardenEditingPaused;
  const selected = sites.filter(site => c.siteIds.includes(site.id));
  const change = (action: 'survey' | 'cancel') =>
    void save('garden-access', { id: c.id, expectedRevision: c.accessRevision ?? 0, action });
  return (
    <div className="space-y-2 rounded-xl border border-[#bcae91] bg-[var(--bg-1)] p-3">
      <h4 className="font-semibold">Survey changes for selected gardens</h4>
      {waiting ? <>
        <p role="status">Survey approval is pending. Ask your assistant to check your ImbewuField connection and follow the approval prompt.</p>
        <ul className="list-disc space-y-1 pl-5 text-sm" aria-label="Selected gardens">
          {selected.map(site => <li key={site.id}>{site.name}</li>)}
        </ul>
        <p className="text-sm">
          If no prompt appears, reconnect from your assistant. If the approval page asks you to choose gardens again,
          choose Selected gardens, pick the same gardens and enable the survey permission.
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={primary} disabled={busy} onClick={() => window.location.reload()}>
            Refresh connections
          </button>
          <button type="button" className={button} disabled={busy} onClick={() => change('cancel')}>
            Cancel survey request
          </button>
        </div>
      </> : active ? (
        <p className="text-sm">This assistant can prepare, discard and submit surveys for these gardens.</p>
      ) : <>
        <p className="text-sm">Approve a fresh connection so this assistant can prepare, discard and submit surveys for these gardens.</p>
        <button type="button" className={button} disabled={busy || pending} onClick={() => change('survey')}>
          Allow survey changes
        </button>
      </>}
    </div>
  );
}

function DirectDesignSwitch({ connection: c, busy, save }: {
  connection: Connection;
  busy: boolean;
  save: Save;
}) {
  const hint = useId();
  const on = c.directDesignEdits === true;
  return (
    <div className="space-y-2 rounded-xl border border-[#bcae91] bg-[var(--bg-1)] p-3">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-describedby={hint}
        disabled={busy}
        className="flex min-h-12 w-full items-center justify-between gap-2 rounded-lg text-left font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1f4d2b]"
        onClick={() => void save('garden-access', {
          id: c.id,
          expectedRevision: c.accessRevision ?? 0,
          action: on ? 'direct-off' : 'direct-on',
        })}
      >
        Save requested design changes
        <span aria-hidden="true" className="flex shrink-0 items-center gap-2 text-sm">
          {on ? 'On' : 'Off'}
          <span className={'flex h-7 w-12 items-center rounded-full p-1 ' +
            (on ? 'justify-end bg-[#1f4d2b]' : 'justify-start bg-[#696960]')}>
            <span className="h-5 w-5 rounded-full bg-white shadow-sm" />
          </span>
        </span>
      </button>
      <p id={hint} className="text-sm">
        Let this assistant save your requested additions and moves of planned items on gardens this connection can access without asking again.
        {' '}Existing features and boundaries stay protected. Your assistant host may still ask. You can turn this off at any time.
      </p>
    </div>
  );
}

export function ConnectionPanel({
  account,
  busy,
  disconnect,
  save,
  error,
}: {
  account: Permissions;
  busy: boolean;
  disconnect: (c: Connection) => void;
  save: Save;
  error?: string;
}) {
  const [editing, setEditing] = useState('');
  const [pick, setPick] = useState<Choice>(empty);
  const [requested, setRequested] = useState('');
  useEffect(() => {
    const ref = new URLSearchParams(window.location.search).get('assistant');
    if (ref) setRequested(ref);
  }, []);
  const connections = account.connections
    .filter((c) => !c.revoked && c.expiresAt > Date.now())
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  const matches = connections.filter(c => c.id.slice(0, 8) === requested);
  const target = matches.length === 1 ? matches[0].id : undefined;
  useEffect(() => {
    if (target) document.getElementById('requested-assistant')?.scrollIntoView({ block: 'start' });
  }, [target]);
  return (
    <>
      <section className={card + ' space-y-4'}>
        <h2 className="text-xl font-semibold">Connected assistants</h2>
        {requested && !target && (
          <p role="alert">This link does not identify one active connection on this account. Check the account and ask your assistant for a fresh link before changing access.</p>
        )}
        {!connections.length && (
          <p>No active connections. Open the ImbewuField plugin in your assistant to connect.</p>
        )}
        {connections.map((c) => {
          const project = account.projects?.find((p) => p.id === c.projectId);
          const gardens =
            c.accessMode === 'all'
              ? 'All current and future gardens'
              : c.accessMode === 'project'
                ? 'Project · ' + (project?.name ?? 'Unavailable')
                : c.siteIds.length === 1
                  ? '1 selected garden'
                  : c.siteIds.length + ' selected gardens';
          const data = accessData(pick, account);
          const full =
            !!account.gardenScopes?.length && account.gardenScopes.every((scope) => c.scopes.includes(scope));
          const gardenWrite = c.scopes.some((s) =>
            ['field:design', 'field:survey', 'field:write', 'field:create', 'field:remove'].includes(s)
          );
          // The server sends an empty list for a role with no garden pages.
          const noGardens = account.gardenScopes?.length === 0;
          return (
            <div key={c.id} id={target === c.id ? 'requested-assistant' : undefined}
              className={'space-y-2 border-b border-[#bcae91] pb-4' +
                (target === c.id ? ' scroll-mt-4 rounded-xl bg-[var(--bg-1)] p-3 ring-2 ring-[#284c2c]' : '')}>
              {target === c.id && <p className="font-semibold text-[var(--text-primary)]">Connection from your assistant link</p>}
              <h3 className="font-semibold">
                {c.clientName} · {c.id.slice(0, 8)}
              </h3>
              <p>
                {noGardens ? 'Shared reports only' : gardens} · expires {new Date(c.expiresAt).toLocaleDateString('en-ZA')}
              </p>
              {!noGardens && <FullGardenSwitch connection={c} approved={full} busy={busy} save={save} />}
              {!noGardens && (c.accessMode === 'selected' || c.accessMode === undefined) && c.siteIds.length > 0 && (
                <SelectedSurveyAccess connection={c} sites={account.sites} busy={busy} save={save} />
              )}
              {!noGardens && c.scopes.includes('field:design') && !c.gardenEditingPaused && (
                <DirectDesignSwitch connection={c} busy={busy} save={save} />
              )}
              <p className="text-sm font-semibold">
                {noGardens ? 'Read-only' : c.gardenEditingPaused
                  ? 'Garden editing paused'
                  : full
                    ? c.accessMode === 'all'
                      ? 'Editing all gardens'
                      : 'Editing the gardens listed above'
                    : gardenWrite
                      ? 'Limited garden editing'
                      : 'Read-only garden access'}
              </p>
              <details className="text-sm">
                <summary className="cursor-pointer py-2">Permission details</summary>
                {c.scopes
                  .filter(
                    // Deleting is approved apart from full garden access, but a pause stops it too.
                    (s) => !c.gardenEditingPaused || s === 'field:read' || (s !== 'field:remove' && !account.gardenScopes?.includes(s))
                  )
                  .join(', ')}
              </details>
              {editing === c.id ? (
                <ConnectionEditor title={`Change gardens for ${c.clientName}`} busy={busy} error={error}
                  onCancel={() => setEditing('')} actions={
                    <button type="button" className={primary} disabled={!data || busy}
                      onClick={() => void save('connection-sites', {
                        id: c.id,
                        expectedRevision: c.accessRevision ?? 0,
                        ...data,
                      })}>Save garden access</button>
                  }>
                  <GardenChoice account={account} pick={pick} setPick={setPick} busy={busy} save={save} error={error} />
                </ConnectionEditor>
              ) : null}
              <div className="flex flex-wrap gap-2">
                  {!noGardens && <button
                    className={button}
                    disabled={busy}
                    onClick={() => {
                      setPick({
                        mode: c.accessMode ?? 'selected',
                        siteIds: account.sites.filter((s) => c.siteIds.includes(s.id)).map((s) => s.id),
                        projectId: c.projectId ?? undefined,
                      });
                      setEditing(c.id);
                    }}
                  >
                    Change gardens
                  </button>}
                  <button className={button} disabled={busy} onClick={() => disconnect(c)}>
                    Disconnect {c.clientName}
                  </button>
              </div>
            </div>
          );
        })}
      </section>
      <section className={card + ' space-y-3'}>
        <h2 className="text-xl font-semibold">Garden projects</h2>
        <p>
          Group gardens for your assistants. This does not share them with an organisation or another grower.
        </p>
        {(account.projects ?? []).map((p) => (
          <ProjectForm key={p.id + '-' + p.revision} account={account} project={p} busy={busy} save={save} error={error} />
        ))}
        <ProjectForm key={'new-' + account.projects?.length} account={account} busy={busy} save={save} error={error} />
      </section>
    </>
  );
}
