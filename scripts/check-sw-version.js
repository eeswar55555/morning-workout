#!/usr/bin/env node
/* check-sw-version.js — keeps the service worker honest (no dependencies).  Run:  npm run check-sw
 *
 *  1. Precache list   every file in sw.js SHELL/DATA exists, and every pack in data/index.json is listed in DATA
 *                     (a missing file makes the SW install fail; an unlisted pack would not work offline)
 *  2. Version bump    if any app file changed, the CACHE name in sw.js must change too, otherwise installed
 *                     phones keep serving the old files forever
 *
 * What is compared:
 *   CI (env CI set)        BASE_SHA..HEAD  (BASE_SHA = push "before" / PR base; falls back to HEAD~1)
 *   locally, dirty tree    HEAD..working tree
 *   locally, clean tree    HEAD~1..HEAD
 * With no previous commit (first commit, shallow clone, new branch) the version check is skipped, not failed.
 */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..');

// Files that never reach the phone, so changing them needs no new cache version.
const NOT_SHIPPED = [/^\.github\//, /^scripts\//, /^tests?\//, /^data\/schema\//, /\.md$/i, /^package(-lock)?\.json$/, /^\.gitignore$/, /^\.gitattributes$/, /^\.editorconfig$/];
const isAppFile = f => !NOT_SHIPPED.some(re => re.test(f));

const errors = [];
const git = args => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const tryGit = args => { try { return git(args); } catch (e) { return null; } };
const lines = s => (s ? s.split(/\r?\n/).filter(Boolean) : []);

function readSw(src, where) {
  const sandbox = { self: { location: 'https://example.invalid/app/sw.js', addEventListener() {} }, location: { origin: 'https://example.invalid' }, URL, caches: {}, fetch() {} };
  try {
    vm.runInNewContext(src + '\n;this.__sw = { CACHE: typeof CACHE !== "undefined" ? CACHE : null, SHELL: typeof SHELL !== "undefined" ? SHELL : [], DATA: typeof DATA !== "undefined" ? DATA : [] };', sandbox, { filename: where });
    return sandbox.__sw;
  } catch (e) {
    const m = /const\s+CACHE\s*=\s*['"]([^'"]+)['"]/.exec(src);
    return { CACHE: m ? m[1] : null, SHELL: [], DATA: [], broken: e.message };
  }
}

/* ---------- 1. precache list ---------- */
const swNow = readSw(fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8'), 'sw.js');
if (swNow.broken) errors.push('sw.js could not be evaluated: ' + swNow.broken);
if (!swNow.CACHE) errors.push('sw.js: no `const CACHE = \'...\'` found');
for (const f of swNow.SHELL.concat(swNow.DATA)) {
  if (!fs.existsSync(path.join(ROOT, f))) errors.push('sw.js precaches "' + f + '" but the file does not exist (install would fail)');
}
try {
  const idx = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'index.json'), 'utf8'));
  const listed = new Set(swNow.DATA);
  if (!listed.has('data/index.json')) errors.push('sw.js DATA is missing "data/index.json"');
  for (const f of idx.files || []) if (!listed.has('data/' + f)) errors.push('data/index.json lists "' + f + '" but sw.js DATA does not precache "data/' + f + '"');
} catch (e) { errors.push('data/index.json: ' + e.message); }

/* ---------- 2. version bump ---------- */
function pickRange() {
  if (tryGit(['rev-parse', '--is-inside-work-tree']) !== 'true') return { skip: 'not a git checkout' };
  if (!tryGit(['rev-parse', '--verify', '-q', 'HEAD'])) return { skip: 'no commits yet' };
  const prev = () => tryGit(['rev-parse', '--verify', '-q', 'HEAD~1']);
  if (process.env.CI) {
    let base = (process.env.BASE_SHA || '').trim();
    if (!base || /^0+$/.test(base) || tryGit(['cat-file', '-e', base + '^{commit}']) === null) base = prev();
    return base ? { base, head: 'HEAD' } : { skip: 'no previous commit to compare with' };
  }
  if (lines(tryGit(['status', '--porcelain', '--untracked-files=all'])).length) return { base: 'HEAD', head: null };
  const p = prev();
  return p ? { base: p, head: 'HEAD' } : { skip: 'no previous commit to compare with' };
}

const range = pickRange();
if (range.skip) {
  console.log('Version check skipped: ' + range.skip + '.');
} else {
  let changed;
  if (range.head) changed = lines(git(['diff', '--name-only', '--relative', range.base, range.head]));
  else changed = lines(git(['diff', '--name-only', '--relative', 'HEAD'])).concat(lines(git(['ls-files', '--others', '--exclude-standard'])));
  const appChanged = [...new Set(changed)].filter(isAppFile);
  const oldSrc = tryGit(['show', range.base + ':./sw.js']);
  const newSrc = range.head ? tryGit(['show', range.head + ':./sw.js']) : fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const label = range.base.slice(0, 7) + '..' + (range.head || 'working tree');
  if (!appChanged.length) {
    console.log('Version check (' + label + '): no app files changed.');
  } else if (oldSrc == null) {
    console.log('Version check (' + label + '): sw.js is new, nothing to compare.');
  } else {
    const oldV = readSw(oldSrc, 'old sw.js').CACHE, newV = newSrc && readSw(newSrc, 'sw.js').CACHE;
    if (oldV && oldV === newV) {
      errors.push('App files changed (' + label + ') but sw.js CACHE is still "' + newV + '". Bump it so installed apps pick up the new version.\n  changed: ' + appChanged.join(', '));
    } else {
      console.log('Version check (' + label + '): CACHE ' + oldV + ' -> ' + newV + ' for ' + appChanged.length + ' changed app file(s).');
    }
  }
}

if (errors.length) {
  console.error('\n' + errors.map(e => 'ERROR ' + e).join('\n'));
  process.exit(1);
}
console.log('Service worker check passed (' + swNow.CACHE + ', ' + (swNow.SHELL.length + swNow.DATA.length) + ' precached files).');
