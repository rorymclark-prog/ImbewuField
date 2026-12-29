'use client';

import { useState, type CSSProperties } from 'react';
import { Pencil } from 'lucide-react';
import type { DesignCanvasState } from '@/lib/design-canvas';
import { analysisMark, analysisTopics, markShapes, taggedText, layerForTopic, type AnalysisTopic, type MarkShape } from '@/lib/map-sketch';
import { MARK_REQUESTS, markPrompt, type MarkRequest, changeMapNote, MAX_MAP_SKETCH_TEXT_LENGTH, readMapSketchNotes, type MapSketchNote } from '@/lib/map-sketch';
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
  const [topic, setTopic] = useState<AnalysisTopic|''>('');
  const [shape, setShape] = useState<MarkShape>('line');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, feedback] = useState('');
  const [copy, manualCopy] = useState('');
  const [copied, setCopied] = useState('');
  const [request, setRequest] = useState<MarkRequest>('discuss');
  const [idea, setIdea] = useState('');
  function chooseRequest(value: MarkRequest) {
    setRequest(value); setIdea(''); manualCopy(''); setCopied(''); feedback('');
  }
  const selectedNote = notes.find(n => n.id === selected);
  const show = (id: string, points: Point[] = [], active = false) => {
    select(id); setDraft(points); draw(active); chooseRequest('discuss');
    controls({ notes, drawing:active, draft:points, selectedId:id,
      onStroke: stroke => { show('', stroke); edit(true); } });
  };
  function trace() {
    if (!editing) { setTopic(''); setShape('line'); setText(''); }
    setSource(state);
    show('', [], true);
    edit(false);
  }
  function save(remove = false) {
    if (busy || locked) return;
    const id = selected || crypto.randomUUID();
    if (!remove && topic && shape==='area' && new Set(draft.map(p=>p.join(','))).size<3)
      return feedback('Trace at least three corners for an area.');
    const body = topic ? taggedText(topic,shape,text) : text.trim();
    if (!remove && body.length>MAX_MAP_SKETCH_TEXT_LENGTH) return feedback('Shorten the note to fit its analysis label.');
    const note: MapSketchNote | null = remove ? null : {id, points:draft, text:body};
    setBusy(true);
    change(prev => changeMapNote(prev, remove ? state : source, id, note),
      () => queueMicrotask(() => {
        show(remove ? '' : id); setBusy(false); edit(false); setText('');
        feedback(remove ? 'Note removed. Undo brings it back.' : topic
          ? 'Saved. Close Pen and enable '+layerForTopic(topic)+' in Layers → Site analysis.'
          : 'Saved on this device. Let it sync before asking ChatGPT.');
      }),
      error => queueMicrotask(() => { setBusy(false); feedback(error); }));
  }
  const prompt = selectedNote ? markPrompt(siteName, selectedNote.id, request, idea) : '';
  async function ask() {
    if (!prompt) return;
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(prompt); manualCopy(''); feedback('');
    } catch { setCopied(''); manualCopy(prompt); }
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
      <div style={{...row,marginTop:8}}>
        <select aria-label="Analysis topic" style={button} value={topic}
          onChange={e=>setTopic(e.target.value as AnalysisTopic|'')}>
          <option value="">Ordinary Pen note</option>
          {analysisTopics.map(t=><option key={t} value={t}>Check {t}</option>)}
        </select>
        {topic && <select style={button} aria-label="Mark shape" value={shape} onChange={e=>setShape(e.target.value as MarkShape)}>
          {markShapes.map(s=><option key={s}>{s}</option>)}
        </select>}
      </div>
      {topic && <small>Shown on {layerForTopic(topic)} as a check. Arrows point towards the end of the stroke.</small>}
      <label style={{display:'block', margin:'10px 0'}}>Type or use keyboard dictation
        <textarea value={text} onChange={e => setText(e.target.value)} rows={2}
          placeholder="This is an existing swale." maxLength={MAX_MAP_SKETCH_TEXT_LENGTH}
          style={{display:'block', marginTop:5, width:'100%', boxSizing:'border-box', background:'white',
            color:'#183b30', padding:9, fontSize:16, borderRadius:8, border:'1px solid #879e8c'}} />
      </label>
      <p style={{margin:'6px 0'}}>Save the mark first. After it syncs, choose what to ask ChatGPT.</p>
      <div style={row}>
        {!selected && <button type="button" style={button} disabled={busy} onClick={trace}>Redraw</button>}
        <button type="button" style={{...primary,opacity:locked || !text.trim() ? .55 : 1}}
          disabled={busy || locked || !text.trim()} onClick={() => save()}>Save note</button>
      </div>
    </>}
    {!dirty && <>
      {!selectedNote && <p style={{margin:'8px 0'}}>Connected assistants with drawing access can read synced marks. Saving a mark does not send a message.</p>}
      {notes.length > 0 && <select aria-label="Choose a map note" style={{...button, width:'100%', margin:'8px 0'}} value={selectedNote?.id ?? ''}
        onChange={e => show(e.target.value)}>
        <option value="">Review a mark…</option>
        {notes.map((n,i) => <option key={n.id} value={n.id}>{i+1}. {n.text.slice(0,55)}</option>)}
      </select>}
      {selectedNote && <>
        {selectedNote.text.length > 30 && <p style={{margin:'0 0 8px', overflowWrap:'anywhere', whiteSpace:'pre-wrap'}}>{selectedNote.text}</p>}
        <div style={row}>
          <label style={{width:'100%'}}>Ask ChatGPT
            <select style={{...button, width:'100%', marginTop:4}} value={request}
              onChange={e => chooseRequest(e.target.value as MarkRequest)}>
              {Object.entries(MARK_REQUESTS).map(([key,title]) => <option key={key} value={key}>{title}</option>)}
            </select>
          </label>
          {request === 'other' && <label style={{width:'100%'}}>What should it draw?
            <textarea rows={2} style={{...button, width:'100%', marginTop:4, fontSize:16, fontWeight:400, cursor:'text'}}
              maxLength={MAX_MAP_SKETCH_TEXT_LENGTH} value={idea} placeholder="A new vegetable bed inside this outline"
              onChange={e => { setIdea(e.target.value); manualCopy(''); setCopied(''); feedback(''); }} />
          </label>}
          <button type="button" style={{...primary, width:'100%', opacity:prompt ? 1 : .55}} disabled={!prompt}
            onClick={ask}>Copy ChatGPT prompt</button>
          <small role="status">{copied === prompt && prompt ? 'Copied. ' : copy === prompt && prompt ? 'Copy the text below. ' : ''}
            Paste into ChatGPT with ImbewuField selected. {request === 'discuss' ? 'Discussion only.' : 'Preview only.'}
          </small>
          {copy && copy === prompt && <textarea aria-label="Prompt to copy" readOnly value={copy} rows={4}
            onFocus={e => e.currentTarget.select()} style={{width:'100%'}} />}
        </div>
        <div style={{...row, marginTop:8}}>
          <button type="button" style={button} disabled={busy || locked} onClick={() => {
            setSource(state); show(selected,selectedNote.points); const mark = analysisMark(selectedNote);
            setTopic(mark?.topic ?? ''); setShape(mark?.shape ?? 'line');
            setText(mark?.label ?? selectedNote.text); edit(true);
          }}>Edit</button>
          <button type="button" style={button} disabled={busy || locked} onClick={() => save(true)}>Remove</button>
        </div>
      </>}
    </>}
    {message && <div role="status" style={{marginTop:8}}>{message}</div>}
  </section>;
}
