'use client';

import { useState, type CSSProperties } from 'react';
import { Pencil } from 'lucide-react';
import type { DesignCanvasState } from '@/lib/design-canvas';
import { changeMapNote, MAX_MAP_SKETCH_TEXT_LENGTH, readMapSketchNotes, type MapSketchNote } from '@/lib/map-sketch';
import type { SketchCanvasControls } from './SketchOverlay';

type Point = [number, number];
type Change = (update: (state: DesignCanvasState) => DesignCanvasState,
  applied: () => void, rejected: (message: string) => void) => void;

const button: CSSProperties = { minHeight: 40, borderRadius: 10, padding: '6px 12px', fontWeight: 700,
  border: '1px solid #becfc4', background: '#fffefa', color:'#183b30', cursor:'pointer' };
const primary = { ...button, background:'#174b39', color:'white' };
const row: CSSProperties = { display:'flex', alignItems:'center', gap:6, flexWrap:'wrap' };

export default function MapNotes({ siteName, state, change, locked, controls, close }: {
  siteName: string; state: DesignCanvasState; change: Change; locked: boolean;
  controls: (value: SketchCanvasControls) => void; close: () => void;
}) {
  const notes = readMapSketchNotes(state.mapSketchNotes);
  const [selected, select] = useState('');
  const [draft, setDraft] = useState<Point[]>([]);
  const [source, setSource] = useState(state);
  const [drawing, draw] = useState(false);
  const [editing, edit] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, feedback] = useState('');
  const [copy, manualCopy] = useState('');
  const selectedNote = notes.find(n => n.id === selected);
  const show = (id: string, points: Point[] = [], active = false) => {
    select(id); setDraft(points); draw(active); feedback(''); manualCopy('');
    controls({ notes, drawing:active, draft:points, selectedId:id,
      onStroke: stroke => { show('', stroke); edit(true); } });
  };
  function trace() {
    setSource(state);
    show('', [], true);
    edit(false);
  }
  function save(remove = false) {
    if (busy || locked) return;
    const id = selected || crypto.randomUUID();
    const note: MapSketchNote | null = remove ? null : {id, points:draft, text:text.trim()};
    setBusy(true);
    change(prev => changeMapNote(prev, remove ? state : source, id, note),
      () => queueMicrotask(() => {
        show(remove ? '' : id); setBusy(false); edit(false); setText('');
        feedback(remove ? 'Note removed. Undo brings it back.' : 'Saved on this device. Let it sync before asking ChatGPT.');
      }),
      error => queueMicrotask(() => { setBusy(false); feedback(error); }));
  }
  async function ask() {
    if (!selectedNote) return;
    const prompt = 'Use the hosted ImbewuField app to read the current drawing for ' +
      JSON.stringify(siteName) + '. Find map note ' + selectedNote.id +
      ' in get_design (positions). Describe the marked line in relation to nearby features. ' +
      'Discuss what to check on site. If the note has not synced, say so. Make no changes.';
    try { await navigator.clipboard.writeText(prompt); feedback('Paste into ChatGPT with ImbewuField connected.'); }
    catch { manualCopy(prompt); }
  }
  const dirty = editing || drawing;
  return <section data-studio-map-notes="" lang="en" aria-label="Map notes" style={{
    position:'absolute', bottom:12, left:'50%', transform:'translateX(-50%)', zIndex:27,
    width:drawing ? 'max-content' : 360, maxWidth:'calc(100% - 32px)', maxHeight:'65%', overflowY:'auto',
    background:'#fffefa', color:'#183b30', borderRadius:16, padding:12, fontSize:14,
    boxSizing:'border-box', boxShadow:'0 4px 24px #0e281f38', border:'1px solid #cad6c9',
  }}>
    <div style={row}>
      <Pencil size={16} aria-hidden />
      <strong style={{flex:1}}>{drawing ? 'Draw one line' : 'Map notes'}</strong>
      {!dirty && <button type="button" disabled={locked || busy} style={primary} onClick={trace}>Draw line</button>}
      <button type="button" style={button} disabled={busy}
        onClick={() => { if (!dirty) return close(); show(''); edit(false); setText(''); }}>
        {dirty ? 'Cancel' : 'Close'}
      </button>
    </div>
    {editing && <>
      <label style={{display:'block', margin:'10px 0'}}>Type or use keyboard dictation
        <textarea value={text} onChange={e => setText(e.target.value)} rows={2}
          placeholder="This is an existing swale." maxLength={MAX_MAP_SKETCH_TEXT_LENGTH}
          style={{display:'block', marginTop:5, width:'100%', boxSizing:'border-box', background:'white',
            color:'#183b30', padding:9, fontSize:16, borderRadius:8, border:'1px solid #879e8c'}} />
      </label>
      <div style={row}>
        {!selected && <button type="button" style={button} disabled={busy} onClick={trace}>Redraw</button>}
        <button type="button" style={{...primary,opacity:locked || !text.trim() ? .55 : 1}}
          disabled={busy || locked || !text.trim()} onClick={() => save()}>Save note</button>
      </div>
    </>}
    {!dirty && <>
      <p style={{margin:'8px 0'}}>These marks are for discussion only. Connected assistants with drawing access can read synced notes.</p>
      {notes.length > 0 && <select aria-label="Choose a map note" style={{...button, width:'100%'}} value={selectedNote?.id ?? ''}
        onChange={e => show(e.target.value)}>
        <option value="">Review a mark…</option>
        {notes.map((n,i) => <option key={n.id} value={n.id}>{i+1}. {n.text.slice(0,55)}</option>)}
      </select>}
      {selectedNote && <>
        <p style={{overflowWrap:'anywhere', whiteSpace:'pre-wrap'}}>{selectedNote.text}</p>
        <div style={row}>
          <button type="button" style={primary} onClick={ask}>Copy ChatGPT prompt</button>
          <button type="button" style={button} disabled={busy || locked} onClick={() => {
            setSource(state); show(selected,selectedNote.points); setText(selectedNote.text); edit(true);
          }}>Edit</button>
          <button type="button" style={button} disabled={busy || locked} onClick={() => save(true)}>Remove</button>
        </div>
        {copy && <textarea aria-label="Prompt to copy" readOnly value={copy} style={{width:'100%'}} />}
      </>}
    </>}
    {message && <div role="status" style={{marginTop:8}}>{message}</div>}
  </section>;
}
