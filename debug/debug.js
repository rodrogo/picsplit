// DIAGNOSTIC TEMPORAIRE (version test uniquement). Enregistre chaque image de l'écran et les événements,
// puis permet de télécharger un fichier CSV. À retirer avant toute publication.
(function () {
  var MAX = 6000;
  var HEAD = ['t_ms','source','win_w','win_h','vv_w','vv_h','vv_top','scr_w','scr_h','orient_type','orient_angle',
    'window_orientation','data_o','data_lh','data_ph','mq_landscape','screen_id','ws_w','ws_h','canvas_x','canvas_y','canvas_w','canvas_h',
    'left_x','left_y','left_w','left_h','right_x','right_y','right_w','right_h','bottom_x','bottom_y','bottom_w','bottom_h',
    'topbar_x','topbar_y','topbar_w','topbar_h','start_x','start_y','start_w','start_h','fmt_x','fmt_y','fmt_w','fmt_h',
    'doc_w','doc_h','dpr','photos','undo_count','lang_or_theme',
    'scroll_y','vv_pagetop','panel_h','cv_buf_w','cv_buf_h','band_y','band_h','ws_h_layout',
    'ws_top_screen','ws_bot_screen','band_top_screen','band_bot_screen','band_off_screen'];
  var rows = [], lastKey = '', t0 = performance.now();
  var misCount = 0, misSince = 0, misOn = false;
  var cOn = false, cCount = 0, cOff = 0, cSince = 0;
  var SKEY = 'picsplit.diag.v2';
  try { var sv = sessionStorage.getItem(SKEY); if (sv) rows = JSON.parse(sv).slice(-MAX); } catch (e) {}

  function now() { return Math.round(performance.now() - t0); }
  function q(s) { return document.querySelector(s); }
  function rect(el) {
    if (!el) return ['', '', '', ''];
    var b = el.getBoundingClientRect();
    if (!b.width && !b.height) return ['0', '0', '0', '0'];
    return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)];
  }
  function vis() { var e = q('section.screen:not([hidden])'); return e ? e.id.replace('s-', '') : '?'; }
  function csvCell(v) { var s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }

  function getL() { try { return (typeof window.picsplitGetL === 'function') ? window.picsplitGetL() : null; } catch (e) { return null; } }
  function panelH() { var p = document.getElementById('dbg'); return p ? p.offsetHeight : 0; }
  // Écart vertical de la bande à l'écran : positif = bande plus basse que le centre, négatif = plus haute
  function bandOffNow() {
    var lay = getL(), wsEl = q('#ws');
    if (!lay || !wsEl) return null;
    var wr = wsEl.getBoundingClientRect(), top = wr.top + lay.by, bot = top + lay.bh;
    return Math.round(top - (innerHeight - bot));
  }
  function extra() {
    var lay = getL(), wsEl = q('#ws'), cvEl = q('#cv'), vv = window.visualViewport;
    var wr = wsEl ? wsEl.getBoundingClientRect() : null;
    var bandTop = '', bandBot = '', off = '';
    if (lay && wr) {
      bandTop = Math.round(wr.top + lay.by); bandBot = Math.round(wr.top + lay.by + lay.bh);
      off = bandOffNow();
    }
    return [scrollY, vv ? Math.round(vv.pageTop) : '', panelH(),
      cvEl ? cvEl.width : '', cvEl ? cvEl.height : '',
      lay ? Math.round(lay.by) : '', lay ? Math.round(lay.bh) : '', lay ? Math.round(lay.wsH) : '',
      wr ? Math.round(wr.top) : '', wr ? Math.round(wr.bottom) : '', bandTop, bandBot, off];
  }

  // Valeurs de l'écran, dans l'ordre de HEAD (sans t_ms ni source)
  function values() {
    var de = document.documentElement, vv = window.visualViewport, so = screen.orientation;
    var ws = q('#ws'), cv = q('#cv');
    var parts = [
      innerWidth, innerHeight,
      vv ? Math.round(vv.width) : '', vv ? Math.round(vv.height) : '', vv ? Math.round(vv.offsetTop) : '',
      screen.width, screen.height,
      so ? so.type : '', so ? so.angle : '', window.orientation == null ? '' : window.orientation,
      de.getAttribute('data-o'), de.getAttribute('data-lh'), de.getAttribute('data-ph'),
      matchMedia('(orientation: landscape)').matches ? 1 : 0,
      vis(),
      ws ? ws.clientWidth : '', ws ? ws.clientHeight : ''
    ];
    parts = parts.concat(rect(cv), rect(q('.leftcol')), rect(q('.rightcol')), rect(q('.bottom')),
      rect(q('.topbar')), rect(q('.hright .btn-main')), rect(q('#fSeg')));
    parts.push(de.scrollWidth, de.scrollHeight, window.devicePixelRatio,
      document.querySelectorAll('.thumb img').length, '', '');
    return parts.concat(extra());
  }

  function push(src, force) {
    var v = values();
    var key = v.join('|');
    if (!force && key === lastKey) return;
    lastKey = key;
    var row = [now(), src].concat(v);
    rows.push(row);
    if (rows.length > MAX) rows.shift();
    try { sessionStorage.setItem(SKEY, JSON.stringify(rows)); } catch (e) {}
    render();
  }
  function ev(src) {
    push(src, true);
    [100, 300, 700, 1500].forEach(function (ms) { setTimeout(function () { push(src + '+' + ms, true); }, ms); });
  }

  // Panneau : petit texte, dernières lignes, et deux boutons
  var panel = document.createElement('div');
  panel.id = 'dbg';
  panel.setAttribute('style', 'position:fixed;left:0;top:0;right:0;z-index:99999;pointer-events:none;' +
    'font:6.5px/1.25 monospace;color:#7CFF7C;background:rgba(0,0,0,.8);padding:2px 3px;max-height:42vh;overflow:hidden;');
  var bar = document.createElement('div'); bar.setAttribute('style', 'pointer-events:auto;margin-bottom:2px;');
  var bDl = document.createElement('button'), bCp = document.createElement('button'), bMk = document.createElement('button');
  bDl.textContent = 'TÉLÉCHARGER LOG (CSV)'; bCp.textContent = 'COPIER'; bMk.textContent = 'MARQUE (problème)';
  var btnStyle = 'font:8px monospace;color:#000;background:#7CFF7C;border:0;padding:3px 5px;margin-right:4px;';
  bDl.setAttribute('style', btnStyle); bCp.setAttribute('style', btnStyle); bMk.setAttribute('style', btnStyle.replace('#7CFF7C','#FFD84D'));
  var bH = document.createElement('button'); bH.textContent = 'MASQUER'; bH.setAttribute('style', btnStyle.replace('#7CFF7C', '#CCCCCC'));
  var alarm = document.createElement('span'); alarm.setAttribute('style', 'font:8px monospace;color:#FFF;font-weight:bold;margin-left:4px;');
  var msg = document.createElement('span'); msg.setAttribute('style', 'font:7px monospace;color:#FFD84D;');
  var cnt = document.createElement('span'); cnt.setAttribute('style', 'font:7px monospace;color:#AFA;margin-left:4px;');
  bar.appendChild(bDl); bar.appendChild(bCp); bar.appendChild(bMk); bar.appendChild(bH); bar.appendChild(alarm); bar.appendChild(msg); bar.appendChild(cnt);
  var pre = document.createElement('div');
  panel.appendChild(bar); panel.appendChild(pre);

  function render() {
    cnt.textContent = rows.length + ' lignes · orientation : ' + misCount + ' · centrage : ' + cCount;
    pre.textContent = rows.slice(-14).map(function (r) {
      return r[0] + ' ' + r[1] + ' w' + r[2] + 'x' + r[3] + ' ' + r[9] + ' o' + r[12] + '/' + r[13] + ' ' + r[16] + ' L' + r[23] + ',' + r[24] + ' ' + r[25] + 'x' + r[26];
    }).join('\n');
  }
  function csv() {
    var lines = [HEAD.join(',')];
    rows.forEach(function (r) { lines.push(r.map(csvCell).join(',')); });
    return lines.join('\n') + '\n';
  }
  function fileName() {
    var d = new Date(), p = function (n) { return ('0' + n).slice(-2); };
    return 'picsplit-log_' + d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '_' + p(d.getHours()) + 'h' + p(d.getMinutes()) + 'm' + p(d.getSeconds()) + 's.csv';
  }
  bDl.addEventListener('click', function () {
    push('bouton-telecharger', true);
    try {
      var blob = new Blob([csv()], { type: 'text/csv' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = fileName();
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      msg.textContent = ' fichier ' + fileName() + ' lancé';
    } catch (e) { msg.textContent = ' téléchargement impossible, utilise COPIER'; }
  });
  bCp.addEventListener('click', function () {
    push('bouton-copier', true);
    var text = csv();
    var fb = function () {
      var ta = document.createElement('textarea'); ta.value = text;
      ta.style.cssText = 'position:fixed;left:0;top:0;width:90vw;height:40vh;font:6px monospace;z-index:999999;';
      document.body.appendChild(ta); ta.focus(); ta.select();
      msg.textContent = ' copie manuelle : sélectionne le texte';
    };
    try { navigator.clipboard.writeText(text).then(function () { msg.textContent = ' copié'; }, fb); } catch (e) { fb(); }
  });

  bMk.addEventListener('click', function () {
    push('MARQUE-PROBLEME', true);
    msg.textContent = ' marque ajoutée à ' + now() + ' ms';
  });
  bH.addEventListener('click', function () {
    var cache = pre.style.display === 'none';
    pre.style.display = cache ? '' : 'none';
    bH.textContent = cache ? 'MASQUER' : 'AFFICHER';
  });

  // Vérifie en continu : (1) la mise en page correspond au sens réel du téléphone,
  // (2) en paysage, dans l'éditeur, la bande est centrée dans la zone visible. Plus de 300 ms = alerte.
  function refreshAlarm() {
    var parts = [];
    if (misOn) parts.push('MISE EN PAGE FAUSSE');
    if (cOn) parts.push('BANDE PAS CENTRÉE (' + (cOff > 0 ? 'trop basse' : 'trop haute') + ' de ' + Math.abs(cOff) + ' px)');
    var bad = parts.length > 0;
    panel.style.background = bad ? 'rgba(170,0,0,.92)' : 'rgba(0,0,0,.8)';
    alarm.textContent = bad ? ' ⚠ ' + parts.join(' + ') : '';
  }
  function orientCheck() {
    var wantL = (typeof window.picsplitLandNow === 'function') ? window.picsplitLandNow() : (innerWidth >= 560 && matchMedia('(orientation: landscape)').matches);
    var isL = document.documentElement.getAttribute('data-o') === 'l';
    var imp = (typeof window.picsplitImpossible === 'function') ? window.picsplitImpossible() : false;
    var t = now();
    if (wantL === isL && !imp) {
      if (misOn) { misOn = false; push('ACCORD-retabli apres ' + (t - misSince) + ' ms', true); refreshAlarm(); }
      misSince = 0;
      return;
    }
    if (!misSince) misSince = t;
    if (!misOn && t - misSince >= 300) {
      misOn = true; misCount++;
      push(imp ? ('FENETRE-IMPOSSIBLE ' + innerWidth + 'x' + innerHeight + ' ecran ' + screen.width + 'x' + screen.height) : 'DESACCORD-orientation', true);
      refreshAlarm();
    }
  }
  function centreCheck() {
    var land = document.documentElement.getAttribute('data-o') === 'l';
    var off = (land && vis() === 'editor') ? bandOffNow() : null;
    var bad = off !== null && Math.abs(off) > 20, t = now();
    if (!bad) {
      cSince = 0;
      if (cOn) { cOn = false; push('CENTRAGE-retabli', true); refreshAlarm(); }
      return;
    }
    if (!cSince) cSince = t;
    cOff = off;
    if (!cOn && t - cSince >= 300) {
      cOn = true; cCount++;
      push('DESACCORD-centrage off=' + off, true);
      refreshAlarm();
    } else if (cOn) {
      refreshAlarm();
    }
  }

  function start() { document.body.appendChild(panel); push('demarrage', true); loop(); }
  function loop() { push('image', false); orientCheck(); centreCheck(); requestAnimationFrame(loop); }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);

  addEventListener('resize', function () { ev('resize'); });
  addEventListener('orientationchange', function () { ev('orientationchange'); });
  addEventListener('pageshow', function () { ev('pageshow'); });
  addEventListener('visibilitychange', function () { ev('visibility:' + document.visibilityState); });
  if (window.visualViewport) visualViewport.addEventListener('resize', function () { ev('vv.resize'); });
  if (screen.orientation) screen.orientation.addEventListener('change', function () { ev('screen.orientation'); });
  document.addEventListener('change', function (e) { if (e.target && e.target.id === 'file') ev('fichiers:' + (e.target.files ? e.target.files.length : 0)); });
  addEventListener('error', function (e) { ev('ERREUR:' + (e.message || '')); });
  addEventListener('unhandledrejection', function (e) { ev('PROMESSE:' + (e.reason && (e.reason.message || e.reason))); });
})();
