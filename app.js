/* app.js — screens and the workout player. */
(function () {
  'use strict';
  var C = Core, V = C.Voice, SND = C.Sound, S;
  var NS = 'http://www.w3.org/2000/svg';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var cap = function (s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; };
  var screen = 'today', RUN = null, deferredInstall = null;

  /* ====================== icons (inline SVG: same look on every phone, follows the theme) ====================== */
  var ICONS = {
    flame: '<path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z"/>',
    play: '<path d="M7 4.5l12 7.5-12 7.5z" fill="currentColor"/>',
    pause: '<rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor"/>',
    repeat: '<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1"/><path d="M3.5 4v5h5"/>',
    skip: '<path d="M5 5l10 7-10 7z" fill="currentColor"/><path d="M19 5v14"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    volume: '<path d="M4 9.5v5h4l5 4v-13l-5 4z" fill="currentColor"/><path d="M16.5 9a4.5 4.5 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11"/>',
    mute: '<path d="M4 9.5v5h4l5 4v-13l-5 4z" fill="currentColor"/><path d="M17 9.5l5 5M22 9.5l-5 5"/>',
    swap: '<path d="M4 8h14l-3-3M20 16H6l3 3"/>',
    shuffle: '<path d="M3 7h4c4 0 6 10 10 10h4M3 17h4c1.5 0 2.6-1 3.5-2.3M14 9c.9-1.2 2-2 3-2h4"/><path d="M18 4l3 3-3 3M18 14l3 3-3 3"/>',
    edit: '<path d="M4 20l1-4L16.5 4.5a2 2 0 0 1 3 3L8 19z"/>',
    down: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
    up: '<path d="M12 16V5M7 9l5-5 5 5M5 20h14"/>',
    warning: '<path d="M12 3.5l10 17.5H2z"/><path d="M12 10v5M12 18h.01"/>',
    check: '<path d="M5 12.5l5 5 9-11"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.8h.01"/>',
    prev: '<path d="M19 5L9 12l10 7z" fill="currentColor"/><path d="M5 5v14"/>',
    chev: '<path d="M6 9l6 6 6-6"/>',
    dots: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.4"/>',
    grip: '<path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" stroke-width="3.4"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>',
    minus: '<path d="M5 12h14"/>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    wand: '<path d="M4 20L15 9M15 4l1 2.2 2.2 1-2.2 1L15 10.4l-1-2.2-2.2-1 2.2-1zM19.5 12.5l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z"/>',
    calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>'
  };
  function ico(n, cls) {
    return '<svg class="i ' + (cls || '') + '" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + ICONS[n] + '</svg>';
  }

  /* ====================== animation loop ====================== */
  /* Runs only while something is registered (a demo, or an unpaused workout) and stops by itself when idle.
     While the page is hidden (audio-only workout) rAF does not fire, so a slow timer takes over. */
  var anims = [], lastT = performance.now(), looping = false, loopGen = 0;
  var RM = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  function reducedMotion() { return !!(RM && RM.matches); }
  function frame(now) {
    looping = false;
    if (!anims.length) return;
    var dt = Math.min(0.25, Math.max(0, now - lastT) / 1000) * (window.__speed || 1);
    lastT = now;
    anims.slice().forEach(function (f) { f(dt); });
    kickLoop();
  }
  function kickLoop() {
    if (looping || !anims.length) return;
    looping = true;
    var g = loopGen, tick = function (t) { if (g === loopGen) frame(t || performance.now()); };
    if (document.hidden) setTimeout(tick, 250); else requestAnimationFrame(tick);
  }
  function restartLoop() { loopGen++; looping = false; lastT = performance.now(); kickLoop(); }   // after a visibility change
  function addAnim(f) {
    if (!anims.length) lastT = performance.now();
    anims.push(f); kickLoop();
    return function () { anims = anims.filter(function (x) { return x !== f; }); };
  }

  function loopPeriod(ex, anim) { anim = anim || (ex && ex.anim); return ex.type === 'reps' || (anim && anim.dynamic) ? C.period(ex) : 5; }
  function activeAnim(ex, viewId) {
    var ids = Catalog.viewIds(ex);
    if (ids.length < 2) return ex.anim;
    var id = viewId && ids.indexOf(viewId) >= 0 ? viewId : (ex.anim._defaultView || ids[0]);
    return Catalog.animForView(ex, id) || ex.anim;
  }
  function mountViewBar(parent, ex, onChange) {
    var ids = Catalog.viewIds(ex);
    if (ids.length < 2) return null;
    var bar = document.createElement('div');
    bar.className = 'rviews';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Camera angle');
    var cur = ex.anim._defaultView || ids[0];
    function paint() {
      bar.innerHTML = ids.map(function (id) {
        return '<button type="button" class="rview' + (id === cur ? ' on' : '') + '" data-view="' + esc(id) + '">' + esc(Catalog.viewLabel(id)) + '</button>';
      }).join('');
      $$('[data-view]', bar).forEach(function (b) {
        b.onclick = function () {
          cur = b.getAttribute('data-view');
          paint();
          onChange(cur);
        };
      });
    }
    paint();
    parent.appendChild(bar);
    return { get: function () { return cur; } };
  }
  function mountDemo(box, ex) {
    var viewId = ex.anim._defaultView || (Catalog.viewIds(ex)[0] || null), fig = null, clock = 0, cur = ex;
    mountViewBar(box, ex, function (id) { viewId = id; if (fig) { fig.setAnim(activeAnim(cur, viewId), false); if (reducedMotion()) still(); } });
    var stage = document.createElement('div'); stage.className = 'demo-stage'; box.appendChild(stage);
    var svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'fig'); stage.appendChild(svg);
    fig = Figure.create(svg);
    function still() { var a = activeAnim(cur, viewId); fig.show({ pos: a.poses ? a.poses.length - 1 : 0, u: 0.25 }); }
    function set(e, mirror) { cur = e; viewId = e.anim._defaultView || (Catalog.viewIds(e)[0] || null); fig.setAnim(activeAnim(e, viewId), mirror); if (reducedMotion()) still(); }
    set(ex, false);
    if (reducedMotion()) return { stop: function () {}, set: set };
    var stop = addAnim(function (dt) {
      clock += dt;
      var anim = activeAnim(cur, viewId);
      fig.show({ u: (clock / loopPeriod(cur, anim)) % 1 });
    });
    return { stop: stop, set: set };
  }
  function thumbs(root) {
    $$('.thumb[data-ex]', root).forEach(function (d) {
      if (d.firstChild) return;
      var ex = C.getEx(d.getAttribute('data-ex')); if (!ex) return;
      var svg = document.createElementNS(NS, 'svg'); d.appendChild(svg);
      var fig = Figure.create(svg); fig.setAnim(ex.anim, false);
      fig.show({ pos: ex.anim.poses ? ex.anim.poses.length - 1 : 0, u: 0.25 });
    });
  }

  /* ====================== small UI helpers ====================== */
  function toast(msg) {
    var t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
    document.body.appendChild(t); setTimeout(function () { t.classList.add('show'); }, 10);
    setTimeout(function () { t.classList.remove('show'); setTimeout(function () { t.remove(); }, 300); }, 2600);
  }
  /* Phone/PWA Back. Every open layer (sheet, Studio editor, the workout player, the Summary) owns exactly one
     history entry, so Back closes the top layer instead of leaving the app. `depth` counts our entries; syncBack()
     keeps it equal to the number of open layers: it pushes for a new layer and steps history back when a layer is
     closed from the UI (Done, ✕, backdrop, Save, End). A MutationObserver on <body> calls it, so layers that are simply
     removed from the page (e.g. Studio's editor) are covered too. pushBack() is kept for callers that open a layer. */
  var depth = 0, skipPop = 0, pendingUpdate = false, openers = typeof WeakMap === 'function' ? new WeakMap() : null;
  var isLayer = function (el) { return el.nodeType === 1 && (el.classList.contains('backdrop') || el.classList.contains('editor') || el.id === 'runner'); };
  function topLayer() { var l = Array.prototype.filter.call(document.body.children, isLayer); return l[l.length - 1] || null; }
  function summaryOpen() { return !!$('#view .summary'); }
  function layers() { return Array.prototype.filter.call(document.body.children, isLayer).length + (summaryOpen() ? 1 : 0); }
  function uiOpen() { return layers() > 0 || !!RUN; }
  function syncBack() {
    if (skipPop) return;                               // a history step is still on its way; popstate re-syncs
    var want = layers();
    try {
      while (depth < want) { history.pushState({ mw: depth + 1 }, ''); depth++; }
      if (depth > want) { var n = depth - want; depth = want; skipPop++; history.go(-n); }
    } catch (e) {}
    if (pendingUpdate && !uiOpen()) updateToast();
  }
  function pushBack() { syncBack(); }
  /* Close the top layer (phone Back, or Escape when fromKey). Returns false when nothing was closed. */
  function closeTopUi(fromKey) {
    var top = topLayer();
    if (top && top.classList.contains('backdrop')) {
      if (top.getAttribute('data-sticky') === '1') return false;
      top.click();
      return true;
    }
    if (top && top.classList.contains('editor')) {
      var x = $('[data-x]', top);
      if (x) { x.click(); return true; }
      return false;
    }
    if (top && RUN) {
      if (!RUN.paused) { pause(); return true; }
      if (fromKey) return false;
      confirmEndWorkout();                             // Back on the pause screen: offer to end (or stay paused)
      return true;
    }
    if (summaryOpen() && !fromKey) { leaveSummary(); return true; }
    return false;
  }
  function confirmEndWorkout() {
    var sh = sheet('<h2 id="endT">End workout?</h2><p class="muted">What you have done so far is saved.</p>' +
      '<div class="rowbtns"><button class="ghost" data-close>Keep paused</button><button class="btn small" id="endOk">End workout</button></div>', { labelledBy: 'endT' });
    $('#endOk', sh.root).onclick = function () { sh.close(); finish(false); };
  }
  /* Modal hygiene: everything except the top layer is inert (no focus, no taps, hidden from screen readers);
     focus moves into a new editor and returns to whatever opened a layer once it closes. */
  function updateInert() {
    var top = topLayer();
    Array.prototype.forEach.call(document.body.children, function (el) {
      if (el.tagName === 'SCRIPT' || el.classList.contains('toast')) return;
      var off = !!top && el !== top;
      if (el.inert !== off) el.inert = off;
    });
  }
  function onLayersChanged(muts) {
    var removed = false;
    muts.forEach(function (m) {
      Array.prototype.forEach.call(m.addedNodes, function (n) {
        if (!isLayer(n)) return;
        if (openers && document.activeElement && document.activeElement !== document.body) openers.set(n, document.activeElement);
        if (n.classList.contains('editor')) setTimeout(function () {
          if (n.isConnected && !n.contains(document.activeElement)) { var f = $('button, [href], input, select, textarea', n); if (f) try { f.focus(); } catch (e) {} }
        }, 0);
      });
      Array.prototype.forEach.call(m.removedNodes, function (n) {
        if (!isLayer(n)) return;
        removed = true;
        var o = openers && openers.get(n), ae = document.activeElement;
        if (o && o.isConnected && (!ae || ae === document.body || !ae.isConnected)) setTimeout(function () { if (!o.inert && !o.closest('[inert]')) try { o.focus(); } catch (e) {} }, 0);
      });
    });
    updateInert();
    if (removed || muts.some(function (m) { return m.addedNodes.length; })) syncBack();
  }
  function onSaveFail() {
    var now = Date.now();
    if (now - (onSaveFail.at || 0) < 4000) return;
    onSaveFail.at = now;
    toast('Couldn\'t save: this phone\'s storage is full or blocked.');
  }
  function updateToast() {
    if ($('#updToast')) return;
    var t = document.createElement('button'); t.type = 'button'; t.id = 'updToast'; t.className = 'toast show upd';
    t.textContent = 'Update ready · tap to reload';
    t.onclick = function () { if (!uiOpen()) location.reload(); };
    document.body.appendChild(t);
  }
  function sheet(html, opts) {
    opts = opts || {};
    var bd = document.createElement('div'); bd.className = 'backdrop';
    if (opts.sticky) bd.setAttribute('data-sticky', '1');
    bd.innerHTML = '<div class="sheet' + (opts.tall ? ' tall' : '') + '" role="dialog" aria-modal="true"' +
      (opts.label ? ' aria-label="' + esc(opts.label) + '"' : '') +
      (opts.labelledBy ? ' aria-labelledby="' + esc(opts.labelledBy) + '"' : '') +
      '><div class="grab" aria-hidden="true"></div>' + html + '</div>';
    document.body.appendChild(bd);
    var api = { root: bd.firstChild, close: function () { if (api.closed) return; api.closed = true; if (opts.onClose) opts.onClose(); bd.remove(); } };
    bd.addEventListener('click', function (e) { if (e.target === bd && !opts.sticky) api.close(); });
    $$('[data-close]', bd).forEach(function (b) { b.addEventListener('click', api.close); });
    thumbs(bd);
    pushBack();
    var focusEl = $('[data-close]', bd) || $('button, [href], input, select, textarea', bd);
    if (focusEl) setTimeout(function () { try { focusEl.focus(); } catch (e) {} }, 0);
    return api;
  }
  function applyTheme() {
    var t = S.settings.theme, r = document.documentElement, forced = t === 'light' || t === 'dark';
    if (forced) r.setAttribute('data-theme', t); else r.removeAttribute('data-theme');
    var bg = getComputedStyle(document.body).getPropertyValue('--bg').trim();
    $$('meta[name=theme-color]').forEach(function (m) {
      var dark = (m.getAttribute('media') || '').indexOf('dark') >= 0;
      m.setAttribute('content', forced ? (bg || (t === 'dark' ? '#0d161b' : '#eef4f3')) : (dark ? '#0d161b' : '#eef4f3'));
    });
  }
  var thumbHtml = function (id) { return '<div class="thumb" data-ex="' + esc(id) + '"></div>'; };

  /* Muscle names come from the exercise library (primaryMuscles / secondaryMuscles); the body zones drive the overlay. */
  var zonesOf = Catalog.zonesOf;
  function muscleList(ex, withSecondary) { return Catalog.muscleNames(ex, withSecondary); }
  var ins = function (ex) { return ex.instructions || {}; };
  var leftRight = Catalog.leftRight;
  /* The optional reading material: muscles, steps, tips, common mistake. Used by the pre-workout
     preview and by the in-workout Instructions sheet, so the two always agree. `entry` (optional) is the
     workout line being done, which may carry its own note ("Lower for three seconds."). */
  function instrHtml(ex, entry) {
    var i = ins(ex), ms = muscleList(ex, true), tips = [];
    if (entry && entry.note) tips.push('<b>In this workout:</b> ' + esc(entry.note));
    if (i.breathing) tips.push('<b>Breathing:</b> ' + esc(i.breathing));
    if (i.easier) tips.push('<b>Easier:</b> ' + esc(i.easier));
    if (i.harder) tips.push('<b>Harder:</b> ' + esc(i.harder));
    return '<div class="instr">' +
      (ms.length ? '<h3>Muscles worked</h3><div class="mchips">' + ms.map(function (m) { return '<span class="chip">' + esc(m) + '</span>'; }).join('') + '</div>' : '') +
      (i.steps ? '<h3>How to do it</h3><ol class="steps">' + i.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>' : (ex.description ? '<p>' + esc(ex.description) + '</p>' : '')) +
      (tips.length ? '<h3>Tips</h3><ul class="tips">' + tips.map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ul>' : '') +
      (i.commonMistake ? '<h3>Common mistake</h3><p>' + esc(i.commonMistake) + '</p>' : '') +
      '</div>';
  }

  /* ====================== navigation ====================== */
  function go(name) {
    screen = name; var v = $('#view');
    $$('#nav button').forEach(function (b) {
      var on = b.getAttribute('data-go') === name;
      b.classList.toggle('on', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    SCREENS[name](v);
    v.scrollTop = 0; thumbs(v);
  }
  function refresh() { var v = $('#view'), st = v.scrollTop; SCREENS[screen](v); v.scrollTop = st; thumbs(v); }
  var SCREENS = { today: function (v) { renderToday(v); }, studio: function (v) { Studio.render(v); }, progress: function (v) { renderProgress(v); }, settings: function (v) { renderSettings(v); } };

  /* ====================== TODAY ====================== */
  function greeting() { var h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; }
  function entryOf(plan, id) {
    var found = null;
    plan.blocks.forEach(function (b) { b.items.forEach(function (it) { if (!found && it.id === id) found = it.entry; }); });
    return found;
  }
  function renderToday(v) {
    var key = C.dateKey(), plan = C.buildPlan(key), built = C.buildSteps(plan), mins = Math.max(1, Math.round(C.estimate(built) / 60));
    var adv = C.advice(), done = C.sessions().some(function (h) { return h.date === key; });
    var dateStr = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    var nEx = plan.blocks.reduce(function (a, bl) { return a + bl.items.length; }, 0);
    var nRounds = plan.blocks.reduce(function (a, bl) { return Math.max(a, bl.rounds); }, 1);
    var h = '<header class="top"><div><h1>' + greeting() + '</h1><div class="muted">' + esc(dateStr) + '</div></div>' +
      '<div class="chips"><span class="chip">' + ico('flame', 'sm') + C.streak() + ' day' + (C.streak() === 1 ? '' : 's') + '</span><span class="chip">Day ' + plan.day + ' of ' + plan.total + '</span></div></header>';
    if (C.saveFailed()) h += '<div class="warn" role="alert"><b>Progress can\'t be saved.</b> This browser is blocking storage (a private window?). Open the app in a normal Chrome tab.</div>';
    h += '<div class="today-layout"><div class="today-lead">';
    var cu = plan.planId && !done ? C.catchUp() : null;
    if (cu && !cu.seen) h += '<section class="card note" aria-labelledby="cuT"><b id="cuT">You missed ' + cu.missed + ' workout days</b>' +
      '<p class="small">The plan follows the calendar, so it moved on without you. Shift it to carry on from the day after your last workout?</p>' +
      '<div class="rowbtns"><button class="btn small" id="cuShift">Shift plan so I continue where I left off</button><button class="ghost" id="cuNo">Not now</button></div></section>';
    if (plan.rest) {
      h += '<section class="hero empty"><span class="eyebrow">Rest day</span><h2>Take it easy today</h2><p class="muted">' + esc(plan.note || 'Rest is part of the plan. Walk, stretch, drink water and sleep well.') + '</p></section>';
    } else if (!nEx) {
      h += '<section class="hero empty"><h2>Nothing to do today</h2><p class="muted">Every exercise in today\'s workouts is switched off. Turn some back on in Workout Studio > Exercises.</p></section>';
    } else {
      h += '<section class="hero"><span class="eyebrow">' + (done ? 'Done today · go again?' : 'Today\'s workout') + '</span>' +
        '<div class="hero-stats"><div><b>' + mins + '</b><span>minutes</span></div><div><b>' + nEx + '</b><span>exercises</span></div><div><b>' + nRounds + '</b><span>' + (nRounds === 1 ? 'round' : 'rounds') + '</span></div></div>' +
        '<button class="btn big" id="start">' + ico('play') + '<span>' + (done ? 'Do it again' : 'Start workout') + '</span></button>' +
        '<p class="hint">It moves on by itself. Pause, skip or go back any time.</p></section>';
    }
    if (plan.note && !plan.rest) h += '<div class="card note"><p>' + esc(plan.note) + '</p></div>';
    if (plan.looped) h += '<div class="card note"><p>You finished <b>' + esc(plan.planName) + '</b>. It starts again from day 1. Choose a different plan in Settings.</p></div>';
    if (deferredInstall) h += '<button class="link" id="installBtn">Install on this phone</button>';
    var pain = S.pain[key];
    h += '<section class="card" aria-labelledby="painQ"><div class="row"><b id="painQ">How is your back this morning?</b><span class="muted small">optional</span></div><div class="painrow" id="pain" role="group" aria-labelledby="painQ">';
    for (var i = 0; i <= 10; i++) h += '<button class="pn' + (pain === i ? ' on' : '') + '" data-p="' + i + '" aria-pressed="' + (pain === i) + '">' + i + '</button>';
    h += '</div><div class="painend small muted"><span>0 · none</span><span>10 · worst</span></div></section>';
    h += '</div>';
    if (nEx) {
      h += '<div class="today-plan"><div class="planhead"><h2>Today\'s plan</h2><span class="muted">about ' + mins + ' min</span></div><p class="muted small planhint">Tap an exercise to see how it is done.</p>';
      var seq = 0;
      plan.blocks.forEach(function (b) {
        h += '<section class="card block"><h3 class="bt">' + esc(b.title) + (b.rounds > 1 ? ' <span class="muted">· ' + b.rounds + ' rounds</span>' : '') + '</h3>';
        b.items.forEach(function (it) {
          var ex = C.getEx(it.id); seq++;
          h += '<div class="item pv">' + thumbHtml(ex.id) +
            '<button type="button" class="meta" data-open="' + esc(ex.id) + '"><span class="mt"><span class="nm">' + seq + '. ' + esc(ex.name) + '</span><span class="muted small">' + esc(C.doseText(ex, it.entry)) +
            (C.isEdited(ex.id) ? ' <span class="chip tiny edited" title="Your own amount replaces the plan\'s. Open to reset.">Edited</span>' : '') + '</span></span>' + ico('chev', 'chev r') + '</button></div>';
        });
        h += '</section>';
      });
      h += '</div>';
    }
    h += '</div>';
    if (adv.repeat || adv.back) h += '<section class="card note"><b>' + (adv.back ? 'Back sore lately?' : 'Ready for the next week?') + '</b><p class="small">' + esc(adv.text) + '</p>' +
      '<button class="btn small alt" id="wkRepeat">' + (adv.back ? 'Go back one week' : 'Repeat last week') + '</button>' +
      (adv.back ? '' : '<button class="btn small" id="wkKeep">Keep going</button>') + '</section>';
    v.innerHTML = h;

    var sb = $('#start'); if (sb) sb.onclick = function () { startWorkout(plan); };
    $$('#pain .pn').forEach(function (b) { b.onclick = function () { var p = +b.getAttribute('data-p'); if (S.pain[key] === p) delete S.pain[key]; else S.pain[key] = p; C.save(); refresh(); }; });
    $$('[data-open]', v).forEach(function (m) { m.onclick = function () { openDetail(m.getAttribute('data-open'), entryOf(plan, m.getAttribute('data-open'))); }; });
    var wr = $('#wkRepeat'); if (wr) wr.onclick = function () { if (C.shiftPlan(7)) toast('Back one week'); refresh(); };
    var wk = $('#wkKeep'); if (wk) wk.onclick = function () { S.reviewed = key; S.lastReviewedWeek = Math.floor(C.planPosition(key).idx / 7); C.save(); refresh(); };
    var cs = $('#cuShift'); if (cs) cs.onclick = function () { if (C.applyCatchUp()) toast('Plan shifted. Today is day ' + C.planPosition(key).day.day); refresh(); };
    var cn = $('#cuNo'); if (cn) cn.onclick = function () { C.dismissCatchUp(); refresh(); };
    var ib = $('#installBtn'); if (ib) ib.onclick = function () { deferredInstall.prompt(); deferredInstall.userChoice.then(function () { deferredInstall = null; refresh(); }); };
  }

  /* ====================== exercise detail ====================== */
  /* `entry` (optional) = the workout line being shown, which sets the amount and may add a note. */
  function openDetail(id, entry) {
    var ex = C.getEx(id); if (!ex) return;
    var i = ins(ex), demo;
    var h = '<div class="sheet-top"><h2 id="exTitle">' + esc(ex.name) + '</h2><button type="button" class="ic" data-close aria-label="Close">' + ico('close') + '</button></div>' +
      '<div class="demo" id="demoBox"></div><div class="muted">' + esc(ex.area || '') + ' · ' + esc(entry ? C.doseText(ex, entry) : ex.difficulty) + '</div>' +
      (ex.description ? '<p class="small">' + esc(ex.description) + '</p>' : '') +
      '<div class="rowbtns"><button type="button" class="btn small" id="hear">' + ico('volume') + 'Hear instructions</button></div>' +
      instrHtml(ex, entry) +
      '<div class="warn small">' + ico('warning', 'sm') + ' Stop if this causes sharp pain, or pain, tingling or numbness in your leg.</div>';
    if (entry) {
      var o = S.dose[ex.id] && S.dose[ex.id].n != null ? S.dose[ex.id].n : '';
      h += '<label class="field">Your ' + (ex.type === 'reps' ? 'reps' : 'seconds') + ' (leave empty to follow the plan: ' + C.planAmount(ex, entry) + ')<input type="number" inputmode="numeric" min="1" max="300" id="amt" placeholder="' + C.planAmount(ex, entry) + '" value="' + o + '"></label>';
    }
    if (C.isEdited(ex.id)) h += '<div class="card note" id="doseNote"><p class="small"><span class="chip tiny edited">Edited</span> Your own amount (' + S.dose[ex.id].n + ' ' + (ex.type === 'reps' ? 'reps' : 's') + ') replaces the plan\'s in every workout, so the plan can\'t make it harder over time.</p>' +
      '<button type="button" class="btn small alt" id="doseReset">' + ico('repeat') + 'Follow the plan again</button></div>';
    h += '<div class="rowbtns">' + (ex.custom ? '<button type="button" class="ghost" id="exEdit">' + ico('edit') + 'Edit</button><button type="button" class="ghost danger" id="exDel">' + ico('trash') + 'Delete</button>' : '') + '<button type="button" class="btn small" data-close>Done</button></div>';
    var sh = sheet(h, { tall: true, labelledBy: 'exTitle', onClose: function () { demo && demo.stop(); V.cancel(); } });
    var eb = $('#exEdit', sh.root); if (eb) eb.onclick = function () { sh.close(); Studio.editExercise(ex.id); };
    var db = $('#exDel', sh.root); if (db) db.onclick = function () { sh.close(); Studio.deleteExercise(ex.id); };
    demo = mountDemo($('#demoBox', sh.root), ex);
    $('#hear', sh.root).onclick = function () {
      if (!V.enabled()) { toast('Voice is off. Turn it on in Settings.'); return; }
      V.warm(); V.cancel(); V.seq([ex.name + '.'].concat(i.steps || [], i.breathing ? [i.breathing] : []));
    };
    var dr = $('#doseReset', sh.root);
    if (dr) dr.onclick = function () {
      delete S.dose[ex.id];
      if (C.save()) toast('Back to the plan\'s amount');
      var a = $('#amt', sh.root); if (a) a.value = '';
      var dn = $('#doseNote', sh.root); if (dn) { try { (a || $('[data-close]', sh.root)).focus(); } catch (e) {} dn.remove(); }
      refresh();
    };
    var amt = $('#amt', sh.root);
    if (amt) amt.onchange = function () {
      var n = parseInt(this.value, 10);
      if (!n || n === C.planAmount(ex, entry)) delete S.dose[ex.id]; else S.dose[ex.id] = { n: Math.max(1, Math.min(300, n)) };
      C.save(); refresh();
    };
  }

  /* ====================== PROGRESS ====================== */
  function renderProgress(v) {
    var ss = C.sessions(), today = C.dateKey(), pos = C.planPosition(today);
    var days = C.activeDays();                         // workouts ended early count for minutes, week and heatmap too
    var totalMin = S.history.reduce(function (a, h) { return a + (h.completed || (h.done && h.done.length) ? (h.mins || 0) : 0); }, 0);
    var wkStart = today; var dow = C.parseKey(today).getDay(); wkStart = C.addDays(today, -((dow + 6) % 7));
    var thisWeek = 0; for (var i = 0; i < 7; i++) if (days[C.addDays(wkStart, i)]) thisWeek++;
    var h = '<header class="top"><div><h1>Progress</h1><div class="muted">Saved on this phone</div></div></header>';
    h += '<div class="stats"><div class="stat"><b>' + C.streak() + '</b><span>day streak</span></div><div class="stat"><b>' + ss.length + '</b><span>workouts</span></div><div class="stat"><b>' + Math.round(totalMin) + '</b><span>minutes</span></div><div class="stat"><b>' + thisWeek + '/7</b><span>this week</span></div></div>';
    h += '<section class="card"><b>This week</b><div class="week">';
    var names = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
    for (i = 0; i < 7; i++) { var k = C.addDays(wkStart, i); h += '<div class="wd' + (days[k] ? ' done' : '') + (k === today ? ' today' : '') + '"><span>' + names[i] + '</span><i>' + (days[k] ? '✓' : '') + '</i></div>'; }
    h += '</div></section>';
    h += '<section class="card"><b>Last 10 weeks</b><div class="heat">';
    var start10 = C.addDays(wkStart, -63);
    for (var w = 0; w < 10; w++) { h += '<div class="hc">'; for (var d = 0; d < 7; d++) { var kk = C.addDays(start10, w * 7 + d); h += '<i class="' + (kk > today ? 'fut' : days[kk] ? 'on' : '') + '" title="' + kk + '"></i>'; } h += '</div>'; }
    h += '</div></section>';
    // back pain chart
    // morning log (line) and "back pain right now" after workouts (open dots; the worse one of a day counts in the advice)
    var after = {}; S.history.forEach(function (x) { if (typeof x.painAfter === 'number' && !(after[x.date] >= x.painAfter)) after[x.date] = x.painAfter; });
    var pk = Object.keys(S.pain).concat(Object.keys(after)).filter(function (k, j, a) { return a.indexOf(k) === j; }).sort().slice(-21);
    h += '<section class="card"><b>Back pain</b>';
    if (pk.length < 2) h += '<p class="muted small">Log your back pain on the Today screen each morning, or after a workout, to see the trend here.</p>';
    else {
      var W = 300, H = 90, X = function (j) { return (10 + j * (W - 20) / (pk.length - 1)).toFixed(1); }, Y = function (p) { return (H - 10 - p * (H - 20) / 10).toFixed(1); };
      var mp = [], ap = [];
      pk.forEach(function (k, j) { if (typeof S.pain[k] === 'number') mp.push([X(j), Y(S.pain[k])]); if (after[k] != null) ap.push([X(j), Y(after[k])]); });
      h += '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Back pain trend: mornings and after workouts">' +
        (mp.length > 1 ? '<polyline fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round" points="' + mp.map(function (p) { return p.join(','); }).join(' ') + '"/>' : '') +
        mp.map(function (p) { return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="3" fill="var(--accent)"/>'; }).join('') +
        ap.map(function (p) { return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="3.5" fill="none" stroke="var(--text)" stroke-width="1.5"/>'; }).join('') +
        '</svg><div class="muted small">Last ' + pk.length + ' days · line: mornings · open dots: after a workout · lower is better</div>';
    }
    h += '</section>';
    h += '<section class="card"><b>' + esc(pos.plan.name) + '</b><p class="muted small">Day ' + pos.day.day + ' of ' + pos.total + (pos.looped ? ' · repeating' : '') + '</p><p class="small">' + esc(C.advice().text) + '</p><p class="muted small">Change the plan or the current day in Settings.</p></section>';
    // exercise progress
    var rows = C.lib().filter(function (e) { return S.counts[e.id]; }).sort(function (a, b) { return S.counts[b.id] - S.counts[a.id]; });
    h += '<section class="card"><b>Exercises you have done</b>';
    if (!rows.length) h += '<p class="muted small">Finish a workout and your exercises appear here.</p>';
    rows.forEach(function (e) { h += '<div class="prow"><span>' + esc(e.name) + '</span><span class="muted">' + S.counts[e.id] + '×</span></div>'; });
    h += '</section>';
    // history
    h += '<section class="card"><b>History</b>';
    var all = S.history.map(function (x, idx) { return { x: x, idx: idx }; }).reverse(), hist = all.slice(0, histShown);
    if (!hist.length) h += '<p class="muted small">No workouts yet. Your first one is waiting on the Today tab.</p>';
    hist.forEach(function (o) {
      var x = o.x, dt = C.parseKey(x.date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
      h += '<div class="hrow"><div><b>' + esc(dt) + '</b><div class="muted small">' + (x.day ? 'Day ' + x.day : x.level ? 'Level ' + x.level : 'Workout') + ' · ' + Math.round(x.mins || 0) + ' min · ' + (x.done ? x.done.length : 0) + ' exercises' + (x.completed ? '' : ' · ended early') + (x.painAfter != null ? ' · back ' + x.painAfter + '/10' : '') + '</div>' +
        (x.note ? '<div class="small hnote">' + esc(x.note) + '</div>' : '') + '</div>' +
        '<span class="hside">' + (x.form === true ? '<span class="chip tiny ok">good form</span>' : '') +
        '<button type="button" class="ic" data-h="' + o.idx + '" aria-label="Note or delete: ' + esc(dt) + '">' + ico('dots') + '</button></span></div>';
    });
    if (all.length > histShown) h += '<button type="button" class="ghost" id="histMore">Show more (' + (all.length - histShown) + ' older)</button>';
    h += '</section><div class="rowbtns"><button class="ghost" id="exp">' + ico('down') + 'Save a backup</button><button class="ghost" id="imp">' + ico('up') + 'Restore backup</button></div><input type="file" id="impFile" accept=".json,application/json" hidden>';
    v.innerHTML = h;
    var hm = $('#histMore'); if (hm) hm.onclick = function () { histShown += 30; refresh(); };
    $$('[data-h]', v).forEach(function (b) { b.onclick = function () { openHistoryEntry(S.history[+b.getAttribute('data-h')]); }; });
    $('#exp').onclick = function () {
      var blob = new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' }), a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'morning-workout-backup-' + C.dateKey() + '.json'; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    };
    $('#imp').onclick = function () { $('#impFile').click(); };
    $('#impFile').onchange = function () {
      var f = this.files[0]; this.value = ''; if (!f) return; var r = new FileReader();
      r.onload = function () {
        var o = null;
        try { o = JSON.parse(r.result); } catch (e) { toast('That file is not a valid backup'); return; }
        var err = C.restore(o);
        if (err) { toast('Can\'t restore: ' + err + '.'); return; }
        S = C.S; applyTheme(); Illus.female = S.settings.figure === 'f';
        histShown = 30; toast('Backup restored'); refresh();
      };
      r.onerror = function () { toast('That file could not be read'); };
      r.readAsText(f);
    };
  }
  var histShown = 30;
  /* one history row: add a personal note, or delete it (accidental or test workouts) */
  function openHistoryEntry(x) {
    if (!x) return;
    var dt = C.parseKey(x.date).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    var sh = sheet('<div class="sheet-top"><h2 id="hT">' + esc(dt) + '</h2><button type="button" class="ic" data-close aria-label="Close">' + ico('close') + '</button></div>' +
      '<p class="muted small">' + Math.round(x.mins || 0) + ' min · ' + (x.done ? x.done.length : 0) + ' exercises' + (x.completed ? '' : ' · ended early') + '</p>' +
      '<label class="field">Note (weight used, how it felt…)<textarea id="hNote" rows="3" maxlength="500">' + esc(x.note || '') + '</textarea></label>' +
      '<div class="rowbtns"><button type="button" class="ghost danger" id="hDel">' + ico('trash') + 'Delete</button><button type="button" class="btn small" id="hSave">Save note</button></div>', { labelledBy: 'hT' });
    $('#hSave', sh.root).onclick = function () {
      var t = $('#hNote', sh.root).value.trim();
      if (t) x.note = t; else delete x.note;
      if (!C.save()) return;
      sh.close(); toast('Note saved'); refresh();
    };
    $('#hDel', sh.root).onclick = function () {
      sh.close();
      var cf = sheet('<h2 id="hdT">Delete this workout?</h2><p class="muted">' + esc(dt) + '. It is removed from your history, streak and totals. This can\'t be undone.</p>' +
        '<div class="rowbtns"><button type="button" class="ghost" data-close>Cancel</button><button type="button" class="btn small dng" id="hdOk">Delete</button></div>', { labelledBy: 'hdT' });
      $('#hdOk', cf.root).onclick = function () {
        var at = S.history.indexOf(x); if (at >= 0) S.history.splice(at, 1);
        (x.done || []).forEach(function (id) { if (S.counts[id] > 1) S.counts[id]--; else delete S.counts[id]; });
        cf.close();
        if (C.save()) toast('Workout deleted');
        refresh();
      };
    };
  }

  /* ====================== SETTINGS ====================== */
  function renderSettings(v) {
    var st = S.settings, pos = C.planPosition(C.dateKey());
    var h = '<header class="top"><div><h1>Settings</h1></div></header>';
    h += '<section class="card"><b>Training plan</b>' +
      '<label class="field">Plan<select id="sPlan">' + [[false, 'Built-in plans'], [true, 'My plans']].map(function (g) {
        var l = Catalog.plans.filter(function (p) { return !!p.custom === g[0]; });
        return l.length ? '<optgroup label="' + g[1] + '">' + l.map(function (p) { return '<option value="' + esc(p.id) + '"' + (p.id === pos.plan.id ? ' selected' : '') + '>' + esc(p.name) + ' (' + p.days.length + ' days)</option>'; }).join('') + '</optgroup>' : '';
      }).join('') + '</select></label>' +
      '<button class="link" id="sStudio">Create or edit plans in Workout Studio</button>' +
      (pos.plan.description ? '<p class="muted small">' + esc(pos.plan.description) + '</p>' : '') +
      '<label class="field">Today is day<input type="number" id="sDay" min="1" max="' + pos.total + '" inputmode="numeric" value="' + pos.day.day + '"></label>' +
      '<p class="muted small">The plan moves on one day at a time. Change the day to repeat a week or to line up with your calendar.</p></section>';
    h += '<section class="card"><b>Voice</b>' +
      '<label class="check"><input type="checkbox" id="sVoice"' + (st.voice ? ' checked' : '') + '> Voice coach: exercise names, countdowns and rep counts</label>' +
      '<p class="muted small">Voice is only a bonus. The workout runs the same with it off, muted or unavailable.</p>' +
      (V.ok ? '' : '<p class="warn small">This browser has no built-in voice. Use Chrome on Android.</p>') +
      '<label class="field">Speaking speed: <b id="rv">' + st.rate.toFixed(2) + '×</b><input type="range" id="sRate" min="0.7" max="1.3" step="0.05" value="' + st.rate + '"></label>' +
      (V.ok ? '<label class="field">Voice<select id="sVoiceName"></select></label>' : '') +
      '<label class="field">Short coaching tip before each exercise<select id="sDetail"><option value="auto"' + (st.detail === 'auto' ? ' selected' : '') + '>The first 3 times, then names only</option><option value="full"' + (st.detail === 'full' ? ' selected' : '') + '>Every time</option><option value="short"' + (st.detail === 'short' ? ' selected' : '') + '>Never</option></select></label>' +
      '<button class="ghost" id="sTest">' + ico('volume') + 'Test voice</button></section>';
    h += '<section class="card"><b>Workout</b>' +
      '<label class="field">Rep speed<select id="sPace"><option value="1.25"' + (st.pace === 1.25 ? ' selected' : '') + '>Slower</option><option value="1"' + (st.pace === 1 ? ' selected' : '') + '>Normal</option><option value="0.8"' + (st.pace === 0.8 ? ' selected' : '') + '>Faster</option></select></label>' +
      '<label class="field">Rest between strength exercises: <b id="rr">' + (st.restStrength || 15) + ' s</b><input type="range" id="sRest" min="10" max="30" step="5" value="' + (st.restStrength || 15) + '"></label>' +
      '<label class="field">Usual morning back pain (0–10)<input type="number" id="sBase" min="0" max="10" inputmode="numeric" placeholder="auto" value="' + (st.basePain == null ? '' : st.basePain) + '"></label>' +
      '<label class="check"><input type="checkbox" id="sBeep"' + (st.beep ? ' checked' : '') + '> Beeps for countdowns</label>' +
      '<label class="check"><input type="checkbox" id="sVib"' + (st.vibrate ? ' checked' : '') + '> Vibrate when a set ends</label>' +
      '<label class="check"><input type="checkbox" id="sManual"' + (st.manualReps ? ' checked' : '') + '> Tap when set done: rep sets wait for a Done tap instead of moving on by themselves</label>' +
      '<label class="check"><input type="checkbox" id="sBg"' + (st.bgAudio ? ' checked' : '') + '> Keep going when screen is off (audio only)</label>' +
      '<p class="muted small">Off: locking the phone or switching apps pauses the workout.</p>' +
      '<label class="field">Exercise character<select id="sFig"><option value="m"' + (st.figure !== 'f' ? ' selected' : '') + '>Male</option><option value="f"' + (st.figure === 'f' ? ' selected' : '') + '>Female</option></select></label>' +
      '<label class="field">Theme<select id="sTheme"><option value="auto"' + (st.theme === 'auto' ? ' selected' : '') + '>Match my phone</option><option value="light"' + (st.theme === 'light' ? ' selected' : '') + '>Light</option><option value="dark"' + (st.theme === 'dark' ? ' selected' : '') + '>Dark</option></select></label></section>';
    h += '<section class="card"><b>Safety</b><p class="small">This is general fitness guidance, not medical advice.</p><button class="ghost" id="sSafety">Read the safety guidance</button></section>';
    h += '<section class="card"><b>Install</b><p class="small">In Chrome on Android: tap ⋮ and choose <b>Add to Home screen</b> (or <b>Install app</b>). It then opens full screen and works with no internet.</p>' +
      (deferredInstall ? '<button class="btn small" id="sInstall">Install now</button>' : '') + '</section>';
    h += '<section class="card"><b>Start over</b><button class="ghost danger" id="sReset">Erase all progress on this phone</button></section>';
    h += '<p class="muted small center">Morning Workout · everything stays on your phone</p>';
    v.innerHTML = h;
    var save = function () { C.save(); };
    $('#sVoice').onchange = function () { st.voice = this.checked; save(); };
    $('#sRate').oninput = function () { st.rate = +this.value; $('#rv').textContent = st.rate.toFixed(2) + '×'; save(); };
    $('#sDetail').onchange = function () { st.detail = this.value; save(); };
    $('#sTest').onclick = function () { SND.unlock(); V.warm(); if (!V.enabled()) toast('Voice is off'); else V.now('Next: chair sit to stand. 3, 2, 1, begin.'); };
    $('#sPace').onchange = function () { st.pace = +this.value; save(); };
    $('#sRest').oninput = function () { st.restStrength = +this.value; $('#rr').textContent = st.restStrength + ' s'; save(); };
    $('#sStudio').onclick = function () { go('studio'); };
    $('#sPlan').onchange = function () { C.setPlan(this.value); toast('Plan changed. Today is day 1.'); refresh(); };
    $('#sDay').onchange = function () { var n = Math.max(1, Math.min(pos.total, parseInt(this.value, 10) || 1)); C.setPlanDay(n); toast('Today is day ' + n); refresh(); };
    $('#sBase').onchange = function () { st.basePain = this.value === '' ? null : Math.max(0, Math.min(10, +this.value)); save(); };
    $('#sBeep').onchange = function () { st.beep = this.checked; save(); };
    $('#sVib').onchange = function () { st.vibrate = this.checked; save(); };
    $('#sManual').onchange = function () { st.manualReps = this.checked; save(); };
    $('#sBg').onchange = function () { st.bgAudio = this.checked; save(); };
    var vn = $('#sVoiceName');
    if (vn) {
      var fillVoices = function () {
        if (!document.body.contains(vn)) { if (V.onchange === fillVoices) V.onchange = null; return; }
        var list = V.voices.slice().sort(function (a, b) { return (/en[-_]IN/i.test(b.lang) - /en[-_]IN/i.test(a.lang)) || a.name.localeCompare(b.name); });
        vn.innerHTML = '<option value="">Automatic (Indian English)</option>' + list.map(function (x) {
          return '<option value="' + esc(x.name) + '"' + (x.name === st.voiceName ? ' selected' : '') + '>' + esc(x.name + ' (' + x.lang + ')' + (x.localService === false ? ' · online' : '')) + '</option>';
        }).join('');
        if (st.voiceName && !list.some(function (x) { return x.name === st.voiceName; })) vn.insertAdjacentHTML('beforeend', '<option value="' + esc(st.voiceName) + '" selected>' + esc(st.voiceName) + ' (not on this phone)</option>');
      };
      V.onchange = fillVoices; V.load();   // voices can load late
      vn.onchange = function () { st.voiceName = this.value; save(); V.cancel(); if (V.enabled()) V.say('This is my voice.'); };
    }
    $('#sFig').onchange = function () { st.figure = this.value; Illus.female = st.figure === 'f'; save(); };
    $('#sTheme').onchange = function () { st.theme = this.value; save(); applyTheme(); };
    $('#sSafety').onclick = function () { openSafety(false); };
    var si = $('#sInstall'); if (si) si.onclick = function () { deferredInstall.prompt(); };
    $('#sReset').onclick = function () { if (confirm('Erase ALL progress and settings on this phone? This cannot be undone.')) { localStorage.removeItem('morningfit.v1'); C.load(); S = C.S; applyTheme(); toast('Everything was reset'); go('today'); } };
    // voices can load late
  }

  /* ====================== SAFETY ====================== */
  function safetyHtml() {
    return '<h2>Before you start</h2>' +
      '<p>This is general fitness guidance. The cause of any back pain has not been assessed, and this app does not diagnose it or promise that exercise will fix it.</p>' +
      '<h3>Stop an exercise if</h3><ul><li>It makes your pain worse.</li><li>You feel pain, tingling or numbness going into a leg.</li><li>You feel sharp, new or lingering pain. Ordinary muscle tiredness is expected.</li></ul>' +
      '<h3>Modify before skipping</h3><ul><li>Use the <b>Easier</b> tip on each exercise.</li><li>Make the movement smaller, or squat to a higher chair.</li><li>Avoid full sit-ups and crunches. The curl-up here is a tiny lift.</li></ul>' +
      '<h3>See a doctor or physiotherapist if</h3><ul><li>Pain has not improved after a few weeks of home care, or it limits your day.</li></ul>' +
      '<h3 class="dangerh">Get urgent medical help straight away for</h3><ul><li>New bladder or bowel problems</li><li>Numbness around the genitals or buttocks</li><li>Pain shooting down both legs, or severe or worsening leg weakness</li><li>Fever, a history of cancer, or back pain after an injury</li></ul>' +
      '<p class="muted small">In India, go to an emergency department.</p>';
  }
  function openSafety(first) {
    var sh = sheet(safetyHtml() + '<div class="rowbtns"><button class="btn" id="ack">' + (first ? 'I understand — let\'s go' : 'Close') + '</button></div>', { tall: true, sticky: first });
    $('#ack', sh.root).onclick = function () { S.ack = true; C.save(); sh.close(); };
  }

  /* ====================== WORKOUT PLAYER ======================
   * Workout-first. An exercise never waits for the user:
   *   get-ready lead-in -> exercise -> rest, then "Next up ... 3-2-1" -> exercise -> ...
   * and it advances by itself. Voice, beeps and vibration are best-effort extras; nothing in here
   * waits for speech to finish, so a muted phone or a failed speech engine changes nothing.
   * Controls: Pause / Resume, Skip, Previous, End (on the pause screen). Instructions are optional.
   * Step time is wall-clock (performance.now()), so slow frames never stretch a hold; a step's overshoot carries over.
   * Each step transition is checkpointed to localStorage ('mw.run') so a killed app can resume today's workout.
   * `from` (optional) = such a checkpoint. */
  function startWorkout(plan, from) {
    var built = C.buildSteps(plan);
    if (!built.steps.length) { toast('Nothing to do today.'); return; }
    SND.unlock(); V.warm(); C.WakeLock.on();
    var cum = [], tot = 0, now = performance.now();
    built.steps.forEach(function (st) { var e = st.kind === 'rest' ? st.secs : st.mode === 'reps' ? st.n * stepPer(st, built.insts[st.exi]) : st.secs; cum.push(tot); tot += e; });
    RUN = { plan: plan, steps: built.steps, insts: built.insts, i: -1, step: null, paused: false, t: 0, base: 0, anchor: now, last: now, readyAt: 0, extra: 0,
      tok: 0, active: 0, clock: 0, skipped: {}, done: {}, workDone: {}, started: Date.now(), cum: cum, total: tot, lead: false, key: '' };
    if (from) {
      RUN.started = from.startedAt || RUN.started; RUN.active = from.active || 0;
      (from.done || []).forEach(function (k) { RUN.done[k] = 1; });
      (from.skipped || []).forEach(function (k) { RUN.skipped[k] = 1; });
    }
    buildRunnerDom();
    pushBack();
    RUN.stopAnim = addAnim(runTick);
    enter(from ? restartIdx(Math.max(0, Math.min(from.stepIndex || 0, built.steps.length - 1))) : 0);
  }

  /* ---- mid-workout checkpoint ---- */
  var CKPT = 'mw.run';
  function saveCheckpoint() {
    if (!RUN) return;
    try {
      localStorage.setItem(CKPT, JSON.stringify({ date: C.dateKey(), planId: RUN.plan.planId || null, day: RUN.plan.day || null,
        workoutIds: RUN.plan.blocks.map(function (b) { return b.id; }), stepIndex: RUN.i, n: RUN.steps.length, startedAt: RUN.started,
        active: Math.round(RUN.active), done: Object.keys(RUN.done).map(Number), skipped: Object.keys(RUN.skipped).map(Number) }));
    } catch (e) {}
  }
  function clearCheckpoint() { try { localStorage.removeItem(CKPT); } catch (e) {} }
  function endRun(completed) { clearCheckpoint(); finish(completed); }
  function offerResume() {
    if (RUN) return;
    var ck = null; try { ck = JSON.parse(localStorage.getItem(CKPT)); } catch (e) {}
    if (!ck) return;
    if (ck.date !== C.dateKey()) { clearCheckpoint(); return; }
    var plan = ck.planId ? C.buildPlan(ck.date) : C.sessionFor(ck.workoutIds || []), built = C.buildSteps(plan);
    if ((ck.planId && plan.day !== ck.day) || built.steps.length !== ck.n || !built.steps[ck.stepIndex]) { clearCheckpoint(); return; }
    var exi = built.steps[ck.stepIndex].exi, mins = Math.max(1, Math.round((Date.now() - (ck.startedAt || Date.now())) / 60000));
    var sh = sheet('<h2 id="ckTitle">Resume your workout?</h2><p class="muted">You stopped at exercise ' + (exi + 1) + ' of ' + built.insts.length + ' (' + esc(built.insts[exi].ex.name) + '), started ' + mins + ' min ago.</p>' +
      '<div class="rowbtns"><button class="ghost" id="ckNo">Discard</button><button class="btn" id="ckYes">' + ico('play') + 'Resume</button></div>', { labelledBy: 'ckTitle' });
    $('#ckYes', sh.root).onclick = function () { sh.close(); startWorkout(plan, ck); };
    $('#ckNo', sh.root).onclick = function () { clearCheckpoint(); sh.close(); };
  }

  function buildRunnerDom() {
    var r = document.createElement('div'); r.id = 'runner'; r.className = 'runner';
    r.innerHTML =
      '<div class="rtop"><button class="ic" id="rClose" aria-label="Pause. End workout is on the pause screen">' + ico('close') + '</button><div class="rprog"><div class="rbar" id="rBar"></div></div><button class="ic" id="rMute" aria-label="Voice on or off"></button></div>' +
      '<div class="rblock" id="rBlock"></div>' +
      '<div class="rstage" id="rStage"><div class="rviews" id="rViews" hidden role="group" aria-label="Camera angle"></div><button class="rinstr" id="rHow" aria-label="Instructions">' + ico('info', 'sm') + '<span>Instructions</span></button></div>' +
      '<div class="rinfo"><div class="eyebrow" id="rArea"></div><h2 id="rName"></h2><div class="sub" id="rSub"></div>' +
      '<div class="rmain" id="rMain"></div>' +
      '<div class="rextra"><button type="button" class="ghost small radd" id="rAdd" hidden>+15 s rest</button><button type="button" class="btn rdone" id="rDone" hidden>' + ico('check') + 'Done</button></div>' +
      '<div class="rcue" id="rCue"></div></div>' +
      '<div class="rctrl"><button class="rc" id="rPrev" aria-label="Previous exercise"><span>' + ico('prev') + '</span><small>Previous</small></button>' +
      '<button class="rc big" id="rPause" aria-label="Pause"><span>' + ico('pause') + '</span><small>Pause</small></button>' +
      '<button class="rc" id="rSkip" aria-label="Skip this exercise"><span>' + ico('skip') + '</span><small>Skip</small></button></div>' +
      '<div class="pauseov" id="rPaused" hidden role="dialog" aria-label="Workout paused"><div>Paused</div><button class="btn" id="rResume">' + ico('play') + 'Resume</button><button class="ghost" id="rEnd">End workout</button></div>';
    document.body.appendChild(r);
    document.body.classList.add('running');
    var svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'fig');
    var stage = $('#rStage', r); stage.insertBefore(svg, stage.firstChild);
    RUN.fig = Figure.create(svg); RUN.fig.label(false);   // the player already names the muscles above the exercise name
    $('#rClose').onclick = function () { pause(); };           // shows the pause screen, which holds End workout
    $('#rMute').onclick = function () { S.settings.voice = !S.settings.voice; C.save(); if (!S.settings.voice) V.cancel(); muteIcon(); };
    $('#rPause').onclick = function () { if (RUN.paused) resume(); else pause(); };
    $('#rResume').onclick = function () { resume(); };
    $('#rEnd').onclick = function () { endRun(false); };
    $('#rSkip').onclick = skip;
    $('#rPrev').onclick = previous;
    $('#rAdd').onclick = addRest;
    $('#rDone').onclick = setDone;
    $('#rHow').onclick = openInstructions;
    muteIcon();
  }
  function muteIcon() { var b = $('#rMute'), on = S.settings.voice && V.ok; if (b) { b.innerHTML = ico(on ? 'volume' : 'mute'); b.setAttribute('aria-label', on ? 'Voice on. Tap to mute' : 'Voice off. Tap to turn on'); } }
  function pauseBtn(p) { var b = $('#rPause'); b.firstChild.innerHTML = ico(p ? 'play' : 'pause'); b.lastChild.textContent = p ? 'Resume' : 'Pause'; b.setAttribute('aria-label', p ? 'Resume' : 'Pause'); }
  /* progress ring around the big number */
  var RING = 2 * Math.PI * 52;
  function mkRing() {
    $('#rMain').innerHTML = '<div class="ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle class="rt" cx="60" cy="60" r="52"/><circle class="rp" id="rRing" cx="60" cy="60" r="52" transform="rotate(-90 60 60)"/></svg><div class="rnum"><div class="big-num" id="rNum"></div><div class="rlbl" id="rLbl"></div></div></div>';
    RUN.numKey = null; ringTo(0);
  }
  function setMain(num, label) { var k = num + '|' + label; if (RUN.numKey === k) return; RUN.numKey = k; var n = $('#rNum'); if (n) { n.innerHTML = num; $('#rLbl').textContent = label; } }
  function ringTo(f) { var r = $('#rRing'); if (r) r.style.strokeDashoffset = (RING * (1 - Math.max(0, Math.min(1, f)))).toFixed(1); }

  /* ---- state machine ----
   * leadSecs (Skip / Previous): start the transition at its last few seconds, so jumping to another
   * exercise gives a quick "Next up ... 3-2-1" instead of repeating a long rest. */
  function stepPer(st, inst) { return st.per || C.period(inst.ex, inst.entry); }
  function restLen(st) { return st.secs + (RUN.extra || 0); }
  function setT(x) { RUN.base = x; RUN.t = x; RUN.anchor = performance.now(); }
  /* a work step restarts from the transition just before it (its "3-2-1") */
  function restartIdx(i) {
    var s = RUN.steps[i], p = RUN.steps[i - 1];
    return s && s.kind === 'work' && p && p.kind === 'rest' && p.exi === s.exi ? i - 1 : i;
  }
  /* carry: seconds already run past the end of the previous step (kept, so wall-clock time is never lost) */
  function enter(i, leadSecs, carry) {
    var prev = RUN.step;
    // an exercise counts as done once we move forward past it (moving back never marks anything done)
    if (prev && RUN.steps[i] && RUN.steps[i].exi > prev.exi && !RUN.skipped[prev.exi]) RUN.done[prev.exi] = 1;
    RUN.i = i; RUN.step = RUN.steps[i]; RUN.cnt = 99; RUN.reps = 0; RUN.flags = {}; RUN.lead = false; RUN.tok++;
    RUN.clock = 0; RUN.extra = 0; RUN.waitDone = false; RUN.readyAt = 0;
    var st = RUN.step, inst = RUN.insts[st.exi];
    setT(leadSecs && st.kind === 'rest' ? Math.max(0, st.secs - leadSecs) : Math.max(0, carry || 0));
    RUN.last = performance.now();
    renderStep();
    if (st.kind === 'rest') startRest(st, inst, !!leadSecs && RUN.t > 0); else startWork(st, inst);
    saveCheckpoint();
  }
  function goNext(carry) { if (RUN.i + 1 >= RUN.steps.length) endRun(true); else enter(RUN.i + 1, 0, carry); }
  function workEnded(st) { RUN.workDone[st.exi] = 1; delete RUN.skipped[st.exi]; }

  /* ---- short spoken cues (all optional, none of them is ever waited for) ----
     The transition before an exercise speaks what the step builder planned for it (st.talk: name, starting side,
     the workout's note, the coaching tip); the rest is long enough for it, and those lines are not cut off by "3". */
  function startRest(st, inst, brief) {
    var ex = inst.ex;
    if (brief && (st.why === 'start' || st.why === 'between')) {
      V.say(ex.name + '.', { keep: true });
      if (st.first) V.say(C.sideFirst(ex, st.first), { keep: true });
    } else if (st.talk) st.talk.forEach(function (l) { V.say(l.text, { keep: l.keep }); });
    else if (st.why === 'switch') V.say(leftRight(ex) ? 'Switch sides. Now the ' + st.side + ' side.' : 'Now ' + st.side + '.', { keep: true });
    else { var nx = nextSetText(RUN.i, ', '); V.say(nx ? 'Breathe. ' + cap(nx) + ' next.' : 'Relax and breathe.'); }
  }
  function startWork(st, inst) {
    var ex = inst.ex, side = st.side && st.sideIdx === 0 && st.set === 1 ? cap(leftRight(ex) ? st.side + ' side' : st.side) + '. ' : '';
    V.say(side + (st.mode === 'hold' ? 'Hold.' : 'Begin.'));
  }
  /* "right side · set 2 of 3" for the next work step after step i (same exercise) */
  function nextSetText(i, sep) {
    var cur = RUN.steps[i], j = i + 1;
    while (j < RUN.steps.length && RUN.steps[j].kind !== 'work') j++;
    var w = RUN.steps[j], bits = [];
    if (!w || w.exi !== cur.exi) return '';
    if (w.side) bits.push(leftRight(RUN.insts[w.exi].ex) ? w.side + ' side' : w.side);
    if (w.sets > 1) bits.push((w.mode === 'hold' ? 'hold ' : 'set ') + w.set + ' of ' + w.sets);
    return bits.join(sep || ' · ');
  }

  function runTick() {
    if (!RUN) return;
    var st = RUN.step; if (!st) return;
    var inst = RUN.insts[st.exi], ex = inst.ex, now = performance.now(), sp = window.__speed || 1;
    if (RUN.paused) { RUN.last = now; return; }
    if (RUN.readyAt) {                       // "Get ready 3-2-1" after Resume / closing Instructions; the step clock waits
      var left = Math.ceil((RUN.readyAt - now) / 1000 * sp);
      RUN.last = now;
      if (left > 0) {
        if (RUN.cnt !== -left) { RUN.cnt = -left; setMain(left, 'get ready'); SND.beep(600, 0.08); V.now(String(left)); }
        return;
      }
      RUN.readyAt = 0; RUN.cnt = 99; RUN.numKey = null; setT(RUN.t);
      V.say(st.mode === 'hold' ? 'Hold.' : 'Go.');
    }
    var d = Math.max(0, now - RUN.last) / 1000 * sp;
    RUN.last = now; RUN.active += d; RUN.clock += Math.min(0.25, d);
    RUN.t = RUN.base + (now - RUN.anchor) / 1000 * sp;
    drawStage(st, inst, ex);
    var per = st.mode === 'reps' ? stepPer(st, inst) : 1;
    $('#rBar').style.width = Math.min(100, 100 * (RUN.cum[RUN.i] + (st.kind === 'work' && st.mode === 'reps' ? Math.min(RUN.t, st.n * per) : Math.min(RUN.t, st.secs))) / RUN.total) + '%';
    if (st.kind === 'rest') {
      // rest, then the last 3 seconds become "Next up: <exercise>  3-2-1"; the exercise then starts by itself
      var len = restLen(st), rem = len - RUN.t, n2 = Math.max(0, Math.ceil(rem)), lead = n2 <= 3;
      if (lead !== RUN.lead) { RUN.lead = lead; setTexts(restTexts(st, inst, lead)); }
      if (n2 !== RUN.cnt) {
        RUN.cnt = n2; setMain(n2, lead ? 'starting in' : 'seconds rest');
        if (lead && n2 > 0) { SND.beep(600, 0.08); V.now(String(n2)); }
      }
      ringTo(RUN.t / len);
      if (rem <= 0) { SND.beep(1000, 0.25, 0.18); goNext(-rem); }
    } else if (st.mode === 'reps') {
      var cyc = Math.floor(RUN.t / per), u = (RUN.t % per) / per, f = ex.anim.down || 0.5, at = u * per;
      var cues = ins(ex).breathCues;
      // breath cues only where they fit between two rep counts (short tempos skip them)
      if (cues && RUN.reps < 2 && !RUN.waitDone) {
        if (!RUN.flags['a' + RUN.reps] && u < f && at >= Math.max(0.1 * per, 0.8)) { RUN.flags['a' + RUN.reps] = 1; if (f * per - at >= 1) V.now(cues[0]); }
        if (!RUN.flags['b' + RUN.reps] && u >= f + 0.1) { RUN.flags['b' + RUN.reps] = 1; if ((1 - u) * per >= 1.3) V.now(cues[1]); }
      }
      while (cyc > RUN.reps && RUN.reps < st.n) {
        RUN.reps++;
        if (RUN.reps >= st.n) {
          SND.beep(900, 0.2, 0.16);
          if (S.settings.manualReps) {            // "Tap when set done": wait for the Done button
            RUN.waitDone = true;
            V.now(RUN.told ? String(RUN.reps) + '.' : RUN.reps + '. Tap Done when you finish the set.'); RUN.told = true;
            break;
          }
          V.now(String(RUN.reps)); V.say('Done.'); SND.buzz([60, 40, 60]); workEnded(st); goNext(RUN.t - st.n * per); return;
        }
        V.now(RUN.reps === st.n - 1 ? RUN.reps + '. Last one.' : (RUN.reps === Math.floor(st.n / 2) && st.n >= 8 ? RUN.reps + '. Halfway.' : String(RUN.reps)));
      }
      setMain(RUN.reps + '<small> / ' + st.n + '</small>', RUN.waitDone ? 'tap Done' : 'reps done'); ringTo(RUN.t / (st.n * per));
    } else {
      var remain = st.secs - RUN.t, nn = Math.max(0, Math.ceil(remain));
      if (nn !== RUN.cnt) {
        RUN.cnt = nn;
        setMain(nn + '<small> s</small>', st.mode === 'hold' ? 'hold it steady' : 'keep going');
        if (nn <= 3 && nn > 0) { V.now(String(nn)); SND.beep(700, 0.08); }
        else if (st.secs >= 20 && nn === Math.round(st.secs / 2) && !RUN.flags.half) { RUN.flags.half = 1; V.now('Halfway.'); }
        else if (st.mode === 'time' && st.secs >= 45 && nn === 30) V.now('Thirty seconds left.');
        else if (st.mode === 'time' && st.secs >= 25 && nn === 10) V.now('Ten seconds.');
      }
      ringTo(RUN.t / st.secs);
      if (remain <= 0) { SND.beep(900, 0.25, 0.16); SND.buzz([60, 40, 60]); V.say(st.mode === 'hold' ? 'Relax.' : 'Good.'); workEnded(st); goNext(-remain); }
    }
  }
  /* "Tap when set done" (manual rep sets); also ends a rep set early */
  function setDone() {
    if (!RUN || RUN.paused || RUN.step.kind !== 'work') return;
    SND.buzz([60, 40, 60]); V.cancel(); V.say('Good.');
    workEnded(RUN.step); goNext(0);
  }
  function addRest() {
    if (!RUN || RUN.step.kind !== 'rest') return;
    RUN.extra += 15; RUN.cnt = 99;
    if (RUN.lead) V.cancel();                 // stop the 3-2-1 that was already running
    toast('+15 s rest');
  }

  function syncViewBar(ex) {
    var box = $('#rViews'); if (!box) return;
    if (RUN.viewEx !== ex.id) { RUN.viewEx = ex.id; RUN.viewId = null; }
    var ids = Catalog.viewIds(ex);
    if (ids.length < 2) { box.hidden = true; box.innerHTML = ''; RUN.viewId = null; return; }
    var cur = RUN.viewId && ids.indexOf(RUN.viewId) >= 0 ? RUN.viewId : (ex.anim._defaultView || ids[0]);
    RUN.viewId = cur;
    box.hidden = false;
    box.innerHTML = ids.map(function (id) {
      return '<button type="button" class="rview' + (id === cur ? ' on' : '') + '" aria-pressed="' + (id === cur) + '" data-view="' + esc(id) + '">' + esc(Catalog.viewLabel(id)) + '</button>';
    }).join('');
    $$('[data-view]', box).forEach(function (b) {
      b.onclick = function () {
        RUN.viewId = b.getAttribute('data-view');
        RUN.key = '';
        $$('[data-view]', box).forEach(function (x) { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
        if (RUN.paused || reducedMotion()) drawStage(RUN.step, RUN.insts[RUN.step.exi], RUN.insts[RUN.step.exi].ex);
      };
    });
  }

  function drawStage(st, inst, ex) {
    var mirror = (st.kind === 'work' || st.kind === 'rest') && st.why !== 'between' && (st.sideIdx || 0) === 1;
    var anim = activeAnim(ex, RUN.viewId);
    var key = ex.id + (mirror ? 'm' : '') + '|' + (anim._viewId || '');
    if (RUN.key !== key) { RUN.key = key; RUN.fig.setAnim(anim, mirror); RUN.stillKey = null; }
    var n = (anim.poses && anim.poses.length) || 1, opts;
    if (reducedMotion()) {                   // a still pose, drawn once per exercise / side / camera angle
      if (RUN.stillKey !== key) { RUN.stillKey = key; RUN.fig.show({ pos: n - 1, u: 0.25 }); }
      return;
    }
    if (st.kind === 'work') {
      var per = stepPer(st, inst);
      if (st.mode === 'reps') { var u = (RUN.t % per) / per; if (anim.reverseSide2 && st.sideIdx === 1) u = 1 - u; opts = { u: u }; }
      else if (anim.dynamic) opts = { u: (RUN.t / per) % 1 };
      else { var f = Math.min(1, RUN.t / 1.2); opts = { pos: (0.5 - 0.5 * Math.cos(Math.PI * f)) * (n - 1), u: 0.25 }; }
    } else opts = { u: (RUN.clock / loopPeriod(ex, anim)) % 1 };
    RUN.fig.show(opts);
  }

  /* What the big text says during a transition. In the last 3 seconds ("lead") it turns into
     "Next up: <exercise>" with the 3-2-1 countdown. */
  function restTexts(st, inst, lead) {
    var ex = inst.ex, dose = [], first = st.first ? C.sideFirst(ex, st.first).replace(/\.$/, '') : '';
    if (inst.rounds > 1) dose.push('Round ' + inst.round + ' of ' + inst.rounds);
    dose.push(C.doseText(ex, inst.entry));
    if (first) dose.push(first);
    if (st.why === 'start') return lead ? { area: 'First up', title: ex.name, sub: dose.join(' · ') } : { area: '', title: 'Get ready', sub: 'First up: ' + ex.name + (first ? ' · ' + first : '') };
    if (st.why === 'between') return lead ? { area: 'Next up', title: ex.name, sub: dose.join(' · ') } : { area: '', title: 'Rest', sub: 'Next up: ' + ex.name + (first ? ' · ' + first : '') };
    var nx = nextSetText(RUN.i);
    if (st.why === 'switch') return { area: lead ? 'Next up' : '', title: 'Switch sides', sub: 'Now: ' + cap(nx || (leftRight(ex) ? st.side + ' side' : st.side)) };
    return { area: lead ? 'Next up' : '', title: 'Breathe', sub: ex.name + (nx ? ' · next: ' + nx : '') };
  }
  function setTexts(t) { var ar = $('#rArea'); ar.textContent = t.area; ar.classList.toggle('muscle', !!t.muscle); $('#rName').textContent = t.title; $('#rSub').textContent = t.sub; }

  function renderStep() {
    var st = RUN.step, inst = RUN.insts[st.exi], ex = inst.ex, sub = [];
    $('#rBlock').textContent = inst.block.title + ' · exercise ' + (st.exi + 1) + ' of ' + RUN.insts.length;
    if (st.kind === 'rest') {
      RUN.lead = restLen(st) - RUN.t <= 3;
      setTexts(restTexts(st, inst, RUN.lead));
    } else {
      if (inst.rounds > 1) sub.push('Round ' + inst.round + ' of ' + inst.rounds);
      if (st.side) sub.push(cap(leftRight(ex) ? st.side + ' side' : st.side));
      if (st.sets > 1) sub.push((st.mode === 'hold' ? 'Hold ' : 'Set ') + st.set + ' of ' + st.sets);
      setTexts({ area: muscleList(ex).join(' · '), muscle: true, title: ex.name, sub: sub.join(' · ') });
    }
    syncViewBar(ex);
    mkRing();
    // muscle overlay: tint the working body part while a set runs (the muscle names show above the exercise name)
    var z = st.kind === 'work' ? zonesOf(ex) : [], cls = RUN.fig.svg.classList;
    ['legs', 'torso', 'arms'].forEach(function (k) { cls.toggle('hl-' + k, z.indexOf(k) >= 0); });
    // the workout's own note ("Lower for three seconds.") is the most important line, so it comes first and in bold
    var note = inst.entry && inst.entry.note, bits = [];
    if (st.kind === 'rest' && st.move) bits.push('<b class="rmove">' + (st.move === 'floor' ? 'Get down on the floor.' : 'Get up off the floor.') + '</b>');
    if (note && (st.kind === 'work' || st.why === 'start' || st.why === 'between')) bits.push('<b class="rnote">' + esc(note) + '</b>');
    if (st.kind === 'work') bits.push(esc(ins(ex).cue || ins(ex).breathing || ''));
    else if (st.why === 'start') bits.push('Stop if you feel sharp pain, tingling or numbness.');
    var cueEl = $('#rCue');
    cueEl.innerHTML = bits.join(' ');
    cueEl.classList.toggle('has-note', !!note || (st.kind === 'rest' && !!st.move));
    $('#rAdd').hidden = st.kind !== 'rest';
    $('#rDone').hidden = !(st.kind === 'work' && st.mode === 'reps' && S.settings.manualReps);
    pauseBtn(RUN.paused);
    RUN.cnt = 99;
  }

  /* Optional reading: pauses the workout while open and resumes when closed (if it was running). */
  function openInstructions() {
    if (!RUN || $('.backdrop')) return;
    var ex = RUN.insts[RUN.step.exi].ex, wasPaused = RUN.paused;
    pause(true);
    sheet('<h2>' + esc(ex.name) + '</h2>' + (wasPaused ? '' : '<p class="muted small">The workout is paused while this is open.</p>') + instrHtml(ex, RUN.insts[RUN.step.exi].entry) +
      '<div class="warn small">' + ico('warning', 'sm') + ' Stop if this causes sharp pain, or pain, tingling or numbness in your leg.</div>' +
      '<div class="rowbtns"><button class="btn" data-close>Back to workout</button></div>',
      { tall: true, onClose: function () { if (!wasPaused && RUN) resume(); } });
  }

  /* Pausing stops the frame loop (nothing is drawn while paused), lets the screen sleep and frees the audio. */
  function pause(silent) {
    if (!RUN || RUN.paused) return;
    RUN.paused = true; RUN.readyAt = 0; V.cancel();
    if (RUN.stopAnim) { RUN.stopAnim(); RUN.stopAnim = null; }
    if (!silent) $('#rPaused').hidden = false;
    pauseBtn(true);
    C.WakeLock.off(); SND.sleep(300); saveCheckpoint();
  }
  /* noReady: continue at once (Skip / Previous). Otherwise a work step gets a 3 s "Get ready" first, and a rest that
     was in its last seconds gets a full 3-2-1 again. */
  function resume(noReady) {
    if (!RUN || !RUN.paused) return;
    RUN.paused = false; $('#rPaused').hidden = true;
    pauseBtn(false);
    SND.unlock(); C.WakeLock.on();
    var st = RUN.step, now = performance.now();
    RUN.last = now; setT(RUN.t);
    if (!noReady) {
      if (st.kind === 'work') { RUN.readyAt = now + 3000 / (window.__speed || 1); RUN.cnt = 99; }
      else if (restLen(st) - RUN.t < 3) { setT(Math.max(0, restLen(st) - 3)); RUN.cnt = 99; }
    }
    if (!RUN.stopAnim) RUN.stopAnim = addAnim(runTick);
  }
  /* Skip = this side / set only. A rest is skipped by starting now. On the very last step it asks first. */
  function skip() {
    if (!RUN) return;
    if (RUN.paused) resume(true);
    var st = RUN.step;
    if (st.kind === 'rest') { V.cancel(); goNext(0); return; }
    if (RUN.i + 1 >= RUN.steps.length) {
      pause(true);
      if (confirm('This is the last exercise. End the workout now?')) { if (!RUN.workDone[st.exi]) RUN.skipped[st.exi] = 1; endRun(true); }
      else resume();
      return;
    }
    V.cancel();
    if (!RUN.workDone[st.exi]) RUN.skipped[st.exi] = 1;
    enter(RUN.i + 1, 3);
  }
  /* Previous = restart this set if it has been running for more than 3 s; otherwise the previous side / set of this
     exercise, or the start of the previous exercise. */
  function previous() {
    if (!RUN) return;
    if (RUN.paused) resume(true);
    V.cancel();
    var st = RUN.step, i = RUN.i;
    if (st.kind === 'work' && RUN.t > 3) { enter(restartIdx(i), 3); return; }
    var w = i - 1; while (w >= 0 && RUN.steps[w].kind !== 'work') w--;
    if (w >= 0 && RUN.steps[w].exi === st.exi) { enter(restartIdx(w), 3); return; }
    var target = w >= 0 ? RUN.steps[w].exi : st.exi, j = 0;   // on the first exercise this restarts it
    while (j < RUN.steps.length && RUN.steps[j].exi !== target) j++;
    delete RUN.skipped[target]; delete RUN.done[target]; delete RUN.workDone[target];
    enter(j, 3);
  }

  function teardownRunner() {
    if (RUN && RUN.stopAnim) RUN.stopAnim();
    V.cancel(); C.WakeLock.off(); SND.sleep();
    var r = $('#runner'); if (r) r.remove();
    document.body.classList.remove('running');
    $$('.backdrop').forEach(function (b) { b.remove(); });
  }
  function finish(completed) {
    var run = RUN; if (!run) return;
    if (completed && !run.skipped[run.step.exi]) run.done[run.step.exi] = 1;
    var doneIds = Object.keys(run.done).map(function (k) { return run.insts[+k].ex.id; });
    var uniq = doneIds.filter(function (x, i) { return doneIds.indexOf(x) === i; });
    var entry = { id: 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), date: C.dateKey(), ts: Date.now(), planId: run.plan.planId, day: run.plan.day, completed: !!completed, mins: Math.max(0.1, run.active / 60), done: uniq, skipped: Object.keys(run.skipped).map(function (k) { return run.insts[+k].ex.id; }) };
    teardownRunner(); RUN = null;
    try { localStorage.removeItem('mw.run'); } catch (e) {}
    if (!uniq.length && !completed) { go('today'); return; }
    // saved straight away (the Summary only adds answers), so locking the phone or an app update loses nothing
    entry.form = null; entry.extra = null; entry.painAfter = null;
    S.history.push(entry);
    uniq.forEach(function (id) { S.counts[id] = (S.counts[id] || 0) + 1; });
    var ok = C.save();
    if (completed) { SND.buzz([100, 60, 100]); V.say('Workout complete. Great job. Well done.'); }
    showSummary(entry, ok);
  }
  function leaveSummary(to) { $('#nav').hidden = false; go(to || 'today'); syncBack(); }

  /* The workout is already in the history (finish() saved it). The questions are optional: an unanswered one stays
     null and counts as "no answer" in the weekly advice; tapping the chosen answer again clears it. */
  function showSummary(entry, saved) {
    var v = $('#view'); $('#nav').hidden = true;
    var form = null, extra = null, pain = null;
    var opt = ' <span class="muted small">optional</span>';
    var h = '<div class="summary"><div class="badge">' + ico('check') + '</div><h1>' + (entry.completed ? 'Workout complete!' : 'Ended early') + '</h1>' +
      '<p class="muted">' + Math.round(entry.mins) + ' min · ' + entry.done.length + ' exercises' + (saved === false ? '' : ' · saved') + '</p>' +
      (saved === false ? '<div class="warn" role="alert"><b>This workout couldn\'t be saved.</b> The phone\'s storage is full or blocked. Tap Save to try again.</div>' : '') +
      '<ul class="donelist">' + entry.done.map(function (id) { var e = C.getEx(id); return '<li>' + ico('check', 'sm') + esc(e ? e.name : id) + '</li>'; }).join('') + '</ul>';
    if (entry.completed) {
      h += '<section class="card"><b id="qFormL">Did you finish every set with good form?</b>' + opt + '<div class="seg" id="qForm" role="group" aria-labelledby="qFormL"><button type="button" data-v="1" aria-pressed="false">Yes</button><button type="button" data-v="0" aria-pressed="false">Not quite</button></div></section>' +
        '<section class="card"><b id="qExtraL">Could you have done 2 or more extra reps?</b>' + opt + '<div class="seg" id="qExtra" role="group" aria-labelledby="qExtraL"><button type="button" data-v="1" aria-pressed="false">Yes</button><button type="button" data-v="0" aria-pressed="false">No</button></div></section>';
    }
    h += '<section class="card"><b id="qPainL">Back pain right now (0–10)</b>' + opt + '<div class="painrow" id="qPain" role="group" aria-labelledby="qPainL">' + [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(function (i) { return '<button type="button" class="pn" data-v="' + i + '" aria-pressed="false">' + i + '</button>'; }).join('') + '</div></section>';
    h += '<div class="rowbtns"><button class="btn" id="sumSave">Save and close</button></div></div>';
    v.innerHTML = h;
    function seg(id, cb) {
      var bs = $$('#' + id + ' button');
      bs.forEach(function (b) {
        b.onclick = function () {
          var on = b.getAttribute('aria-pressed') !== 'true';
          bs.forEach(function (x) { x.classList.toggle('on', x === b && on); x.setAttribute('aria-pressed', String(x === b && on)); });
          cb(on ? b.getAttribute('data-v') : null);
        };
      });
    }
    if (entry.completed) {
      seg('qForm', function (x) { form = x == null ? null : x === '1'; });
      seg('qExtra', function (x) { extra = x == null ? null : x === '1'; });
    }
    seg('qPain', function (x) { pain = x == null ? null : +x; });
    $('#sumSave').onclick = function () {
      var e = S.history.filter(function (x) { return x.id === entry.id; })[0];
      if (!e) { e = entry; S.history.push(e); }
      e.form = form; e.extra = extra; e.painAfter = pain;
      if (!C.save()) return;                           // the "couldn't save" toast comes from the mw:savefail listener
      leaveSummary('progress'); toast(entry.completed ? 'Saved. See you tomorrow!' : 'Saved');
    };
  }

  /* ====================== boot ====================== */
  function boot() {
    try { C.load({ boot: true }); } catch (e) { try { localStorage.setItem('mw.corrupt', localStorage.getItem('morningfit.v1')); localStorage.removeItem('morningfit.v1'); } catch (x) {} C.load({ boot: true }); }
    S = C.S; V.init(); applyTheme(); Illus.female = S.settings.figure === 'f';
    C.askPersist();
    $$('#nav button').forEach(function (b) { b.onclick = function () { go(b.getAttribute('data-go')); }; });
    window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferredInstall = e; if (screen === 'today' && !RUN) refresh(); });
    window.addEventListener('appinstalled', function () { deferredInstall = null; });
    // Screen off / app switch: pause, unless "Keep going when screen is off" is on (then the timer keeps the workout
    // going by voice). Back on screen: wake lock again only for a running workout; a new day refreshes the screen.
    var shownDay = C.dateKey();
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        if (RUN && !RUN.paused) { if (S.settings.bgAudio) restartLoop(); else pause(); }
        return;
      }
      if (RUN && !RUN.paused) { C.WakeLock.on(); restartLoop(); }
      else if (!RUN && shownDay !== C.dateKey() && !$('.backdrop') && !$('.editor') && !$('.summary')) { shownDay = C.dateKey(); refresh(); }
    });
    // Phone Back: close the top layer; in a workout the first Back pauses and Back on the pause screen offers End
    window.addEventListener('popstate', function () {
      if (skipPop) { skipPop--; syncBack(); return; }
      depth = Math.max(0, depth - 1);
      var closed = closeTopUi();
      syncBack();
      var st = history.state;
      if (!closed && !uiOpen() && st && st.mw && !skipPop) { skipPop++; try { history.go(-st.mw); } catch (e) { skipPop--; } }   // stale entries from before a reload
    });
    window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && closeTopUi(true)) e.preventDefault(); });
    window.addEventListener('mw:savefail', onSaveFail);
    if (window.MutationObserver) new MutationObserver(onLayersChanged).observe(document.body, { childList: true });
    if (history.state && history.state.mw) { skipPop++; try { history.go(-history.state.mw); } catch (e) { skipPop--; } }
    go('today');
    if (!S.ack) openSafety(true); else offerResume();
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      var hadController = !!navigator.serviceWorker.controller, reloaded = false;
      // a new version took over: reload only on a plain screen; with a workout, Summary, sheet or editor open, wait and offer it
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        if (!hadController || reloaded) return;
        if (!uiOpen()) { reloaded = true; location.reload(); } else pendingUpdate = true;
      });
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
    window.AppUI = { sheet: sheet, toast: toast, esc: esc, ico: ico, thumbHtml: thumbHtml, thumbs: thumbs, openDetail: openDetail, startWorkout: startWorkout, refresh: refresh, go: go, instrHtml: instrHtml, pushBack: pushBack };
    window.__app = { go: go, startWorkout: startWorkout, get RUN() { return RUN; }, skip: skip, previous: previous, pause: pause, resume: resume };
  }
  function fail(e) {
    var v = document.getElementById('view');
    v.innerHTML = '<section class="card"><h2>Could not load the workout data</h2><p class="muted">' + esc(e && e.message) + '</p>' +
      '<p class="small">If you opened <code>index.html</code> straight from a folder, serve the folder over http instead (for example <code>npx serve</code>), or open the hosted address.</p>' +
      '<button class="btn small" id="retry">Try again</button></section>';
    document.getElementById('retry').onclick = function () { location.reload(); };
  }
  function start() { Catalog.load().then(boot, fail); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
