'use client';

// The page's side of screen control: the owner's choice on this device, and the open Studio.
import { accountLocalStorageKey } from './account-local-storage';
import type { LiveCommand, LiveRefusal, LiveReply, LiveState } from './live-assistant';

const ALLOWED_KEY = 'imbewu_live_assistant';
export const LIVE_ALLOWED_EVENT = 'imbewu-live-assistant';

/** Off until the owner turns it on, separately on each device and for each account. */
export function liveControlAllowed(uid: string): boolean {
  try { return window.localStorage.getItem(accountLocalStorageKey(ALLOWED_KEY, uid)) === '1'; } catch { return false; }
}
export function allowLiveControl(uid: string, allowed: boolean): void {
  const key = accountLocalStorageKey(ALLOWED_KEY, uid);
  // If the browser cannot save the choice, screen control simply stays off.
  try { if (allowed) window.localStorage.setItem(key, '1'); else window.localStorage.removeItem(key); } catch { /* see above */ }
  window.dispatchEvent(new Event(LIVE_ALLOWED_EVENT));
}

export type LiveAnswer = LiveReply & { jpeg?: string };
export type LiveStudio = {
  siteId: () => string | null;
  state: () => LiveState;
  /** Why the owner must not be interrupted, or null. */
  busy: () => LiveRefusal | null;
  apply: (command: LiveCommand) => Promise<LiveAnswer>;
};
let studio: LiveStudio | null = null;
export const openStudio = () => studio;
export function registerStudio(next: LiveStudio): () => void {
  studio = next;
  return () => { if (studio === next) studio = null; };
}

/**
 * The chat is usually in front, so this tab is usually hidden. Browsers slow a chain of timers in
 * a hidden tab to one a minute. Passing each through a message starts a new chain, which keeps
 * the wait to about a second.
 */
export function wait(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(() => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => { port1.close(); resolve(); };
    port2.postMessage(null);
  }, ms));
}
export async function until(ready: () => boolean, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  while (!ready()) {
    if (Date.now() > end) return false;
    await wait(120);
  }
  return true;
}
/** True while the owner is writing something that a page change would lose. */
export function isEditing(element: Element | null): boolean {
  return !!element?.matches('textarea, select, [contenteditable=""], [contenteditable="true"], input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="button"]):not([type="submit"])');
}
