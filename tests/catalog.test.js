'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const { APP } = require('./helpers');
const { Pack } = require(path.join(APP, 'catalog.js'));
const { loadData } = require(path.join(APP, 'scripts', 'lib.js'));

const SCHEMA = JSON.parse(fs.readFileSync(path.join(APP, 'data', 'schema', 'fitness.schema.json'), 'utf8'));
const pack = () => ({
  schemaVersion: 1,
  exercises: [
    { id: 'x_squat', name: 'Squat', description: 'Sit back and stand up.', type: 'reps', primaryMuscles: ['quadriceps'], difficulty: 'beginner' },
    { id: 'x_hold', name: 'Hold', description: 'Stay still.', type: 'hold', primaryMuscles: ['core'], difficulty: 'beginner' }],
  workouts: [{ id: 'x_w', name: 'W', exercises: [{ exerciseId: 'x_squat', repetitions: 10, tempoSeconds: 6 }, { exerciseId: 'x_hold', durationSeconds: 20 }] }],
  plans: [{ id: 'x_p', name: 'P', days: [{ day: 1, workoutId: 'x_w' }, { day: 2, type: 'rest' }] }]
});
const check = (...packs) => Pack.validate(SCHEMA, packs.map((p, i) => ({ rel: 'pack' + i + '.json', pack: p }))).errors;
const expectError = (errors, re) => assert.ok(errors.some(e => re.test(e)), 'expected an error matching ' + re + ', got:\n' + errors.join('\n'));

test('a valid pack passes, alone and together with the built-in packs', () => {
  assert.deepEqual(check(pack()), []);
  assert.deepEqual(Pack.validate(SCHEMA, loadData().files).errors, [], 'built-in data');
  assert.deepEqual(Pack.validate(SCHEMA, loadData().files.concat([{ rel: 'mine.json', pack: pack() }])).errors, []);
});

test('duplicate ids fail, within a pack and across packs', () => {
  const p = pack(); p.exercises.push(Object.assign({}, p.exercises[0]));
  expectError(check(p), /duplicate exercise id "x_squat"/);
  const q = { schemaVersion: 1, workouts: [pack().workouts[0]] };
  expectError(check(pack(), q), /duplicate workout id "x_w" \(also in pack0\.json\)/);
});

test('missing references fail', () => {
  const p = pack(); p.workouts[0].exercises.push({ exerciseId: 'x_nope', repetitions: 5 });
  expectError(check(p), /exerciseId "x_nope" is not in the exercise library/);
  const q = pack(); q.plans[0].days.push({ day: 3, workoutId: 'x_missing' });
  expectError(check(q), /workoutId "x_missing" is not defined/);
});

test('entry tempoSeconds is limited to 1..20', () => {
  const p = pack(); p.workouts[0].exercises[0].tempoSeconds = 21;
  expectError(check(p), /tempoSeconds: must be <= 20/);
  p.workouts[0].exercises[0].tempoSeconds = 20;
  assert.deepEqual(check(p), []);
  p.workouts[0].exercises[0].tempoSeconds = 0.5;
  expectError(check(p), /tempoSeconds: must be >= 1/);
});

test('reps vs seconds, plan day numbers and schema shape', () => {
  const p = pack(); p.workouts[0].exercises[0] = { exerciseId: 'x_squat', durationSeconds: 30 };
  expectError(check(p), /reps exercise: add "repetitions"/);
  expectError(check(p), /reps exercise: remove "durationSeconds"/);
  const q = pack(); q.plans[0].days[1].day = 3;
  expectError(check(q), /day numbers must run 1\.\.N/);
  const r = pack(); r.exercises[0].id = 'Bad-Id'; r.extra = 1;
  expectError(check(r), /must match/);
  expectError(check(r), /unknown field "extra"/);
});

test('extractJson finds the pack in an AI answer', () => {
  assert.deepEqual(Pack.extractJson('Here you go:\n```json\n{"schemaVersion":1}\n```\nNotes: none'), { schemaVersion: 1 });
  assert.deepEqual(Pack.extractJson('Sure! {"a":{"b":2}} hope that helps'), { a: { b: 2 } });
});
