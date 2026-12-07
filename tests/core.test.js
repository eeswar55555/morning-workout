'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { KEY, MIRROR, CORRUPT, loadCore, plain } = require('./helpers');

/* the user's own content used by these tests (kept in S.custom, like Workout Studio items) */
const CUSTOM = {
  exercises: [
    { id: 't_up', name: 'Test up', type: 'reps', tempoSeconds: 3, instructions: { steps: ['Stand tall with your feet apart.'], cue: 'Keep your chest up.' } },
    { id: 't_up2', name: 'Test up two', type: 'reps', posture: 'standing', instructions: { steps: ['Hold the chair.'] } },
    { id: 't_floor', name: 'Test floor', type: 'hold', sides: ['right', 'left'], instructions: { steps: ['Lie on your back.'] } },
    { id: 't_way', name: 'Test way', type: 'time', sides: ['forward', 'backward'], instructions: { steps: ['Stand tall.'] } }
  ],
  workouts: [
    { id: 't_w', name: 'Test workout', restSeconds: 8, exercises: [
      { exerciseId: 't_up', repetitions: 5, tempoSeconds: 6 },
      { exerciseId: 't_up2', repetitions: 4 },
      { exerciseId: 't_floor', durationSeconds: 20 },
      { exerciseId: 't_way', durationSeconds: 10 },
      { exerciseId: 't_up', repetitions: 3 }] }
  ],
  plans: [
    { id: 't_rest', name: 'Plan with a rest day', days: Array.from({ length: 14 }, (_, i) => i === 1 ? { day: 2, type: 'rest' } : { day: i + 1, workoutId: 't_w' }) },
    { id: 't_all', name: 'Plan without rest days', days: Array.from({ length: 14 }, (_, i) => ({ day: i + 1, workoutId: 't_w' })) }
  ]
};

/* fresh app with a saved state; make(d, today) returns the state, d(n) = the date n days from today */
async function setup(make) {
  const win = await loadCore(), C = win.Core, today = C.dateKey(), d = n => C.addDays(today, n);
  if (make) {
    const s = Object.assign({ v: 3, start: d(0), planId: 't_rest', history: [], custom: CUSTOM }, make(d, today));
    s.settings = Object.assign({ detail: 'off' }, s.settings);
    win.localStorage.setItem(KEY, JSON.stringify(s));
  }
  C.load({ boot: true });
  return { win, C, d, today };
}
const done = (date, more) => Object.assign({ date, completed: true, done: ['t_up'] }, more);

test('streak: a scheduled rest day keeps the streak going', async () => {
  // today = day 4; day 2 is a rest day; workouts on day 1 and day 3
  const { C } = await setup(d => ({ start: d(-3), history: [done(d(-3)), done(d(-1))] }));
  assert.equal(C.streak(), 2);
});

test('streak: a missed workout day breaks it; today counts once done; partial workouts do not count', async () => {
  let { C } = await setup(d => ({ planId: 't_all', start: d(-3), history: [done(d(-3)), done(d(-1))] }));
  assert.equal(C.streak(), 1);
  ({ C } = await setup(d => ({ start: d(-3), history: [done(d(-3)), done(d(-1)), done(d(0))] })));
  assert.equal(C.streak(), 3);
  ({ C } = await setup(d => ({ planId: 't_all', start: d(-3), history: [{ date: d(-1), completed: false, done: ['t_up'] }] })));
  assert.equal(C.streak(), 0);
});

test('planPosition: day index from the start date, loops after the last day', async () => {
  let { C, d, today } = await setup(d => ({ start: d(-3) }));
  let p = C.planPosition(today);
  assert.equal(p.idx, 3); assert.equal(p.day.day, 4); assert.equal(p.total, 14); assert.equal(p.looped, false);
  assert.equal(C.planPosition(d(-2)).day.rest, true);
  ({ C, today } = await setup(d => ({ start: d(-14) })));
  p = C.planPosition(today);
  assert.equal(p.idx, 14); assert.equal(p.day.day, 1); assert.equal(p.looped, true);
});

test('advice: weekly review is offered once per new plan week (lastReviewedWeek)', async () => {
  let { C } = await setup(d => ({ start: d(-7), lastReviewedWeek: 0 }));
  assert.equal(C.advice().repeat, true, 'week 1 not reviewed yet');
  ({ C } = await setup(d => ({ start: d(-7), lastReviewedWeek: 1 })));
  assert.equal(C.advice().repeat, false, 'week 1 already reviewed');
  ({ C } = await setup((d, today) => ({ start: d(-7), lastReviewedWeek: 0, reviewed: today })));
  assert.equal(C.advice().repeat, false, 'reviewed today');
  ({ C } = await setup(d => ({ start: d(-6), lastReviewedWeek: -1 })));
  assert.equal(C.advice().repeat, false, 'still in week 0');
  ({ C } = await setup(d => ({ start: d(-13), lastReviewedWeek: 0 })));
  assert.equal(C.advice().repeat, true, 'mid-week 1 (day 14) still counts as unreviewed');
});

test('advice: only the last 7 days count; unanswered questions are not a "no"', async () => {
  let { C } = await setup(d => ({ start: d(-20), history: [done(d(-7)), done(d(-6))] }));
  assert.equal(C.advice().count, 1);
  ({ C } = await setup(d => ({ start: d(-10), lastReviewedWeek: 0, history: [-4, -3, -2, -1, 0].map(n => done(d(n), { form: null, extra: true })) })));
  let a = C.advice();
  assert.equal(a.count, 5); assert.match(a.text, /Great week/); assert.equal(a.repeat, false);
  ({ C } = await setup(d => ({ start: d(-10), lastReviewedWeek: 0, history: [-4, -3, -2, -1, 0].map(n => done(d(n), { form: n === -2 ? false : true, extra: true })) })));
  a = C.advice();
  assert.doesNotMatch(a.text, /Great week/); assert.equal(a.repeat, true);
});

test('advice: a pain flare (morning log or post-workout pain) suggests going back a week', async () => {
  let { C } = await setup(d => ({ start: d(-10), settings: { basePain: 1 }, history: [done(d(0), { painAfter: 5 })] }));
  let a = C.advice();
  assert.equal(a.back, true); assert.match(a.text, /sorer than usual/);
  ({ C } = await setup(d => ({ start: d(-10), settings: { basePain: 1 }, pain: { [d(-1)]: 4 } })));
  assert.equal(C.advice().back, true);
  ({ C } = await setup(d => ({ start: d(-10), settings: { basePain: 1 }, pain: { [d(-3)]: 6 } })));
  assert.equal(C.advice().back, false, 'flares older than 2 days are ignored');
});

test('catchUp: offers a shift after 2+ missed workout days, rest days do not count', async () => {
  let { C, d } = await setup(d => ({ planId: 't_all', start: d(-10), history: [done(d(-5))] }));
  assert.deepEqual(plain(C.catchUp()), { missed: 4, shift: 4, tag: d(-5), seen: false });
  ({ C, d } = await setup(d => ({ start: d(-3) })));        // days 1 (workout), 2 (rest), 3 (workout) missed
  assert.deepEqual(plain(C.catchUp()), { missed: 2, shift: 3, tag: 'start:' + d(-3), seen: false });
  ({ C } = await setup(d => ({ start: d(-2) })));           // only day 1 missed, day 2 is rest
  assert.equal(C.catchUp(), null);
  ({ C } = await setup(d => ({ planId: 't_all', start: d(-10), history: [done(d(-2))] })));
  assert.equal(C.catchUp(), null, 'one missed day');
  ({ C } = await setup(d => ({ planId: 't_all', start: d(-10), history: [done(d(-5)), done(d(0))] })));
  assert.equal(C.catchUp(), null, 'already worked out today');
});

test('applyCatchUp: today becomes the day after the last workout and the offer is marked seen', async () => {
  const { win, C, d, today } = await setup(d => ({ planId: 't_all', start: d(-10), history: [done(d(-5))] }));
  assert.equal(C.planPosition(d(-5)).idx, 5);
  assert.equal(C.applyCatchUp(), true);
  assert.equal(C.S.start, d(-6));
  assert.equal(C.planPosition(today).idx, 6);
  assert.equal(C.S.catchUpSeen, d(-5));
  assert.equal(C.catchUp().seen, true);
  assert.equal(JSON.parse(win.localStorage.getItem(KEY)).start, d(-6), 'saved');
  const fresh = await setup(d => ({ planId: 't_all', start: d(-3), history: [done(d(-1))] }));
  assert.equal(fresh.C.applyCatchUp(), true, 'nothing to offer is not an error');
  assert.equal(fresh.C.S.start, fresh.d(-3));
});

test('migrate: S.custom survives every version step', async () => {
  for (const v of [2, 3, 4]) {
    const { C } = await setup(() => ({ v }));
    assert.deepEqual(plain(C.S.custom), CUSTOM, 'v' + v);
    assert.equal(C.S.v, Math.max(v, 3));
    assert.ok(C.getEx('t_up') && C.getEx('t_up').custom, 'custom items reach the Catalog (v' + v + ')');
  }
  const { C } = await setup(() => ({ v: 1, custom: undefined, disabled: { 'incline-pushup': true } }));
  assert.deepEqual(plain(C.S.custom), { exercises: [], workouts: [], plans: [] });
  assert.deepEqual(plain(C.S.disabled), { incline_push_up: true }, 'v1 ids renamed');
  assert.equal(C.S.v, 3);
});

test('load: falls back to the mirror copy at start-up only', async () => {
  const { win, C } = await setup();
  const saved = JSON.stringify({ v: 3, start: C.dateKey(), history: [{ date: C.dateKey(), completed: true, done: [] }] });
  win.localStorage.removeItem(KEY); win.localStorage.setItem(MIRROR, saved);
  C.load({ boot: true });
  assert.equal(C.S.history.length, 1);
  win.localStorage.removeItem(KEY);
  C.load();                                                   // Settings > Start over
  assert.equal(C.S.history.length, 0);
  assert.equal(win.localStorage.getItem(MIRROR), null, 'mirror erased too');
});

test('load: unreadable data is stashed under mw.corrupt; mirror or defaults are used', async () => {
  const { win, C } = await setup();
  const good = JSON.stringify({ v: 3, start: C.dateKey(), history: [{ date: C.dateKey(), completed: true, done: [] }] });
  win.localStorage.setItem(KEY, '{"v":3,"history":[');
  win.localStorage.setItem(MIRROR, good);
  C.load({ boot: true });
  assert.equal(C.S.history.length, 1, 'mirror used');
  assert.equal(JSON.parse(win.localStorage.getItem(CORRUPT)).data, '{"v":3,"history":[');
  win.localStorage.removeItem(MIRROR); win.localStorage.setItem(KEY, JSON.stringify({ v: 3, history: 'nope' }));
  C.load({ boot: true });
  assert.deepEqual(plain(C.S.history), [], 'defaults');
  assert.equal(C.S.settings.voice, true);
  assert.match(JSON.parse(win.localStorage.getItem(CORRUPT)).data, /nope/);
});

test('checkState / restore reject malformed backups and keep the current state', async () => {
  const { win, C, today } = await setup(d => ({ history: [done(d(-1))] }));
  const bad = [null, [], 'x', {}, { history: 'x' }, { history: [{ date: 'yesterday' }] }, { history: [null] },
    { history: [], start: 'soon' }, { history: [{ date: '2026-13-45' }] }, { history: [], start: '2026-02-31' }, { history: [], settings: [] }, { history: [], pain: 5 }, { history: [], counts: [] },
    { v: 3, history: [], custom: [] }, { v: 3, history: [], custom: { exercises: 'x' } }, { v: 3, history: [], custom: { workouts: [{ id: 'w' }] } },
    { v: 3, history: [], custom: { plans: [{ id: 'p', days: {} }] } }];
  const before = C.S;
  for (const o of bad) {
    assert.equal(typeof C.checkState(o), 'string', JSON.stringify(o));
    assert.equal(typeof C.restore(o), 'string');
    assert.equal(C.S, before);
  }
  const good = { v: 2, start: today, history: [done(today)], custom: CUSTOM };
  assert.equal(C.checkState(good), null);
  assert.equal(C.restore(good), null);
  assert.deepEqual(plain(C.S.history), [done(today)]);
  assert.deepEqual(plain(C.S.custom), CUSTOM);
  assert.deepEqual(JSON.parse(win.localStorage.getItem(KEY)).history, [done(today)]);
});

test('save: a storage failure is reported (return value, saveFailed, mw:savefail event)', async () => {
  const { win, C, today } = await setup(() => ({}));
  win.localStorage.failSet = true;
  assert.equal(C.save(), false);
  assert.equal(C.saveFailed(), true);
  assert.ok(win.events.includes('mw:savefail'));
  const before = C.S;
  assert.match(C.restore({ v: 3, start: today, history: [] }), /storage/);
  assert.equal(C.S, before, 'restore that cannot be saved keeps the current state');
  win.localStorage.failSet = false;
  assert.equal(C.save(), true);
  assert.equal(C.saveFailed(), false);
  assert.equal(win.localStorage.getItem(MIRROR), win.localStorage.getItem(KEY), 'mirror written');
});

test('painLog: morning log and post-workout pain combined, the worse one counts', async () => {
  const { C, d } = await setup(d => ({ pain: { [d(-3)]: 3, [d(-2)]: 6, [d(-5)]: 'x' },
    history: [done(d(-3), { painAfter: 5 }), done(d(-2), { painAfter: 4 }), done(d(-1), { painAfter: 2 }), done(d(0))] }));
  assert.deepEqual(plain(C.painLog()), { [d(-3)]: 5, [d(-2)]: 6, [d(-1)]: 2 });
});

test('activeDays: finished and ended-early workouts count, empty attempts do not', async () => {
  const { C, d } = await setup(d => ({ history: [done(d(-3)), done(d(-3)), { date: d(-2), completed: false, done: ['t_up'] },
    { date: d(-1), completed: false, done: [] }, { date: d(-4), completed: false }] }));
  assert.deepEqual(plain(C.activeDays()), { [d(-3)]: 2, [d(-2)]: 1 });
  assert.equal(C.sessions().length, 2);
});

test('step builder: tempo, posture transitions and side order', async () => {
  const { C } = await setup(() => ({}));
  const built = C.buildSteps(C.sessionFor(['t_w']));
  const work = built.steps.filter(s => s.kind === 'work'), rests = built.steps.filter(s => s.kind === 'rest' && s.why !== 'switch');
  // entry.tempoSeconds (6) overrides the exercise's (3); without either the default is 4 s
  assert.deepEqual(plain(work.filter(s => s.mode === 'reps').map(s => [s.exi, s.per])), [[0, 6], [1, 4], [4, 3]]);
  // standing -> floor -> standing: +5 s on top of the 8 s rest, and the player is told to move
  assert.deepEqual(plain(rests.map(s => [s.exi, s.move, s.secs])), [[0, null, rests[0].secs], [1, null, 8], [2, 'floor', 13], [3, 'up', 13], [4, null, 8]]);
  assert.equal(C.posture(C.getEx('t_floor')), 'floor', 'inferred from "Lie on your back"');
  assert.equal(C.posture(C.getEx('t_up2')), 'up', 'explicit posture');
  // sides: first side named in the transition, a switch rest between the sides
  assert.equal(rests[2].first, 'right');
  assert.ok(rests[2].talk.some(l => l.text === 'Right side first.'));
  assert.ok(rests[3].talk.some(l => l.text === 'Forward first.'));
  assert.deepEqual(plain(built.steps.filter(s => s.exi === 2).map(s => [s.kind, s.why || s.side])), [['rest', 'between'], ['work', 'right'], ['rest', 'switch'], ['work', 'left']]);
  C.S.settings.pace = 1.5;
  assert.equal(C.buildSteps(C.sessionFor(['t_w'])).steps.find(s => s.kind === 'work').per, 9, 'pace scales the tempo');
});

test('step builder: a floor exercise first gets the posture extra on the start lead', async () => {
  const { C } = await setup(() => ({ custom: Object.assign({}, CUSTOM, { workouts: [{ id: 't_w', name: 'Floor first', exercises: [{ exerciseId: 't_floor', durationSeconds: 20 }] }] }) }));
  const first = C.buildSteps(C.sessionFor(['t_w'])).steps[0];
  assert.equal(first.move, 'floor');
  assert.ok(first.secs >= 11, 'start lead 6 + 5');
});

test('sideFirst and tipDue', async () => {
  const { C } = await setup(() => ({ settings: { detail: 'auto' } }));
  const up = C.getEx('t_up'), fl = C.getEx('t_floor'), way = C.getEx('t_way');
  assert.equal(C.sideFirst(fl, 'right'), 'Right side first.');
  assert.equal(C.sideFirst(way, 'forward'), 'Forward first.');
  assert.equal(C.sideFirst(up, null), '');
  assert.equal(C.tipDue(up), true, 'auto: first 3 times');
  assert.equal(C.tipDue(fl), false, 'no cue');
  C.S.counts.t_up = 3;
  assert.equal(C.tipDue(up), false);
  C.S.settings.detail = 'full';
  assert.equal(C.tipDue(up), true);
  C.S.settings.detail = 'off';
  assert.equal(C.tipDue(up), false);
  C.S.settings.detail = 'auto'; C.S.counts.t_up = 0;
  const talk = C.buildSteps(C.sessionFor(['t_w'])).steps[0].talk;
  assert.ok(talk.some(l => l.text === 'Keep your chest up.' && l.keep === false), 'the tip is said in the transition');
});
