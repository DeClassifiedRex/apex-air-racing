import test from 'node:test';
import assert from 'node:assert/strict';
import { COURSES } from '../src/data';
import { loadTerrain, terrainBytes } from '../src/terrain';

test('an evicted request cannot invalidate a newer load of the same course', async t => {
  const [a, b, c, d] = COURSES;
  let rejectOld!: (error: Error) => void;
  const old = new Promise<Response>((_, reject) => { rejectOld = reject; });
  let calls = 0;
  let unavailable = false;
  t.mock.method(globalThis, 'fetch', async () => {
    calls++;
    if (calls === 1) return old;
    if (unavailable) return new Response(null, { status: 503 });
    return new Response(new ArrayBuffer(terrainBytes));
  });

  const failed = assert.rejects(loadTerrain(a), /Dropped/);
  await Promise.all([loadTerrain(b), loadTerrain(c), loadTerrain(d)]);
  const newer = loadTerrain(a);
  assert.ok(loadTerrain(a) === newer);
  rejectOld(new Error('Dropped'));
  await failed;
  assert.ok(loadTerrain(a) === newer);
  await newer;
  assert.equal(calls, 5);

  // B was evicted when A returned. Its current failure must still allow a retry.
  unavailable = true;
  await assert.rejects(loadTerrain(b), /Terrain unavailable/);
  unavailable = false;
  await loadTerrain(b);
  assert.equal(calls, 7);
});
