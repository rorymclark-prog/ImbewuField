const assert = require('node:assert/strict');
const test = require('node:test');
const sharp = require('sharp');
const { landscape } = require('./lib/functions/src/connector/landscape.js');
const { AttachmentPreview } = require('./lib/functions/src/connector/attachment-preview.js');
const frame = { centerLng: 0, centerLat: 0, zoom: 18, imgW: 600, imgH: 400, mPerPx: 0.25 };
function tile({ window: [x,y,right,bottom] }, value = 1100) {
  assert.ok(x >= 0 && y >= 0 && right <= 12000 && bottom <= 12000 && x < right && y < bottom);
  return new Uint16Array((right-x)*(bottom-y)*3).fill(value);
}

test('the satellite crop spans both hemispheres and four tiles without reflecting or dropping a quadrant', async () => {
  const seen = new Set();
  const preview = await landscape({...frame, notes:'private'},'new', async (part, signal) => {
    assert.ok(signal instanceof AbortSignal);
    assert.deepEqual(Object.keys(part).sort(), ['south','west','window']);
    seen.add([part.west, part.south].join());
    return tile(part, 300 + 500 * (part.west + 1) - 1300 * part.south);
  });
  assert.deepEqual(seen, new Set(['-1,0','0,0','-1,-1','0,-1']));
  assert.ok(preview instanceof AttachmentPreview);
  assert.equal(preview.details.coverageFraction, 1);
  assert.equal(preview.details.frame.notes, undefined);
  assert.match(preview.details.attribution, /Copernicus/);
  assert.equal(preview.details.year, 2021);
  const { data, info } = await sharp(Buffer.from(preview.data,'base64')).raw().toBuffer({ resolveWithObject:true });
  assert.deepEqual([info.width, info.height], [768,700]);
  const sample = (x,y) => data[(y*info.width+x)*3];
  assert.ok(sample(90,90) < sample(660,90) && sample(660,90) < sample(90,460) && sample(90,460) < sample(660,460));
  assert.match(preview.details.marker,/box/);
  let yellow = 0;
  for (let i=0; i<768*576*3; i+=3)
    if(data[i]>200 && data[i+1]>180 && data[i+2]<165) yellow++;
  assert.ok(yellow > 30);
});

test('date line wrap and incomplete coverage preserve the original frame and identify missing data', async () => {
  for (const centerLng of [-180,180]) {
    const cols = new Set();
    const result = await landscape({...frame,centerLng}, 'new', async part => {
      cols.add(part.west);
      return part.south === -1 ? tile(part) : null;
    });
    assert.deepEqual(cols,new Set([179,-180]));
    assert.equal(result.details.coverageFraction, 0.5);
    assert.ok(result.details.imageWindow.west > result.details.imageWindow.east);
    assert.equal(result.details.frame.centerLng,centerLng);
  }
});

test('a provider error, empty block or missing centre cannot stand in for the actual site', async () => {
  for (const read of [async () => { throw Error('timeout'); }, async p=>tile(p,0),
    async p=>p.south===-1 && p.west===0 ? null : tile(p), async ()=>new Uint16Array(3)]) {
    const result = await landscape(frame,'new',read);
    assert.equal(result.status,'unavailable');
    assert.equal(result.data,undefined);
  }
  await assert.rejects(landscape({...frame,centerLat:89},'new'), /location/);
});
