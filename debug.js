// DIAGNOSTIC TEMPORAIRE : affiche les infos d'écran en haut de l'app.
// Pour le retirer : supprimer la ligne <script src="debug.js"> dans index.html.
(function () {
  var log = [];
  var panel = document.createElement('div');
  panel.id = 'dbg';
  panel.setAttribute('style',
    'position:fixed;top:0;left:0;z-index:99999;pointer-events:none;' +
    'font:10px/1.35 monospace;color:#7CFF7C;background:rgba(0,0,0,.72);' +
    'padding:3px 5px;white-space:pre;max-width:70vw;overflow:hidden;');
  function ts() {
    var d = new Date();
    return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) + ':' + ('0' + d.getSeconds()).slice(-2);
  }
  function add(msg) {
    log.push(ts() + ' ' + msg);
    if (log.length > 12) log.shift();
    render();
  }
  function safe(fn) { try { return fn(); } catch (e) { return 'err'; } }
  function probeSafe() {
    var p = document.createElement('div');
    p.style.cssText = 'position:fixed;visibility:hidden;padding:' +
      'env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) ' +
      'env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
    document.body.appendChild(p);
    var c = getComputedStyle(p);
    var out = [c.paddingTop, c.paddingRight, c.paddingBottom, c.paddingLeft].map(function (v) { return parseInt(v, 10) || 0; });
    p.remove();
    return 't' + out[0] + ' r' + out[1] + ' b' + out[2] + ' l' + out[3];
  }
  function visibleScreen() {
    var el = document.querySelector('section.screen:not([hidden])');
    return el ? el.id : '?';
  }
  function render() {
    var de = document.documentElement;
    var ua = navigator.userAgent;
    var chromeV = (ua.match(/Chrome\/([\d.]+)/) || [])[1] || '?';
    var lines = [
      'T ' + ts() + '  ecran=' + visibleScreen(),
      'win ' + innerWidth + 'x' + innerHeight + '  dpr ' + devicePixelRatio,
      'vv ' + (visualViewport ? Math.round(visualViewport.width) + 'x' + Math.round(visualViewport.height) : '-') +
        '  scr ' + window.screen.width + 'x' + window.screen.height,
      'o=' + de.getAttribute('data-o') + ' lh=' + de.getAttribute('data-lh') + ' ph=' + de.getAttribute('data-ph'),
      'orient ' + safe(function () { return window.screen.orientation.type + ' ' + window.screen.orientation.angle; }) + '  win.orient ' + window.orientation,
      'safe ' + safe(probeSafe),
      'standalone ' + safe(function () { return matchMedia('(display-mode: standalone)').matches; }) +
        '  sw ' + (navigator.serviceWorker && navigator.serviceWorker.controller ? 'oui' : 'non') +
        '  chrome ' + chromeV,
      'boutons ajout: ' + safe(function () { var b = document.querySelector('[data-act="add"]'); return b ? (b.disabled ? 'desactive' : 'actif') : '?'; }) +
        '  fichiers photo: ' + safe(function () { return document.querySelectorAll('#file').length; }),
      '--- evenements ---'
    ].concat(log.slice(-8));
    panel.textContent = lines.join('\n');
  }
  function start() {
    document.body.appendChild(panel);
    add('demarrage');
    render();
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);

  addEventListener('resize', function () { add('resize ' + innerWidth + 'x' + innerHeight); });
  addEventListener('orientationchange', function () { add('orientationchange'); });
  if (visualViewport) visualViewport.addEventListener('resize', function () { add('vv resize ' + Math.round(visualViewport.width) + 'x' + Math.round(visualViewport.height)); });
  if (window.screen.orientation) window.screen.orientation.addEventListener('change', function () { add('screen.orientation ' + window.screen.orientation.type); });
  addEventListener('error', function (e) { add('ERREUR ' + (e.message || e.error)); });
  addEventListener('unhandledrejection', function (e) { add('PROMESSE ' + (e.reason && (e.reason.message || e.reason))); });
  setInterval(render, 500);

  // Trace de l'import de photos (addFiles est une fonction globale définie dans index.html)
  var tryWrap = setInterval(function () {
    if (typeof window.addFiles === 'function' && !window.addFiles.__dbg) {
      var orig = window.addFiles;
      var wrapped = async function (files) {
        add('import debut (' + (files && files.length) + ' fichier(s))');
        var t0 = Date.now();
        try { var r = await orig.apply(this, arguments); add('import fin ' + (Date.now() - t0) + ' ms'); return r; }
        catch (e) { add('import ERREUR ' + (e && e.message)); throw e; }
      };
      wrapped.__dbg = true;
      window.addFiles = wrapped;
      clearInterval(tryWrap);
    }
  }, 100);
})();
