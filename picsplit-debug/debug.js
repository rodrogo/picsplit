/* PicSplit DEBUG · journal, zones rouges, marquage des problèmes.
   Ce fichier n'existe que dans la version de test, jamais dans la version publiée. */
(function () {
  'use strict';

  var KEY = 'ps.dbg.v1';
  var MAX = 500;
  var log = [];
  try { log = JSON.parse(localStorage.getItem(KEY) || '[]'); if (!Array.isArray(log)) log = []; } catch (e) { log = []; }

  var t0 = Date.now();
  var panelOpen = false;
  var markMode = false;
  var manual = [];          // { el, msg } : zones marquées à la main
  var current = [];         // zones rouges affichées maintenant
  var lastSig = '';
  var lastFlagKey = '';
  var checkTimer = null;

  /* ---------- journal ---------- */
  function ts() {
    var d = new Date();
    var ms = String(d.getMilliseconds()).padStart(3, '0');
    return d.toTimeString().slice(0, 8) + '.' + ms;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(log.slice(-MAX))); } catch (e) {} }
  function add(kind, msg, data) {
    var row = { t: ts(), s: ((Date.now() - t0) / 1000).toFixed(1), k: kind, m: String(msg).slice(0, 300) };
    if (data !== undefined) { try { row.d = JSON.parse(JSON.stringify(data)); } catch (e) {} }
    log.push(row);
    if (log.length > MAX) log = log.slice(-MAX);
    save();
    if (panelOpen) renderPanel();
    updateDock();
  }

  /* ---------- aides ---------- */
  function isVisible(el) { return !!el && el.getClientRects().length > 0; }
  function rect(el) {
    if (!isVisible(el)) return null;
    var b = el.getBoundingClientRect();
    return [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)];
  }
  function desc(el) {
    if (!el || !el.tagName) return String(el);
    var s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    var act = el.getAttribute && el.getAttribute('data-act');
    if (act) s += '[' + act + ']';
    var cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 2) : [];
    if (cls.length) s += '.' + cls.join('.');
    var txt = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 30);
    if (txt) s += ' "' + txt + '"';
    return s;
  }
  function screenId() {
    var s = document.querySelector('.screen:not([hidden])');
    return s ? s.id : 'none';
  }
  function env() {
    var vv = window.visualViewport;
    var o = (window.screen && screen.orientation) ? screen.orientation.type : '';
    return {
      w: innerWidth, h: innerHeight,
      vv: vv ? [Math.round(vv.width), Math.round(vv.height)] : null,
      dpr: window.devicePixelRatio,
      orient: o,
      standalone: !!(navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches)),
      touch: navigator.maxTouchPoints,
      theme: document.documentElement.getAttribute('data-theme') || 'system',
      scr: screenId(),
      ua: navigator.userAgent.slice(0, 200)
    };
  }

  /* ---------- contrôles automatiques ---------- */
  function checks() {
    var out = [];
    var iw = innerWidth, ih = innerHeight;
    var sw = document.documentElement.scrollWidth;
    if (sw > iw + 1) out.push([document.body, 'page wider than screen ' + sw + '>' + iw]);

    var scr = document.querySelector('.screen:not([hidden])');
    if (!scr) { out.push([document.body, 'no screen visible']); return out; }

    scr.querySelectorAll('.bars, .hdr, .actionbar, .simplebar').forEach(function (b) {
      if (!isVisible(b)) return;
      if (b.scrollWidth > b.clientWidth + 1) out.push([b, 'bar overflows ' + b.scrollWidth + '>' + b.clientWidth]);
      var r = b.getBoundingClientRect();
      if (r.bottom > ih + 1 || r.top < -1 || r.right > iw + 1) out.push([b, 'bar outside screen']);
    });

    scr.querySelectorAll('button').forEach(function (btn) {
      if (!isVisible(btn)) return;
      var r = btn.getBoundingClientRect();
      if (r.right > iw + 1 || r.bottom > ih + 1 || r.left < -1 || r.top < -1) out.push([btn, 'button off screen ' + rect(btn)]);
      // Contenu du bouton qui dépasse le bouton (on ne compte pas la zone de toucher ::after, qui n'est pas dans le DOM)
      var over = Array.prototype.some.call(btn.querySelectorAll('*'), function (k) {
        var kr = k.getBoundingClientRect();
        return kr.width > 0 && (kr.right > r.right + 1 || kr.left < r.left - 1);
      });
      if (over) out.push([btn, 'button content clipped ' + rect(btn)]);
    });

    scr.querySelectorAll('p').forEach(function (p) {
      if (isVisible(p) && p.clientWidth > 0 && p.scrollWidth > p.clientWidth + 1) out.push([p, 'text overflows']);
    });

    var cv = document.getElementById('cv');
    if (isVisible(cv)) {
      var c = cv.getBoundingClientRect();
      var wr = cv.parentElement.getBoundingClientRect();
      if (c.width < 50 || c.height < 50) out.push([cv, 'canvas too small ' + Math.round(c.width) + 'x' + Math.round(c.height)]);
      if (c.right > wr.right + 1 || c.bottom > wr.bottom + 1) out.push([cv, 'canvas outside work area']);
    }
    return out;
  }

  /* ---------- affichage des zones rouges ---------- */
  function paint(list) {
    document.querySelectorAll('.dbg-auto, .dbg-manual').forEach(function (e) {
      e.classList.remove('dbg-auto', 'dbg-manual');
    });
    document.querySelectorAll('.dbg-tag').forEach(function (e) { e.parentNode.removeChild(e); });
    list.forEach(function (p) {
      if (!p.el || !p.el.classList) return;
      p.el.classList.add(p.kind === 'manual' ? 'dbg-manual' : 'dbg-auto');
      var b = p.el.getBoundingClientRect();
      var tag = document.createElement('div');
      tag.className = 'dbg-tag';
      tag.textContent = (p.kind === 'manual' ? 'MARK ' : '') + p.msg;
      tag.style.left = Math.max(0, Math.round(b.left)) + 'px';
      tag.style.top = Math.max(0, Math.round(b.top)) + 'px';
      document.body.appendChild(tag);
    });
    current = list;
    updateDock();
  }

  function runCheck(reason) {
    manual = manual.filter(function (m) { return document.contains(m.el); });
    var auto = checks().map(function (p) { return { el: p[0], msg: p[1], kind: 'auto' }; });
    var man = manual.map(function (m) { return { el: m.el, msg: m.msg, kind: 'manual' }; });
    paint(auto.concat(man));
    var key = auto.map(function (p) { return p.msg; }).join(' | ');
    if (key !== lastFlagKey) {
      lastFlagKey = key;
      add(key ? 'FLAG' : 'OK', key || 'no automatic problem', { why: reason, scr: screenId() });
    }
  }
  function schedule(reason, delay) {
    clearTimeout(checkTimer);
    checkTimer = setTimeout(function () { runCheck(reason); }, delay == null ? 150 : delay);
  }

  /* ---------- état de l'app (lu dans le DOM) ---------- */
  function stateObj() {
    var vis = function (id) { var e = document.getElementById(id); return isVisible(e) ? 1 : 0; };
    var nx = document.getElementById('btnNext');
    return {
      scr: screenId(),
      missCard: vis('missCard'),
      prep: vis('prepOv'),
      save: vis('saveOv'),
      nextDisabled: nx ? nx.getAttribute('aria-disabled') : '-',
      thumbs: document.querySelectorAll('[data-act="thumb"]').length
    };
  }

  function layoutSnap(reason) {
    var firstVis = function (sel) {
      var list = document.querySelectorAll(sel);
      for (var i = 0; i < list.length; i++) if (isVisible(list[i])) return list[i];
      return null;
    };
    var cv = document.getElementById('cv');
    add('LAYOUT', reason, {
      scr: screenId(),
      bar: rect(firstVis('.bars, .hdr, .simplebar')),
      act: rect(firstVis('.actionbar')),
      next: rect(document.getElementById('btnNext')),
      cv: rect(cv),
      cvBitmap: cv ? [cv.width, cv.height] : null,
      missCard: rect(document.getElementById('missCard'))
    });
  }

  function onViewport(reason) {
    add('VIEW', reason, env());
    schedule(reason, 250);
    setTimeout(function () { layoutSnap(reason); }, 500);
  }

  /* ---------- export ---------- */
  function exportText() {
    var head = [
      'PicSplit DEBUG export',
      'created ' + new Date().toString(),
      JSON.stringify(env()),
      'red flags now: ' + (current.length ? current.map(function (p) { return p.kind + ': ' + p.msg; }).join(' | ') : 'none'),
      '---'
    ];
    var lines = log.map(function (r) {
      return '[' + r.t + ' +' + r.s + 's] ' + r.k + ' ' + r.m + (r.d !== undefined ? ' ' + JSON.stringify(r.d) : '');
    });
    return head.concat(lines).join('\n');
  }
  function fileStamp() {
    var d = new Date();
    var p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '_' + p(d.getHours()) + 'h' + p(d.getMinutes());
  }
  function notice(text) {
    var n = document.getElementById('dbgNotice');
    if (n) n.textContent = text;
  }
  function showCopyBox() {
    var ta = document.getElementById('dbgCopy');
    ta.value = exportText();
    ta.hidden = false;
    ta.focus();
    ta.select();
    notice('Press and hold the text, then Copy.');
  }
  function copyLogs() {
    var txt = exportText();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(function () {
        notice('Logs copied.');
      }, function () { showCopyBox(); });
    } else {
      showCopyBox();
    }
  }
  function shareLogs() {
    var txt = exportText();
    var name = 'picsplit-debug_' + fileStamp() + '.txt';
    var file = null;
    try { file = new File([txt], name, { type: 'text/plain' }); } catch (e) { file = null; }
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: name }).then(function () {
        notice('Logs shared.');
      }, function (err) {
        if (err && err.name !== 'AbortError') copyLogs();
      });
    } else {
      copyLogs();
    }
  }

  /* ---------- panneau ---------- */
  var CSS = [
    '.dbg-auto,.dbg-manual{outline:3px solid #E5484D !important;outline-offset:-3px !important;background-color:rgba(229,72,77,.18) !important;color:#E5484D !important}',
    'body.dbg-auto,body.dbg-manual{outline:none !important;background:none !important;color:inherit !important}',
    '.dbg-tag{position:fixed;z-index:2147483400;background:#E5484D;color:#fff;font:700 10px/1.25 -apple-system,system-ui,sans-serif;padding:2px 4px;border-radius:3px;pointer-events:none;max-width:70vw;white-space:normal}',
    '#dbgDock{position:fixed;left:max(4px,env(safe-area-inset-left,0px));top:45%;z-index:2147483500;min-width:44px;height:44px;padding:0 6px;border:0;border-radius:22px;background:rgba(20,20,22,.82);color:#fff;font:700 11px/1 -apple-system,system-ui,sans-serif;cursor:pointer}',
    '#dbgDock.bad{background:#E5484D}',
    '#dbgPanel{position:fixed;left:0;right:0;bottom:0;max-height:72vh;overflow:auto;z-index:2147483600;background:#fff;color:#141416;border-top:1px solid #DCDCE0;padding:12px 12px max(12px,env(safe-area-inset-bottom,0px));box-sizing:border-box;font:13px/1.35 -apple-system,system-ui,sans-serif;box-shadow:0 -8px 24px rgba(0,0,0,.2)}',
    '#dbgPanel[hidden],#dbgCopy[hidden]{display:none}',
    '#dbgPanel .row{display:flex;gap:8px;align-items:center;justify-content:space-between;margin-bottom:8px}',
    '#dbgPanel button{font:600 13px/1 -apple-system,system-ui,sans-serif;padding:10px 12px;border-radius:8px;border:1px solid #C9C9CF;background:#F1F1F3;color:#141416;margin:0 6px 6px 0;min-height:40px}',
    '#dbgPanel button.red{background:#E5484D;border-color:#E5484D;color:#fff}',
    '#dbgPanel textarea{width:100%;box-sizing:border-box;font:13px/1.3 -apple-system,system-ui,sans-serif;border:1px solid #C9C9CF;border-radius:8px;padding:8px;margin-bottom:8px}',
    '#dbgPanel pre{white-space:pre-wrap;word-break:break-word;font:11px/1.35 ui-monospace,Menlo,monospace;background:#F4F4F5;border-radius:8px;padding:8px;max-height:30vh;overflow:auto;margin:0 0 8px}',
    '#dbgNotice{color:#2563EB;font-weight:600;min-height:1em;margin:4px 0}',
    '#dbgCount{color:#5E5E66}'
  ].join('\n');

  var PANEL_HTML =
    '<div class="row"><strong>PicSplit debug</strong><span id="dbgCount"></span>' +
    '<button type="button" data-d="close">Close</button></div>' +
    '<textarea id="dbgNote" rows="2" placeholder="What did you see? (optional, then tap Mark a problem)"></textarea>' +
    '<div>' +
      '<button type="button" class="red" data-d="mark">Mark a problem</button>' +
      '<button type="button" data-d="markScreen">Mark whole screen</button>' +
      '<button type="button" data-d="check">Check now</button>' +
      '<button type="button" data-d="copy">Copy logs</button>' +
      '<button type="button" data-d="share">Share logs</button>' +
      '<button type="button" data-d="clearFlags">Remove my marks</button>' +
      '<button type="button" data-d="clearLogs">Clear logs</button>' +
    '</div>' +
    '<div id="dbgNotice"></div>' +
    '<textarea id="dbgCopy" rows="6" readonly hidden></textarea>' +
    '<pre id="dbgFlags"></pre>' +
    '<pre id="dbgLog"></pre>';

  var dock, panel;

  function updateDock() {
    if (!dock) return;
    if (markMode) { dock.textContent = 'TAP'; dock.classList.add('bad'); return; }
    dock.textContent = current.length ? 'DBG ' + current.length : 'DBG';
    dock.classList.toggle('bad', current.length > 0);
    var c = document.getElementById('dbgCount');
    if (c) c.textContent = log.length + ' lines';
  }

  function renderPanel() {
    if (!panel) return;
    var c = document.getElementById('dbgCount');
    if (c) c.textContent = log.length + ' lines';
    document.getElementById('dbgFlags').textContent = current.length
      ? current.map(function (p) { return (p.kind === 'manual' ? 'MARK ' : 'AUTO ') + p.msg; }).join('\n')
      : 'No red flag now.';
    var tail = log.slice(-80).map(function (r) {
      return r.s + 's ' + r.k + ' ' + r.m + (r.d !== undefined ? ' ' + JSON.stringify(r.d).slice(0, 160) : '');
    });
    document.getElementById('dbgLog').textContent = tail.join('\n') || 'No log yet.';
  }

  function togglePanel() {
    panelOpen = !panelOpen;
    panel.hidden = !panelOpen;
    if (panelOpen) renderPanel();
  }

  function startMark(kind) {
    markMode = kind;
    panelOpen = false;
    panel.hidden = true;
    notice('');
    add('MARK', 'mode ' + kind + ' started', { note: document.getElementById('dbgNote').value || '' });
    dock.textContent = 'TAP';
    dock.classList.add('bad');
  }

  function build() {
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);

    dock = document.createElement('button');
    dock.id = 'dbgDock';
    dock.type = 'button';
    dock.setAttribute('aria-label', 'Debug panel');
    dock.textContent = 'DBG';
    dock.addEventListener('click', function (e) {
      if (markMode) return;
      e.stopPropagation();
      togglePanel();
    });
    document.body.appendChild(dock);

    panel = document.createElement('section');
    panel.id = 'dbgPanel';
    panel.hidden = true;
    panel.innerHTML = PANEL_HTML;
    document.body.appendChild(panel);

    panel.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-d]');
      if (!b) return;
      var a = b.getAttribute('data-d');
      if (a === 'close') togglePanel();
      else if (a === 'mark') startMark('element');
      else if (a === 'markScreen') {
        var scr = document.querySelector('.screen:not([hidden])');
        if (scr) { manual.push({ el: scr, msg: 'screen ' + scr.id + ' · ' + (document.getElementById('dbgNote').value || '') }); add('MARK', 'whole screen marked ' + scr.id, { note: document.getElementById('dbgNote').value || '' }); }
        schedule('mark-screen', 50);
      }
      else if (a === 'check') { runCheck('manual check'); renderPanel(); }
      else if (a === 'copy') copyLogs();
      else if (a === 'share') shareLogs();
      else if (a === 'clearFlags') { manual = []; add('UI', 'my marks removed'); schedule('clear', 50); }
      else if (a === 'clearLogs') { log = []; save(); lastFlagKey = ''; renderPanel(); updateDock(); }
    });

    // Mode « marquer » : le prochain toucher est noté, et ne déclenche pas l'action de l'app.
    document.addEventListener('click', function (e) {
      if (!markMode) return;
      if (e.target.closest && e.target.closest('#dbgPanel, #dbgDock')) return;
      e.preventDefault();
      e.stopPropagation();
      var el = e.target;
      var note = document.getElementById('dbgNote').value || '';
      var msg = note || 'marked';
      manual.push({ el: el, msg: msg });
      add('MARK', 'problem marked: ' + msg, { el: desc(el), r: rect(el), scr: screenId(), env: env() });
      markMode = false;
      updateDock();
      schedule('mark', 50);
    }, true);
  }

  /* ---------- journal automatique ---------- */
  function listen() {
    document.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('#dbgPanel, #dbgDock')) return;
      if (markMode) return;
      var t = e.target.closest ? (e.target.closest('button, canvas, input, a, [data-act], [data-fmt], [data-n]') || e.target) : e.target;
      add('TAP', desc(t), { at: [Math.round(e.clientX), Math.round(e.clientY)], r: rect(t), scr: screenId() });
    }, true);

    ['pointerdown', 'pointerup'].forEach(function (type) {
      document.addEventListener(type, function (e) {
        if (!e.target || e.target.id !== 'cv') return;
        add('CANVAS', type, { at: [Math.round(e.clientX), Math.round(e.clientY)], kind: e.pointerType });
      }, true);
    });

    window.addEventListener('error', function (e) {
      if (e.target && e.target !== window && e.target.tagName) {
        add('RESOURCE', 'failed to load ' + e.target.tagName.toLowerCase() + ' ' + (e.target.src || e.target.href || ''));
        return;
      }
      add('ERROR', (e.message || 'error') + ' @' + String(e.filename || '').split('/').pop() + ':' + e.lineno + ':' + e.colno);
    }, true);

    window.addEventListener('unhandledrejection', function (e) {
      var r = e.reason;
      add('ERROR', 'promise: ' + String((r && (r.stack || r.message)) || r).slice(0, 300));
    });

    ['error', 'warn'].forEach(function (k) {
      var orig = console[k];
      console[k] = function () {
        var parts = Array.prototype.map.call(arguments, function (a) {
          return typeof a === 'string' ? a : (a instanceof Error ? a.message : String(a));
        });
        add('CONSOLE', k + ': ' + parts.join(' ').slice(0, 300));
        return orig.apply(console, arguments);
      };
    });

    window.addEventListener('resize', function () { onViewport('resize'); });
    window.addEventListener('orientationchange', function () { onViewport('orientationchange'); });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', function () { onViewport('visualViewport'); });
    window.addEventListener('pageshow', function (e) { add('LIFE', 'pageshow persisted=' + e.persisted); onViewport('pageshow'); });
    window.addEventListener('pagehide', function () { add('LIFE', 'pagehide'); });
    document.addEventListener('visibilitychange', function () { add('LIFE', 'visibility ' + document.visibilityState); });
  }

  function boot() {
    build();
    listen();
    document.title = 'PicSplit DEBUG';
    add('BOOT', 'debug build started', env());
    try {
      if (navigator.serviceWorker) add('SW', navigator.serviceWorker.controller ? 'page controlled by service worker' : 'page not controlled yet');
    } catch (e) {}
    lastSig = JSON.stringify(stateObj());
    var app = document.getElementById('app');
    new MutationObserver(function () {
      var s = JSON.stringify(stateObj());
      if (s !== lastSig) { add('STATE', s); lastSig = s; }
      schedule('state', 120);
    }).observe(app, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'aria-disabled'] });
    schedule('boot', 400);
    setInterval(function () { runCheck('timer'); }, 1500);
    setTimeout(function () { layoutSnap('boot'); }, 600);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
