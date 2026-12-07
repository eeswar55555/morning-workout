/* Loads the browser scripts in a Node `vm` context with a minimal fake window (no dependencies). */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const APP = path.resolve(__dirname, '..');
const KEY = 'morningfit.v1', MIRROR = KEY + '.mirror', CORRUPT = 'mw.corrupt';

function fakeStorage(initial) {
  const data = Object.assign({}, initial);
  return {
    data, failSet: false,
    getItem(k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
    setItem(k, v) { if (this.failSet) throw new Error('QuotaExceededError'); data[k] = String(v); },
    removeItem(k) { delete data[k]; }
  };
}

/* a window with localStorage, fetch (reads app files from disk) and an event log; `files` are run in order */
function makeWindow(files, opts) {
  opts = opts || {};
  const events = [];
  const win = {
    console, setTimeout, clearTimeout, Promise, JSON, Math, Date,
    localStorage: fakeStorage(opts.storage),
    navigator: {},
    CustomEvent: function (type) { this.type = type; },
    dispatchEvent(e) { events.push(e.type); return true; },
    addEventListener() {},
    fetch(url) {
      const file = path.join(APP, String(url).split('?')[0]);
      return Promise.resolve({ ok: fs.existsSync(file), status: 404, json: () => Promise.resolve(JSON.parse(fs.readFileSync(file, 'utf8'))) });
    }
  };
  win.window = win; win.events = events;
  vm.createContext(win);
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(APP, f), 'utf8'), win, { filename: f });
  return win;
}

/* Catalog (with the real data/ packs) + Core. `storage` is the initial localStorage content. */
async function loadCore(storage) {
  const win = makeWindow(['catalog.js', 'core.js'], { storage });
  await win.Catalog.load();
  return win;
}

/* objects made inside the vm have other prototypes; compare plain copies */
const plain = o => JSON.parse(JSON.stringify(o));

module.exports = { APP, KEY, MIRROR, CORRUPT, makeWindow, loadCore, plain };
