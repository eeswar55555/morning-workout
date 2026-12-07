#!/usr/bin/env node
/* validate-data.js — checks every content pack in data/ (no dependencies).  Run:  npm run validate
 *
 *  1. Structure   each pack must match data/schema/fitness.schema.json (types, enums, minimum/maximum, e.g. entry tempoSeconds 1..20)
 *  2. References  workouts -> exercises, plan days -> workouts, index -> plan and files
 *  3. Consistency reps exercises use `repetitions`, time/hold exercises use `durationSeconds`,
 *                 plan days run 1..N, rest days carry no workouts, ids are unique
 *
 * Errors exit with code 1. Notes (unused content, exercises without an illustration) never fail the run.
 * Use it after any AI (or person) adds content:  node scripts/validate-data.js [path/to/extra-pack.json ...]
 */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.resolve(__dirname, '..'), DATA = process.env.FITNESS_DATA_DIR || path.join(ROOT, 'data');   // the env var lets import-pack.js check a temporary copy
const SCHEMA = JSON.parse(fs.readFileSync(path.join(DATA, 'schema', 'fitness.schema.json'), 'utf8'));
const { Pack } = require('./lib');          // the same rules the app uses to import a pack on the phone (../catalog.js)

const errors = [], notes = [];
const err = (where, msg) => errors.push(where + ': ' + msg);
const check = (value, schema, where) => Pack.checkSchema(value, schema, where, err);

/* ---------- load ---------- */
function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { err(path.relative(ROOT, file), e.message); return null; }
}
const extra = process.argv.slice(2).map(f => path.resolve(f));
const index = readJson(path.join(DATA, 'index.json')) || { files: [] };
check(index, { type: 'object', required: ['schemaVersion', 'defaultPlanId', 'files'], additionalProperties: false,
  properties: { schemaVersion: { const: 1 }, defaultPlanId: { type: 'string' }, files: { type: 'array', minItems: 1, items: { type: 'string', minLength: 1 } } } }, 'data/index.json');

const files = index.files.map(f => path.join(DATA, f)).concat(extra), packs = [];
for (const file of files) {
  let rel = path.relative(ROOT, file).replace(/\\/g, '/');
  if (rel.startsWith('..')) rel = path.basename(file);       // a pack passed on the command line from elsewhere
  if (!fs.existsSync(file)) { err(rel, 'file listed in data/index.json does not exist'); continue; }
  const pack = readJson(file); if (!pack) continue;
  packs.push({ rel, pack });
}

/* ---------- structure, unique ids, references and consistency (shared with the app) ---------- */
const res = Pack.validate(SCHEMA, packs);
errors.push(...res.errors);
const ex = new Map(Object.entries(res.ex)), pl = new Map(Object.entries(res.pl)), wo = new Map(Object.entries(res.wo));
const usedEx = new Set(Object.keys(res.usedEx)), usedWo = new Set(Object.keys(res.usedWo));
if (index.defaultPlanId && !pl.has(index.defaultPlanId)) err('data/index.json', 'defaultPlanId "' + index.defaultPlanId + '" is not a defined plan');

/* ---------- notes ---------- */
let anim = new Set();
try {
  const A = path.join(ROOT, 'animations.js');
  const win = { Figure: { props: new Proxy({}, { get: () => () => ({}) }), line: () => ({ hip: [0, 0], t: 0 }) } };
  vm.runInContext(fs.readFileSync(A, 'utf8'), vm.createContext({ window: win }));
  anim = new Set(Object.keys(win.ANIMATIONS || {}));
} catch (e) { notes.push('could not read animations.js (' + e.message + ')'); }
const noAnim = [...ex.keys()].filter(id => !anim.has(id));
for (const id of anim) if (!ex.has(id)) err('animations.js', 'animation "' + id + '" has no exercise in the library');
const unusedEx = [...ex.keys()].filter(id => !usedEx.has(id)), unusedWo = [...wo.keys()].filter(id => !usedWo.has(id));
if (noAnim.length) notes.push(noAnim.length + ' exercise(s) have no illustration yet (a placeholder is shown): ' + noAnim.join(', '));
if (unusedEx.length) notes.push(unusedEx.length + ' exercise(s) are not used by any workout: ' + unusedEx.join(', '));
if (unusedWo.length) notes.push(unusedWo.length + ' workout(s) are not used by any plan: ' + unusedWo.join(', '));

console.log('Checked ' + files.length + ' file(s): ' + ex.size + ' exercises, ' + wo.size + ' workouts, ' + pl.size + ' plans.');
notes.forEach(n => console.log('  note: ' + n));
if (errors.length) { console.error('\n' + errors.length + ' problem(s):'); errors.forEach(e => console.error('  ✗ ' + e)); process.exit(1); }
console.log('OK, no problems.');
