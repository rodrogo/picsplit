(() => {
'use strict';

/* ---------- Helpers ---------- */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const MAX_PHOTOS = 4;   // jusqu'à 4 photos (4e vignette après la 3e)
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const ang = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
const normDeg = d => ((((d + 180) % 360) + 360) % 360) - 180;
const pad2 = n => String(n).padStart(2, '0');
const FONT = '600 11px -apple-system, BlinkMacSystemFont, Inter, Roboto, system-ui, sans-serif';

const svgIc = n => `<span class="ic ic-${n}" aria-hidden="true"></span>`;
function paintIcons(root = document) {
  root.querySelectorAll('[data-ic]').forEach(el => { el.innerHTML = svgIc(el.dataset.ic); });
}

/* ---------- Constants and state ---------- */
const FMT = { sq: { r: 1, h: 1080 }, pt: { r: 0.8, h: 1350 } };
const TOOLS = ['fit', 'fill', 'rotate', 'front', 'remove'];
const TOOL_LABEL = { fit: 'Fit', fill: 'Fill', rotate: 'Rotate 90°', front: 'Bring to front', remove: 'Remove' };
const TOOL_FILE = { fit: 'fit', fill: 'fill', rotate: 'rotate', front: 'layers', remove: 'trash' };   // nom du fichier SVG

const S = {
  fmt: 'pt', n: 3, bg: 'white', photos: [], sel: null, grid: false,
  undo: [], redo: [], zTop: 0, nextId: 1, replaceId: null
};
const imgs = new Map();              // id -> image (kept for undo/redo and export)
let exportItems = [];                // { name, blob, url, file }
let screenName = 'home';
let L = null;                        // strip layout in px
const cv = $('#cv'), ctx = cv.getContext('2d'), ws = $('#ws');
const dpr = Math.min(window.devicePixelRatio || 1, 3);
const landMQ = matchMedia('(min-aspect-ratio: 1/1) and (max-height: 479px)');
const isLand = () => landMQ.matches;

/* ---------- Theme ---------- */
function isDark() {
  const a = document.documentElement.getAttribute('data-theme');
  if (a) return a === 'dark';
  return matchMedia('(prefers-color-scheme: dark)').matches;
}
function applyTheme() {
  const dark = isDark();
  $$('.themeBtn').forEach(b => {
    b.innerHTML = svgIc(dark ? 'sun' : 'moon');
    b.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
  });
  document.querySelector('meta[name="theme-color"]').setAttribute('content', dark ? '#0F1218' : '#F4F4F5');
  // Icônes d'outils : version claire ou sombre des SVG
  $$('#tools img').forEach(img => { img.src = `icons/tools/tool-${TOOL_FILE[img.dataset.tool]}${dark ? '-dark' : ''}.svg`; });
}
function toggleTheme() {
  const next = isDark() ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  try { localStorage.setItem('ps.theme', next); } catch (e) {}
  applyTheme(); draw(); renderHome();
}
function pal() {
  return isDark()
    ? { ws: '#0A0D12', veil: 'rgba(10,10,12,.66)', muted: '#95A0B2', accent: '#4C8DFF' }
    : { ws: '#E4E4E7', veil: 'rgba(244,244,245,.72)', muted: '#5E5E66', accent: '#2563EB' };
}

/* ---------- Undo / redo ---------- */
function snapObj() {
  return { bg: S.bg, photos: S.photos.map(p => ({ ...p })) };
}
function pushUndo(before) {
  S.undo.push(before);
  if (S.undo.length > 50) S.undo.shift();
  S.redo = [];
}
function restoreSnap(o) {
  S.bg = o.bg;
  S.photos = o.photos.map(p => ({ ...p }));
  if (S.sel !== null && !S.photos.some(p => p.id === S.sel)) S.sel = null;
  S.zTop = Math.max(S.zTop, ...S.photos.map(p => p.z), 0);
  refresh();
}
function undo() { if (!S.undo.length) return; S.redo.push(snapObj()); restoreSnap(S.undo.pop()); }
function redo() { if (!S.redo.length) return; S.undo.push(snapObj()); restoreSnap(S.redo.pop()); }
function act(fn) {
  const before = snapObj(), j = JSON.stringify(before);
  fn();
  if (JSON.stringify(snapObj()) !== j) pushUndo(before);
  refresh();
}

/* ---------- Photos ---------- */
const selPhoto = () => S.photos.find(p => p.id === S.sel) || null;
const dimsOf = im => ({ w: im.naturalWidth || im.width || 1, h: im.naturalHeight || im.height || 1 });   // image ou canevas
const imgAspect = id => { const im = imgs.get(id); if (!im) return 1; const d = dimsOf(im); return d.w / d.h; };
// Miniature JPEG 120 px, calculée une fois par photo
const thumbCache = new Map();
function thumbOf(id) {
  if (thumbCache.has(id)) return thumbCache.get(id);
  const im = imgs.get(id); let url = '';
  if (im) {
    try {
      const d = dimsOf(im), k = Math.min(1, 120 / Math.max(d.w, d.h));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(d.w * k)); c.height = Math.max(1, Math.round(d.h * k));
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      url = c.toDataURL('image/jpeg', 0.8);
    } catch (e) { url = ''; }
  }
  thumbCache.set(id, url);
  return url;
}

// Copie de travail réduite (2400 px) : édition et export plus rapides, surtout sur iPhone
function workingCopy(img) {
  const w = img.naturalWidth, h = img.naturalHeight;
  const k = Math.min(1, 2400 / Math.max(w, h));
  if (k >= 1) return img;
  try {
    const c = document.createElement('canvas');
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c;
  } catch (e) { return img; }
}
// Décodage avec délai maximum : une photo illisible ne bloque jamais l'app
function decodeOne(file) {
  return new Promise(resolve => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    let done = false;
    const finish = ok => { if (done) return; done = true; clearTimeout(tm); resolve(ok ? img : null); };
    const tm = setTimeout(() => finish(false), 20000);
    img.onload = () => finish(true);
    img.onerror = () => { URL.revokeObjectURL(url); finish(false); };
    img.src = url;
  });
}
// Chargement : chaque photo apparaît tout de suite avec un indicateur pendant sa lecture.
// L'utilisateur peut continuer à travailler ; seul Suivant attend la fin.
const pending = new Set();           // ids des photos en cours de lecture
const isLoading = p => pending.has(p.id);
async function addFiles(files) {
  const list = [...files];
  if (S.replaceId !== null) {
    const id = S.replaceId; S.replaceId = null;
    const file = list[0]; if (!file) return;
    if (!S.photos.find(x => x.id === id)) return;
    pending.add(id); refresh();
    const im = await decodeOne(file);
    pending.delete(id);
    const p = S.photos.find(x => x.id === id);
    if (p) {
      if (im) { imgs.set(id, workingCopy(im)); thumbCache.delete(id); p.missing = false; }
      else p.missing = true;
    }
    refresh();
    return;
  }
  const room = MAX_PHOTOS - S.photos.length;
  const pick = list.slice(0, Math.max(0, room));
  if (!pick.length) return;
  const before = snapObj();
  const W = S.n * FMT[S.fmt].r;
  const items = pick.map(f => {
    const id = S.nextId++;
    S.photos.push({ id, cx: 0, cy: 0, s: W / 2, r: 0, z: ++S.zTop, missing: false });
    pending.add(id);
    return { id, f };
  });
  S.sel = items[items.length - 1].id;   // la dernière photo ajoutée est sélectionnée, au-dessus des autres
  refresh();
  await Promise.all(items.map(async ({ id, f }) => {
    const im = await decodeOne(f);
    pending.delete(id);
    const p = S.photos.find(x => x.id === id);   // absente si retirée pendant la lecture
    if (p) {
      if (im) {
        imgs.set(id, workingCopy(im));
        const a = dimsOf(im).w / dimsOf(im).h;
        p.s = W / (2 * a);   // largeur = la moitié de la bande (1 slide pour 2, 1,5 pour 3, 2,5 pour 5)
      } else p.missing = true;
    }
    refresh();
  }));
  pushUndo(before);
  refresh();
}
function removePhoto(id) {
  S.photos = S.photos.filter(p => p.id !== id);
  imgs.delete(id); thumbCache.delete(id);
  if (S.sel === id) S.sel = null;
}
function toolAct(name) {
  const p = selPhoto();
  if (!p || isLoading(p) || (p.missing && name !== 'remove')) return;
  act(() => {
    const a = imgAspect(p.id), W = S.n * FMT[S.fmt].r;
    const th = p.r * Math.PI / 180, c = Math.abs(Math.cos(th)), sn = Math.abs(Math.sin(th));
    switch (name) {
      case 'fit': {
        // Ajuster : en hauteur, haut et bas touchent la zone et la position horizontale est gardée ;
        // en largeur (bord à bord), on centre comme avant
        const sh = 1 / (sn * a + c), sw = W / (c * a + sn);
        if (sh <= sw) { p.s = sh; p.cy = 0; }
        else { p.s = sw; p.cx = 0; p.cy = 0; }
        break;
      }
      case 'fill': {
        // Remplir : le point central reste où il est, seule la taille change, assez grande pour couvrir la zone
        p.s = Math.max((2 * Math.abs(p.cx) + W) / (c * a + sn), (2 * Math.abs(p.cy) + 1) / (sn * a + c));
        break;
      }
      case 'rotate': p.r = normDeg(p.r + 90); break;
      case 'front': p.z = ++S.zTop; break;
      case 'remove': removePhoto(p.id); break;
    }
  });
}

/* ---------- Layout of the strip (Version 2 formulas) ---------- */
function layout() {
  const land = isLand();
  const wsW = ws.clientWidth, wsH = ws.clientHeight;
  const W = S.n * FMT[S.fmt].r;              // largeur de la bande, en unités de hauteur
  let bx, by, bw, bh;
  if (land) {
    const availW = wsW - 48;
    bh = Math.max(40, Math.min(wsH - 42, availW / W));
    bw = bh * W;
    bx = (wsW - bw) / 2;
    by = 36;
    // Le bouton Grille est en haut à droite : si la bande l'atteint, on descend la bande sous lui
    if (bx + bw > wsW - 96 && by < 56) {
      by = 56;
      bh = Math.max(40, Math.min(wsH - 64, availW / W));
      bw = bh * W;
      bx = (wsW - bw) / 2;
    }
  } else {
    bw = Math.max(40, wsW - 32);
    bh = bw / W;
    const avail = wsH - 36 - 8;
    if (bh > avail) { bh = Math.max(40, avail); bw = bh * W; }
    bx = (wsW - bw) / 2;
    by = 36 + (avail - bh) / 2;
  }
  L = { wsW, wsH, bx, by, bw, bh, P: bh };

  cv.width = Math.round(wsW * dpr);
  cv.height = Math.round(wsH * dpr);
  ws.style.setProperty('--ax', (bx + bw / 2) + 'px');
  ws.style.setProperty('--ay', (by + bh / 2) + 'px');
  ws.style.setProperty('--ny', (by + bh + 12) + 'px');
}

/* ---------- Drawing ---------- */
function drawPhotos(c, ox, oy, Pp, forExport = false) {
  const list = [...S.photos].sort((a, b) => a.z - b.z);
  for (const p of list) {
    const a = imgAspect(p.id);
    const w = p.s * a * Pp, h = p.s * Pp;
    c.save();
    c.translate(ox + p.cx * Pp, oy + p.cy * Pp);
    c.rotate(p.r * Math.PI / 180);
    const im = imgs.get(p.id);
    if (isLoading(p)) {
      if (!forExport) {
        c.fillStyle = 'rgba(37,99,235,.10)';
        c.fillRect(-w / 2, -h / 2, w, h);
        c.fillStyle = '#2563EB';
        c.font = '600 ' + Math.max(12, Math.min(16, Math.min(w, h) * 0.07)) + 'px -apple-system,system-ui,sans-serif';
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText('Loading…', 0, 0);
      }
    } else if (p.missing || !im) {
      if (!forExport) {
        c.fillStyle = 'rgba(245,158,11,.16)';
        c.fillRect(-w / 2, -h / 2, w, h);
        c.setLineDash([8, 6]); c.strokeStyle = '#F59E0B'; c.lineWidth = 2;
        c.strokeRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2);
        c.setLineDash([]);
        // icône d'avertissement au centre
        const s = Math.max(10, Math.min(22, Math.min(w, h) * 0.06));
        c.beginPath();
        c.moveTo(0, -s); c.lineTo(s, s * 0.85); c.lineTo(-s, s * 0.85); c.closePath();
        c.lineWidth = Math.max(2, s * 0.12); c.lineJoin = 'round'; c.stroke();
      }
    } else {
      c.drawImage(im, -w / 2, -h / 2, w, h);
    }
    c.restore();
  }
}
function selGeom(p) {
  const ox = L.bx + L.bw / 2, oy = L.by + L.bh / 2, P = L.P;
  const a = imgAspect(p.id);
  const hw = p.s * a * P / 2, hh = p.s * P / 2;
  const cx = ox + p.cx * P, cy = oy + p.cy * P;
  const th = p.r * Math.PI / 180, cs = Math.cos(th), sn = Math.sin(th);
  const pt = (lx, ly) => ({ x: cx + lx * cs - ly * sn, y: cy + lx * sn + ly * cs });
  return { cx, cy, C: [pt(-hw, -hh), pt(hw, -hh), pt(hw, hh), pt(-hw, hh)] };
}
function drawSelection(c, p, pl) {
  const g = selGeom(p);
  c.beginPath();
  g.C.forEach((q, i) => i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y));
  c.closePath();
  c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 3.5; c.stroke();
  c.strokeStyle = '#FFFFFF'; c.lineWidth = 1.5; c.stroke();
  if (p.missing) return;
  g.C.forEach(q => {
    c.beginPath(); c.arc(q.x, q.y, 6, 0, Math.PI * 2);
    c.fillStyle = '#FFFFFF'; c.fill();
    c.strokeStyle = pl.accent; c.lineWidth = 2; c.stroke();
  });
  c.beginPath(); c.arc(g.cx, g.cy, 12, 0, Math.PI * 2);
  c.fillStyle = pl.accent; c.fill();
  c.strokeStyle = '#FFFFFF'; c.lineWidth = 2; c.stroke();
  c.beginPath(); c.arc(g.cx, g.cy, 3, 0, Math.PI * 2);
  c.fillStyle = '#FFFFFF'; c.fill();
  const label = Math.round(normDeg(p.r)) + '°';
  c.font = FONT;
  const pw = c.measureText(label).width + 12, ph = 18;
  const px = g.cx - pw / 2, py = g.cy + 20;
  c.beginPath();
  if (c.roundRect) c.roundRect(px, py, pw, ph, 6); else c.rect(px, py, pw, ph);
  c.fillStyle = 'rgba(0,0,0,.72)'; c.fill();
  c.fillStyle = '#FFFFFF'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(label, g.cx, py + ph / 2);
}
function strokeSegs(c, segs, dash, passes) {
  c.setLineDash(dash);
  for (const [color, w] of passes) {
    c.strokeStyle = color; c.lineWidth = w;
    c.beginPath();
    for (const [x1, y1, x2, y2] of segs) { c.moveTo(x1, y1); c.lineTo(x2, y2); }
    c.stroke();
  }
  c.setLineDash([]);
}
function draw() {
  if (!L || screenName !== 'editor') return;
  const c = ctx, pl = pal(), { bx, by, bw, bh, P, wsW, wsH } = L;
  const ox = bx + bw / 2, oy = by + bh / 2;
  const n = S.n, slideW = bw / n;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, wsW, wsH);
  c.fillStyle = pl.ws; c.fillRect(0, 0, wsW, wsH);
  drawPhotos(c, ox, oy, P);
  c.fillStyle = pl.veil; c.fillRect(0, 0, wsW, wsH);
  c.save();
  c.beginPath(); c.rect(bx, by, bw, bh); c.clip();
  c.fillStyle = S.bg === 'black' ? '#000000' : '#FFFFFF';
  c.fillRect(bx, by, bw, bh);
  drawPhotos(c, ox, oy, P);
  if (S.grid) {
    const segs = [];
    for (let k = 0; k < n; k++) {
      const x0 = bx + k * slideW;
      for (let j = 1; j <= 2; j++) {
        const x = x0 + slideW * j / 3, y = by + bh * j / 3;
        segs.push([x, by, x, by + bh], [x0, y, x0 + slideW, y]);
      }
    }
    strokeSegs(c, segs, [], [['rgba(0,0,0,.28)', 4], ['rgba(0,0,0,.30)', 2], ['rgba(255,255,255,.78)', 1]]);
  }
  c.restore();
  const cuts = [];
  for (let k = 1; k < n; k++) { const x = bx + k * slideW; cuts.push([x, by, x, by + bh]); }
  strokeSegs(c, cuts, [5, 4], [['rgba(0,0,0,.35)', 4], ['rgba(0,0,0,.70)', 2.4], ['#FFFFFF', 2]]);
  c.strokeStyle = 'rgba(0,0,0,.55)'; c.lineWidth = 1; c.strokeRect(bx - 1, by - 1, bw + 2, bh + 2);
  c.strokeStyle = '#FFFFFF'; c.lineWidth = 1.5; c.strokeRect(bx, by, bw, bh);
  c.font = FONT; c.fillStyle = pl.muted; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  for (let k = 0; k < n; k++) c.fillText(String(k + 1), bx + (k + 0.5) * slideW, by - 8);
  const sp = selPhoto();
  if (sp) drawSelection(c, sp, pl);
  if (snapGuide) {   // ligne bleue sur la ligne accrochée
    c.save();
    c.strokeStyle = pl.accent; c.lineWidth = 2; c.setLineDash([]);
    c.beginPath();
    if (snapGuide.x != null) { c.moveTo(snapGuide.x, by); c.lineTo(snapGuide.x, by + bh); }
    if (snapGuide.y != null) { c.moveTo(bx, snapGuide.y); c.lineTo(bx + bw, snapGuide.y); }
    c.stroke();
    c.restore();
  }
}

/* ---------- Alignement magnétique (phase 3) : bords, centre et lignes de grille, seulement si Grille est activée ---------- */
const SNAP_PX = 6;          // distance d'accrochage, en pixels écran
// Les guides, c'est la grille : pas d'accrochage tant que Grille est désactivée
let snapGuide = null;       // { x, y } : position (pixels) de la ligne bleue affichée pendant l'accrochage
function snapTargets() {
  const { bx, by, bw, bh } = L, n = S.n, slideW = bw / n;
  const xs = [bx, bx + bw, bx + bw / 2], ys = [by, by + bh, by + bh / 2];
  for (let k = 0; k <= n; k++) xs.push(bx + k * slideW);
  for (let k = 0; k < n; k++) for (let j = 1; j <= 2; j++) xs.push(bx + k * slideW + slideW * j / 3);
  for (let j = 1; j <= 2; j++) ys.push(by + bh * j / 3);
  return { xs, ys };
}
function snapMove(p) {
  snapGuide = null;
  if (!S.grid) return;
  const C = selGeom(p).C, xs = C.map(q => q.x), ys = C.map(q => q.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const srcX = [minX, (minX + maxX) / 2, maxX], srcY = [minY, (minY + maxY) / 2, maxY];
  const T = snapTargets();
  let bx = null, by = null;
  for (const s of srcX) for (const t of T.xs) {
    const d = t - s;
    if (Math.abs(d) <= SNAP_PX && (!bx || Math.abs(d) < Math.abs(bx.d))) bx = { d, t };
  }
  for (const s of srcY) for (const t of T.ys) {
    const d = t - s;
    if (Math.abs(d) <= SNAP_PX && (!by || Math.abs(d) < Math.abs(by.d))) by = { d, t };
  }
  if (bx) p.cx += bx.d / L.P;
  if (by) p.cy += by.d / L.P;
  if (bx || by) snapGuide = { x: bx ? bx.t : null, y: by ? by.t : null };
}

/* ---------- Gestures: one finger moves, two fingers zoom and rotate, handle resizes ---------- */
const ptrs = new Map();
let gest = null, startSnap = null, moved = false, startPt = null;
const localPt = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
function hitPhoto(x, y) {
  const u = (x - (L.bx + L.bw / 2)) / L.P, v = (y - (L.by + L.bh / 2)) / L.P;
  for (const p of [...S.photos].sort((a, b) => b.z - a.z)) {
    if (isLoading(p)) continue;
    const a = imgAspect(p.id);
    const dx = u - p.cx, dy = v - p.cy;
    const th = p.r * Math.PI / 180, cs = Math.cos(th), sn = Math.sin(th);
    const lx = dx * cs + dy * sn, ly = -dx * sn + dy * cs;
    if (Math.abs(lx) <= p.s * a / 2 && Math.abs(ly) <= p.s / 2) return p;
  }
  return null;
}
const hitHandle = (p, pt) => selGeom(p).C.some(q => Math.hypot(q.x - pt.x, q.y - pt.y) <= 22);
function snapAngle(d) {
  const x = normDeg(d);
  for (const tgt of [-180, -90, 0, 90, 180]) {
    if (Math.abs(x - tgt) <= 3) { try { navigator.vibrate && navigator.vibrate(4); } catch (e) {} return tgt; }
  }
  return x;
}
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('pointerdown', e => {
  e.preventDefault();
  cv.setPointerCapture(e.pointerId);
  const pt = localPt(e);
  ptrs.set(e.pointerId, pt);
  if (ptrs.size === 1) {
    startSnap = snapObj(); moved = false; startPt = pt; gest = null;
    const sp = selPhoto();
    if (sp && !sp.missing && hitHandle(sp, pt)) {
      const g = selGeom(sp);
      gest = { type: 'resize', p: sp, c: { x: g.cx, y: g.cy }, d0: dist(pt, { x: g.cx, y: g.cy }), s0: sp.s };
    } else {
      const hit = hitPhoto(pt.x, pt.y);
      if (hit) { gest = { type: 'drag', p: hit, ux: hit.cx, uy: hit.cy }; if (S.sel !== hit.id) S.sel = hit.id; }
      else gest = { type: 'bg' };
    }
  } else if (ptrs.size === 2) {
    const [a, b] = [...ptrs.values()];
    let sp = selPhoto();
    if (!sp) { const hit = hitPhoto(a.x, a.y) || hitPhoto(b.x, b.y); if (hit) { S.sel = hit.id; sp = hit; } }
    if (sp && !sp.missing) { moved = true; gest = { type: 'pinch', p: sp, d0: dist(a, b), a0: ang(a, b), s0: sp.s, r0: sp.r }; }
  }
  refresh(false);
});
cv.addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId)) return;
  const prev = ptrs.get(e.pointerId), pt = localPt(e);
  ptrs.set(e.pointerId, pt);
  if (!gest) return;
  if (ptrs.size >= 2 && gest.type === 'pinch') {
    const [a, b] = [...ptrs.values()], p = gest.p;
    p.s = clamp(gest.s0 * dist(a, b) / gest.d0, 0.05, 20);
    p.r = snapAngle(gest.r0 + (ang(a, b) - gest.a0) * 180 / Math.PI);
  } else if (ptrs.size === 1) {
    if (!moved && startPt && dist(pt, startPt) > 10) moved = true;
    const p = gest.p;
    if (gest.type === 'drag' && p) {
      // on suit la position réelle du doigt (gest.ux/uy), puis l'accrochage se pose par-dessus
      gest.ux += (pt.x - prev.x) / L.P; gest.uy += (pt.y - prev.y) / L.P;
      p.cx = gest.ux; p.cy = gest.uy; snapMove(p);
    }
    else if (gest.type === 'resize' && p) { p.s = clamp(gest.s0 * dist(pt, gest.c) / gest.d0, 0.05, 20); }
  }
  draw();
});
function endPtr(e) {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.delete(e.pointerId);
  if (ptrs.size === 0) {
    if (gest && gest.type === 'bg' && !moved) S.sel = null;
    if (startSnap && JSON.stringify(snapObj()) !== JSON.stringify(startSnap)) pushUndo(startSnap);
    gest = null; startSnap = null; snapGuide = null;
    refresh();
  }
}
cv.addEventListener('pointerup', endPtr);
cv.addEventListener('pointercancel', endPtr);

/* ---------- Editor UI ---------- */
function refresh(redraw = true) {
  const hasP = S.photos.length > 0;
  const missing = S.photos.filter(p => p.missing);
  const sel = selPhoto();

  $$('[data-act="undo"]').forEach(b => { b.disabled = !S.undo.length; });
  $$('[data-act="redo"]').forEach(b => { b.disabled = !S.redo.length; });

  // Photos (miniatures) et emplacements vides
  const grp = $('#grpPhotos');
  let h = '';
  S.photos.forEach((p, i) => {
    const im = imgs.get(p.id);
    const on = S.sel === p.id;
    const cls = 'thumb' + (on ? ' sel' : '') + (p.missing ? ' miss' : '');
    h += '<span class="tw">';
    if (isLoading(p)) {
      h += `<div class="${cls} loading" data-act="thumb" data-id="${p.id}" role="button" aria-label="Photo ${i + 1} is loading"><span class="spin" aria-hidden="true"></span><span class="badge">${i + 1}</span>`;
    } else if (p.missing) {
      h += `<div class="${cls}" data-act="thumb" data-id="${p.id}" role="button" aria-label="Photo ${i + 1} is missing"><span class="warnIc">${svgIc('alert')}</span><span class="badge">${i + 1}</span>`;
    } else {
      h += `<div class="${cls}" data-act="thumb" data-id="${p.id}" role="button" aria-label="Photo ${i + 1}"><img src="${im ? thumbOf(p.id) : ''}" alt=""><span class="badge">${i + 1}</span>`;
    }
    h += '</div>';
    h += on ? `<button class="del" data-act="del" data-id="${p.id}" aria-label="Remove photo ${i + 1}"><span class="dx">${svgIc('xb')}</span></button>` : '';
    h += '</span>';
  });
  for (let k = S.photos.length; k < MAX_PHOTOS; k++) {
    h += k === S.photos.length
      ? `<button class="slot add" data-act="add" aria-label="Add a photo">${svgIc('plus')}</button>`
      : '<span class="slot" aria-hidden="true"></span>';
  }
  grp.innerHTML = h;

  // Outils : actifs seulement si une photo est sélectionnée
  if (!$('#tools').children.length) {
    $('#tools').innerHTML = TOOLS.map(name =>
      `<button class="toolBtn" data-act="tool" data-tool="${name}" aria-label="${TOOL_LABEL[name]}" title="${TOOL_LABEL[name]}"><img class="tool-img" data-tool="${name}" alt=""></button>`
    ).join('');
    applyTheme();
  }
  $$('#tools button').forEach(b => {
    const name = b.dataset.tool;
    const off = !sel || isLoading(sel) || (sel.missing && name !== 'remove');
    b.disabled = off;
  });

  $$('.sw').forEach(b => { const on = b.dataset.bg === S.bg; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });

  const g = $('#gridBtn');
  g.hidden = !hasP;
  g.classList.toggle('on', S.grid);
  g.setAttribute('aria-pressed', String(S.grid));
  $('#addBig').hidden = hasP;
  $('#emptyNote').hidden = hasP;

  // Bouton Suivant : grisé avec la raison, la carte d'erreur n'apparaît qu'après un appui
  const loadingN = S.photos.filter(isLoading).length;
  const off = !hasP || missing.length > 0 || loadingN > 0;
  const next = $('#btnNext');
  next.setAttribute('aria-disabled', String(off));
  let reason = '';
  if (!hasP) reason = 'Add a photo to continue';
  else if (loadingN) reason = `Loading photo ${S.photos.indexOf(S.photos.find(isLoading)) + 1}…`;
  else if (missing.length) reason = `Replace photo ${S.photos.indexOf(missing[0]) + 1} to continue`;
  $('#reasonT').textContent = reason;
  $('#reason').hidden = !reason;
  $('#loadOv').hidden = loadingN === 0;

  layout();
  if (redraw) draw();
}

/* ---------- Home ---------- */
function renderHome() {
  $$('[data-fmt]').forEach(b => { const on = b.dataset.fmt === S.fmt; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  $$('[data-n]').forEach(b => { const on = +b.dataset.n === S.n; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  const f = FMT[S.fmt];
  const frame = $('#diagram');
  const inner = { w: frame.clientWidth - 32, h: frame.clientHeight - 32 - 40 };   // place pour les numéros et la légende
  const bandW = Math.max(40, Math.min(inner.w, Math.max(40, inner.h) * S.n * f.r));
  const cellW = bandW / S.n, cellH = cellW / f.r;
  const diag = $('#diag');
  diag.style.setProperty('--bw', bandW + 'px');
  diag.style.setProperty('--ch', cellH + 'px');
  diag.style.setProperty('--cw', cellW + 'px');
  $('#band').innerHTML = Array.from({ length: S.n }, () => '<div class="cell"></div>').join('');
  $('#nums').innerHTML = Array.from({ length: S.n }, (_, i) => `<span>${i + 1}</span>`).join('');
  $('#cap').textContent = `${S.n} slides of 1080 × ${f.h} px`;
}

/* ---------- Preparation and preview ---------- */
const stampStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}_${pad2(d.getHours())}h${pad2(d.getMinutes())}`;
};
async function buildExport() {
  const H = FMT[S.fmt].h, W = S.n * 1080;
  exportItems.forEach(it => URL.revokeObjectURL(it.url));
  exportItems = [];
  const stamp = stampStr();
  $('#prepOv').hidden = false;
  const list = $('#prepList');
  const writeList = (done, cur) => {
    list.innerHTML = Array.from({ length: S.n }, (_, k) => {
      const st = k < done ? 'ok' : (k === cur ? 'cur' : '');
      const mk = st === 'ok' ? svgIc('check') : st === 'cur' ? '<span class="spin"></span>' : '';
      return `<li class="${st}"><span class="mk">${mk}</span><span>PicSplit_${pad2(k + 1)}.jpg</span></li>`;
    }).join('');
    $('#prepBar').style.setProperty('--p', Math.round(done / S.n * 100) + '%');
    $('#prepCnt').textContent = `${Math.min(done, S.n)} / ${S.n}`;
    $('#prepPct').textContent = Math.round(done / S.n * 100) + ' %';
  };
  writeList(0, 0);
  for (let i = 0; i < S.n; i++) {
    writeList(i, i);
    await new Promise(r => setTimeout(r, 0));
    const tile = document.createElement('canvas');
    tile.width = 1080; tile.height = H;
    const tc = tile.getContext('2d');
    tc.fillStyle = S.bg === 'black' ? '#000000' : '#FFFFFF';
    tc.fillRect(0, 0, 1080, H);
    drawPhotos(tc, W / 2 - i * 1080, H / 2, H, true);   // la grille n'est jamais exportée
    const blob = await new Promise((res, rej) => tile.toBlob(b => b ? res(b) : rej(new Error('blob')), 'image/jpeg', 0.92));
    const name = `PicSplit_${stamp}_${pad2(i + 1)}.jpg`;
    exportItems.push({ name, blob, url: URL.createObjectURL(blob), file: new File([blob], name, { type: 'image/jpeg' }) });
  }
  writeList(S.n, -1);
  $('#prepOv').hidden = true;
}
function openPreview() {
  const tr = $('#track');
  tr.innerHTML = exportItems.map(it => `<div class="slide"><img src="${it.url}" alt="${it.name}"></div>`).join('');
  $('#dots').innerHTML = exportItems.map(() => '<i></i>').join('');
  pvIndex(0);
  setSaveUI();
  go('preview');
  resetPreviewToFirst();
}
// Toujours la première tranche à l'ouverture du Preview. Le défilement est remis à 0 après affichage,
// le temps que la mise en page soit faite (mobile : le snap peut ramener l'ancienne position).
function resetPreviewToFirst() {
  const tr = $('#track');
  const to0 = () => { tr.scrollLeft = 0; pvIndex(0); };
  tr.style.scrollSnapType = 'none';
  sizeTrack(0);
  to0();
  requestAnimationFrame(() => {
    to0();
    requestAnimationFrame(() => {
      to0();
      tr.style.scrollSnapType = '';
      setTimeout(to0, 120);
    });
  });
}
// Paysage : la tranche garde son format réel (1080 × hauteur de l'export), à la hauteur de la zone.
function sizeTrack(keepIndex) {
  const tr = $('#track');
  if (!tr || !tr.children.length) return;
  const win = $('#pvWin');
  if (!isLand()) { win.style.removeProperty('--sw'); win.style.removeProperty('--sh'); return; }
  const idx = keepIndex !== undefined ? keepIndex : Math.round(tr.scrollLeft / Math.max(1, tr.children[0].offsetWidth));
  const st = $('#stage'), dh = $('#dots').offsetHeight;
  const r = 1080 / FMT[S.fmt].h;
  const availH = st.clientHeight - dh - 8, availW = st.clientWidth - 24;
  const h = Math.max(40, Math.floor(Math.min(availH, availW / r)));
  win.style.setProperty('--sh', h + 'px');
  win.style.setProperty('--sw', Math.round(h * r) + 'px');
  tr.scrollLeft = idx * tr.children[0].offsetWidth;
}
function pvIndex(i) {
  $('#pvCount').textContent = `${i + 1} / ${exportItems.length}`;
  $$('#dots i').forEach((d, k) => d.classList.toggle('on', k === i));
}
$('#track').addEventListener('scroll', () => {
  const tr = $('#track'), first = tr.querySelector('.slide');
  const step = Math.max(1, first ? first.offsetWidth : tr.clientWidth);
  pvIndex(clamp(Math.round(tr.scrollLeft / step), 0, Math.max(0, exportItems.length - 1)));
}, { passive: true });

let saveState = null;   // null | 'cancel'
const MSG = {
  missing: () => { const m = S.photos.findIndex(p => p.missing) + 1; return { icon: 'alert', cls: 'warn', t: `Photo ${m} is missing`, b: 'It may have been moved or deleted. Replace it to continue.', act: 'replaceMissing', label: 'Replace photo', ic: 'image', dis: false }; },
  cancel: () => ({ icon: 'info', cls: 'info', t: 'Saving was cancelled', b: 'Nothing was saved. Tap Try again to save your images.', act: 'save', label: 'Try again', ic: 'refresh', dis: false })
};
function openMsg(kind) {
  const M = MSG[kind](); const ov = $('#msgOv');
  $('#msgIc').className = 'msgIc ' + M.cls; $('#msgIc').innerHTML = svgIc(M.icon);
  $('#msgT').textContent = M.t; $('#msgB').textContent = M.b;
  const b = $('#msgBtn'); b.dataset.act = M.act; b.disabled = M.dis;
  b.innerHTML = M.label + (M.ic ? ' ' + svgIc(M.ic) : '');
  ov.hidden = false;
}
function closeMsg() { $('#msgOv').hidden = true; }
function setSaveUI() {
  const b = $('#btnSave');
  if (saveState === 'cancel') b.innerHTML = svgIc('refresh') + ' Try again';
  else b.innerHTML = svgIc('download') + ` Save ${S.n} images`;
  b.disabled = !exportItems.length;
  if (saveState === 'cancel') openMsg('cancel');
}
// Enregistrer : téléchargement de chaque image, une après l'autre (1,2 s d'écart).
function saveNow() {
  if (!exportItems.length) return;
  closeMsg();
  saveState = null; setSaveUI();
  saveAll();
}
function saveAll() {
  let i = 0;
  const next = () => {
    if (i >= exportItems.length) { saveState = null; go('done'); return; }
    const it = exportItems[i++];
    const a = document.createElement('a');
    a.href = it.url; a.download = it.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(next, 1200);
  };
  try { next(); } catch (e) { saveState = 'cancel'; setSaveUI(); }
}

/* ---------- Done ---------- */
function renderDone() {
  $('#doneTitle').textContent = `${S.n} images saved`;
  $('#doneText').innerHTML = `Your images are saved on your phone. Post them on Instagram in order, <b>1 → ${S.n}</b>, so the image flows across.`;
  const frame = $('#tilesFrame');
  const f = FMT[S.fmt];
  const fw = frame.clientWidth - 32, fh = frame.clientHeight - 32;
  let w = (fw - (S.n - 1) * 6) / S.n;
  w = Math.max(20, Math.min(w, fh * f.r));
  const h = w / f.r;
  const tiles = $('#tiles');
  tiles.style.setProperty('--tw', Math.floor(w) + 'px');
  tiles.style.setProperty('--th', Math.floor(h) + 'px');
  tiles.innerHTML = exportItems.map(it => `<img src="${it.url}" alt="">`).join('');
}

/* ---------- Navigation ---------- */
const SCREENS = ['home', 'editor', 'preview', 'done'];
function go(name) {
  screenName = name;
  SCREENS.forEach(n => { $('#' + n).hidden = n !== name; });
  if (name === 'home') renderHome();
  if (name === 'editor') { refresh(); }
  if (name === 'done') renderDone();
}

/* ---------- Events ---------- */
document.addEventListener('click', e => {
  const fb = e.target.closest('[data-fmt]');
  if (fb) { S.fmt = fb.dataset.fmt; renderHome(); return; }
  const nb = e.target.closest('[data-n]');
  if (nb) { S.n = +nb.dataset.n; renderHome(); return; }
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const act_ = b.dataset.act;
  if (act_ === 'theme') { toggleTheme(); return; }
  if (b.disabled && act_ !== 'next') return;
  switch (act_) {
    case 'start': go('editor'); break;
    case 'toHome': go('home'); break;
    case 'toEditor': saveState = null; go('editor'); break;
    case 'closeMsg': closeMsg(); break;
    case 'next': {
      if (!S.photos.length || S.photos.some(isLoading)) return;
      if (S.photos.some(p => p.missing)) { openMsg('missing'); return; }
      buildExport().then(() => openPreview()).catch(() => { $('#prepOv').hidden = true; refresh(); });
      break;
    }
    case 'replaceMissing': {
      closeMsg();
      const m = S.photos.find(p => p.missing);
      if (m) { S.replaceId = m.id; $('#file').click(); }
      break;
    }
    case 'save': saveNow(); break;
    case 'undo': undo(); break;
    case 'redo': redo(); break;
    case 'grid': S.grid = !S.grid; refresh(); break;
    case 'add': S.replaceId = null; $('#file').click(); break;
    case 'thumb': {
      const id = +b.dataset.id;
      S.sel = S.sel === id ? null : id;
      refresh();
      break;
    }
    case 'del': act(() => removePhoto(+b.dataset.id)); break;
    case 'bg': act(() => { S.bg = b.dataset.bg; }); break;
    case 'tool': toolAct(b.dataset.tool); break;
    case 'newSplit':
      S.photos = []; S.sel = null; S.bg = 'white'; S.grid = false; S.undo = []; S.redo = [];
      imgs.clear(); exportItems.forEach(it => URL.revokeObjectURL(it.url)); exportItems = [];
      saveState = null; go('home');
      break;
    case 'editAgain': saveState = null; go('editor'); break;
  }
});
$('#file').addEventListener('change', e => { addFiles(e.target.files); e.target.value = ''; });

// Rotation et redimensionnement : pas de rechargement, pas de verrouillage. On recalcule et on redessine.
function relayout() {
  if (screenName === 'editor') { layout(); draw(); }
  if (screenName === 'home') renderHome();
  if (screenName === 'done') renderDone();
  if (screenName === 'preview') sizeTrack();
}
new ResizeObserver(relayout).observe($('#app'));
landMQ.addEventListener('change', relayout);
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { applyTheme(); draw(); });

/* ---------- Start ---------- */
try {
  const saved = localStorage.getItem('ps.theme');
  if (saved === 'light' || saved === 'dark') document.documentElement.setAttribute('data-theme', saved);
} catch (e) {}
paintIcons();
applyTheme();
go('home');
if (window.picsplitReady) window.picsplitReady();   // l'app est prête : l'écran de démarrage s'efface
if (document.fonts) document.fonts.ready.then(() => { if (screenName === 'editor') draw(); });

// Hors ligne : service worker
if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
})();