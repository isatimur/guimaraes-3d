#!/usr/bin/env node
// Browser check of the Layers panel and the status pill (plain Playwright).
// Ported from braga-3d 2940bc5 (lisboa-3d before it, with the belem-3d
// waits). Needs a running server on the production build: `npx vite preview
// --host 127.0.0.1 --port 4874`, or porto-3d's perf-serve.mjs on dist/
// (brotli, Vercel cache headers, no /api):
//
//   node scripts/check-layers.mjs --url http://127.0.0.1:4874/ [--out output/layers-check] [--size 1440x900] [--lang en]
//   ... --break ring-off    negative control: the ring's switch-off does nothing; step 2b must FAIL
//
// 1. ?layers=light: no request of any optional layer (network log of the
//    page and its workers); pois.json still comes (core).
// 2. For each layer: switch it on in the panel; its files must now be
//    requested (the positive control: a log that sees nothing proves
//    nothing), and it must report loaded, without a reload. The MS
//    buildings switched on while the ring is still off fade in (the fade
//    clock runs without tiles.js).
// 2b. The ring off: its own street lines (tiles-road-*), meshes and trees
//    are hidden, a camera move asks for no ring tile; the core road-primary
//    line keeps its segments and draws by cell. On again brings them back.
//    (Guimarães draws the ring's streets apart from the core's lines, unlike
//    braga-3d, which joins them into road-primary.)
// 3. Reload without ?layers: the choice came back from localStorage.
// 4. Ring tiles that fail (aborted by the test) end in a failed status with
//    a Retry button; Retry with the network back loads them.
// 5. Screenshots: the panel, the pill mid-load (tile replies held back),
//    the pill failed with Retry.
// 6. The two history routes (#quest), in Light on a desktop and in Compact
//    on a phone, open stop 1 with the pill hidden and the panel shut.
// Exit 1 on any failed assertion or console error.
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(`--${k}`) ? args[args.indexOf(`--${k}`) + 1] : d);
const BASE = opt('url', 'http://127.0.0.1:4874/');
const OUT = opt('out', 'output/layers-check');
const [W, H] = opt('size', '1440x900').split('x').map(Number);
const LANG = opt('lang', 'en');
const BREAK = opt('break', '');
const PHONE = W < 600;
mkdirSync(OUT, { recursive: true });

async function loadPlaywright() {
  const c = [process.env.PLAYWRIGHT_CORE, 'playwright-core'].filter(Boolean);
  try {
    c.push(join(execSync('npm root -g', { encoding: 'utf8' }).trim(), '@playwright/cli/node_modules/playwright-core/index.mjs'));
  } catch {
    // no global npm
  }
  for (const p of c) {
    try {
      const m = await import(p.startsWith('/') ? pathToFileURL(p).href : p);
      if (m.chromium || m.default?.chromium) return m.chromium || m.default.chromium;
    } catch {
      // next
    }
  }
  throw new Error('playwright-core not found (set PLAYWRIGHT_CORE)');
}
function chromePath() {
  const cache = join(homedir(), 'Library/Caches/ms-playwright');
  if (!existsSync(cache)) return undefined;
  const dir = readdirSync(cache).filter((d) => d.startsWith('chromium_headless_shell')).sort().pop();
  const sub = dir && readdirSync(join(cache, dir)).find((d) => d.startsWith('chrome-headless-shell'));
  const exe = sub && join(cache, dir, sub, 'chrome-headless-shell');
  return exe && existsSync(exe) ? exe : undefined;
}

// pois.json is core (the search): not a street request. No GTFS feed here.
const PATTERNS = {
  ring: /\/data\/tiles\/|\/tile-worker[-.]/,
  ms: /\/data\/(buildings-ms\.json|tiles-ms\/)/,
  street: /\/data\/(streetscape|squares)\.json/,
  live: /\/(liveair|livebus)[-.]|\/data\/gtfs\//,
};

let failures = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`);
  if (!cond) failures++;
};

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, executablePath: chromePath(), args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: PHONE ? 2 : 1, isMobile: PHONE, hasTouch: PHONE, serviceWorkers: 'block' });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => m.type() === 'error' && !/\/api\//.test(m.location()?.url || '') && errors.push(m.text().slice(0, 200)));
page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
const urls = [];
page.on('request', (r) => urls.push(r.url()));
const hits = (id, from = 0) => urls.slice(from).filter((u) => PATTERNS[id].test(u));
const ready = () => page.waitForFunction(() => window.__braga?.ready === true, null, { timeout: 180000 });
const rowState = (id) => page.evaluate((i) => document.querySelector(`.layer-row[data-layer="${i}"]`)?.dataset.state, id);
const waitRow = (id, states, ms = 90000) => page.waitForFunction(([i, s]) => s.includes(document.querySelector(`.layer-row[data-layer="${i}"]`)?.dataset.state), [id, states], { timeout: ms, polling: 200 });
const frames = (n) => page.evaluate((k) => new Promise((r) => { let i = 0; const f = () => (++i >= k ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
const openPanel = async () => {
  if (await page.evaluate(() => window.__braga.layersUI.isOpen)) return;
  await page.evaluate(() => window.__braga.layersUI.open());
  await page.waitForSelector('#layers.is-open');
  // the panel fades in (style.css .atmo, 0.18 s): a screenshot taken at
  // once shows the page through a half-open panel
  await page.waitForFunction(() => getComputedStyle(document.getElementById('layers')).opacity === '1', null, { timeout: 5000 });
};

// ---- 1. light: nothing optional on the wire
const sep = BASE.includes('?') ? '&' : '?';
await page.goto(`${BASE}${sep}intro=0&lang=${LANG}&layers=light`, { waitUntil: 'domcontentloaded' });
await ready();
await page.waitForTimeout(6000); // the ring would start 20 frames after ready
const sel = await page.evaluate(() => window.__braga.layers.selection);
ok(Object.values(sel).every((v) => !v), `light preset: every layer off (${JSON.stringify(sel)})`);
for (const id of Object.keys(PATTERNS)) ok(hits(id).length === 0, `light: no ${id} request (${hits(id).length})`);
ok(urls.some((u) => /\/data\/pois\.json/.test(u)), 'light: pois.json is still fetched (core: the search)');
// the core road lines draw by grid cell (cell-runs.js) with no layer on
await page.waitForFunction(() => window.__braga.timing?.roadCells != null, null, { timeout: 60000, polling: 200 }).catch(() => {});
{
  const cell = await page.evaluate(() => (window.__braga.roadCells?.() || []).find((c) => c.name === 'road-primary') || null);
  ok(!!cell && cell.whole === false, `light: road-primary is culled by cell (${cell ? `whole ${cell.whole}, ${cell.drawn} of ${cell.total}` : 'no cells'})`);
}

// ---- 2. switch each layer on in the panel: it loads, no reload
await openPanel();
await page.screenshot({ path: `${OUT}/panel-light-${W}x${H}.png` });
const nav0 = await page.evaluate(() => performance.getEntriesByType('navigation').length + ':' + performance.timeOrigin);
// The streamed layers (ring, MS) have no wave until their index is read and
// their first tiles are asked for (`begun`). Their row must not say loaded
// before that, and it is read once the source has begun, its wave has ended
// and the row has settled, all in one poll: a city with many tiles may
// start its next wave a moment later.
const STREAMED = { ring: 'tiles', ms: 'ms' };
const settledRow = (id, ms = 90000) =>
  page
    .waitForFunction(
      ([i, key]) => {
        const st = document.querySelector(`.layer-row[data-layer="${i}"]`)?.dataset.state;
        if (st !== 'ready' && st !== 'failed') return false;
        if (!key) return st;
        const src = window.__braga[key];
        return src && src.begun === true && !src.wave.snapshot().active ? st : false;
      },
      [id, STREAMED[id] || null],
      { timeout: ms, polling: 100 },
    )
    .then((h) => h.jsonValue(), async () => `not settled in ${ms / 1000} s (row ${await rowState(id)})`);
// the row's states, every frame from the switch-on until the source has begun
const earlyStates = (id) =>
  page.evaluate(
    ([i, key]) =>
      new Promise((res) => {
        const seen = new Set();
        const t0 = performance.now();
        const f = () => {
          const src = window.__braga[key];
          seen.add(document.querySelector(`.layer-row[data-layer="${i}"]`)?.dataset.state);
          if (src?.begun === true || src?.wave.snapshot().active || performance.now() - t0 > 60000) res([...seen]);
          else requestAnimationFrame(f);
        };
        requestAnimationFrame(f);
      }),
    [id, STREAMED[id]],
  );
for (const id of ['street', 'live', 'ms', 'ring']) {
  const from = urls.length;
  await openPanel();
  const early = STREAMED[id] ? earlyStates(id) : null;
  await page.click(`.layer-switch[data-layer="${id}"]`);
  if (early) {
    const seen = await early;
    ok(!seen.includes('ready'), `${id} on: the row does not say loaded before its first tiles are asked for (${seen.join(' -> ')})`);
  }
  const st = await settledRow(id);
  ok(hits(id, from).length > 0, `${id} on: its files are requested now (${hits(id, from).length}, e.g. ${(hits(id, from)[0] || '').replace(/^https?:\/\/[^/]+/, '')})`);
  ok(st === 'ready', `${id} on: panel says loaded (state ${st})`);
  if (id === 'ms') {
    // Braga: the ring is still off (no tiles.js), so main.js runs the fade
    // clock the MS buildings read; without it they never fade in
    const a = await page.evaluate(() => ({ clock: window.__braga.buildingClock(), tiles: !!window.__braga.tiles, core: window.__braga.msStats.coreTiles }));
    await frames(30);
    const b = await page.evaluate(() => window.__braga.buildingClock());
    ok(!a.tiles && a.core > 0 && b > a.clock, `ms on with the ring off: ${a.core} core blocks, the fade clock runs (${a.clock.toFixed(2)} -> ${b.toFixed(2)} s)`);
  }
}
const nav1 = await page.evaluate(() => performance.getEntriesByType('navigation').length + ':' + performance.timeOrigin);
ok(nav0 === nav1, 'no page reload while switching layers');
await page.screenshot({ path: `${OUT}/panel-full-${W}x${H}.png` });
// sizes: no text under 12 px in the panel or the pill; on touch every
// control of the panel is at least 44 px tall
{
  const m = await page.evaluate(() => {
    const els = [...document.querySelectorAll('#layers *, #load-status *')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
    const small = els.map((e) => [e.className || e.tagName, parseFloat(getComputedStyle(e).fontSize)]).filter(([, f]) => f < 12);
    const ctl = [...document.querySelectorAll('#layers .atmo-close, #layers .atmo-opt, #layers .layer-label')].map((e) => Math.round(e.getBoundingClientRect().height));
    return { small, minCtl: Math.min(...ctl), n: ctl.length };
  });
  ok(m.small.length === 0, `no text under 12 px in the panel and the pill (${m.small.map((x) => x.join(' ')).join(', ') || 'none'})`);
  if (PHONE) ok(m.minCtl >= 44, `phone: every panel control is 44 px or more (smallest ${m.minCtl} px of ${m.n})`);
}

// ---- 2b. the ring off: its own lines, meshes and trees go with it, and it
// asks for nothing more. Guimarães' tiles.js draws the ring's streets and
// rivers as lines of their own (tiles-road-*) inside the ring's group and
// never changes the core's road-primary line (braga-3d joins them into it;
// there "off" must restore the core-only line). So here: the core line keeps
// its segments and its cells in every state; the ring lines are drawn only
// while the ring is on. The ring's trees live in nature.js (stream trees).
{
  const ringState = () =>
    page.evaluate(() => {
      const P = window.__braga;
      const shown = (o) => {
        for (let n = o; n; n = n.parent) if (!n.visible) return false;
        return true;
      };
      let lines = 0;
      let meshes = 0;
      P.scene.getObjectByName('tiles')?.traverse((o) => {
        if (!shown(o)) return;
        if (/^tiles-road-/.test(o.name)) lines++;
        else if (o.isMesh) meshes++;
      });
      const prim = P.scene.getObjectByName('road-primary');
      const cell = (P.roadCells?.() || []).find((c) => c.name === 'road-primary');
      return { lines, meshes, primary: prim?.geometry.attributes.instanceStart?.count ?? null, core: P.roadSegments.primary ?? null, cell: cell ? { whole: cell.whole, drawn: cell.drawn, total: cell.total } : null, trees: P.nature?.stream ?? 0 };
    });
  const until = (fn, ms = 30000) =>
    page.waitForFunction(fn, null, { timeout: ms, polling: 200 }).then(() => true, () => false);
  const linesShown = () =>
    until(() => {
      let n = 0;
      window.__braga.scene.getObjectByName('tiles')?.traverse((o) => {
        if (/^tiles-road-/.test(o.name) && o.visible && o.parent?.visible) n++;
      });
      return n > 0;
    });
  const treesBack = () => until(() => (window.__braga.nature?.stream ?? 0) > 0);
  // the road cells are sorted in idle slots after ready (main.js): read them once done
  await until(() => window.__braga.timing?.roadCells != null);
  // a view from over the core's south edge onto the ring south of it, high
  // enough that the ring is in reach on a phone too (the phone's start view
  // is a close-up of the castle). North is -z.
  await page.evaluate(async () => {
    const P = window.__braga;
    const V = P.camera.position.constructor;
    const q = P.project(41.395, -8.29);
    const k = P.projection.metresPerUnit;
    const gy = P.heightAt(q.x, q.z);
    P.rig.flyTo(new V(q.x, gy + 1300 / k, q.z - 1500 / k), new V(q.x, gy, q.z), 0.4);
    await new Promise((r) => setTimeout(r, 1000));
  });
  await linesShown();
  await treesBack();
  const on1 = await ringState();
  const ringShot = async (name) => {
    await page.evaluate(() => window.__braga.layersUI.close());
    await frames(10);
    await page.screenshot({ path: `${OUT}/ring-${name}-${W}x${H}.png` });
  };
  await ringShot('on1');
  // the positive control: with the ring on, its lines and meshes are drawn
  ok(on1.lines > 0 && on1.meshes > 0, `ring on: the ring draws its own street lines and meshes (${on1.lines} lines, ${on1.meshes} meshes, ${on1.trees} trees)`);
  ok(on1.core > 0 && on1.primary === on1.core, `ring on: the core road-primary keeps its own segments (${on1.primary}, core ${on1.core})`);
  if (BREAK === 'ring-off') {
    // negative control: a switch-off that does nothing (the check must fail)
    await page.evaluate(() => {
      window.__braga.tiles.setEnabled = () => {};
    });
    console.log('NOTE  --break ring-off: tiles.setEnabled is a no-op; the ring-off assertions below must FAIL');
  }
  await openPanel();
  await page.click('.layer-switch[data-layer="ring"]');
  await frames(3);
  const off = await ringState();
  await ringShot('off');
  ok(off.lines === 0 && off.meshes === 0, `ring off: no ring line or mesh is drawn (${off.lines} lines, ${off.meshes} meshes)`);
  ok(off.primary === off.core, `ring off: the core road-primary is unchanged (${off.primary} segments, core ${off.core})`);
  if (off.cell) ok(off.cell.whole === false, `ring off: road-primary is culled by cell (whole ${off.cell.whole}, ${off.cell.drawn} of ${off.cell.total})`);
  else ok(false, 'ring off: road-primary has grid cells (cell-runs.js)');
  if (on1.trees > 0) ok(off.trees === 0, `ring off: the ring's trees go (${on1.trees} -> ${off.trees})`);
  else console.log('n/a   ring on: no ring trees in this view');
  // off: a camera move toward unseen ring tiles asks for none
  {
    const from = urls.length;
    await page.evaluate(() => window.__braga.layersUI.close());
    await page.evaluate(async () => {
      const P = window.__braga;
      const V = P.camera.position.constructor;
      const q = P.project(41.52, -8.4);
      const k = P.projection.metresPerUnit;
      const gy = P.heightAt(q.x, q.z);
      // back to this view afterwards
      P.__ringView = [P.camera.position.clone(), P.rig.controls.target.clone()];
      P.rig.flyTo(new V(q.x + 300 / k, gy + 900 / k, q.z + 600 / k), new V(q.x, gy, q.z), 0.4);
      await new Promise((r) => setTimeout(r, 4000));
    });
    ok(hits('ring', from).length === 0, `ring off: a camera move over the ring asks for no ring tile (${hits('ring', from).length})`);
    await page.evaluate(async () => {
      const P = window.__braga;
      P.rig.flyTo(P.__ringView[0], P.__ringView[1], 0.4);
      await new Promise((r) => setTimeout(r, 1500));
    });
  }
  await openPanel();
  await page.click('.layer-switch[data-layer="ring"]');
  await waitRow('ring', ['ready', 'failed']).catch(() => {});
  const back2 = await linesShown();
  const trees2 = on1.trees > 0 ? await treesBack() : true;
  const on2 = await ringState();
  await ringShot('on2');
  ok(back2 && on2.lines > 0 && on2.meshes > 0, `ring on again: its lines and meshes are drawn again (${on2.lines} lines, ${on2.meshes} meshes)`);
  ok(on2.primary === on2.core && on2.cell?.whole === false, `ring on again: the core road-primary is unchanged and culled by cell (${on2.primary}, whole ${on2.cell?.whole})`);
  if (on1.trees > 0) ok(trees2 && on2.trees > 0, `ring on again: the ring's trees come back (${on2.trees})`);
}

// a layer switched off again: hidden, and no more of its requests
{
  await openPanel();
  await page.click('.layer-switch[data-layer="street"]');
  const vis = await page.evaluate(() => window.__braga.life.street.object.visible);
  ok(vis === false, 'street off again: hidden at once');
}

// ---- 3. the choice persists (localStorage), without ?layers
const savedSel = await page.evaluate(() => window.__braga.layers.selection);
await page.goto(`${BASE}${sep}intro=0&lang=${LANG}`, { waitUntil: 'domcontentloaded' });
await ready();
// a small streamed radius (the governor's own knob), so a camera move
// below reaches tiles that are not loaded yet
await page.waitForFunction(() => !!window.__braga.tiles, null, { timeout: 30000 });
await page.evaluate(() => window.__braga.tiles.setBudgetScale(0.25));
const back = await page.evaluate(() => ({ sel: window.__braga.layers.selection, src: window.__braga.layers.source }));
ok(back.src === 'saved' && JSON.stringify(back.sel) === JSON.stringify(savedSel), `choice restored from localStorage (${back.src}: ${JSON.stringify(back.sel)})`);

// ---- 4 and 5. a camera move: the pill counts the area; failures and retry
{
  // hold tile replies back so the pill can be seen mid-load, and fail some.
  // Each reply a little later than the one before: replies held for the
  // same time land together, and small tiles (braga-3d's ring tiles are 1 to
  // 9 KB) are built within one tick of the pill (250 ms), which then goes
  // from "0 of n" straight to "loaded" (true, but nothing to count)
  let mode = 'slow';
  let held = 0;
  await ctx.route(/\/data\/tiles\/\d+_\d+\.json/, async (route) => {
    if (mode === 'fail') return route.abort('failed');
    await new Promise((r) => setTimeout(r, 900 + 400 * (held++ % 8)));
    return route.continue();
  });
  const fly = (lat, lon) =>
    page.evaluate(
      async ([la, lo]) => {
        const P = window.__braga;
        const V = P.camera.position.constructor;
        const q = P.project(la, lo);
        const k = P.projection.metresPerUnit;
        const gy = P.heightAt(q.x, q.z);
        const f0 = P.flights;
        P.rig.flyTo(new V(q.x + 300 / k, gy + 900 / k, q.z + 600 / k), new V(q.x, gy, q.z), 0.4);
        const t0 = performance.now();
        while (P.flights === f0 && performance.now() - t0 < 8000) await new Promise((r) => setTimeout(r, 50));
      },
      [lat, lon],
    );
  await page.evaluate(() => window.__braga.layersUI.close());
  await page.evaluate(() => window.__braga.tiles?.idle(60000));
  await fly(41.52, -8.18); // north-east of the core, in the ring: tiles not yet seen
  // the pill, read in the page at each of its ticks: counting this area
  const saw = await page
    .waitForFunction(() => { const s = window.__braga.layersUI.status; return s.state === 'loading' && s.id === 'area' && s.done > 0 ? s : false; }, null, { timeout: 15000, polling: 100 })
    .then((h) => h.jsonValue(), () => null);
  ok(!!saw, `camera move: the pill counts this area (${saw?.text})`);
  if (saw) await page.screenshot({ path: `${OUT}/status-midload-${W}x${H}.png` });
  const live = await page.evaluate(() => {
    const el = document.getElementById('load-status-live');
    return { polite: el?.getAttribute('aria-live'), role: el?.getAttribute('role'), text: el?.textContent, inPill: !!el?.closest('#load-status') };
  });
  ok(live.polite === 'polite' && live.role === 'status' && !live.inPill, `a polite live region outside the pill (says "${live.text}")`);
  // prefers-reduced-motion: the loading dot stops pulsing
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const anim = await page.evaluate(() => {
    const pill = document.getElementById('load-status');
    const prev = pill.dataset.state;
    pill.dataset.state = 'loading'; // the pulsing state, for the style check only
    const a = getComputedStyle(pill.querySelector('.ls-dot')).animationName;
    pill.dataset.state = prev;
    return a;
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  ok(anim === 'none', `reduced motion: no pulse on the loading dot (animation ${anim})`);
  await page.waitForFunction(() => window.__braga.layersUI.status.state !== 'loading', null, { timeout: 120000, polling: 200 });
  const after = await page.evaluate(() => window.__braga.layersUI.status);
  ok(after.state === 'done' || after.state === 'idle', `the wave ends: ${after.state} "${after.text}"`);

  // failures: every ring tile request aborts; three tries, then failed + Retry
  mode = 'fail';
  const err0 = await page.evaluate(() => window.__braga.tiles.stats.errors);
  await fly(41.37, -8.4); // south-west of the core, in the ring
  let failedState = null;
  try {
    await page.waitForFunction(() => window.__braga.layersUI.status.state === 'failed', null, { timeout: 90000, polling: 250 });
    failedState = await page.evaluate(() => window.__braga.layersUI.status);
  } catch {
    // reported below
  }
  const err1 = await page.evaluate(() => window.__braga.tiles.stats.errors);
  ok(err1 > err0, `the aborts reached the tile loader (errors ${err0} -> ${err1})`);
  ok(failedState?.state === 'failed', `failed tiles: the pill says so (${failedState?.text})`);
  const retryShown = await page.evaluate(() => !document.querySelector('#load-status .ls-retry').hidden);
  ok(retryShown, 'a Retry button shows');
  if (failedState) await page.screenshot({ path: `${OUT}/status-failed-${W}x${H}.png` });
  // the touch targets: a finger needs 44 px (Retry and Layers in the pill)
  if (PHONE) {
    const box = await page.evaluate(() => {
      const r = (s) => document.querySelector(s).getBoundingClientRect();
      const tx = document.querySelector('#load-status .ls-text');
      return { pill: Math.round(r('#load-status').height), retry: Math.round(r('#load-status .ls-retry').height), open: Math.round(r('#load-status .ls-open').height), clipped: tx.scrollHeight > tx.clientHeight + 1 || tx.scrollWidth > tx.clientWidth + 1, right: Math.round(r('#load-status').right), vw: innerWidth };
    });
    ok(box.pill >= 44 && box.retry >= 44 && box.open >= 44, `phone: the pill is ${box.pill} px tall, Retry ${box.retry} px, Layers ${box.open} px`);
    ok(!box.clipped && box.right <= box.vw, `phone: the failed line shows whole, count included (clipped ${box.clipped}, right edge ${box.right} of ${box.vw})`);
  }
  // the network comes back. The pill says "failed" as soon as one tile has
  // given up, while others of this move may still be between two tries (the
  // count grows); a request that failed just before can come back after the
  // press. So: Retry is pressed once the pill says failed with its button
  // shown and no tile request is in flight (the visitor's moment to press it)
  mode = 'slow';
  await page
    .waitForFunction(() => { const P = window.__braga; return P.layersUI.status.state === 'failed' && !document.querySelector('#load-status .ls-retry').hidden && ![...P.tiles.tiles.values()].some((T) => T.loading); }, null, { timeout: 90000, polling: 100 })
    .catch(() => {});
  // keyboard: Retry is reachable with Tab and works with Enter
  await page.focus('#load-status .ls-retry');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__braga.layersUI.status.state !== 'failed', null, { timeout: 30000, polling: 200 });
  await page.waitForFunction(() => window.__braga.layersUI.status.state !== 'loading', null, { timeout: 120000, polling: 200 });
  const stuck = await page.evaluate(() => window.__braga.tiles.stats.stuck);
  ok(stuck === 0, `Retry with the network back: no tile left failed (${stuck})`);
  await ctx.unroute(/\/data\/tiles\/\d+_\d+\.json/);
}

// no layout shift: the pill is fixed
const pos = await page.evaluate(() => getComputedStyle(document.getElementById('load-status')).position);
ok(pos === 'fixed', 'the pill is position: fixed (no layout shift)');

// ---- 6. the two history routes, in Light and in Compact; the pill stays
// out of them. The stops and find-on-map candidates are landmarks (core).
{
  // a phone starts in Compact (class S); the desktop run takes Light
  const preset0 = PHONE ? 'compact' : 'light';
  const ROUTES = [['from-the-castle-to-the-squares', preset0], ['the-wall-and-beyond', preset0]];
  for (const [route, preset] of ROUTES) {
    await page.goto(`${BASE}${sep}intro=0&lang=${LANG}&layers=${preset}#quest=${route}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__braga?.ready && window.__braga.quest?.active && document.querySelector('.quest-card .quest-btn.is-primary'), null, { timeout: 180000 });
    // a fresh visit: the intro's «Start» opens stop 1
    await page.click('.quest-card .quest-btn.is-primary');
    const atStop = await page
      .waitForFunction(() => window.__braga.quest.state.screen === 'stop' && window.__braga.quest.state.stop === 0, null, { timeout: 30000, polling: 200 })
      .then(() => true, () => false);
    // a mode's pill and panel: read after a few pill ticks
    await page.waitForTimeout(1000);
    const q = await page.evaluate(() => {
      const P = window.__braga;
      P.layersUI.open(); // refused while a route runs
      const pill = document.getElementById('load-status');
      return { preset: P.layers.preset, pill: getComputedStyle(pill).display, panel: P.layersUI.isOpen, card: !!document.querySelector('.quest-card'), tiles: !!P.tiles, ms: !!P.ms, street: !!P.life?.street, id: P.quest.state.id };
    });
    const want = preset === 'light' ? !q.tiles && !q.ms && !q.street : !q.tiles && q.ms && q.street;
    ok(q.preset === preset && want, `${route} in ${preset}: the layers of the preset only (ring ${q.tiles}, ms ${q.ms}, street ${q.street})`);
    ok(q.card && atStop, `${route} in ${preset}: the route card opens stop 1 (${q.id})`);
    ok(q.pill === 'none' && !q.panel, `${route}: the pill is hidden (${q.pill}) and the panel does not open (${q.panel})`);
    await page.screenshot({ path: `${OUT}/route-stop1-${route}-${preset}-${W}x${H}.png` });
  }
}

ok(errors.length === 0, `no console errors (${errors.length})${errors.length ? `: ${errors.join(' | ')}` : ''}`);
await browser.close();
console.log(failures ? `\ncheck-layers: ${failures} FAILED` : '\ncheck-layers: OK');
process.exit(failures ? 1 : 0);
