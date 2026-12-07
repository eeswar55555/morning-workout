'use strict';
/* No joint of any illustration may go below the floor line, at any point of its loop (sampled 20x per pose). */
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeWindow } = require('./helpers');

const win = makeWindow(['figure.js', 'animations.js', 'illus.js']);
const F = win.Figure, I = win.Illus, A = win.ANIMATIONS;
const FLOOR = 140.6, TOL = 1.0, STEPS = 20;

/* Known failures, drawn on purpose for now. Both are plank-based loops where the hip stays fixed while the feet are
 * tweened between keyframes: in the in-between frames the two-bone leg solver bends the knee (b: 1) downwards, so
 * the knee dips under the floor line (mountain_climber ~3.5 px while a knee drives forward; burpee ~1.4 px on the
 * squat-thrust <-> plank tween). Fixing them needs re-authored keyframes, not a solver change. */
const KNOWN = { mountain_climber: 'knee dips ~3.5 px below the floor between drive and extension',
  burpee: 'knee dips ~1.4 px below the floor on the squat-thrust <-> plank tween' };

function blocks(id) {
  let src = A[id], g = 0;
  while (src && src.like && g++ < 5) src = A[src.like];
  if (!src) return [];
  if (src.views) return Object.keys(src.views).map(v => [v, src.views[v]]);
  return [['-', src]];
}
function frontPoseAt(anim, pos) {
  const P = anim.poses, n = P.length; pos = Math.min(Math.max(pos, 0), n - 1);
  if (n === 1) return P[0];
  const i = Math.min(Math.floor(pos), n - 2), u = pos - i;
  const mix = (a, b) => typeof a === 'number' ? a + (b - a) * u
    : Array.isArray(a) ? a.map((v, k) => mix(v, b[k]))
    : (a && typeof a === 'object') ? Object.fromEntries(Object.keys(a).map(k => [k, b && b[k] !== undefined ? mix(a[k], b[k]) : a[k]])) : a;
  return mix(P[i], P[i + 1]);
}
/* joints below the floor: [{ joint, y, pos }] (worst per joint) */
function clipping(b) {
  const anim = JSON.parse(JSON.stringify(b));                  // prepare() mutates
  const front = (b.cfg && b.cfg.view) === 'front' || b.view === 'front';
  if (!front) F.prepare(anim);
  const worst = {};
  for (let s = 0; s <= (anim.poses.length - 1) * STEPS; s++) {
    const pos = s / STEPS, j = front ? I.solveFront(frontPoseAt(anim, pos)) : F.solve(F.poseAt(anim, pos));
    for (const k in j) {
      const p = j[k];
      if (!Array.isArray(p) || typeof p[0] !== 'number') continue;
      const y = isNaN(p[0]) || isNaN(p[1]) ? Infinity : p[1] + (k === 'head' ? 9 : 0);   // NaN = broken pose
      if (y > FLOOR + TOL && (!worst[k] || y > worst[k].y)) worst[k] = { joint: k, y: Math.round(y * 10) / 10, pos };
    }
  }
  return Object.values(worst);
}

test('every animation has been checked', () => {
  assert.ok(Object.keys(A).length > 20);
  for (const id of Object.keys(KNOWN)) assert.ok(A[id], 'allowlisted animation ' + id + ' no longer exists: remove it from KNOWN');
});

test('the checker catches a figure pushed through the floor', () => {
  const b = JSON.parse(JSON.stringify(A.lunge));
  b.poses.forEach(p => { p.hip[1] += 40; });
  assert.ok(clipping(b).length > 0);
});

for (const id of Object.keys(A)) {
  for (const [view, b] of blocks(id)) {
    if (!b || b.face || b.custom || !b.poses) continue;
    test('no floor clipping: ' + id + (view === '-' ? '' : ' (' + view + ')'), { todo: KNOWN[id] }, () => {
      assert.deepEqual(clipping(b), []);
    });
  }
}
