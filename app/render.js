// =====================================================================
//  Captionation Studio · motor de render (canvas 2D)
//  Lo usan la vista previa y la exportación: lo que ves es lo que sale.
//  Reglas copiadas de la plantilla de After Effects del panel Captionation
//  (renglones equilibrados, interlineado fijo de "Resalte al centro",
//  animaciones de entrada por palabra, caja de karaoke, sombra, glow, fondo).
// =====================================================================
(function (root) {
  'use strict';

  const hexRGB = (h) => [1, 3, 5].map((i) => parseInt(String(h).substr(i, 2), 16) || 0);
  const rgba = (h, a) => { const c = hexRGB(h); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; };
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const EBOX = new WeakMap(), EMO = new Map(); // archivo -> imagen lista
  function emoImg(f) {
    let im = EMO.get(f);
    if (!im) { im = new Image(); EMO.set(f, im); im.onerror = () => EMO.delete(f); im.onload = () => { if (root.CapRender.onEmoji) root.CapRender.onEmoji(); }; try { im.src = 'data:image/png;base64,' + require('fs').readFileSync(f).toString('base64'); } catch (e) {} }
    return im;
  }
  const emoReady = (subs) => Promise.all([].concat(...subs.map((s) => s.tokens.filter((t) => t.emo).map((t) => t.emo.f).concat((s.emos || []).map((e) => e.f)))).map((f) => emoImg(f).decode().catch(() => {})));
  const FAM_REG = '"capReg", "Segoe UI", sans-serif', FAM_BOLD = '"capBold", "Segoe UI", sans-serif';

  // valores efectivos (zona segura TikTok/Reels en 9:16, área de acción en 16:9)
  function resolve(style, W, H) {
    const v = Object.assign({}, style);
    const vert = H > W;
    if (vert) {
      if (v.safeZone) { v.posY = clamp(v.posY, 16, 70); v.posX = clamp(v.posX, 12, 46); v.cpl = Math.min(v.cpl, 18); }
    } else { v.posY = clamp(v.posY, 8, 88); v.posX = clamp(v.posX, 8, 92); }
    return v;
  }

  // "Resalte al centro": solo UNA palabra resaltada (la más larga de las marcadas)
  function oneBold(toks, dis) {
    if (dis === 1) return toks;
    const L = (w) => w.replace(/[^0-9a-záéíóúüñ]/gi, '').length;
    let best = -1;
    toks.forEach((t, i) => { if (t.b && (best < 0 || L(t.w) >= L(toks[best].w))) best = i; });
    if (best < 0) toks.forEach((t, i) => { if (L(t.w) && (best < 0 || L(t.w) > L(toks[best].w))) best = i; });
    return best < 0 ? toks : toks.map((t, i) => ({ w: t.w, b: i === best, emo: t.emo }));
  }

  // cortes equilibrados (misma regla que la plantilla)
  function balLines(ws, wts, maxC, maxL) {
    const n0 = ws.length, cum = []; let tot = 0;
    for (let i = 0; i < n0; i++) { cum.push(tot); tot += wts[i] + (i < n0 - 1 ? 1 : 0); }
    if (n0 < 2 || tot <= maxC * 1.15) return [ws];
    const n = Math.min(maxL || 3, Math.ceil(tot / (maxC * 1.1))), cuts = []; let prev = 0;
    for (let r = 1; r < n; r++) {
      const goal = tot * r / n; let bj = -1, bd = 1e9;
      for (let i = prev + 1; i < n0; i++) {
        let d = Math.abs(cum[i] - goal);
        if (ws[i - 1].w.length <= 3) d += tot / n * 0.35;
        if (r === n - 1 && i === n0 - 1 && ws[i].w.length <= 4) d += tot;
        if (d < bd) { bd = d; bj = i; }
      }
      if (bj < 0) break;
      cuts.push(bj); prev = bj;
    }
    const out = []; let s = 0;
    cuts.concat([n0]).forEach((c) => { out.push(ws.slice(s, c)); s = c; });
    return out;
  }

  // inicio de cada palabra (segundos desde el inicio del subtítulo)
  function wordTimes(sub) {
    const t = sub.tokens;
    if (sub.wordStarts && sub.wordStarts.length === t.length) return sub.wordStarts;
    const real = t.filter((x) => !x.emo);
    if (sub.wordStarts && real.length < t.length && sub.wordStarts.length === real.length) { let k = 0, last = 0; return t.map((x) => { if (!x.emo) last = sub.wordStarts[k++]; return last; }); }
    const dur = Math.max(0.1, (sub.end - sub.start) / 1000);
    const weights = t.map((x) => x.w.length + 2), total = weights.reduce((a, b) => a + b, 0) || 1;
    let acc = 0;
    return weights.map((w) => { const v = dur * 0.9 * acc / total; acc += w; return v; });
  }

  // ---------- maquetación (se calcula una vez por subtítulo y estilo) ----------
  const cache = new WeakMap();
  let fontEpoch = 0;
  function fontsChanged() { fontEpoch++; }

  function setFont(ctx, bold, sz, track) {
    ctx.font = sz.toFixed(2) + 'px ' + (bold ? FAM_BOLD : FAM_REG);
    try { ctx.letterSpacing = (track / 1000 * sz).toFixed(3) + 'px'; } catch (e) {}
  }

  function layout(ctx, sub, st, W, H) {
    const key = JSON.stringify(st) + '|' + W + 'x' + H + '|' + fontEpoch + '|' + sub.tokens.map((t) => (t.b ? '*' : '') + t.w + (t.emo ? t.emo.f + t.emo.s : '')).join(' ');
    const c = cache.get(sub);
    if (c && c.key === key) return c.L;

    const caps = !!st.caps, size = +st.tam, track = +st.track2;
    const all = oneBold(sub.tokens, st.dis).map((t, i) => ({ i, w: caps ? t.w.toLocaleUpperCase('es') : t.w, b: !!t.b, emo: t.emo }));
    const esc0 = Math.max(10, +st.esc) / 100;
    const bS = all.findIndex((t) => t.b); let bE = -1; all.forEach((t, i) => { if (t.b) bE = i; });
    const rec = +st.dis === 4 && bS > 0, capt = !rec && st.dis !== 1 && bS >= 0;
    if (rec) all.forEach((t, i) => { if (i > bS) t.b = true; });
    let escU = esc0;
    if (capt) { const lim = W * 0.86 / (Math.max(1, all[bS].w.length) * size * 0.62); if (escU > lim) escU = Math.max(1, lim); }
    const szB = size * escU;
    const lines = rec ? [all.slice(0, bS), all.slice(bS)] : capt
      ? [all.slice(0, bS), all.slice(bS, bE + 1), all.slice(bE + 1)].filter((l) => l.length)
      : balLines(all, all.map((t) => t.w.length * (t.b ? esc0 : 1)), Math.max(5, +st.cpl));

    ctx.save();
    const words = [], lineInfo = [];
    let base = 0, prevBig = false;
    const gp = size * (0.22 - 0.4 * ((st.junta === undefined ? 100 : +st.junta) - 100) / 100);
    lines.forEach((ln, li) => {
      const big = capt && ln[0].b;
      const mx = ln.some((t) => t.b) ? Math.max(size, szB) : size;
      if (li > 0) {
        if (rec) base += 0.16 * size + 0.74 * szB - size * 0.2 * (st.junta === undefined ? 100 : +st.junta) / 100;
        else if (capt) base += big ? 0.24 * size + gp + 0.74 * szB : (prevBig ? 0.24 * szB + gp + 0.74 * size : 1.2 * size);
        else base += 1.2 * mx;
      }
      prevBig = big;
      let x = 0; const lw = [];
      ln.forEach((t, k) => {
        const sz = t.b ? szB : size;
        setFont(ctx, t.b, sz, track);
        const m = t.emo ? { width: sz * 1.12 * t.emo.s / 100, actualBoundingBoxAscent: sz * 0.72, actualBoundingBoxDescent: sz * 0.2 } : ctx.measureText(t.w);
        const wd = { emo: t.emo, li, i: t.i, text: t.w, b: t.b, sz, x, base, w: m.width,
                     asc: m.actualBoundingBoxAscent || sz * 0.72, desc: m.actualBoundingBoxDescent || sz * 0.2 };
        words.push(wd); lw.push(wd);
        x += m.width;
        if (k < ln.length - 1) {
          const nb = t.b && ln[k + 1].b;
          setFont(ctx, nb, nb ? szB : size, track);
          x += ctx.measureText(' ').width;
        }
      });
      lineInfo.push({ words: lw, width: x, base });
    });
    ctx.restore();

    // alineación dentro del bloque (izq / centro / der)
    const al = +st.align;
    lineInfo.forEach((L) => {
      const dx = al === 1 ? 0 : (al === 3 ? -L.width : -L.width / 2);
      L.words.forEach((w) => { w.x += dx; });
    });
    // caja real de las letras -> se centra en la posición (igual que el punto de anclaje de AE)
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    words.forEach((w) => { x0 = Math.min(x0, w.x); x1 = Math.max(x1, w.x + w.w); y0 = Math.min(y0, w.base - w.asc); y1 = Math.max(y1, w.base + w.desc); });
    if (!words.length) { x0 = x1 = y0 = y1 = 0; }
    const cx = W * st.posX / 100, cy = H * st.posY / 100;
    const ox = cx - (x0 + x1) / 2, oy = cy - (y0 + y1) / 2;
    words.forEach((w) => { w.x += ox; w.base += oy; });
    const L = { words, size, szB, rec, lines: lineInfo, box: { x: x0 + ox, y: y0 + oy, w: x1 - x0, h: y1 - y0 } };
    cache.set(sub, { key, L });
    return L;
  }

  function rrect(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
  }

  // capa de texto reutilizable (las sombras y el glow se aplican a la capa completa, como en AE)
  let layerCv = null;
  function getLayer(w, h) {
    if (!layerCv) layerCv = document.createElement('canvas');
    if (layerCv.width !== w || layerCv.height !== h) { layerCv.width = w; layerCv.height = h; }
    const lc = layerCv.getContext('2d');
    lc.setTransform(1, 0, 0, 1, 0, 0);
    lc.clearRect(0, 0, w, h);
    return lc;
  }

  /**
   * Dibuja un subtítulo en el instante t (segundos desde su inicio).
   * ctx: canvas 2D de salida (ya limpio). W,H: tamaño del video. k: escala del canvas respecto al video (1 al exportar).
   */
  function drawSub(ctx, sub, t, style, W, H, fps, k) {
    if (!sub || !sub.tokens || !sub.tokens.length) return;
    k = k || 1;
    const st = resolve(style, W, H);
    ctx.save();
    ctx.setTransform(k, 0, 0, k, 0, 0);
    const L = layout(ctx, sub, st, W, H);
    const fd = 1 / (fps || 30);
    const stg = Math.max(0, +st.retraso) * fd;
    let dur = Math.max(+st.vel, 1) * fd;
    const est = Math.round(+st.estilo) || 1;
    if (est === 5) dur = fd;
    const N = L.words.length, total = Math.max(0.1, N * stg + dur), ent = entry(L, est, t, N, stg, dur, fd, total, st);

    // fondo
    const fOp = +st.fOp;
    if (fOp > 0 && L.words.length) {
      const e = clamp(t / dur, 0, 1), a = fOp / 100 * (e * e * (3 - 2 * e)), m = +st.fMargen;
      ctx.fillStyle = rgba(st.fColor, a);
      rrect(ctx, L.box.x - m, L.box.y - m, L.box.w + 2 * m, L.box.h + 2 * m, +st.fRed);
      ctx.fill();
    }

    // palabra que se dice (karaoke)
    const kar = Math.round(+st.kar);
    let cur = -1;
    if (kar > 0) { const tm = wordTimes(sub); for (let i = 0; i < tm.length; i++) if (t >= tm[i]) cur = i; }
    if (kar === 1 && cur >= 0) {
      const w = L.words.find((x) => x.i === cur);
      if (w) {
        const m = +st.cajaM;
        ctx.fillStyle = st.colCaja;
        rrect(ctx, w.x - m, w.base - w.sz * 0.75 - m, w.w + 2 * m, w.sz * 0.97 + 2 * m, +st.cajaR);
        ctx.fill();
      }
    }

    // texto (en una capa aparte para la sombra y el glow)
    const cw = ctx.canvas.width, ch = ctx.canvas.height;
    const lc = getLayer(cw, ch);
    lc.setTransform(k, 0, 0, k, 0, 0);
    lc.textBaseline = 'alphabetic'; lc.textAlign = 'left';
    const bw = +st.bordeW, track = +st.track2, kk = 1.70158;
    let any = false;
    const paint = (w, n) => {
      const x = clamp((t - n * stg) / dur, 0, 1);
      const pO = ent.alpha ? ent.alpha(w, n) : 1 - Math.pow(1 - x, 3);
      if (pO <= 0.001) return;
      const pM = 1 + (kk + 1) * Math.pow(x - 1, 3) + kk * Math.pow(x - 1, 2), v = 1 - pM;
      let dy = 0, sc = 1;
      if (est === 2) dy = L.size * 0.7 * v;
      else if (est === 6) dy = -L.size * 0.9 * v;
      if (est === 1) sc = 1 - 0.6 * v; else if (est === 7) sc = 1 + 1.2 * v;
      const sy = est === 8 ? 1 + 1.3 * Math.pow(1 - x, 4) : 1;
      lc.save();
      if (ent.clip) ent.clip(lc, w, n);
      lc.globalAlpha = pO;
      if (est === 4 && pO < 1) lc.filter = 'blur(' + (15 * (1 - pO) * k).toFixed(2) + 'px)';
      if (est === 12 && pO < 1) lc.filter = 'blur(' + (4 * (1 - pO) * k).toFixed(2) + 'px)';
      const ax = w.x + w.w / 2, ay = w.base - w.sz * 0.35;
      if (sy !== 1) { lc.translate(0, w.base); lc.scale(1, sy); lc.translate(0, -w.base); }
      if (w.emo) { const im = emoImg(w.emo.f), hh = w.sz * 1.12 * w.emo.s / 100; if (im.complete && im.naturalWidth) { lc.translate(ax, ay + dy); lc.scale(Math.max(0.001, sc), Math.max(0.001, sc)); lc.drawImage(im, -hh / 2, -hh / 2, hh, hh); } lc.restore(); any = true; return; }
      lc.translate(ax, ay + dy); if (sc !== 1) lc.scale(Math.max(0.001, sc), Math.max(0.001, sc)); lc.translate(-ax, -ay);
      setFont(lc, w.b, w.sz, track);
      if (bw > 0) { lc.lineJoin = 'round'; lc.miterLimit = 2; lc.lineWidth = bw; lc.strokeStyle = st.colBorde; lc.strokeText(w.text, w.x, w.base); }
      lc.fillStyle = mix((kar > 0 && w.i === cur) ? st.colAct : (w.b ? st.colBold : st.colReg), st.colCaja, ent.tint || 0);
      lc.fillText(w.text, w.x, w.base);
      lc.restore();
      any = true;
    };
    if (L.rec) { // Recorte: el renglón grande le abre un borde al de arriba
      L.words.forEach((w, n) => { if (w.li === 0) paint(w, n); });
      L.words.forEach((w, n) => {
        if (w.li !== 1 || w.emo || clamp((t - n * stg) / dur, 0, 1) <= 0) return;
        lc.save(); lc.globalCompositeOperation = 'destination-out'; lc.globalAlpha = clamp((t - n * stg) / dur * 2, 0, 1);
        setFont(lc, w.b, w.sz, track); lc.lineJoin = 'round'; lc.lineWidth = L.size * 0.16; lc.strokeText(w.text, w.x, w.base); lc.fillText(w.text, w.x, w.base); lc.restore();
      });
      L.words.forEach((w, n) => { if (w.li === 1) paint(w, n); });
    } else L.words.forEach(paint);
    if (any) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const glowI = +st.glowI;
      if (glowI > 0) {
        ctx.save();
        ctx.shadowColor = rgba(st.colReg, Math.min(1, glowI / 100));
        ctx.shadowBlur = Math.max(0, +st.glowR) * k; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
        for (let i = 0; i < Math.max(1, Math.ceil(glowI / 100)); i++) ctx.drawImage(layerCv, 0, 0);
        ctx.restore();
      }
      const sh = +st.sombra;
      ctx.save();
      if (sh > 0) {
        ctx.shadowColor = 'rgba(0,0,0,' + Math.min(1, 0.5 * sh / 100) + ')';
        ctx.shadowBlur = 18 * k; ctx.shadowOffsetX = 3.5 * k; ctx.shadowOffsetY = 3.5 * k;
      }
      ctx.drawImage(layerCv, 0, 0);
      ctx.restore();
      if (ent.halo > 0) {
        [[0.3, 0.63], [1.2, 0.75]].forEach((h) => {
          ctx.save(); ctx.globalCompositeOperation = 'destination-over';
          ctx.shadowColor = rgba(st.colCaja, ent.halo * h[1]); ctx.shadowBlur = L.size * h[0] * k; ctx.shadowOffsetX = cw * 3; ctx.drawImage(layerCv, -cw * 3, 0); ctx.restore();
        });
      }
    }
    ctx.setTransform(k, 0, 0, k, 0, 0);
    if (ent.over) ent.over(ctx);
    // emojis arriba del bloque o libres
    (sub.emos || []).forEach((e) => {
      const im = emoImg(e.f); if (!im.complete || !im.naturalWidth) return;
      const hh = L.size * 1.12 * e.s / 100, x = clamp(t / Math.max(dur, 3 * fd), 0, 1), b = 1.9, p = Math.max(0, 1 + (b + 1) * Math.pow(x - 1, 3) + b * Math.pow(x - 1, 2));
      const X = e.mode === 'free' ? W * e.x / 100 : L.box.x + L.box.w / 2 + W * e.x / 100, Y = e.mode === 'free' ? H * e.y / 100 : L.box.y - L.size * (0.2 + 0.56 * e.s / 100) + H * e.y / 100;
      const ww = hh * im.naturalWidth / im.naturalHeight; EBOX.set(e, [X, Y, ww / 2, hh / 2]);
      if (p > 0.001) ctx.drawImage(im, X - ww * p / 2, Y - hh * p / 2, ww * p, hh * p);
    });
    ctx.restore();
  }
  function mix(a, b, f) { if (!f) return a; const x = hexRGB(a), y = hexRGB(b); return 'rgb(' + x.map((v, i) => Math.round(v + (y[i] - v) * f)).join(',') + ')'; }
  function rnd(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  // entradas 9-14: mismas reglas que la plantilla de After Effects
  function entry(L, est, t, N, stg, dur, fd, total, st) {
    const col = st.colCaja, B = L.box, top = (w) => w.base - w.sz * 0.82, hgt = (w) => w.sz * 1.08;
    if (est === 9) { // escritura: se descubre letra a letra con cursor
      const tw = Math.max(0.3, N * stg + dur * 1.6), sum = L.words.reduce((a, w) => a + w.w, 0) || 1; let acc = 0;
      const seg = L.words.map((w) => { const a = acc / sum * tw; acc += w.w; return [a, acc / sum * tw]; });
      const f = (n) => clamp((t - seg[n][0]) / Math.max(1e-6, seg[n][1] - seg[n][0]), 0, 1);
      return { alpha: (w, n) => (t >= seg[n][0] ? 1 : 0),
        clip: (c, w, n) => { c.beginPath(); c.rect(w.x - L.size, w.base - w.sz * 2, L.size + w.w * f(n) + (f(n) >= 1 ? L.size : 0), w.sz * 4); c.clip(); },
        over: (c) => {
          let n = 0; while (n < N - 1 && t >= seg[n][1]) n++;
          const w = L.words[n], done = t >= tw; if (!w || (done && (t > tw + 1.4 || Math.floor((t - tw) / 0.35) % 2 === 1))) return;
          c.fillStyle = '#ffffff'; c.fillRect(w.x + w.w * f(n) + (done ? L.size * 0.08 : 0), top(w), Math.max(2, L.size * 0.045), hgt(w));
        } };
    }
    if (est === 10) { // selector: el recuadro se arrastra y descubre el bloque
      const T = Math.max(0.5, total * 1.3), p = ease(t / T), pd = L.size * 0.14, x0 = B.x - pd, x1 = B.x + B.w + pd, y0 = B.y - pd, y1 = B.y + B.h + pd, xx = x0 + (x1 - x0) * p;
      return { alpha: () => 1, clip: (c) => { c.beginPath(); c.rect(x0 - L.size, y0 - L.size, xx - x0 + L.size, y1 - y0 + 2 * L.size); c.clip(); },
        over: (c) => {
          const a = 1 - clamp((t - T - 0.15) / 0.2, 0, 1); if (a <= 0) return;
          const u = L.size * 0.03;
          c.save(); c.globalAlpha = a; c.fillStyle = rgba(col, 0.22); c.fillRect(x0, y0, xx - x0, y1 - y0); c.strokeStyle = col; c.lineWidth = u; c.strokeRect(x0, y0, xx - x0, y1 - y0);
          [[x0, y0], [x0, y1], [xx, y0], [xx, y1]].forEach((q) => { c.fillStyle = '#fff'; c.fillRect(q[0] - u * 2.4, q[1] - u * 2.4, u * 4.8, u * 4.8); c.strokeRect(q[0] - u * 2.4, q[1] - u * 2.4, u * 4.8, u * 4.8); });
          const s = L.size / 110; c.translate(xx, y1); c.beginPath(); [[0, 0], [0, 60], [14, 47], [23, 68], [33, 64], [23, 43], [43, 43]].forEach((q, i) => (i ? c.lineTo(q[0] * s, q[1] * s) : c.moveTo(0, 0))); c.closePath(); c.fillStyle = col; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = u; c.stroke(); c.restore();
        } };
    }
    if (est === 11) { // caja: tapa, se retira y el texto parpadea
      const sw = Math.max(stg, dur * 0.8, 7 * fd);
      return { alpha: (w, n) => { const q = Math.floor((t - n * sw - sw * 0.45) / fd + 0.01); return q < 0 || q === 2 || q === 4 ? 0 : 1; },
        over: (c) => L.words.forEach((w, n) => {
          const u = (t - n * sw) / sw; if (u <= 0 || u >= 1) return;
          const a = ease(u / 0.35), b = ease((u - 0.45) / 0.5), m = L.size * 0.06;
          c.fillStyle = col; c.fillRect(w.x - m + (w.w + 2 * m) * b, top(w), (w.w + 2 * m) * Math.max(0, a - b), hgt(w));
        }) };
    }
    if (est === 12) { const h = 1 - ease((t - total - 0.12) / 0.45); return { tint: 0.28 * h, halo: h }; }
    if (est === 13) {
      return { alpha: (w, n) => { const d = Math.floor((t - n * stg) / fd + 0.01), nz = Math.max(6, Math.round(dur / fd * 1.3)); if (d < 0) return 0; if (d >= nz) return 1; const r = rnd(n * 37 + d); return r < 0.45 ? 0 : r < 0.65 ? 0.25 : 1; },
        over: (c) => { for (let z = 0; z < 5; z++) { const ww = B.w * (0.25 + rnd(z * 13 + 5) * 0.35), x0 = B.x + (B.w - ww) * z / 4 * (0.7 + 0.3 * rnd(z * 7 + 1)), y = B.y - L.size * 0.1 + (B.h + L.size * 0.2) * z / 4, ts = z * dur * 0.35, f = clamp((t - ts) / (dur * 0.5), 0, 1), g = clamp((t - ts - dur * 0.35) / (dur * 0.6), 0, 1); if (f > g) { c.fillStyle = col; c.fillRect(x0 + ww * g, y, ww * (f - g), Math.max(2, L.size * 0.06)); } } } };
    }
    if (est === 14) {
      const u = Math.max(4, L.size * 0.13), p = clamp(t / total, 0, 1);
      return { alpha: () => (t < 0 ? 0 : 1),
        clip: (c, w) => {
          if (p >= 1) return;
          c.beginPath();
          const x0 = Math.floor((w.x - u) / u), x1 = Math.ceil((w.x + w.w + u) / u), y0 = Math.floor((w.base - w.sz) / u), y1 = Math.ceil((w.base + w.sz * 0.35) / u);
          for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) if (rnd(x * 57 + y * 131) < p) c.rect(x * u, y * u, u + 0.6, u + 0.6);
          c.clip();
        },
        over: (c) => {
          if (p >= 1) return;
          const fr = Math.floor(t / fd / 2 + 0.01); c.save(); c.fillStyle = col; c.shadowColor = col; c.shadowBlur = L.size * 0.35;
          for (let z = 0; z < 14; z++) { const s = z * 17 + 3 + fr * 101; if (rnd(s) >= 0.75 * (1 - p) + 0.1) continue; const b = rnd(s + 0.3) < 0.25 ? 2 : 1, nx = Math.max(1, Math.floor(B.w / u)), ny = Math.max(1, Math.floor(B.h / u)); c.fillRect(B.x + Math.floor(rnd(s + 0.1) * nx) * u, B.y + Math.floor(rnd(s + 0.2) * ny) * u, u * b, u * b); }
          c.restore();
        } };
    }
    return {};
  }

  // subtítulo activo en el instante T (segundos del video). subs ordenados por inicio.
  function activeAt(subs, T) {
    const ms = T * 1000;
    let lo = 0, hi = subs.length - 1, best = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (subs[m].start <= ms) { best = m; lo = m + 1; } else hi = m - 1; }
    for (let i = best; i >= 0 && i > best - 4; i--) if (subs[i].start <= ms && ms < subs[i].end) return subs[i];
    return null;
  }

  root.CapRender = { drawSub, emoBox: (e) => EBOX.get(e), emoImg, emoReady,  activeAt, resolve, oneBold, balLines, wordTimes, fontsChanged, hexRGB };
})(window);
