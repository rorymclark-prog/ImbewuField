'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';

export default function SavedVersionAccess({ loading, signedIn, loginHref, close }: {
  loading: boolean; signedIn: boolean; loginHref: string; close(): void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    el.showModal();
    return () => { if (el.open) el.close(); };
  }, []);
  return <dialog ref={dialog} aria-label="Saved design access" onCancel={event => {event.preventDefault(); close();}}
    style={{position:'fixed', inset:0, margin:0, border:0, width:'100%', height:'100%', maxWidth:'none', maxHeight:'none',
      boxSizing:'border-box', background:'#fffdf5', color:'#173927', padding:24, textAlign:'center'}}>
    <div style={{minHeight:'100%', display:'grid', alignContent:'center', justifyItems:'center', gap:12}}>
      <h2>Opening the saved design</h2>
      <p>{loading ? 'Checking your account…' : signedIn
        ? 'Loading the garden. If it does not open, check this account has access to the saved design.'
        : 'Sign in to open this saved design and its selected photo.'}</p>
      {!loading && !signedIn && <Link href={loginHref} style={{padding:12,borderRadius:8,background:'#173927',color:'white'}}>Sign in</Link>}
      <button type="button" onClick={close} style={{minHeight:44,padding:'0 14px'}}>Return to working drawing</button>
    </div>
  </dialog>;
}
