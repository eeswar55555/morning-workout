/* core.js — saved state, today's session, progress rules, voice and sound. No screens in here.
 *
 * What to do today comes from the content in data/ (see catalog.js):  plan day -> workouts -> exercise entries -> exercises.
 * This file only decides WHICH plan day it is, turns the workouts of that day into the steps the player runs, and keeps
 * the user's own state (settings, history, pain log). It contains no week- or level-specific rules.
 */
(function (root) {
  'use strict';
  var KEY = 'morningfit.v1';          // the storage key stays; the data inside is versioned by `v`
  var VERSION = 3;
  var WEEK = 7;                        // the review window for "ready for the next week?" (calendar days, not plan content)

  var DEFAULTS = {
    v: VERSION, start: null, planId: null, ack: false, reviewed: '', lastReviewedWeek: -1, catchUpSeen: '',
    settings: { voice: true, rate: 1, voiceName: '', beep: true, vibrate: true, detail: 'auto', pace: 1, restStrength: 0, theme: 'auto', basePain: null },
    disabled: {}, dose: {}, history: [], pain: {}, counts: {},
    custom: { exercises: [], workouts: [], plans: [] }        // the user's own content; built-in content stays in data/*.json
  };
  var clone = function (o) { return JSON.parse(JSON.stringify(o)); };
  var S;

  /* ---------- dates ---------- */
  function dateKey(d) {
    d = d || new Date();
    var m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
  }
  function parseKey(k) { var p = k.split('-'); return new Date(+p[0], +p[1] - 1, +p[2], 12); }
  function daysBetween(a, b) { return Math.round((parseKey(b) - parseKey(a)) / 86400000); }
  function addDays(k, n) { var d = parseKey(k); d.setDate(d.getDate() + n); return dateKey(d); }

  /* ---------- storage ----------
   * Every GitHub Pages project on the same account shares one localStorage, so each save also writes a mirror copy;
   * if the main copy disappears the mirror is used at start-up. Data that can't be read is kept under CORRUPT, never lost. */
  var MIRROR = KEY + '.mirror', CORRUPT = 'mw.corrupt';
  var isObj = function (o) { return !!o && typeof o === 'object' && !Array.isArray(o); };
  function isKey(k) { return typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k) && dateKey(parseKey(k)) === k; }
  var CUSTOM_LIST = { exercises: null, workouts: 'exercises', plans: 'days' };
  /* null when `o` can be used as the saved state (what is in storage, or a backup file), else what is wrong with it */
  function checkState(o) {
    if (!isObj(o)) return 'it is not a backup file';
    if (!Array.isArray(o.history)) return 'it has no workout history';
    if (o.history.some(function (h) { return !isObj(h) || !isKey(h.date); })) return 'a workout in it has no valid date';
    if (o.start != null && !isKey(o.start)) return 'its plan start date is not valid';
    if (o.settings != null && !isObj(o.settings)) return 'its settings are not valid';
    var bad = ['pain', 'counts', 'dose', 'disabled'].filter(function (k) { return o[k] != null && !isObj(o[k]); })[0];
    if (bad) return 'its ' + bad + ' data is not valid';
    if ((o.v || 1) >= 3 && o.custom != null) {
      if (!isObj(o.custom)) return 'its own exercises, workouts and plans are not valid';
      for (var k in CUSTOM_LIST) {
        var l = o.custom[k], f = CUSTOM_LIST[k];
        if (l == null) continue;
        if (!Array.isArray(l) || l.some(function (x) { return !isObj(x) || typeof x.id !== 'string' || (f && !Array.isArray(x[f])); })) return 'its own ' + k + ' are not valid';
      }
    }
    return null;
  }
  function readKey(key) {
    var t = null;
    try { t = localStorage.getItem(key); } catch (e) {}
    if (t == null) return { text: null, ok: false };
    try { var o = JSON.parse(t); return { text: t, obj: o, ok: !checkState(o) }; } catch (e) { return { text: t, ok: false }; }
  }
  function stash(text) { try { localStorage.setItem(CORRUPT, JSON.stringify({ at: new Date().toISOString(), data: text })); } catch (e) {} }
  function build(raw) {
    var s = clone(DEFAULTS);
    if (raw) {
      for (var k in raw) if (k !== 'settings') s[k] = raw[k];
      Object.assign(s.settings, raw.settings || {});
    }
    if (!isKey(s.start)) s.start = dateKey();
    migrate(s);
    if (!isObj(s.custom)) s.custom = {};
    ['exercises', 'workouts', 'plans'].forEach(function (k) { if (!Array.isArray(s.custom[k])) s.custom[k] = []; });
    ['pain', 'counts', 'dose', 'disabled'].forEach(function (k) { if (!isObj(s[k])) s[k] = {}; });
    if (!Array.isArray(s.history)) s.history = [];
    return s;
  }
  /* opts.boot: app start-up, the only time the mirror may stand in for a missing main copy. Any other load with no
   * main copy means the app erased it on purpose (Settings > Start over), so the mirror goes too. */
  function load(opts) {
    var boot = opts && opts.boot, src = readKey(KEY);
    if (src.text == null) {
      if (boot) { var m = readKey(MIRROR); if (m.ok) src = m; }
      else try { localStorage.removeItem(MIRROR); } catch (e) {}
    }
    if (src.text != null && !src.ok) { stash(src.text); var m2 = readKey(MIRROR); src = m2.ok ? m2 : { text: null, ok: false }; }
    try { S = build(src.ok ? src.obj : null); } catch (e) { if (src.text) stash(src.text); S = build(null); }
    if (root.Catalog) {
      try { root.Catalog.setCustom(S.custom); }
      catch (e) { stash(JSON.stringify(S.custom)); S.custom = { exercises: [], workouts: [], plans: [] }; root.Catalog.setCustom(S.custom); }
    }
    return S;
  }
  /* replace the whole state with a backup; null when done, else why not (the current state is then kept) */
  function restore(o) {
    var err = checkState(o); if (err) return err;
    var prev = S;
    try { S = build(clone(o)); if (root.Catalog) root.Catalog.setCustom(S.custom); }
    catch (e) { S = prev; if (root.Catalog) root.Catalog.setCustom(S.custom); return 'it could not be read'; }
    if (!save()) { S = prev; if (root.Catalog) root.Catalog.setCustom(S.custom); return 'this phone\'s storage is full or blocked'; }
    return null;
  }
  /* ask Chrome not to evict our data when the phone runs low on space (once; the answer is remembered by the browser) */
  function askPersist() {
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persisted().then(function (p) { if (!p) return navigator.storage.persist(); }).catch(function () {}); } catch (e) {}
  }
  /* v1 -> v2: exercise ids became snake_case, the six "levels" became days of a plan, and the in-app plan editor,
   * custom exercises and per-day swaps were dropped (content now lives in data/*.json). */
  var OLD_ID = { 'incline-pushup': 'incline_push_up', 'wall-pushup': 'wall_push_up', 'march': 'march_in_place' };
  function newId(id) { return OLD_ID[id] || String(id).replace(/-/g, '_'); }
  function renameKeys(o) { var r = {}; Object.keys(o || {}).forEach(function (k) { r[newId(k)] = o[k]; }); return r; }
  /* v2 -> v3: the user's own exercises, workouts and plans (Workout Studio) get their own place in the state. */
  function migrate(s) {
    var v = s.v || 1;
    if (v < 2) migrateV1(s);
    if (v < 3 && !isObj(s.custom)) s.custom = { exercises: [], workouts: [], plans: [] };
    if (v < VERSION) s.v = VERSION;
    return s;
  }
  function migrateV1(s) {
    s.disabled = renameKeys(s.disabled); s.counts = renameKeys(s.counts); s.dose = renameKeys(s.dose);
    (s.history || []).forEach(function (h) { h.done = (h.done || []).map(newId); h.skipped = (h.skipped || []).map(newId); });
    if (s.level > 1) s.start = addDays(dateKey(), -(s.level - 1) * 14);       // old level N = day 1 of the matching two weeks
    ['level', 'routine', 'custom', 'plans'].forEach(function (k) { delete s[k]; });
    if (s.settings) delete s.settings.lightDay;
    s.reviewed = s.reviewed || ''; s.planId = s.planId || null;
  }
  var saveFailed = false;
  /* true when saved; on failure listeners of the window event "mw:savefail" are told (the app shows an error) */
  function save() {
    try {
      var t = JSON.stringify(S);
      localStorage.setItem(KEY, t); saveFailed = false;
      try { localStorage.setItem(MIRROR, t); } catch (e) {}
    } catch (e) {
      saveFailed = true;
      try { root.dispatchEvent(new CustomEvent('mw:savefail')); } catch (x) {}
    }
    return !saveFailed;
  }

  /* ---------- content (exercise library, workouts, plans) ---------- */
  function lib() { return root.Catalog.exercises; }
  function getEx(id) { return root.Catalog.exercise(id); }
  function plan() { return root.Catalog.plan(S.planId) || root.Catalog.plan(root.Catalog.defaultPlanId); }

  function sidesOf(ex) { return ex.sides && ex.sides.length ? ex.sides : null; }

  /* How much of an exercise to do: the workout entry says (repetitions / durationSeconds / sets); a number the user typed
   * in the exercise sheet replaces the plan's amount for that exercise. */
  var DEFAULT_REPS = 10, DEFAULT_SECS = 30;
  function dose(ex, entry) {
    var o = S.dose[ex.id] || {}, e = entry || {};
    var d = { type: ex.type, sides: sidesOf(ex), sets: Math.max(1, e.sets || 1) };
    if (ex.type === 'reps') d.reps = o.n != null ? o.n : (e.repetitions || DEFAULT_REPS);
    else d.secs = o.n != null ? o.n : (e.durationSeconds || DEFAULT_SECS);
    return d;
  }
  function planAmount(ex, entry) { var e = entry || {}; return ex.type === 'reps' ? (e.repetitions || DEFAULT_REPS) : (e.durationSeconds || DEFAULT_SECS); }
  function eachWord(ex) { return root.Catalog.leftRight(ex) ? 'each side' : 'each way'; }
  function doseText(ex, entry) {
    var d = dose(ex, entry), sd = d.sides ? ' ' + eachWord(ex) : '', sets = d.sets > 1 ? d.sets + ' × ' : '';
    if (d.type === 'reps') return sets + d.reps + ' reps' + sd;
    if (d.type === 'hold') return sets + d.secs + ' s hold' + sd;
    return sets + d.secs + ' s' + sd;
  }
  function spokenDose(ex, entry) {
    var d = dose(ex, entry), sd = d.sides ? (root.Catalog.leftRight(ex) ? ' on each side' : ' in each direction') : '';
    var times = d.sets > 1 ? ', ' + d.sets + ' times' : '';
    if (d.type === 'reps') return d.reps + ' reps' + times + sd;
    if (d.type === 'hold') return 'Hold for ' + d.secs + ' seconds' + times + sd;
    return d.secs + ' seconds' + times + sd;
  }
  function period(ex, entry) { return Math.max(1, ((entry && entry.tempoSeconds) || ex.tempoSeconds || 4) * (S.settings.pace || 1)); }

  /* ---------- which day of the plan is it? ----------
   * Day 1 is the start date; the plan then advances one day per calendar day. Past the last day it starts again. */
  function planPosition(key) {
    var p = plan(), n = p.days.length, idx = Math.max(0, daysBetween(S.start, key));
    return { plan: p, idx: idx, day: p.days[idx % n], total: n, looped: idx >= n };
  }
  function weekOf() { return Math.floor(planPosition(dateKey()).idx / WEEK); }
  function shiftPlan(days) {                         // +7 = repeat the last week; never before day 1
    S.start = addDays(S.start, days);
    if (daysBetween(S.start, dateKey()) < 0) S.start = dateKey();
    S.reviewed = dateKey(); S.lastReviewedWeek = weekOf(); return save();
  }
  function setPlanDay(n) { S.start = addDays(dateKey(), -(Math.max(1, n) - 1)); S.lastReviewedWeek = weekOf(); return save(); }
  function setPlan(id) { S.planId = id; S.start = dateKey(); S.reviewed = ''; S.lastReviewedWeek = 0; S.catchUpSeen = ''; return save(); }
  /* Missed plan days: the plan follows the calendar, so after 2+ missed workout days (rest days don't count) offer to
   * move the start date so today becomes the day after the last workout. null when there is nothing to offer. */
  function catchUp() {
    var today = dateKey(), last = null;
    if (S.history.some(function (h) { return h.date === today; })) return null;
    S.history.forEach(function (h) { if (h.date < today && (!last || h.date > last)) last = h.date; });
    var from = last && addDays(last, 1) > S.start ? addDays(last, 1) : S.start, shift = daysBetween(from, today), missed = 0;
    if (shift < 2) return null;
    for (var i = 0, k = from; i < Math.min(shift, 400); i++, k = addDays(k, 1)) if (!planPosition(k).day.rest) missed++;
    if (missed < 2) return null;
    var tag = last || 'start:' + S.start;           // stays the same until the next workout, so "Not now" sticks
    return { missed: missed, shift: shift, tag: tag, seen: S.catchUpSeen === tag };
  }
  function applyCatchUp() { var c = catchUp(); if (!c) return true; S.catchUpSeen = c.tag; return shiftPlan(c.shift); }
  function dismissCatchUp() { var c = catchUp(); if (c) S.catchUpSeen = c.tag; return save(); }

  /* one workout as a block of the session; exercises the user switched off are skipped (unless ignoreDisabled) */
  function blockOf(w, wi, ignoreDisabled) {
    var items = [];
    (w.exercises || []).forEach(function (en, i) {
      var ex = getEx(en.exerciseId);
      if (ex && (ignoreDisabled || !S.disabled[ex.id])) items.push({ key: wi + ':' + i, id: ex.id, entry: en });
    });
    return items.length ? { id: w.id, title: w.name, workout: w, rounds: Math.max(1, w.rounds || 1), items: items } : null;
  }
  /* today's session: the workouts of the plan day */
  function buildPlan(key) {
    var pos = planPosition(key), day = pos.day, blocks = [];
    if (!day.rest) day.workoutIds.forEach(function (wid, wi) {
      var w = root.Catalog.workout(wid), b = w && blockOf(w, wi);
      if (b) blocks.push(b);
    });
    return { date: key, planId: pos.plan.id, planName: pos.plan.name, day: day.day, total: pos.total, looped: pos.looped,
      rest: day.rest, note: day.note, blocks: blocks };
  }
  /* a session that is not part of the plan: "start this workout now" from the Workout Studio */
  function sessionFor(workoutIds) {
    var blocks = [];
    workoutIds.forEach(function (wid, wi) { var w = root.Catalog.workout(wid), b = w && blockOf(w, wi); if (b) blocks.push(b); });
    return { date: dateKey(), planId: null, planName: '', day: null, total: 0, looped: false, rest: false, note: '', blocks: blocks };
  }
  /* how long a workout takes, in minutes (also works for a draft that is not saved yet) */
  function estimateMinutes(w) {
    var b = blockOf(w, 0, true);
    return b ? estimate(buildSteps({ blocks: [b] })) / 60 : 0;
  }

  /* ---------- the user's own exercises, workouts and plans ----------
   * Kept in S.custom, apart from the built-in packs, so built-in content can never be changed by accident.
   * Items have exactly the shape of the JSON schema (data/schema/types.ts); an exercise may also carry `looks`
   * (the id of a built-in exercise whose picture it borrows). */
  function slug(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 32) || 'item'; }
  function makeId(kind, name) {
    var K = root.Catalog, has = { exercises: K.exercise, workouts: K.workout, plans: K.plan }[kind];
    var base = 'my_' + slug(name), id = base;
    for (var i = 2; has(id); i++) id = base + '_' + i;
    return id;
  }
  function saveCustom(kind, item) {
    if (!item.id) item.id = makeId(kind, item.name);
    var list = S.custom[kind], at = -1;
    list.forEach(function (x, i) { if (x.id === item.id) at = i; });
    if (at >= 0) list[at] = item; else list.push(item);
    save(); root.Catalog.setCustom(S.custom);
    return item;
  }
  function isCustom(kind, id) {
    var K = root.Catalog, o = { exercises: K.exercise, workouts: K.workout, plans: K.plan }[kind](id);
    return !!(o && o.custom);
  }
  function workoutsUsing(exerciseId) { return root.Catalog.workouts.filter(function (w) { return w.exercises.some(function (e) { return e.exerciseId === exerciseId; }); }); }
  function plansUsing(workoutId) { return root.Catalog.plans.filter(function (p) { return p.days.some(function (d) { return d.workoutIds.indexOf(workoutId) >= 0; }); }); }
  function deleteCustom(kind, id) {
    S.custom[kind] = S.custom[kind].filter(function (x) { return x.id !== id; });
    if (kind === 'workouts') {                       // days that used it fall back to rest days
      S.custom.plans.forEach(function (p) {
        p.days = p.days.map(function (d) {
          if (d.type === 'rest') return d;
          var ids = (d.workoutIds || [d.workoutId]).filter(function (x) { return x && x !== id; }), o = { day: d.day };
          if (!ids.length) o.type = 'rest'; else if (ids.length === 1) o.workoutId = ids[0]; else o.workoutIds = ids;
          if (d.note) o.note = d.note;
          return o;
        });
      });
    }
    save(); root.Catalog.setCustom(S.custom);
    if (kind === 'plans' && S.planId === id) setPlan(root.Catalog.defaultPlanId);
  }

  /* ---------- turn a session into the ordered list of steps the player runs ---------- */
  /* There is no instruction step: every exercise starts straight from a short transition
     ("Next: X. Right side first. <note>. <tip>. 3-2-1"). The transition is long enough for what is said in it, and
     POSTURE_EXTRA longer when you have to get down to the floor or back up. Instructions live in a bottom sheet. */
  var DEFAULT_REST = 8, MIN_REST = 3, WORKOUT_REST = 10, SWITCH_REST = 6, START_LEAD = 6, POSTURE_EXTRA = 5, MAX_TALK_REST = 25, COUNTDOWN = 3.5;
  var FLOOR_RE = /hands and knees|\blie\b|\blying\b|\bkneel|\bplank\b|forearms?\b|face down|on your back|on your side|on the floor|^sit with your knees/i;
  /* 'floor' or 'up' (standing / on a chair). An exercise may say so itself (`posture`); otherwise its first step tells. */
  function posture(ex) {
    if (ex.posture) return /floor|supine|prone|kneel|quadruped|lying|side/i.test(ex.posture) ? 'floor' : 'up';
    var first = String((ex.instructions && ex.instructions.steps && ex.instructions.steps[0]) || ex.description || '');
    if (/^\s*(stand|sit or stand|stand or sit|sit tall)/i.test(first)) return 'up';
    return FLOOR_RE.test(first) ? 'floor' : 'up';
  }
  function tipDue(ex) {
    var d = S.settings.detail, c = ex.instructions && ex.instructions.cue;
    return !!c && (d === 'full' || (d === 'auto' && (S.counts[ex.id] || 0) < 3));
  }
  function sideFirst(ex, side) { return side ? side.charAt(0).toUpperCase() + side.slice(1) + (root.Catalog.leftRight(ex) ? ' side' : '') + ' first.' : ''; }
  /* what the player says in the transition before an exercise: [{ text, keep }]; `keep` lines are not cut off by the countdown */
  function transitionTalk(inst, why, shortRest) {
    var ex = inst.ex, d = dose(ex, inst.entry), out = [];
    if (why === 'start') out.push({ text: 'Let us begin. Stop if you feel sharp pain.', keep: true }, { text: 'First up: ' + ex.name + '.', keep: true });
    else out.push({ text: (shortRest ? 'Next: ' : 'Rest. Next up: ') + ex.name + '.', keep: true });
    if (d.sides) out.push({ text: sideFirst(ex, d.sides[0]), keep: true });
    if (inst.entry && inst.entry.note) out.push({ text: String(inst.entry.note), keep: true });
    if (tipDue(ex)) out.push({ text: ex.instructions.cue, keep: false });
    return out;
  }
  function talkSecs(talk) { var r = S.settings.rate || 1; return talk.reduce(function (a, l) { return a + 0.5 + l.text.length / 14 / r; }, 0); }
  function fitTalk(base, talk) { return Math.max(base, Math.min(MAX_TALK_REST, Math.ceil(talkSecs(talk) + COUNTDOWN))); }
  function restAfter(inst) {                         // rest taken after a set of this entry
    var w = inst.block.workout, en = inst.entry, s;
    if (en.restSeconds != null) s = en.restSeconds;
    else if (w.category === 'strength' && S.settings.restStrength) s = S.settings.restStrength;   // the "rest between strength exercises" setting
    else s = w.restSeconds != null ? w.restSeconds : DEFAULT_REST;
    return Math.max(MIN_REST, s);
  }
  function buildSteps(session) {
    var insts = [], steps = [];
    session.blocks.forEach(function (b) {
      for (var r = 1; r <= b.rounds; r++) b.items.forEach(function (it) { insts.push({ block: b, ex: getEx(it.id), entry: it.entry, round: r, rounds: b.rounds }); });
    });
    insts.forEach(function (inst, i) {
      var ex = inst.ex, d = dose(ex, inst.entry), prev = insts[i - 1], first = d.sides ? d.sides[0] : null, per = period(ex, inst.entry);
      var move = prev ? (posture(prev.ex) !== posture(ex) ? posture(ex) : null) : (posture(ex) === 'floor' ? 'floor' : null);
      var base = (prev ? (prev.block !== inst.block ? WORKOUT_REST : restAfter(prev)) : START_LEAD) + (move ? POSTURE_EXTRA : 0);
      var talk = transitionTalk(inst, prev ? 'between' : 'start', base <= 6);
      steps.push({ kind: 'rest', why: prev ? 'between' : 'start', secs: fitTalk(base, talk), exi: i, talk: talk, move: move, first: first });
      (d.sides || [null]).forEach(function (sd, si) {
        if (si > 0) steps.push({ kind: 'rest', why: 'switch', secs: SWITCH_REST, exi: i, sideIdx: si, side: sd });
        for (var s = 1; s <= d.sets; s++) {
          if (s > 1) steps.push({ kind: 'rest', why: 'breathe', secs: restAfter(inst), exi: i, sideIdx: si, side: sd });
          var st = { kind: 'work', mode: d.type, side: sd, sideIdx: si, set: s, sets: d.sets, exi: i };
          if (d.type === 'reps') { st.n = d.reps; st.per = per; } else st.secs = d.secs;
          steps.push(st);
        }
      });
    });
    return { steps: steps, insts: insts };
  }
  function estimate(built) {
    var tot = 0;
    built.steps.forEach(function (st) {
      var ex = built.insts[st.exi].ex;
      if (st.kind === 'rest') tot += st.secs;
      else if (st.mode === 'reps') tot += st.n * (st.per || period(ex));
      else tot += st.secs;
    });
    return tot;
  }

  /* ---------- progress ---------- */
  function sessions() { return S.history.filter(function (h) { return h.completed; }); }
  /* every day with any workout, finished or ended early (minutes, heatmap and week view count both) */
  function activeDays() { var d = {}; S.history.forEach(function (h) { if (h.completed || (h.done && h.done.length)) d[h.date] = (d[h.date] || 0) + 1; }); return d; }
  /* Days in a row with a finished workout. A rest day of the active plan keeps the streak going (it doesn't add to it),
     and today doesn't break it before you have worked out. */
  function streak() {
    var days = {}; sessions().forEach(function (h) { days[h.date] = 1; });
    var k = dateKey(), n = 0;
    if (!days[k]) k = addDays(k, -1);
    for (var guard = 0; guard < 3660; guard++, k = addDays(k, -1)) {
      if (days[k]) n++;
      else if (!(k >= S.start && planPosition(k).day.rest)) break;
    }
    return n;
  }
  /* back pain per day: the morning log and any "back pain right now" from a workout summary; the worse one counts */
  function painLog() {
    var o = {};
    Object.keys(S.pain).forEach(function (k) { if (typeof S.pain[k] === 'number') o[k] = S.pain[k]; });
    S.history.forEach(function (h) { if (typeof h.painAfter === 'number' && !(o[h.date] >= h.painAfter)) o[h.date] = h.painAfter; });
    return o;
  }
  function basePain() {
    if (S.settings.basePain != null) return S.settings.basePain;
    var ks = Object.keys(S.pain).sort();
    return ks.length ? S.pain[ks[0]] : null;
  }
  /* "move on only after a full week where every set was finished with good form, you could have done
      2+ more reps, and back pain was no worse than your baseline". The plan itself advances daily; this only
      suggests repeating the week (or stepping back after a pain flare) at the start of each new week. */
  /* A summary question left unanswered (null) is "no answer", not a "no": only an explicit "Not quite" / "No" holds
     you back. Pain counts both the morning log and post-workout pain (painLog). */
  function advice() {
    var today = dateKey(), from = addDays(today, -(WEEK - 1)), pos = planPosition(today), pain = painLog();
    var wk = sessions().filter(function (h) { return h.date >= from && h.date <= today; });
    var base = basePain(), out = { back: false, repeat: false, text: '', count: wk.length };
    var week = Math.floor(pos.idx / WEEK), lrw = typeof S.lastReviewedWeek === 'number' ? S.lastReviewedWeek : -1;
    var weekStart = !pos.looped && pos.idx >= WEEK && week > lrw && S.reviewed !== today;
    var recent = Object.keys(pain).filter(function (k) { return k >= addDays(today, -2) && k <= today; });
    var flare = base != null && recent.some(function (k) { return pain[k] >= base + 3; });
    if (flare) {
      out.back = pos.idx >= WEEK && S.reviewed !== today;
      out.text = 'Your back was much sorer than usual recently. If it flared up, go back one week in the plan.';
      return out;
    }
    var form = wk.every(function (h) { return h.form !== false; }), extra = wk.every(function (h) { return h.extra !== false; });
    var painOk = Object.keys(pain).filter(function (k) { return k >= from && k <= today; }).every(function (k) { return base == null || pain[k] <= base; });
    if (wk.length >= 5 && form && extra && painOk) out.text = 'Great week. Every set felt good and you had reps in reserve. Carry on with the plan.';
    else {
      out.repeat = weekStart;
      out.text = 'Ready for the next week after 5 or more sessions where you finish every set with good form, could do 2+ more reps, and your back is no worse than usual. Last 7 days: ' + wk.length + ' session' + (wk.length === 1 ? '' : 's') + '.';
    }
    return out;
  }

  /* ---------- sound ---------- */
  /* A chime (triangle + an octave harmonic, fast attack, short decay) carries across a room on a phone speaker far
     better than a soft sine. The context is suspended while no workout runs so it does not hold Android audio focus. */
  var Sound = {
    ctx: null, sleepTimer: 0,
    unlock: function () {
      clearTimeout(this.sleepTimer);
      try {
        if (!this.ctx) this.ctx = new (root.AudioContext || root.webkitAudioContext)();
        if (this.ctx.state === 'suspended') this.ctx.resume();
      } catch (e) {}
    },
    sleep: function (delayMs) {
      var self = this; clearTimeout(this.sleepTimer);
      this.sleepTimer = setTimeout(function () { try { if (self.ctx && self.ctx.state === 'running') self.ctx.suspend(); } catch (e) {} }, delayMs == null ? 1500 : delayMs);
    },
    beep: function (freq, dur, vol) {
      if (!S.settings.beep || !this.ctx) return;
      try {
        var c = this.ctx, t = c.currentTime, d = Math.max(0.08, dur || 0.12), peak = Math.min(0.9, (vol || 0.12) * 3.5);
        if (c.state === 'suspended') c.resume();
        var g = c.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(peak, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        g.connect(c.destination);
        [[1, 'triangle', 1], [2, 'sine', 0.35]].forEach(function (h) {
          var o = c.createOscillator(), hg = c.createGain();
          o.type = h[1]; o.frequency.value = (freq || 660) * h[0]; hg.gain.value = h[2];
          o.connect(hg); hg.connect(g); o.start(t); o.stop(t + d + 0.03);
        });
      } catch (e) {}
    },
    buzz: function (p) { if (S.settings.vibrate && navigator.vibrate) try { navigator.vibrate(p || 80); } catch (e) {} }
  };

  /* ---------- voice (built-in text-to-speech, works offline on Android) ----------
   * Indian English (en-IN) is the default. Android Chrome can be slow to start speaking, drops a
   * sentence that is spoken straight after a cancel, and its "network" voices can stall, so:
   *  - prefer an on-device en-IN voice,
   *  - wait a moment after a cancel,
   *  - if speech has not started 3 seconds after a sentence reaches the front of our own queue, retry once with the
   *    phone's default en-IN voice, then give up on that sentence.
   * Sentences go through our own queue (one utterance handed to the engine at a time), so a timer belonging to a
   * sentence never runs while an earlier sentence is still being spoken. `keep` sentences (exercise names, notes)
   * are never cut off by now(): a countdown digit that arrives while one is queued or playing is dropped. */
  var Voice = {
    ok: 'speechSynthesis' in root && 'SpeechSynthesisUtterance' in root,
    voices: [], token: 0, q: [], cur: null, onchange: null,
    load: function () {
      if (!this.ok) return;
      try { this.voices = speechSynthesis.getVoices().filter(function (v) { return /^en/i.test(v.lang); }); } catch (e) {}
      if (this.onchange) try { this.onchange(this.voices); } catch (e) {}
    },
    init: function () {
      if (!this.ok) return;
      var self = this; this.load();
      try { speechSynthesis.onvoiceschanged = function () { self.load(); }; } catch (e) {}
    },
    pick: function () {
      if (!this.voices.length) this.load();
      var vs = this.voices, want = S.settings.voiceName, mine = want && vs.filter(function (v) { return v.name === want; })[0];
      if (mine) return mine;
      var isIN = function (v) { return /en[-_]IN/i.test(v.lang); }, local = function (v) { return v.localService !== false; };
      return vs.filter(function (v) { return isIN(v) && local(v); })[0] || vs.filter(isIN)[0] ||
        vs.filter(function (v) { return /en[-_]GB/i.test(v.lang) && local(v); })[0] || vs.filter(function (v) { return /^en/i.test(v.lang) && local(v); })[0] || null;
    },
    enabled: function () { return this.ok && S.settings.voice; },
    busy: function () {
      if (this.cur || this.q.length) return true;
      try { return this.ok && (speechSynthesis.speaking || speechSynthesis.pending); } catch (e) { return false; }
    },
    holding: function () { return !!(this.cur && this.cur.keep) || this.q.some(function (it) { return it.keep; }); },
    warm: function () { this.load(); try { speechSynthesis.resume(); } catch (e) {} },
    lastCancel: 0,
    cancel: function () {
      var all = (this.cur ? [this.cur] : []).concat(this.q);
      this.token++; this.lastCancel = Date.now(); this.cur = null; this.q = [];
      all.forEach(function (it) { it.fin(); });
      if (this.ok) try { speechSynthesis.cancel(); } catch (e) {}
    },
    /* queued after whatever is already queued; resolves when spoken (or dropped). opts: { keep, onstart } */
    say: function (text, opts) {
      var self = this;
      if (typeof opts === 'function') opts = { onstart: opts };
      opts = opts || {};
      if (root.__said && self.enabled() && text) root.__said.push(text);
      return new Promise(function (res) {
        if (!self.enabled() || !text) { res(); return; }
        var it = { text: String(text), keep: !!opts.keep, onstart: opts.onstart, started: false, done: false, timers: [] };
        it.fin = function () { if (it.done) return; it.done = true; it.timers.forEach(clearTimeout); res(); };
        self.q.push(it);
        self.pump();
      });
    },
    pump: function () {
      var self = this;
      if (self.cur || !self.q.length) return;
      var it = self.cur = self.q.shift(), speed = root.__speed || 1, seq = 0;
      var next = function () { it.fin(); if (self.cur === it) { self.cur = null; self.pump(); } };
      if (speed > 1) { it.started = true; if (it.onstart) it.onstart(); it.timers.push(setTimeout(next, 200 / speed)); return; }   // test mode
      var est = Math.max(900, it.text.length * 75 / (S.settings.rate || 1)) + 1200;
      function attempt(useVoice, isRetry) {
        if (it.done) return;
        try {
          var u = new SpeechSynthesisUtterance(it.text), v = useVoice ? self.pick() : null, mine = ++seq;
          if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'en-IN';
          u.rate = S.settings.rate || 1; u.pitch = 1;
          u.onstart = function () {
            if (mine !== seq || it.done) return;
            it.started = true; if (it.onstart) it.onstart();
            it.timers.push(setTimeout(next, est * 2.2));      // started but never ended: move on
          };
          u.onend = u.onerror = function () { if (mine === seq) next(); };
          try { speechSynthesis.resume(); } catch (e) {}
          speechSynthesis.speak(u);
          it.timers.push(setTimeout(function () {             // reached the front 3 s ago and never started
            if (it.started || it.done || mine !== seq) return;
            seq++; self.lastCancel = Date.now();
            try { speechSynthesis.cancel(); } catch (e) {}
            if (isRetry) next(); else it.timers.push(setTimeout(function () { attempt(false, true); }, 150));
          }, 3000));
        } catch (e) { next(); }
      }
      var wait = Math.max(0, 150 - (Date.now() - self.lastCancel));   // Android drops speech right after a cancel
      if (wait) it.timers.push(setTimeout(function () { attempt(true); }, wait)); else attempt(true);
    },
    /* interrupts whatever is playing, except a `keep` sentence: then this one is dropped (a skipped countdown digit) */
    now: function (text, opts) {
      if (this.holding()) return Promise.resolve(false);
      this.cancel();
      return this.say(text, opts);
    },
    seq: function (list, from, onIdx) {          // speak sentences one by one; false if interrupted
      var tok = this.token, self = this;
      return (async function () {
        for (var i = from || 0; i < list.length; i++) {
          if (tok !== self.token) return false;
          if (onIdx) onIdx(i);
          await self.say(list[i]);
        }
        return tok === self.token;
      })();
    }
  };

  var WakeLock = {
    lock: null, want: false,
    async on() {
      this.want = true;
      if (this.lock && !this.lock.released) return;            // still held: never stack a second sentinel
      this.off(); this.want = true;
      try {
        if (!navigator.wakeLock || document.hidden) return;
        var l = await navigator.wakeLock.request('screen');
        if (this.want && !this.lock) this.lock = l; else l.release();   // off() (or another on()) ran while we waited
      } catch (e) {}
    },
    off() { this.want = false; try { if (this.lock) this.lock.release(); } catch (e) {} this.lock = null; }
  };

  root.Core = {
    get S() { return S; }, load: load, save: save, clone: clone, DEFAULTS: DEFAULTS,
    dateKey: dateKey, parseKey: parseKey, daysBetween: daysBetween, addDays: addDays,
    lib: lib, getEx: getEx, plan: plan, planPosition: planPosition, setPlan: setPlan, setPlanDay: setPlanDay, shiftPlan: shiftPlan,
    sidesOf: sidesOf, dose: dose, planAmount: planAmount, doseText: doseText, spokenDose: spokenDose, period: period,
    buildPlan: buildPlan, sessionFor: sessionFor, buildSteps: buildSteps, estimate: estimate, estimateMinutes: estimateMinutes,
    saveCustom: saveCustom, deleteCustom: deleteCustom, isCustom: isCustom, makeId: makeId, workoutsUsing: workoutsUsing, plansUsing: plansUsing,
    sessions: sessions, streak: streak, basePain: basePain, advice: advice,
    activeDays: activeDays, painLog: painLog, catchUp: catchUp, applyCatchUp: applyCatchUp, dismissCatchUp: dismissCatchUp,
    checkState: checkState, restore: restore, askPersist: askPersist, isEdited: function (id) { return !!(S.dose[id] && S.dose[id].n != null); },
    Sound: Sound, Voice: Voice, WakeLock: WakeLock, saveFailed: function () { return saveFailed; },
    posture: posture, tipDue: tipDue, sideFirst: sideFirst
  };
})(window);
