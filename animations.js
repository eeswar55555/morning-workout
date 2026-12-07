/* animations.js — how each exercise MOVES. Pure presentation; everything else about an exercise lives in data/exercises/*.json.
 *
 * ANIMATIONS[exerciseId] = {
 *   poses: [...]        key poses the figure moves between (side format: see figure.js; front format: see illus.js)
 *   props: ...          optional scenery: P.mat / P.chair / P.table / P.wallLeft / P.wallRight / P.step / P.post / P.towel
 *   mode: 'cycle'       optional: loop through the poses instead of down-and-back
 *   dynamic: true       optional: keep animating during timed exercises
 *   cfg: {              optional drawing options
 *     view: 'front'       viewpoint (default 'side')        track: joint the motion arrow follows (hip, sh, haN, anN, knN, haL ...)
 *     arrow: false        hide the motion arrow             ghost: false  hide the end-position outline        equip: 'dumbbell' | 'barbell'
 *   }
 * }
 * or { like: 'other_exercise_id' } to reuse another exercise's picture.
 *
 * Multi-view (switchable teaching angles — see SPEC-anim-multi-view):
 *   {
 *     defaultView: 'side',
 *     views: {
 *       side:  { poses: [...], props: ..., cfg: {...} },
 *       front: { cfg: { view: 'front' }, poses: [...] },
 *       'close-up': { face: { ... } }   // optional; face pipeline
 *     }
 *   }
 * Legacy single-view entries (poses / face at the top level) keep working unchanged.
 *
 * The muscles that get tinted come from primaryMuscles / secondaryMuscles in the exercise library, not from here.
 * An exercise with no entry here still works: the app shows a neutral placeholder. To add a picture, add an entry whose
 * key is the exercise id (an existing entry to copy is the easiest start), then preview it in gallery.html.
 */
(function (root) {
  'use strict';
  var F = root.Figure, P = F.props, LEN = F.LEN || { th: 32, sh: 30 };   // the data validator loads this file with a stub Figure

  /* ---------- reusable body positions ---------- */
  function stand(x, extra) {            // standing, feet flat, legs straight
    var p = { hip: [x, 74.5], t: 180, lN: { to: [x, 136], b: 1 }, lF: { to: [x + 8, 136], b: 1 } };
    for (var k in extra) p[k] = extra[k];
    return p;
  }
  function all4(extra) {                // on hands and knees ("tabletop")
    var p = { hip: [100, 104], t: 104, h: 100, aN: { to: [141, 136], b: -1 }, aF: { to: [134, 136], b: -1 },
      lN: { to: [70, 136], b: 1 }, lF: { to: [64, 136], b: 1 }, fN: 270, fF: 270 };
    for (var k in extra) p[k] = extra[k];
    return p;
  }
  function lying(extra) {               // on your back, head to the left
    var p = { hip: [102, 131], t: 270, h: 270, aN: [95, 95], aF: [95, 95] };
    for (var k in extra) p[k] = extra[k];
    return p;
  }
  function mix(base, extra) { var o = {}, k; for (k in base) o[k] = base[k]; for (k in extra) o[k] = extra[k]; return o; }
  /* angle limb [a1, a2, s1, s2] through given joint points (bones that point towards / away from the viewer look shorter) */
  function thru(rootP, joint, end, l1, l2) {
    var a = function (p, q) { return Math.atan2(q[0] - p[0], q[1] - p[1]) * 180 / Math.PI; };
    return [a(rootP, joint), a(joint, end), Math.hypot(joint[0] - rootP[0], joint[1] - rootP[1]) / l1, Math.hypot(end[0] - joint[0], end[1] - joint[1]) / l2];
  }
  function legThru(hip, knee, ankle) { return thru(hip, knee, ankle, LEN.th, LEN.sh); }
  /* a knees-up leg seen from the side, with the knee rolled `deg` towards / away from the viewer (it looks lower) */
  function rolledLeg(hip, ankle, deg) {
    var L = LEN, dx = ankle[0] - hip[0], dy = ankle[1] - hip[1], d = Math.hypot(dx, dy), ux = dx / d, uy = dy / d;
    var a = (L.th * L.th - L.sh * L.sh + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L.th * L.th - a * a)) * Math.cos(deg * Math.PI / 180);
    return legThru(hip, [hip[0] + ux * a + uy * h, hip[1] + uy * a - ux * h], ankle);
  }

  /* knee rolls seen from the feet: both knees swing left and right as one block around the planted feet,
     shoulders and arms stay flat on the mat. Custom drawing: u = cycle fraction. */
  function kneeRollsFromFeet(g, u, el) {
    var I = root.Illus, K = g._kr, svg = g.ownerSVGElement;
    var rot = function (p, c, deg) { var r = deg * Math.PI / 180, x = p[0] - c[0], y = p[1] - c[1]; return [c[0] + x * Math.cos(r) - y * Math.sin(r), c[1] + x * Math.sin(r) + y * Math.cos(r)]; };
    if (!K || !g.firstChild) {
      g.innerHTML = '';
      var thumb = !!(svg && svg.parentNode && /(^|\s)thumb(\s|$)/.test(svg.parentNode.className || ''));
      if (svg) svg.setAttribute('viewBox', thumb ? '50 50 160 108.3' : '45 31 170 115.1');
      if (g.parentNode) g.parentNode.removeAttribute('transform');
      K = g._kr = {};
      el('rect', { x: 52, y: 138.4, width: 156, height: 3, rx: 1.5, class: 'pr-mat' }, g);
      [-1, 1].forEach(function (s) {
        el('path', { class: 'sk', d: I.seg([130 + s * 30, 116], [130 + s * 70, 134], 4.3, 3) }, g);
        el('path', { class: 'sk', d: 'M' + (130 + s * 74) + ' 135.6m-3.6 0a3.6 3.6 0 1 0 7.2 0a3.6 3.6 0 1 0-7.2 0' }, g);
        el('path', { class: 'tee', d: I.seg([130 + s * 30, 115.5], [130 + s * 44, 121.5], 5.6, 5) }, g);
      });
      el('circle', { class: 'sk', cx: 130, cy: 88, r: 9.5 }, g);
      el('path', { class: 'hair', d: 'M120.6 87C120 79 125 76.6 130 76.6C135 76.6 140 79 139.4 87C137 82.5 134 81.6 130 81.6C126 81.6 123 82.5 120.6 87Z' }, g);
      el('path', { class: 'tee', d: 'M88 140.6C88 122 94 108 106 103C116 99.5 144 99.5 154 103C166 108 172 122 172 140.6Z' }, g);
      K.pelvis = el('path', { class: 'sh', d: 'M112 139C110 131 116 125.4 130 125.4C144 125.4 150 131 148 139Z' }, g);
      K.legs = [-1, 1].map(function () {
        var lg = el('g', {}, g);
        return { g: lg, thigh: el('path', { class: 'sk' }, lg), shorts: el('path', { class: 'sh' }, lg), shin: el('path', { class: 'sk' }, lg), shoe: el('path', { class: 'shoe' }, lg) };
      });
      if (!thumb) {
        var P = [130, 138], arc = [], i;
        for (i = 0; i <= 12; i++) arc.push(rot([130, 97], P, -34 + i * 68 / 12));
        el('path', { class: 'trail', d: 'M' + arc.map(function (p) { return p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join('L') }, g);
        [[arc[0], arc[1]], [arc[12], arc[11]]].forEach(function (A) {
          var dx = A[0][0] - A[1][0], dy = A[0][1] - A[1][1], l = Math.hypot(dx, dy); dx /= l; dy /= l;
          var p = A[0], tip = [p[0] + dx * 3.4, p[1] + dy * 3.4];
          el('path', { class: 'arrow', d: 'M' + tip.join(' ') + 'L' + (p[0] - dx * 1.8 - dy * 3.2) + ' ' + (p[1] - dy * 1.8 + dx * 3.2) + 'L' + (p[0] - dx * 1.8 + dy * 3.2) + ' ' + (p[1] - dy * 1.8 - dx * 3.2) + 'Z' }, g);
        });
        var t = el('text', { x: 130, y: 42, class: 'pr-label', 'text-anchor': 'middle', style: 'font-size:7px' }, g); t.textContent = 'Seen from your feet';
      }
    }
    var deg = 34 * Math.sin(2 * Math.PI * u), pv = [130, 138], sideTop = deg > 0 ? 0 : 1;
    K.pelvis.setAttribute('transform', 'rotate(' + (deg * 0.18).toFixed(1) + ' 130 136)');
    K.legs.forEach(function (L, k) {
      var s = k ? 1 : -1, hipJ = rot([130 + s * 8, 130], [130, 136], deg * 0.18), foot = [130 + s * 6, 136.4];
      var knee = rot([130 + s * 6.5, 104], pv, deg);
      L.thigh.setAttribute('d', I.seg(hipJ, knee, 7, 5));
      L.shorts.setAttribute('d', I.seg(hipJ, [hipJ[0] + (knee[0] - hipJ[0]) * 0.45, hipJ[1] + (knee[1] - hipJ[1]) * 0.45], 8, 7.4));
      L.shin.setAttribute('d', I.seg(foot, knee, 3.4, 4.8));
      var x = foot[0], y = foot[1];
      L.shoe.setAttribute('d', 'M' + (x - 5) + ' ' + (y + 1.6) + 'C' + (x - 5.6) + ' ' + (y - 3) + ' ' + (x - 2) + ' ' + (y - 4) + ' ' + x + ' ' + (y - 4) + 'C' + (x + 2) + ' ' + (y - 4) + ' ' + (x + 5.6) + ' ' + (y - 3) + ' ' + (x + 5) + ' ' + (y + 1.6) + 'C' + (x + 4) + ' ' + (y + 4) + ' ' + (x - 4) + ' ' + (y + 4) + ' ' + (x - 5) + ' ' + (y + 1.6) + 'Z');
    });
    if (K.top !== sideTop) { K.top = sideTop; g.appendChild(K.legs[sideTop].g); }
  }

  var up = F.line([105, 129], 52), dn = F.line([105, 129], 38);       // incline push-up body lines
  var wup = F.line([124, 136], 70), wdn = F.line([124, 136], 57);     // wall push-up body lines
  var plank = F.line([40, 133], 19.7), pushDn = F.line([40, 133], 4.4), forearm = F.line([40, 133], 10.5), forearm2 = F.line([40, 133], 10);
  var armsFloor = function (x) { return { aN: { to: [x, 135], b: -1 }, aF: { to: [x - 3, 135], b: -1 } }; };
  var legsPlank = { lN: { to: [40, 133], b: 1 }, lF: { to: [36, 133], b: 1 }, fN: 40, fF: 40 };
  var armsFwd = { aN: [85, 95], aF: [80, 90] };

  var LIST = {
    /* =================== WARM-UP =================== */
    /* Form briefs: docs/anim-briefs/cat_cow.md — whole-spine flex/extend, mild cow, straight arms */
    cat_cow: {
      defaultView: 'side',
      views: {
        side: {
          props: P.mat(40, 190),
          dynamic: true,
          poses: [
            all4({ t: 104, h: 100 }),
            all4({ t: [128, 82], h: 72 }),
            all4({ t: 104, h: 100 }),
            all4({ t: [90, 118], h: 122 })
          ]
        }
      }
    },
    /* Form briefs: docs/anim-briefs/{standing_side_bend,arm_circles,march_in_place}.md */
    standing_side_bend: {
      defaultView: 'front',
      views: {
        /* front: one arm overhead, opposite lean, square hips, no twist */
        front: {
          cfg: { view: 'front' },
          poses: [
            { hip: [130, 74.5], t: 0, h: 0, aL: [168, 172], aR: [8, 8], lL: { to: [9, 136] }, lR: { to: [9, 136] } },
            { hip: [134, 75], t: 12, h: 6, aL: [172, 176], aR: [10, 14], lL: { to: [10, 136] }, lR: { to: [8, 136] } }
          ]
        },
        /* side: pure lateral flexion plane; near arm up, far arm down (not double overhead) */
        side: {
          cfg: { track: 'sh' },
          poses: [
            stand(118, { aN: [170, 170], aF: [10, 10] }),
            stand(120, { t: 194, h: 186, aN: [170, 170], aF: [10, 10] })
          ]
        }
      }
    },
    /* docs/anim-briefs/thread_the_needle.md — hips stay up; palm-up thread; mild thoracic rotation */
    thread_the_needle: {
      defaultView: 'side',
      views: {
        side: {
          props: P.mat(40, 190),
          poses: [
            all4(),
            /* hips stay over the knees; near arm slides under, shoulder and temple come down onto the mat */
            all4({ t: 65, h: 55, aN: { to: [100, 136], b: -1 }, aF: { to: [134, 136], b: -1 } })
          ]
        }
      }
    },
    arm_circles: {
      defaultView: 'side',
      reverseSide2: true,
      views: {
        /* side: full slow circles; spine stays vertical at overhead (no lean-back) */
        side: {
          cfg: { arrow: true, track: 'haN' },
          mode: 'cycle',
          poses: [0, 90, 180, 270, 360].map(function (a) { return stand(118, { aN: [a, a], aF: [a - 10, a - 10] }); })
        },
        /* front: bilateral symmetry + square pelvis; path through sides/overhead */
        front: {
          cfg: { view: 'front', track: 'haL', arrow: true },
          mode: 'cycle',
          poses: [
            { hip: [130, 74.5], t: 0, h: 0, aL: [8, 8], lL: { to: [9, 136] } },
            { hip: [130, 74.5], t: 0, h: 0, aL: [90, 90], lL: { to: [9, 136] } },
            { hip: [130, 74.5], t: 0, h: 0, aL: [172, 172], lL: { to: [9, 136] } },
            { hip: [130, 74.5], t: 0, h: 0, aL: [90, 90], lL: { to: [9, 136] } },
            { hip: [130, 74.5], t: 0, h: 0, aL: [8, 8], lL: { to: [9, 136] } }
          ]
        }
      }
    },
    overhead_reach: { poses: [stand(118, { aN: [3, 3], aF: [-8, -8] }), stand(118, { aN: [177, 177], aF: [168, 168] })] },
    march_in_place: {
      defaultView: 'front',
      dynamic: true,
      views: {
        /* front: all FK angles (mixed FK/IK NaNs the blend). Contralateral arms. Mid-stance between peaks. */
        front: {
          cfg: { view: 'front' },
          mode: 'cycle',
          dynamic: true,
          poses: [
            { hip: [130, 74.5], t: 0, h: 0, aL: [16, 26], aR: [16, 26], lL: [6, 0], lR: [6, 0] },
            { hip: [130, 74.5], t: 0, h: 0, aL: [-22, -12], aR: [48, 62], lL: [70, 28], lR: [6, 0] },
            { hip: [130, 74.5], t: 0, h: 0, aL: [16, 26], aR: [16, 26], lL: [6, 0], lR: [6, 0] },
            { hip: [130, 74.5], t: 0, h: 0, aL: [48, 62], aR: [-22, -12], lL: [6, 0], lR: [70, 28] }
          ]
        },
        /* side: vertical torso, mid-thigh knee, flat stance foot (90°), contralateral arms */
        side: {
          cfg: { track: 'knN' },
          mode: 'cycle',
          dynamic: true,
          poses: [
            { hip: [118, 74.5], t: 180, lN: { to: [118, 136], b: 1 }, lF: { to: [126, 136], b: 1 }, fN: 90, fF: 90, aN: [14, 24], aF: [10, 20] },
            { hip: [118, 74.5], t: 180, lN: [68, -4], lF: { to: [126, 136], b: 1 }, fN: 40, fF: 90, aN: [-28, -12], aF: [48, 68] },
            { hip: [118, 74.5], t: 180, lN: { to: [118, 136], b: 1 }, lF: { to: [126, 136], b: 1 }, fN: 90, fF: 90, aN: [14, 24], aF: [10, 20] },
            { hip: [118, 74.5], t: 180, lN: { to: [118, 136], b: 1 }, lF: [68, -4], fN: 90, fF: 40, aN: [48, 68], aF: [-28, -12] }
          ]
        }
      }
    },

    /* =================== STRENGTH =================== */
    sit_to_stand: {
      cfg: { track: 'hip' },
      props: P.chair(82, 114),
      poses: [
        { hip: [98, 108], t: 172, aN: [85, 95], aF: [80, 90], lN: { to: [128, 136], b: 1 }, lF: { to: [134, 136], b: 1 } },
        { hip: [110, 100], t: 140, aN: [85, 95], aF: [80, 90], lN: { to: [128, 136], b: 1 }, lF: { to: [134, 136], b: 1 } },
        { hip: [121, 75], t: 180, aN: [85, 95], aF: [80, 90], lN: { to: [128, 136], b: 1 }, lF: { to: [134, 136], b: 1 } }
      ]
    },
    wall_sit: {
      props: P.wallLeft(100),
      poses: [
        { hip: [110, 75], t: 180, aN: [80, 90], aF: [75, 85], lN: { to: [128, 136], b: 1 }, lF: { to: [134, 136], b: 1 } },
        { hip: [108, 94], t: 180, aN: [80, 90], aF: [75, 85], lN: { to: [128, 136], b: 1 }, lF: { to: [134, 136], b: 1 } }
      ]
    },
    step_up: {
      props: P.step(130, 118, 55),
      poses: [
        { hip: [112, 75], t: 180, aN: [20, 10], aF: [10, 0], lN: { to: [118, 136], b: 1 }, lF: { to: [108, 136], b: 1 } },
        { hip: [124, 78], t: 170, aN: [30, 20], aF: [20, 10], lN: { to: [142, 114], b: 1 }, lF: { to: [108, 136], b: 1 } },
        { hip: [140, 52], t: 180, aN: [20, 10], aF: [10, 0], lN: { to: [142, 114], b: 1 }, lF: { to: [132, 114], b: 1 } }
      ]
    },
    incline_push_up: {
      cfg: { track: 'sh' },
      props: P.table(176, 90, 50),
      poses: [
        { hip: up.hip, t: up.t, aN: { to: [182, 86], b: -1 }, aF: { to: [178, 86], b: -1 }, lN: { to: [105, 129], b: 1 }, lF: { to: [101, 129], b: 1 }, fN: 50, fF: 50 },
        { hip: dn.hip, t: dn.t, aN: { to: [182, 86], b: -1 }, aF: { to: [178, 86], b: -1 }, lN: { to: [105, 129], b: 1 }, lF: { to: [101, 129], b: 1 }, fN: 50, fF: 50 }
      ]
    },
    wall_push_up: {
      cfg: { track: 'sh' },
      props: P.wallRight(196),
      poses: [
        { hip: wup.hip, t: wup.t, aN: { to: [192, 64], b: -1 }, aF: { to: [190, 62], b: -1 }, lN: { to: [124, 136], b: 1 }, lF: { to: [120, 136], b: 1 } },
        { hip: wdn.hip, t: wdn.t, aN: { to: [192, 64], b: -1 }, aF: { to: [190, 62], b: -1 }, lN: { to: [124, 136], b: 1 }, lF: { to: [120, 136], b: 1 } }
      ]
    },
    glute_bridge: {
      cfg: { track: 'hip' },
      props: P.mat(30, 190),
      poses: [
        lying({ lN: { to: [138, 136], b: 1 }, lF: { to: [144, 136], b: 1 } }),
        lying({ hip: [101.9, 115.3], t: 292, h: 275, lN: { to: [138, 136], b: 1 }, lF: { to: [144, 136], b: 1 } })
      ]
    },
    donkey_kick: {
      cfg: { track: 'anN' },
      props: P.mat(40, 190),
      poses: [
        all4({ lN: [0, 270], fN: 270 }),
        all4({ lN: [-105, 170], fN: 235 })
      ]
    },
    backpack_row: {
      cfg: { track: 'haN' },
      bag: true,
      props: P.table(150, 96, 60),
      poses: [
        { hip: [84, 86], t: 115, h: 120, aN: [0, 0], aF: { to: [156, 92], b: -1 }, lN: { to: [112, 136], b: 1 }, lF: { to: [122, 136], b: 1 } },
        { hip: [84, 86], t: 115, h: 120, aN: [-72, 5], aF: { to: [156, 92], b: -1 }, lN: { to: [112, 136], b: 1 }, lF: { to: [122, 136], b: 1 } }
      ]
    },
    reverse_lunge: {
      cfg: { track: 'hip' },
      props: P.wallRight(162),
      poses: [
        { hip: [127, 75], t: 180, aN: [5, 5], aF: { to: [157.5, 60], b: -1 }, lN: { to: [120, 136], b: 1 }, lF: { to: [140, 136], b: 1 } },
        { hip: [116, 96], t: 180, aN: [5, 5], aF: { to: [157.5, 60], b: -1 }, lN: { to: [86, 129], b: 1 }, lF: { to: [140, 136], b: 1 }, fN: 50 }
      ]
    },
    split_squat: {
      cfg: { track: 'hip' },
      poses: [
        { hip: [112, 82], t: 180, aN: [60, 80], aF: [55, 75], lN: { to: [84, 129], b: 1 }, lF: { to: [140, 136], b: 1 }, fN: 50 },
        { hip: [112, 98], t: 180, aN: [60, 80], aF: [55, 75], lN: { to: [84, 129], b: 1 }, lF: { to: [140, 136], b: 1 }, fN: 50 }
      ]
    },
    calf_raise: {
      props: P.wallRight(150),
      poses: [
        { hip: [118, 74.5], t: 180, aN: [5, 5], aF: { to: [146, 56], b: -1 }, lN: { to: [118, 136], b: 1 }, lF: { to: [126, 136], b: 1 } },
        { hip: [122, 66], t: 180, aN: [5, 5], aF: { to: [146, 56], b: -1 }, lN: { to: [122.7, 127], b: 1 }, lF: { to: [130.7, 127], b: 1 }, fN: 35, fF: 35 }
      ]
    },

    /* =================== BACK STABILITY ("Big 3") =================== */
    curl_up: {
      props: P.mat(30, 190),
      poses: [
        lying({ lN: { to: [138, 136], b: 1 }, lF: [90, 90], fF: 180 }),
        lying({ t: [270, 255], h: 245, aN: [100, 100], aF: [100, 100], lN: { to: [138, 136], b: 1 }, lF: [90, 90], fF: 180 })
      ]
    },
    side_plank: {
      props: P.mat(40, 200),
      poses: [
        { hip: [117.2, 131], t: 116.5, h: 116.5, aN: { to: [172, 136], b: -1 }, aF: [180, 180], lN: [275, 270], fN: 270, fF: 270 },
        { hip: [114.6, 124.6], t: 107, h: 107, aN: { to: [172, 136], b: -1 }, aF: [180, 180], lN: [287, 270], fN: 270, fF: 270 }
      ]
    },
    bird_dog: {
      props: P.mat(30, 200),
      poses: [
        all4(),
        all4({ aN: [88, 92], h: 95, lF: [-92, -92], fF: 270 })
      ]
    },

    /* =================== COOL-DOWN / MOBILITY =================== */
    /* docs/anim-briefs/knee_rolls.md — feet flat, knees together, shoulders stay down; modest ROM.
       front (from the feet) shows the left / right roll; side shows the set-up and the knees dropping a little. */
    knee_rolls: {
      defaultView: 'front',
      views: {
        front: { mode: 'cycle', dynamic: true, poses: [{}, {}], custom: kneeRollsFromFeet },
        side: {
          props: P.mat(30, 190),
          mode: 'cycle',
          dynamic: true,
          cfg: { arrow: false },
          poses: [0, 34, 0, 34, 0].map(function (deg) {
            return lying({ aN: [95, 95], aF: [92, 92], lN: rolledLeg([102, 131], [136, 136], deg), lF: rolledLeg([102, 131], [141, 136], deg) });
          })
        }
      }
    },
    /* docs/anim-briefs/hip_flexor_stretch.md — tall half-kneel, pelvic tuck, small forward shift, no lumbar arch */
    hip_flexor_stretch: {
      defaultView: 'side',
      views: {
        side: {
          props: P.towel(50, 120),
          poses: [
            { hip: [100, 100], t: 178, aN: [8, 8], aF: [4, 4], lN: { to: [68, 132], b: 1 }, lF: { to: [138, 136], b: 1 }, fN: 270 },
            { hip: [108, 101], t: 174, aN: [8, 8], aF: [4, 4], lN: { to: [68, 132], b: 1 }, lF: { to: [142, 136], b: 1 }, fN: 270 }
          ]
        }
      }
    },
    /* docs/anim-briefs/chest_stretch.md — upright trunk, elbow ~shoulder height, no swayback */
    chest_stretch: {
      defaultView: 'side',
      views: {
        side: {
          props: P.post(118),
          poses: [
            { hip: [100, 74.5], t: 180, aN: { to: [117, 48], b: -1 }, aF: { to: [119, 44], b: -1 }, lN: { to: [104, 136], b: 1 }, lF: { to: [112, 136], b: 1 } },
            { hip: [118, 74.5], t: 178, aN: { to: [117, 48], b: -1 }, aF: { to: [119, 44], b: -1 }, lN: { to: [104, 136], b: 1 }, lF: { to: [114, 136], b: 1 } }
          ]
        },
        front: {
          cfg: { view: 'front', track: 'haL' },
          poses: [
            { hip: [130, 74.5], t: 0, h: 0, aL: [90, 175], aR: [8, 8], lL: { to: [9, 136] } },
            { hip: [130, 74.5], t: 0, h: 0, aL: [100, 178], aR: [8, 8], lL: { to: [9, 136] } }
          ]
        }
      }
    },
    /* docs/anim-briefs/calf_stretch.md — rear knee straight, heel glued down, front knee soft */
    calf_stretch: {
      defaultView: 'side',
      views: {
        side: {
          props: P.wallRight(160),
          poses: [
            { hip: [108, 78], t: 180, aN: { to: [156, 56], b: -1 }, aF: { to: [156, 54], b: -1 }, lN: { to: [88, 136], b: 1 }, lF: { to: [128, 136], b: 1 } },
            { hip: [114, 80], t: 155, aN: { to: [156, 56], b: -1 }, aF: { to: [156, 54], b: -1 }, lN: { to: [88, 136], b: 1 }, lF: { to: [128, 136], b: 1 } }
          ]
        },
        /* front: hands on the wall at shoulder height, feet parallel and hip-width, front knee bends, back leg straight */
        front: {
          cfg: { view: 'front', track: 'hip' },
          poses: [
            { hip: [130, 74.5], t: 0, h: 0, aL: [25, 175, 0.55, 0.6], aR: [25, 175, 0.55, 0.6], lL: [1, -1, 0.99, 0.99], lR: [1, 1, 0.99, 0.99] },
            { hip: [130, 78], t: 0, h: 0, aL: [22, 172, 0.5, 0.6], aR: [22, 172, 0.5, 0.6], lL: [5, -5, 0.92, 0.96], lR: [1.5, 1.5, 0.94, 0.94] }
          ]
        }
      }
    },
    /* docs/anim-briefs/childs_pose.md — sit hips to heels, arms forward, forehead down (not puppy/down-dog) */
    childs_pose: {
      defaultView: 'side',
      views: {
        side: {
          props: P.mat(30, 200),
          poses: [
            all4({ aN: { to: [146, 136], b: -1 }, aF: { to: [140, 136], b: -1 } }),
            /* hips back onto the heels, knees on the mat in front, chest on the thighs, forehead down, arms long */
            { hip: [68, 118], t: [80, 74], h: 85, aN: { to: [151, 136], b: -1 }, aF: { to: [150, 136], b: -1 },
              lN: legThru([68, 118], [95, 135], [65, 135]), lF: legThru([68, 118], [93, 135], [63, 135]), fN: 270, fF: 270 }
          ]
        }
      }
    },

    /* =================== MORE ILLUSTRATIONS (side + front views) =================== */
    squat: {
      cfg: { track: 'hip' },
      poses: [stand(118, armsFwd), mix(armsFwd, { hip: [94, 105], t: [144, 136], h: 164, lN: { to: [118, 136], b: 1 }, lF: { to: [126, 136], b: 1 } })]
    },
    push_up: {
      cfg: { track: 'sh' },
      poses: [mix(legsPlank, mix(armsFloor(140), { hip: plank.hip, t: plank.t, h: plank.t + 22 })), mix(legsPlank, mix(armsFloor(142), { hip: pushDn.hip, t: pushDn.t, h: pushDn.t + 22 }))]
    },
    lunge: {
      cfg: { track: 'hip' },
      poses: [
        { hip: [100, 80], t: 180, aN: [6, 20], aF: [0, 16], lN: { to: [124, 136], b: 1 }, lF: { to: [62, 129], b: 1 }, fF: 45 },
        { hip: [92, 106], t: 180, aN: [6, 20], aF: [0, 16], lN: { to: [124, 136], b: 1 }, lF: { to: [62, 129], b: 1 }, fF: 45 }]
    },
    plank: {
      cfg: { arrow: false },
      poses: [
        mix(legsPlank, { hip: forearm.hip, t: forearm.t, h: forearm.t + 24, aN: [0, 90], aF: [-3, 88] }),
        mix(legsPlank, { hip: forearm2.hip, t: forearm2.t, h: forearm2.t + 24, aN: [0, 90], aF: [-3, 88] })]
    },
    mountain_climber: {
      cfg: { track: 'knN' },
      mode: 'cycle', dynamic: true,
      poses: (function () {
        var base = mix(armsFloor(140), { hip: plank.hip, t: plank.t, h: plank.t + 22, fN: 40, fF: 40 });
        var drive = { to: [100, 128], b: 1 }, ext = { to: [40, 133], b: 1 }, mid = { to: [70, 128], b: 1 };
        return [mix(base, { lN: drive, lF: ext }), mix(base, { lN: mid, lF: mid }), mix(base, { lN: ext, lF: drive }), mix(base, { lN: mid, lF: mid }), mix(base, { lN: drive, lF: ext })];
      })()
    },
    burpee: {
      cfg: { track: 'hip' },
      mode: 'cycle',
      poses: [
        stand(118, { aN: [4, 8], aF: [0, 4] }),
        { hip: [92, 106], t: [112, 108], h: 140, aN: { to: [136, 136], b: -1 }, aF: { to: [132, 136], b: -1 }, lN: { to: [118, 136], b: 1 }, lF: { to: [126, 136], b: 1 } },
        mix(legsPlank, mix(armsFloor(138), { hip: plank.hip, t: plank.t, h: plank.t + 22 })),
        mix(legsPlank, mix(armsFloor(140), { hip: pushDn.hip, t: pushDn.t, h: pushDn.t + 22 })),
        mix(legsPlank, mix(armsFloor(138), { hip: plank.hip, t: plank.t, h: plank.t + 22 })),
        { hip: [92, 106], t: [112, 108], h: 140, aN: { to: [136, 136], b: -1 }, aF: { to: [132, 136], b: -1 }, lN: { to: [118, 136], b: 1 }, lF: { to: [126, 136], b: 1 } },
        { hip: [118, 46], t: 180, aN: [170, 172], aF: [165, 168], lN: { to: [116, 118], b: 1 }, lF: { to: [126, 112], b: 1 }, fN: 60, fF: 60 },
        stand(118, { aN: [4, 8], aF: [0, 4] })]
    },
    deadlift: {
      cfg: { track: 'hip', equip: 'barbell' },
      poses: [stand(118, { aN: [4, 4], aF: [2, 2] }),
        { hip: [97, 92], t: [118, 112], h: 150, aN: [0, 0], aF: [-2, -2], lN: { to: [118, 136], b: 1 }, lF: { to: [126, 136], b: 1 } }]
    },
    /* front view: angles in degrees, see the top of illus.js */
    bicep_curl: {
      cfg: { view: 'front', track: 'haL', equip: 'dumbbell' },
      view: 'front',
      poses: [
        { hip: [130, 74.5], t: 0, h: 0, aL: [3, 3], lL: { to: [9, 136] } },
        { hip: [130, 74.5], t: 0, h: 0, aL: [6, -158], lL: { to: [9, 136] } }]
    },
    shoulder_press: {
      cfg: { view: 'front', track: 'haL', equip: 'dumbbell' },
      view: 'front',
      poses: [
        { hip: [130, 74.5], t: 0, h: 0, aL: [74, 182], lL: { to: [9, 136] } },
        { hip: [130, 74.5], t: 0, h: -2, aL: [172, 176], lL: { to: [9, 136] } }]
    },
    jumping_jack: {
      cfg: { view: 'front', track: 'haL' },
      view: 'front',
      poses: [
        { hip: [130, 74.5], t: 0, h: 0, aL: [6, 6], lL: { to: [6, 136] } },
        { hip: [130, 69], t: 0, h: 0, aL: [86, 86], lL: { to: [15, 128] } },
        { hip: [130, 77], t: 0, h: 0, aL: [162, 166], lL: { to: [27, 136] } }]
    },

    /* =================== FACE (front-view face, drawn by face.js; see the notes there) =================== */
    jaw_jut: { face: { to: { fwd: 1, neck: 0.5 }, caption: 'Lower jaw forward' } },
    fish_face: { face: { to: { puff: -1, pucker: 0.5 }, caption: 'Suck cheeks in' } },
    cheek_puff: { face: { to: { puff: 1 }, caption: 'Puff cheeks out' } },
    /* docs/anim-briefs/smile_cheek_lift.md — closed-lip smile, cheeks up, eyes/forehead quiet */
    smile_cheek_lift: { face: { to: { smile: 0.85 }, caption: 'Closed smile, lift cheeks' } },
    jaw_drop: { face: { to: { jaw: 0.8 } } },
    jaw_side_slide: { face: { to: { slide: 1, jaw: 0.18 } } },
    /* docs/anim-briefs/chin_lift_pucker.md — tiny tilt only; soft pucker; stop if dizzy */
    chin_lift_pucker: { face: { to: { pitch: 0.22, pucker: 0.7 }, caption: 'Tip up a little, soft pucker' } },
    platysma_pull: { face: { to: { down: 1, neck: 1, jaw: 0.12 }, caption: 'Pull corners down' } },
    vowel_shapes: { face: { dynamic: true, from: { pucker: 1, jaw: 0.4 }, to: { wide: 1, smile: 0.6, jaw: 0.15 } } },
    brow_raise: { face: { to: { brow: 1, eyeWide: 0.4 } } },
    eye_squeeze: { face: { from: { eyeWide: 0.25 }, to: { squeeze: 0.45 }, caption: 'Close gently' } },
    lion_face: { face: { to: { jaw: 0.85, tongue: 1, eyeWide: 0.8, brow: 0.4 } } },
    /* docs/anim-briefs/tongue_posture.md — soft palate rest, jaw relaxed, no cosmetic claims */
    /* side = mouth cutaway (face.js profile): the whole tongue rises onto the palate, tip behind the top teeth, lips closed */
    tongue_posture: {
      defaultView: 'side',
      views: {
        side: { face: { profile: true, from: { tongue: 0 }, to: { tongue: 1 }, caption: 'Whole tongue up, tip behind top teeth' } },
        front: { face: { to: { neck: 0.15 }, caption: 'Lips closed, jaw soft, breathe through the nose' } }
      }
    },
    tongue_press: { face: { to: { neck: 0.4 }, caption: 'Press tongue to the palate' } },
    slow_chew: { face: { dynamic: true, from: { jaw: 0.06 }, to: { jaw: 0.32 }, caption: 'Chew slowly' } },
    chin_resistance: { face: { to: { jaw: 0.28, neck: 0.35 }, caption: 'Open against a light hand' } },

    /* =================== NECK, BACK AND SPINE =================== */
    /* docs/anim-briefs/chin_tuck.md — small straight-back glide, eyes level, not a big nod */
    chin_tuck: {
      defaultView: 'side',
      views: {
        side: {
          poses: [
            /* the head glides straight back over the shoulders; hf 180 keeps the face (eyes) level throughout */
            stand(118, { aN: [3, 3], aF: [-6, -6], h: 174, hf: 180 }),
            stand(118, { aN: [3, 3], aF: [-6, -6], h: 192, hf: 180 })
          ]
        }
      }
    },
    neck_forward_stretch: {
      poses: [stand(118, { aN: [3, 3], aF: [-6, -6] }), stand(118, { aN: [3, 3], aF: [-6, -6], h: 128 })]
    },
    /* docs/anim-briefs/neck_rotation.md — slow turns, shoulders still, modest ROM, no circles */
    neck_rotation: {
      defaultView: 'front',
      views: {
        /* yaw = horizontal turn (nose towards the shoulder); no tilt (h 0), shoulders still */
        front: {
          cfg: { view: 'front', arrow: false },
          mode: 'cycle',
          dynamic: true,
          poses: [
            { hip: [130, 74.5], t: 0, h: 0, yaw: 0, aL: [4, 4], lL: { to: [9, 136] } },
            { hip: [130, 74.5], t: 0, h: 0, yaw: -42, aL: [4, 4], lL: { to: [9, 136] } },
            { hip: [130, 74.5], t: 0, h: 0, yaw: 0, aL: [4, 4], lL: { to: [9, 136] } },
            { hip: [130, 74.5], t: 0, h: 0, yaw: 42, aL: [4, 4], lL: { to: [9, 136] } },
            { hip: [130, 74.5], t: 0, h: 0, yaw: 0, aL: [4, 4], lL: { to: [9, 136] } }
          ]
        }
      }
    },
    /* docs/anim-briefs/neck_side_stretch.md — ear toward shoulder, shoulder down, no torso lean */
    neck_side_stretch: {
      defaultView: 'front',
      views: {
        front: {
          cfg: { view: 'front' },
          poses: [
            { hip: [130, 74.5], t: 0, h: 0, aL: [4, 4], lL: { to: [9, 136] } },
            { hip: [130, 74.5], t: 0, h: 16, aL: [4, 4], lL: { to: [9, 136] } }
          ]
        },
        /* side: the ear drops sideways (towards / away from the viewer), so the head only sinks a little; the neck
           stays vertical and the face keeps pointing forward (no chin poke, no nod) */
        side: {
          poses: [
            stand(118, { aN: [3, 3], aF: [-6, -6], h: 180, hf: 180 }),
            stand(118, { aN: [3, 3], aF: [-6, -6], h: 180, hf: 180, hl: 0.72 })
          ]
        }
      }
    },
    scapular_squeeze: {
      poses: [stand(118, { aN: [12, 98], aF: [6, 92] }), stand(118, { aN: [-30, 64], aF: [-34, 60] })]
    },
    wall_angel: {
      cfg: { view: 'front', track: 'haL' }, view: 'front',
      props: [{ t: 'rect', x: -300, y: -100, w: 860, h: 240, c: 'wall' }],
      poses: [{ hip: [130, 74.5], t: 0, h: 0, aL: [82, 182], lL: { to: [9, 136] } }, { hip: [130, 74.5], t: 0, h: 0, aL: [172, 176], lL: { to: [9, 136] } }]
    },
    standing_back_extension: {
      cfg: { track: 'sh' },
      poses: [stand(118, { aN: [-18, 150], aF: [-18, 150] }), stand(121, { t: 193, aN: [-18, 150], aF: [-18, 150] })]
    },
    /* bodyweight hip hinge: fingertips behind ears, soft knees, hips push back, spine stays flat */
    good_morning_hinge: {
      defaultView: 'side',
      views: {
        side: {
          cfg: { track: 'hip' },
          poses: [
            stand(118, { aN: [125, 275], aF: [120, 270], h: 180, hf: 180 }),
            { hip: [96, 80], t: 118, h: 118, hf: 118, aN: [63, 213], aF: [58, 208], lN: { to: [118, 136], b: 1 }, lF: { to: [126, 136], b: 1 } }
          ]
        },
        front: {
          cfg: { view: 'front', track: 'hip' },
          poses: [
            { hip: [130, 74.5], t: 0, h: 0, aL: [132, -104], aR: [132, -104], lL: [4, 0, 1, 1], lR: [4, 0, 1, 1] },
            { hip: [130, 81], t: 0, h: 0, aL: [126, -100, 0.85, 0.9], aR: [126, -100, 0.85, 0.9], lL: [5, -2, 0.94, 0.98], lR: [5, -2, 0.94, 0.98] }
          ]
        }
      }
    },
    /* supine deep-neck nod: back of the head stays on the mat, chin glides inward to lengthen the neck */
    supine_chin_tuck: {
      defaultView: 'side',
      views: {
        side: {
          props: P.mat(30, 190),
          cfg: { arrow: false },
          poses: [
            lying({ h: 271, hf: 277, lN: { to: [138, 136], b: 1 }, lF: { to: [144, 136], b: 1 } }),
            lying({ h: 269, hf: 256, lN: { to: [138, 136], b: 1 }, lF: { to: [144, 136], b: 1 } })
          ]
        }
      }
    },
    /* levator scapulae release: turn halfway to one side and nod gently toward that armpit, opposite shoulder heavy */
    levator_scapulae_stretch: {
      defaultView: 'front',
      views: {
        front: {
          cfg: { view: 'front', arrow: false },
          poses: [
            { hip: [130, 74.5], t: 0, h: 0, yaw: 0, aL: [5, 5], aR: [5, 5], lL: { to: [9, 136] }, lR: { to: [9, 136] } },
            { hip: [130, 74.5], t: 0, h: -14, yaw: -28, aL: [6, 8], aR: [3, 3], lL: { to: [9, 136] }, lR: { to: [9, 136] } }
          ]
        },
        side: {
          cfg: { arrow: false },
          poses: [
            stand(118, { aN: [4, 4], aF: [-4, -4], h: 180, hf: 180 }),
            stand(118, { aN: [4, 4], aF: [-4, -4], h: 156, hf: 142, hl: 0.88 })
          ]
        }
      }
    },
    /* gentle hand-resisted neck isometric: palm above ear, chin tucked, head stays rock-still */
    neck_isometric_hold: {
      defaultView: 'front',
      views: {
        front: {
          cfg: { view: 'front', arrow: false },
          poses: [
            { hip: [130, 74.5], t: 0, h: 0, aL: [128, -82], aR: [6, 6], lL: [4, 0], lR: [4, 0] },
            { hip: [130, 74.5], t: 0, h: 0, aL: [142, -98], aR: [6, 6], lL: [4, 0], lR: [4, 0] }
          ]
        },
        side: {
          cfg: { arrow: false },
          poses: [
            stand(118, { aN: [105, 238], aF: [-4, -4], h: 184, hf: 180 }),
            stand(118, { aN: [115, 248], aF: [-4, -4], h: 186, hf: 180 })
          ]
        }
      }
    },
    knee_to_chest: {
      props: P.mat(30, 190),
      poses: [
        lying({ lN: { to: [138, 136], b: 1 }, lF: { to: [144, 136], b: 1 } }),
        lying({ lN: [201, 77], lF: { to: [144, 136], b: 1 }, aN: { to: [100, 106], b: -1 }, aF: { to: [98, 108], b: -1 } })
      ]
    },
    pelvic_tilt: {
      props: P.mat(30, 190),
      poses: [
        lying({ t: [262, 272], lN: { to: [138, 136], b: 1 }, lF: { to: [144, 136], b: 1 } }),
        lying({ t: [270, 270], hip: [102, 130], lN: { to: [138, 136], b: 1 }, lF: { to: [144, 136], b: 1 } })
      ]
    },
    cobra_stretch: {
      props: P.mat(20, 200),
      poses: [
        { hip: [100, 131], t: 94, h: 100, aN: { to: [136, 136], b: -1 }, aF: { to: [132, 136], b: -1 }, lN: { to: [38, 133], b: 1 }, lF: { to: [36, 133], b: 1 }, fN: 40, fF: 40 },
        { hip: [100, 131], t: [100, 128], h: 150, aN: { to: [136, 136], b: -1 }, aF: { to: [132, 136], b: -1 }, lN: { to: [38, 133], b: 1 }, lF: { to: [36, 133], b: 1 }, fN: 40, fF: 40 }
      ]
    },
    superman: {
      props: P.mat(20, 200),
      poses: [
        { hip: [100, 131], t: 93, h: 93, aN: [96, 96], aF: [94, 94], lN: { to: [40, 133], b: 1 }, lF: { to: [38, 133], b: 1 }, fN: 40, fF: 40 },
        { hip: [100, 129], t: [97, 106], h: 104, aN: [118, 108], aF: [94, 94], lN: { to: [40, 133], b: 1 }, lF: { to: [44, 118], b: 1 }, fN: 40, fF: 40 }
      ]
    },
    dead_bug: {
      cfg: { track: 'haN' },
      props: P.mat(20, 200),
      poses: [
        lying({ aN: [180, 180], aF: [175, 175], lN: [205, 95], lF: [200, 92], fN: 180, fF: 180 }),
        lying({ aN: [250, 255], aF: [175, 175], lN: [205, 95], lF: [92, 88], fN: 180, fF: 90 })
      ]
    },
    /* docs/anim-briefs/hamstring_stretch.md — tall sit → hip hinge (not round), modest reach to shin */
    hamstring_stretch: {
      defaultView: 'side',
      views: {
        side: {
          cfg: { track: 'haN' },
          props: P.mat(30, 200),
          poses: [
            /* straight near leg rests on the mat; bent far leg's knee drops out to the side (towards the viewer), heel near the groin */
            { hip: [80, 118], t: 182, h: 180, aN: { to: [102, 113], b: -1 }, aF: { to: [100, 114], b: -1 }, lN: { to: [137, 136], b: 1 }, lF: legThru([80, 118], [107, 135], [77, 135]) },
            { hip: [80, 118], t: [140, 132], h: 138, aN: { to: [128, 127], b: -1 }, aF: { to: [124, 128], b: -1 }, lN: { to: [137, 136], b: 1 }, lF: legThru([80, 118], [107, 135], [77, 135]) }
          ]
        }
      }
    },
    lateral_raise: {
      cfg: { view: 'front', track: 'haL', equip: 'dumbbell' },
      view: 'front',
      poses: [
        { hip: [130, 74.5], t: 0, h: 0, aL: [8, 8], lL: { to: [9, 136] } },
        { hip: [130, 74.5], t: 0, h: 0, aL: [92, 88], lL: { to: [9, 136] } }
      ]
    },
    bent_over_row: {
      cfg: { track: 'haN', equip: 'dumbbell' },
      poses: [
        { hip: [100, 86], t: 115, h: 120, aN: [4, 4], aF: [0, 0], lN: { to: [118, 136], b: 1 }, lF: { to: [128, 136], b: 1 } },
        { hip: [100, 86], t: 115, h: 120, aN: [-72, 8], aF: [-68, 6], lN: { to: [118, 136], b: 1 }, lF: { to: [128, 136], b: 1 } }
      ]
    },
    tricep_dip: {
      cfg: { track: 'hip' },
      props: P.chair(42, 110),
      poses: [
        { hip: [106, 96], t: 175, aN: { to: [80, 110], b: -1 }, aF: { to: [76, 110], b: -1 }, lN: { to: [150, 136], b: 1 }, lF: { to: [160, 136], b: 1 } },
        { hip: [106, 114], t: 175, aN: { to: [80, 110], b: -1 }, aF: { to: [76, 110], b: -1 }, lN: { to: [150, 136], b: 1 }, lF: { to: [160, 136], b: 1 } }
      ]
    },
    jump_squat: {
      cfg: { track: 'hip' },
      mode: 'cycle',
      poses: [
        stand(118, armsFwd),
        mix(armsFwd, { hip: [94, 105], t: [144, 136], h: 164, lN: { to: [118, 136], b: 1 }, lF: { to: [126, 136], b: 1 } }),
        { hip: [118, 46], t: 180, aN: [170, 172], aF: [165, 168], lN: { to: [116, 118], b: 1 }, lF: { to: [126, 112], b: 1 }, fN: 60, fF: 60 },
        stand(118, armsFwd)
      ]
    },
    /* docs/anim-briefs/quad_stretch.md — wall hand, same-side foot hold, knees near, moderate heel lift, no arch */
    quad_stretch: {
      defaultView: 'side',
      views: {
        side: {
          /* near leg is the stretch leg: knee straight down beside the standing knee, heel drawn up behind towards the
             buttock (moderate gap), near hand holds the front of the foot, far hand on the wall, trunk tall */
          cfg: { track: 'anN' },
          props: P.wallRight(168),
          poses: [
            { hip: [118, 74.5], t: 180, aN: [6, 6], aF: { to: [164, 56], b: -1 }, lN: { to: [116, 136], b: 1 }, lF: { to: [120, 136], b: 1 } },
            { hip: [118, 75.5], t: 180, aN: { to: [105, 75], b: -1 }, aF: { to: [164, 56], b: -1 }, lN: [-3, -163], lF: { to: [120, 136], b: 1 }, fN: -135 }
          ]
        }
      }
    },
    side_lunge: {
      cfg: { view: 'front', track: 'hip' },
      view: 'front',
      poses: [
        { hip: [130, 74.5], t: 0, h: 0, aL: [12, 12], lL: { to: [10, 136] } },
        { hip: [108, 92], t: 10, h: 4, aL: [30, 44], aR: [6, 8], lL: { to: [50, 136] }, lR: { to: [12, 136] } }
      ]
    },

    /* jog in place: thigh stays down, heel kicks up behind towards the glute; arms pump opposite to the legs */
    butt_kicks: {
      cfg: { track: 'anN' },
      mode: 'cycle', dynamic: true,
      poses: (function () {
        var mid = { hip: [118, 74.5], t: 178, aN: [-2, 80], aF: [-2, 80], lN: { to: [117, 136], b: 1 }, lF: { to: [121, 136], b: 1 } };
        return [
          mid,
          mix(mid, { hip: [118, 73], aN: [30, 110], aF: [-35, 50], lN: [-8, -158], fN: -120, fF: 60 }),
          mid,
          mix(mid, { hip: [118, 73], aN: [-35, 50], aF: [30, 110], lF: [-8, -158], fN: 60, fF: -120 }),
          mid
        ];
      })()
    },
    /* on the back, shoulders curled up, hands by the head: one knee drives in while the other leg extends; the chest
       turns a little more towards the bent knee each side */
    bicycle_crunch: {
      cfg: { track: 'knN' },
      props: P.mat(20, 200),
      mode: 'cycle', dynamic: true,
      poses: (function () {
        var arms = { aN: { to: [47, 112], b: -1 }, aF: { to: [45, 114], b: -1 } };
        var A = lying(mix(arms, { t: [270, 242], h: 236, lN: [210, 100], lF: [125, 125], fN: 120, fF: 140 }));
        var B = lying(mix(arms, { t: [270, 252], h: 244, lN: [125, 125], lF: [210, 100], fN: 140, fF: 120 }));
        return [A, B, A];
      })()
    },
    /* on the back, low back down, straight legs a few inches up, small quick alternating kicks */
    flutter_kick: {
      cfg: { track: 'anN' },
      props: P.mat(20, 200),
      mode: 'cycle', dynamic: true,
      poses: [
        lying({ aN: [92, 92], aF: [92, 92], lN: [106, 106], lF: [95, 95], fN: 140, fF: 130 }),
        lying({ aN: [92, 92], aF: [92, 92], lN: [95, 95], lF: [106, 106], fN: 130, fF: 140 }),
        lying({ aN: [92, 92], aF: [92, 92], lN: [106, 106], lF: [95, 95], fN: 140, fF: 130 })
      ]
    },
    /* on the back, arms by the sides, straight legs lift together from just off the floor to vertical and lower slowly */
    leg_raise: {
      cfg: { track: 'anN' },
      props: P.mat(20, 200),
      poses: [
        lying({ aN: [92, 92], aF: [92, 92], lN: [94, 94], lF: [93, 93], fN: 184, fF: 183 }),
        lying({ aN: [92, 92], aF: [92, 92], lN: [176, 176], lF: [174, 174], fN: 262, fF: 260 })
      ]
    },
    /* seated V, chest up and leaning back, heels down: hands sweep from the chest to the floor beside the hip and back */
    russian_twist: {
      cfg: { track: 'haN' },
      props: P.mat(30, 200),
      mode: 'cycle', dynamic: true,
      poses: (function () {
        var base = { hip: [104, 131], t: 212, h: 200, lN: { to: [150, 134], b: 1 }, lF: { to: [154, 134], b: 1 }, fN: 60, fF: 60 };
        var mid = mix(base, { aN: { to: [120, 103], b: 1 }, aF: { to: [118, 104], b: 1 } });
        return [mid, mix(base, { t: 214, aN: { to: [101, 129], b: 1 }, aF: { to: [98, 129], b: 1 } }), mid,
          mix(base, { t: 210, h: 198, aN: { to: [96, 127], b: 1 }, aF: { to: [94, 128], b: 1 } }), mid];
      })()
    },
    /* high plank, hips level and still: one hand lifts to tap the opposite shoulder, then the other */
    shoulder_tap: {
      cfg: { track: 'haN' },
      mode: 'cycle', dynamic: true,
      poses: (function () {
        var base = mix(legsPlank, mix(armsFloor(140), { hip: plank.hip, t: plank.t, h: plank.t + 22 }));
        return [base, mix(base, { aN: [27, -136] }), base, mix(base, { aF: [27, -136] }), base];
      })()
    },
    /* hands under shoulders, knees hovering just off the floor, back flat: opposite hand and foot step together */
    bear_crawl: {
      cfg: { track: 'haN' },
      props: P.mat(30, 200),
      mode: 'cycle', dynamic: true,
      poses: (function () {
        var H = { b: 134, m: 142, f: 150 }, Ft = { b: 64, m: 72, f: 80 };
        function p(n, f, hy, fy) {          // n = near-hand / far-foot pair, f = far-hand / near-foot pair (back | mid | fwd)
          return { hip: [100, 97], t: 94, h: 110, fN: 40, fF: 40,
            aN: { to: [H[n], n === 'm' && hy ? 129 : 136], b: -1 }, lF: { to: [Ft[n] - 4, n === 'm' && hy ? 125 : 132], b: 1 },
            aF: { to: [H[f] - 4, f === 'm' && fy ? 129 : 136], b: -1 }, lN: { to: [Ft[f], f === 'm' && fy ? 125 : 132], b: 1 } };
        }
        return [p('b', 'f'), p('m', 'm', true, false), p('f', 'b'), p('m', 'm', false, true), p('b', 'f')];
      })()
    },
    /* lateral bound: push off one leg, land softly on the other with the knee bent, trailing foot off the floor */
    skater_hop: {
      cfg: { view: 'front', track: 'hip' },
      mode: 'cycle', dynamic: true,
      /* landing leg bends (thigh foreshortened as the knee comes forward); trailing shin folds up behind (foreshortened) */
      poses: (function () {
        var land = [12, -8, 0.85, 0.97], trail = [8, 20, 0.97, 0.45], air = [6, -2, 0.97, 1];
        var L = { hip: [106, 80], t: -6, h: 4, aL: [55, 70], aR: [-20, -35], lL: land, lR: trail };
        var A = { hip: [130, 68], t: 0, h: 0, aL: [18, 26], aR: [18, 26], lL: air, lR: air };
        var R = { hip: [154, 80], t: 6, h: -4, aL: [-20, -35], aR: [55, 70], lL: trail, lR: land };
        return [L, A, R, A, L];
      })()
    },

    /* =================== LOOKS-LIKE: reuse another exercise's picture =================== */
    crunch: { like: 'curl_up' },
    high_knees: { like: 'march_in_place' }
  };

  root.ANIMATIONS = LIST;
})(window);
