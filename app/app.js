// =====================================================================
//  Captionation Studio · lógica de la interfaz
//  Versión de escritorio del panel Captionation (Premiere / After Effects),
//  sin Adobe: abre un video, lo transcribe con whisper.cpp en local y exporta
//  los subtítulos animados con fondo transparente.
// =====================================================================
(function () {
  'use strict';
  const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process'), https = require('https');
  const { ipcRenderer, webUtils } = require('electron');
  const { pathToFileURL } = require('url');
  const R = window.CapRender;
  const $ = (id) => document.getElementById(id);

  // ---------- estado ----------
  const NUMS = ['estilo', 'esc', 'retraso', 'vel', 'tam', 'posX', 'posY', 'cpl', 'track2', 'bordeW', 'kar', 'cajaM', 'cajaR', 'glowI', 'glowR', 'sombra', 'fOp', 'fMargen', 'fRed', 'junta'];
  const COLS = ['colReg', 'colBold', 'colBorde', 'colAct', 'colCaja', 'fColor'];
  const STYLE_IDS = NUMS.concat(COLS, ['fontReg', 'fontBold']);
  const CARDS = {
    clasico: { dis: 1, kar: 0, esc: 100, cpl: 18, fontReg: 'SegoeUI', fontBold: 'SegoeUI-Bold', caps: false },
    tipo:    { dis: 3, kar: 0, esc: 200, cpl: 26, fontReg: 'SegoeUI', fontBold: 'SegoeUI-Bold', caps: false },
    karaoke: { dis: 1, kar: 1, esc: 100, cpl: 16, fontReg: 'SegoeUI-Bold', fontBold: 'SegoeUIBlack', caps: true, track2: -20 },
    recorte: { dis: 4, kar: 0, esc: 120, cpl: 18, fontReg: 'SegoeUI-Bold', fontBold: 'SegoeUI-BoldItalic', caps: false, estilo: 3, sombra: 0 }
  };
  var anims = [], animSel = null, animT = null, drawAn = null, drawAnims = null; // animaciones del video
  let subs = [];               // { start: ms, end: ms, tokens: [{ w, b }], wordStarts?: [s] }
  let media = null;            // { path, hasVideo, W, H, fps, fpsStr, dur }
  let pvFmt = 'v', selIndex = -1, vT = 0;
  let dis = 1, align = 2, card = 'clasico';
  let palette = ['#ffffff', '#000000', '#ffd400', '#0a5cff'];
  let activeColor = 'colBold';
  let fontList = [];
  let exporting = false;
  let INFO = { ffmpeg: '', version: '1.0.0' };
  const vid = $('vid'), cv = $('pv');

  function status(msg, kind) { const s = $('status'); s.textContent = msg; s.className = kind || ''; }

  // ---------- versión y aviso de actualizaciones ----------
  const SITE = 'https://manuelcasten.github.io/';
  const verNum = (v) => String(v).split('.').map((n) => parseInt(n, 10) || 0);
  function newer(a, b) { const x = verNum(a), y = verNum(b); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; }
  function getJson(url) {
    return new Promise((res, rej) => {
      https.get(url, { headers: { 'Cache-Control': 'no-cache' } }, (r) => {
        let d = ''; r.setEncoding('utf8'); r.on('data', (c) => { d += c; });
        r.on('end', () => { try { res(JSON.parse(d.replace(/^\uFEFF/, ''))); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
  }
  const openUrl = (u) => ipcRenderer.invoke('open-external', u);
  $('siteLink').onclick = (e) => { e.preventDefault(); openUrl(SITE); };

  // ---------- ajustes ----------
  const UI_IDS = ['rule', 'ruleN', 'ruleList', 'wModel', 'wLang', 'wMax', 'wPrompt'];
  function collectStyle() {
    const s = { dis, align, card, caps: $('caps').checked, safeZone: $('safeZone').checked };
    STYLE_IDS.forEach((k) => { s[k] = $(k).value; });
    return s;
  }
  // estilo numérico para el motor de render
  function curStyle() {
    const s = { dis: dis === 2 ? 3 : dis, align, caps: $('caps').checked, safeZone: $('safeZone').checked };
    NUMS.forEach((k) => { s[k] = +$(k).value || 0; });
    COLS.forEach((k) => { s[k] = $(k).value; });
    return s;
  }
  function applyStyle(s) {
    if (!s) return;
    STYLE_IDS.forEach((k) => { if (s[k] !== undefined && $(k)) $(k).value = s[k]; });
    if (s.caps !== undefined) $('caps').checked = !!s.caps;
    if (s.safeZone !== undefined) $('safeZone').checked = !!s.safeZone;
    if (s.dis) dis = +s.dis;
    if (s.align) setAlign(+s.align);
    if (s.card) setCard(s.card, false);
    syncJunta();
    $('fOpR').value = $('fOp').value; $('glowIR').value = $('glowI').value;
    syncFontSel(); loadFaces(); estHint();
  }
  function save() {
    try {
      const s = { style: collectStyle(), palette, pvFmt, fmt: expFmt };
      UI_IDS.forEach((k) => { s[k] = $(k).value; });
      localStorage.setItem('cs_settings', JSON.stringify(s));
      queueProject();
    } catch (e) {}
  }
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem('cs_settings') || '{}');
      UI_IDS.forEach((k) => { if (s[k] !== undefined) $(k).value = s[k]; });
      if (Array.isArray(s.palette)) palette = s.palette;
      if (s.pvFmt) pvFmt = s.pvFmt;
      if (s.fmt) expFmt = s.fmt;
      if (s.style) applyStyle(s.style); else setCard('clasico', true);
    } catch (e) { setCard('clasico', true); }
  }

  function syncJunta() { $('rowJunta').style.display = dis >= 2 ? '' : 'none'; if ($('juntaR').value !== $('junta').value) $('juntaR').value = $('junta').value; }
  $('juntaR').oninput = () => { $('junta').value = $('juntaR').value; $('junta').dispatchEvent(new Event('input', { bubbles: true })); };
  $('juntaR').onchange = () => $('junta').dispatchEvent(new Event('change', { bubbles: true }));
  $('junta').addEventListener('change', syncJunta);
  // ---------- estilos de edición ----------
  function setCard(name, setDefaults) {
    card = name;
    document.querySelectorAll('.styleCard').forEach((c) => c.classList.toggle('on', c.dataset.card === name));
    if (!setDefaults) return;
    const d = CARDS[name]; setTimeout(estHint, 0);
    dis = d.dis; syncJunta();
    Object.keys(d).forEach((k) => { if ($(k) && k !== 'caps') $(k).value = d[k]; });
    $('caps').checked = d.caps;
    syncFontSel(); loadFaces(); renderList();
  }
  document.querySelectorAll('.styleCard').forEach((c) => { c.onclick = () => { setCard(c.dataset.card, true); save(); }; });
  function setAlign(v) {
    align = v;
    document.querySelectorAll('#alignSeg button').forEach((b) => b.classList.toggle('on', +b.dataset.al === v));
  }
  document.querySelectorAll('#alignSeg button').forEach((b) => { b.onclick = () => { setAlign(+b.dataset.al); save(); queuePv(); }; });

  const EST_H = { 1: 'Cada palabra crece con un pequeño rebote.', 2: 'Cada palabra sube a su lugar.', 3: 'Cada palabra aparece suave.', 4: 'Cada palabra pasa de borrosa a nítida.', 5: 'Las palabras aparecen de golpe, una a una.', 6: 'Cada palabra cae desde arriba.', 7: 'Cada palabra llega desde muy grande.', 8: 'Cada palabra entra alargada en vertical.', 9: 'Se descubre renglón por renglón con un cursor de escribir.', 10: 'Un cursor arrastra un recuadro de selección y descubre el texto.', 11: 'Una caja tapa cada palabra y la descubre a destellos.', 12: 'El texto se enciende con halo y se enfría hasta su color.', 13: 'Tiras finas barren y las palabras entran a destellos.', 14: 'Las letras se arman en cuadros de color.' };
  CapUI.entrances($('estilo'), $('entG')); CapUI.slots($('emoPos'));
  const estHint = () => { $('estHint').textContent = EST_H[$('estilo').value] || ''; };
  $('estilo').addEventListener('change', estHint);

  // ---------- fuentes del sistema (lee el nombre PostScript de cada .ttf/.otf) ----------
  function readFontNames(file) {
    let fd;
    try {
      fd = fs.openSync(file, 'r');
      const rd = (pos, len) => { const b = Buffer.alloc(len); fs.readSync(fd, b, 0, len, pos); return b; };
      const head = rd(0, 12);
      const num = head.readUInt16BE(4);
      const dir = rd(12, num * 16);
      let off = -1, len = 0;
      for (let i = 0; i < num; i++) {
        if (dir.toString('latin1', i * 16, i * 16 + 4) === 'name') { off = dir.readUInt32BE(i * 16 + 8); len = dir.readUInt32BE(i * 16 + 12); }
      }
      if (off < 0 || len > 2000000) return null;
      const t = rd(off, len);
      const count = t.readUInt16BE(2), strOff = t.readUInt16BE(4);
      const names = {};
      for (let i = 0; i < count; i++) {
        const r = 6 + i * 12;
        const plat = t.readUInt16BE(r), lang = t.readUInt16BE(r + 4), id = t.readUInt16BE(r + 6), l = t.readUInt16BE(r + 8), o = t.readUInt16BE(r + 10);
        if (![1, 2, 4, 6, 16, 17].includes(id)) continue;
        const raw = t.slice(strOff + o, strOff + o + l);
        let s;
        if (plat === 3 || plat === 0) { s = ''; for (let k = 0; k + 1 < raw.length; k += 2) s += String.fromCharCode(raw.readUInt16BE(k)); }
        else s = raw.toString('latin1');
        const pri = (plat === 3 && lang === 0x409) ? 2 : (plat === 3 ? 1 : 0);
        if (!names[id] || names[id].pri < pri) names[id] = { s, pri };
      }
      if (!names[6]) return null;
      const fam = (names[16] || names[1] || { s: '' }).s, sty = (names[17] || names[2] || { s: '' }).s;
      return { ps: names[6].s, label: (fam + ' ' + sty).trim(), file };
    } catch (e) { return null; }
    finally { try { if (fd !== undefined) fs.closeSync(fd); } catch (e) {} }
  }
  function scanFonts() {
    const dirs = [path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts'), path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'Windows', 'Fonts')];
    const seen = {}, list = [];
    dirs.forEach((d) => {
      let files = [];
      try { files = fs.readdirSync(d); } catch (e) {}
      files.filter((f) => /\.(ttf|otf)$/i.test(f)).forEach((f) => {
        const n = readFontNames(path.join(d, f));
        if (n && !seen[n.ps]) { seen[n.ps] = 1; list.push(n); }
      });
    });
    list.sort((a, b) => a.label.localeCompare(b.label));
    try { localStorage.setItem('cs_fonts', JSON.stringify(list)); } catch (e) {}
    fontList = list;
    $('fontInfo').textContent = list.length + ' fuentes';
    syncFontSel();
  }
  // fuentes fijadas (★): salen primero en las dos listas
  const getPins = () => { try { return JSON.parse(localStorage.getItem('sb_fontPins') || '[]'); } catch (e) { return []; } };
  document.querySelectorAll('button.pin').forEach((b) => {
    b.onclick = () => {
      const ps = $(b.dataset.for).value; if (!ps) return;
      let p = getPins();
      p = p.includes(ps) ? p.filter((x) => x !== ps) : [ps].concat(p);
      try { localStorage.setItem('sb_fontPins', JSON.stringify(p)); } catch (e) {}
      syncFontSel();
    };
  });
  function syncFontSel() {
    document.querySelectorAll('.sbRange').forEach((r) => { r.value = $(r.dataset.for).value; });
    const pins = getPins();
    document.querySelectorAll('button.pin').forEach((b) => {
      const on = pins.includes($(b.dataset.for).value);
      b.classList.toggle('on', on); b.textContent = on ? '★' : '☆';
      b.title = on ? 'Quitar de las fuentes fijadas' : 'Fijar esta fuente arriba de la lista';
    });
    document.querySelectorAll('.fontSel').forEach((s) => {
      s.innerHTML = '';
      if (pins.length) {
        const g = document.createElement('optgroup'); g.label = '★ Fijadas';
        pins.forEach((ps) => { const f = fontList.find((x) => x.ps === ps); const o = document.createElement('option'); o.value = ps; o.textContent = '★ ' + (f ? f.label : ps); g.appendChild(o); });
        s.appendChild(g);
      }
      let grp = null, fam = '';
      fontList.forEach((f) => {
        const fm = f.label.split(' ')[0];
        if (fm !== fam) { fam = fm; grp = document.createElement('optgroup'); grp.label = fm; s.appendChild(grp); }
        const o = document.createElement('option'); o.value = f.ps; o.textContent = f.label + '  (' + f.ps + ')'; grp.appendChild(o);
      });
      const cur = $(s.dataset.for).value || '';
      if (cur && !fontList.some((f) => f.ps === cur) && !pins.includes(cur)) { const o = document.createElement('option'); o.value = cur; o.textContent = cur + '  (no instalada en este PC)'; s.insertBefore(o, s.firstChild); }
      s.value = cur;
    });
  }
  document.querySelectorAll('.fontSel').forEach((s) => {
    s.onchange = () => { if (!s.value) return; $(s.dataset.for).value = s.value; save(); loadFaces(); syncFontSel(); };
  });
  $('btnFonts').onclick = () => { $('fontInfo').textContent = 'Buscando fuentes…'; setTimeout(scanFonts, 30); };

  // carga las fuentes elegidas en el motor de render (desde el archivo, así sale idéntica al exportar)
  const faces = {};
  let faceChain = Promise.resolve();
  function loadFaces() {
    faceChain = faceChain.then(async () => {
      const want = { capReg: $('fontReg').value || 'SegoeUI', capBold: $('fontBold').value || 'SegoeUI-Bold' };
      let changed = false;
      for (const slot of Object.keys(want)) {
        const ps = want[slot];
        if (faces[slot] && faces[slot].ps === ps) continue;
        let face = null;
        const tryFace = async (src) => { try { const f = new FontFace(slot, src); await f.load(); return f; } catch (e) { return null; } };
        const f = fontList.find((x) => x.ps === ps);
        if (f && f.file) { try { face = await tryFace(fs.readFileSync(f.file)); } catch (e) {} }
        if (!face) face = await tryFace('local("' + ps + '")');
        if (!face) { try { face = await tryFace(fs.readFileSync(path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts', slot === 'capReg' ? 'segoeui.ttf' : 'segoeuib.ttf'))); } catch (e) {} }
        if (faces[slot]) { try { document.fonts.delete(faces[slot].face); } catch (e) {} }
        if (face) { document.fonts.add(face); faces[slot] = { ps, face }; } else delete faces[slot];
        changed = true;
      }
      if (changed) { R.fontsChanged(); queuePv(); }
    });
    return faceChain;
  }

  // deslizador junto a cada número
  const RANGES = { retraso: [0, 30], vel: [1, 60], tam: [10, 300], esc: [50, 600], track2: [-200, 400], posX: [0, 100], posY: [0, 100],
                   cpl: [5, 60], cajaM: [0, 100], cajaR: [0, 100], bordeW: [0, 50], glowR: [0, 200], sombra: [0, 200], fMargen: [0, 200], fRed: [0, 200] };
  Object.keys(RANGES).forEach((id) => {
    const n = $(id); if (!n) return;
    const r = document.createElement('input');
    r.type = 'range'; r.className = 'sbRange'; r.dataset.for = id;
    r.min = RANGES[id][0]; r.max = RANGES[id][1]; r.step = n.step || 1; r.value = n.value; r.style.flex = '1'; r.style.minWidth = '60px';
    n.parentNode.insertBefore(r, n);
    r.oninput = () => { n.value = r.value; n.dispatchEvent(new Event('input', { bubbles: true })); };
    r.onchange = () => { n.dispatchEvent(new Event('change', { bubbles: true })); save(); };
    n.addEventListener('input', () => { r.value = n.value; });
    n.addEventListener('change', () => { r.value = n.value; });
  });

  // ---------- presets de marca (mismo formato .sbmarca que el panel) ----------
  function getPresets() { try { return JSON.parse(localStorage.getItem('sb_presets') || '{}'); } catch (e) { return {}; } }
  function setPresets(p) { try { localStorage.setItem('sb_presets', JSON.stringify(p)); } catch (e) {} }
  function renderPresets(sel) {
    const p = getPresets(), s = $('preset');
    s.innerHTML = '<option value="">— ninguno —</option>';
    Object.keys(p).sort().forEach((n) => { const o = document.createElement('option'); o.value = n; o.textContent = n; s.appendChild(o); });
    if (sel !== undefined) s.value = sel;
    else if (!p[s.value]) s.value = '';
    renderBrandBar();
  }
  // barra de marcas: un clic cambia de marca (estilo, fuentes, colores y muestras)
  function renderBrandBar() {
    const bar = $('brandBar'), p = getPresets(), names = Object.keys(p).sort(), act = $('preset').value;
    bar.innerHTML = '';
    if (!names.length) { const d = document.createElement('span'); d.className = 'none'; d.textContent = 'Guarda una marca abajo (o importa un .sbmarca) y aparece aquí.'; bar.appendChild(d); return; }
    names.forEach((n) => {
      const b = document.createElement('button'); b.textContent = n; b.classList.toggle('on', n === act);
      b.onclick = () => { $('preset').value = n; $('preset').onchange(); };
      bar.appendChild(b);
    });
  }
  $('preset').onchange = () => {
    renderBrandBar();
    try { localStorage.setItem('sb_activeBrand', $('preset').value); } catch (e) {}
    const p = getPresets()[$('preset').value];
    if (!p) return;
    applyStyle(p.style); renderList();
    if (Array.isArray(p.palette) && p.palette.length) { palette = p.palette.slice(); renderSwatches(); }
    $('presetName').value = $('preset').value;
    save();
    status('Preset "' + $('preset').value + '" cargado.', 'ok');
  };
  $('btnPresetSave').onclick = () => {
    const n = $('presetName').value.trim() || $('preset').value;
    if (!n) { status('Escribe un nombre para el preset.', 'err'); return; }
    const p = getPresets(); p[n] = { style: collectStyle(), palette: palette.slice() }; setPresets(p);
    renderPresets(n); try { localStorage.setItem('sb_activeBrand', n); } catch (e) {} status('Preset "' + n + '" guardado.', 'ok');
  };
  $('btnPresetDel').onclick = () => {
    const n = $('preset').value; if (!n) return;
    const p = getPresets(); delete p[n]; setPresets(p); renderPresets(''); status('Preset "' + n + '" borrado.', 'ok');
  };
  $('btnPresetExport').onclick = async () => {
    const p = getPresets();
    if (!Object.keys(p).length) { status('No hay presets guardados para exportar.', 'err'); return; }
    let f = await ipcRenderer.invoke('save-dialog', { title: 'Exportar marcas', defaultPath: 'Marcas Captionation.sbmarca', filters: [{ name: 'Marcas Captionation', extensions: ['sbmarca'] }] });
    if (!f) return;
    if (!/\.sbmarca$/i.test(f)) f += '.sbmarca';
    try { fs.writeFileSync(f, JSON.stringify({ tipo: 'subtitulos-bold-marcas', version: 3, presets: p }, null, 2), 'utf8'); status('Marcas exportadas:\n' + f, 'ok'); }
    catch (e) { status('No se pudo guardar: ' + e.message, 'err'); }
  };
  $('btnPresetImport').onclick = async () => {
    const r = await ipcRenderer.invoke('open-dialog', { title: 'Importar marcas', properties: ['openFile'], filters: [{ name: 'Marcas Captionation', extensions: ['sbmarca', 'json'] }] });
    if (!r) return;
    try {
      const inc = JSON.parse(fs.readFileSync(r[0], 'utf8').replace(/^\uFEFF/, '')).presets || {};
      const p = getPresets(); let n = 0;
      Object.keys(inc).forEach((k) => { p[k] = inc[k]; n++; });
      setPresets(p); renderPresets(); status(n + ' marca(s) importada(s).', 'ok');
    } catch (e) { status('Ese archivo no es un archivo de marcas válido.', 'err'); }
  };

  // ---------- muestras de color (se guardan solas al usar un color) ----------
  function renderSwatches() {
    if (drawAn) drawAn();
    const box = $('swatches'); box.innerHTML = '';
    palette.forEach((hex) => {
      const d = document.createElement('div'); d.className = 'sw'; d.style.background = hex; d.title = hex.toUpperCase();
      d.onclick = () => { $(activeColor).value = hex; $(activeColor).dispatchEvent(new Event('input', { bubbles: true })); $(activeColor).dispatchEvent(new Event('change', { bubbles: true })); save(); };
      d.oncontextmenu = (e) => { e.preventDefault(); removeColor(hex); };
      box.appendChild(d);
    });
  }
  // la paleta también se guarda en la marca activa
  function storePalette() {
    renderSwatches(); save();
    const n = $('preset').value, p = getPresets();
    if (n && p[n]) { p[n].palette = palette.slice(); setPresets(p); }
  }
  function addColor(hex) {
    hex = String(hex).toLowerCase();
    if (!/^#[0-9a-f]{6}$/.test(hex) || palette.includes(hex)) return;
    palette.push(hex);
    if (palette.length > 30) palette.shift();
    storePalette();
  }
  function removeColor(hex) { palette = palette.filter((c) => c !== hex); storePalette(); }
  function setActive(id) {
    activeColor = id;
    document.querySelectorAll('input.col').forEach((x) => x.classList.toggle('active', x.id === id));
  }
  document.querySelectorAll('input.col').forEach((x) => {
    x.addEventListener('focus', () => setActive(x.id));
    x.addEventListener('click', () => setActive(x.id));
  });

  // ---------- pegar códigos de color del manual de marca: #0A5CFF, 0a5cff, #FFF, rgb(10, 92, 255), CMYK ----------
  function parseColor(s) {
    const raw = String(s || '').toLowerCase();
    s = raw.trim().replace(/\s+/g, '');
    let m = s.match(/^#?([0-9a-f]{6})[;,.]?$/); if (m) return '#' + m[1];
    m = s.match(/^#?([0-9a-f])([0-9a-f])([0-9a-f])[;,.]?$/); if (m) return '#' + m[1] + m[1] + m[2] + m[2] + m[3] + m[3];
    m = s.match(/^(?:rgba?\()?(\d{1,3}),(\d{1,3}),(\d{1,3})(?:,[\d.]+)?\)?;?$/);
    if (m && [m[1], m[2], m[3]].every((n) => +n <= 255)) return '#' + [m[1], m[2], m[3]].map((n) => (+n).toString(16).padStart(2, '0')).join('');
    m = s.match(/c:?(\d{1,3})%?,?m:?(\d{1,3})%?,?y:?(\d{1,3})%?,?k:?(\d{1,3})%?/) || s.match(/^(\d{1,3}),(\d{1,3}),(\d{1,3}),(\d{1,3})$/);
    if (m && [m[1], m[2], m[3], m[4]].every((n) => +n <= 100)) {
      const k = 1 - m[4] / 100;
      return '#' + [m[1], m[2], m[3]].map((n) => Math.round(255 * (1 - n / 100) * k).toString(16).padStart(2, '0')).join('');
    }
    m = raw.match(/#([0-9a-f]{6})(?![0-9a-f])/) || raw.match(/(?:^|[^0-9a-z])([0-9a-f]{6})(?:$|[^0-9a-z])/); if (m) return '#' + m[1];
    return null;
  }
  function syncHex() {
    document.querySelectorAll('input.hex').forEach((h) => { if (document.activeElement !== h) { h.value = $(h.dataset.for).value.toUpperCase(); h.classList.remove('bad'); } });
  }
  document.querySelectorAll('input.col').forEach((x) => {
    const h = document.createElement('input');
    h.type = 'text'; h.className = 'hex'; h.dataset.for = x.id; h.maxLength = 40; h.spellcheck = false;
    h.title = 'Pega un código: #0A5CFF, 0a5cff, #FFF o rgb(10, 92, 255)';
    h.value = x.value.toUpperCase();
    x.parentNode.insertBefore(h, x.nextSibling);
    const apply = (final) => {
      const p = parseColor(h.value);
      h.classList.toggle('bad', !p && (final || h.value.length >= 6));
      if (!p) return;
      x.value = p;
      x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true }));
      save();
      if (final) { h.value = p.toUpperCase(); addColor(p); }
    };
    // selector propio (en vez del de Windows): cuadro de color + campo para pegar + muestras
    window.CapPicker.attach(x, { parse: parseColor, palette: () => palette, onCommit: addColor, onRemove: removeColor });
    h.addEventListener('focus', () => { setActive(x.id); h.select(); });
    h.addEventListener('input', () => apply(false));
    h.addEventListener('change', () => apply(true));
    h.addEventListener('blur', () => { apply(true); if (!parseColor(h.value)) { h.value = x.value.toUpperCase(); h.classList.remove('bad'); } });
    h.addEventListener('keydown', (e) => { if (e.key === 'Enter') { apply(true); h.blur(); } });
    x.addEventListener('input', () => { if (document.activeElement !== h) h.value = x.value.toUpperCase(); });
  });
  [['fOpR', 'fOp'], ['glowIR', 'glowI']].forEach(([r, n]) => {
    $(r).oninput = () => { $(n).value = $(r).value; save(); queuePv(); };
    $(n).addEventListener('input', () => { $(r).value = $(n).value; });
  });

  // ---------- parser de .txt / .srt ----------
  const RE_TC  = /(\d{1,2}):(\d{2}):(\d{2})[:;](\d{2})\s*(?:-->|–|-)\s*(\d{1,2}):(\d{2}):(\d{2})[:;](\d{2})/;
  const RE_SRT = /(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/;
  function parseSubs(txt, fps) {
    const lines = txt.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
    const out = [];
    let cur = null;
    const flush = () => { if (cur && cur.text.trim()) out.push({ start: cur.start, end: cur.end, tokens: tokenize(cur.text.trim()) }); cur = null; };
    for (const raw of lines) {
      const line = raw.trim();
      let m;
      if ((m = line.match(RE_TC))) {
        flush();
        const f = (h, mi, s, fr) => Math.round(((+h * 3600 + +mi * 60 + +s) + +fr / Math.round(fps)) * 1000);
        cur = { text: '', start: f(m[1], m[2], m[3], m[4]), end: f(m[5], m[6], m[7], m[8]) };
      } else if ((m = line.match(RE_SRT))) {
        flush();
        const ms = (h, mi, s, x) => ((+h * 3600 + +mi * 60 + +s) * 1000) + +(x + '00').slice(0, 3);
        cur = { text: '', start: ms(m[1], m[2], m[3], m[4]), end: ms(m[5], m[6], m[7], m[8]) };
      } else if (!line) {
        flush();
      } else if (cur) {
        if (/^\d+$/.test(line) && !cur.text) continue;
        cur.text += (cur.text ? ' ' : '') + line;
      }
    }
    flush();
    return out;
  }
  function tokenize(text) {
    const parts = text.split(/\s+/).filter(Boolean);
    let inBold = false;
    return parts.map((p) => {
      let w = p, b = inBold;
      if (/^[^\w*]*\*/.test(w)) { b = true; inBold = true; w = w.replace('*', ''); }
      if (w.includes('*')) { inBold = false; }
      return { w: w.replace(/\*/g, ''), b };
    }).filter((t) => t.w);
  }
  // texto con *asteriscos* alrededor de lo que va en bold
  function markText(s) {
    const t = s.tokens, out = [];
    for (let i = 0; i < t.length;) {
      if (t[i].b) { let j = i; while (j < t.length && t[j].b) j++; out.push('*' + t.slice(i, j).map((x) => x.w).join(' ') + '*'); i = j; }
      else { out.push(t[i].w); i++; }
    }
    return out.join(' ');
  }

  $('btnTxt').onclick = async () => {
    const r = await ipcRenderer.invoke('open-dialog', { title: 'Elige el archivo de subtítulos', properties: ['openFile'], filters: [{ name: 'Subtítulos', extensions: ['txt', 'srt'] }] });
    if (!r) return;
    let txt;
    try { txt = fs.readFileSync(r[0], 'utf8'); } catch (e) { status('No pude leer el archivo: ' + e.message, 'err'); return; }
    const parsed = parseSubs(txt, media ? media.fps : 30);
    if (!parsed.length) { status('No encontré subtítulos con tiempos en ese archivo.', 'err'); return; }
    subs = parsed.sort((a, b) => a.start - b.start);
    const hasMarks = /\*/.test(txt);
    if (!hasMarks) applyRuleAll();
    $('txtInfo').textContent = path.basename(r[0]) + ' · ' + subs.length + ' subtítulos' + (hasMarks ? ' · con *asteriscos*' : '');
    changed(); status('');
  };

  // ---------- bold automático ----------
  const STOP = new Set(('a al algo algun alguna algunas alguno algunos ante antes aqui asi aun bien cada como con contra cual cuales cuando de del desde donde dos el ella ellas ello ellos en entre era eran es esa esas ese eso esos esta estaba estan estar estas este esto estos fue fueron ha habia han hasta hay la las le les lo los mas me mi mis mucho muy nada ni no nos nuestra nuestro nuestros o otra otro para pero poco por porque pues que quien se sea ser si sido sin sobre son su sus tambien te tiene tienen todo todos tu tus un una unas uno unos y ya yo eh bueno entonces justamente realmente digamos osea').split(' '));
  const norm = (w) => w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ]/g, '');
  const ARTIC = new Set('el la los las un una unos unas del al mi mis tu tus su sus nuestro nuestra nuestros nuestras este esta estos estas ese esa esos esas'.split(' '));
  const FILLER = new Set('entonces justamente primeramente realmente basicamente simplemente obviamente digamos osea tipo verdad bueno pues asi solo tan tanto mismo misma parte cosa cosas forma manera dices dice decir hacer hace sabe saber puede pueden pudiera pudieran tenemos tener tienen tiene quiero quieres sea fuera ser estar estan esta tenga tengan otro otros otra otras'.split(' '));
  const EMPH = new Set('importante importantes nunca siempre jamas nadie todo todos toda todas nada mejor peor gratis dinero primero segundo tercero cuarto primera segunda tercera clave secreto error errores problema problemas peligro peligroso toxico toxicos danina danino muerte salud cuidado ojo increible enorme cero mil millones'.split(' '));
  const VERBISH = /(ar|er|ir|aba|aban|ando|iendo|ado|ados|ido|idos|ria|rian|iera|ieran|ara|aran|amos|emos|imos|aron|ieron|ian)$/;
  function wordScore(w) {
    const n = norm(w);
    if (!n || STOP.has(n) || ARTIC.has(n) || FILLER.has(n)) return -1;
    let sc = Math.min(n.length, 9);
    if (/\d/.test(n)) sc += 6;
    if (EMPH.has(n)) sc += 5;
    if (n.length <= 3) sc -= 3;
    if (VERBISH.test(n) && !EMPH.has(n)) sc -= 3;
    return sc;
  }
  function pickPhrase(t, maxWords) {
    const scores = t.map((x) => wordScore(x.w));
    let best = -1;
    scores.forEach((sc, i) => { if (sc > 0 && (best < 0 || sc >= scores[best])) best = i; });
    if (best < 0) return;
    const limit = Math.max(1, Math.min(maxWords, t.length - 1 || 1));
    let a = best, b = best;
    const endsPhrase = (w) => /[.,;:!?…)]$/.test(w);
    while (a > 0 && b - a + 1 < limit && !endsPhrase(t[a - 1].w)) {
      const n = norm(t[a - 1].w);
      if (ARTIC.has(n)) { a--; break; }
      if (scores[a - 1] > 0) a--; else break;
    }
    while (b < t.length - 1 && b - a + 1 < limit && !endsPhrase(t[b].w) && scores[b + 1] > 0) b++;
    for (let i = a; i <= b; i++) t[i].b = true;
  }
  function applyRule(s) {
    const rule = $('rule').value, t = s.tokens.filter((x) => !x.emo);
    t.forEach((x) => { x.b = false; });
    if (rule === 'phrase') pickPhrase(t, 3);
    else if (rule === 'keyword') pickPhrase(t, 1);
    else if (rule === 'lastN') { const n = Math.max(1, parseInt($('ruleN').value, 10) || 1); t.forEach((x, i) => { x.b = i >= t.length - n; }); }
    else if (rule === 'allButFirst') t.forEach((x, i) => { x.b = i > 0; });
    else if (rule === 'list') { const L = new Set($('ruleList').value.split(',').map((x) => norm(x.trim())).filter(Boolean)); t.forEach((x) => { x.b = L.has(norm(x.w)); }); }
  }
  function applyRuleAll() { subs.forEach(applyRule); }
  function syncRuleUI() {
    $('rowN').style.display = $('rule').value === 'lastN' ? '' : 'none';
    $('rowList').style.display = $('rule').value === 'list' ? '' : 'none';
  }
  $('rule').onchange = () => { syncRuleUI(); save(); };
  $('btnRule').onclick = () => { applyRuleAll(); changed(); };
  $('caps').onchange = () => { renderList(); save(); };

  const nodeRequire = require, extPath = () => __dirname, emoOk = () => dis !== 4, effVals = () => ({ posX: $('posX').value, posY: $('posY').value }), render = () => changed();
  let pvIndex = 0;
  R.onEmoji = () => queuePv();
  // ---------- emojis (Microsoft Fluent 3D incluido + los propios del usuario) ----------
  const fileUrl = (p) => 'file:///' + encodeURI(p.replace(/\\/g, '/').replace(/^\/+/, '')).replace(/#/g, '%23').replace(/\?/g, '%3F').replace(/'/g, '%27');
  let emoSub = null, emoBusy = false;
  const eDir = (d) => nodeRequire('path').join(wBase(), d);
  function ownList() {
    const fs = nodeRequire('fs'), path = nodeRequire('path'), out = [];
    [localStorage.getItem('sb_emoDir') || '', eDir('emoji-propios')].forEach((d) => {
      if (!d) return;
      try { fs.readdirSync(d).filter((n) => /\.(png|jpe?g)$/i.test(n)).slice(0, 6000).forEach((n) => out.push({ f: path.join(d, n), n: n.replace(/\.[^.]+$/, '') })); } catch (e) {}
    });
    return out;
  }
  // 1f525, u1f525, emoji_u1f525, fire_1f525... -> 1f525 (sin fe0f)
  const emoCode = (n) => { const m = n.toLowerCase().match(/(?:^|[^0-9a-z]|u)((?:[0-9a-f]{4,5}|[23][0-9a-f]|a9|ae)(?:[-_](?:[0-9a-f]{4,5}))*)$/); return m ? m[1].replace(/_/g, '-').split('-').filter((x) => x !== 'fe0f').join('-') : ''; };
  let ownCache = null;
  function emoItems(q) {
    if (!ownCache) { ownCache = { list: ownList(), by: {} }; ownCache.list.forEach((o) => { o.c = emoCode(o.n); if (o.c) ownCache.by[o.c] = o.f; }); }
    const E = window.CPT_EMOJI || { list: [] }, known = new Set(E.list.map((x) => x[0]));
    const nq = q.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim(), hit = (t) => !nq || nq.split(/\s+/).every((p) => t.indexOf(p) >= 0);
    const own = ownCache.list.filter((o) => !known.has(o.c) && hit(o.n.toLowerCase())).map((o) => ({ g: o.n, name: o.n, own: o.f }));
    const std = E.list.filter((x) => hit(x[3])).map((x) => ({ g: x[1], name: x[2], code: x[0], path: x[4], size: x[5], inc: x[6], own: ownCache.by[x[0]] }));
    if (nq) std.sort((a, b) => (b.name.toLowerCase().normalize('NFD').indexOf(nq) === 0) - (a.name.toLowerCase().normalize('NFD').indexOf(nq) === 0));
    return own.concat(std);
  }
  // archivo definitivo: se copia a una carpeta fija del equipo para que el proyecto no pierda la imagen
  async function emoFile(it) {
    if (it.own) return it.own;
    const fs = nodeRequire('fs'), path = nodeRequire('path'), dst = path.join(eDir('emoji'), it.code + '.png');
    const good = (f) => { try { const b = fs.readFileSync(f); return b.length === it.size && b[0] === 0x89 && b[1] === 0x50; } catch (e) { return false; } };
    if (good(dst)) return dst;
    fs.mkdirSync(eDir('emoji'), { recursive: true });
    if (it.inc) fs.writeFileSync(dst, fs.readFileSync(path.join(extPath(), 'emoji', it.code + '.png')));
    else { $('emoMsg').textContent = 'Descargando ' + it.name + '…'; wCancel = false; await wDownload(window.CPT_EMOJI.base + encodeURI(it.path), dst); }
    if (!good(dst)) { try { fs.unlinkSync(dst); } catch (e) {} throw new Error('No se pudo obtener ese emoji. Revisa tu internet.'); }
    return dst;
  }
  // favoritos: se fijan con la estrella y salen siempre primero
  const emoKey = (it) => it.code || it.own;
  const favs = () => { try { return JSON.parse(localStorage.getItem('sb_emoFav') || '[]'); } catch (e) { return []; } };
  let dragEmo = null;
  function drawEmoji() {
    const g = $('emoGrid'), q = $('emoQ').value, all = emoItems(q), F = favs(); g.textContent = '';
    const one = (it) => {
      const b = document.createElement('button'), st = document.createElement('span'), on = F.includes(emoKey(it)); b.title = it.name;
      if (it.own || it.inc) { const im = document.createElement('img'); im.src = it.own ? fileUrl(it.own) : 'emoji/' + it.code + '.png'; im.loading = 'lazy'; b.appendChild(im); } else b.appendChild(document.createTextNode(it.g));
      st.className = 'st' + (on ? ' on' : ''); st.textContent = '★'; st.title = on ? 'Quitar de favoritos' : 'Fijar en favoritos';
      st.onclick = (e) => { e.stopPropagation(); const k = emoKey(it); localStorage.setItem('sb_emoFav', JSON.stringify(on ? F.filter((x) => x !== k) : [k].concat(F).slice(0, 60))); drawEmoji(); };
      b.appendChild(st);
      b.onclick = () => addEmoji(it);
      b.draggable = true; b.ondragstart = (e) => { dragEmo = it; e.dataTransfer.setData('text/plain', it.g || it.name); e.dataTransfer.effectAllowed = 'copy'; }; b.ondragend = () => { dragEmo = null; document.querySelectorAll('.drop').forEach((x) => x.classList.remove('drop')); };
      g.appendChild(b);
    };
    const head = (t) => { const d = document.createElement('div'); d.className = 'emoT'; d.textContent = t; g.appendChild(d); };
    const fav = F.map((k) => all.find((it) => emoKey(it) === k)).filter(Boolean);
    if (fav.length) { head('★ Favoritos'); fav.forEach(one); head('Todos'); }
    all.filter((it) => !F.includes(emoKey(it))).slice(0, 180).forEach(one);
    $('emoDirX').style.display = localStorage.getItem('sb_emoDir') ? '' : 'none';
  }
  let editing = null; // edición de texto abierta: { s, inp, commit }
  const keepFocus = (e) => { if (editing && e.target.closest('#emoGrid button, .emoAdd, #btnEmo')) e.preventDefault(); };
  document.addEventListener('mousedown', keepFocus, true);
  const caretWord = (inp) => inp.value.slice(0, inp.selectionStart).trim().split(/\s+/).filter(Boolean).length;
  // palabra escrita número n -> lugar real (los emojis también ocupan lugar)
  const tokPos = (s, n) => { let c = 0, i = 0; while (i < s.tokens.length && c < n) { if (!s.tokens[i].emo) c++; i++; } return i; };
  const emoList = () => emoItems('');
  async function addEmoji(it, o) {
    o = o || {};
    if (editing && !o.s) { const ed = editing; emoSub = ed.s; const n = caretWord(ed.inp); ed.commit(true); $('emoPos').value = tokPos(ed.s, n); o.k = tokPos(ed.s, n); }
    if (o.s) emoSub = o.s;
    if (emoBusy) return;
    if (!emoSub) { emoSub = R.activeAt(subs, curTime()) || subs[selIndex]; }
    if (!emoSub) { $('emoMsg').textContent = 'Elige primero una línea de subtítulo.'; return; }
    const s = emoSub; let mode = o.mode || $('emoMode').value, why = emoFull(s, mode), note = '';
    if (why && mode === 'line') { mode = 'top'; note = why + ' Lo puse arriba.'; why = emoFull(s, mode); }
    if (why) { $('emoMsg').textContent = why; return; }
    emoBusy = true;
    try {
      const e = { f: await emoFile(it), g: it.own && !it.code ? '' : it.g, s: mode === 'line' ? 100 : 160 };
      const k = Math.min(o.k !== undefined ? o.k : +$('emoPos').value, s.tokens.length);
      emoPut(s, e, mode, k);
      if (mode === 'free' && o.x !== undefined) { e.x = o.x; e.y = o.y; }
      await R.emoImg(e.f).decode().catch(() => {});
      if (subs.indexOf(s) >= 0) { selIndex = subs.indexOf(s); if (!R.activeAt(subs, curTime()) || R.activeAt(subs, curTime()) !== s) seekTo(s); }
      render(); if (emoSub === s) openEmoji(s, mode === 'line' ? k + 1 : undefined); $('emoMsg').textContent = note; $('emoMsg').style.color = note ? 'var(--yel)' : '';
    } catch (er) { $('emoMsg').textContent = er.message || String(er); } finally { emoBusy = false; }
  }
  async function typedEmoji(s) {
    const seg = new Intl.Segmenter('es', { granularity: 'grapheme' }), by = {}; let n = 0;
    const isE = (g) => /\p{Extended_Pictographic}/u.test(g);
    if (!s.tokens.some((t) => !t.emo && isE(t.w))) return;
    emoItems('').forEach((i) => { if (i.code) by[i.code] = i; });
    const out = [];
    for (const t of s.tokens) {
      if (t.emo || !isE(t.w)) { out.push(t); continue; }
      let acc = '';
      for (const p of [...seg.segment(t.w)].map((x) => x.segment)) {
        const it = isE(p) && by[[...p].map((c) => c.codePointAt(0).toString(16)).filter((x) => x !== 'fe0f').join('-')];
        if (!it || n >= 4) { acc += p; continue; }
        if (acc) { out.push({ w: acc, b: t.b }); acc = ''; }
        try { out.push({ w: it.g, b: false, emo: { f: await emoFile(it), g: it.g, s: 100, mode: 'line' } }); n++; } catch (e) { acc += p; }
      }
      if (acc) out.push({ w: acc, b: t.b });
    }
    s.tokens = out; delete s.wordStarts; changed();
  }
  // soltar un emoji sobre el video y moverlo ahí mismo
  const frameXY = (e) => { const r = cv.getBoundingClientRect(); return { x: Math.round((e.clientX - r.left) / r.width * 1000) / 10, y: Math.round((e.clientY - r.top) / r.height * 1000) / 10 }; };
  $('stage').addEventListener('dragover', (e) => { if (dragEmo) { e.preventDefault(); e.stopImmediatePropagation(); $('frame').classList.add('drop'); } }, true);
  $('stage').addEventListener('dragenter', (e) => { if (dragEmo) e.stopImmediatePropagation(); }, true);
  $('stage').addEventListener('drop', (e) => {
    $('frame').classList.remove('drop'); if (!dragEmo) return; e.preventDefault(); e.stopImmediatePropagation();
    const it = dragEmo, s = R.activeAt(subs, curTime()) || emoSub || subs[selIndex]; dragEmo = null; if (s) addEmoji(it, Object.assign({ s, mode: 'free' }, frameXY(e)));
  }, true);
  function emoHit(e) {
    const s = R.activeAt(subs, curTime()); if (!s || !s.emos || !s.emos.length) return null;
    const p = frameXY(e), { W, H } = outSize(); let best = null;
    s.emos.forEach((m) => { const c = R.emoBox && R.emoBox(m); if (!c) return; const X = p.x / 100 * W, Y = p.y / 100 * H; if (Math.abs(X - c[0]) < Math.max(c[2], W * 0.03) && Math.abs(Y - c[1]) < Math.max(c[3], W * 0.03)) best = { s, m, c, p, W, H }; });
    return best;
  }
  $('frame').addEventListener('pointerdown', (e) => {
    const h = emoHit(e); if (!h) return; e.preventDefault(); e.stopImmediatePropagation();
    const m0 = { x: h.m.x, y: h.m.y }, abs = { x: h.c[0] / h.W * 100, y: h.c[1] / h.H * 100 };
    if (h.m.mode !== 'free') { m0.x = abs.x; m0.y = abs.y; }
    const mv = (v) => { const q = frameXY(v); h.m.mode = 'free'; h.m.x = Math.round((m0.x + q.x - h.p.x) * 10) / 10; h.m.y = Math.round((m0.y + q.y - h.p.y) * 10) / 10; queuePv(); };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); changed(); if (emoSub === h.s) openEmoji(h.s); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  }, true);
  $('frame').addEventListener('wheel', (e) => { const h = emoHit(e); if (!h) return; e.preventDefault(); h.m.s = Math.max(30, Math.min(600, Math.round(h.m.s * (e.deltaY < 0 ? 1.08 : 0.93)))); changed(); }, { passive: false });
  $('frame').addEventListener('mousemove', (e) => { $('frame').style.cursor = emoHit(e) ? 'move' : ''; });
  function emoFull(s, mode) {
    if (mode !== 'line') return (s.emos || []).length >= 4 ? 'Máximo 4 emojis fuera de la línea por subtítulo.' : '';
    if (!emoOk()) return 'El estilo Recorte no lleva emojis en la línea. Ponlo arriba o libre.';
    return s.tokens.filter((t) => t.emo).length >= 2 ? 'Máximo 2 emojis en la línea por subtítulo.' : '';
  }
  function emoPut(s, e, mode, k) {
    const v = effVals();
    e.mode = mode;
    if (mode === 'line') { s.tokens.splice(k === undefined ? s.tokens.length : k, 0, { w: e.g, b: false, emo: e }); return; }
    s.emos = s.emos || [];
    if (mode === 'top') { e.x = s.emos.filter((o) => o.mode === 'top').length * 16; e.y = 0; }
    else { e.x = Math.round(+v.posX) || 50; e.y = Math.max(8, Math.round((+v.posY || 60) - 14)); }
    s.emos.push(e);
  }
  function emoDrop(s, e) {
    const i = s.tokens.findIndex((t) => t.emo === e); if (i >= 0) s.tokens.splice(i, 1);
    s.emos = (s.emos || []).filter((o) => o !== e);
  }
  // emojis que ya tiene el subtítulo: dónde van, posición y tamaño
  function drawEmoList(s) {
    const box = $('emoList'); box.textContent = '';
    s.tokens.filter((t) => t.emo).map((t) => t.emo).concat(s.emos || []).forEach((e) => {
      const d = document.createElement('div'); d.className = 'emoIt';
      const im = document.createElement('img'); im.src = fileUrl(e.f); d.appendChild(im);
      const m = document.createElement('select'); m.innerHTML = $('emoMode').innerHTML; m.value = e.mode;
      m.onchange = () => { const at = s.tokens.findIndex((t) => t.emo === e); emoDrop(s, e); const why = emoFull(s, m.value); emoPut(s, e, why ? (at >= 0 ? 'line' : 'free') : m.value, why && at >= 0 ? at : undefined); render(); openEmoji(s); $('emoMsg').textContent = why; };
      d.appendChild(m);
      const sl = (txt, key, min, max) => {
        const l = document.createElement('label'), r = document.createElement('input'), n = document.createElement('input'), t = document.createElement('span');
        t.textContent = txt; r.type = 'range'; n.type = 'number'; n.style.width = '52px';
        [r, n].forEach((x) => { x.min = min; x.max = max; x.step = 1; x.value = e[key]; });
        r.oninput = () => { e[key] = +r.value; n.value = r.value; queuePv(); queueProject(); }; n.oninput = () => { e[key] = +n.value || 0; r.value = n.value; queuePv(); queueProject(); };
        l.appendChild(t); l.appendChild(r); l.appendChild(n); d.appendChild(l);
      };
      if (e.mode === 'free') { sl('Horizontal %', 'x', 0, 100); sl('Vertical %', 'y', 0, 100); }
      if (e.mode === 'top') { sl('Horizontal %', 'x', -50, 50); sl('Vertical %', 'y', -50, 50); }
      sl('Tamaño %', 's', 30, 600);
      const q = document.createElement('button'); q.textContent = 'Quitar'; q.onclick = () => { emoDrop(s, e); render(); openEmoji(s); }; d.appendChild(q);
      box.appendChild(d);
    });
  }
  $('right').insertBefore($('emoBox'), $('right').firstChild); // a la derecha: la lista queda a la vista para soltar emojis en las palabras
  function openEmoji(s, pos) {
    const first = $('emoBox').style.display === 'none';
    emoSub = s; $('emoBox').style.display = '';
    const p = $('emoPos'); p.textContent = '';
    const o0 = document.createElement('option'); o0.value = 0; o0.textContent = 'Al inicio'; p.appendChild(o0);
    s.tokens.forEach((t, i) => { const o = document.createElement('option'); o.value = i + 1; o.textContent = 'Después de ' + (t.emo ? '(emoji)' : t.w); p.appendChild(o); });
    p.value = pos === undefined ? s.tokens.length : pos;
    $('emoPos').style.display = $('emoMode').value === 'line' ? '' : 'none';
    drawEmoList(s); if (subs.indexOf(s) >= 0) { selIndex = subs.indexOf(s); if (!R.activeAt(subs, curTime()) || R.activeAt(subs, curTime()) !== s) seekTo(s); } queuePv();
    $('emoFor').textContent = s.tokens.filter((t) => !t.emo).map((t) => t.w).join(' ');
    if (first) $('right').scrollTop = 0;
    if (first) { ownCache = null; drawEmoji(); if (!editing) $('emoQ').focus(); }
  }
  $('btnEmo').onclick = () => {
    if (!subs.length) { status('Primero transcribe o añade un subtítulo; luego ponle emojis.', 'err'); $('txtInfo').textContent = 'Primero transcribe o añade un subtítulo.'; return; }
    const c = R.activeAt(subs, curTime()) || subs[selIndex] || subs.find((z) => z.end / 1000 > curTime()) || subs[0];
    openEmoji(c);
  };
  $('emoClose').onclick = () => { $('emoBox').style.display = 'none'; emoSub = null; };
  $('emoQ').oninput = drawEmoji;
  $('emoMode').onchange = () => { if (emoSub) openEmoji(emoSub); };
  $('emoWeb').onclick = () => openUrl('https://emojipedia.org/');
  $('emoDir').onclick = () => {
    ipcRenderer.invoke('open-dialog', { title: 'Carpeta con tus emojis', properties: ['openDirectory'] }).then((r) => { if (!r) return;
    localStorage.setItem('sb_emoDir', r[0]); ownCache = null; drawEmoji();
    $('emoMsg').textContent = ownCache.list.length + ' imágenes propias.'; });
  };
  $('emoDirX').onclick = () => { localStorage.removeItem('sb_emoDir'); ownCache = null; drawEmoji(); };
  document.addEventListener('paste', (e) => {
    if (!emoSub || !e.clipboardData) return;
    const it = [...e.clipboardData.items].find((x) => /^image\//.test(x.type)); if (!it) return;
    e.preventDefault();
    const im = new Image(), u = URL.createObjectURL(it.getAsFile());
    im.onload = () => {
      try {
        const k = Math.min(1, 512 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        const fs = nodeRequire('fs'), path = nodeRequire('path'); fs.mkdirSync(eDir('emoji-propios'), { recursive: true });
        const n = 'pegado ' + Date.now(), f = path.join(eDir('emoji-propios'), n + '.png');
        fs.writeFileSync(f, c.toDataURL('image/png').split(',')[1], 'base64');
        ownCache = null; drawEmoji(); addEmoji({ g: n, name: n, own: f });
      } catch (er) { $('emoMsg').textContent = er.message; }
      URL.revokeObjectURL(u);
    };
    im.src = u;
  });

  // ---------- lista de subtítulos (editable) ----------
  const fmtT = (ms) => { ms = Math.max(0, Math.round(ms)); const m = Math.floor(ms / 60000), s = Math.floor(ms % 60000 / 1000), c = Math.floor(ms % 1000 / 10); return m + ':' + String(s).padStart(2, '0') + '.' + String(c).padStart(2, '0'); };
  function parseT(s) {
    s = String(s).trim().replace(',', '.');
    let m = s.match(/^(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)$/);
    if (m) return Math.round(((+m[1] || 0) * 3600 + +m[2] * 60 + +m[3]) * 1000);
    m = s.match(/^(\d+(?:\.\d+)?)$/); if (m) return Math.round(+m[1] * 1000);
    return null;
  }
  var projTimer = 0;
  // el bloque de transcripción se pliega solo cuando ya hay subtítulos, y no estorba en Animaciones
  let hadSubs = false;
  const vidBox = $('sumVid').parentElement;
  function foldVid() { const h = subs.length > 0; if (h !== hadSubs) { hadSubs = h; vidBox.open = !h; } }
  function changed() { renderList(); queuePv(); queueProject(); }
  const clean = (k, v) => (k[0] === '_' ? undefined : v);
  let hist = [], hPos = -1, hLock = false;
  const snap = () => JSON.stringify({ subs, anims, style: collectStyle(), inT, outT, rangeMode }, clean);
  function histPush() { if (hLock || exporting) return; const z = snap(); if (hist[hPos] === z) return; hist = hist.slice(0, hPos + 1); hist.push(z); if (hist.length > 80) hist.shift(); hPos = hist.length - 1; histBtns(); }
  function histReset() { hist = [snap()]; hPos = 0; histBtns(); }
  function histBtns() { $('btnUndo').disabled = hPos <= 0; $('btnRedo').disabled = hPos >= hist.length - 1; }
  function histGo(d) {
    if (exporting) return; clearTimeout(projTimer); if (d < 0) histPush();
    if (hPos + d < 0 || hPos + d >= hist.length) return;
    hPos += d; const z = JSON.parse(hist[hPos]); hLock = true;
    subs = z.subs; anims = z.anims; animSel = null; inT = z.inT; outT = z.outT; rangeMode = z.rangeMode; applyStyle(z.style);
    if (selIndex >= subs.length) selIndex = subs.length - 1;
    if (emoSub) { emoSub = null; $('emoBox').style.display = 'none'; }
    syncRange(); renderList(); if (drawAnims) drawAnims(); queuePv(); saveProject(); clearTimeout(projTimer); histBtns();
    setTimeout(() => { hLock = false; clearTimeout(projTimer); }, 0);
  }
  $('btnUndo').onclick = () => histGo(-1); $('btnRedo').onclick = () => histGo(1);
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || !/^(KeyZ|KeyY)$/.test(e.code)) return;
    const a = document.activeElement; if (a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && a.type === 'text'))) return; // al escribir, deshace el texto
    e.preventDefault(); histGo(e.code === 'KeyY' || e.shiftKey ? 1 : -1);
  });
  function queueProject() { clearTimeout(projTimer); projTimer = setTimeout(() => { histPush(); saveProject(); }, 400); }
  // cada video guarda su propio trabajo: subtítulos, estilo, marca, muestras, entrada/salida y dónde quedó el cabezal
  function saveProject() {
    if (!media) return;
    try {
      localStorage.setItem('cs_proj:' + media.path.toLowerCase(), JSON.stringify({
        subs, anims, style: collectStyle(), brand: $('preset').value, palette, inT, outT, rangeMode, pos: vid.currentTime || 0, t: Date.now()
      }, clean));
    } catch (e) {}
  }

  // ---------- entrada / salida: exportar solo una parte ----------
  var inT = null, outT = null, rangeMode = 'all';
  function getRange() {
    const D = duration();
    if (rangeMode === 'io' && (inT !== null || outT !== null)) {
      const a = Math.max(0, inT !== null ? inT : 0), b = Math.min(D, outT !== null ? outT : D);
      if (b - a > 0.05) return { a, b, part: true };
    }
    return { a: 0, b: D, part: false };
  }
  function syncRange() {
    const r = $('tlRange'), has = inT !== null || outT !== null;
    if (has && pps) {
      const a = inT !== null ? inT : 0, b = outT !== null ? outT : duration();
      r.style.display = 'block'; r.style.left = (a * pps) + 'px'; r.style.width = Math.max(2, (b - a) * pps) + 'px';
      r.style.borderLeftColor = inT !== null ? '' : 'transparent'; r.style.borderRightColor = outT !== null ? '' : 'transparent';
    } else r.style.display = 'none';
    document.querySelectorAll('#rangeSeg button').forEach((b) => b.classList.toggle('on', b.dataset.r === (has ? rangeMode : 'all')));
    $('rangeSeg').querySelector('[data-r="io"]').disabled = !has;
    updateExpInfo();
  }
  function markIn() { inT = Math.round(curTime() * 100) / 100; if (outT !== null && outT <= inT) outT = null; rangeMode = 'io'; syncRange(); queueProject(); }
  function markOut() { outT = Math.round(curTime() * 100) / 100; if (inT !== null && inT >= outT) inT = null; rangeMode = 'io'; syncRange(); queueProject(); }
  $('btnIn').onclick = markIn; $('btnOutMark').onclick = markOut;
  $('btnClearIO').onclick = () => { inT = outT = null; rangeMode = 'all'; syncRange(); queueProject(); };
  document.querySelectorAll('#rangeSeg button').forEach((b) => { b.onclick = () => { rangeMode = b.dataset.r; syncRange(); queueProject(); }; });
  function renderList() {
    const caps = $('caps').checked, list = $('list');
    list.innerHTML = '';
    $('listTitle').textContent = 'Subtítulos' + (subs.length ? ' (' + subs.length + ')' : '');
    if (!subs.length) {
      const d = document.createElement('div'); d.className = 'empty';
      d.textContent = media ? 'Pulsa "Transcribir" o carga un .txt / .srt.' : 'Abre un video o audio para empezar.';
      list.appendChild(d); renderTimeline(); queuePv(); foldVid(); return;
    }
    subs.forEach((s, idx) => {
      const row = document.createElement('div'); row.className = 'sub' + (isSel(s) ? ' on' : '');
      row.dataset.i = idx;
      const n = document.createElement('span'); n.className = 'n'; n.textContent = idx + 1;
      const tIn = (key) => {
        const inp = document.createElement('input'); inp.className = 'tm'; inp.value = fmtT(s[key]); inp.title = key === 'start' ? 'Entra' : 'Sale';
        inp.onchange = () => {
          const v = parseT(inp.value);
          const other = key === 'start' ? s.end : s.start;
          if (v === null || (key === 'start' ? v >= other : v <= other)) { inp.classList.add('bad'); return; }
          inp.classList.remove('bad');
          s[key] = v;
          if (key === 'start') { subs.sort((a, b) => a.start - b.start); selIndex = subs.indexOf(s); }
          changed();
        };
        inp.onclick = (e) => e.stopPropagation();
        return inp;
      };
      const ws = document.createElement('div'); ws.className = 'words';
      s.tokens.forEach((t) => {
        const w = document.createElement('span');
        if (t.emo) { const im = document.createElement('img'); w.className = 'w emo'; w.title = 'Ajustar emoji'; im.src = fileUrl(t.emo.f); w.appendChild(im); w.onclick = (e) => { e.stopPropagation(); openEmoji(s); }; ws.appendChild(w); return; }
        w.className = 'w' + (t.b ? ' b' : '');
        w.textContent = caps ? t.w.toLocaleUpperCase('es') : t.w;
        // clic = bold / regular (se espera un instante por si es doble clic = editar)
        w.onclick = (e) => {
          e.stopPropagation();
          if (e.detail > 1 || row._dbl) return;
          clearTimeout(w._t); if (emoSub && emoSub !== s) openEmoji(s);
          w._t = setTimeout(() => { if (row._dbl) return; t.b = !t.b; w.classList.toggle('b', t.b); selIndex = idx; seekTo(s); changed(); }, 230);
        };
        ws.appendChild(w);
      });
      (s.emos || []).forEach((e) => { const w = document.createElement('span'), im = document.createElement('img'); w.className = 'w emo'; w.title = 'Ajustar emoji'; w.style.opacity = '.8'; im.src = fileUrl(e.f); w.appendChild(im); w.onclick = (ev) => { ev.stopPropagation(); openEmoji(s); }; ws.appendChild(w); });
      const em = document.createElement('button'); em.className = 'emoAdd'; em.style.marginLeft = '0'; em.innerHTML = '<img src="emoji/1f60a.png" alt=""><span>Emoji</span>'; em.title = 'Poner un emoji en esta línea'; em.onclick = (e) => { e.stopPropagation(); openEmoji(s); };
      const ed = document.createElement('button'); ed.className = 'ic'; ed.textContent = '✎'; ed.title = 'Editar texto';
      ed.onclick = (e) => {
        e.stopPropagation();
        const inp = document.createElement('input'); inp.className = 'edit'; inp.value = markText({ tokens: s.tokens.filter((t) => !t.emo) });
        ws.replaceWith(inp); inp.focus(); if (emoSub && emoSub !== s) openEmoji(s);
        let done = false;
        const commit = (ok) => {
          if (done) return; done = true; editing = null;
          const tk = tokenize(inp.value.trim());
          if (ok && tk.length) {
            const same = tk.length === s.tokens.filter((t) => !t.emo).length;
            const keep = s.tokens.map((t, i) => [t, i]).filter((x) => x[0].emo);
            s.tokens = tk; keep.forEach((x) => s.tokens.splice(Math.min(x[1], s.tokens.length), 0, x[0]));
            if (!same) delete s.wordStarts;
            typedEmoji(s);
          }
          changed();
        };
        inp.onkeydown = (ev) => { if (ev.key === 'Enter') commit(true); else if (ev.key === 'Escape') commit(false); };
        editing = { s, inp, commit };
        inp.onblur = () => { setTimeout(() => commit(true), 160); }; // espera a que termine el clic: si no, el botón pulsado desaparecía
        inp.onclick = (ev) => ev.stopPropagation();
      };
      const add = document.createElement('button'); add.className = 'ic'; add.textContent = '+'; add.title = 'Agregar un subtítulo después de este';
      add.onclick = (e) => { e.stopPropagation(); insertAfter(idx); };
      const del = document.createElement('button'); del.className = 'ic'; del.textContent = '×'; del.title = 'Borrar este subtítulo';
      del.onclick = (e) => { e.stopPropagation(); subs.splice(idx, 1); if (selIndex >= subs.length) selIndex = subs.length - 1; changed(); };
      row.onclick = (e) => { pickSub(idx, e); if (e.ctrlKey || e.metaKey || e.shiftKey) return; seekTo(s); if (emoSub && emoSub !== s) openEmoji(s); };
      row.addEventListener('dragover', (e) => { if (!dragEmo) return; e.preventDefault(); e.stopPropagation(); document.querySelectorAll('.drop').forEach((x) => x.classList.remove('drop')); row.classList.add('drop'); const w = e.target.closest('.w'); if (w) w.classList.add('drop'); });
      row.addEventListener('drop', (e) => {
        if (!dragEmo) return; e.preventDefault(); e.stopPropagation();
        const w = e.target.closest('.w'), all = [...ws.querySelectorAll('.w')]; let k = s.tokens.length;
        if (w && all.indexOf(w) >= 0 && all.indexOf(w) < s.tokens.length) { const r = w.getBoundingClientRect(); k = all.indexOf(w) + (e.clientX > r.left + r.width / 2 ? 1 : 0); }
        const it = dragEmo; dragEmo = null; addEmoji(it, { s, mode: 'line', k });
      });
      // doble clic en la fila (o en su bloque de la línea de tiempo) = editar el texto
      row._edit = () => { row._dbl = true; ws.querySelectorAll('.w').forEach((x) => clearTimeout(x._t)); if (ws.isConnected) ed.onclick({ stopPropagation() {} }); };
      row.ondblclick = (e) => { if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON') return; e.preventDefault(); row._edit(); };
      row.append(n, tIn('start'), tIn('end'), ws, em, ed, add, del);
      list.appendChild(row);
    });
    renderTimeline();
    queuePv();
    foldVid();
  }
  // varios a la vez: Ctrl+clic suma o quita, Mayús+clic elige un tramo, arrastrar en vacío de la línea de tiempo = recuadro
  let selSet = new Set();
  const isSel = (s) => selSet.has(s) || subs[selIndex] === s;
  function pickSub(idx, e) {
    const s = subs[idx]; if (!s) return;
    if (e && (e.ctrlKey || e.metaKey)) { if (subs[selIndex] && !selSet.size) selSet.add(subs[selIndex]); if (selSet.has(s)) selSet.delete(s); else selSet.add(s); }
    else if (e && e.shiftKey && subs[selIndex]) { const a = Math.min(selIndex, idx), b = Math.max(selIndex, idx); selSet = new Set(subs.slice(a, b + 1)); }
    else selSet.clear();
    selIndex = idx; markRow(); selNote();
  }
  function selNote() { const n = selSet.size; $('tlSel').textContent = n > 1 ? n + ' subtítulos elegidos · arrástralos juntos · Supr borra · Esc suelta' : ''; }
  function markRow() {
    document.querySelectorAll('#list .sub').forEach((r) => r.classList.toggle('on', isSel(subs[+r.dataset.i])));
    document.querySelectorAll('#tlTrack .blk').forEach((b) => b.classList.toggle('on', isSel(subs[+b.dataset.i])));
  }

  // ---------- línea de tiempo: mover, recortar, cortar y unir ----------
  let pps = 0, tlFitMode = true; // píxeles por segundo
  const tl = $('tl');
  function tlFit() { pps = Math.max(4, (tl.clientWidth - 4) / Math.max(1, duration())); }
  function renderTimeline() {
    if (tlFitMode || !pps) tlFit();
    const D = duration(), inner = $('tlInner');
    inner.style.width = Math.max(tl.clientWidth, Math.ceil(D * pps) + 20) + 'px';
    // regla: una marca cada 1, 2, 5, 10, 30 o 60 s según el zoom
    const step = [0.5, 1, 2, 5, 10, 15, 30, 60, 120].find((s) => s * pps >= 64) || 300;
    const rul = $('tlRuler'); rul.innerHTML = '';
    for (let t = 0; t <= D + 0.001; t += step) {
      const sp = document.createElement('span'); sp.style.left = (t * pps) + 'px';
      sp.textContent = step < 1 ? fmtT(t * 1000) : clock(t).replace(/\.\d+$/, ''); rul.appendChild(sp);
    }
    const tr = $('tlTrack'); tr.innerHTML = '';
    subs.forEach((s, i) => {
      const b = document.createElement('div'); b.className = 'blk' + (isSel(s) ? ' on' : ''); b.dataset.i = i;
      placeBlk(b, s);
      b.innerHTML = '<div class="h l"></div>' + s.tokens.map((t) => t.b ? '<b>' + esc(t.w) + '</b>' : esc(t.w)).join(' ') + '<div class="h r"></div>';
      b.title = fmtT(s.start) + ' → ' + fmtT(s.end);
      b.addEventListener('pointerdown', (e) => blkDrag(e, b, s));
      b.addEventListener('dblclick', () => {
        const row = document.querySelector('#list .sub[data-i="' + i + '"]');
        if (row) { selIndex = i; markRow(); row.scrollIntoView({ block: 'nearest' }); row._edit(); }
      });
      tr.appendChild(b);
    });
    if (drawAnims) drawAnims(true);
    tlHeight();
    moveHead();
    syncRange();
  }
  const esc = (x) => x.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  function placeBlk(b, s) { b.style.left = (s.start / 1000 * pps) + 'px'; b.style.width = Math.max(4, (s.end - s.start) / 1000 * pps) + 'px'; }
  function moveHead(follow) {
    const x = curTime() * pps;
    $('tlHead').style.left = x + 'px';
    if (follow && (x < tl.scrollLeft || x > tl.scrollLeft + tl.clientWidth - 30)) tl.scrollLeft = x - 40;
  }
  function blkDrag(e, b, s) {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    if (e.ctrlKey || e.metaKey || e.shiftKey) { pickSub(subs.indexOf(s), e); return; }
    if (selSet.size > 1 && selSet.has(s) && !e.target.classList.contains('h')) { groupDrag(e, b); return; }
    selSet.clear(); selNote();
    const i = subs.indexOf(s), prev = subs[i - 1], next = subs[i + 1];
    const mode = e.target.classList.contains('l') ? 'l' : e.target.classList.contains('r') ? 'r' : 'm';
    const x0 = e.clientX, s0 = s.start, e0 = s.end, MIN = 200;
    const lo = prev ? prev.end : 0, hi = next ? next.start : duration() * 1000;
    const head = curTime() * 1000;
    const snap = (v) => Math.abs(v - head) * pps / 1000 < 8 ? Math.round(head) : v; // se pega al cabezal
    let moved = false;
    selIndex = i; markRow();
    b.setPointerCapture(e.pointerId);
    b.onpointermove = (ev) => {
      const d = (ev.clientX - x0) / pps * 1000;
      if (!moved && Math.abs(ev.clientX - x0) < 3) return;
      moved = true;
      if (mode === 'm') { const len = e0 - s0; let st = snap(s0 + d); st = Math.max(lo, Math.min(hi - len, st)); s.start = Math.round(st); s.end = Math.round(st + len); }
      else if (mode === 'l') s.start = Math.round(Math.max(lo, Math.min(s.end - MIN, snap(s0 + d))));
      else s.end = Math.round(Math.min(hi, Math.max(s.start + MIN, snap(e0 + d))));
      placeBlk(b, s); b.title = fmtT(s.start) + ' → ' + fmtT(s.end);
      if (!media) vT = (mode === 'r' ? s.end : s.start) / 1000; else vid.currentTime = (mode === 'r' ? s.end - 1 : s.start) / 1000;
      queuePv();
    };
    b.onpointerup = (ev) => {
      b.onpointermove = b.onpointerup = null;
      if (!moved) { const r = $('tlInner').getBoundingClientRect(); seekT((ev.clientX - r.left) / pps); return; }
      // con un cambio de duración las palabras se reparten de nuevo (si el texto se movió entero, se conservan)
      if (mode !== 'm' && s.wordStarts) { const k = (s.end - s.start) / (e0 - s0); if (mode === 'l') { const off = (s.start - s0) / 1000; s.wordStarts = s.wordStarts.map((w) => Math.max(0, w - off)); } else if (k < 1) s.wordStarts = s.wordStarts.map((w) => w * k); }
      changed();
    };
  }
  function groupDrag(e, b) {
    const G = subs.filter((q) => selSet.has(q)), st0 = G.map((q) => [q.start, q.end]), x0 = e.clientX; let lo = -Infinity, hi = Infinity, moved = false;
    G.forEach((q) => { const i = subs.indexOf(q); let p = i - 1; while (p >= 0 && selSet.has(subs[p])) p--; let n = i + 1; while (n < subs.length && selSet.has(subs[n])) n++;
      lo = Math.max(lo, (p >= 0 ? subs[p].end : 0) - q.start); hi = Math.min(hi, (n < subs.length ? subs[n].start : duration() * 1000) - q.end); });
    b.setPointerCapture(e.pointerId);
    b.onpointermove = (ev) => { if (!moved && Math.abs(ev.clientX - x0) < 3) return; moved = true; const d = Math.round(Math.max(lo, Math.min(hi, (ev.clientX - x0) / pps * 1000)));
      G.forEach((q, k) => { q.start = st0[k][0] + d; q.end = st0[k][1] + d; }); document.querySelectorAll('#tlTrack .blk').forEach((x) => placeBlk(x, subs[+x.dataset.i])); queuePv(); };
    b.onpointerup = () => { b.onpointermove = b.onpointerup = null; if (moved) changed(); };
  }
  // recuadro: elige los bloques que toca (subtítulos y animaciones)
  $('tlInner').addEventListener('pointerdown', (e) => {
    if (!(e.target.id === 'tlTrack' || e.target.id === 'tlAnim' || e.target.id === 'tlInner') || e.button !== 0) return;
    const r = $('tlInner').getBoundingClientRect(), x0 = e.clientX - r.left, y0 = e.clientY - r.top, box = $('tlBox'); let moved = false;
    const mv = (v) => { const x = v.clientX - r.left, y = v.clientY - r.top; if (!moved && Math.abs(x - x0) < 5) return; moved = true;
      Object.assign(box.style, { display: 'block', left: Math.min(x, x0) + 'px', top: Math.min(y, y0) + 'px', width: Math.abs(x - x0) + 'px', height: Math.abs(y - y0) + 'px' }); };
    const up = (v) => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); if (!moved) return;
      const bb = box.getBoundingClientRect(); box.style.display = 'none'; const hit = (el) => { const q = el.getBoundingClientRect(); return q.right > bb.left && q.left < bb.right && q.bottom > bb.top && q.top < bb.bottom; };
      const add = v.ctrlKey || v.shiftKey; if (!add) selSet.clear();
      document.querySelectorAll('#tlTrack .blk').forEach((x) => { if (hit(x)) selSet.add(subs[+x.dataset.i]); });
      const hs = [...selSet]; if (hs.length) selIndex = subs.indexOf(hs[hs.length - 1]); if (selSet.size === 1) selSet.clear();
      if (window.CS_anim) window.CS_anim.box(hit, add);
      markRow(); selNote(); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  }, true);
  // alto de la línea de tiempo
  let tlUserH = 0; try { tlUserH = +localStorage.getItem('cs_tlh') || 0; } catch (e) {}
  function tlHeight() { const ln = +getComputedStyle(tl).getPropertyValue('--lanes') || 1, need = 74 + (tl.classList.contains('an') ? ln * 22 + 2 : 0); tl.style.height = Math.max(need, tlUserH) + 'px'; }
  $('tlGrip').addEventListener('pointerdown', (e) => {
    e.preventDefault(); const y0 = e.clientY, h0 = tl.offsetHeight;
    const mv = (v) => { tlUserH = Math.max(60, Math.min(window.innerHeight * 0.6, h0 + v.clientY - y0)); tlHeight(); };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); try { localStorage.setItem('cs_tlh', Math.round(tlUserH)); } catch (e) {} queuePv(); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  });
  document.addEventListener('keydown', (e) => {
    const typing = /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName); if (typing) return;
    if (e.key === 'Escape') { selSet.clear(); markRow(); selNote(); if (window.CS_anim) window.CS_anim.clearSel(); }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (window.CS_anim && window.CS_anim.delSel()) { e.preventDefault(); return; }
      const del = selSet.size ? [...selSet] : []; if (!del.length) return; e.preventDefault();
      subs = subs.filter((q) => !selSet.has(q)); selSet.clear(); selIndex = Math.min(selIndex, subs.length - 1); selNote(); changed();
    }
  });
  function seekT(t) { t = Math.max(0, Math.min(duration(), t)); if (media) vid.currentTime = t; else vT = t; queuePv(); }
  $('tlTrack').addEventListener('pointerdown', (e) => { if (e.target.id === 'tlTrack') { const r = $('tlInner').getBoundingClientRect(); seekT((e.clientX - r.left) / pps); } });
  $('tlRuler').addEventListener('pointerdown', (e) => {
    const r = $('tlInner').getBoundingClientRect(), go = (ev) => seekT((ev.clientX - r.left) / pps);
    go(e); $('tlRuler').setPointerCapture(e.pointerId);
    $('tlRuler').onpointermove = go; $('tlRuler').onpointerup = () => { $('tlRuler').onpointermove = null; };
  });
  function zoom(f, cx) {
    const old = pps, mx = cx === undefined ? tl.clientWidth / 2 : cx, t = (tl.scrollLeft + mx) / old;
    tlFitMode = false; pps = Math.max(4, Math.min(600, pps * f)); renderTimeline(); tl.scrollLeft = t * pps - mx;
  }
  tl.addEventListener('wheel', (e) => {
    if (e.ctrlKey) { e.preventDefault(); zoom(e.deltaY < 0 ? 1.25 : 0.8, e.clientX - tl.getBoundingClientRect().left); }
    else if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.preventDefault(); tl.scrollLeft += e.deltaY; }
  }, { passive: false });
  $('tlIn').onclick = () => zoom(1.5); $('tlOut').onclick = () => zoom(1 / 1.5);
  $('tlFit').onclick = () => { tlFitMode = true; renderTimeline(); tl.scrollLeft = 0; };
  window.addEventListener('resize', () => { if (tlFitMode) renderTimeline(); });

  // cortar en el cabezal: las palabras que ya se dijeron quedan en el primero, el resto en el segundo
  function cutAtHead() {
    const T = Math.round(curTime() * 1000);
    const i = subs.findIndex((s) => s.start < T && T < s.end);
    if (i < 0) { status('Pon el cabezal dentro de un subtítulo para cortarlo.', 'err'); return; }
    const s = subs[i];
    if (T - s.start < 100 || s.end - T < 100) { status('El corte queda demasiado cerca del borde del subtítulo.', 'err'); return; }
    const tm = R.wordTimes(s), rel = (T - s.start) / 1000;
    let k = tm.findIndex((w) => w >= rel); if (k < 0) k = s.tokens.length;
    k = Math.max(1, Math.min(s.tokens.length - 1, k));
    const a = { start: s.start, end: T, tokens: s.tokens.slice(0, k).map((t) => Object.assign({}, t)) };
    const b = { start: T, end: s.end, tokens: s.tokens.slice(k).map((t) => Object.assign({}, t)) };
    if (s.tokens.length < 2) { b.tokens = a.tokens.map((t) => Object.assign({}, t)); }
    else if (s.wordStarts && s.wordStarts.length === s.tokens.length) {
      a.wordStarts = s.wordStarts.slice(0, k);
      b.wordStarts = s.wordStarts.slice(k).map((w) => Math.max(0, w - rel));
    }
    if (s.emos) { a.emos = s.emos; b.emos = s.emos.map((e) => Object.assign({}, e)); }
    subs.splice(i, 1, a, b); selIndex = i + 1;
    status('Subtítulo ' + (i + 1) + ' cortado en ' + fmtT(T) + '.', 'ok');
    changed();
  }
  function joinNext() {
    const i = selIndex >= 0 ? selIndex : subs.findIndex((s) => s.start <= curTime() * 1000 && curTime() * 1000 < s.end);
    const s = subs[i], n = subs[i + 1];
    if (!s || !n) { status('Elige un subtítulo que tenga otro después.', 'err'); return; }
    const m = { start: s.start, end: n.end, tokens: s.tokens.concat(n.tokens).map((t) => Object.assign({}, t)) };
    if (s.wordStarts && n.wordStarts && s.wordStarts.length === s.tokens.length && n.wordStarts.length === n.tokens.length)
      m.wordStarts = s.wordStarts.concat(n.wordStarts.map((w) => w + (n.start - s.start) / 1000));
    if (s.emos || n.emos) m.emos = (s.emos || []).concat(n.emos || []).slice(0, 4);
    subs.splice(i, 2, m); selIndex = i;
    changed();
  }
  $('btnCut').onclick = cutAtHead;
  $('btnJoin').onclick = joinNext;
  function insertAfter(idx) {
    const prev = subs[idx], next = subs[idx + 1];
    const st = prev ? prev.end : Math.round(curTime() * 1000);
    const en = Math.min(st + 1500, next ? Math.max(st + 300, next.start) : st + 1500);
    const s = { start: st, end: en, tokens: tokenize('Texto *nuevo*') };
    subs.splice(idx + 1, 0, s); subs.sort((a, b) => a.start - b.start);
    selIndex = subs.indexOf(s); changed(); seekTo(s);
  }
  $('btnAdd').onclick = () => {
    const ms = Math.round(curTime() * 1000);
    let idx = -1; subs.forEach((s, i) => { if (s.start <= ms) idx = i; });
    if (idx >= 0 && subs[idx].end > ms) { insertAfter(idx); return; }
    const next = subs[idx + 1];
    const s = { start: ms, end: next ? Math.max(ms + 300, Math.min(ms + 1500, next.start)) : ms + 1500, tokens: tokenize('Texto *nuevo*') };
    subs.splice(idx + 1, 0, s); selIndex = idx + 1; changed(); seekTo(s);
  };
  // transcripción como texto: una oración por línea con el código de tiempo de su inicio,
  // en el formato de capítulos de YouTube ([01:23] o [1:02:03])
  function plainText() {
    const tc = (sec) => { sec = Math.max(0, Math.floor(sec)); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60; return (h ? h + ':' + String(m).padStart(2, '0') : String(m).padStart(2, '0')) + ':' + String(s).padStart(2, '0'); };
    const lines = []; let cur = [], t0 = null;
    subs.forEach((s) => {
      const tm = R.wordTimes(s);
      s.tokens.forEach((t, i) => {
        if (t0 === null) t0 = s.start / 1000 + (tm[i] || 0);
        cur.push(t.w);
        if (/[.!?…]["»”')]*$/.test(t.w)) { lines.push('[' + tc(t0) + '] ' + cur.join(' ')); cur = []; t0 = null; }
      });
    });
    if (cur.length) lines.push('[' + tc(t0) + '] ' + cur.join(' '));
    return lines.join('\r\n') + '\r\n';
  }
  $('btnTxtOut').onclick = async () => {
    if (!subs.length) { status('No hay subtítulos para guardar.', 'err'); return; }
    const base = media ? path.join(path.dirname(media.path), path.parse(media.path).name + '.txt') : 'transcripcion.txt';
    const f = await ipcRenderer.invoke('save-dialog', { title: 'Guardar transcripción (.txt)', defaultPath: base, filters: [{ name: 'Texto', extensions: ['txt'] }] });
    if (!f) return;
    try { fs.writeFileSync(f, '﻿' + plainText(), 'utf8'); status('Transcripción guardada:\n' + f, 'ok'); } catch (e) { status(e.message, 'err'); }
  };
  $('btnSrt').onclick = async () => {
    if (!subs.length) { status('No hay subtítulos para guardar.', 'err'); return; }
    const base = media ? path.join(path.dirname(media.path), path.parse(media.path).name + '.srt') : 'subtitulos.srt';
    const f = await ipcRenderer.invoke('save-dialog', { title: 'Guardar .srt', defaultPath: base, filters: [{ name: 'SubRip', extensions: ['srt'] }] });
    if (!f) return;
    const tc = (ms) => { const h = Math.floor(ms / 3600000), m = Math.floor(ms % 3600000 / 60000), s = Math.floor(ms % 60000 / 1000), x = Math.round(ms % 1000); return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':') + ',' + String(x).padStart(3, '0'); };
    const txt = subs.map((s, i) => (i + 1) + '\r\n' + tc(s.start) + ' --> ' + tc(s.end) + '\r\n' + markText(s) + '\r\n').join('\r\n');
    try { fs.writeFileSync(f, '\uFEFF' + txt, 'utf8'); status('Guardado (las *asteriscos* marcan el bold):\n' + f, 'ok'); } catch (e) { status(e.message, 'err'); }
  };

  // ---------- reproductor y vista previa ----------
  const hms = (s) => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return h ? h + ' h ' + m + ' min' : m ? m + ' min ' + x + ' s' : x + ' s'; };
  const clock = (sec) => fmtT(sec * 1000);
  function outSize() {
    if (media && media.hasVideo) return { W: media.W, H: media.H, fps: media.fps, fpsStr: media.fpsStr };
    return pvFmt === 'v' ? { W: 1080, H: 1920, fps: 30, fpsStr: '30' } : { W: 1920, H: 1080, fps: 30, fpsStr: '30' };
  }
  function curTime() { return media ? (vid.currentTime || 0) : vT; }
  function duration() { return media ? media.dur : Math.max(1, subs.length ? subs[subs.length - 1].end / 1000 + 0.5 : 1); }
  function seekTo(s) {
    const t = s.start / 1000 + Math.min(0.6, (s.end - s.start) / 2000);
    if (media) { vid.currentTime = t; } else vT = t;
    queuePv();
  }
  function fitFrame() {
    const { W, H } = outSize();
    const st = $('stage'), aw = st.clientWidth - 16, ah = st.clientHeight - 16;
    const k = Math.min(aw / W, ah / H);
    const fw = Math.max(10, Math.floor(W * k)), fh = Math.max(10, Math.floor(H * k));
    const fr = $('frame');
    if (fr.style.width !== fw + 'px' || fr.style.height !== fh + 'px') { fr.style.width = fw + 'px'; fr.style.height = fh + 'px'; }
    const dpr = (window.devicePixelRatio || 1) * Math.min(zoom || 1, 4); // con zoom, el cuadro se dibuja con más detalle
    const cw = Math.round(fw * dpr), ch = Math.round(fh * dpr);
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
  }
  // ---------- zoom del video (solo para ver de cerca; no cambia la exportación)
  var zoom = 1, panX = 0, panY = 0;
  function setZoom(z, cx, cy) {
    const fr = $('frame'), st = $('stage');
    z = Math.max(1, Math.min(8, z));
    if (z === 1) { panX = panY = 0; }
    else {
      const sr = st.getBoundingClientRect(), ox = fr.offsetLeft, oy = fr.offsetTop;
      const px = cx === undefined ? sr.width / 2 : cx - sr.left, py = cy === undefined ? sr.height / 2 : cy - sr.top;
      const lx = (px - ox - panX) / zoom, ly = (py - oy - panY) / zoom;
      panX = px - ox - lx * z; panY = py - oy - ly * z;
    }
    zoom = z; applyZoom(); fitFrame(); queuePv();
  }
  function applyZoom() {
    const fr = $('frame'), st = $('stage');
    if (zoom > 1) { // que el cuadro no se salga del todo del visor
      const fw = fr.offsetWidth * zoom, fh = fr.offsetHeight * zoom, ox = fr.offsetLeft, oy = fr.offsetTop;
      panX = Math.min(-ox + st.clientWidth - 40, Math.max(-ox - fw + 40, panX)); panY = Math.min(-oy + st.clientHeight - 40, Math.max(-oy - fh + 40, panY));
    }
    fr.style.transformOrigin = '0 0';
    fr.style.transform = zoom === 1 ? '' : 'translate(' + panX + 'px,' + panY + 'px) scale(' + zoom + ')';
    $('zFit').textContent = Math.round(zoom * 100) + '%';
    $('stage').classList.toggle('zoomed', zoom > 1);
  }
  $('zIn').onclick = () => setZoom(zoom * 1.25);
  $('zOut').onclick = () => setZoom(zoom / 1.25);
  $('zFit').onclick = () => setZoom(1);
  // Ctrl + rueda sobre el video = zoom donde está el ratón (la rueda sola sigue cambiando el tamaño del emoji)
  $('stage').addEventListener('wheel', (e) => { if (!(e.ctrlKey || e.metaKey)) return; e.preventDefault(); e.stopPropagation(); setZoom(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY); }, { capture: true, passive: false });
  // con zoom: arrastrar con el botón central, o con Alt, mueve la vista
  $('stage').addEventListener('pointerdown', (e) => {
    if (zoom === 1 || !(e.button === 1 || (e.button === 0 && e.altKey))) return;
    e.preventDefault(); e.stopPropagation();
    const x0 = e.clientX, y0 = e.clientY, p0 = [panX, panY];
    const m = (v) => { panX = p0[0] + v.clientX - x0; panY = p0[1] + v.clientY - y0; applyZoom(); };
    const u = () => { removeEventListener('pointermove', m); removeEventListener('pointerup', u); };
    addEventListener('pointermove', m); addEventListener('pointerup', u);
  }, true);
  let pvRaf = 0;
  function queuePv() { if (!pvRaf) pvRaf = requestAnimationFrame(drawPv); }
  const SAMPLE = { start: 0, end: 3000, tokens: (localStorage.getItem('sb_lang') === 'en'
    ? [{ w: 'When' }, { w: 'the' }, { w: 'water' }, { w: 'boils', b: true }, { w: 'down,' }]
    : [{ w: 'Cuando' }, { w: 'se' }, { w: 'hierve', b: true }, { w: 'el' }, { w: 'agua,' }]) };
  function drawPv() {
    pvRaf = 0;
    if (exporting) return;
    syncHex();
    fitFrame();
    const { W, H, fps } = outSize();
    const ctx = cv.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    const k = cv.width / W;
    // zona segura 9:16 (solo en la vista previa)
    if (H > W && $('safeZone').checked) {
      ctx.fillStyle = 'rgba(255,70,70,.16)';
      ctx.fillRect(0, 0, cv.width, cv.height * 0.14);
      ctx.fillRect(0, cv.height * 0.78, cv.width, cv.height * 0.22);
      ctx.fillRect(cv.width * 0.87, cv.height * 0.14, cv.width * 0.13, cv.height * 0.64);
    }
    const T = curTime(), st = curStyle();
    if (!subs.length && anims.length) { /* solo animaciones */ } else if (!subs.length) R.drawSub(ctx, SAMPLE, 10, st, W, H, fps, k);
    else {
      const s = R.activeAt(subs, T);
      if (s) {
        R.drawSub(ctx, s, T - s.start / 1000, st, W, H, fps, k);
        const i = subs.indexOf(s);
        if (i !== selIndex) { selIndex = i; markRow(); const row = document.querySelector('#list .sub.on'); if (row && !vid.paused) row.scrollIntoView({ block: 'nearest' }); }
      }
    }
    if (anims.length) window.CapAnims.draw(ctx, anims, animT === null ? T : animT, W, H, fps, k);
    if (animSel && vid.paused) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; const px = W * animSel.x / 100 * k, py = H * animSel.y / 100 * k; ctx.beginPath(); ctx.arc(px, py, 9, 0, 7); ctx.moveTo(px - 14, py); ctx.lineTo(px + 14, py); ctx.moveTo(px, py - 14); ctx.lineTo(px, py + 14); ctx.stroke(); }
    $('tcNow').textContent = clock(T) + ' / ' + clock(duration());
    moveHead(media && !vid.paused);
    if (document.activeElement !== $('scrub')) $('scrub').value = Math.round(T / duration() * 1000);
    $('btnPlay').textContent = vid.paused ? '▶' : '❚❚';
    if (media && !vid.paused) queuePv();
  }
  $('btnPlay').onclick = () => { if (!media) return; if (vid.paused) vid.play(); else vid.pause(); queuePv(); };
  $('scrub').oninput = () => { const t = +$('scrub').value / 1000 * duration(); if (media) vid.currentTime = t; else vT = t; queuePv(); };
  vid.addEventListener('seeked', queuePv); vid.addEventListener('timeupdate', queuePv);
  vid.addEventListener('play', queuePv); vid.addEventListener('pause', queuePv);
  document.querySelectorAll('#pvFmt button').forEach((b) => { b.onclick = () => { pvFmt = b.dataset.f; syncFmtSeg(); save(); queuePv(); }; });
  function syncFmtSeg() {
    document.querySelectorAll('#pvFmt button').forEach((b) => b.classList.toggle('on', b.dataset.f === pvFmt));
    $('pvFmt').style.display = (media && media.hasVideo) ? 'none' : '';
    updateExpInfo();
  }
  document.addEventListener('keydown', (e) => {
    const typing = /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName);
    if (e.code === 'Space' && !typing && document.activeElement.tagName !== 'BUTTON') { e.preventDefault(); $('btnPlay').onclick(); }
    if (e.code === 'KeyC' && !typing && !e.ctrlKey && !e.metaKey && !window.CapPicker.isOpen()) { e.preventDefault(); cutAtHead(); }
    if (e.code === 'KeyI' && !typing && !e.ctrlKey && !e.metaKey) { e.preventDefault(); markIn(); }
    if (e.code === 'KeyO' && !typing && !e.ctrlKey && !e.metaKey) { e.preventDefault(); markOut(); }
  });
  document.addEventListener('input', () => queuePv());
  document.addEventListener('change', () => queuePv());
  window.addEventListener('resize', queuePv);

  // ---------- ffmpeg ----------
  let ffProc = null;
  function runFfmpeg(args, onLine) {
    return new Promise((res, rej) => {
      const p = cp.spawn(INFO.ffmpeg, args, { windowsHide: true });
      ffProc = p;
      let err = '';
      p.stderr.on('data', (d) => { const t = d.toString(); err += t; if (err.length > 20000) err = err.slice(-10000); if (onLine) t.split(/\r|\n/).forEach(onLine); });
      p.on('error', (e) => { ffProc = null; rej(e); });
      p.on('close', (code) => { ffProc = null; if (code === 0) res(err); else rej(Object.assign(new Error('ffmpeg terminó con error ' + code + '\n' + err.trim().split(/\r?\n/).slice(-3).join('\n')), { log: err })); });
    });
  }
  // lee tamaño, fps y duración (ffmpeg -i siempre "falla" sin salida: se usa el texto)
  async function probe(file) {
    let log = '';
    try { log = await runFfmpeg(['-hide_banner', '-i', file]); } catch (e) { log = e.log || ''; }
    const d = log.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
    const dur = d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : 0;
    const vl = log.split(/\r?\n/).find((l) => /Stream #.*Video:/.test(l) && !/attached pic/.test(l));
    const hasAudio = /Stream #.*Audio:/.test(log);
    if (!vl) return { dur, hasVideo: false, hasAudio };
    const sz = vl.match(/,\s*(\d{2,5})x(\d{2,5})[\s,\[]/);
    let W = sz ? +sz[1] : 1920, H = sz ? +sz[2] : 1080;
    const rot = log.match(/rotation of (-?\d+(?:\.\d+)?) degrees/) || log.match(/rotate\s*:\s*(-?\d+)/);
    if (rot && Math.abs(Math.round(+rot[1])) % 180 === 90) { const t = W; W = H; H = t; }
    const fm = vl.match(/([\d.]+)\s*fps/) || vl.match(/([\d.]+)\s*tbr/);
    let f = fm ? +fm[1] : 30;
    const NTSC = { 23.98: '24000/1001', 23.976: '24000/1001', 29.97: '30000/1001', 47.95: '48000/1001', 59.94: '60000/1001', 119.88: '120000/1001' };
    let fpsStr;
    if (NTSC[f]) { fpsStr = NTSC[f]; const [a, b] = fpsStr.split('/'); f = a / b; }
    else if (Math.abs(f - Math.round(f)) < 0.06) { f = Math.round(f); fpsStr = String(f); }
    else fpsStr = String(f);
    if (!(f > 1 && f < 300)) { f = 30; fpsStr = '30'; }
    return { dur, hasVideo: true, hasAudio, W: W + (W % 2), H: H + (H % 2), fps: f, fpsStr };
  }

  // ---------- abrir video o audio ----------
  async function openMedia(file) {
    if (exporting || wBusy) { status('Espera a que termine la exportación o la transcripción para cambiar de video.', 'err'); return; }
    if (media && media.path.toLowerCase() === file.toLowerCase()) return;
    if (!fs.existsSync(file)) { status('No encuentro el archivo:\n' + file + '\n(¿se movió o se borró?)', 'err'); closeTab(file); return; }
    $('mediaInfo').textContent = 'Leyendo ' + path.basename(file) + '…';
    let info;
    try { info = await probe(file); } catch (e) { $('mediaInfo').textContent = 'No pude leer el archivo: ' + e.message; return; }
    if (!info.dur || (!info.hasVideo && !info.hasAudio)) { $('mediaInfo').textContent = 'Ese archivo no tiene video ni audio que se pueda leer.'; return; }
    clearTimeout(projTimer); if (media) saveProject(); // guarda la pestaña que se deja
    if (media && media.proxy) { try { fs.unlinkSync(media.proxy); } catch (e) {} }
    media = Object.assign({ path: file }, info);
    vid.pause();
    vid.src = pathToFileURL(file).href;
    $('dropHint').style.display = 'none';
    const desc = path.basename(file) + ' · ' + (info.hasVideo ? info.W + '×' + info.H + ' · ' + (Math.round(info.fps * 100) / 100) + ' fps · ' : 'solo audio · ') + hms(info.dur);
    $('mediaInfo').textContent = desc;
    // pestaña
    if (!tabs.some((t) => t.toLowerCase() === file.toLowerCase())) tabs.push(file);
    activeTab = file; storeTabs();
    // proyecto guardado de este archivo: subtítulos, estilo, marca, entrada/salida y posición
    subs = []; anims = []; animSel = null; selIndex = -1; inT = outT = null; rangeMode = 'all';
    let pos = 0;
    try {
      const pj = JSON.parse(localStorage.getItem('cs_proj:' + file.toLowerCase()) || 'null');
      if (pj) {
        if (Array.isArray(pj.subs)) subs = pj.subs;
        if (Array.isArray(pj.anims)) anims = pj.anims;
        if (pj.style) { applyStyle(pj.style); if (pj.brand !== undefined && getPresets()[pj.brand]) { $('preset').value = pj.brand; renderBrandBar(); } }
        if (Array.isArray(pj.palette) && pj.palette.length) { palette = pj.palette.slice(); renderSwatches(); }
        inT = typeof pj.inT === 'number' ? pj.inT : null; outT = typeof pj.outT === 'number' ? pj.outT : null;
        rangeMode = pj.rangeMode === 'io' ? 'io' : 'all';
        pos = +pj.pos || 0;
      }
      $('txtInfo').textContent = subs.length ? 'Subtítulos recuperados de la última sesión · ' + subs.length : '—';
    } catch (e) {}
    if (pos > 0) vid.addEventListener('loadedmetadata', () => { if (media && media.path === file) vid.currentTime = Math.min(pos, media.dur); }, { once: true });
    syncFmtSeg(); syncRange(); renderTabs(); renderList(); drawAnims(); queuePv(); clearTimeout(projTimer); histReset();
  }

  // ---------- pestañas: varios videos abiertos; se recuerdan al cerrar la app ----------
  let tabs = [], activeTab = '';
  function storeTabs() { try { localStorage.setItem('cs_tabs', JSON.stringify({ tabs, active: activeTab })); } catch (e) {} }
  function renderTabs() {
    const bar = $('tabs'); bar.innerHTML = '';
    tabs.forEach((p) => {
      const t = document.createElement('div'); t.className = 'tab' + (media && p.toLowerCase() === media.path.toLowerCase() ? ' on' : ''); t.title = p;
      const sp = document.createElement('span'); sp.textContent = path.basename(p);
      const x = document.createElement('b'); x.textContent = '×'; x.title = 'Cerrar (el trabajo queda guardado)';
      x.onclick = (e) => { e.stopPropagation(); closeTab(p); };
      t.onclick = () => openMedia(p);
      t.onauxclick = (e) => { if (e.button === 1) closeTab(p); };
      t.append(sp, x); bar.appendChild(t);
    });
    const add = document.createElement('button'); add.className = 'add'; add.textContent = '+ Abrir video'; add.title = 'Abrir otro video en una pestaña nueva';
    add.onclick = () => $('btnOpen').onclick();
    bar.appendChild(add);
  }
  function closeTab(p) {
    const i = tabs.findIndex((t) => t.toLowerCase() === p.toLowerCase());
    if (i < 0) return;
    const isActive = media && media.path.toLowerCase() === p.toLowerCase();
    if (isActive && (exporting || wBusy)) { status('Espera a que termine la exportación o la transcripción.', 'err'); return; }
    if (isActive) saveProject();
    tabs.splice(i, 1);
    if (isActive) {
      const next = tabs[i] || tabs[i - 1];
      if (media && media.proxy) { try { fs.unlinkSync(media.proxy); } catch (e) {} }
      media = null; subs = []; selIndex = -1; inT = outT = null; activeTab = '';
      vid.pause(); vid.removeAttribute('src'); vid.load();
      $('dropHint').style.display = ''; $('mediaInfo').textContent = '—'; $('txtInfo').textContent = '—';
      storeTabs(); renderTabs(); syncFmtSeg(); syncRange(); renderList();
      if (next) openMedia(next);
    } else { storeTabs(); renderTabs(); }
  }
  window.addEventListener('beforeunload', () => { saveProject(); storeTabs(); });
  // si Chromium no puede reproducir el códec (ProRes, HEVC, AVI…) se arma una copia liviana solo para la vista previa
  vid.addEventListener('error', async () => {
    if (!media || media.proxy || media.proxyBusy) return;
    media.proxyBusy = true;
    const m = media, proxy = path.join(os.tmpdir(), 'cs_proxy_' + Date.now() + '.mp4');
    const txt = $('mediaInfo').textContent;
    try {
      await runFfmpeg(['-y', '-hide_banner', '-i', m.path, '-vf', 'scale=-2:min(720\\,ih)', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '30', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', proxy],
        (l) => { const t = l.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/); if (t && media === m) $('mediaInfo').textContent = 'Preparando la vista previa… ' + Math.min(99, Math.round((+t[1] * 3600 + +t[2] * 60 + +t[3]) / m.dur * 100)) + '%'; });
      if (media !== m) { try { fs.unlinkSync(proxy); } catch (e) {} return; }
      m.proxy = proxy; vid.src = pathToFileURL(proxy).href; $('mediaInfo').textContent = txt;
    } catch (e) { if (media === m) $('mediaInfo').textContent = txt + '\nNo se puede previsualizar este archivo, pero sí transcribir y exportar.'; }
  });
  $('btnOpen').onclick = async () => {
    const r = await ipcRenderer.invoke('open-dialog', { title: 'Abrir video o audio', properties: ['openFile'],
      filters: [{ name: 'Video o audio', extensions: ['mp4', 'mov', 'm4v', 'mkv', 'webm', 'avi', 'mts', 'm2ts', 'mxf', 'wmv', 'flv', '3gp', 'mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg', 'opus', 'wma'] }, { name: 'Todos', extensions: ['*'] }] });
    if (r) openMedia(r[0]);
  };
  const stage = $('stage');
  ['dragenter', 'dragover'].forEach((ev) => stage.addEventListener(ev, (e) => { e.preventDefault(); stage.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach((ev) => stage.addEventListener(ev, (e) => { e.preventDefault(); stage.classList.remove('drag'); }));
  stage.addEventListener('drop', (e) => {
    const f = e.dataTransfer.files && e.dataTransfer.files[0];
    if (!f) return;
    const p = webUtils ? webUtils.getPathForFile(f) : f.path;
    if (/\.(txt|srt)$/i.test(p)) { status('Para cargar subtítulos usa "Cargar .txt / .srt".', 'err'); return; }
    if (p) openMedia(p);
  });
  document.addEventListener('dragover', (e) => e.preventDefault());
  document.addEventListener('drop', (e) => e.preventDefault());

  // =================== Transcripción con Whisper (whisper.cpp, local) ===================
  // Motor oficial de whisper.cpp: elige en tiempo de ejecución la variante para el CPU
  // (ggml-cpu-sandybridge.dll en CPUs con AVX y sin AVX2, como un Xeon E5 v2).
  // Se comparte carpeta con el panel Captionation: si ya bajó el modelo, no se vuelve a bajar.
  const W_ENGINE = { url: 'https://github.com/ggml-org/whisper.cpp/releases/download/b5454/whisper-blas-bin-x64.zip', exe: 'whisper\\Release\\whisper-cli.exe' };
  const W_MODELS = {
    small:  { file: 'ggml-small-q8_0.bin',          size: 264464607, sha: '49c8fb02b65e6049d5fa6c04f81f53b867b5ec9540406812c643f177317f779f' },
    medium: { file: 'ggml-medium-q8_0.bin',         size: 823369779, sha: '42a1ffcbe4167d224232443396968db4d02d4e8e87e213d3ee2e03095dea6502' },
    turbo:  { file: 'ggml-large-v3-turbo-q8_0.bin', size: 874188075, sha: '317eb69c11673c9de1e1f0d459b253999804ec71ac4c23c17ecf5fbe24e259a1' }
  };
  const W_MODEL_URL = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/';
  let wProc = null, wCancel = false, wBusy = false;
  function wSet(msg, pct, kind) { $('wStatus').textContent = msg; $('wStatus').className = 'msg ' + (kind || ''); if (pct !== undefined) $('wBar').style.width = Math.max(0, Math.min(100, pct)) + '%'; }
  const wBase = () => path.join(process.env.LOCALAPPDATA || os.homedir(), 'SubtitulosBold');
  const mb = (n) => (n / 1048576).toFixed(0) + ' MB';
  function wDownload(url, dest, onProg) {
    return new Promise((res, rej) => {
      const go = (u, n) => {
        const req = https.get(u, { headers: { 'User-Agent': 'CaptionationStudio' } }, (r) => {
          if ([301, 302, 303, 307, 308].includes(r.statusCode) && r.headers.location && n < 10) { r.resume(); go(new URL(r.headers.location, u).toString(), n + 1); return; }
          if (r.statusCode !== 200) { r.resume(); rej(new Error('HTTP ' + r.statusCode + ' al descargar')); return; }
          const total = +r.headers['content-length'] || 0; let got = 0;
          const out = fs.createWriteStream(dest);
          r.on('data', (c) => { got += c.length; if (wCancel) { req.destroy(); out.destroy(); rej(new Error('Cancelado')); } else if (onProg) onProg(got, total); });
          r.pipe(out);
          out.on('finish', () => out.close(() => res()));
          r.on('error', rej); out.on('error', rej);
        });
        req.on('error', rej);
      };
      go(url, 0);
    });
  }
  function wSha256(file) {
    const crypto = require('crypto');
    return new Promise((res, rej) => { const h = crypto.createHash('sha256'); fs.createReadStream(file).on('data', (d) => h.update(d)).on('end', () => res(h.digest('hex'))).on('error', rej); });
  }
  function wRun(exe, args, onErrLine, onOutLine) {
    return new Promise((res, rej) => {
      const p = cp.spawn(exe, args, { windowsHide: true, cwd: path.dirname(exe) });
      wProc = p;
      let err = '';
      p.stderr.on('data', (d) => { const t = d.toString(); err += t; if (err.length > 20000) err = err.slice(-10000); if (onErrLine) t.split(/\r?\n/).forEach(onErrLine); });
      p.stdout.on('data', (d) => { if (onOutLine) d.toString().split(/\r?\n/).forEach(onOutLine); });
      p.on('error', rej);
      p.on('close', (code) => { wProc = null; if (code === 0) res(); else rej(new Error(wCancel ? 'Cancelado' : 'whisper terminó con error ' + code + '\n' + err.split(/\r?\n/).slice(-4).join('\n'))); });
    });
  }
  async function wEnsureEngine() {
    const base = wBase(), exe = path.join(base, W_ENGINE.exe);
    if (fs.existsSync(exe)) return exe;
    fs.mkdirSync(base, { recursive: true });
    const zip = path.join(base, 'whisper-engine.zip');
    await wDownload(W_ENGINE.url, zip, (g, t) => wSet('Descargando el motor de transcripción… ' + mb(g) + (t ? ' de ' + mb(t) : ''), t ? g / t * 100 : 0));
    wSet('Instalando el motor…', 100);
    const q = (p) => "'" + p.replace(/'/g, "''") + "'";
    await new Promise((res, rej) => cp.execFile('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command',
      'Expand-Archive -LiteralPath ' + q(zip) + ' -DestinationPath ' + q(path.join(base, 'whisper')) + ' -Force'],
      { windowsHide: true }, (e) => (e ? rej(e) : res())));
    try { fs.unlinkSync(zip); } catch (e) {}
    if (!fs.existsSync(exe)) throw new Error('No se pudo instalar el motor de transcripción.');
    return exe;
  }
  async function wEnsureModel(key) {
    const m = W_MODELS[key], dir = path.join(wBase(), 'models'), file = path.join(dir, m.file);
    if (fs.existsSync(file) && fs.statSync(file).size === m.size) return file;
    fs.mkdirSync(dir, { recursive: true });
    const part = file + '.part';
    await wDownload(W_MODEL_URL + m.file, part, (g) => wSet('Descargando el modelo (solo la primera vez)… ' + mb(g) + ' de ' + mb(m.size), g / m.size * 100));
    wSet('Verificando el modelo…', 100);
    const h = await wSha256(part);
    if (h !== m.sha) { try { fs.unlinkSync(part); } catch (e) {} throw new Error('El modelo descargado no es válido (huella distinta). Intenta de nuevo.'); }
    fs.renameSync(part, file);
    return file;
  }

  // Agrupa palabras [{t, from, to} en ms] en subtítulos, sin terminar en conectores
  const CONN = new Set('a al ante con contra de del desde en entre hacia hasta para por sin sobre tras el la los las lo le les un una unos unas y e o u ni que se me te nos su sus mi mis tu tus es muy mas más pero como si cuando donde porque pues ya'.split(' '));
  function wSegment(words, maxChars) {
    const out = [];
    let cur = [];
    const len = (arr) => arr.reduce((a, w) => a + w.t.length + 1, -1);
    const flush = () => {
      if (!cur.length) return;
      const st = cur[0].from, en = cur[cur.length - 1].to;
      out.push({ start: st, end: Math.max(en, st + 400), tokens: cur.map((w) => ({ w: w.t, b: false })), wordStarts: cur.map((w) => (w.from - st) / 1000) });
      cur = [];
    };
    words.forEach((w) => {
      const prev = cur[cur.length - 1];
      if (prev) {
        const gap = w.from - prev.to;
        const would = len(cur) + 1 + w.t.length;
        const strongEnd = /[.!?…]$/.test(prev.t);
        const softEnd = /[,;:]$/.test(prev.t) && len(cur) >= maxChars * 0.5;
        if (gap > 600 || strongEnd || softEnd) flush();
        else if (would > maxChars) {
          const carry = [];
          while (cur.length > 1 && !/[.,;:!?…]$/.test(cur[cur.length - 1].t) && CONN.has(cur[cur.length - 1].t.toLowerCase().replace(/[^a-záéíóúüñ]/g, ''))) carry.unshift(cur.pop());
          flush(); cur = carry;
        }
      }
      cur.push(w);
    });
    flush();
    // si la pausa entre dos subtítulos es corta, el anterior se queda hasta que entra el siguiente
    for (let i = 0; i < out.length - 1; i++) {
      const gap = out[i + 1].start - out[i].end;
      if (gap > 0 && gap < 350) out[i].end = out[i + 1].start;
    }
    return out;
  }
  // Corrige palabras de marca mal escritas por parecido
  function wDist(a, b) {
    const d = []; for (let i = 0; i <= a.length; i++) { d[i] = [i]; } for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  }
  function wFixVocab(words, vocab) {
    const list = vocab.split(',').map((x) => x.trim()).filter((x) => x && !/\s/.test(x));
    words.forEach((w) => {
      const m = w.t.match(/^([¿¡"'(«]*)(.*?)([.,;:!?…"')»]*)$/);
      if (!m || !m[2]) return;
      const n = norm(m[2]);
      for (const v of list) {
        const nv = norm(v);
        if (n === nv) { w.t = m[1] + v + m[3]; return; }
        if (nv.length >= 4 && n[0] === nv[0] && n.length <= nv.length && nv.length - n.length <= 1 && wDist(n, nv) <= 1) { w.t = m[1] + v + m[3]; return; }
      }
    });
  }

  $('btnWhisperStop').onclick = () => {
    wCancel = true;
    if (wProc) { try { wProc.kill(); } catch (e) {} }
    if (ffProc && wBusy) { try { ffProc.kill(); } catch (e) {} }
  };
  $('btnWhisper').onclick = async () => {
    if (!media) { wSet('Primero abre un video o audio.', 0, 'err'); return; }
    if (!media.hasAudio) { wSet('Ese archivo no tiene audio.', 0, 'err'); return; }
    if (subs.length && !(await ipcRenderer.invoke('confirm', 'Ya hay ' + subs.length + ' subtítulos. ¿Reemplazarlos con una transcripción nueva?'))) return;
    wCancel = false; wBusy = true;
    $('btnWhisper').disabled = true; $('btnWhisperStop').style.display = '';
    $('wLive').textContent = '';
    let wav = null, outBase = null;
    const clean = () => { [wav, outBase && outBase + '.json'].forEach((f) => { try { if (f && fs.existsSync(f)) fs.unlinkSync(f); } catch (e) {} }); };
    try { fs.readdirSync(os.tmpdir()).filter((n) => /^cs_audio_\d+\.(wav|json)$/i.test(n)).forEach((n) => { try { fs.unlinkSync(path.join(os.tmpdir(), n)); } catch (e) {} }); } catch (e) {}
    try {
      const durS = media.dur;
      const exe = await wEnsureEngine();
      const model = await wEnsureModel($('wModel').value);
      if (wCancel) throw new Error('Cancelado');

      wav = path.join(os.tmpdir(), 'cs_audio_' + Date.now() + '.wav');
      wSet('Paso 1 de 2 · Extrayendo el audio…', 0);
      await runFfmpeg(['-y', '-hide_banner', '-i', media.path, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav], (l) => {
        const t = l.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
        if (t) { const p = (+t[1] * 3600 + +t[2] * 60 + +t[3]) / durS * 100; wSet('Paso 1 de 2 · Extrayendo el audio… ' + Math.min(100, Math.round(p)) + '%', p); }
      });
      if (wCancel) throw new Error('Cancelado');

      outBase = wav.replace(/\.wav$/i, '');
      const threads = Math.max(2, Math.min(16, (os.cpus() || []).length || 4));
      const args = ['-m', model, '-f', wav, '-l', $('wLang').value, '-ml', '1', '-sow', '-oj', '-of', outBase, '-pp', '-t', String(threads)];
      const vocab = $('wPrompt').value.trim();
      if (vocab) args.push('--prompt', 'En este video se menciona: ' + vocab + '.');
      const t0 = Date.now(); let pct = 0; const live = [];
      const show = () => {
        const el = (Date.now() - t0) / 1000;
        const eta = pct >= 2 ? ' · faltan ~' + hms(el * (100 - pct) / pct) : '';
        wSet('Paso 2 de 2 · Transcribiendo ' + hms(durS) + ' de audio… ' + pct + '% · ' + hms(el) + eta, pct);
      };
      const tick = setInterval(show, 1000); show();
      const toSec = (h, m, x) => +h * 3600 + +m * 60 + +x;
      try {
        await wRun(exe, args,
          (line) => { const m = line.match(/progress\s*=\s*(\d+)%/); if (m) pct = Math.max(pct, +m[1]); },
          (line) => {
            const m = line.match(/-->\s*(\d+):(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/); if (!m) return;
            pct = Math.max(pct, Math.min(99, Math.floor(toSec(m[1], m[2], m[3]) / durS * 100)));
            const w = m[4].trim(); if (w && !/^\[.*\]$/.test(w)) { live.push(w); if (live.length > 14) live.shift(); $('wLive').textContent = '… ' + live.join(' '); }
          });
      } finally { clearInterval(tick); }

      const json = JSON.parse(fs.readFileSync(outBase + '.json', 'utf8'));
      const words = [];
      (json.transcription || []).forEach((seg) => {
        const t = (seg.text || '').trim();
        if (!t || /^\[.*\]$|^\(.*\)$/.test(t)) return;
        t.split(/\s+/).forEach((p) => words.push({ t: p, from: seg.offsets.from, to: seg.offsets.to }));
      });
      if (!words.length) throw new Error('No se detectó voz en el audio.');
      if (vocab) wFixVocab(words, vocab);
      subs = wSegment(words, Math.max(8, +$('wMax').value || 26));
      applyRuleAll(); selIndex = -1; changed();
      $('txtInfo').textContent = 'Transcripción · ' + subs.length + ' subtítulos · ' + words.length + ' palabras';
      wSet('Listo: ' + subs.length + ' subtítulos. Revisa el bold y los textos en la lista y exporta.', 100, 'ok');
      $('wLive').textContent = '';
    } catch (e) {
      wSet((e && e.message) || String(e), 0, 'err');
    } finally {
      clean(); wBusy = false;
      $('btnWhisper').disabled = false; $('btnWhisperStop').style.display = 'none';
    }
  };

  // =================== Exportar ===================
  let expFmt = 'prores', lastOut = '', expCancel = false;
  const EXT = { prores: 'mov', webm: 'webm', burn: 'mp4' };
  function syncFmt() {
    document.querySelectorAll('.fmtOpt').forEach((o) => { const on = o.dataset.fmt === expFmt; o.classList.toggle('on', on); o.querySelector('input').checked = on; });
    updateExpInfo();
  }
  function updateExpInfo() {
    const { W, H, fpsStr, fps } = outSize();
    $('expInfo').textContent = W + '×' + H + ' · ' + (Math.round(fps * 100) / 100) + ' fps' + (fpsStr.includes('/') ? ' (' + fpsStr + ')' : '') + ' · ' + (getRange().part ? 'solo ' + clock(getRange().a) + ' → ' + clock(getRange().b) + ' (' + hms(getRange().b - getRange().a) + ')' : hms(duration())) +
      (media && media.hasVideo ? ' · igual que el video' : ' · formato ' + (pvFmt === 'v' ? '9:16' : '16:9'));
  }
  document.querySelectorAll('.fmtOpt').forEach((o) => { o.onclick = () => { expFmt = o.dataset.fmt; syncFmt(); save(); }; });
  $('btnExportStop').onclick = () => { expCancel = true; if (ffProc && exporting) { try { ffProc.stdin.destroy(); ffProc.kill(); } catch (e) {} } };
  $('btnShow').onclick = () => { if (lastOut) ipcRenderer.invoke('show-item', lastOut); };

  $('btnExport').onclick = async () => {
    if (exporting) return;
    if (!subs.length && !anims.length) { status('No hay subtítulos ni animaciones para exportar. Transcribe, carga un .txt / .srt o agrega una animación.', 'err'); return; }
    if (expFmt === 'burn' && !(media && media.hasVideo)) { status('Para exportarlo con todo encima hace falta abrir un video.', 'err'); return; }
    const rg0 = getRange(), tag = (t) => { t = Math.round(t); return String(Math.floor(t / 60)).padStart(2, '0') + 'm' + String(t % 60).padStart(2, '0') + 's'; };
    const name = (media ? path.parse(media.path).name : 'subtitulos') + '_captionation' + (rg0.part ? '_' + tag(rg0.a) + '-' + tag(rg0.b) : '');
    const dir0 = media ? path.dirname(media.path) : os.homedir();
    let out;
    if (expFmt === 'png') {
      const r = await ipcRenderer.invoke('open-dialog', { title: 'Elige dónde crear la carpeta de imágenes PNG', defaultPath: dir0, properties: ['openDirectory', 'createDirectory'] });
      if (!r) return;
      out = path.join(r[0], name + '_png'); let i = 2; while (fs.existsSync(out)) out = path.join(r[0], name + '_png_' + i++);
    } else {
      const ext = EXT[expFmt];
      out = await ipcRenderer.invoke('save-dialog', { title: 'Exportar', defaultPath: path.join(dir0, name + (expFmt === 'burn' ? '_quemado' : '') + '.' + ext), filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
      if (!out) return;
      if (!new RegExp('\\.' + ext + '$', 'i').test(out)) out += '.' + ext;
      if (media && path.resolve(out).toLowerCase() === path.resolve(media.path).toLowerCase()) { status('Elige otro nombre: no se puede reemplazar el video original.', 'err'); return; }
    }
    return runExport(expFmt, out);
  };

  async function runExport(fmt, out) {
    if (exporting) return false;
    if (fmt === 'burn' && !(media && media.hasVideo)) { status('Para exportarlo con todo encima hace falta abrir un video.', 'err'); return false; }
    const expFmt = fmt;
    const { W, H, fps, fpsStr } = outSize();
    let pattern, name = path.basename(out).replace(/_png(_\d+)?$/, '');
    if (expFmt === 'png') { fs.mkdirSync(out, { recursive: true }); pattern = path.join(out, name + '_%05d.png'); }
    const rg = getRange(), dur = rg.b - rg.a, nFrames = Math.max(1, Math.ceil(dur * fps - 1e-6));
    const raw = ['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', W + 'x' + H, '-r', fpsStr, '-i', 'pipe:0'];
    const head = ['-y', '-hide_banner', '-loglevel', 'error', '-stats'];
    let args;
    if (expFmt === 'prores') args = head.concat(raw, ['-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le', '-alpha_bits', '16', '-vendor', 'apl0', '-bits_per_mb', '8000', out]);
    else if (expFmt === 'webm') args = head.concat(raw, ['-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', '28', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '4', '-auto-alt-ref', '0', out]);
    else if (expFmt === 'png') args = head.concat(raw, ['-c:v', 'png', '-pix_fmt', 'rgba', '-start_number', '0', pattern]);
    else args = head.concat(rg.part ? ['-ss', rg.a.toFixed(3), '-t', dur.toFixed(3)] : [], ['-i', media.path], raw, ['-filter_complex', '[0:v][1:v]overlay=0:0:format=auto:eof_action=pass,format=yuv420p[v]',
      '-map', '[v]', '-map', '0:a?', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out]);

    exporting = true; expCancel = false; vid.pause();
    $('btnExport').disabled = true; $('btnExportStop').style.display = ''; $('btnShow').style.display = 'none';
    $('btnWhisper').disabled = true; $('btnOpen').disabled = true;
    const t0 = Date.now();
    const show = (n) => {
      const el = (Date.now() - t0) / 1000, p = n / nFrames;
      status('Exportando cuadro ' + n + ' de ' + nFrames + ' · ' + Math.round(p * 100) + '%' + (p > 0.02 ? ' · faltan ~' + hms(el * (1 - p) / p) : ''));
      $('eBar').style.width = (p * 100) + '%';
    };
    try {
      await loadFaces();
      await document.fonts.ready; await R.emoReady(subs); await window.CapAnims.ready(anims);
      const ec = document.createElement('canvas'); ec.width = W; ec.height = H;
      const ctx = ec.getContext('2d', { willReadFrequently: true });
      const style = curStyle();
      const blank = Buffer.alloc(W * H * 4);
      const proc = cp.spawn(INFO.ffmpeg, args, { windowsHide: true });
      ffProc = proc;
      let err = '';
      proc.stderr.on('data', (d) => { err += d.toString(); if (err.length > 20000) err = err.slice(-10000); });
      const closed = new Promise((res) => proc.on('close', res));
      let broken = false;
      proc.stdin.on('error', () => { broken = true; });
      const write = (buf) => new Promise((res) => { if (broken) { res(); return; } if (proc.stdin.write(buf)) res(); else proc.stdin.once('drain', res); });
      let lastShow = 0;
      for (let n = 0; n < nFrames; n++) {
        if (expCancel || broken) break;
        const T = rg.a + n / fps;
        const s = R.activeAt(subs, T);
        if (!s && !window.CapAnims.activeAt(anims, T, fps).length) await write(blank);
        else {
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, W, H);
          if (s) R.drawSub(ctx, s, T - s.start / 1000, style, W, H, fps, 1);
          if (anims.length) window.CapAnims.draw(ctx, anims, T, W, H, fps, 1);
          const img = ctx.getImageData(0, 0, W, H);
          await write(Buffer.from(img.data.buffer, img.data.byteOffset, img.data.byteLength));
        }
        if (Date.now() - lastShow > 250) { lastShow = Date.now(); show(n); await new Promise((r) => setTimeout(r, 0)); }
      }
      try { proc.stdin.end(); } catch (e) {}
      const code = await closed;
      ffProc = null;
      if (expCancel) throw new Error('Cancelado');
      if (code !== 0) throw new Error('ffmpeg terminó con error ' + code + '\n' + err.trim().split(/\r?\n/).filter((l) => !/^frame=/.test(l)).slice(-4).join('\n'));
      lastOut = expFmt === 'png' ? path.join(out, name + '_00000.png') : out;
      $('eBar').style.width = '100%';
      status('Listo en ' + hms((Date.now() - t0) / 1000) + ':\n' + out +
        (rg.part ? '\nEs solo el tramo ' + clock(rg.a) + ' → ' + clock(rg.b) + ': ponlo en ' + clock(rg.a) + ' de tu línea de tiempo.' : '') + (expFmt === 'png' ? '\n(' + nFrames + ' imágenes PNG, ' + (Math.round(fps * 100) / 100) + ' fps)' : ''), 'ok');
      $('btnShow').style.display = '';
      return true;
    } catch (e) {
      status((e && e.message) || String(e), 'err');
      $('eBar').style.width = '0';
      if (expCancel && expFmt !== 'png') { try { fs.unlinkSync(out); } catch (e2) {} }
      return false;
    } finally {
      exporting = false; ffProc = null;
      $('btnExport').disabled = false; $('btnExportStop').style.display = 'none';
      $('btnWhisper').disabled = false; $('btnOpen').disabled = false;
      queuePv();
    }
  }
  // =================== Clips (mismo motor que el panel: clips.js y cut.js) ===================
  const L_ENGINE = { url: 'https://github.com/ggml-org/llama.cpp/releases/download/b12966/llama-b12966-bin-win-vulkan-x64.zip', size: 38595223, sha: '5803fbd79b68de51b2ad75fa86002807c1d2112c43bba9fe3d4460a0afcbe5ff' };
  const L_MODEL = { url: 'https://huggingface.co/Qwen/Qwen3-4B-GGUF/resolve/bc640142c66e1fdd12af0bd68f40445458f3869b/Qwen3-4B-Q4_K_M.gguf', file: 'Qwen3-4B-Q4_K_M.gguf', size: 2497280256, sha: '7485fe6f11af29433bc51cab58009521f205840f5b4ae3a32fa7f92e8534fdf5' };
  (function clipsTab() {
    const KEY = 'sb_clips', ids = ['clOut', 'clTot', 'clMode', 'clAsk', 'clMin', 'clMax', 'clN', 'clFmt', 'clSil', 'clType', 'clHook', 'clCtx', 'clClose', 'clAll'];
    $('clHook').value = 'auto'; $('clCtx').value = 'auto';
    const isChk = (i) => $(i).type === 'checkbox';
    try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); ids.forEach((i) => { if (s[i] !== undefined) { if (isChk(i)) $(i).checked = s[i]; else $(i).value = s[i]; } }); } catch (e) {}
    const saveC = () => { const s = {}; ids.forEach((i) => { s[i] = isChk(i) ? $(i).checked : $(i).value; }); try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} };
    ids.forEach((i) => $(i).addEventListener('change', saveC));
    const TYPE_HINT = { libre: 'Los mejores momentos, sin estructura fija.', historia: 'Gancho, inicio, desarrollo y cierre del mismo relato.', directo: 'Momentos espontáneos seguidos: reacciones, bromas, respuestas.', grano: 'Arranca con la frase fuerte y termina al decirla. Conviene 10 a 30 s.', tutorial: 'Qué se logra, los pasos en orden y el resultado.' };
    const typeHint = () => { $('clTypeHint').textContent = TYPE_HINT[$('clType').value]; };
    $('clType').addEventListener('change', () => { const t = CPTClips.TYPES[$('clType').value]; $('clHook').value = t.hook; $('clCtx').value = t.ctx; $('clClose').value = t.close; const d = { historia: [30, 90], directo: [20, 60], grano: [8, 25], tutorial: [20, 60] }[$('clType').value]; if (d) { $('clMin').value = d[0]; $('clMax').value = d[1]; } typeHint(); saveC(); });
    typeHint();
    const opts = () => ({ hook: $('clHook').value, ctx: $('clCtx').value, close: $('clClose').value });
    const msg = (m, k) => { $('clStatus').textContent = m; $('clStatus').className = k || ''; };
    const info = (m, p) => { $('clInfo').textContent = m; if (p !== undefined) $('clBar').style.width = Math.max(0, Math.min(100, p)) + '%'; };
    if (!nodeRequire) {
      $('clNoAe').style.display = '';
      $('tabClips').querySelectorAll('details').forEach((el) => { el.style.opacity = '.45'; el.style.pointerEvents = 'none'; });
      return;
    }
    const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), cp = require('child_process');
    const hms = (s) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
    let src = null, data = null, found = [], busy = false, stop = false, req = null, server = null;

    // ---------- IA
    function call(port, pth, body, ms) {
      return new Promise((ok, no) => {
        const b = body ? Buffer_(JSON.stringify(body)) : null;
        req = http.request({ host: '127.0.0.1', port, path: pth, method: body ? 'POST' : 'GET', headers: b ? { 'Content-Type': 'application/json', 'Content-Length': b.length } : {} }, (r) => {
          const d = []; r.on('data', (x) => d.push(x)); r.on('end', () => { const t = Buffer.concat(d).toString('utf8'); if (r.statusCode === 200) ok(t); else no(new Error('La IA respondió ' + r.statusCode + ': ' + t.slice(0, 140))); });
        });
        req.setTimeout(ms || 600000, () => req.destroy(new Error('La IA tardó demasiado.')));
        req.on('error', no);
        if (b) req.write(b);
        req.end();
      });
    }
    const Buffer_ = (s) => Buffer.from(s, 'utf8');
    const localReady = () => fs.existsSync(path.join(wBase(), 'llama', 'llama-server.exe')) && (() => { try { return fs.statSync(path.join(wBase(), 'models', L_MODEL.file)).size === L_MODEL.size; } catch (e) { return false; } })();
    async function ollama() {
      try {
        const m = JSON.parse(await call(11434, '/api/tags', null, 2500)).models.map((x) => x.name).filter((n) => !/embed|bge|minilm|cloud/i.test(n));
        const pref = [/^qwen3(?!.*(0\.6|1\.7))/i, /^qwen2\.5:(7|14|32)/i, /^gemma3/i, /^llama3/i, /^mistral/i];
        for (const p of pref) { const h = m.find((n) => p.test(n)); if (h) return h; }
        return m[0] || '';
      } catch (e) { return ''; }
    }
    async function refreshAi() {
      const o = await ollama(), l = localReady(), s = $('clAi');
      s.textContent = '';
      const add = (v, t) => { const x = document.createElement('option'); x.value = v; x.textContent = t; s.appendChild(x); };
      if (o) add('ollama|' + o, 'Ollama · ' + o);
      if (l) add('local', 'IA de Captionation · Qwen3 4B');
      if (!o && !l) add('', 'No hay IA en este equipo');
      $('clGet').style.display = l ? 'none' : '';
      $('clAiHint').textContent = o || l ? 'La IA corre en tu equipo: nada sale a internet.' : 'Sin IA puedes usar el modo Automático. Para escribir una indicación hace falta una IA local (opcional).';
    }
    const ONLY_AI = ['ask', 'ai'];
    function syncMode() {
      const m = $('clMode').value;
      $('clAskRow').style.display = m === 'ask' ? '' : 'none';
      $('clAiBox').style.display = ONLY_AI.includes(m) ? '' : 'none';
      if (ONLY_AI.includes(m)) refreshAi();
    }
    $('clMode').addEventListener('change', syncMode);
    $('clGet').onclick = async () => {
      if (busy) return;
      const gb = (L_MODEL.size / 1e9).toFixed(1).replace('.', ',');
      if (!window.confirm('DESCARGA OPCIONAL\n\nPara que Captionation entienda indicaciones escritas se descargan a tu equipo:\n\n• Motor llama.cpp (' + mb(L_ENGINE.size) + ', licencia MIT, github.com/ggml-org)\n• Modelo Qwen3 4B (' + gb + ' GB, licencia Apache 2.0, huggingface.co/Qwen)\n\nSolo se hace una vez. Corre sin internet y sin costo. En equipos sin tarjeta gráfica será más lento.\nUna IA puede equivocarse: revisa los clips antes de publicarlos.\n\nSi no lo descargas, el modo Automático sigue funcionando.\n\n¿Descargar ahora?')) return;
      lock(true); wCancel = false;
      try { await getLocal(); info('IA lista.', 100); await refreshAi(); } catch (e) { info(e.message || String(e), 0); } finally { lock(false); }
    };
    async function getLocal() {
      const base = wBase(), dir = path.join(base, 'llama'), exe = path.join(dir, 'llama-server.exe');
      fs.mkdirSync(path.join(base, 'models'), { recursive: true });
      const fetchOk = async (o, dst, txt) => {
        const part = dst + '.part';
        await wDownload(o.url, part, (g) => info(txt + ' ' + mb(g) + ' de ' + mb(o.size), g / o.size * 100));
        info('Verificando la descarga…', 100);
        if (fs.statSync(part).size !== o.size || await wSha256(part) !== o.sha) { try { fs.unlinkSync(part); } catch (e) {} throw new Error('La descarga no es válida (huella distinta). Intenta de nuevo.'); }
        fs.renameSync(part, dst);
      };
      if (!fs.existsSync(exe)) {
        const zip = path.join(base, 'llama.zip');
        await fetchOk(L_ENGINE, zip, 'Descargando el motor…');
        const q = (p) => "'" + p.replace(/'/g, "''") + "'";
        await new Promise((ok, no) => cp.execFile('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', 'Expand-Archive -LiteralPath ' + q(zip) + ' -DestinationPath ' + q(dir) + ' -Force'], { windowsHide: true }, (e) => (e ? no(e) : ok())));
        try { fs.unlinkSync(zip); } catch (e) {}
        if (!fs.existsSync(exe)) throw new Error('No se pudo instalar el motor de IA.');
      }
      const mod = path.join(base, 'models', L_MODEL.file);
      if (!localReady()) await fetchOk(L_MODEL, mod, 'Descargando el modelo…');
    }
    async function startLocal() {
      const port = 21000 + Math.floor(Math.random() * 20000), dir = path.join(wBase(), 'llama');
      server = cp.spawn(path.join(dir, 'llama-server.exe'), ['-m', path.join(wBase(), 'models', L_MODEL.file), '-c', '12288', '-ngl', '99', '--host', '127.0.0.1', '--port', String(port), '--parallel', '1'], { windowsHide: true, cwd: dir, stdio: 'ignore' });
      let dead = false; server.on('exit', () => { dead = true; }); server.on('error', () => { dead = true; });
      for (let i = 0; i < 180 && !dead && !stop; i++) { try { await call(port, '/health', null, 2000); return port; } catch (e) { await new Promise((r) => setTimeout(r, 700)); } }
      throw new Error(stop ? 'Cancelado' : 'La IA no pudo arrancar en este equipo.');
    }
    let used = '';
    // suelta el modelo: si no, Ollama se queda con casi toda la memoria de la tarjeta y After Effects no puede mostrar los clips
    async function freeAi() {
      endAi();
      const m = used; if (!m) return; used = '';
      try {
        await call(11434, '/api/generate', { model: m, keep_alive: 0 }, 4000);
        for (let i = 0; i < 12; i++) { if (!JSON.parse(await call(11434, '/api/ps', null, 2000)).models.some((x) => x.name === m)) break; await new Promise((r) => setTimeout(r, 250)); }
      } catch (e) {}
    }
    function endAi() { try { if (server) server.kill(); } catch (e) {} server = null; }
    window.addEventListener('unload', endAi);
    async function makeChat() {
      const v = $('clAi').value;
      if (!v) throw new Error('No hay IA en este equipo. Usa el modo Automático o la descarga opcional.');
      if (v.indexOf('ollama|') === 0) {
        const model = v.slice(7); used = model;
        return async (sys, user, schema) => {
          const body = { model, stream: false, format: schema, keep_alive: '1m', options: { num_ctx: 8192, temperature: 0.2 }, messages: [{ role: 'system', content: sys }, { role: 'user', content: user }] };
          if (/qwen3|deepseek-r1|gpt-oss/i.test(model)) body.think = false;
          return JSON.parse(await call(11434, '/api/chat', body)).message.content;
        };
      }
      info('Arrancando la IA…', 10);
      const port = await startLocal();
      return async (sys, user, schema) => JSON.parse(await call(port, '/v1/chat/completions', { temperature: 0.2, chat_template_kwargs: { enable_thinking: false }, response_format: { type: 'json_schema', json_schema: { name: 'r', schema } }, messages: [{ role: 'system', content: sys }, { role: 'user', content: user }] })).choices[0].message.content;
    }

    // ---------- fuente y transcripción
    async function read() {
      if (!media) throw new Error('Primero abre un video.');
      if (!media.hasVideo || !media.hasAudio) throw new Error('Para hacer clips hace falta un video con voz.');
      src = { kind: 'media', path: media.path, from: 0, to: media.dur }; data = null;
    }
    async function transcribe() {
      if (!subs.length) { wBusy = false; await $('btnWhisper').onclick(); wBusy = true; if (!subs.length) throw new Error($('wStatus').textContent || 'No se pudo transcribir.'); }
      const words = [];
      subs.forEach((s) => {
        const tm = R.wordTimes(s), real = s.tokens.map((t, i) => ({ t, at: tm[i] })).filter((x) => !x.t.emo && x.t.w);
        real.forEach((x, i) => words.push({ t: x.t.w, b: !!x.t.b, from: Math.round(s.start + x.at * 1000), to: Math.round(i + 1 < real.length ? s.start + real[i + 1].at * 1000 : s.end) }));
      });
      const wav = path.join(os.tmpdir(), 'cs_audio_' + Date.now() + '.wav');
      try {
        info('Analizando el audio…', 5);
        await runFfmpeg(['-y', '-hide_banner', '-i', src.path, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav]);
        data = { words, db: CPTCut.parseWav(new Uint8Array(fs.readFileSync(wav))).db };
      } finally { try { fs.unlinkSync(wav); } catch (e) {} }
    }
    function lock(b) { busy = b; wBusy = b; $('clGo').disabled = b; $('clBuild').disabled = b || !found.length; $('clStop').style.display = b ? '' : 'none'; }
    $('clStop').onclick = () => { stop = true; wCancel = true; try { if (wProc) wProc.kill(); } catch (e) {} try { if (ffProc) ffProc.kill(); } catch (e) {} try { if (req) req.destroy(new Error('Cancelado')); } catch (e) {} endAi(); };
    $('clGo').onclick = async () => {
      if (busy || exporting || wBusy) return;
      saveC(); msg(''); stop = false; wCancel = false;
      const mode = $('clMode').value, ask = mode === 'ask' ? $('clAsk').value.trim() : '';
      if (mode === 'ask' && !ask) { msg('Escribe qué quieres buscar.', 'err'); return; }
      let min = Math.max(3, +$('clMin').value || 20), max = Math.max(min + 2, +$('clMax').value || 60); const out = $('clOut').value, n = Math.max(1, Math.min(30, +$('clN').value || 5));
      lock(true); found = []; $('clList').textContent = '';
      try {
        if (ONLY_AI.includes(mode)) { await refreshAi(); if (!$('clAi').value) throw new Error('No hay IA en este equipo. Usa el modo Automático o la descarga opcional.'); }
        await read();
        await transcribe();
        if (stop) throw new Error('Cancelado');
        let chat = null;
        const dur = data.words.length ? data.words[data.words.length - 1].to / 1000 : 0;
        if (dur && dur < max * 1.5) max = Math.max(min + 2, dur / 2); // video corto: que no salga todo en un solo clip
        if (out === 'sum') { if (mode !== 'auto') chat = await makeChat(); }
        else if (mode === 'auto') found = CPTClips.auto(data.words, data.db, { min, max, n, type: $('clType').value });
        else { chat = await makeChat(); found = await CPTClips.ai(data.words, data.db, { min, max, n, ask, type: $('clType').value }, chat, (k, t) => info('La IA lee el video… parte ' + (k + 1) + ' de ' + t, 15 + 80 * k / t)); }
        const op = opts();
        if (out !== 'sum' && found.length && (op.hook !== 'no' || op.ctx !== 'no' || op.close !== 'no')) await CPTClips.story(data.words, data.db, found, op, chat, (k, t) => info('Buscando gancho y contexto… clip ' + (k + 1) + ' de ' + t, 95));
        if (out !== 'clips') { const z = await CPTClips.summary(data.words, data.db, { total: Math.max(5, +$('clTot').value || 30), ask }, chat, (k, t) => info('La IA elige las frases… parte ' + (k + 1) + ' de ' + t, 95)); if (z) found.push(z); }
        found.sort((x, y) => y.score - x.score).forEach((c) => { c.on = true; });
        draw();
        info('', 100);
        msg(found.length ? (out === 'sum' ? 'Resumen listo: quita las frases que no quieras y pulsa Crear.' : found.length + (out === 'both' ? ' resultados (clips y resumen). Revisa y pulsa Crear.' : ' clips encontrados, cada uno irá por separado. Revisa y pulsa Crear.')) : (ask ? 'No encontré nada sobre eso en el video.' : 'No encontré momentos. Baja la duración mínima.'), found.length ? 'ok' : 'err');
      } catch (e) { info('', 0); msg(stop ? 'Cancelado.' : (e.message || String(e)), 'err'); } finally { if (used) info('Liberando la tarjeta gráfica…'); await freeAi(); info('', 100); lock(false); }
    };
    function draw() {
      const box = $('clList'); box.textContent = '';
      found.forEach((c) => {
        const d = document.createElement('div'); d.className = 'cuIt' + (c.score < 0.6 ? ' warn' : '');
        const h = document.createElement('div'); h.style.cssText = 'display:flex;gap:6px;align-items:center';
        const k = document.createElement('input'); k.type = 'checkbox'; k.checked = c.on; k.onchange = () => { c.on = k.checked; };
        const t = document.createElement('input'); t.type = 'text'; t.value = c.title; t.style.cssText = 'flex:1;min-width:0'; t.onchange = () => { c.title = t.value; };
        const g = document.createElement('button'); g.textContent = 'Ir'; g.title = 'Lleva el cabezal a ese momento'; g.onclick = () => { if (media && media.path === src.path) seekT(c.s); };
        h.appendChild(k); h.appendChild(t); h.appendChild(g);
        const m = document.createElement('div'); m.className = 'said'; m.textContent = hms(src.from + c.s) + ' – ' + hms(src.from + c.e) + ' · ' + Math.round(c.sum ? c.parts.filter((p) => p.on).reduce((a, p) => a + p.e - p.s + 0.3, 0) : c.e - c.s) + ' s · ' + Math.round(c.score * 100) + '%' + (c.reason ? ' · ' + c.reason : '');
        const x = document.createElement('div'); x.className = 'said'; x.textContent = c.text.length > 220 ? c.text.slice(0, 220) + '…' : c.text;
        d.appendChild(h); d.appendChild(m);
        // partes: gancho y contexto se pueden quitar
        const NAMES = { hook: 'Gancho', ctx: 'Contexto', close: 'Cierre', sum: 'Va' };
        (c.parts || []).filter((p) => NAMES[p.kind]).forEach((p) => {
          const l = document.createElement('label'), b = document.createElement('input'), t2 = document.createElement('span');
          l.className = 'said'; l.style.cssText = 'display:flex;gap:6px;align-items:flex-start;color:var(--tx)';
          b.type = 'checkbox'; b.checked = p.on; b.onchange = () => { p.on = b.checked; if (c.sum) draw(); };
          t2.textContent = NAMES[p.kind] + ' (' + hms(src.from + p.s) + '): “' + p.text + '”';
          l.appendChild(b); l.appendChild(t2); d.appendChild(l);
        });
        if (c.sum) { d.appendChild(x); box.appendChild(d); return; }
        // buscarlo solo en este clip
        const bs = document.createElement('button'); bs.textContent = (c.parts || []).some((p) => NAMES[p.kind]) ? 'Buscar otra vez' : 'Buscar gancho y contexto'; bs.style.cssText = 'font-size:10px;padding:2px 7px;margin-top:4px';
        bs.onclick = async () => {
          if (busy) return; lock(true); stop = false; msg('Buscando…');
          try { const o = { hook: 'yes', ctx: 'yes', close: $('clClose').value === 'no' ? 'no' : 'auto' }; await CPTClips.story(data.words, data.db, [c], o, $('clMode').value !== 'auto' ? await makeChat() : null); msg((c.parts || []).length > 1 ? 'Listo.' : 'No encontré un gancho ni un contexto que sirvan.', 'ok'); draw(); }
          catch (e) { msg(e.message || String(e), 'err'); } finally { await freeAi(); lock(false); }
        };
        d.appendChild(x); d.appendChild(bs); box.appendChild(d);
      });
    }
    $('clBuild').onclick = async () => {
      const use = found.filter((c) => c.on);
      if (busy || !use.length) { msg('Elige al menos un momento.', 'err'); return; }
      lock(true); msg('Creando los clips…'); stop = false;
      try {
        await freeAi();
        const dur = src.to - src.from, thr = CPTCut.threshold(data.db, 0, dur);
        const clips = use.map((c) => {
          const LABEL = { hook: 'gancho', ctx: 'contexto', body: '', close: 'cierre' }, ps = (c.parts || [{ kind: 'body', a: c.a, b: c.b, s: c.s, e: c.e, on: true }]).filter((p) => p.on || p.kind === 'body');
          const parts = ps.map((p) => {
            const prev = data.words[p.a - 1], next = data.words[p.b + 1];
            let s = Math.max(0, p.s - 0.15), e = Math.min(dur, p.e + (p.kind === 'body' ? 0.3 : 0.18));
            if (prev && s < prev.to / 1000) s = Math.min(p.s, Math.max(s, (prev.to / 1000 + p.s) / 2));
            if (next && e > next.from / 1000) e = Math.max(p.e, (next.from / 1000 + p.e) / 2);
            const pieces = $('clSil').checked ? CPTCut.speech(data.db, s, e, thr, 0.4).map((x) => [src.from + Math.max(s, x[0] - 0.1), src.from + Math.min(e, x[1] + 0.15)]) : [];
            return { from: src.from + s, to: src.from + e, label: ps.length > 1 && p.kind !== 'sum' ? (LABEL[p.kind] || 'desarrollo') : '', pieces };
          });
          return { title: c.title, reason: c.reason, parts };
        });
        await build(clips);
      } catch (e) { msg(stop ? 'Cancelado.' : (e.message || String(e)), 'err'); } finally { info('', 100); lock(false); }
    };
    // cada clip: se cortan sus tramos del video original, se unen y se guarda con sus subtítulos
    async function build(clips) {
      const dir = path.join(path.dirname(src.path), path.parse(src.path).name + ' clips'); fs.mkdirSync(dir, { recursive: true });
      const fmt = $('clFmt').value, m0 = media, style = collectStyle(), brand = $('preset').value, made = [], clean = (t) => t.replace(/[\\/:*?"<>|\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'clip';
      let W = m0.W, H = m0.H, crop = '';
      if (fmt === 'v') { W = 1080; H = 1920; } else if (fmt === 'q') { W = H = 1080; }
      if (fmt !== 'same') crop = 'scale=' + W + ':' + H + ':force_original_aspect_ratio=increase:flags=lanczos,crop=' + W + ':' + H + ',';
      const list = clips.map((c, i) => ({ name: String(i + 1).padStart(2, '0') + ' ' + clean(c.title), segs: [].concat(...c.parts.map((p) => (p.pieces.length ? p.pieces : [[p.from, p.to]]))) }));
      if ($('clAll').checked && list.length > 1) list.push({ name: 'Todos los clips', segs: [].concat(...list.map((x) => x.segs)) });
      for (let i = 0; i < list.length; i++) {
        const it = list[i], total = it.segs.reduce((a, x) => a + x[1] - x[0], 0);
        let out = path.join(dir, it.name + '.mp4'), n = 2; while (fs.existsSync(out)) out = path.join(dir, it.name + ' ' + n++ + '.mp4');
        const args = ['-y', '-hide_banner', '-loglevel', 'error', '-stats']; let g = '';
        it.segs.forEach((x, k) => { args.push('-ss', x[0].toFixed(3), '-t', (x[1] - x[0]).toFixed(3), '-i', src.path); g += '[' + k + ':v:0]' + crop + 'setsar=1,fps=' + m0.fpsStr + '[v' + k + '];[' + k + ':a:0]aresample=48000:async=1:first_pts=0[a' + k + '];'; });
        g += it.segs.map((x, k) => '[v' + k + '][a' + k + ']').join('') + 'concat=n=' + it.segs.length + ':v=1:a=1[v][a]';
        const tmp = path.join(os.tmpdir(), 'cs_clip_' + Date.now() + '.txt'); fs.writeFileSync(tmp, g); // por archivo: con muchos silencios la orden sería demasiado larga
        try {
          await runFfmpeg(args.concat(['-/filter_complex', tmp, '-map', '[v]', '-map', '[a]', '-fps_mode', 'cfr', '-r', m0.fpsStr, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out]), (l) => {
            const t = l.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/); if (t) info('Clip ' + (i + 1) + ' de ' + list.length + '…', (i + Math.min(1, (+t[1] * 3600 + +t[2] * 60 + +t[3]) / total)) / list.length * 100);
          });
        } catch (e) { try { fs.unlinkSync(out); } catch (e2) {} throw e; } finally { try { fs.unlinkSync(tmp); } catch (e) {} }
        if (stop) throw new Error('Cancelado');
        // subtítulos del clip, con las mismas negritas
        const words = []; let off = 0;
        it.segs.forEach((x) => { data.words.forEach((w) => { const mid = (w.from + w.to) / 2000; if (mid >= x[0] && mid < x[1]) words.push({ t: w.t, b: w.b, from: Math.round((off + Math.max(0, w.from / 1000 - x[0])) * 1000), to: Math.round((off + Math.min(x[1], w.to / 1000) - x[0]) * 1000) }); }); off += x[1] - x[0]; });
        const sb = wSegment(words, Math.max(8, +$('wMax').value || 26)); let q = 0; sb.forEach((z) => z.tokens.forEach((t) => { t.b = words[q++].b; }));
        localStorage.setItem('cs_proj:' + out.toLowerCase(), JSON.stringify({ subs: sb, style, brand, palette, inT: null, outT: null, rangeMode: 'all', pos: 0, t: Date.now() }));
        if (!tabs.includes(out)) tabs.push(out); made.push(out); storeTabs(); renderTabs();
      }
      msg('Listo: ' + made.length + ' clips en\n' + dir + '\nCada uno está en su pestaña, con sus subtítulos puestos.', 'ok');
    }
    const syncOut = () => { const o = $('clOut').value; document.querySelectorAll('.clSep').forEach((x) => { x.style.display = o === 'sum' ? 'none' : ''; }); document.querySelectorAll('.clSum').forEach((x) => { x.style.display = o === 'clips' ? 'none' : ''; });
      $('clOutHint').textContent = { clips: 'Encuentra varios momentos y hace un video aparte con cada uno.', sum: 'Junta las mejores frases en un solo video con la duración que pidas. Ej.: de 1 minuto a 20 segundos.', both: 'Los clips separados y además el resumen.' }[o]; };
    $('clOut').addEventListener('change', syncOut); syncOut();
    syncMode(); lock(false);
  })();


  // =================== Corte (mismo motor que el panel: cut.js) ===================
  (function cutTab() {
    const CKEY = 'sb_cut', ids = ['cuMode', 'cuSil', 'cuIn', 'cuOut', 'cuHandle', 'cuScript'];
    try { const s = JSON.parse(localStorage.getItem(CKEY) || '{}'); ids.forEach((i) => { if (s[i] !== undefined) $(i).value = s[i]; }); } catch (e) {}
    const saveC = () => { const s = {}; ids.forEach((i) => { s[i] = $(i).value; }); try { localStorage.setItem(CKEY, JSON.stringify(s)); } catch (e) {} };
    ids.forEach((i) => $(i).addEventListener('change', saveC));
    const msg = (m, k) => { $('cuStatus').textContent = m; $('cuStatus').className = k || ''; };
    const info = (m, p) => { $('cuInfo').textContent = m; if (p !== undefined) $('cuBar').style.width = Math.max(0, Math.min(100, p)) + '%'; };
    let clips = [], data = null, res = null, lastPieces = null, lastComp = '';
    const hms = (s) => { s = Math.max(0, Math.round(s)); const m = Math.floor(s / 60); return (m >= 60 ? Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };

    // la transcripción se guarda en el equipo: cambiar el guion no obliga a transcribir otra vez
    const cacheDir = path.join(wBase(), 'cortes');
    function cacheFile() {
      const k = clips.map((c) => { let st = {}; try { st = fs.statSync(c.path); } catch (e) {} return [c.path, c.dur.toFixed(2), st.size || 0, st.mtimeMs || 0].join('|'); }).join('\n') + '\n' + $('wModel').value + $('wLang').value;
      return path.join(cacheDir, require('crypto').createHash('sha1').update(k).digest('hex') + '.json');
    }
    function setClips(list) { let t = 0; clips = list.map((c) => { const o = Object.assign({ start: t }, c); t += c.dur; return o; }); }
    function loadCache() {
      try {
        const j = JSON.parse(fs.readFileSync(cacheFile(), 'utf8'));
        data = { words: j.words, db: Float32Array.from(j.db), clips };
        info('Transcripción lista: ' + data.words.length + ' palabras.', 100);
        return true;
      } catch (e) { data = null; return false; }
    }
    async function read(files) {
      const fl = files || await ipcRenderer.invoke('open-dialog', { title: 'Elige las grabaciones', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Video', extensions: ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v', 'mts'] }] });
      if (!fl || !fl.length) return false;
      const r = { clips: [] };
      for (const f of fl.slice().sort((a, b) => path.basename(a).localeCompare(path.basename(b), undefined, { numeric: true }))) { const p = await probe(f); if (p.hasVideo && p.hasAudio && p.dur) r.clips.push(Object.assign({ path: f, name: path.basename(f) }, p)); }
      if (!r.clips.length) { clips = []; data = null; $('cuClips').textContent = '—'; msg('Esos archivos no tienen video con audio.', 'err'); return false; }
      setClips(r.clips); res = null; $('cuList').textContent = '';
      $('cuClips').textContent = clips.length + (clips.length === 1 ? ' video · ' : ' videos · ') + hms(clips.reduce((a, c) => a + c.dur, 0)) + ' · ' + clips.map((c) => c.name).join(', ');
      msg('');
      if (!loadCache()) info('Falta transcribir estos crudos.', 0);
      return true;
    }
    window.CS_cutRead = read;
    $('cuRead').onclick = () => { read().catch((e) => msg(e.message, 'err')); };

    async function transcribe() {
      let wav = null, base = null, tick = 0;
      $('cuGo').disabled = true; $('cuStop').style.display = ''; wCancel = false; msg('');
      const clean = () => [wav, base && base + '.json'].forEach((f) => { try { if (f) fs.unlinkSync(f); } catch (e) {} });
      try {
        if (!clips.length && !(await read())) return;
        if (data) return;
        const total = clips.reduce((a, c) => a + c.dur, 0);
        info('Preparando el motor de transcripción…', 0);
        const exe = await wEnsureEngine(), model = await wEnsureModel($('wModel').value);
        wBusy = true;
        info('Uniendo el audio de los crudos…', 3);
        await new Promise((ok) => setTimeout(ok, 60));
        wav = path.join(os.tmpdir(), 'cs_audio_' + Date.now() + '.wav');
        const fa = []; clips.forEach((x) => fa.push('-t', x.dur.toFixed(3), '-i', x.path));
        // cada audio se ajusta a la duración exacta de su video, para que los tiempos coincidan
        await runFfmpeg(['-y', '-hide_banner'].concat(fa, ['-filter_complex', clips.map((x, k) => '[' + k + ':a:0]aresample=16000:async=1:first_pts=0,aformat=channel_layouts=mono,apad,atrim=0:' + x.dur.toFixed(3) + ',asetpts=N/SR/TB[a' + k + ']').join(';') + ';' + clips.map((x, k) => '[a' + k + ']').join('') + 'concat=n=' + clips.length + ':v=0:a=1[a]', '-map', '[a]', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav]));
        base = wav.replace(/\.wav$/i, '');
        if (wCancel) throw new Error('Cancelado');
        const env = CPTCut.parseWav(new Uint8Array(fs.readFileSync(wav)));
        const t0 = Date.now(); let pct = 0;
        const show = () => info('Transcribiendo ' + hms(total) + ' de audio… ' + pct + '%' + (pct > 2 ? ' · faltan ~' + hms((Date.now() - t0) / 1000 * (100 - pct) / pct) : ''), pct);
        tick = setInterval(show, 1000); show();
        const th = Math.max(2, Math.min(16, (os.cpus() || []).length || 4));
        // -mc 0: sin memoria de lo anterior, para que no se salte las tomas repetidas
        const args = ['-m', model, '-f', wav, '-l', $('wLang').value, '-ml', '1', '-sow', '-mc', '0', '-oj', '-of', base, '-pp', '-t', String(th)];
        const vocab = $('wPrompt').value.trim(); if (vocab) args.push('--prompt', 'En este video se menciona: ' + vocab + '.');
        await wRun(exe, args, (l) => { const m = l.match(/progress\s*=\s*(\d+)%/); if (m) pct = Math.max(pct, +m[1]); });
        const words = [];
        (JSON.parse(fs.readFileSync(base + '.json', 'utf8')).transcription || []).forEach((s) => {
          const t = (s.text || '').trim(); if (!t || /^\[.*\]$|^\(.*\)$/.test(t)) return;
          t.split(/\s+/).forEach((p) => words.push({ t: p, from: s.offsets.from, to: s.offsets.to }));
        });
        if (!words.length) throw new Error('No se detectó voz en los crudos.');
        if (vocab) wFixVocab(words, vocab);
        data = { words, db: env.db, clips };
        try { fs.mkdirSync(cacheDir, { recursive: true }); fs.writeFileSync(cacheFile(), JSON.stringify({ words, db: Array.from(env.db, (x) => Math.round(x * 10) / 10) })); } catch (e) {}
        info('Transcripción lista: ' + words.length + ' palabras.', 100);
      } catch (e) { info(e.message || String(e), 0); }
      finally { wBusy = false; clearInterval(tick); clean(); $('cuGo').disabled = false; $('cuStop').style.display = 'none'; }
    }
    $('cuGo').onclick = transcribe;
    $('cuStop').onclick = () => { wCancel = true; if (ffProc && wBusy) { try { ffProc.kill(); } catch (e) {} } if (wProc) { try { wProc.kill(); } catch (e) {} } };
    $('cuLoad').onclick = async () => {
      const r = await ipcRenderer.invoke('open-dialog', { title: 'Guion', properties: ['openFile'], filters: [{ name: 'Texto', extensions: ['txt'] }] });
      if (!r) return;
      try { $('cuScript').value = fs.readFileSync(r[0], 'utf8').replace(/^\uFEFF/, ''); saveC(); } catch (e) { msg('No pude leer el archivo.', 'err'); }
    };
    const need = () => { if (!data) { msg('Primero transcribe los crudos.', 'err'); return false; } return true; };

    $('cuMatch').onclick = () => {
      if (!need()) return;
      if (!$('cuScript').value.trim()) { msg('Pega el guion primero.', 'err'); return; }
      saveC();
      res = CPTCut.match($('cuScript').value, data);
      renderTakes();
      const miss = res.items.filter((i) => !i.takes.length).length, doubt = res.items.filter((i) => i.takes[i.chosen] && isDoubt(i.takes[i.chosen])).length;
      msg(res.items.length + ' frases · ' + miss + ' sin encontrar · ' + doubt + ' dudosas', miss ? 'err' : 'ok');
    };
    const isDoubt = (t) => t.loose || t.score < 0.8;
    function renderTakes() {
      const box = $('cuList'); box.textContent = '';
      res.items.forEach((it) => {
        const d = document.createElement('div'), b = document.createElement('b'), said = document.createElement('div');
        said.className = 'said'; b.textContent = (it.i + 1) + '. ' + it.text; d.appendChild(b); d.appendChild(said);
        const paint = () => {
          const t = it.takes[it.chosen];
          d.className = 'cuIt' + (!it.takes.length ? ' miss' : !t || isDoubt(t) ? ' warn' : '');
          said.textContent = !it.takes.length ? 'No se dijo en los crudos' : t ? 'Dice: ' + t.text : 'Quitada del corte';
        };
        if (it.takes.length) {
          const s = document.createElement('select');
          it.takes.forEach((t, k) => { const o = document.createElement('option'); o.value = k; o.textContent = 'Toma ' + (k + 1) + ' de ' + it.takes.length + ' · ' + Math.round(t.score * 100) + '% · ' + clips[t.clip].name + ' ' + hms(t.from - clips[t.clip].start) + (t.gaps ? ' · con pausas' : ''); s.appendChild(o); });
          const no = document.createElement('option'); no.value = -1; no.textContent = 'No usar esta frase'; s.appendChild(no);
          s.value = it.chosen; s.onchange = () => { it.chosen = +s.value; paint(); };
          d.appendChild(s);
        }
        paint(); box.appendChild(d);
      });
    }
    const opt = () => ({ clean: $('cuMode').value === 'clean', minSil: Math.max(0.12, (+$('cuSil').value || 350) / 1000), padIn: (+$('cuIn').value || 0) / 1000, padOut: (+$('cuOut').value || 0) / 1000, handle: (+$('cuHandle').value || 0) / 1000 });
    async function build(list, name, missing) {
      if (!list.length) { msg('No hay nada para montar.', 'err'); return; }
      if (exporting || wBusy) { msg('Espera a que termine lo que está en proceso.', 'err'); return; }
      msg('Armando el corte…'); wBusy = true; $('cuBuild').disabled = $('cuSilence').disabled = true;
      const m0 = clips[0], fr = 1 / m0.fps, dir = path.dirname(m0.path), tmp = path.join(os.tmpdir(), 'cs_cut_' + Date.now() + '.txt');
      let out = path.join(dir, name + '.mp4'), n = 2; while (fs.existsSync(out)) out = path.join(dir, name + ' ' + n++ + '.mp4');
      try {
        // trozos en cuadros exactos: los subtítulos caen en su sitio
        const ps = list.map((p) => { const k = clips[p.clip], f = Math.max(0, Math.round((p.from - k.start) / fr) * fr), d = Math.max(2, Math.round((Math.min(p.to - k.start, k.dur) - f) / fr)) * fr; return { clip: p.clip, f, d, says: p.says }; });
        const args = ['-y', '-hide_banner', '-loglevel', 'error', '-stats']; let g = '', total = 0;
        ps.forEach((p, k) => {
          total += p.d; args.push('-ss', p.f.toFixed(4), '-t', (p.d + 0.2).toFixed(4), '-i', clips[p.clip].path);
          g += '[' + k + ':v:0]scale=' + m0.W + ':' + m0.H + ':force_original_aspect_ratio=decrease:flags=lanczos,pad=' + m0.W + ':' + m0.H + ':-1:-1,setsar=1,fps=' + m0.fpsStr + ',tpad=stop_mode=clone:stop_duration=0.2,trim=end_frame=' + Math.round(p.d / fr) + ',setpts=PTS-STARTPTS[v' + k + '];' +
            '[' + k + ':a:0]aresample=48000:async=1:first_pts=0,aformat=channel_layouts=stereo,apad,atrim=0:' + p.d.toFixed(5) + ',asetpts=N/SR/TB[a' + k + '];';
        });
        g += ps.map((p, k) => '[v' + k + '][a' + k + ']').join('') + 'concat=n=' + ps.length + ':v=1:a=1[v][a]';
        fs.writeFileSync(tmp, g);
        await runFfmpeg(args.concat(['-/filter_complex', tmp, '-map', '[v]', '-map', '[a]', '-r', m0.fpsStr, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out]), (l) => { const t = l.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/); if (t) info('Armando el corte…', (+t[1] * 3600 + +t[2] * 60 + +t[3]) / total * 100); });
        lastPieces = ps.map((p) => { const z = clips[p.clip].start + p.f; return { clip: p.clip, from: z, to: z + p.d, says: p.says }; }); lastComp = out; $('cuSubs').disabled = false; info('', 100);
        msg('Listo: ' + ps.length + ' trozos, ' + hms(total) + (missing.length ? '. Faltan ' + missing.length + ' frases que no se dijeron.' : '.') + '\n' + out, 'ok');
      } catch (e) { try { fs.unlinkSync(out); } catch (e2) {} msg(e.message || String(e), 'err'); }
      finally { wBusy = false; $('cuBuild').disabled = $('cuSilence').disabled = false; try { fs.unlinkSync(tmp); } catch (e) {} }
    }
    const stamp = () => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + '.' + String(d.getMinutes()).padStart(2, '0'); };
    $('cuBuild').onclick = () => {
      if (!need()) return;
      if (!res) { msg('Primero busca las tomas del guion.', 'err'); return; }
      saveC();
      build(CPTCut.pieces(res, data, opt()), 'Corte guion ' + stamp(), res.items.filter((i) => !i.takes.length).map((i) => ({ after: i.i - 1, text: i.text })));
    };
    $('cuSilence').onclick = () => { if (!need()) return; saveC(); build(CPTCut.silencePieces(data, opt()), 'Sin silencios ' + stamp(), []); };
    $('cuSubs').onclick = async () => {
      const w = CPTCut.remap(data.words, lastPieces), sb = wSegment(w, Math.max(8, +$('wMax').value || 26));
      sb.forEach(applyRule);
      localStorage.setItem('cs_proj:' + lastComp.toLowerCase(), JSON.stringify({ subs: sb, style: collectStyle(), brand: $('preset').value, palette, inT: null, outT: null, rangeMode: 'all', pos: 0, t: Date.now() }));
      await openMedia(lastComp); showSec('S');
    };
  })();

  // =================== Pestañas: lo mismo que el panel de Adobe ===================
  const SEC_H = { S: 'Transcribe, elige estilo y exporta los subtítulos.', C: 'De un video largo saca clips separados o un solo video resumido.', K: 'Une tus grabaciones: quita silencios o arma el video siguiendo un guion.', A: 'Trazos, elementos e imágenes animadas encima del video.' };
  function showSec(k) {
    ['S', 'C', 'K', 'A'].forEach((x) => { $('t' + x).style.display = x === k ? '' : 'none'; });
    document.querySelectorAll('#secSeg button').forEach((b) => b.classList.toggle('on', b.dataset.s === k));
    $('sumVid').parentElement.style.display = k === 'A' && media ? 'none' : ''; $('secExp').style.display = k === 'S' || k === 'A' ? '' : 'none'; $('secHint').textContent = SEC_H[k];
    if (k !== 'A' && animSel) { animSel = null; drawAnims(); queuePv(); }
    try { localStorage.setItem('cs_sec', k); } catch (e) {}
  }
  document.querySelectorAll('#secSeg button').forEach((b) => { b.onclick = () => showSec(b.dataset.s); });
  setTimeout(() => { let k = 'S'; try { k = localStorage.getItem('cs_sec') || 'S'; } catch (e) {} showSec(SEC_H[k] ? k : 'S'); }, 0);

  // =================== Animaciones (anims.js) ===================
  (function animTab() {
    const CA = window.CapAnims, st = () => outSize();
    let raf = 0;
    const el = (t, p, kids) => { const n = Object.assign(document.createElement(t), p || {}); (kids || []).forEach((k) => n.appendChild(k)); return n; };
    const sel = (opts, v, fn) => { const x = el('select'); opts.forEach((o) => x.appendChild(el('option', { value: o[0], textContent: o[1] }))); if (v !== undefined) x.value = v; if (fn) x.onchange = () => fn(x.value); return x; };
    try { const j = JSON.parse(localStorage.getItem('cs_anim') || '{}'); if (j.color) $('anColor').value = j.color; if (j.dur) $('anDur').value = j.dur; if (j.w) $('anW').value = $('anWR').value = j.w; } catch (e) {}
    const keep = () => { try { localStorage.setItem('cs_anim', JSON.stringify({ color: $('anColor').value, dur: $('anDur').value, w: $('anW').value })); } catch (e) {} };
    $('anWR').oninput = () => { $('anW').value = $('anWR').value; keep(); }; $('anW').oninput = () => { $('anWR').value = $('anW').value; keep(); }; $('anDur').onchange = keep;
    const touched = () => { queueProject(); queuePv(); };
    // ---------- color: mismas muestras que los subtítulos
    const setCol = (x) => { $('anColor').value = x; $('anHex').value = x.toUpperCase(); if (animSel) { animSel.color = x; touched(); drawAnims(); } keep(); drawAn(); };
    drawAn = () => {
      const box = $('anSw'), v = $('anColor').value.toLowerCase(); box.textContent = ''; $('anPin').textContent = palette.includes(v) ? '★' : '☆'; $('anPin').classList.toggle('on', palette.includes(v));
      palette.concat(['#c8ff00', '#ff1f1f', '#0a5cff'].filter((x) => !palette.includes(x))).forEach((x) => { const d = el('div', { className: 'sw', title: x.toUpperCase() }); d.style.background = x; d.style.outline = x === v ? '2px solid var(--acc)' : ''; d.onclick = () => setCol(x); d.oncontextmenu = (e) => { e.preventDefault(); removeColor(x); }; box.appendChild(d); });
    };
    $('anHex').value = $('anColor').value.toUpperCase();
    window.CapPicker.attach($('anColor'), { parse: parseColor, palette: () => palette, onCommit: (x) => { addColor(x); setCol(x); }, onRemove: removeColor });
    $('anColor').addEventListener('input', () => setCol($('anColor').value));
    $('anHex').addEventListener('change', () => { const p = parseColor($('anHex').value); if (p) setCol(p); else $('anHex').value = $('anColor').value.toUpperCase(); });
    $('anPin').onclick = () => { const v = $('anColor').value.toLowerCase(); if (palette.includes(v)) removeColor(v); else addColor(v); };

    // ---------- agregar
    const newSeed = () => 1 + Math.floor(Math.random() * 99999);
    function add(o) {
      const fps = st().fps, t = curTime(), it = Object.assign({ id: 'a' + Date.now() + Math.floor(Math.random() * 999), t, color: $('anColor').value, dur: Math.max(3, +$('anDur').value || 15), w: +$('anW').value || 1, x: 50, y: 50, s: 100, seed: newSeed() }, o);
      if (it.role === 'trans') it.t = Math.max(0, t - it.dur / fps); // el cambio de toma queda justo en el cabezal
      anims.push(it); anims.sort((a, b) => a.t - b.t); return it;
    }
    let animSet = new Set(), lastImgG = null;
    const aSel = (q) => q === animSel || animSet.has(q);
    function pick(it, play) { if (!it || !animSet.has(it)) animSet.clear(); animSel = it; drawAnims(); queuePv(); if (play) preview(it); }
    // se reproduce sola encima del cuadro en pausa
    function preview(it) {
      cancelAnimationFrame(raf); const fps = st().fps, t0 = performance.now(), L = Math.min(CA.length(it, fps), it.a === 'img' ? it.dur / fps * 2.2 : 9);
      vid.pause();
      const go = () => { const t = (performance.now() - t0) / 1000; if (t < L && vid.paused) { animT = it.t + t; queuePv(); raf = requestAnimationFrame(go); } else { animT = it.a === 'img' ? it.t + L : it.t + L * 0.45; queuePv(); raf = setTimeout(() => { animT = null; queuePv(); }, 700); } };
      go();
    }
    const grid = $('anGrid');
    CA.LIST.forEach((g) => {
      grid.appendChild(el('div', { className: 'grp', textContent: g[0] }));
      g[1].forEach(([a, name, help, o]) => {
        const cell = el('div', { className: 'cell' }), b = el('button', { textContent: a === 'img' ? 'Elegir imágenes…' : name, className: 'primary' }), get = {};
        cell.appendChild(b); let hp = help + (o.trans ? ' Como transición, cubre la pantalla en el cabezal.' : '');
        const opt = (k, list) => { const x = sel(list); x.dataset.o = k; get[k] = () => x.value; cell.appendChild(x); return x; };
        if (a === 'img') {
          cell.classList.add('full');
          const e = opt('entry', CA.ENTRIES.map((x) => [x[0], 'Entrada: ' + x[1]])), eh = el('p'); e.value = 'shots';
          const w = opt('way', CA.WAYS.map((x) => [x[0], 'Llega: ' + x[1].toLowerCase()])), ly = opt('lay', CA.LAYS.map((x) => [x[0], 'Acomodo: ' + x[1].toLowerCase()]));
          ly.value = 'fan';
          const sy = () => { eh.textContent = CA.ENTRIES.find((x) => x[0] === e.value)[2]; { const wb = w.nextElementSibling; if (wb && wb.classList.contains('icoBox')) wb.style.display = e.value === 'shots' ? '' : 'none'; } }; sy();
          // cambiar una opción rehace la animación de las imágenes ya puestas (las elegidas o las últimas), sin volver a elegirlas
          const reapply = (k, v) => {
            const base = animSel && animSel.a === 'img' ? animSel : anims.find((q) => q.a === 'img' && lastImgG && q.g === lastImgG);
            if (!base) return;
            const G = anims.filter((q) => q === base || (base.g && q.g === base.g) || (animSet.has(q) && q.a === 'img'));
            if (k === 'lay' && G.length < 2) return;
            G.forEach((q) => { q[k] = v; if (k === 'lay') { q.x = base.x; q.y = base.y; } });
            animSel = G[0]; drawAnims(); preview(G[0]); touched();
          };
          e.onchange = () => { sy(); reapply('entry', e.value); }; w.onchange = () => reapply('way', w.value); ly.onchange = () => reapply('lay', ly.value);
          setTimeout(() => { const gd = cell.querySelector('select[data-o="dir"]'); if (gd) gd.onchange = () => reapply('gdir', gd.value); }, 0);
          hp = help + ' Con varias, el abanico las ordena de chica a grande y un trazo de luz las enciende. Arrástralas sobre el video: se mueven juntas.';
          b.onclick = async () => { const f = await ipcRenderer.invoke('open-dialog', { title: 'Imágenes', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Imágenes', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp'] }] }); if (f) addImgs(f, { entry: get.entry(), way: get.way(), lay: get.lay(), gdir: get.gdir() }); };
        } else {
          if (o.trans) opt('role', [['free', 'Suelta'], ['trans', 'Como transición']]);
          if (o.kind) opt('kind', o.kind); if (o.dir) opt('dir', o.dir); if (o.path) opt('path', CA.PATHS.map((x) => [x[0], 'Recorrido: ' + x[1].toLowerCase()]));
          b.onclick = () => { const v = { a }; Object.keys(get).forEach((k) => { v[k] = get[k](); }); pick(add(v), true); touched(); };
        }
        if (a === 'img') { opt('gdir', [['l', 'Hacia la derecha'], ['r', 'Hacia la izquierda']]).dataset.o = 'dir'; }
        const nm = b.textContent; b.textContent = ''; b.appendChild(el('b', { textContent: nm })); b.className = a === 'img' ? 'primary anB' : 'anB';
        CapUI.cell(cell, b, a === 'img' ? 'shots' : a, hp, a === 'img'); grid.appendChild(cell);
      });
    });
    function addImgs(files, o) {
      const g = 'g' + Date.now(), lay = files.length > 1 ? o.lay : 'free', fps = st().fps; let first = null; lastImgG = g;
      files.forEach((f, i) => { const it = add({ a: 'img', f, g, lay, entry: o.entry, way: o.way, gdir: o.gdir, dir: i % 2 ? 'r' : 'l', s: files.length > 1 ? 40 : 60, len: 4, round: true }); it.t += i * Math.max(0.1, it.dur / fps * 0.3); it.len = 4 - (it.t - curTime()); CA.image(f); first = first || it; });
      setTimeout(() => { pick(first, true); touched(); }, 250); return first;
    }
    // ---------- lista y ajustes
    function fields(it) {
      const f = el('div', { className: 'f' }), up = (k, v) => { it[k] = v; animSet.forEach((q) => { if (q !== it && (q[k] !== undefined || CA.INFO[q.a] === CA.INFO[it.a])) q[k] = v; }); if (it.g && (k === 'lay' || k === 'gdir' || k === 'x' || k === 'y' || k === 's') && it.lay !== 'free') anims.forEach((q) => { if (q.g === it.g) { q[k] = v; if (k === 'lay') { q.x = it.x; q.y = it.y; } } }); if (k === 'lay') anims.forEach((q) => { if (q.g === it.g) q.lay = v; }); touched(); drawAnims(true); };
      const num = (l, k, d, mn, mx, sp, tt) => { const x = el('input', { type: 'number', value: it[k] === undefined ? d : Math.round(it[k] * 100) / 100, min: mn, max: mx, step: sp }); x.oninput = () => { if (x.value !== '') up(k, +x.value); }; f.appendChild(el('label', { textContent: l, title: tt || '' }, [x])); };
      const dd = (l, k, list) => f.appendChild(el('label', { textContent: l }, [sel(list, it[k], (v) => { up(k, v); preview(it); if (k === 'role' || k === 'entry') drawAnims(); })]));
      num('Empieza (s)', 't', 0, 0, 99999, 0.1); num('Velocidad (frames)', 'dur', 15, 3, 300, 1, 'Menos = más rápido');
      const c = CA.INFO[it.a].o;
      if (it.a === 'img') { num('Se ve (s)', 'len', 3, 0.2, 9999, 0.5); dd('Entrada', 'entry', CA.ENTRIES); if (it.entry === 'shots') { dd('Llega', 'way', CA.WAYS); dd('Lado', 'gdir', [['l', 'Derecha'], ['r', 'Izquierda']]); } if (it.g && anims.filter((q) => q.g === it.g).length > 1) dd('Acomodo', 'lay', CA.LAYS); num('Giro', 'rot', 0, -360, 360, 1); }
      else { if (c.trans) dd('Uso', 'role', [['free', 'Suelta'], ['trans', 'Transición']]); if (c.kind) dd('Forma', 'kind', c.kind); if (c.dir) dd('Lado', 'dir', c.dir); if (c.path) dd('Recorrido', 'path', CA.PATHS); num('Grosor', 'w', 1, 0.2, 6, 0.1, 'Qué tan gruesas se dibujan las líneas y piezas'); }
      if (it.role !== 'trans') { num('Horizontal (%)', 'x', 50, -20, 120, 1); num('Vertical (%)', 'y', 50, -20, 120, 1); num('Tamaño (%)', 's', 100, 5, 400, 5); }
      const bs = el('div', { className: 'w2 row' });
      const bt = (t, fn) => { const b = el('button', { textContent: t }); b.onclick = fn; bs.appendChild(b); };
      bt('Ver', () => preview(it));
      if (it.a !== 'img') bt('Otra variante', () => { up('seed', newSeed()); preview(it); });
      if (it.a === 'img') bt(it.round ? 'Esquinas rectas' : 'Esquinas redondas', () => { up('round', !it.round); drawAnims(); });
      bt('Duplicar', () => { const q = Object.assign({}, it, { id: 'a' + Date.now(), t: curTime(), g: it.g ? 'g' + Date.now() : undefined, lay: it.a === 'img' ? 'free' : it.lay }); anims.push(q); anims.sort((a, b) => a.t - b.t); pick(q, true); touched(); });
      f.appendChild(bs); return f;
    }
    drawAnims = (onlyTl) => {
      const tla = $('tlAnim'); tl.classList.toggle('an', anims.length > 0); tla.textContent = '';
      const laneEnd = []; // carriles: las que se pisan van una debajo de otra
      anims.forEach((it) => { const a0 = it.t, a1 = it.t + CA.length(it, st().fps); let k = laneEnd.findIndex((e) => e <= a0 + 0.001); if (k < 0) { k = laneEnd.length; laneEnd.push(0); } laneEnd[k] = a1; it._ln = k; });
      tl.style.setProperty('--lanes', Math.max(1, laneEnd.length)); tlHeight();
      anims.forEach((it) => {
        const b = el('div', { className: 'ablk' + (aSel(it) ? ' on' : ''), textContent: CA.INFO[it.a].name, title: CA.INFO[it.a].name });
        b.style.top = (it._ln || 0) * 22 + 'px'; const put = () => { b.style.left = it.t * pps + 'px'; b.style.width = Math.max(10, CA.length(it, st().fps) * pps) + 'px'; }; put();
        b.onpointerdown = (e) => { e.stopPropagation(); e.preventDefault(); showSec('A');
          if (e.ctrlKey || e.metaKey || e.shiftKey) { if (animSel) animSet.add(animSel); if (animSet.has(it) && it !== animSel) animSet.delete(it); else animSet.add(it); animSel = it; drawAnims(); queuePv(); return; }
          if (!animSet.has(it)) animSet.clear(); const G = animSet.size ? [...animSet] : [it], T0 = G.map((q) => q.t), x0 = e.clientX; let mv = false; animSel = it; b.classList.add('on'); queuePv();
          const m = (v) => { if (Math.abs(v.clientX - x0) > 3) mv = true; if (mv) { const d = Math.max(-Math.min(...T0), (v.clientX - x0) / pps); G.forEach((q, k) => { q.t = T0[k] + d; }); drawAnims(true); queuePv(); } };
          const u = () => { removeEventListener('pointermove', m); removeEventListener('pointerup', u); anims.sort((p, q) => p.t - q.t); if (!mv && !animSet.size) seekT(it.t); drawAnims(); touched(); }; addEventListener('pointermove', m); addEventListener('pointerup', u); };
        tla.appendChild(b);
      });
      if (onlyTl) return;
      const box = $('anList'); box.textContent = '';
      if (!anims.length) box.appendChild(el('p', { className: 'hint', textContent: 'Aún no hay. Pulsa una animación de arriba para agregarla en el cabezal.' }));
      anims.forEach((it) => {
        const h = el('div', { className: 'h' }, [el('b', { textContent: CA.INFO[it.a].name + (it.a === 'img' ? ' · ' + path.basename(it.f) : it.role === 'trans' ? ' · transición' : '') }), el('span', { className: 'hint', textContent: clock(it.t) })]), x = el('button', { textContent: 'Quitar' });
        x.onclick = (e) => { e.stopPropagation(); anims.splice(anims.indexOf(it), 1); if (animSel === it) animSel = null; drawAnims(); touched(); };
        h.appendChild(x); h.onclick = (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) { if (animSel) animSet.add(animSel); if (animSet.has(it)) animSet.delete(it); else animSet.add(it); animSel = it; drawAnims(); queuePv(); return; } if (animSel === it) { pick(null); } else { seekT(it.t); $('anColor').value = it.color; $('anHex').value = it.color.toUpperCase(); pick(it, true); drawAn(); } };
        const d = el('div', { className: 'anIt' + (aSel(it) ? ' on' : '') }, [h]); if (it === animSel) d.appendChild(fields(it)); box.appendChild(d);
      });
    };
    // arrastrar la elegida sobre el video
    $('frame').addEventListener('pointerdown', (e) => {
      if (!animSel || animSel.role === 'trans') return; const r = cv.getBoundingClientRect();
      const P0 = { x: (e.clientX - r.left) / r.width * 100, y: (e.clientY - r.top) / r.height * 100 }, multi = animSet.size > 1, B0 = new Map(anims.map((q) => [q, [q.x, q.y]]));
      const m = (v) => { const p = { x: Math.round((v.clientX - r.left) / r.width * 1000) / 10, y: Math.round((v.clientY - r.top) / r.height * 1000) / 10 }; if (multi) { anims.forEach((q) => { if (animSet.has(q) || (q.g && [...animSet].some((z) => z.g === q.g && z.lay !== 'free'))) { const b0 = B0.get(q); q.x = Math.round((b0[0] + p.x - P0.x) * 10) / 10; q.y = Math.round((b0[1] + p.y - P0.y) * 10) / 10; } }); } else anims.forEach((q) => { if (q === animSel || (animSel.g && q.g === animSel.g && animSel.lay !== 'free')) Object.assign(q, p); }); animT = animSel.t + Math.min(CA.length(animSel, st().fps) * 0.45, animSel.dur / st().fps * 1.2); queuePv(); };
      const u = () => { removeEventListener('pointermove', m); removeEventListener('pointerup', u); animT = null; drawAnims(); touched(); }; m(e); addEventListener('pointermove', m); addEventListener('pointerup', u);
    });
    CA.onImage = queuePv; drawAnims(); drawAn();
    window.CS_anim = {
      box: (hit, add) => { if (!add) animSet.clear(); document.querySelectorAll('#tlAnim .ablk').forEach((x, i) => { if (hit(x)) animSet.add(anims[i]); }); if (animSet.size === 1) { animSel = [...animSet][0]; animSet.clear(); } else if (animSet.size) animSel = [...animSet][0]; drawAnims(); queuePv(); },
      clearSel: () => { animSet.clear(); },
      delSel: () => { const G = animSet.size ? [...animSet] : animSel && $('tA').style.display !== 'none' ? [animSel] : []; if (!G.length) return false; anims = anims.filter((q) => !G.includes(q)); animSet.clear(); animSel = null; drawAnims(); touched(); queuePv(); return true; },
      add: (o) => { const i = add(o); drawAnims(); touched(); return i; }, addImgs, list: () => anims, pick, clear: () => { anims.length = 0; animSel = null; drawAnims(); queuePv(); } };
  })();


  // para las pruebas automáticas (tools/prueba-app.js)
  window.CS = { plainText: () => plainText(), openMedia, runExport, getSubs: () => subs, setSubs: (s) => { subs = s; changed(); }, seek: (t) => { vid.currentTime = t; queuePv(); } };

  // azul = acción nueva · amarillo = ajustar
  ['btnTxt', 'btnPresetExport', 'btnPresetImport'].forEach((id) => $(id).classList.add('primary'));
  ['btnRule', 'btnPresetSave', 'btnFonts'].forEach((id) => $(id).classList.add('adj'));

  // ---------- inicio ----------
  (async () => {
    INFO = await ipcRenderer.invoke('info');
    $('verTxt').textContent = INFO.version;
    try { fontList = JSON.parse(localStorage.getItem('cs_fonts') || '[]'); } catch (e) { fontList = []; }
    if (fontList.length) $('fontInfo').textContent = fontList.length + ' fuentes'; else scanFonts();
    STYLE_IDS.concat(UI_IDS, ['caps', 'safeZone']).forEach((k) => { $(k).addEventListener('change', save); });
    load();
    setAlign(align); setActive(activeColor);
    renderSwatches(); renderPresets(getPresets()[localStorage.getItem('sb_activeBrand') || ''] ? localStorage.getItem('sb_activeBrand') : ''); syncRuleUI(); syncFmt(); syncFmtSeg(); syncFontSel(); loadFaces();
    renderList();
    if (!fs.existsSync(INFO.ffmpeg)) status('Falta ffmpeg (' + INFO.ffmpeg + '). Reinstala Captionation Studio.', 'err');
    // actualizaciones: lee version.json de la web; si hay versión nueva, se descarga e instala sola
    // (sin internet no pasa nada). CS_UPDATE_JSON permite probarlo con un archivo local.
    setTimeout(async () => {
      try {
        const src = process.env.CS_UPDATE_JSON || SITE + 'version.json?t=' + Date.now();
        const j = /^https:/.test(src) ? await getJson(src) : JSON.parse(fs.readFileSync(src, 'utf8').replace(/^﻿/, ''));
        const c = j && j.studio;
        if (!c || !newer(c.version, INFO.version)) return;
        $('updTxt').textContent = 'Nueva versión ' + c.version + ' disponible' + (c.notes ? ': ' + c.notes : '');
        $('updBtn').textContent = INFO.packaged && c.exe ? 'Actualizar ahora' : 'Descargar';
        $('updBtn').onclick = () => { if (INFO.packaged && c.exe) updateNow(c); else openUrl(c.url || SITE); };
        $('updBar').classList.add('on');
      } catch (e) {}
    }, 1500);
    async function updateNow(c) {
      if (exporting || wBusy) { $('updTxt').textContent = 'Espera a que termine la exportación o la transcripción y vuelve a pulsar.'; return; }
      $('updBtn').disabled = true;
      const file = path.join(os.tmpdir(), 'Instalador Captionation Studio ' + c.version + '.exe');
      try {
        if (/^https:/.test(c.exe)) {
          wCancel = false;
          await wDownload(c.exe, file + '.part', (g, t) => { $('updTxt').textContent = 'Descargando la versión ' + c.version + '… ' + mb(g) + (t ? ' de ' + mb(t) : ''); });
          if (c.sha256 && (await wSha256(file + '.part')) !== String(c.sha256).toLowerCase()) throw new Error('La descarga no es válida (huella distinta). Intenta de nuevo.');
          fs.renameSync(file + '.part', file);
        } else fs.copyFileSync(c.exe, file);
        saveProject(); save();
        $('updTxt').textContent = 'Instalando la versión ' + c.version + '… la app se cierra y se vuelve a abrir sola.';
        await new Promise((r) => setTimeout(r, 900));
        await ipcRenderer.invoke('install-update', file);
      } catch (e) {
        $('updTxt').textContent = 'No se pudo actualizar: ' + e.message;
        $('updBtn').disabled = false; $('updBtn').textContent = 'Reintentar';
      }
    }
    // pestañas de la última sesión (las de archivos que ya no existen se quitan)
    try {
      const st = JSON.parse(localStorage.getItem('cs_tabs') || '{}');
      tabs = (st.tabs || []).filter((p) => { try { return fs.existsSync(p); } catch (e) { return false; } });
      renderTabs();
      const act = tabs.find((p) => p === st.active) || tabs[tabs.length - 1];
      if (act && (!process.env.CS_TEST || process.env.CS_TEST_RESTORE)) await openMedia(act);
    } catch (e) { renderTabs(); }
    syncRange(); histReset();
  })();
})();
