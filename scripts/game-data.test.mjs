// data/game.json: six shards over real places of this repo, with pt-PT and en text.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const game = read('data/game.json');
const landmarks = new Map(read('data/landmarks.json').map((l) => [l.id, l]));
const pois = new Map(read('data/pois.json').pois.map((p) => [p.id, p]));

test('six shards, each over a landmark or a named POI of the repo data', () => {
  assert.equal(game.shards.length, 6);
  assert.equal(new Set(game.shards.map((s) => s.id)).size, 6);
  for (const s of game.shards) {
    if (s.landmark_id) assert.ok(landmarks.has(s.landmark_id), `${s.id}: landmark ${s.landmark_id}`);
    else {
      const p = pois.get(s.poi);
      assert.ok(p, `${s.id}: poi ${s.poi}`);
      assert.equal(p.name, s.name_pt, `${s.id}: the POI name`);
      assert.equal(p.lat, s.lat);
      assert.equal(p.lon, s.lon);
    }
  }
  assert.ok(landmarks.has(game.start_landmark));
});

test('at least one shard is a pastelaria or café from pois.json', () => {
  const places = game.shards.filter((s) => s.poi);
  assert.ok(places.length >= 1);
  for (const s of places) assert.match(pois.get(s.poi).kind, /^(cafe|bakery|pastry)$/);
});

test('every shard has a short name and clue in pt and en', () => {
  for (const s of game.shards) {
    for (const k of ['name_pt', 'name_en', 'clue_pt', 'clue_en']) {
      assert.ok(typeof s[k] === 'string' && s[k].length > 3, `${s.id}.${k}`);
    }
    assert.ok(s.clue_pt.length <= 100 && s.clue_en.length <= 100, `${s.id}: clue length`);
  }
  assert.ok(game.shards.some((s) => s.clue_pt.includes('Pastelaria')));
});
