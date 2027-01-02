import test from 'node:test';
import assert from 'node:assert/strict';
import { compareFlightNames, flightLabel, photoViewKey, readPhotoView } from '../lib/studio-photo-history.ts';

test('flight buttons keep the calendar day and never manufacture a date from an invalid filename', () => {
  assert.equal(flightLabel('before_2019-07-07.png'), '7 Jul 2019');
  assert.equal(flightLabel('2020-02-29.jpg'), '29 Feb 2020');
  for (const name of ['north view.jpg', '2022-02-29.jpg', '02020-01-012.png']) assert.equal(flightLabel(name), name);
});

test('before, during and after flights appear in calendar order with undated views last', () => {
  const names = ['after_2022-01-03.png', 'before_2019-07-07.png', 'during_2020-06-07.png', 'a.png'];
  assert.deepEqual([...names].sort(compareFlightNames), [names[1], names[2], names[0], names[3]]);
});

test('a folded photo panel and a hidden layer are independent across a remount', () => {
  for (const open of [false, true]) for (const visible of [false, true]) {
    const view = { id: 'a'.repeat(64), opacity: 42, visible, open, top: false };
    const stored = JSON.stringify({ ...view, url: 'blob:stale', token: 'ignored' });
    assert.deepEqual(readPhotoView(stored, ''), view);
  }
});

test('another garden, signed-in user or flight link cannot inherit this photo setting', () => {
  const keys = [['a','b',''], ['b','b',''], ['a','c',''], ['a','b','flight'], ['a:b','c',''], ['a','b:c','']];
  assert.equal(new Set(keys.map(([uid, site, requested]) => photoViewKey(uid, site, requested))).size, keys.length);
});

test('a flight link is not overridden by a different flight remembered in the tab', () => {
  const requested = 'a'.repeat(64), other = 'b'.repeat(64);
  const old = JSON.stringify({id:other, opacity:20, visible:false, open:false, top:false});
  assert.deepEqual(readPhotoView(old, requested), {id:requested, opacity:100, visible:true, open:true, top:true});
});

test('corrupt tab settings fall back to the requested flight with visible controls', () => {
  const flight = 'f'.repeat(64);
  const initial = { id: flight, opacity: 100, visible: true, open: true, top: true };
  for (const raw of [null, '{', '[]', 'null', ...[{id:123}, {opacity:-1}, {opacity:101}, {visible:'no'},
    {top:0}, {open:null}].map(patch => JSON.stringify({...initial, ...patch}))]) {
    assert.deepEqual(readPhotoView(raw, flight), initial);
  }
  assert.equal(readPhotoView(null, '').open, false);
});

test('folding a drone photo leaves its toggle against the satellite tool and the drawing clear', async () => {
  const { registerHooks } = await import('node:module');
  const { readFileSync } = await import('node:fs');
  const ts = (await import('typescript')).default;
  const React = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const component = new URL('../components/design/PhotoHistory.tsx', import.meta.url);
  const hooks = registerHooks({
    resolve(name, context, next) {
      if (name === './StudioComparison' && context.parentURL === component.href)
        return { shortCircuit: true, url: 'data:text/javascript,export const ImageryChoice=()=>null' };
      return next(name, context);
    },
    load(url, context, next) {
      if (url !== component.href) return next(url, context);
      return { shortCircuit: true, format: 'module', source: ts.transpileModule(readFileSync(component, 'utf8'), {
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
      }).outputText };
    },
  });
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
  try {
    const { default: History } = await import(component.href);
    for (const top of [true, false]) for (const iconTop of [156, 204]) {
      const view = { id: 'b'.repeat(64), opacity: 60, visible: false, open: false, top };
      Object.defineProperty(globalThis, 'window', { configurable: true, value: {
        sessionStorage: { getItem: () => JSON.stringify(view) },
      } });
      const html = renderToStaticMarkup(React.createElement(History, {
        user: { uid: 'tester' }, siteId: 'fixture', requested: '', frame: {}, comparison: {}, iconTop,
      }));
      const buttons = html.match(/<button[^>]*>/g) ?? [];
      assert.equal(buttons.length, 2, 'one launcher and one visibility control');
      assert.match(buttons[1], /aria-label="Show photo"/);
      for (const button of buttons) {
        assert.match(button, new RegExp('top:' + iconTop + 'px'));
        const left = Number(/left:(\d+)px/.exec(button)?.[1]);
        const width = Number(/width:(\d+)px/.exec(button)?.[1]);
        assert.ok(left >= 0 && width >= 40 && left + width < 320 / 3, 'clear the middle third even at phone width');
      }
    }
  } finally {
    hooks.deregister();
    if (original) Object.defineProperty(globalThis, 'window', original);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});


// Exercise the real history component using authenticated synthetic response
// shapes. No original files, credentials, garden writes or network calls.
test('a saved version selects only photos registered to its own frame and garden', async () => {
  const React = await import('react');
  const {act, create} = await import('react-test-renderer');
  const {compileActualComponent} = await import('./account-ui-renderer.ts');
  const {studioPhotos} = await import('../lib/studio-photo-history.ts');
  const {makeMercatorProjector} = await import('../lib/studio-projection.ts');
  const frame = {centerLat:-29,centerLng:31,zoom:18,imgW:960,imgH:640,mPerPx:0.4};
  const working = {...frame,zoom:19,mPerPx:0.2};
  const hash = 'f'.repeat(64);
  const original = (siteId:string, id:string) => ({
    siteId,id,name:'fixture_2022-06-01.png',sha256:hash,size:10,mime:'image/png',
  });
  const draft = (siteId:string, id:string, assetId:string, targetFrame:typeof frame) => ({
    siteId,id,assetId,targetFrame,sourceWidth:960,sourceHeight:640,sourceSha256:hash,
    status:'needs-visual-review',purpose:'historical-site-evidence',
    controls:[{target:[100,100]},{target:[200,100]},{target:[100,200]}],
    matrix:[1,0,0,1,0,0],note:'Synthetic alignment.',
  });
  const firstSite = 'fixture-a', otherSite = 'fixture-b';
  const firstFlight = 'a'.repeat(64), secondFlight = 'b'.repeat(64), workingFlight = 'c'.repeat(64);
  const registrations = [draft(firstSite,firstFlight,'a',frame),
    draft(otherSite,secondFlight,'b',frame),draft(firstSite,workingFlight,'c',working)];
  const assets = [original(firstSite,'a'),original(otherSite,'b'),original(firstSite,'c')];
  for (const [site,requested,target,expected] of [
    [firstSite,firstFlight,frame,'a'], [otherSite,secondFlight,frame,'b'],
    [firstSite,secondFlight,frame,null], [firstSite,firstFlight,working,null],
    // The existing working viewer must still validate against the server frame.
    [firstSite,workingFlight,undefined,'c'],
  ] as const) {
    const inspected:string[] = [];
    const scope = {React,...React,photoViewKey,readPhotoView,flightLabel,studioPhotos,makeMercatorProjector,
      ShowImage:()=>null,ImageOff:()=>null,Satellite:()=>null,ImageryChoice:()=>null,
      window:{sessionStorage:{getItem:()=>null,setItem:()=>{}}},
      fetch:async (url:string) => ({ok:true,json:async () => url.includes('site-registrations')
        ? {design:{frame:working},registrations} : {assets}}),
      verifiedOriginal:async (asset:{id:string}) => {
        inspected.push(asset.id);
        return new Promise<Blob>(()=>{}); // Stop before any image decoding or painting.
      },
    };
    const History = compileActualComponent('components/design/PhotoHistory.tsx','PhotoHistory',scope);
    let renderer!:ReturnType<typeof create>;
    await act(async () => { renderer = create(React.createElement(History,{
      user:{uid:'fixture-owner',getIdToken:async ()=>'fixture-token'},siteId:site,requested,
      registrationFrame:target,frame:target ?? working,layer:null,comparison:{busy:false},iconTop:108,
    })); });
    assert.deepEqual(inspected,expected ? [expected] : []);
    if (!expected) assert.ok(JSON.stringify(renderer.toJSON()).includes('That photo is unavailable on this map'));
    await act(async () => renderer.unmount());
  }
});

test('the preview-only transport still checks the exact original bytes', async () => {
  const {originalChecksum,verifyOriginalBytes}=await import('../lib/studio-photo-history.ts');
  const original=new Blob(['fixture image bytes'],{type:'image/png'});
  const asset={size:original.size,sha256:await originalChecksum(original)};
  assert.equal(await verifyOriginalBytes(asset,original),original);
  await assert.rejects(verifyOriginalBytes(asset,new Blob(['other image bytes'])),/verification failed/);
  await assert.rejects(verifyOriginalBytes({...asset,size:asset.size+1},original),/verification failed/);
});

test('only a flat triangular border reveals the map beneath a registered photo', async () => {
  const {photoFootprint} = await import('../lib/studio-photo-history.ts');
  const width = 128, height = 128;
  function sample(blank: (x: number, y: number) => boolean) {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const grey = blank(x,y) ? 56 : 177;
      data.set([grey, grey, grey, 255], 4 * (y * width + x));
    }
    return photoFootprint({data, width, height} as ImageData);
  }
  const corner = sample((x, y) => x >= 96 + y / 2);
  assert.ok(corner);
  const pts = corner.split(' ').map(p => p.split(',').map(Number));
  assert.equal(pts.length, 5);
  assert.ok(pts[1][0] <= 0.75 && pts[1][0] > 0.70 && pts[1][1] === 0);
  assert.ok(pts[2][0] === 1 && pts[2][1] >= 0.5 && pts[2][1] < 0.55);
  // A compressed edge can interrupt the first row without spoiling the
  // otherwise flat diagonal. Both opposing corners must survive the check.
  const opposite = sample((x, y) => {
    const u = x < 64 ? x : 127 - x;
    const v = x < 64 ? y : 127 - y;
    return u + v < 58 && !(v === 0 && u === 51);
  });
  assert.equal(opposite?.split(' ').length, 6);
  assert.equal(sample((x,y) => x > 90 && y < 50), undefined);
  assert.equal(sample((x,y) => x >= 96 + y / 2 && (x+y)%11 !== 0), undefined);
  assert.equal(sample(() => true), undefined);
});

test('the background switch changes only what is shown: paper, Esri, satellite or the chosen flight', async () => {
  const React = await import('react');
  const {act, create} = await import('react-test-renderer');
  const {compileActualComponent} = await import('./account-ui-renderer.ts');
  const scope = {React,...React,photoViewKey,readPhotoView,flightLabel,ShowImage:()=>null,ImageOff:()=>null,Satellite:()=>null,
    // The viewer below the switch loads photos on its own; keep that request pending.
    ImageryChoice:()=>null,studioPhotos:()=>[],makeMercatorProjector:()=>()=>[0,0],
    window:{sessionStorage:{getItem:()=>null,setItem:()=>{}}},
    fetch:()=>new Promise(()=>{})};
  const History = compileActualComponent('components/design/PhotoHistory.tsx','PhotoHistory',scope);
  const chosen:string[] = [];
  let paper = false;
  function Host() {
    const [isPaper, setPaper] = React.useState(false);
    const [active, setActive] = React.useState('esri');
    paper = isPaper;
    return React.createElement(History,{user:{uid:'fixture-owner',getIdToken:async ()=>'t'},siteId:'fixture',requested:'',
      frame:{},layer:null,iconTop:108,ground:{paper:isPaper,setPaper},
      comparison:{busy:false,sources:['esri','mapbox'],active,choose:async (source:string)=>{chosen.push(source);setActive(source);return true;}}});
  }
  let renderer!:ReturnType<typeof create>;
  await act(async () => { renderer = create(React.createElement(Host)); });
  const buttons = () => renderer.root.findByProps({'aria-label':'Background'}).findAllByType('button');
  const pressed = () => buttons().filter(b => b.props['aria-pressed']).map(b => b.children.join(''));
  const press = async (label:string) => { await act(async () => { buttons().find(b => b.children.join('') === label)!.props.onClick(); }); };
  assert.deepEqual(buttons().map(b => b.children.join('')), ['Paper','Esri','Satellite','Drone']);
  assert.deepEqual(pressed(), ['Esri']);
  await press('Paper'); assert.equal(paper, true); assert.deepEqual(pressed(), ['Paper']);
  await press('Satellite'); assert.equal(paper, false); assert.deepEqual(chosen, ['mapbox']); assert.deepEqual(pressed(), ['Satellite']);
  await press('Paper'); await press('Esri'); assert.deepEqual(pressed(), ['Esri']);
  // No flight chosen yet: Drone opens the picker.
  await press('Paper'); await press('Drone'); assert.equal(paper, false);
  assert.equal(renderer.root.findByProps({'aria-label':'Satellite and drone photos'}).props['aria-expanded'], true);
  await act(async () => renderer.unmount());
});
