/* catalog.js — loads the content packs in data/ and joins exercises with their illustrations.
 *
 *   data/index.json  ->  data/**.json packs  ->  Catalog.exercises / .workouts / .plans
 *
 * The three levels only reference each other by id (see data/schema/types.ts). This file is the one place that
 * knows how the files are laid out; the rest of the app just asks the Catalog. A runtime exercise is the JSON exercise
 * plus two derived fields: `anim` (the illustration) and `area` (muscle names for display and search).
 */
(function (root) {
  'use strict';

  var NAME = { chest: 'Chest', shoulders: 'Shoulders', biceps: 'Biceps', triceps: 'Triceps', forearms: 'Forearms', back: 'Back', core: 'Core',
    glutes: 'Glutes', quadriceps: 'Quads', hamstrings: 'Hamstrings', calves: 'Calves', hip_flexors: 'Hip flexors', lower_back: 'Lower back', neck: 'Neck',
    jaw: 'Jaw', cheeks: 'Cheeks', lips: 'Lips', forehead: 'Forehead', eyes: 'Eyes' };
  /* the illustrated character can tint these; other muscles are drawn as the closest one */
  var DRAWN = { chest: 1, shoulders: 1, biceps: 1, triceps: 1, core: 1, back: 1, glutes: 1, quadriceps: 1, hamstrings: 1, calves: 1 };
  var DRAW_AS = { forearms: 'biceps', hip_flexors: 'quadriceps', lower_back: 'back' };
  /* body zones for the muscle overlay in the workout player */
  var ZONE = { legs: ['glutes', 'quadriceps', 'hamstrings', 'calves', 'hip_flexors'], torso: ['chest', 'back', 'core'], arms: ['shoulders', 'biceps', 'triceps', 'forearms'] };

  /* Two sources, kept apart: built-in packs (data/*.json, read-only) and the user's own items (saved in the app state
   * and handed over with setCustom). Runtime objects carry `custom: true` for the user's items. */
  var C = { exercises: [], workouts: [], plans: [], defaultPlanId: null, NAME: NAME }, byEx = {}, byWo = {}, byPl = {};
  var sys = { ex: [], wo: [], pl: [] }, cust = { exercises: [], workouts: [], plans: [] }, sysFiles = [];

  function fetchJson(url) {
    return fetch(url, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error(url + ' (' + r.status + ')');
      return r.json();
    });
  }

  function drawable(list) {
    var out = [];
    (list || []).forEach(function (m) { m = DRAW_AS[m] || m; if (DRAWN[m] && out.indexOf(m) < 0) out.push(m); });
    return out;
  }

  /* Camera-angle labels for the switchable-view UI (SPEC-anim-multi-view). */
  var VIEW_LABEL = { side: 'Side', front: 'Front', 'close-up': 'Close-up', oblique: 'Oblique' };

  /* An exercise without an illustration gets a neutral placeholder (so any exercise from any AI works at once). */
  function placeholder(ex) {
    return {
      poses: [{}, {}], mode: 'cycle', placeholder: true, _cfg: {}, _ex: ex,
      custom: function (g, u, el) {
        if (g.firstChild) return;
        var svg = g.ownerSVGElement, thumb = svg && svg.parentNode && /(^|\s)thumb(\s|$)/.test(svg.parentNode.className || '');
        if (svg) svg.setAttribute('viewBox', '0 -16 260 176');
        if (g.parentNode) g.parentNode.removeAttribute('transform');
        var ic = el('g', { style: 'fill:var(--label);opacity:.5' }, g);
        el('rect', { x: 96, y: 66, width: 68, height: 7, rx: 3 }, ic);
        [[84, 52], [96, 56], [158, 56], [166, 52]].forEach(function (p, i) { el('rect', { x: p[0], y: p[1], width: i % 3 ? 6 : 8, height: i % 3 ? 36 : 44, rx: 3 }, ic); });
        if (thumb) return;
        var t1 = el('text', { x: 130, y: 112, 'text-anchor': 'middle', class: 'pr-label', style: 'font-size:11px' }, g); t1.textContent = ex.name;
        var t2 = el('text', { x: 130, y: 127, 'text-anchor': 'middle', class: 'pr-label', style: 'font-size:8px;opacity:.7' }, g); t2.textContent = 'Illustration coming soon';
      }
    };
  }

  function rawAnim(ex) {
    var A = root.ANIMATIONS || {}, src = A[ex.looks || ex.id], guard = 0;      // a custom exercise borrows the picture of `looks`
    while (src && src.like && guard++ < 5) src = A[src.like];          // { like: 'other_id' } reuses another picture
    return src || null;
  }

  /* Multi-view entries: { defaultView, views: { side: {...}, front: {...} } }. Legacy entries are a single block. */
  function pickView(raw, viewId) {
    if (!raw || !raw.views) return { block: raw, viewId: null, views: null, defaultView: null, map: null };
    var ids = Object.keys(raw.views), def = (raw.defaultView && raw.views[raw.defaultView]) ? raw.defaultView : ids[0];
    var id = (viewId && raw.views[viewId]) ? viewId : def;
    return { block: raw.views[id], viewId: id, views: ids, defaultView: def, map: raw.views };
  }

  function fromBlock(block, ex) {
    if (block && block.face && root.Face) return root.Face.build(block.face, ex);   // face-only drawing (face.js)
    if (!block || !block.poses) return null;
    var anim = {}, k;
    for (k in block) anim[k] = block[k];                                  // own copy: _cfg and _ex belong to this exercise
    anim._cfg = {};
    for (k in (block.cfg || {})) anim._cfg[k] = block.cfg[k];
    anim._cfg.primary = drawable(ex.primaryMuscles);
    anim._cfg.secondary = drawable(ex.secondaryMuscles).filter(function (m) { return anim._cfg.primary.indexOf(m) < 0; });
    anim._ex = ex;
    return anim;
  }

  function stampViews(anim, picked) {
    if (!anim || !picked.views) return anim;
    anim._views = picked.views;
    anim._defaultView = picked.defaultView;
    anim._viewId = picked.viewId;
    anim._viewMap = picked.map;
    return anim;
  }

  function animFor(ex, viewId) {
    var raw = rawAnim(ex);
    if (!raw) return placeholder(ex);
    var picked = pickView(raw, viewId);
    var anim = fromBlock(picked.block, ex);
    if (!anim) return placeholder(ex);
    /* Meta that lives on the multi-view root (not inside each view block). */
    if (raw.views) {
      ['reverseSide2', 'bag', 'noFloor', 'down', 'dynamic'].forEach(function (k) {
        if (raw[k] != null && anim[k] == null) anim[k] = raw[k];
      });
    }
    return stampViews(anim, picked);
  }

  function runtimeExercise(e) {
    var ex = {}, k;
    for (k in e) ex[k] = e[k];
    ex.area = C.muscleNames(e, false).join(' · ');
    ex.anim = animFor(ex);
    return ex;
  }

  function normalizeDay(d) {
    var rest = d.type === 'rest', ids = rest ? [] : (d.workoutIds || (d.workoutId ? [d.workoutId] : []));
    return { day: d.day, rest: rest || !ids.length, workoutIds: ids, note: d.note || '' };
  }

  function merge(into, map, list, kind) {
    (list || []).forEach(function (item) {
      if (!item || !item.id) return;
      if (map[item.id]) { console.warn('[catalog] duplicate ' + kind + ' id ignored: ' + item.id); return; }
      map[item.id] = item; into.push(item);
    });
  }

  function flag(o, custom) { var r = {}; for (var k in o) r[k] = o[k]; r.custom = !!custom; return r; }

  /* (re)build every lookup from the built-in packs plus the user's own items; built-in ids always win */
  function rebuild() {
    var ex = [], wo = [], pl = [];
    byEx = {}; byWo = {}; byPl = {};
    sys.ex.forEach(function (e) { merge(ex, byEx, [flag(e, false)], 'exercise'); });
    (cust.exercises || []).forEach(function (e) { if (e && e.id && e.name && e.type) merge(ex, byEx, [flag(e, true)], 'exercise'); });
    sys.wo.forEach(function (w) { merge(wo, byWo, [flag(w, false)], 'workout'); });
    (cust.workouts || []).forEach(function (w) { if (w && w.id && Array.isArray(w.exercises)) merge(wo, byWo, [flag(w, true)], 'workout'); });
    sys.pl.forEach(function (p) { merge(pl, byPl, [flag(p, false)], 'plan'); });
    (cust.plans || []).forEach(function (p) { if (p && p.id && Array.isArray(p.days)) merge(pl, byPl, [flag(p, true)], 'plan'); });
    C.exercises = ex.map(function (e) { var r = runtimeExercise(e); byEx[e.id] = r; return r; });
    C.workouts = wo;
    C.plans = pl.map(function (p) {
      var days = (p.days || []).slice().sort(function (a, b) { return a.day - b.day; }).map(normalizeDay);
      var r = {}; for (var k in p) r[k] = p[k]; r.days = days; byPl[p.id] = r; return r;
    }).filter(function (p) { return p.days.length; });
  }

  C.load = function () {
    return fetchJson('data/index.json').then(function (idx) {
      return Promise.all((idx.files || []).map(function (f) { return fetchJson('data/' + f); })).then(function (packs) {
        sys = { ex: [], wo: [], pl: [] };
        sysFiles = (idx.files || []).map(function (f, i) { return { rel: f, pack: packs[i] }; });
        packs.forEach(function (p) { sys.ex = sys.ex.concat(p.exercises || []); sys.wo = sys.wo.concat(p.workouts || []); sys.pl = sys.pl.concat(p.plans || []); });
        rebuild();
        C.defaultPlanId = (byPl[idx.defaultPlanId] && !byPl[idx.defaultPlanId].custom) ? idx.defaultPlanId : (C.plans.filter(function (p) { return !p.custom; })[0] || {}).id;
        if (!C.defaultPlanId) throw new Error('no training plans found in data/');
      });
    });
  };
  /* the user's own exercises / workouts / plans (from the saved app state) */
  C.setCustom = function (c) {
    c = c || {};
    cust = { exercises: c.exercises || [], workouts: c.workouts || [], plans: c.plans || [] };
    if (sys.pl.length) rebuild();
  };

  C.exercise = function (id) { return byEx[id]; };
  C.workout = function (id) { return byWo[id]; };
  C.plan = function (id) { return byPl[id]; };
  C.muscleNames = function (ex, withSecondary) {
    var l = (ex.primaryMuscles || []).concat(withSecondary ? (ex.secondaryMuscles || []) : []);
    return l.map(function (m) { return NAME[m] || m; });
  };
  C.zonesOf = function (ex) {
    if (ex.bodyRegion === 'full_body') return ['legs', 'torso', 'arms'];
    var ms = (ex.primaryMuscles || []).concat(ex.secondaryMuscles || []), z = [];
    Object.keys(ZONE).forEach(function (k) { if (ms.some(function (m) { return ZONE[k].indexOf(m) >= 0; })) z.push(k); });
    return z;
  };
  /* "each side" for right/left, "each way" for forward/backward */
  C.leftRight = function (ex) { return !!ex.sides && ex.sides.indexOf('left') >= 0; };
  /* Switchable teaching angles (empty = single fixed view). */
  C.viewIds = function (ex) { return (ex && ex.anim && ex.anim._views) ? ex.anim._views.slice() : []; };
  C.viewLabel = function (id) {
    if (VIEW_LABEL[id]) return VIEW_LABEL[id];
    if (!id) return '';
    return id.charAt(0).toUpperCase() + id.slice(1);
  };
  C.animForView = function (ex, viewId) { return ex ? animFor(ex, viewId) : null; };
  /* the built-in packs as loaded, one { rel, pack } per file of data/index.json */
  C.builtinFiles = function () { return sysFiles.slice(); };

  /* ====================== content-pack rules ======================
   * One implementation, used by the app (Studio: AI prompt + pack import on the phone) and by the Node scripts
   * (scripts/validate-data.js, import-pack.js, make-ai-brief.js require this file). No DOM, no dependencies. */
  var KINDS = ['exercises', 'workouts', 'plans'];
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function J(v) { return JSON.stringify(v); }
  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }

  /* a small JSON Schema checker (the subset fitness.schema.json uses); err(where, message) collects problems */
  function checkSchema(value, schema, where, err, top) {
    top = top || schema;
    if (schema.$ref) return checkSchema(value, schema.$ref.replace('#/', '').split('/').reduce(function (o, k) { return o[k]; }, top), where, err, top);
    if ('const' in schema && value !== schema.const) return err(where, 'must be ' + J(schema.const));
    if (schema.enum && schema.enum.indexOf(value) < 0) return err(where, 'must be one of ' + schema.enum.join(', ') + ' (got ' + J(value) + ')');
    var t = schema.type;
    if (t) {
      var ok = t === 'array' ? Array.isArray(value) : t === 'object' ? isObj(value) : t === 'integer' ? Number.isInteger(value) : typeof value === t;
      if (!ok) return err(where, 'must be ' + t + ' (got ' + J(value) + ')');
    }
    if (typeof value === 'string') {
      if (schema.minLength && value.length < schema.minLength) err(where, 'must not be empty');
      if (schema.pattern && !new RegExp(schema.pattern).test(value)) err(where, 'must match ' + schema.pattern + ' (got "' + value + '")');
    }
    if (typeof value === 'number') {
      if (schema.minimum != null && value < schema.minimum) err(where, 'must be >= ' + schema.minimum);
      if (schema.maximum != null && value > schema.maximum) err(where, 'must be <= ' + schema.maximum);
    }
    if (Array.isArray(value)) {
      if (schema.minItems != null && value.length < schema.minItems) err(where, 'needs at least ' + schema.minItems + ' item(s)');
      if (schema.maxItems != null && value.length > schema.maxItems) err(where, 'allows at most ' + schema.maxItems + ' item(s)');
      if (schema.items) value.forEach(function (v, i) { checkSchema(v, schema.items, where + '[' + i + ']', err, top); });
    }
    if (isObj(value) && (schema.properties || schema.required)) {
      (schema.required || []).forEach(function (k) { if (!(k in value)) err(where, 'missing required field "' + k + '"'); });
      Object.keys(value).forEach(function (k) {
        if (schema.properties && schema.properties[k]) checkSchema(value[k], schema.properties[k], where + '.' + k, err, top);
        else if (schema.additionalProperties === false) err(where, 'unknown field "' + k + '"');
      });
    }
  }

  /* Check a set of packs together: structure (schema), unique ids, references, reps vs seconds, plan day numbers.
   * files: [{ rel, pack }].  Returns { errors: ['where: problem'], ex, wo, pl (id -> item), usedEx, usedWo (id -> true) }. */
  function validatePacks(schema, files) {
    var errors = [], err = function (w, m) { errors.push(w + ': ' + m); };
    var ex = {}, wo = {}, pl = {}, where = {}, usedEx = {}, usedWo = {};
    files.forEach(function (f) {
      var rel = f.rel, pack = f.pack;
      checkSchema(pack, schema, rel, err);
      if (!isObj(pack)) return;
      function add(map, list, kind) {
        (Array.isArray(list) ? list : []).forEach(function (item, i) {
          var w = rel + ' ' + kind + '[' + i + ']' + (item && item.id ? ' (' + item.id + ')' : '');
          if (!item || typeof item.id !== 'string') return;
          if (own(map, item.id)) err(w, 'duplicate ' + kind + ' id "' + item.id + '" (also in ' + where[kind + item.id] + ')');
          else { map[item.id] = item; where[kind + item.id] = rel; }
        });
      }
      add(ex, pack.exercises, 'exercise'); add(wo, pack.workouts, 'workout'); add(pl, pack.plans, 'plan');
    });
    Object.keys(wo).forEach(function (id) {
      var w = wo[id];
      (Array.isArray(w.exercises) ? w.exercises : []).forEach(function (en, i) {
        if (!isObj(en)) return;
        var at = 'workout ' + id + ' exercises[' + i + ']', e = own(ex, en.exerciseId) ? ex[en.exerciseId] : null;
        if (!e) return err(at, 'exerciseId "' + en.exerciseId + '" is not in the exercise library');
        usedEx[e.id] = true;
        if (e.type === 'reps') {
          if (en.repetitions == null) err(at, e.id + ' is a reps exercise: add "repetitions"');
          if (en.durationSeconds != null) err(at, e.id + ' is a reps exercise: remove "durationSeconds"');
        } else {
          if (en.durationSeconds == null) err(at, e.id + ' is a ' + e.type + ' exercise: add "durationSeconds"');
          if (en.repetitions != null) err(at, e.id + ' is a ' + e.type + ' exercise: remove "repetitions"');
        }
      });
    });
    Object.keys(pl).forEach(function (id) {
      var gap = false;
      (Array.isArray(pl[id].days) ? pl[id].days : []).forEach(function (d, i) {
        if (!isObj(d)) return;
        var at = 'plan ' + id + ' days[' + i + ']';
        if (d.day !== i + 1 && !gap) { gap = true; err(at, 'day numbers must run 1..N in order, without gaps (expected ' + (i + 1) + ', got ' + d.day + ')'); }
        var ids = d.workoutIds || (d.workoutId ? [d.workoutId] : []);
        if (!Array.isArray(ids)) return;
        if (d.type === 'rest') { if (ids.length) err(at, 'a rest day cannot have workouts'); return; }
        if (d.workoutId && d.workoutIds) err(at, 'use workoutId or workoutIds, not both');
        if (!ids.length) err(at, 'a workout day needs workoutId or workoutIds (or type "rest")');
        ids.forEach(function (w) { if (!own(wo, w)) err(at, 'workoutId "' + w + '" is not defined'); else usedWo[w] = true; });
      });
    });
    return { errors: errors, ex: ex, wo: wo, pl: pl, usedEx: usedEx, usedWo: usedWo };
  }

  /* pull the JSON out of an AI answer: the first ```json fence, else the first {...} block, else the whole text */
  function extractJson(text) {
    var t = String(text).replace(/^\uFEFF/, '');
    var fence = t.match(/```(?:json)?\s*\n([\s\S]*?)```/i);
    if (fence) return JSON.parse(fence[1]);
    var a = t.indexOf('{'), b = t.lastIndexOf('}');
    return JSON.parse(a >= 0 && b > a ? t.slice(a, b + 1) : t);
  }

  /* The brief for an AI: instructions + JSON Schema + an index of existing ids (+ optionally the full JSON).
   * o: { instructions: string, schema: object, files: [{ rel, pack }], full, task: '' | 'add' | 'verify', mine: { exercises, workouts, plans } } */
  function makeBrief(o) {
    var all = { exercises: [], workouts: [], plans: [] };
    o.files.forEach(function (f) { KINDS.forEach(function (k) { (f.pack[k] || []).forEach(function (x) { all[k].push(x); }); }); });
    function cell(v) { return String(v == null ? '' : v).replace(/\|/g, '/'); }
    function table(head, rows) { return '| ' + head.join(' | ') + ' |\n| ' + head.map(function () { return '---'; }).join(' | ') + ' |\n' + rows.map(function (r) { return '| ' + r.map(cell).join(' | ') + ' |'; }).join('\n'); }
    function exT(l) { return table(['id', 'name', 'type', 'difficulty', 'region', 'primary muscles', 'equipment', 'sides'], l.map(function (e) { return [e.id, e.name, e.type, e.difficulty, e.bodyRegion || '', (e.primaryMuscles || []).join(', '), (e.equipment || []).join(', '), e.sides ? 'both sides' : '']; })); }
    function woT(l) { return table(['id', 'name', 'size', 'rounds', 'rest s', 'category', 'difficulty'], l.map(function (w) { return [w.id, w.name, w.exercises.length + ' ex', w.rounds || 1, w.restSeconds == null ? '' : w.restSeconds, w.category || '', w.difficulty || '']; })); }
    function plT(l) { return table(['id', 'name', 'length', 'rest days', 'difficulty'], l.map(function (p) { return [p.id, p.name, p.days.length + ' days', p.days.filter(function (d) { return d.type === 'rest'; }).length + ' rest', p.difficulty || '']; })); }
    var md = o.instructions + '\n\n---\n\n';
    md += '# Reference 1: JSON Schema of a content pack\n\n```json\n' + JSON.stringify(o.schema, null, 1) + '\n```\n\n';
    md += '# Reference 2: what already exists (reuse these ids)\n\n';
    md += '## Exercises (' + all.exercises.length + ')\n\n' + exT(all.exercises) + '\n\n';
    md += '## Workouts (' + all.workouts.length + ')\n\n' + woT(all.workouts) + '\n\n';
    md += '## Plans (' + all.plans.length + ')\n\n' + plT(all.plans) + '\n\n';
    var mine = o.mine || {}, mx = mine.exercises || [], mw = mine.workouts || [], mp = mine.plans || [];
    if (mx.length || mw.length || mp.length) {
      md += '# Reference 2b: the user\'s own items (made in the app; also reuse these ids)\n\n' +
        'Return NEW ids for anything you add. You may change these items by returning them with the same id. Built-in items (Reference 2) cannot be replaced from the phone: to change one, return a copy with a new id.\n\n';
      if (mx.length) md += '## Your exercises (' + mx.length + ')\n\n' + exT(mx) + '\n\n';
      if (mw.length) md += '## Your workouts (' + mw.length + ')\n\n' + woT(mw) + '\n\n';
      if (mp.length) md += '## Your plans (' + mp.length + ')\n\n' + plT(mp) + '\n\n';
    }
    if (o.full) {
      md += '# Reference 3: the complete current content (JSON)\n\nEach block is one file of `data/`. Use it to check wording, style and details.\n\n';
      o.files.forEach(function (f) { md += '## ' + f.rel + '\n\n```json\n' + JSON.stringify(f.pack, null, 1) + '\n```\n\n'; });
    }
    md += '---\n\n# Your task\n\n';
    if (o.task === 'verify') {
      md += 'VERIFY. Review ' + (o.full ? 'all the content in Reference 3' : 'the content listed above (ask me for the JSON of anything you need to see)') +
        ' against the quality checklist. Check facts, safety, muscles, difficulty, amounts, naming and plan structure. Return only the items you CHANGED as complete objects with their original ids, in one content pack, followed by Notes listing every change and every concern you did not change.\n';
    } else if (o.task === 'add') {
      md += 'ADD. <<< Describe what you want, e.g. "Add 10 mobility exercises for the hips, one 20-minute hip mobility workout and a 4-week plan for desk workers with 5 training days and 2 rest days a week." >>>\n';
    } else {
      md += '<<< Write your request here: ADD new exercises/workouts/plans, or VERIFY existing ones (see the Tasks section above). >>>\n';
    }
    return md;
  }

  C.Pack = { KINDS: KINDS, checkSchema: checkSchema, validate: validatePacks, extractJson: extractJson, makeBrief: makeBrief };

  root.Catalog = C;
  if (typeof module === 'object' && module.exports) module.exports = C;
})(typeof window !== 'undefined' ? window : globalThis);
