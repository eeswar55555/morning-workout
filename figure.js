/* figure.js — a tiny "mannequin" animation engine (no libraries, works offline).
 *
 * A figure is drawn from a side view, facing right. Each exercise has an `anim`
 * made of a few key poses; the engine blends between them.
 *
 * Pose fields (angles in degrees: 0 = straight down, 90 = right, 180 = up, 270/-90 = left)
 *   hip : [x, y]            hip position (ground is y = 140)
 *   t   : angle | [lo, hi]  hip -> shoulder direction (two numbers = curved spine)
 *   h   : angle             neck direction (default = along the torso)
 *   hf  : angle             which way the face points, same scale as h (default = along the neck; 180 = eyes level)
 *   hl  : 0..1              neck length factor (default 1; < 1 = head tipped towards / away from the viewer)
 *   aN, aF : near / far arm   -> [upperArm, foreArm] angles   OR  {to:[x,y], b:+1|-1}  (hand target)
 *   lN, lF : near / far leg   -> [thigh, shin] angles         OR  {to:[x,y], b:+1|-1}  (ankle target)
 *            angle form may add length factors [a1, a2, s1, s2] for a bone pointing towards / away from the viewer
 *   fN, fF : foot angle (default 90 = flat on the floor, 40 = on tiptoe)
 *   b = which way the elbow / knee bends (+1 = forward for a leg pointing down, -1 = backward)
 */
(function (root) {
  'use strict';

  var G = 140, VW = 260, VH = 176;   // view box is 260 x 176, starting 16 above y=0
  var LEN = { lo: 20, hi: 22, ua: 22, fa: 20, th: 32, sh: 30, ft: 11, hd: 13 };
  var rad = function (d) { return d * Math.PI / 180; };
  var dir = function (a) { return [Math.sin(rad(a)), Math.cos(rad(a))]; };
  var mv = function (p, a, l) { var d = dir(a); return [p[0] + d[0] * l, p[1] + d[1] * l]; };
  var ang = function (p, q) { return Math.atan2(q[0] - p[0], q[1] - p[1]) * 180 / Math.PI; };
  var lerp = function (a, b, u) { return a + (b - a) * u; };

  /* two-bone inverse kinematics: returns [joint, end] */
  function ik(S, T, l1, l2, bend) {
    var dx = T[0] - S[0], dy = T[1] - S[1];
    var d = Math.hypot(dx, dy) || 1e-6;
    var dd = Math.min(Math.max(d, Math.abs(l1 - l2) + 0.01), l1 + l2 - 0.01);
    var ux = dx / d, uy = dy / d;
    var a = (l1 * l1 - l2 * l2 + dd * dd) / (2 * dd);
    var h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    var b = bend || 1;
    return [
      [S[0] + ux * a + uy * b * h, S[1] + uy * a - ux * b * h],
      [S[0] + ux * dd, S[1] + uy * dd]
    ];
  }

  function limb(root, spec, l1, l2) {
    if (Array.isArray(spec)) {
      var j = mv(root, spec[0], l1 * (spec[2] != null ? spec[2] : 1));
      return [j, mv(j, spec[1], l2 * (spec[3] != null ? spec[3] : 1))];
    }
    return ik(root, spec.to, l1, l2, spec.b);
  }

  function tArr(t) { return Array.isArray(t) ? t : [t, t]; }

  /* turn one pose into joint positions */
  function solve(p) {
    var tt = tArr(p.t);
    var hip = p.hip;
    var mid = mv(hip, tt[0], LEN.lo);
    var sh = mv(mid, tt[1], LEN.hi);
    var head = mv(sh, p.h != null ? p.h : tt[1], LEN.hd * (p.hl != null ? p.hl : 1));
    var aN = limb(sh, p.aN, LEN.ua, LEN.fa), aF = limb(sh, p.aF || p.aN, LEN.ua, LEN.fa);
    var lN = limb(hip, p.lN, LEN.th, LEN.sh), lF = limb(hip, p.lF || p.lN, LEN.th, LEN.sh);
    var fN = p.fN != null ? p.fN : 90, fF = p.fF != null ? p.fF : 90;
    return {
      hip: hip, mid: mid, sh: sh, head: head, hf: p.hf != null ? p.hf : null,
      elN: aN[0], haN: aN[1], elF: aF[0], haF: aF[1],
      knN: lN[0], anN: lN[1], knF: lF[0], anF: lF[1],
      toN: mv(lN[1], fN, LEN.ft), toF: mv(lF[1], fF, LEN.ft)
    };
  }

  /* make every pose of an anim use the same kind of spec per limb (angles vs targets) */
  function prepare(anim) {
    if (anim._ready || anim.custom) { anim._ready = true; return anim; }
    var poses = anim.poses;
    ['aN', 'aF', 'lN', 'lF'].forEach(function (k) {
      var isArm = k[0] === 'a';
      var kinds = poses.map(function (p) { var s = p[k] || (k[1] === 'F' ? p[k[0] + 'N'] : null); return Array.isArray(s) ? 'fk' : 'ik'; });
      var mixed = kinds.indexOf('fk') >= 0 && kinds.indexOf('ik') >= 0;
      if (!mixed) return;
      var prev = null;
      poses.forEach(function (p) {
        var s = p[k] || p[k[0] + 'N'];
        if (Array.isArray(s)) { prev = s; return; }
        var j = solve(p);
        var root = isArm ? j.sh : j.hip;
        var joint = j[(isArm ? 'el' : 'kn') + k[1]], end = j[(isArm ? 'ha' : 'an') + k[1]];
        var a1 = ang(root, joint), a2 = ang(joint, end);
        if (prev) { a1 += 360 * Math.round((prev[0] - a1) / 360); a2 += 360 * Math.round((prev[1] - a2) / 360); }
        p[k] = [a1, a2];
        prev = p[k];
      });
    });
    anim._ready = true;
    return anim;
  }

  function mixLimb(a, b, u) {
    var s = function (l, i) { return l[i] != null ? l[i] : 1; };
    if (Array.isArray(a)) return [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(s(a, 2), s(b, 2), u), lerp(s(a, 3), s(b, 3), u)];
    return { to: [lerp(a.to[0], b.to[0], u), lerp(a.to[1], b.to[1], u)], b: a.b };
  }
  function mixPose(A, B, u) {
    var ta = tArr(A.t), tb = tArr(B.t);
    var ha = A.h != null ? A.h : ta[1], hb = B.h != null ? B.h : tb[1];
    var r = {
      hip: [lerp(A.hip[0], B.hip[0], u), lerp(A.hip[1], B.hip[1], u)],
      t: [lerp(ta[0], tb[0], u), lerp(ta[1], tb[1], u)],
      h: lerp(ha, hb, u),
      hl: lerp(A.hl != null ? A.hl : 1, B.hl != null ? B.hl : 1, u),
      fN: lerp(A.fN != null ? A.fN : 90, B.fN != null ? B.fN : 90, u),
      fF: lerp(A.fF != null ? A.fF : 90, B.fF != null ? B.fF : 90, u)
    };
    if (A.hf != null || B.hf != null) r.hf = lerp(A.hf != null ? A.hf : ha, B.hf != null ? B.hf : hb, u);
    ['aN', 'aF', 'lN', 'lF'].forEach(function (k) {
      var a = A[k] || A[k[0] + 'N'], b = B[k] || B[k[0] + 'N'];
      r[k] = mixLimb(a, b, u);
    });
    return r;
  }

  /* position along the pose list (0 .. n-1) -> blended pose */
  function poseAt(anim, pos) {
    prepare(anim);
    var P = anim.poses, n = P.length;
    pos = Math.min(Math.max(pos, 0), n - 1);
    var i = Math.min(Math.floor(pos), n - 2);
    if (n === 1) return P[0];
    return mixPose(P[i], P[i + 1], pos - i);
  }

  /* cycle fraction u (0..1) -> position along the pose list */
  function cyclePos(anim, u) {
    var n = anim.poses ? anim.poses.length : 2;
    u = ((u % 1) + 1) % 1;
    if (anim.mode === 'cycle') return u * (n - 1);
    var f = anim.down || 0.5;                       // share of the rep spent going to the last pose
    var s = u < f ? u / f : (1 - u) / (1 - f);
    s = 0.5 - 0.5 * Math.cos(Math.PI * s);          // ease in and out
    return s * (n - 1);
  }

  /* ---------- props (furniture) ---------- */
  var props = {
    chair: function (x, seatY, back) {          // back: x of the backrest, seat extends to the right of it
      return [
        { t: 'rect', x: x, y: seatY, w: 42, h: 4, c: 'furn' },
        { t: 'rect', x: x, y: seatY - 46, w: 4, h: 50, c: 'furn' },
        { t: 'rect', x: x + 3, y: seatY + 4, w: 4, h: G - seatY - 4, c: 'furn2' },
        { t: 'rect', x: x + 35, y: seatY + 4, w: 4, h: G - seatY - 4, c: 'furn2' }
      ];
    },
    wallLeft: function (x) { return [{ t: 'rect', x: x - 600, y: -300, w: 600, h: G + 300, c: 'wall' }, { t: 'line', x1: x, y1: -300, x2: x, y2: G, c: 'wallEdge' }]; },
    wallRight: function (x) { return [{ t: 'rect', x: x, y: -300, w: 600, h: G + 300, c: 'wall' }, { t: 'line', x1: x, y1: -300, x2: x, y2: G, c: 'wallEdge' }]; },
    table: function (x, y, w) { return [{ t: 'rect', x: x, y: y, w: w, h: 5, c: 'furn' }, { t: 'rect', x: x + w - 8, y: y + 5, w: 5, h: G - y - 5, c: 'furn2' }, { t: 'rect', x: x + 3, y: y + 5, w: 5, h: G - y - 5, c: 'furn2' }]; },
    step: function (x, y, w) { return [{ t: 'rect', x: x, y: y, w: w, h: G - y, c: 'furn' }]; },
    mat: function (x1, x2) { return [{ t: 'rect', x: x1, y: G - 1, w: x2 - x1, h: 4, c: 'mat' }]; },
    post: function (x) { return [{ t: 'rect', x: x, y: 8, w: 9, h: G - 8, c: 'furn' }]; },
    towel: function (x1, x2) { return [{ t: 'rect', x: x1, y: G - 2, w: x2 - x1, h: 4, c: 'mat' }]; }
  };

  /* ---------- helpers for common body shapes ---------- */
  /* a straight body line (plank / push-up): feet at `ankle`, rising `theta` degrees toward the head */
  function line(ankle, theta) {
    var L = LEN.th + LEN.sh, r = rad(theta);
    return { hip: [ankle[0] + L * Math.cos(r), ankle[1] - L * Math.sin(r)], t: 90 + theta };
  }

  /* Figure.create(svg) (the drawing) is provided by illus.js, which must load after this file. */
  root.Figure = { solve: solve, poseAt: poseAt, cyclePos: cyclePos, prepare: prepare, props: props, line: line, G: G, VW: VW, VH: VH, LEN: LEN };
})(window);
