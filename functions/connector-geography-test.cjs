const assert = require('node:assert/strict');
const test = require('node:test');
const { geographicPath, geographicPoint, longitudeOnFrame } = require('./lib/functions/src/connector/geography.js');

test('positions keep their original precision away from the seam and use the closest copy at it', () => {
  const ordinary = [0.0000000001,-0.0000000001];
  assert.deepEqual(geographicPoint(ordinary), ordinary);
  assert.equal(longitudeOnFrame(-179.5,179.75), 180.5);
  assert.equal(longitudeOnFrame(179.5,-179.75), -180.5);
  assert.throws(() => geographicPoint([10,86]), /drawing coordinates/);
});

test('one route may cross several times or meet the date line exactly at a vertex', () => {
  const route = [[179,1],[180,2],[181,3],[179,5]];
  const copy = structuredClone(route);
  const out = geographicPath(route,false);
  assert.deepEqual(out, {type:'MultiLineString',coordinates:[
    [[179,1],[180,2]], [[-180,2],[-179,3],[-180,4]], [[180,4],[179,5]],
  ]});
  assert.deepEqual(route, copy);
  assert.deepEqual(geographicPath([[180,1],[181,1]],false), {type:'LineString', coordinates:[[-180,1],[-179,1]]});
});

test('the split keeps disconnected parts of a concave boundary and preserves total area', () => {
  const ring = [[179,0],[181,0],[181,1],[179.5,1],[179.5,2],[181,2],[181,3],[179,3]];
  const copy = structuredClone(ring);
  const out = geographicPath(ring,true);
  assert.equal(out.type,'MultiPolygon');
  assert.equal(out.coordinates.length,3);
  const area = out.coordinates.reduce((sum,[edge])=>{
    assert.deepEqual(edge[0],edge.at(-1));
    return sum + edge.slice(1).reduce((a,[x,y],i)=> a+(edge[i][0]*y-x*edge[i][1])/2,0);
  },0);
  assert.equal(area,4.5);
  assert.deepEqual(ring,copy);
});
