// Street network (road-network.js: the OSM ways with their heights,
// bridges and tunnels), in layers:
//   - the street surface: one ribbon per way at its real width (from the
//     class and `lanes`: a motorway carriageway 10.8 m, a primary street
//     7.8 m, a residential lane 5.7 m), coloured by the OSM `surface`
//     (asphalt, Braga's granite setts, paving stones, gravel ...). On a
//     bridge it is the deck, on the approach ramps it rises to it, inside a
//     tunnel it is not drawn;
//   - bridges: the deck's edge, parapets (railings on footbridges), piers
//     down to the ground, abutments; tunnel portals with a dark mouth;
//   - close range only: a procedural asphalt surface (mottling, patch
//     repairs, tyre wear, a worn centre), lane markings (dashed centre lines
//     on two-way roads, lane lines and edge lines on the motorways),
//     sidewalks in the centre, filleted kerbs at the junctions and a kerb
//     ramp at each crossing, painted/planted medians on the wide ways,
//     signal poles at the busiest junctions, the islands of the roundabouts;
//   - calçada portuguesa (streetscape.js calcadaMaterial): the pedestrian
//     streets of the centre and the sidewalks are white limestone and black
//     basalt cobbles, in the same meshes (no extra draw): a per-vertex
//     pattern attribute picks waves, a diagonal net, a border band or
//     plain stone; 0 keeps the vertex colour;
//   - a LineSegments2 at a constant pixel width on top: the glowing line
//     that keeps the network readable from far away, where a ribbon a few
//     metres wide is thinner than a pixel. It runs on the decks; over a
//     tunnel it is a faint dashed hint (Legend toggle).
import * as THREE from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { createCellCuller } from './cell-runs.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { S } from './geo.js';
import { buildNetwork, surfaceOf } from './road-network.js';
import { bridgeGeometry, portalGeometry, busStopGeometry, trafficLightGeometry, quad as embankmentQuad } from './road-structures.js';
import { language } from './i18n.js';
import { calcadaMaterial, calcadaPatternOf, CALCADA } from './streetscape.js';

// Order is draw order (later draws on top). metres: fallback width; px: the
// line's CSS pixel width (the floor); surface: ribbon tone of the colour.
export const STYLE = {
  water: { color: 0x6fb2dd, metres: 8, px: 1.5, opacity: 0.7, surface: 0.55 },
  minor: { color: 0xc9a47a, metres: 3, px: 0.75, opacity: 0.3, surface: 0.55 },
  rail: { color: 0xa3a3a3, metres: 2.5, px: 1.2, opacity: 0.65, dashed: true, surface: 0.4 },
  secondary: { color: 0xe0a45e, metres: 5, px: 1.2, opacity: 0.62, surface: 0.55 },
  primary: { color: 0xf3bb68, metres: 8, px: 1.7, opacity: 0.88, glow: true, surface: 0.55 },
};

// street surfaces (sRGB) by kind: the streamed tiles (tiles.js) use these
export const SURFACE = { primary: 0x5b5753, secondary: 0x66615a, minor: 0x777066, rail: 0x5f574e, water: 0x2a4652 };

export const LIFT = 0.35; // line: world units (1.4 m) above the road surface
export const RIBBON_LIFT = 0.12; // ribbon: 0.5 m
export const MAX_SEG = 6; // subdivide longer segments so they follow the terrain

const CONCRETE = 0xbab5ab;
const PIER = 0xa39e94;
const GRANITE = 0x978d7f;
const PORTAL = 0xb3aea4;
const EARTH = 0x5d6b3f;
// the bridge and portal colours, for the streamed tiles (src/tiles.js)
export const STRUCTURE_COLORS = { concrete: CONCRETE, pier: PIER, granite: GRANITE, portal: PORTAL, earth: EARTH };
const MARK = 0xe9e7e0;
const SIDEWALK = 0x9f998f;
const ISLAND = 0x5b7a3c;
const KERB = 0xc4c0b8;
export const SIDEWALK_R = 470; // world units (1.9 km) around the centre
// the streets with sidewalks, and a sidewalk's width in metres (streetscape.js
// walks people on them)
export const WALKED = new Set(['primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'primary_link', 'secondary_link', 'tertiary_link']);
export const sidewalkM = (hw) => (hw === 'residential' || hw === 'living_street' ? 1.6 : 2.4);
const ARCH = /Ponte (Romana|do Prado|de Prado|do Bico|Velha|Medieval|de São Claúdio)/i;

const lin = (hex) => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};
// pat: also a calçada pattern per vertex (aPat: pattern, metres across the
// strip from its middle, half width in metres); `cur` is the pattern of the
// strips being added. road: an asphalt lane reference per vertex (aRoad:
// lateral metres from the centre line, half width metres, lane width metres,
// wear 0..1); `cur` is unused.
const newT = (pat = false, road = false) => ({ pos: [], nor: [], col: [], idx: [], wall: null, pat: pat ? [] : null, road: road ? [] : null, cur: 0 });
function geometryOf(T) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(T.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(T.nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(T.col, 3));
  if (T.pat) g.setAttribute('aPat', new THREE.Float32BufferAttribute(T.pat, 3));
  if (T.road) g.setAttribute('aRoad', new THREE.Float32BufferAttribute(T.road, 4));
  g.setIndex(T.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(T.idx, 1) : new THREE.Uint16BufferAttribute(T.idx, 1));
  g.computeBoundingSphere();
  return g;
}

// Asphalt: a procedural close-range treatment over the vertex colour —
// fine mottling, broad patch repairs with a darker seam, faded tyre wear
// along the wheel tracks (two ruts per lane), a lighter worn centre and a
// little grime by the kerb. aRoad: lateral m, half width m, lane width m,
// wear (0 keeps the vertex colour). Like calçada, it fades to the plain
// colour once a pixel is wider than a few centimetres.
const ASPHALT_GLSL = /* glsl */ `
float aHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float aNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(aHash(i), aHash(i + vec2(1.0, 0.0)), f.x), mix(aHash(i + vec2(0.0, 1.0)), aHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float aFbm(vec2 p) { return aNoise(p) * 0.6 + aNoise(p * 2.03 + 11.3) * 0.3 + aNoise(p * 4.11 + 5.7) * 0.1; }
vec3 asphalt(vec2 w, vec4 r) {
  float px = max(length(fwidth(w)), 1e-4);
#ifndef ASPHALT_LITE
  float k = 1.0 - smoothstep(0.09, 0.55, px);
#endif
  float lat = r.x;
  float hw = max(r.y, 0.5);
  float lw = max(r.z, 1.2);
  float tint = mix(0.84, 1.15, aFbm(w * 0.9));
  float p = aNoise(w * 0.11 + 13.7);
  float seam = smoothstep(0.46, 0.5, p) * (1.0 - smoothstep(0.5, 0.54, p));
  float rep = smoothstep(0.5, 0.62, p) * 0.16 + seam * 0.28;
  float a = abs(lat);
  float lc = lw * (floor(a / lw) + 0.5);
  float rut = min(abs(a - (lc - 0.85)), abs(a - (lc + 0.85)));
  float track = 1.0 - smoothstep(0.08, 0.5, rut);
  float laneMid = 1.0 - smoothstep(0.15, 0.7, abs(a - lc));
  float centre = 1.0 - smoothstep(0.25, 1.15, a);
  float grime = smoothstep(hw - 0.7, hw, a) * 0.12;
  float f = tint * (1.0 + 0.1 * centre + 0.05 * laneMid) * (1.0 - 0.2 * track) - rep - grime;
  return vec3(clamp(f, 0.66, 1.3));
}`;

export function asphaltMaterial({ polygonOffsetUnits = -3, roughness = 0.96, lite = false } = {}) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits });
  mat.customProgramCacheKey = () => `asphalt:${lite ? 1 : 0}`;
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aRoad;\nvarying vec4 vRoad;\nvarying vec2 vAspW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoad = aRoad;\nvAspW = (modelMatrix * vec4(position, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${lite ? '#define ASPHALT_LITE\n' : ''}varying vec4 vRoad;\nvarying vec2 vAspW;\n${ASPHALT_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nif (vRoad.w > 0.01) diffuseColor.rgb *= mix(vec3(1.0), asphalt(vAspW * ${(1 / S).toFixed(1)}, vRoad), vRoad.w);`);
  };
  return mat;
}

// A flat strip along points i0..i1 of the network, offset `off` (world,
// left of travel positive) with half width h, at height Y + lift. One quad
// per segment, lengthened by `ext` at both ends so consecutive quads overlap
// at the joints (opaque, so overlaps do not show). Skips hidden points.
// `rd`: { laneM, wear } fills the asphalt lane reference when T.road.
function strip(T, net, i0, i1, off, h, lift, col, ext = h, rd = null) {
  const { X, Z, HID } = net;
  for (let i = i0; i < i1; i++) {
    if (HID[i] && HID[i + 1]) continue;
    const ax = X[i];
    const az = Z[i];
    const bx = X[i + 1];
    const bz = Z[i + 1];
    let dx = bx - ax;
    let dz = bz - az;
    const L = Math.hypot(dx, dz);
    if (L < 1e-5) continue;
    dx /= L;
    dz /= L;
    const lx = dz; // left of travel (x east, z south)
    const lz = -dx;
    const e = Math.min(ext, L);
    // each edge on the surface: level with the way, or up the hillside
    const sy = net.surfaceY;
    const c = [
      [ax - dx * e + lx * (off + h), sy(i, off + h) + lift, az - dz * e + lz * (off + h)],
      [ax - dx * e + lx * (off - h), sy(i, off - h) + lift, az - dz * e + lz * (off - h)],
      [bx + dx * e + lx * (off - h), sy(i + 1, off - h) + lift, bz + dz * e + lz * (off - h)],
      [bx + dx * e + lx * (off + h), sy(i + 1, off + h) + lift, bz + dz * e + lz * (off + h)],
    ];
    const v = T.pos.length / 3;
    for (const p of c) {
      T.pos.push(p[0], p[1], p[2]);
      T.nor.push(0, 1, 0);
      T.col.push(col[0], col[1], col[2]);
    }
    if (T.pat) {
      const hm = h / S;
      T.pat.push(T.cur, hm, hm, T.cur, -hm, hm, T.cur, -hm, hm, T.cur, hm, hm);
    }
    if (T.road && rd) {
      const hm = h / S;
      const la = (off + h) / S;
      const lb = (off - h) / S;
      T.road.push(la, hm, rd.laneM, rd.wear, lb, hm, rd.laneM, rd.wear, lb, hm, rd.laneM, rd.wear, la, hm, rd.laneM, rd.wear);
    }
    // counter-clockwise from above
    const up = (c[1][2] - c[0][2]) * (c[2][0] - c[0][0]) - (c[1][0] - c[0][0]) * (c[2][2] - c[0][2]);
    if (up >= 0) T.idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
    else T.idx.push(v, v + 2, v + 1, v, v + 3, v + 2);
  }
}

// A strip like strip() but only the part of the way within the along-distance
// range [s0, s1] (world, from the way's start). Cuts a segment mid-way, so a
// sidewalk can stop exactly at a junction corner; used for sidewalks/kerbs.
function stripAlong(T, net, w, off, h, lift, col, s0, s1) {
  const { X, Z, C, HID } = net;
  const a = w.start;
  const b = w.start + w.n - 1;
  for (let i = a; i < b; i++) {
    if (HID[i] && HID[i + 1]) continue;
    const ca = C[i];
    const cb = C[i + 1];
    const dc = cb - ca;
    if (dc < 1e-6) continue;
    const d0 = Math.max(ca, s0);
    const d1 = Math.min(cb, s1);
    if (d1 <= d0) continue;
    const u0 = (d0 - ca) / dc;
    const u1 = (d1 - ca) / dc;
    let dx = X[i + 1] - X[i];
    let dz = Z[i + 1] - Z[i];
    const L = Math.hypot(dx, dz);
    if (L < 1e-5) continue;
    dx /= L;
    dz /= L;
    const lx = dz;
    const lz = -dx;
    const ax = X[i] + (X[i + 1] - X[i]) * u0;
    const az = Z[i] + (Z[i + 1] - Z[i]) * u0;
    const bx = X[i] + (X[i + 1] - X[i]) * u1;
    const bz = Z[i] + (Z[i + 1] - Z[i]) * u1;
    const sy = net.surfaceY;
    const yaL = sy(i, off + h) + (sy(i + 1, off + h) - sy(i, off + h)) * u0;
    const yaR = sy(i, off - h) + (sy(i + 1, off - h) - sy(i, off - h)) * u0;
    const ybL = sy(i, off + h) + (sy(i + 1, off + h) - sy(i, off + h)) * u1;
    const ybR = sy(i, off - h) + (sy(i + 1, off - h) - sy(i, off - h)) * u1;
    const c = [
      [ax + lx * (off + h), yaL + lift, az + lz * (off + h)],
      [ax + lx * (off - h), yaR + lift, az + lz * (off - h)],
      [bx + lx * (off - h), ybR + lift, bz + lz * (off - h)],
      [bx + lx * (off + h), ybL + lift, bz + lz * (off + h)],
    ];
    const v = T.pos.length / 3;
    for (const p of c) {
      T.pos.push(p[0], p[1], p[2]);
      T.nor.push(0, 1, 0);
      T.col.push(col[0], col[1], col[2]);
    }
    if (T.pat) {
      const hm = h / S;
      T.pat.push(T.cur, hm, hm, T.cur, -hm, hm, T.cur, -hm, hm, T.cur, hm, hm);
    }
    const up = (c[1][2] - c[0][2]) * (c[2][0] - c[0][0]) - (c[1][0] - c[0][0]) * (c[2][2] - c[0][2]);
    if (up >= 0) T.idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
    else T.idx.push(v, v + 2, v + 1, v, v + 3, v + 2);
  }
}

// Dashes along a way at offset `off`: dash / gap in metres (gap 0: solid)
function dashes(T, net, w, off, halfM, dashM, gapM, lift, col) {
  const { X, Z, C, HID } = net;
  const h = halfM * S;
  const period = (dashM + gapM) * S;
  const dash = dashM * S;
  const a = w.start;
  const b = w.start + w.n - 1;
  if (!gapM) {
    strip(T, net, a, b, off, h, lift, col, 0);
    return;
  }
  // walk the way; emit quads for the parts of each segment inside a dash
  for (let i = a; i < b; i++) {
    if (HID[i] || HID[i + 1]) continue;
    const s0 = C[i];
    const s1 = C[i + 1];
    const L = s1 - s0;
    if (L < 1e-5) continue;
    const dx = (X[i + 1] - X[i]) / L;
    const dz = (Z[i + 1] - Z[i]) / L;
    const lx = dz;
    const lz = -dx;
    let k = Math.floor(s0 / period);
    for (; k * period < s1; k++) {
      const d0 = Math.max(s0, k * period + 1 * S);
      const d1 = Math.min(s1, k * period + 1 * S + dash);
      if (d1 <= d0) continue;
      const u0 = (d0 - s0) / L;
      const u1 = (d1 - s0) / L;
      const x0 = X[i] + dx * (d0 - s0);
      const z0 = Z[i] + dz * (d0 - s0);
      const x1 = X[i] + dx * (d1 - s0);
      const z1 = Z[i] + dz * (d1 - s0);
      const ya = net.surfaceY(i, off);
      const yb = net.surfaceY(i + 1, off);
      const y0 = ya + (yb - ya) * u0 + lift;
      const y1 = ya + (yb - ya) * u1 + lift;
      const v = T.pos.length / 3;
      T.pos.push(x0 + lx * (off + h), y0, z0 + lz * (off + h), x0 + lx * (off - h), y0, z0 + lz * (off - h), x1 + lx * (off - h), y1, z1 + lz * (off - h), x1 + lx * (off + h), y1, z1 + lz * (off + h));
      for (let q = 0; q < 4; q++) {
        T.nor.push(0, 1, 0);
        T.col.push(col[0], col[1], col[2]);
      }
      // left (+off) edge first, then the right one, then forward: faces up
      T.idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
    }
  }
}

const UP = (p) => (p[1][1] - p[0][1]) * (p[2][0] - p[0][0]) - (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]);
// a horizontal quad p0..p3 (each [x, z]) with a height per corner, facing up
function paintQuad(T, p, y, col) {
  const v = T.pos.length / 3;
  for (let k = 0; k < 4; k++) {
    T.pos.push(p[k][0], y[k], p[k][1]);
    T.nor.push(0, 1, 0);
    T.col.push(col[0], col[1], col[2]);
  }
  pushPat(T, 4);
  if (UP(p) >= 0) T.idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
  else T.idx.push(v, v + 2, v + 1, v, v + 3, v + 2);
}
// a horizontal triangle p0..p2, facing up
function paintTri(T, p, y, col) {
  const v = T.pos.length / 3;
  for (let k = 0; k < 3; k++) {
    T.pos.push(p[k][0], y[k], p[k][1]);
    T.nor.push(0, 1, 0);
    T.col.push(col[0], col[1], col[2]);
  }
  pushPat(T, 3);
  if (UP(p) >= 0) T.idx.push(v, v + 1, v + 2);
  else T.idx.push(v, v + 2, v + 1);
}
// a triangle fan from p[0] over p[1..], facing up
function paintFan(T, p, y, col) {
  const v = T.pos.length / 3;
  for (let k = 0; k < p.length; k++) {
    T.pos.push(p[k][0], y[k], p[k][1]);
    T.nor.push(0, 1, 0);
    T.col.push(col[0], col[1], col[2]);
  }
  pushPat(T, p.length);
  for (let k = 1; k + 1 < p.length; k++) {
    if (UP([p[0], p[k], p[k + 1]]) >= 0) T.idx.push(v, v + k, v + k + 1);
    else T.idx.push(v, v + k + 1, v + k);
  }
}
// the pattern attribute of a painted patch (only the sideways geometry uses
// aPat.y/z; the fillet sidewalk reads none of it)
function pushPat(T, n) {
  if (!T.pat) return;
  for (let k = 0; k < n; k++) T.pat.push(T.cur, 0, 1);
}
// intersection of line (pa, a) and (pb, b): { t, u } along each, or null
function meetLines(pax, paz, ax, az, pbx, pbz, bx, bz) {
  const det = bx * az - ax * bz;
  if (Math.abs(det) < 1e-6) return null;
  const ex = pbx - pax;
  const ez = pbz - paz;
  return { t: (-ex * bz + bx * ez) / det, u: (ax * ez - az * ex) / det };
}
// the outer corner of two arms at a node: the edge intersection farthest from
// the node, with the side (sa, sb) of each kerb line it lies on. null when the
// arms are nearly straight on or the corner is degenerate.
function cornerOf(jx, jz, A, B) {
  if (Math.abs(A.ax * B.az - A.az * B.ax) < 0.4) return null;
  const nax = A.az;
  const naz = -A.ax;
  const nbx = B.az;
  const nbz = -B.ax;
  let sa = 0;
  let sb = 0;
  let P = null;
  let pd = 0;
  for (const qa of [1, -1]) {
    for (const qb of [1, -1]) {
      const r = meetLines(jx + nax * qa * A.half, jz + naz * qa * A.half, A.ax, A.az, jx + nbx * qb * B.half, jz + nbz * qb * B.half, B.ax, B.az);
      if (!r || r.t <= 0.2 || r.u <= 0.2) continue;
      const px = nax * qa * A.half + A.ax * r.t;
      const pz = naz * qa * A.half + A.az * r.t;
      const d = Math.hypot(px, pz);
      if (d > pd) {
        P = r;
        pd = d;
        sa = qa;
        sb = qb;
      }
    }
  }
  if (!P || P.t > 8 || P.u > 8) return null;
  return { sa, sb, P };
}
// walked arms at a node: unit outward direction, half width and sidewalk
// width; one entry per distinct direction, sorted by angle
function walkedArms(net, n) {
  const { X, Z } = net;
  const nw = net.nodeWays[n];
  if (nw.length < 4) return [];
  const p0 = nw[1];
  const jx = X[p0];
  const jz = Z[p0];
  const arms = [];
  for (let k = 0; k < nw.length; k += 2) {
    const wi = nw[k];
    const w = net.ways[wi];
    if (!WALKED.has(w.hw) || w.tunnel || w.bridge) continue;
    const pi = nw[k + 1];
    const j = pi <= w.start ? pi + 1 : pi - 1;
    if (j < w.start || j > w.start + w.n - 1) continue;
    let ax = X[j] - X[pi];
    let az = Z[j] - Z[pi];
    const L = Math.hypot(ax, az);
    if (L < 1e-5) continue;
    ax /= L;
    az /= L;
    if (arms.some((q) => q.ax * ax + q.az * az > 0.985)) continue;
    const end = pi <= w.start ? 0 : pi >= w.start + w.n - 1 ? 1 : -1;
    arms.push({ wi, pi, end, ax, az, half: (w.widthM / 2) * S, sw: sidewalkM(w.hw) * S });
  }
  arms.sort((a, b) => Math.atan2(a.az, a.ax) - Math.atan2(b.az, b.ax));
  return arms;
}
// dashes around a closed loop of { x, z, rx, rz, y } (rx, rz: the unit radial
// at the point, the dash width runs along it), dash/gap in metres
function ringDashes(T, loop, halfW, dashM, gapM, lift, col) {
  const dash = dashM * S;
  const period = (dashM + gapM) * S;
  const n = loop.length;
  let s = 0;
  for (let i = 0; i < n; i++) {
    const a = loop[i];
    const b = loop[(i + 1) % n];
    const L = Math.hypot(b.x - a.x, b.z - a.z);
    if (L < 1e-5) continue;
    const ux = (b.x - a.x) / L;
    const uz = (b.z - a.z) / L;
    let rx = (a.rx + b.rx) / 2;
    let rz = (a.rz + b.rz) / 2;
    const rl = Math.hypot(rx, rz) || 1;
    rx = (rx / rl) * halfW;
    rz = (rz / rl) * halfW;
    for (let k = Math.floor(s / period); k * period < s + L; k++) {
      const d0 = Math.max(s, k * period + 1 * S);
      const d1 = Math.min(s + L, k * period + 1 * S + dash);
      if (d1 <= d0) continue;
      const t0 = (d0 - s) / L;
      const t1 = (d1 - s) / L;
      const x0 = a.x + ux * (d0 - s);
      const z0 = a.z + uz * (d0 - s);
      const x1 = a.x + ux * (d1 - s);
      const z1 = a.z + uz * (d1 - s);
      const y0 = a.y + (b.y - a.y) * t0 + lift;
      const y1 = a.y + (b.y - a.y) * t1 + lift;
      paintQuad(T, [[x0 + rx, z0 + rz], [x0 - rx, z0 - rz], [x1 - rx, z1 - rz], [x1 + rx, z1 + rz]], [y0, y0, y1, y1], col);
    }
    s += L;
  }
}

// lite (light mode, main.js): the markings, sidewalks and islands only
// within 450 units instead of 900. (The main-street glow stays: one draw,
// and the golden streets are the look.)
export function buildRoads(roads, project, heightAt, { waterRibbon = true, lite = false } = {}) {
  const DETAIL_U = lite ? 450 : 900;
  const group = new THREE.Group();
  group.name = 'roads';
  const materials = [];
  const lines = {};
  const glows = [];
  let lastNight = -1;
  let lastClose = 1;
  let lastFar = 0;
  let bloomOn = false;
  let hintOn = true;
  function applyBloom() {
    const core = lines.primary?.material;
    const kc = bloomOn ? 1.45 - 0.35 * lastFar : 1;
    const kg = bloomOn ? 3 - 1.8 * lastFar : 1;
    if (core) {
      core.userData.base ??= core.color.clone();
      core.color.copy(core.userData.base).multiplyScalar(kc);
    }
    for (const g of glows) {
      g.userData.base ??= g.color.clone();
      g.color.copy(g.userData.base).multiplyScalar(kg);
    }
  }
  function applyOpacity() {
    const w = Math.max(0, lastNight);
    const near = 0.3 + 0.7 * lastClose;
    for (const [kind, line] of Object.entries(lines)) {
      const st = STYLE[kind];
      line.material.opacity = st.opacity * near * (kind === 'primary' ? 1 - 0.25 * w : 1 - 0.55 * w);
    }
    if (hint) hint.material.opacity = 0.32 * (0.4 + 0.6 * lastClose) * (1 - 0.3 * w);
  }

  const net = buildNetwork(roads, project, heightAt);
  const { X, Z, Y, G, HID } = net;
  const counts = {};

  // ---- constant-width lines: on the decks, not through tunnels
  const buckets = {};
  for (const k of Object.keys(STYLE)) buckets[k] = [];
  const hintArr = [];
  for (const w of net.ways) {
    const out = buckets[w.kind];
    if (!out) continue;
    for (let i = w.start; i < w.start + w.n - 1; i++) {
      if (HID[i] || HID[i + 1]) {
        if (w.tunnel) hintArr.push(X[i], G[i] + LIFT, Z[i], X[i + 1], G[i + 1] + LIFT, Z[i + 1]);
        continue;
      }
      out.push(X[i], Y[i] + LIFT, Z[i], X[i + 1], Y[i + 1] + LIFT, Z[i + 1]);
    }
  }
  // rivers, draped; culverts and the covered Rio Este are not drawn
  (roads.features || []).forEach((f, fi) => {
    if (f.kind !== 'water' || net.hiddenFeature[fi] || !Array.isArray(f.pts) || f.pts.length < 2) return;
    let prev = null;
    for (const p of f.pts) {
      const cur = project(p[0], p[1]);
      if (prev) {
        const dx = cur.x - prev.x;
        const dz = cur.z - prev.z;
        const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / MAX_SEG));
        for (let i = 0; i < n; i++) {
          const ax = prev.x + (dx * i) / n;
          const az = prev.z + (dz * i) / n;
          const bx = prev.x + (dx * (i + 1)) / n;
          const bz = prev.z + (dz * (i + 1)) / n;
          buckets.water.push(ax, heightAt(ax, az) + LIFT, az, bx, heightAt(bx, bz) + LIFT, bz);
        }
      }
      prev = cur;
    }
  });

  // ---- street surfaces, one mesh per kind (draw order), vertex colours.
  // `minor` carries the car lanes (asphalt) and `calcada` the pedestrian
  // streets of the centre, so the asphalt shader never sees a calçada way.
  const ORDER = ['foot', 'minor', 'calcada', 'rail', 'secondary', 'primary'];
  const surf = {
    foot: newT(),
    minor: newT(false, true),
    calcada: newT(true),
    rail: newT(),
    secondary: newT(false, true),
    primary: newT(false, true),
  };
  let calcadaWays = 0;
  const colCache = new Map();
  const colOf = (hex) => {
    let c = colCache.get(hex);
    if (!c) colCache.set(hex, (c = lin(hex)));
    return c;
  };
  // how strongly the asphalt treatment shows on an OSM surface: full on
  // asphalt (and the class default), light on the paved kinds, none on setts
  const SETT_SF = new Set(['sett', 'cobblestone', 'unhewn_cobblestone', 'paving_stones', 'stone', 'gravel', 'fine_gravel', 'compacted', 'unpaved', 'ground', 'dirt', 'grass', 'pebblestone']);
  const asphaltWear = (sf) => (SETT_SF.has(sf) ? 0 : sf && sf !== 'asphalt' && sf !== 'paved' && sf !== 'concrete' && sf !== 'concrete:lanes' ? 0.5 : 1);
  for (const w of net.ways) {
    let T = surf[w.kind];
    if (!T) continue;
    // footways: only their bridges (the paths themselves are not in the core)
    // (and not the crossings on a road deck: the deck is their surface)
    if (w.kind === 'foot' && (!w.bridge || w.onDeck)) continue;
    const h = (w.widthM / 2) * S;
    const rd = T.road ? { laneM: w.cls.laneM, wear: asphaltWear(w.t.sf) } : null;
    if (w.kind === 'minor') {
      // pedestrian streets of the centre: calçada (by name: waves on the
      // main squares, a diagonal net on the largos, a border on the ruas)
      const m = w.start + (w.n >> 1);
      const ped = w.hw === 'pedestrian' && !w.tunnel && X[m] * X[m] + Z[m] * Z[m] < SIDEWALK_R * SIDEWALK_R;
      if (ped) {
        T = surf.calcada;
        T.cur = calcadaPatternOf(w.t.name, 'street');
        if (T.cur) calcadaWays++;
      }
    }
    strip(T, net, w.start, w.start + w.n - 1, 0, h, RIBBON_LIFT, colOf(surfaceOf(w.f)), h, rd);
  }
  let ribbonTris = 0;
  let order = 1;
  ORDER.forEach((kind, k) => {
    const T = surf[kind];
    if (!T.idx.length) return;
    const rm = T.pat
      ? calcadaMaterial({ polygonOffsetUnits: -3 - k, roughness: 0.92, lite })
      : T.road
        ? asphaltMaterial({ polygonOffsetUnits: -3 - k, roughness: 0.96, lite })
        : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -3 - k });
    materials.push(rm);
    const mesh = new THREE.Mesh(geometryOf(T), rm);
    mesh.name = `street-${kind}`;
    mesh.receiveShadow = true;
    group.add(mesh);
    ribbonTris += T.idx.length / 3;
  });
  if (waterRibbon && buckets.water.length) {
    // rivers without the nature layer: a flat blue ribbon
    const T = newT();
    const c = lin(SURFACE.water);
    const a = buckets.water;
    for (let i = 0; i < a.length; i += 6) {
      const dx = a[i + 3] - a[i];
      const dz = a[i + 5] - a[i + 2];
      const L = Math.hypot(dx, dz) || 1;
      const nx = (-dz / L) * 4 * S;
      const nz = (dx / L) * 4 * S;
      const v = T.pos.length / 3;
      const y0 = a[i + 1] - LIFT + RIBBON_LIFT;
      const y1 = a[i + 4] - LIFT + RIBBON_LIFT;
      T.pos.push(a[i] + nx, y0, a[i + 2] + nz, a[i] - nx, y0, a[i + 2] - nz, a[i + 3] - nx, y1, a[i + 5] - nz, a[i + 3] + nx, y1, a[i + 5] + nz);
      for (let q = 0; q < 4; q++) {
        T.nor.push(0, 1, 0);
        T.col.push(c[0], c[1], c[2]);
      }
      T.idx.push(v, v + 2, v + 1, v, v + 3, v + 2, v, v + 1, v + 2, v, v + 2, v + 3);
    }
    const wm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    materials.push(wm);
    const mesh = new THREE.Mesh(geometryOf(T), wm);
    mesh.name = 'street-water';
    group.add(mesh);
  }

  // ---- bridges and tunnel portals
  const ST = newT();
  const concrete = lin(CONCRETE);
  const pier = lin(PIER);
  const granite = lin(GRANITE);
  let archBridges = 0;
  // the drawn decks, for the parapets between decks side by side
  const decks = net.bridges
    .filter((wi) => !net.ways[wi].onDeck)
    .map((wi) => {
      const w = net.ways[wi];
      let x0 = Infinity;
      let x1 = -Infinity;
      let z0 = Infinity;
      let z1 = -Infinity;
      for (let i = w.start; i < w.start + w.n; i++) {
        x0 = Math.min(x0, X[i]);
        x1 = Math.max(x1, X[i]);
        z0 = Math.min(z0, Z[i]);
        z1 = Math.max(z1, Z[i]);
      }
      const r = (w.widthM / 2 + 1) * S;
      return { wi, w, x0: x0 - r, x1: x1 + r, z0: z0 - r, z1: z1 + r, half: (w.widthM / 2) * S };
    });
  // is (x, z, y) on the surface of another deck (in plan, and within 1.5 m in height)?
  function onOtherDeck(self, x, z, y) {
    for (const d of decks) {
      if (d.wi === self || x < d.x0 || x > d.x1 || z < d.z0 || z > d.z1) continue;
      const w = d.w;
      for (let i = w.start; i < w.start + w.n - 1; i++) {
        const ax = X[i];
        const az = Z[i];
        const dx = X[i + 1] - ax;
        const dz = Z[i + 1] - az;
        const L2 = dx * dx + dz * dz || 1e-9;
        const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
        const px = ax + dx * u - x;
        const pz = az + dz * u - z;
        if (px * px + pz * pz > (d.half + 0.2 * S) ** 2) continue;
        if (Math.abs(Y[i] + (Y[i + 1] - Y[i]) * u - y) < 1.5 * S) return true;
      }
    }
    return false;
  }
  for (const wi of net.bridges) {
    const w = net.ways[wi];
    if (w.onDeck) continue;
    const pts = [];
    for (let i = w.start; i < w.start + w.n; i++) pts.push({ x: X[i], z: Z[i], y: Y[i], g: G[i], s: net.C[i] });
    const arch = w.t.bs === 'arch' || ARCH.test(w.t.name || '') || ARCH.test(w.t.bn || '');
    if (arch) archBridges++;
    // no piers standing in a street or on a railway under the deck
    const keepOut = w.crossings.filter((c) => !c.water).map((c) => {
      const cw = c.way >= 0 ? net.ways[c.way].widthM / 2 + 2.5 : 4;
      return [c.s - cw * S * 1.6, c.s + cw * S * 1.6];
    });
    bridgeGeometry(ST, pts, {
      halfW: (w.widthM / 2) * S,
      lift: RIBBON_LIFT,
      col: arch ? granite : concrete,
      pierCol: arch ? granite : pier,
      style: arch ? 'arch' : 'beam',
      spacingM: w.hw === 'motorway' || w.hw === 'trunk' ? 32 : w.kind === 'rail' ? 24 : 20,
      keepOut,
      railing: w.kind === 'foot',
      open(k, side) {
        // the edge at the segment's middle, just outside the parapet
        const i = w.start + k;
        const dx = X[i + 1] - X[i];
        const dz = Z[i + 1] - Z[i];
        const L = Math.hypot(dx, dz) || 1;
        const e = (w.widthM / 2 + 0.6) * S * side;
        const x = (X[i] + X[i + 1]) / 2 + (dz / L) * e;
        const z = (Z[i] + Z[i + 1]) / 2 - (dx / L) * e;
        return onOtherDeck(wi, x, z, (Y[i] + Y[i + 1]) / 2);
      },
    });
  }
  const earth = lin(EARTH);
  // embankments under the raised approach ramps: a grass slope (1:1.5) from
  // each edge of the surface down to the ground, so no ramp floats
  let embankments = 0;
  for (const w of net.ways) {
    if (w.bridge || w.tunnel || !surf[w.kind] || w.kind === 'foot') continue;
    const half = (w.widthM / 2) * S;
    const end = w.start + w.n - 1;
    let any = false;
    for (let i = w.start; i < end; i++) {
      const la = Y[i] - G[i];
      const lb = Y[i + 1] - G[i + 1];
      if (la < 0.3 * S && lb < 0.3 * S) continue;
      if (HID[i] || HID[i + 1]) continue;
      any = true;
      let dx = X[i + 1] - X[i];
      let dz = Z[i + 1] - Z[i];
      const L = Math.hypot(dx, dz);
      if (L < 1e-5) continue;
      dx /= L;
      dz /= L;
      for (const side of [1, -1]) {
        const lx = dz * side;
        const lz = -dx * side;
        const ta = [X[i] + lx * half, Y[i] + RIBBON_LIFT, Z[i] + lz * half];
        const tb = [X[i + 1] + lx * half, Y[i + 1] + RIBBON_LIFT, Z[i + 1] + lz * half];
        const ra = half + Math.max(0.4 * S, 1.5 * la);
        const rb = half + Math.max(0.4 * S, 1.5 * lb);
        const fa = [X[i] + lx * ra, 0, Z[i] + lz * ra];
        const fb = [X[i + 1] + lx * rb, 0, Z[i + 1] + lz * rb];
        fa[1] = heightAt(fa[0], fa[2]) - 0.3 * S;
        fb[1] = heightAt(fb[0], fb[2]) - 0.3 * S;
        embankmentQuad(ST, ta, tb, fb, fa, earth, [lx, 0.6, lz]);
      }
    }
    if (any) embankments++;
  }
  const portalCol = lin(PORTAL);
  const dark = [0.008, 0.008, 0.01];
  let portalsOpen = 0;
  for (const p of net.portals) {
    const w = net.ways[p.way];
    // the hood reaches at most halfway into the tunnel (the other portal's
    // hood covers the rest), and never less than where vehicles vanish
    // and stops short of a street at ground level over or beside the tunnel
    // (p.clear); with no room for a hood the mouth is that street's edge and
    // no portal is drawn (the vehicles vanish there)
    const hoodM = Math.min(Math.max(4.5, Math.min(11, (w.chainLen ?? w.len) / S / 2 - 0.3)), p.clear / S);
    if (hoodM < 2.5) {
      portalsOpen++;
      continue;
    }
    portalGeometry(ST, { x: p.x, z: p.z, y: p.y + RIBBON_LIFT, dx: p.dx, dz: p.dz }, { halfW: (w.widthM / 2) * S, col: portalCol, dark, cap: earth, hoodM });
  }
  let structTris = 0;
  if (ST.idx.length) {
    const sm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0 });
    materials.push(sm);
    const mesh = new THREE.Mesh(geometryOf(ST), sm);
    mesh.name = 'road-structures';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    structTris = ST.idx.length / 3;
  }

  // ---- close range: markings, sidewalks, roundabout islands
  const detail = new THREE.Group();
  detail.name = 'road-detail';
  group.add(detail);
  const MT = newT();
  const mk = lin(MARK);
  const MARK_LIFT = RIBBON_LIFT + 0.004;
  const PAINTED = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link', 'unclassified']);
  const SETT = new Set(['sett', 'cobblestone', 'unhewn_cobblestone', 'paving_stones', 'stone', 'gravel', 'unpaved', 'ground', 'dirt', 'compacted', 'grass']);
  for (const w of net.ways) {
    if (!w.car || !PAINTED.has(w.hw) || SETT.has(w.t.sf) || w.t.jn) continue;
    const lw = w.laneW;
    const fast = w.hw === 'motorway' || w.hw === 'trunk';
    const half = (w.widthM / 2) * S;
    // the busiest axes carry a double centre line instead of the dashed one
    const busy = w.ow === 0 && (w.hw === 'primary' || w.hw === 'trunk') && w.total >= 2;
    const edgeLine = fast || /_link$/.test(w.hw) || w.hw === 'primary' || w.hw === 'secondary' || w.hw === 'tertiary';
    if (w.ow === 0) {
      if (busy) {
        dashes(MT, net, w, 0.3 * S, 0.055, 0, 0, MARK_LIFT, mk);
        dashes(MT, net, w, -0.3 * S, 0.055, 0, 0, MARK_LIFT, mk);
      } else if (w.total >= 2) {
        dashes(MT, net, w, 0, 0.07, 3, 5, MARK_LIFT, mk);
      }
      for (let k = 1; k < w.fwd; k++) dashes(MT, net, w, -k * lw, 0.06, 3, 7, MARK_LIFT, mk);
      for (let k = 1; k < w.back; k++) dashes(MT, net, w, k * lw, 0.06, 3, 7, MARK_LIFT, mk);
    } else {
      // one carriageway: lane lines between its lanes
      for (let k = 1; k < w.total; k++) dashes(MT, net, w, (k - w.total / 2) * lw, 0.07, 4, 10, MARK_LIFT, mk);
    }
    if (edgeLine) {
      // edge lines
      const e = Math.min(half - 0.3 * S, (w.total / 2) * lw + 0.2 * S);
      dashes(MT, net, w, e, 0.08, 0, 0, MARK_LIFT, mk);
      dashes(MT, net, w, -e, 0.08, 0, 0, MARK_LIFT, mk);
    }
  }
  // ---- zebra crossings and junction mouth markings. At every painted
  // junction of the centre (and where a painted road meets a pedestrian
  // street, the squares) an arm gets a crossing just off the node; a minor
  // arm entering a much bigger road gets a stop line or give-way triangles.
  const RANK = { motorway: 5, trunk: 4, primary: 3, secondary: 2, tertiary: 1, unclassified: 1, motorway_link: 3, trunk_link: 3, primary_link: 3, secondary_link: 2, tertiary_link: 2 };
  const paintArm = (w) => w.car && PAINTED.has(w.hw) && !SETT.has(w.t.sf) && !w.t.jn;
  const CROSS_OFF = 4.5;
  const CROSS_D = 2.6;
  const CROSS_R = 350;
  const STRIPE = 0.5;
  const STRIPE_GAP = 0.55;
  const CROSS_LIFT = MARK_LIFT + 0.003;
  let crossings = 0;
  let mouths = 0;
  const rampList = [];
  for (let n = 0; n < net.nNodes; n++) {
    const nw = net.nodeWays[n];
    if (nw.length < 6) continue;
    const p0 = nw[1];
    if (HID[p0]) continue;
    const jx = X[p0];
    const jz = Z[p0];
    if (jx * jx + jz * jz > CROSS_R * CROSS_R) continue;
    const arms = [];
    const seen = new Set();
    let maxRank = -1;
    let ped = false;
    for (let k = 0; k < nw.length; k += 2) {
      const wi = nw[k];
      if (seen.has(wi)) continue;
      seen.add(wi);
      const w = net.ways[wi];
      if (w.hw === 'pedestrian' || w.hw === 'living_street') ped = true;
      if (!paintArm(w)) continue;
      const rank = RANK[w.hw] ?? 0;
      if (rank > maxRank) maxRank = rank;
      arms.push({ w, pi: nw[k + 1], rank });
    }
    if (!arms.length || (arms.length < 3 && !ped)) continue;
    // crossings on the main axes and by the squares, not on every lane
    if (!ped && maxRank < 3) continue;
    for (const { w, pi, rank } of arms) {
      const s = w.start;
      const e = w.start + w.n - 1;
      const dirs = pi <= s ? [pi + 1] : pi >= e ? [pi - 1] : [pi - 1, pi + 1];
      for (const j of dirs) {
        if (j < s || j > e) continue;
        let dx = X[j] - X[pi];
        let dz = Z[j] - Z[pi];
        const L = Math.hypot(dx, dz);
        if (L < 1e-5) continue;
        dx /= L;
        dz /= L;
        const off = Math.min(CROSS_OFF * S, L * 1.5);
        const half = (w.widthM / 2) * S;
        if (half < 0.6 * S) continue;
        const u = off / L;
        const yc = Y[pi] + (Y[j] - Y[pi]) * u;
        const sl = net.SL[pi];
        const yAt = (lat) => yc + sl * lat + CROSS_LIFT;
        const lx = dz;
        const lz = -dx;
        const ax = X[pi] + dx * off;
        const az = Z[pi] + dz * off;
        const D = CROSS_D * S;
        const swq = STRIPE * S;
        const gapq = STRIPE_GAP * S;
        if (ped || rank >= 3) {
          for (let lat = -half + swq / 2; lat <= half - swq / 2 + 1e-6; lat += swq + gapq) {
            const yy = yAt(lat);
            paintQuad(
              MT,
              [
                [ax + dx * (D / 2) + lx * (lat - swq / 2), az + dz * (D / 2) + lz * (lat - swq / 2)],
                [ax - dx * (D / 2) + lx * (lat - swq / 2), az - dz * (D / 2) + lz * (lat - swq / 2)],
                [ax - dx * (D / 2) + lx * (lat + swq / 2), az - dz * (D / 2) + lz * (lat + swq / 2)],
                [ax + dx * (D / 2) + lx * (lat + swq / 2), az + dz * (D / 2) + lz * (lat + swq / 2)],
              ],
              [yy, yy, yy, yy],
              mk,
            );
          }
          crossings++;
          if (WALKED.has(w.hw) && !w.bridge) rampList.push({ x: X[pi], z: Z[pi], dx, dz, off, half, sw: sidewalkM(w.hw) * S, yc, sl, ny: Y[pi] });
        }
        // the mouth marking on the approaching half (right of travel in)
        const diff = maxRank - rank;
        const so = off - D / 2 - 0.3 * S;
        const sx = X[pi] + dx * so;
        const sz = Z[pi] + dz * so;
        if (diff >= 2) {
          const lwq = 0.16 * S;
          const ym = yAt(half / 2) + 0.002;
          paintQuad(
            MT,
            [
              [sx + dx * (lwq / 2) + lx * 0, sz + dz * (lwq / 2) + lz * 0],
              [sx + dx * (lwq / 2) + lx * half, sz + dz * (lwq / 2) + lz * half],
              [sx - dx * (lwq / 2) + lx * half, sz - dz * (lwq / 2) + lz * half],
              [sx - dx * (lwq / 2) + lx * 0, sz - dz * (lwq / 2) + lz * 0],
            ],
            [ym, ym, ym, ym],
            mk,
          );
          mouths++;
        } else if (diff === 1) {
          // give-way triangles, apex toward the junction
          const t = 0.45 * S;
          const hgt = 0.7 * S;
          for (let lat = t / 2; lat <= half - t / 2 + 1e-6; lat += t * 1.7) {
            const ym = yAt(lat) + 0.002;
            paintTri(
              MT,
              [
                [sx + lx * (lat - t / 2), sz + lz * (lat - t / 2)],
                [sx + lx * (lat + t / 2), sz + lz * (lat + t / 2)],
                [sx - dx * hgt + lx * lat, sz - dz * hgt + lz * lat],
              ],
              [ym, ym, ym],
              mk,
            );
            mouths++;
          }
        }
      }
    }
  }
  // sidewalks in the city: calçada both sides of the streets (plain white
  // limestone; the kerbs keep their granite colour). At a junction corner the
  // straight strip stops at the corner (the fillet below takes over), so a
  // sidewalk never cuts straight across the carriageway it meets.
  const SW = newT(true);
  const swc = lin(SIDEWALK);
  const kerb = lin(KERB);
  const trims = new Map();
  {
    const TRIM_R = 320;
    for (let n = 0; n < net.nNodes; n++) {
      const p0 = net.nodeWays[n][1];
      if (p0 === undefined) continue;
      const jx = X[p0];
      const jz = Z[p0];
      if (jx * jx + jz * jz > TRIM_R * TRIM_R) continue;
      const arms = walkedArms(net, n);
      const m = arms.length;
      if (m < 2) continue;
      for (let i = 0; i < m; i++) {
        const A = arms[i];
        const B = arms[(i + 1) % m];
        const c = cornerOf(jx, jz, A, B);
        if (!c) continue;
        for (const [arm, sa, dist] of [[A, c.sa, c.P.t], [B, c.sb, c.P.u]]) {
          if (arm.end < 0) continue;
          const w = net.ways[arm.wi];
          const d = Math.min(w.len, arm.end === 0 ? dist : w.len - dist);
          let t = trims.get(arm.wi);
          if (!t) trims.set(arm.wi, (t = { p: { a: 0, b: 0 }, m: { a: 0, b: 0 } }));
          const side = sa > 0 ? t.p : t.m;
          if (arm.end === 0) side.a = Math.max(side.a, d);
          else side.b = Math.max(side.b, d);
        }
      }
    }
  }
  for (let wi = 0; wi < net.ways.length; wi++) {
    const w = net.ways[wi];
    if (!WALKED.has(w.hw) || w.tunnel || w.bridge) continue;
    const m = w.start + (w.n >> 1);
    if (X[m] * X[m] + Z[m] * Z[m] > SIDEWALK_R * SIDEWALK_R) continue;
    const half = (w.widthM / 2) * S;
    const sw = sidewalkM(w.hw) * S;
    const t = trims.get(wi);
    for (const sgn of [1, -1]) {
      const side = t ? (sgn > 0 ? t.p : t.m) : null;
      const s0 = side ? side.a : 0;
      const s1 = w.len - (side ? side.b : 0);
      if (s1 <= s0) continue;
      SW.cur = CALCADA.sidewalk;
      stripAlong(SW, net, w, sgn * (half + sw / 2 + 0.15 * S), sw / 2, RIBBON_LIFT + 0.02, swc, s0, s1);
      SW.cur = 0;
      stripAlong(SW, net, w, sgn * (half + 0.08 * S), 0.12 * S, RIBBON_LIFT + 0.03, kerb, s0, s1);
    }
  }
  // ---- junction corners: a fillet between two walked arms, so the kerbs
  // turn on a radius instead of meeting at a hard right angle; the sidewalk
  // paving fills the corner and a kerb band follows the arc.
  const KERBW = 0.12 * S;
  const FIL_R = 320;
  let corners = 0;
  {
    for (let n = 0; n < net.nNodes; n++) {
      const nw = net.nodeWays[n];
      if (nw.length < 4) continue;
      const p0 = nw[1];
      if (HID[p0]) continue;
      const jx = X[p0];
      const jz = Z[p0];
      if (jx * jx + jz * jz > FIL_R * FIL_R) continue;
      const arms = walkedArms(net, n);
      const m = arms.length;
      if (m < 2) continue;
      for (let i = 0; i < m; i++) {
        const A = arms[i];
        const B = arms[(i + 1) % m];
        const corner = cornerOf(jx, jz, A, B);
        if (!corner) continue;
        const { sa, sb, P } = corner;
        const nax = A.az;
        const naz = -A.ax;
        const nbx = B.az;
        const nbz = -B.ax;
        const ha = A.half;
        const hb = B.half;
        const R = Math.min(1.7, Math.max(0.45, 0.8 * Math.min(ha, hb) + 0.2));
        const pax = jx + nax * sa * ha;
        const paz = jz + naz * sa * ha;
        const pbx = jx + nbx * sb * hb;
        const pbz = jz + nbz * sb * hb;
        const C = meetLines(pax + nax * sa * R, paz + naz * sa * R, A.ax, A.az, pbx + nbx * sb * R, pbz + nbz * sb * R, B.ax, B.az);
        if (!C || C.t < 0.2 || C.u < 0.2 || C.t > 9 || C.u > 9) continue;
        const cx = pax + nax * sa * R + A.ax * C.t;
        const cz = paz + naz * sa * R + A.az * C.t;
        const tax = pax + A.ax * C.t;
        const taz = paz + A.az * C.t;
        const tbx = pbx + B.ax * C.u;
        const tbz = pbz + B.az * C.u;
        let a0 = Math.atan2(taz - cz, tax - cx);
        let a1 = Math.atan2(tbz - cz, tbx - cx);
        let da = a1 - a0;
        while (da > Math.PI) da -= 2 * Math.PI;
        while (da < -Math.PI) da += 2 * Math.PI;
        const N = 6;
        const y = Y[p0] + RIBBON_LIFT + 0.02;
        const poly = [[pax + A.ax * P.t, paz + A.az * P.t]];
        for (let k = 0; k <= N; k++) {
          const a = a0 + (da * k) / N;
          poly.push([cx + Math.cos(a) * R, cz + Math.sin(a) * R]);
        }
        SW.cur = CALCADA.sidewalk;
        paintFan(SW, poly, poly.map(() => y), swc);
        SW.cur = 0;
        for (let k = 0; k < N; k++) {
          const a = a0 + (da * k) / N;
          const b2 = a0 + (da * (k + 1)) / N;
          const inAx = cx + Math.cos(a) * R;
          const inAz = cz + Math.sin(a) * R;
          const outAx = cx + Math.cos(a) * (R + KERBW);
          const outAz = cz + Math.sin(a) * (R + KERBW);
          const inBx = cx + Math.cos(b2) * R;
          const inBz = cz + Math.sin(b2) * R;
          const outBx = cx + Math.cos(b2) * (R + KERBW);
          const outBz = cz + Math.sin(b2) * (R + KERBW);
          paintQuad(SW, [[inAx, inAz], [inBx, inBz], [outBx, outBz], [outAx, outAz]], [y + 0.01, y + 0.01, y + 0.01, y + 0.01], kerb);
        }
        corners++;
      }
    }
    // kerb ramps: the kerb drops to the carriageway at each crossing end
    let ramps = 0;
    for (const r of rampList) {
      const { dx, dz, half, off, yc, sl } = r;
      const lx = dz;
      const lz = -dx;
      const D = 2.6 * S;
      for (const sgn of [1, -1]) {
        const inX = r.x + dx * (off - D / 2) + lx * sgn * (half - 0.4 * S);
        const inZ = r.z + dz * (off - D / 2) + lz * sgn * (half - 0.4 * S);
        const inX2 = r.x + dx * (off + D / 2) + lx * sgn * (half - 0.4 * S);
        const inZ2 = r.z + dz * (off + D / 2) + lz * sgn * (half - 0.4 * S);
        const outX = r.x + dx * (off - D / 2) + lx * sgn * (half + 0.6 * S);
        const outZ = r.z + dz * (off - D / 2) + lz * sgn * (half + 0.6 * S);
        const outX2 = r.x + dx * (off + D / 2) + lx * sgn * (half + 0.6 * S);
        const outZ2 = r.z + dz * (off + D / 2) + lz * sgn * (half + 0.6 * S);
        const yIn = yc + sl * sgn * (half - 0.4 * S) + CROSS_LIFT + 0.002;
        const yOut = r.ny + RIBBON_LIFT + 0.024;
        paintQuad(SW, [[inX, inZ], [inX2, inZ2], [outX2, outZ2], [outX, outZ]], [yIn, yIn, yOut, yOut], kerb);
      }
      ramps++;
    }
    counts.ramps = ramps;
  }
  // roundabouts: an aproned island (a paved apron ring around the green
  // centre) and a dashed ring marking along the inner edge of the carriageway
  const IT = newT();
  const isl = lin(ISLAND);
  const apron = lin(0x9a958b);
  const APRON_M = 2.2;
  const rings = roundaboutRings(net);
  for (const ring of rings) {
    const pts = ring.pts;
    let cx = 0;
    let cz = 0;
    for (const i of pts) {
      cx += X[i];
      cz += Z[i];
    }
    cx /= pts.length;
    cz /= pts.length;
    const cy = heightAt(cx, cz) + RIBBON_LIFT + 0.05;
    const halfW = ring.halfM * S;
    const innerR = (ring.halfM + APRON_M) * S;
    const edge = [];
    const islPts = [];
    const loop = [];
    for (const i of pts) {
      let dx = X[i] - cx;
      let dz = Z[i] - cz;
      const r = Math.hypot(dx, dz) || 1;
      dx /= r;
      dz /= r;
      const y = Y[i] + RIBBON_LIFT + 0.05;
      edge.push([cx + dx * Math.max(0.05, r - halfW), Y[i] + RIBBON_LIFT + 0.02, cz + dz * Math.max(0.05, r - halfW)]);
      islPts.push([cx + dx * Math.max(0.03, r - innerR), y, cz + dz * Math.max(0.03, r - innerR)]);
      loop.push({ x: cx + dx * Math.max(0.05, r - halfW), z: cz + dz * Math.max(0.05, r - halfW), rx: dx, rz: dz, y: Y[i] });
    }
    const n = edge.length;
    for (let k = 0; k < n; k++) {
      const a = edge[k];
      const b = edge[(k + 1) % n];
      const d = islPts[k];
      const e = islPts[(k + 1) % n];
      paintQuad(IT, [[a[0], a[2]], [b[0], b[2]], [e[0], e[2]], [d[0], d[2]]], [a[1], b[1], e[1], d[1]], apron);
      paintTri(IT, [[cx, cz], [d[0], d[2]], [e[0], e[2]]], [cy, d[1], e[1]], isl);
    }
    ringDashes(MT, loop, 0.07 * S, 1.2, 1.2, MARK_LIFT + 0.003, mk);
  }
  // ---- bus stops on the main axes: a shelter and a sign on the sidewalk,
  // a handful, on the biggest primary/secondary ways of the centre
  const BT = newT();
  const BUS_R = 250;
  const busWays = [];
  for (const w of net.ways) {
    if (w.hw !== 'primary' && w.hw !== 'secondary') continue;
    if (w.tunnel || w.bridge || w.len < 60 * S) continue;
    const m = w.start + (w.n >> 1);
    if (X[m] * X[m] + Z[m] * Z[m] > BUS_R * BUS_R) continue;
    busWays.push(w);
  }
  busWays.sort((a, b) => (b.cls.spawn || 0) - (a.cls.spawn || 0) || b.len - a.len);
  let busStops = 0;
  for (const w of busWays) {
    if (busStops >= 8) break;
    const i = Math.max(w.start, Math.min(w.start + w.n - 2, w.start + Math.floor(w.n * 0.45)));
    if (HID[i]) continue;
    const j = i + 1;
    const dx = X[j] - X[i];
    const dz = Z[j] - Z[i];
    const L = Math.hypot(dx, dz) || 1;
    const half = (w.widthM / 2) * S;
    const sw = sidewalkM(w.hw) * S;
    const lat = -(half + sw * 0.5);
    busStopGeometry(BT, { x: X[i], z: Z[i], y: net.surfaceY(i, lat), dx: dx / L, dz: dz / L, side: -1, half, sw });
    busStops++;
  }
  // ---- medians: a thin painted or planted central strip where a wide way
  // has room beyond its lanes (a marked central area; topology untouched)
  const MD = newT();
  const medBase = lin(0xb9b4aa);
  const medGreen = lin(0x4f6a3a);
  let medians = 0;
  for (const w of net.ways) {
    if (!w.car || w.ow !== 0 || w.total < 3 || w.tunnel || w.bridge) continue;
    const half = (w.widthM / 2) * S;
    const room = half - (w.total / 2) * w.cls.laneM * S;
    if (room < 0.1 || w.len < 30 * S) continue;
    const mh = room >= 0.3 ? Math.min(0.35, room * 0.8) : Math.min(0.3, Math.max(0.16, room * 1.6));
    const s0 = 5 * S;
    const s1 = w.len - 5 * S;
    let a = w.start;
    while (a < w.start + w.n - 2 && net.C[a] < s0) a++;
    let b = a;
    while (b < w.start + w.n - 1 && net.C[b] < s1) b++;
    if (b - a < 1) continue;
    if (room >= 0.3) {
      strip(MD, net, a, b, 0, mh + 0.12 * S, RIBBON_LIFT + 0.04, medBase, 0);
      strip(MD, net, a, b, 0, mh, RIBBON_LIFT + 0.075, medGreen, 0);
    } else {
      strip(MD, net, a, b, 0, mh, RIBBON_LIFT + 0.025, medGreen, 0);
    }
    medians++;
  }
  // ---- traffic lights: a signal pole with a three-aspect head on each arm
  // of the busiest painted junctions of the centre
  const LT = newT();
  const TL_R = 320;
  const junc = [];
  for (let n = 0; n < net.nNodes; n++) {
    const nw = net.nodeWays[n];
    if (nw.length < 6) continue;
    const p0 = nw[1];
    if (HID[p0]) continue;
    const jx = X[p0];
    const jz = Z[p0];
    if (jx * jx + jz * jz > TL_R * TL_R) continue;
    const arms = [];
    const seen = new Set();
    let maxRank = -1;
    for (let k = 0; k < nw.length; k += 2) {
      const wi = nw[k];
      if (seen.has(wi)) continue;
      seen.add(wi);
      const w = net.ways[wi];
      if (!paintArm(w)) continue;
      const rank = RANK[w.hw] ?? 0;
      if (rank > maxRank) maxRank = rank;
      arms.push({ w, pi: nw[k + 1] });
    }
    if (arms.length < 3 || maxRank < 3) continue;
    junc.push({ arms, score: arms.length * 4 + maxRank });
  }
  junc.sort((a, b) => b.score - a.score);
  let signals = 0;
  for (let ji = 0; ji < junc.length && signals < 40; ji++) {
    for (const { w, pi } of junc[ji].arms) {
      if (signals >= 40) break;
      const j = pi <= w.start ? pi + 1 : pi - 1;
      if (j < w.start || j > w.start + w.n - 1) continue;
      let dx = X[j] - X[pi];
      let dz = Z[j] - Z[pi];
      const L = Math.hypot(dx, dz);
      if (L < 1e-5) continue;
      dx /= L;
      dz /= L;
      const half = (w.widthM / 2) * S;
      const lat = half + 0.5 * S;
      const x = X[pi] + dz * lat;
      const z = Z[pi] - dx * lat;
      const y = net.surfaceY(pi, lat) + RIBBON_LIFT + 0.02;
      trafficLightGeometry(LT, { x, z, y, dx, dz });
      signals++;
    }
  }
  const detailMeshes = [];
  const addDetail = (T, name, units, color) => {
    if (!T.idx.length) return 0;
    const m = T.pat
      ? calcadaMaterial({ polygonOffsetUnits: units, roughness: 0.9, lite })
      : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: color ? 0.7 : 0.9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: units });
    materials.push(m);
    const mesh = new THREE.Mesh(geometryOf(T), m);
    mesh.name = name;
    mesh.receiveShadow = true;
    detail.add(mesh);
    detailMeshes.push(mesh);
    return T.idx.length / 3;
  };
  // sidewalks under the carriageways (so crossings stay asphalt), markings on top
  const swTris = addDetail(SW, 'sidewalks', -1.5, false);
  const mTris = addDetail(MT, 'lane-markings', -12, true);
  const iTris = addDetail(IT, 'roundabout-islands', -10, false);
  const bTris = addDetail(BT, 'bus-stops', -13, true);
  const mdTris = addDetail(MD, 'medians', -8, false);
  const ltTris = addDetail(LT, 'traffic-lights', -20, true);
  const busMesh = detail.getObjectByName('bus-stops');
  if (busMesh) busMesh.castShadow = true;
  const tlMesh = detail.getObjectByName('traffic-lights');
  if (tlMesh) tlMesh.castShadow = true;

  for (const [kind, st] of Object.entries(STYLE)) {
    const arr = buckets[kind];
    counts[kind] = arr.length / 6;
    if (arr.length) addLine(kind, st, arr);
  }
  function addLine(kind, st, arr) {
    const geo = new LineSegmentsGeometry();
    geo.setPositions(arr);
    const mat = new LineMaterial({
      color: st.color,
      linewidth: st.px,
      transparent: true,
      opacity: st.opacity,
      depthWrite: false,
      dashed: !!st.dashed,
      dashSize: 1.5,
      gapSize: 1.2,
    });
    mat.toneMapped = false;
    mat.fog = true;
    materials.push(mat);
    const line = new LineSegments2(geo, mat);
    if (st.dashed) line.computeLineDistances();
    line.renderOrder = order++;
    line.frustumCulled = false;
    line.name = `road-${kind}`;
    group.add(line);
    lines[kind] = line;

    if (st.glow) {
      const glowMat = new LineMaterial({
        color: st.color,
        linewidth: st.px * 3,
        transparent: true,
        opacity: 0.09,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      glowMat.toneMapped = false;
      glowMat.fog = true;
      materials.push(glowMat);
      const glow = new LineSegments2(geo, glowMat);
      glow.renderOrder = order++;
      glow.frustumCulled = false;
      glow.name = `road-${kind}-glow`;
      group.add(glow);
      glows.push(glowMat);
    }
  }
  // the tunnels: a faint dashed line over the ground where they run
  let hint = null;
  if (hintArr.length) {
    const geo = new LineSegmentsGeometry();
    geo.setPositions(hintArr);
    const mat = new LineMaterial({ color: 0xf3d7a8, linewidth: 1.3, transparent: true, opacity: 0.32, depthWrite: false, dashed: true, dashSize: 2.2, gapSize: 2.2 });
    mat.toneMapped = false;
    mat.fog = true;
    materials.push(mat);
    hint = new LineSegments2(geo, mat);
    hint.computeLineDistances();
    hint.renderOrder = order++;
    hint.frustumCulled = false;
    hint.name = 'road-tunnel-hint';
    group.add(hint);
  }
  counts.ribbonTriangles = ribbonTris;
  counts.structureTriangles = structTris;
  counts.detailTriangles = swTris + mTris + iTris + bTris + mdTris + ltTris;
  counts.crossings = crossings;
  counts.mouthMarkings = mouths;
  counts.corners = corners;
  counts.medians = medians;
  counts.signals = signals;
  counts.busStops = busStops;
  counts.bridges = net.bridges.length;
  counts.archBridges = archBridges;
  counts.tunnels = net.tunnels.length;
  counts.portals = net.portals.length;
  counts.embankments = embankments;
  counts.portalsDrawn = net.portals.length - portalsOpen;
  counts.roundabouts = rings.length;
  counts.tunnelHint = hintArr.length / 6;
  counts.calcadaWays = calcadaWays;

  const lamps = streetLamps(net);
  if (lamps) group.add(lamps);
  counts.lamps = lamps ? lamps.geometry.attributes.position.count : 0;

  if (hint) legendToggle((on) => api.setTunnelHint(on));

  // Every mesh and line set here spans the whole city: each draws only the
  // grid cells in view (cell-runs.js; the shadow camera's too for the
  // structures, which cast). 1 km cells, at most 3 draws per object; over the
  // whole city it is one draw each, as before. The one-time sort of each
  // object waits for prepareCells(), which main.js calls one object per idle
  // slot after `ready`; until then an object draws whole. The geometry is
  // taken now: should anything later give a line another geometry, that line
  // draws whole (cell-runs.js). Here tiles.js draws the ring's streets as
  // lines of its own and leaves the core's lines alone.
  const culler = createCellCuller();
  const pendingCells = [];
  group.traverse((o) => {
    if (o !== group && !o.isPoints && (o.isMesh || o.isLineSegments2)) pendingCells.push([o, o.geometry]);
  });

  let detailOn = true;
  const api = {
    group,
    counts,
    net,
    // the constant-width lines by kind, and the primary glow materials: the
    // streamed tiles (src/tiles.js) draw their main streets with the same
    // materials, so night, bloom and view-distance changes reach them too
    lines,
    glows,
    // w, h: CSS pixels; dpr: gl_PointSize counts device pixels
    setResolution(w, h, dpr = 1) {
      for (const m of materials) if (m.isLineMaterial) m.resolution.set(w, h);
      if (lamps) lamps.material.uniforms.uHeight.value = h * dpr;
    },
    // 0 day .. 1 night: lamps on; the unlit street surfaces and the minor
    // lines darken with the land, the main streets keep a soft glow
    setNight(w) {
      if (Math.abs(w - lastNight) < 0.005) return;
      lastNight = w;
      applyOpacity();
      for (const g of glows) g.opacity = 0.09 + 0.05 * w;
      if (lamps) {
        lamps.material.uniforms.uNight.value = w;
        lamps.visible = w > 0.02;
      }
    },
    // with post-processing, the main streets' core and glow go above the
    // bloom threshold (linear HDR); without it they keep their plain colours
    setBloom(on) {
      bloomOn = !!on;
      applyBloom();
    },
    // camera distance to the orbit target: in a close-up the constant-width
    // lines step back and the lit street surfaces carry the streets; the
    // markings, sidewalks and islands show only there
    setViewDistance(d) {
      const k = THREE.MathUtils.smoothstep(d, 60, 420);
      // from far away the whole network is on screen at once: less glow
      const far = THREE.MathUtils.smoothstep(d, 1800, 5000);
      if (Math.abs(far - lastFar) > 0.02) {
        lastFar = far;
        applyBloom();
      }
      const on = d < DETAIL_U;
      if (on !== detailOn) {
        detailOn = on;
        detail.visible = on;
      }
      if (Math.abs(k - lastClose) < 0.01) return;
      lastClose = k;
      applyOpacity();
    },
    // the thin blue river line is for the far view; up close the water
    // surface shows the river at its width
    setWaterLine(visible) {
      if (lines.water) lines.water.visible = visible;
    },
    // the dashed tunnel hint (Legend)
    setTunnelHint(on) {
      hintOn = !!on;
      if (hint) hint.visible = hintOn;
    },
    // once a frame before the render: the view and the sun's shadow camera
    // (its matrices for this frame), or null without a shadow pass
    updateCells(camera, shadowCamera = null) {
      culler.update(camera, shadowCamera);
    },
    // sort up to `n` more objects into cells; returns how many still wait
    // (fat lines: 30 units around each cell for their width on screen and
    // the glow)
    prepareCells(n = Infinity) {
      for (let k = 0; k < n && pendingCells.length; k++) {
        const [o, geometry] = pendingCells.shift();
        culler.add(o, { cell: 250, maxRuns: 3, pad: o.isLineSegments2 ? 30 : 0, geometry });
      }
      return pendingCells.length;
    },
    get cellStats() {
      return culler.stats;
    },
  };
  return api;
}

// Rings of roundabout ways: closed ways, or one-way pieces chained end node
// to start node until they close. Returns [{ pts: [global point], halfM }].
function roundaboutRings(net) {
  const rings = [];
  const pieces = [];
  net.ways.forEach((w, wi) => {
    if (w.t.jn !== 'roundabout' && w.t.jn !== 'circular') return;
    if (w.closed) {
      const pts = [];
      for (let i = w.start; i < w.start + w.n - 1; i++) pts.push(i);
      if (pts.length >= 3) rings.push({ pts, halfM: w.widthM / 2 });
      return;
    }
    const a = net.endNode(w, 0);
    const b = net.endNode(w, 1);
    if (a >= 0 && b >= 0) pieces.push({ wi, a, b, used: false });
  });
  const byStart = new Map();
  for (const p of pieces) {
    if (!byStart.has(p.a)) byStart.set(p.a, []);
    byStart.get(p.a).push(p);
  }
  for (const p0 of pieces) {
    if (p0.used) continue;
    const chain = [p0];
    p0.used = true;
    let end = p0.b;
    let ok = false;
    for (let guard = 0; guard < 16; guard++) {
      if (end === p0.a) {
        ok = true;
        break;
      }
      const next = (byStart.get(end) || []).find((q) => !q.used);
      if (!next) break;
      next.used = true;
      chain.push(next);
      end = next.b;
    }
    if (!ok) continue;
    const pts = [];
    let half = 0;
    for (const p of chain) {
      const w = net.ways[p.wi];
      half = Math.max(half, w.widthM / 2);
      for (let i = w.start; i < w.start + w.n - 1; i++) pts.push(i);
    }
    // a ring must be round enough to hold an island
    if (pts.length >= 3) rings.push({ pts, halfM: half });
  }
  return rings;
}

// The Legend (index.html #legend): a switch for the tunnel hint, added here
// so the markup stays as it is
function legendToggle(onChange) {
  if (typeof document === 'undefined') return;
  const list = document.querySelector('#legend .legend-list');
  if (!list || list.querySelector('.legend-tunnels')) return;
  const label = { ru: 'тоннели (пунктир)', pt: 'túneis (tracejado)', en: 'tunnels (dashed)' }[language] || 'tunnels';
  const li = document.createElement('li');
  li.className = 'legend-tunnels';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.setAttribute('aria-pressed', 'true');
  btn.style.cssText = 'all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:inherit';
  btn.innerHTML = '<svg viewBox="0 0 24 8" aria-hidden="true" width="24" height="8"><line x1="1" y1="4" x2="23" y2="4" stroke="#f3d7a8" stroke-width="1.6" stroke-dasharray="3 3" /></svg>';
  btn.append(document.createTextNode(label));
  btn.addEventListener('click', () => {
    const on = btn.getAttribute('aria-pressed') !== 'true';
    btn.setAttribute('aria-pressed', String(on));
    btn.style.opacity = on ? '1' : '0.45';
    onChange(on);
  });
  li.append(btn);
  list.append(li);
}

// Street lamps along the main and secondary streets: one Points draw, warm
// sodium glow, only at night. Every LAMP_M metres, alternating sides; on the
// decks at the parapets; none in the tunnels. streetscape.js stands a post
// under each glow near the camera (lampSites), and adds the lanterns of the
// pedestrian streets with the same glow (lampGlow).
const LAMP_M = 34;
export const LAMP_HEIGHT_M = 7;
// [x, y, z, ...] world: the glow points, LAMP_HEIGHT_M over the surface
export function lampSites(net) {
  const pos = [];
  const { X, Z, Y, C, HID } = net;
  for (const w of net.ways) {
    if ((w.kind !== 'primary' && w.kind !== 'secondary') || w.tunnel) continue;
    const half = (w.widthM / 2 + 1.2) * S;
    const step = LAMP_M * S;
    let s = step * 0.5;
    let side = 1;
    let i = w.start;
    const end = w.start + w.n - 1;
    while (s < w.len) {
      while (i < end - 1 && C[i + 1] < s) i++;
      if (!HID[i]) {
        const L = Math.max(1e-6, C[i + 1] - C[i]);
        const u = (s - C[i]) / L;
        const ux = (X[i + 1] - X[i]) / L;
        const uz = (Z[i + 1] - Z[i]) / L;
        const x = X[i] + ux * (s - C[i]) - uz * half * side;
        const z = Z[i] + uz * (s - C[i]) + ux * half * side;
        pos.push(x, Y[i] + (Y[i + 1] - Y[i]) * u + LAMP_HEIGHT_M * S, z);
      }
      side = -side;
      s += step;
    }
  }
  return pos;
}
function streetLamps(net) {
  return lampGlow(lampSites(net));
}
// The warm glow of lamps at night: one Points draw. sizeU: the glow's size
// in world units (2.4: about 10 m); name: the object's name.
export function lampGlow(pos, { sizeU = 2.4, name = 'street-lamps', maxPx = 12 } = {}) {
  if (!pos.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeBoundingSphere();
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uNight: { value: 0 }, uHeight: { value: 900 } },
    vertexShader: /* glsl */ `
      uniform float uHeight;
      varying float vFade;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float d = -mv.z;
        // a small glow in perspective (about 10 m), 1.5 .. 12 px
        gl_PointSize = clamp(${sizeU.toFixed(2)} * projectionMatrix[1][1] * uHeight * 0.5 / d, 1.5, ${maxPx.toFixed(1)});
        vFade = 1.0 - smoothstep(2500.0, 6000.0, d);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uNight;
      varying float vFade;
      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float r = dot(p, p);
        if (r > 1.0) discard;
        float core = exp(-r * 12.0);
        float halo = exp(-r * 3.0) * 0.22;
        vec3 sodium = vec3(1.0, 0.58, 0.24);
        gl_FragColor = vec4(sodium * (core * 2.4 + halo) * uNight * vFade, 1.0);
      }`,
  });
  mat.toneMapped = false;
  const pts = new THREE.Points(geo, mat);
  pts.name = name;
  // point sizes follow the real drawing buffer, whatever set the pixel
  // ratio (the 2x quality mode, a postcard capture)
  const _db = new THREE.Vector2();
  pts.onBeforeRender = (renderer) => {
    const t = renderer.getRenderTarget();
    mat.uniforms.uHeight.value = t ? t.height : renderer.getDrawingBufferSize(_db).y;
  };
  pts.frustumCulled = false;
  pts.visible = false;
  pts.renderOrder = 30;
  return pts;
}
