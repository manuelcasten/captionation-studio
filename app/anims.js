// =====================================================================
//  Captionation Studio - animaciones dibujadas encima del video (transparentes al exportar).
//  Trazos, elementos, transiciones e imagenes con entrada. Mismo lenguaje visual que el panel de After Effects.
// =====================================================================
(function (root) {
  'use strict';
  const TAU = Math.PI * 2, cl = (x) => Math.max(0, Math.min(1, x)), out = (x) => 1 - Math.pow(1 - cl(x), 3), io = (x) => { x = cl(x); return x * x * (3 - 2 * x); };
  const rng = (seed) => { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
  const mixW = (hex, f) => '#' + [1, 3, 5].map((i) => { const v = parseInt(hex.substr(i, 2), 16) || 0; return Math.round(v + (255 - v) * f).toString(16).padStart(2, '0'); }).join('');

  // ---------- catalogo: nombre, que hace, opciones
  const DIR4 = [['l', 'Izq → der'], ['r', 'Der → izq']], COR = [['lt', 'Arriba izq.'], ['rt', 'Arriba der.'], ['lb', 'Abajo izq.'], ['rb', 'Abajo der.']];
  const LIST = [
    ['Imagen o captura (con entrada)', [
      ['img', 'Imagen', 'Pon una o varias imágenes, capturas o logos encima del video y elige cómo entran y cómo se acomodan.', {}]]],
    ['Trazos', [
      ['trails', 'Trazos', 'Una gota de luz vuela por la pantalla hasta el punto que elijas.', { path: 1, trans: 1 }],
      ['streak', 'Estela', 'Un trazo cruza la pantalla de lado a lado.', { path: 1 }],
      ['lines', 'Líneas', 'Varios haces rectos cruzan a toda velocidad.', { dir: DIR4, trans: 1 }],
      ['arcs', 'Arcos', 'Dos o tres curvas de luz cruzan por encima del punto elegido.', { trans: 1 }],
      ['spark', 'Chispas', 'Trazos cortos y curvos saltan alrededor del punto elegido.', { trans: 1 }]]],
    ['Elementos', [
      ['load', 'Carga', 'Una barra o un signo que se completa.', { kind: [['bar', 'Barra'], ['circle', 'Círculo'], ['x', 'X'], ['!', '!'], ['?', '?']] }],
      ['wave', 'Onda', 'Un anillo que se abre desde el centro, como un golpe.', { trans: 1 }],
      ['blocks', 'Bloques', 'Cuadritos que parpadean en una esquina, como píxeles sueltos.', { dir: COR, trans: 1 }],
      ['cursor', 'Cursor', 'Un cursor llega al punto elegido, hace clic y se queda un momento.', { kind: [['arrow', 'Flecha'], ['hand', 'Mano']] }],
      ['burst', 'Explosión', 'Piezas de color disparadas desde el centro.', { kind: [['dia', 'Rombo'], ['circle', 'Círculo'], ['tri', 'Triángulo']], trans: 1 }],
      ['slash', 'Corte', 'Un tajo de luz en diagonal.', { dir: DIR4, trans: 1 }],
      ['arrow', 'Flecha', 'Una flecha dibujada a mano que señala el punto elegido.', { dir: DIR4 }],
      ['mark', 'Marca', 'Círculo, subrayado, tachado o visto, dibujado a mano.', { kind: [['circle', 'Círculo'], ['line', 'Subrayado'], ['cross', 'Tachado'], ['check', 'Visto']] }],
      ['wipe', 'Barrido', 'Barras de color que cruzan la pantalla.', { dir: DIR4, trans: 1 }]]]
  ];
  const INFO = {}; LIST.forEach((g) => g[1].forEach((a) => { INFO[a[0]] = { name: a[1], help: a[2], o: a[3] }; }));
  const PATHS = [['azar', 'Al azar'], ['barrido', 'Barrido'], ['arco', 'Arco'], ['ola', 'Ola'], ['diagonal', 'Diagonal'], ['lazo', 'Lazo'], ['ese', 'Ese'], ['espiral', 'Caracol']];
  const ENTRIES = [['none', 'Sin entrada', 'Aparece de golpe.'], ['fade', 'Suave', 'Aparece poco a poco.'], ['pop', 'Pop', 'Crece con un pequeño rebote.'], ['neon', 'Neón', 'Se enciende con halo de color y se enfría.'], ['flick', 'Parpadeo', 'Aparece a destellos.'], ['drop', 'Caída', 'Cae, se aplasta y rebota.'], ['stretch', 'Estirar', 'Entra alargada en vertical.'], ['write', 'Escritura', 'Se descubre de lado a lado con un cursor.'], ['select', 'Selector', 'Un cursor arrastra el recuadro y la descubre.'], ['pixel', 'Píxel', 'Se arma en cuadros.'], ['shots', 'Capturas', 'Entra girando con borde de luz.']];
  const LAYS = [['free', 'Donde las ponga'], ['fan', 'Abanico en cascada'], ['row', 'En fila'], ['col', 'En columna'], ['stack', 'Apiladas'], ['stairs', 'Escalera'], ['arch', 'En arco'], ['circle', 'En círculo']];
  const WAYS = [['trazo', 'El trazo las enciende'], ['recta', 'De lado'], ['curva', 'En curva'], ['arriba', 'Desde arriba'], ['abajo', 'Desde abajo'], ['zoom', 'Creciendo']];
  const LEN = { trails: 1.9, streak: 1.6, lines: 2, arcs: 2.4, spark: 2, load: 2.8, wave: 1.9, blocks: 1.7, cursor: 3, burst: 1.8, slash: 1.4, arrow: 3.5, mark: 3.5, wipe: 1.7 };
  const D = (it, fps) => Math.max(3, +it.dur || 15) / fps;
  const length = (it, fps) => (it.a === 'img' ? Math.max(0.2, +it.len || 3) : D(it, fps) * (it.role === 'trans' ? 2 : LEN[it.a] || 2));
  const activeAt = (list, T, fps) => list.filter((it) => T >= it.t - 1e-6 && T < it.t + length(it, fps));

  // ---------- piezas
  function spline(p, n) { // Catmull-Rom
    const o = [], g = (i) => p[Math.max(0, Math.min(p.length - 1, i))];
    for (let i = 0; i < p.length - 1; i++) for (let k = 0; k < n; k++) {
      const t = k / n, a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2), f = (q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t);
      o.push([f(0), f(1)]);
    }
    o.push(p[p.length - 1]); return o;
  }
  // trazo entre dos fracciones del recorrido; tip: [ancho atras, ancho adelante]
  function stroke(x, pts, f0, f1, w, tail, head) {
    f0 = cl(f0); f1 = cl(f1); if (f1 - f0 < 0.002) return;
    const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const T = L[L.length - 1], at = (d) => { let i = 1; while (i < L.length - 1 && L[i] < d) i++; const s = L[i] - L[i - 1] || 1, u = (d - L[i - 1]) / s; return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * u, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * u]; };
    const n = 36, A = [], B = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n, d = (f0 + (f1 - f0) * u) * T, p = at(d), q = at(Math.min(T, d + T * 0.004)), r = at(Math.max(0, d - T * 0.004)), an = Math.atan2(q[1] - r[1], q[0] - r[0]) + Math.PI / 2, ww = w / 2 * (tail ? Math.min(1, u / tail) : 1) * (head ? Math.min(1, (1 - u) / head + 0.05) : 1);
      A.push([p[0] + Math.cos(an) * ww, p[1] + Math.sin(an) * ww]); B.unshift([p[0] - Math.cos(an) * ww, p[1] - Math.sin(an) * ww]);
    }
    x.beginPath(); A.concat(B).forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); x.closePath(); x.fill();
    if (!tail) { x.beginPath(); const p = at(f0 * T); x.arc(p[0], p[1], w / 2, 0, TAU); x.fill(); }
    const h = at(f1 * T); x.beginPath(); x.arc(h[0], h[1], w / 2 * (head ? 0.4 : 1), 0, TAU); x.fill();
  }
  function route(kind, A, B, R) {
    const dx = B[0] - A[0], dy = B[1] - A[1], d = Math.hypot(dx, dy), nx = -dy / d, ny = dx / d, s = R() > 0.5 ? 1 : -1, P = (f, o) => [A[0] + dx * f + nx * o * d * s, A[1] + dy * f + ny * o * d * s];
    if (kind === 'arco') return spline([A, P(0.25, 0.22), P(0.5, 0.3), P(0.75, 0.22), B], 16);
    if (kind === 'ola') return spline([A, P(0.2, 0.1), P(0.4, -0.1), P(0.6, 0.1), P(0.8, -0.1), B], 16);
    if (kind === 'diagonal') return [A, B];
    if (kind === 'lazo') return spline([A, P(0.35, 0.05), P(0.55, 0.2), P(0.45, 0.32), P(0.35, 0.2), P(0.55, 0.02), B], 16);
    if (kind === 'ese') return spline([A, P(0.25, 0.22), P(0.5, 0), P(0.75, -0.22), B], 16);
    if (kind === 'espiral') { const o = [A]; for (let i = 0; i <= 14; i++) { const a = i / 14 * TAU * 1.6, r = d * 0.28 * (1 - i / 14); o.push([B[0] + Math.cos(a + Math.atan2(-dy, -dx)) * r, B[1] + Math.sin(a + Math.atan2(-dy, -dx)) * r]); } return spline(o, 8); }
    return spline([A, P(0.5, 0.08), B], 20);
  }
  const glow = (x, c, b) => { x.shadowColor = c; x.shadowBlur = b; };
  const KINDS = PATHS.slice(1).map((p) => p[0]);

  // ---------- transicion: el color cubre la pantalla (cambio de toma a la mitad) y se va
  function trans(x, it, u, W, H) {
    const R = rng(it.seed), c = it.color, dg = Math.hypot(W, H), a = it.a, cover = u < 0.5, f = io(cover ? u * 2 : (u - 0.5) * 2);
    const shape = (g) => {
      if (a === 'wipe' || a === 'lines' || a === 'trails') {
        const n = a === 'trails' ? 4 : 7, rev = it.dir === 'r';
        for (let i = 0; i < n; i++) { const d = R() * 0.35, q = io((g - d) / (1 - 0.35)), y = H * i / n - 1; x.rect(rev ? W - W * q : 0, y, W * q, H / n + 2); }
      } else if (a === 'blocks') {
        const s = Math.max(W, H) / 12; for (let i = 0; i * s < W; i++) for (let j = 0; j * s < H; j++) if (R() < g || g >= 1) x.rect(i * s, j * s, s + 1, s + 1);
      } else if (a === 'slash') { const h = dg * 1.6 * g; x.moveTo(-W, 0); const an = it.dir === 'r' ? 0.3 : -0.3, co = Math.cos(an), si = Math.sin(an), P = (X, Y) => [W / 2 + X * co - Y * si, H / 2 + X * si + Y * co]; [[-dg, -h / 2], [dg, -h / 2], [dg, h / 2], [-dg, h / 2]].forEach((p, i) => { const q = P(p[0], p[1]); if (i) x.lineTo(q[0], q[1]); else x.moveTo(q[0], q[1]); }); x.closePath(); }
      else if (a === 'burst' && it.kind !== 'circle') { const s = dg * 1.5 * g, n = it.kind === 'tri' ? 3 : 4; for (let i = 0; i < n; i++) { const an = -Math.PI / 2 + i / n * TAU + g * 0.5; x[i ? 'lineTo' : 'moveTo'](W / 2 + Math.cos(an) * s * (n === 3 ? 1.4 : 1), H / 2 + Math.sin(an) * s * (n === 3 ? 1.4 : 1)); } x.closePath(); }
      else if (a === 'arcs') { const l = it.seed % 2; x.arc(l ? 0 : W, 0, dg * 1.02 * g, 0, TAU); x.moveTo(l ? W : 0, H); x.arc(l ? W : 0, H, dg * 0.8 * g, 0, TAU); }
      else if (a === 'spark') for (let i = 0; i < 14; i++) { const X = W * R(), Y = H * R(), q = io((g - R() * 0.3) / 0.7); x.moveTo(X, Y); x.arc(X, Y, dg * (i ? 0.55 : 1.05) * q, 0, TAU); }
      else x.arc(W * it.x / 100, H * it.y / 100, dg * 1.05 * g, 0, TAU);
    };
    x.fillStyle = c;
    if (cover) { x.beginPath(); shape(f); x.fill(); } else { x.fillRect(0, 0, W, H); x.globalCompositeOperation = 'destination-out'; x.beginPath(); shape(f); x.fill(); x.globalCompositeOperation = 'source-over'; }
  }

  // ---------- elementos (u = tiempo en duraciones)
  function cursorArt(x, kind, s) {
    x.beginPath();
    if (kind === 'hand') { x.roundRect(-0.12 * s, 0, 0.24 * s, 0.7 * s, 0.12 * s); x.roundRect(-0.35 * s, 0.4 * s, 0.72 * s, 0.55 * s, 0.2 * s); }
    else { [[0, 0], [0, 1], [0.24, 0.78], [0.39, 1.12], [0.54, 1.06], [0.39, 0.72], [0.71, 0.72]].forEach((p, i) => x[i ? 'lineTo' : 'moveTo'](p[0] * s, p[1] * s)); x.closePath(); }
    x.lineJoin = 'round'; x.lineWidth = s * 0.12; x.strokeStyle = '#fff'; x.stroke(); x.fill();
  }
  const DRAW = {
    trails(x, it, u, q) { const p = route(q.path, [q.R() > 0.5 ? -30 : q.W + 30, q.H * (0.1 + q.R() * 0.8)], [q.cx, q.cy], q.R), f = out(u / 1.1); stroke(x, p, out((u - 0.25) / 1.3), f, 26 * q.k * q.w, 0.9, 0.04); if (u > 0.95) { x.globalAlpha = cl(1 - (u - 0.95) / 0.8); x.beginPath(); x.arc(q.cx, q.cy, (30 + 90 * out((u - 0.95) / 0.8)) * q.k, 0, TAU); x.lineWidth = 8 * q.k * q.w; x.stroke(); } },
    streak(x, it, u, q) { const l = q.R() > 0.5, p = route(q.path === 'espiral' ? 'ola' : q.path, [l ? -40 : q.W + 40, q.cy + (q.R() - 0.5) * q.H * 0.2], [l ? q.W + 40 : -40, q.cy + (q.R() - 0.5) * q.H * 0.2], q.R); stroke(x, p, io((u - 0.25) / 1.1), io(u / 1.1), 22 * q.k * q.w, 0.9, 0.04); },
    lines(x, it, u, q) { const n = 5 + Math.floor(q.R() * 4); for (let i = 0; i < n; i++) { const y = q.cy + (i / (n - 1) - 0.5) * 300 * q.k + (q.R() - 0.5) * 30 * q.k, d = q.R() * 0.4, sp = 0.75 + q.R() * 0.35, a = it.dir === 'r' ? [q.W + 10, y] : [-10, y], b = it.dir === 'r' ? [-10, y] : [q.W + 10, y]; stroke(x, [a, b], io((u - d - sp * 0.25) / sp), io((u - d) / sp), (6 + q.R() * 12) * q.k * q.w, 0.85, 0.05); } },
    arcs(x, it, u, q) { const n = 2 + Math.floor(q.R() * 2), ww = 420 * q.k * q.s, hh = 300 * q.k * q.s; for (let i = 0; i < n; i++) { const s = i % 2 ? -1 : 1, o = (q.R() - 0.5) * 160 * q.k, w2 = ww * (0.8 + q.R() * 0.4), p = spline([[-s * w2 + o, hh * 0.6], [-s * w2 * 0.55 + o, -hh * 0.2], [o, -hh * 0.72], [s * w2 * 0.55 + o, -hh * 0.55], [s * w2 + o, hh * 0.25]].map((z) => [z[0] + q.cx, z[1] + q.cy]), 14), t = u / 1.4 - i * 0.18; stroke(x, p, io((t - 0.28) / 1.05), io(t), 20 * q.k * q.w, 0.95, 0.04); } },
    spark(x, it, u, q) { const n = 10 + Math.floor(q.R() * 5), r0 = 150 * q.k * q.s; for (let i = 0; i < n; i++) { const a = (i + (q.R() - 0.5) * 0.5) / n * TAU, l = (110 + q.R() * 170) * q.k * q.s, b = (q.R() - 0.5) * l * 0.7, d = q.R() * 0.3, sp = 0.6 + q.R() * 0.4, c = Math.cos(a), s = Math.sin(a), P = (f, o) => [q.cx + c * (r0 + l * f) - s * o, q.cy + s * (r0 + l * f) + c * o]; x.fillStyle = q.R() < 0.35 ? mixW(it.color, 0.6) : it.color; stroke(x, spline([P(0, 0), P(0.5, b), P(1, 0)], 12), out((u - d - sp * 0.5) / sp), out((u - d) / sp), (6 + q.R() * 6) * q.k * q.w, 0.6, 0.1); } },
    load(x, it, u, q) {
      const f = io(u / 1.8), o = cl((2.8 - u) / 0.3), s = 120 * q.k * q.s; x.globalAlpha = o * cl(u / 0.15);
      if (it.kind === 'circle') { x.lineCap = 'round'; x.lineWidth = 22 * q.k * q.w; const a = x.globalAlpha; x.globalAlpha = a * 0.25; x.beginPath(); x.arc(q.cx, q.cy, s, 0, TAU); x.stroke(); x.globalAlpha = a; x.beginPath(); x.arc(q.cx, q.cy, s, -TAU / 4, -TAU / 4 + TAU * f); x.stroke(); }
      else if (it.kind === 'x') { const d = s * 0.7; stroke(x, [[q.cx - d, q.cy - d], [q.cx + d, q.cy + d]], 0, io(u / 0.8), 30 * q.k * q.w, 0, 0); stroke(x, [[q.cx + d, q.cy - d], [q.cx - d, q.cy + d]], 0, io((u - 0.7) / 0.8), 30 * q.k * q.w, 0, 0); }
      else if (it.kind === '!' || it.kind === '?') { x.font = '900 ' + Math.round(s * 3) + 'px "Segoe UI", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.save(); x.translate(q.cx, q.cy); const z = u < 0.5 ? out(u / 0.5) * 1.1 : 1; x.scale(z, z); x.fillText(it.kind, 0, 0); x.restore(); }
      else { const w = s * 5, h = 34 * q.k * q.w, X = q.cx - w / 2, Y = q.cy - h / 2, a = x.globalAlpha; x.globalAlpha = a * 0.25; x.beginPath(); x.roundRect(X, Y, w, h, h / 2); x.fill(); x.globalAlpha = a; x.beginPath(); x.roundRect(X, Y, Math.max(h, w * f), h, h / 2); x.fill(); }
    },
    wave(x, it, u, q) { for (let i = 0; i < 2; i++) { const t = (u - i * 0.25) / 1.4; if (t <= 0 || t >= 1) continue; const f = out(t); x.globalAlpha = 1 - t; x.lineWidth = Math.max(0.5, (i ? 8 : 20) * q.k * q.w * (1 - t)); x.beginPath(); x.arc(q.cx, q.cy, 320 * q.k * q.s * f, 0, TAU); x.stroke(); } },
    blocks(x, it, u, q) { const c = 44 * q.k * q.s, r = /r/.test(it.dir), b = /b/.test(it.dir); for (let i = 0; i < 26; i++) { const a = Math.floor(Math.pow(q.R(), 1.8) * 6), d = Math.floor(Math.pow(q.R(), 1.8) * 6), ts = (a + d) / 12 * 0.8 + q.R() * 0.15, o = 0.4 + q.R() * 0.6, ln = 0.4 + q.R() * 0.4, w = q.R() < 0.3, t = u - ts; if (t < 0 || t > ln || (t > 0.06 && t < 0.18)) continue; x.globalAlpha = o; x.fillStyle = w ? mixW(it.color, 0.5) : it.color; x.fillRect(q.cx + (r ? -a : a) * c - (r ? c : 0), q.cy + (b ? -d : d) * c - (b ? c : 0), c, c); } },
    cursor(x, it, u, q) { const f = out(u), px = q.cx + (1 - f) * 260 * q.k, py = q.cy + (1 - f) * 340 * q.k, press = u > 1.05 && u < 1.25 ? 0.82 : 1, s = 70 * q.k * q.s; if (u > 1.1) { const t = (u - 1.1) / 0.8; if (t < 1) { x.globalAlpha = 1 - t; x.lineWidth = 7 * q.k * q.w; x.beginPath(); x.arc(q.cx, q.cy, (10 + 90 * out(t)) * q.k * q.s, 0, TAU); x.stroke(); } } x.globalAlpha = cl(u / 0.2) * cl((3 - u) / 0.3); x.translate(px, py); x.scale(press, press); cursorArt(x, it.kind, s); },
    burst(x, it, u, q) { const n = 16 + Math.floor(q.R() * 8); for (let i = 0; i < n; i++) { const a = i / n * TAU + q.R() * 0.4, s = (14 + q.R() * 26) * q.k * q.w, d = (220 + q.R() * 340) * q.k * q.s * out(u / 1.8), rt = (q.R() - 0.5) * 8 * u, z = u < 0.2 ? u / 0.2 : cl((1.8 - u) / 1.1 + 0.1); x.fillStyle = q.R() < 0.3 ? mixW(it.color, 0.6) : it.color; x.save(); x.translate(q.cx + Math.cos(a) * d, q.cy + Math.sin(a) * d); x.rotate(rt); x.scale(z, z); x.beginPath(); if (it.kind === 'circle') x.arc(0, 0, s, 0, TAU); else (it.kind === 'tri' ? [[0, -s], [s, s * 0.8], [-s, s * 0.8]] : [[0, -s * 1.3], [s * 0.8, 0], [0, s * 1.3], [-s * 0.8, 0]]).forEach((p, j) => x[j ? 'lineTo' : 'moveTo'](p[0], p[1])); x.fill(); x.restore(); } },
    slash(x, it, u, q) { const l = it.dir === 'r' ? -1 : 1, d = Math.hypot(q.W, q.H) * 0.6, A = [q.cx - l * d, q.cy + d * 0.35], B = [q.cx + l * d, q.cy - d * 0.35], t = u / 0.5; stroke(x, [A, B], io((u - 0.35) / 0.6), io(t), 22 * q.k * q.w * (u < 0.35 ? 1 : 1.4), 0.5, 0.5); for (let i = 0; i < 12; i++) { const f = q.R(), z = (q.R() - 0.5) * 160 * q.k, ts = 0.25 + q.R() * 0.2; stroke(x, [[A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f], [A[0] + (B[0] - A[0]) * f + l * Math.abs(z) * 0.6, A[1] + (B[1] - A[1]) * f + z]], out((u - ts - 0.25) / 0.5), out((u - ts) / 0.5), 4 * q.k * q.w, 0, 0.8); } },
    arrow(x, it, u, q) { const l = it.dir === 'r' ? -1 : 1, g = q.k * q.s, B = [q.cx, q.cy], A = [q.cx - l * 360 * g, q.cy + 180 * g], p = spline([A, [q.cx - l * 260 * g, q.cy - 60 * g], [q.cx - l * 120 * g, q.cy - 50 * g], B], 16), w = 16 * q.k * q.w; x.globalAlpha = cl((3.5 - u) / 0.25); stroke(x, p, 0, io(u), w, 0.05, 0); if (u > 0.85) { const f = out((u - 0.85) / 0.4), z = p[p.length - 4], an = Math.atan2(B[1] - z[1], B[0] - z[0]); [2.6, -2.6].forEach((o) => stroke(x, [B, [B[0] + Math.cos(an + o) * 80 * g, B[1] + Math.sin(an + o) * 80 * g]], 0, f, w, 0, 0)); } },
    mark(x, it, u, q) {
      const g = q.k * q.s, w = 16 * q.k * q.w, f = io(u / 1.1); x.globalAlpha = cl((3.5 - u) / 0.25);
      if (it.kind === 'line') stroke(x, spline([[-260, 8], [-90, -8], [90, 6], [260, -6]].map((p) => [q.cx + p[0] * g, q.cy + p[1] * g]), 14), 0, f, w, 0.05, 0.1);
      else if (it.kind === 'cross') { stroke(x, [[q.cx - 240 * g, q.cy - 70 * g], [q.cx + 240 * g, q.cy + 70 * g]], 0, io(u / 0.6), w, 0.05, 0.1); stroke(x, [[q.cx + 240 * g, q.cy - 70 * g], [q.cx - 240 * g, q.cy + 70 * g]], 0, io((u - 0.5) / 0.6), w, 0.05, 0.1); }
      else if (it.kind === 'check') stroke(x, [[q.cx - 110 * g, q.cy], [q.cx - 30 * g, q.cy + 90 * g], [q.cx + 130 * g, q.cy - 110 * g]], 0, f, w * 1.4, 0, 0);
      else { const p = []; for (let i = 0; i <= 22; i++) { const a = -2.2 + i / 20 * TAU; p.push([q.cx + Math.cos(a) * (260 + q.R() * 14 + i * 0.8) * g, q.cy + Math.sin(a) * (130 + q.R() * 10 + i * 0.6) * g]); } stroke(x, spline(p, 6), 0, f, w, 0.08, 0.06); }
    },
    wipe(x, it, u, q) { const n = 6, rev = it.dir === 'r'; for (let i = 0; i < n; i++) { const d = q.R() * 0.4, a = io((u - d - 0.35) / 0.9), b = io((u - d) / 0.9); x.globalAlpha = 0.95; x.fillRect(q.W * (rev ? 1 - b : a), q.H * i / n - 0.5, q.W * (b - a), q.H / n + 1); } }
  };

  // ---------- imagenes
  const IMG = new Map();
  function image(f) {
    let im = IMG.get(f);
    if (!im) { im = new Image(); IMG.set(f, im); im.onload = () => { if (root.CapAnims.onImage) root.CapAnims.onImage(); }; im.onerror = () => IMG.delete(f); try { const e = f.toLowerCase().split('.').pop(); im.src = 'data:image/' + (e === 'jpg' ? 'jpeg' : e === 'svg' ? 'svg+xml' : e) + ';base64,' + require('fs').readFileSync(f).toString('base64'); } catch (e) { IMG.delete(f); } }
    return im;
  }
  const ready = (list) => Promise.all(list.filter((i) => i.a === 'img').map((i) => image(i.f).decode().catch(() => {})));
  let tmp = null;
  // acomodo de un grupo: desplazamiento y giro final de la imagen i de n
  function place(it, n, i, mw, mh) {
    const f = n > 1 ? i / (n - 1) - 0.5 : 0, an = -Math.PI / 2 + i / n * TAU, rr = Math.max(mw, mh) * Math.max(0.75, n * 0.24);
    switch (it.lay) {
      case 'fan': { const c = n > 1 ? i / (n - 1) : 1, b = it._big, sg = it.gdir === 'r' ? -1 : 1; return n > 1 ? [sg * b * (-0.62 + 1.05 * Math.pow(c, 0.85)), b * (-0.95 + 1.55 * Math.pow(c, 1.25)), sg * (-13 + 30 * c), b * (0.4 + 0.6 * Math.pow(c, 1.15))] : [0, 0, sg * 8, b]; }
      case 'row': return [f * (n - 1) * mw * 1.06, 0, 0];
      case 'col': return [0, f * (n - 1) * mh * 1.06, 0];
      case 'stack': return [f * mw * 0.06, f * mh * 0.06, f * 12];
      case 'stairs': return [f * (n - 1) * mw * 0.45, f * (n - 1) * mh * 0.4, 0];
      case 'arch': return [f * (n - 1) * mw * 0.8, f * f * mh * 1.2 - mh * 0.15, f * 36];
      case 'circle': return [Math.cos(an) * rr, Math.sin(an) * rr, 0];
      default: return [0, 0, 0];
    }
  }
  function drawImg(x, it, t, W, H, fps, all) {
    const im = image(it.f); if (!im.complete || !im.naturalWidth) return;
    const d = D(it, fps), R = rng(it.seed), size = (z) => { const i2 = image(z.f), r = i2.naturalWidth ? i2.naturalHeight / i2.naturalWidth : 1, w = W * z.s / 100; return [w, w * r]; };
    let [w, h] = size(it), cx = W * it.x / 100, cy = H * it.y / 100, rot = +it.rot || 0, z = 1;
    if (it.lay && it.lay !== 'free') {
      const G = all.filter((q) => q.g === it.g), n = G.length, i = G.indexOf(it), mw = Math.max(...G.map((q) => size(q)[0])), mh = Math.max(...G.map((q) => size(q)[1])), fan = it.lay === 'fan'; it._big = Math.min(W, H) * 1.15 * it.s / 100; const P = G.map((q, j) => place(it, n, j, mw, mh)), hw = (q, j) => { const z2 = size(G[j]); return fan ? [z2[0] * P[j][3] / Math.max(...z2), z2[1] * P[j][3] / Math.max(...z2)] : [mw, mh]; };
      z = Math.min(1, W * 0.48 / Math.max(...P.map((p, j) => Math.abs(p[0]) + hw(p, j)[0] / 2)), H * 0.48 / Math.max(...P.map((p, j) => Math.abs(p[1]) + hw(p, j)[1] / 2)));
      cx += P[i][0] * z; cy += P[i][1] * z; rot += P[i][2]; if (fan) { const hq = hw(0, i); w = hq[0] * z; h = hq[1] * z; } else { w *= z; h *= z; } G.forEach((q, j) => { q._q = [W * it.x / 100 + P[j][0] * z, H * it.y / 100 + P[j][1] * z, fan ? it._big * z : mw * z]; });
    }
    if (it.entry === 'shots' && it.way === 'trazo') t -= d * 0.35;
    const u = t / d, e = it.entry || 'none', L = Math.max(0.2, +it.len || 3);
    if (!tmp) tmp = document.createElement('canvas');
    const c = tmp, sc = x.getTransform().a, cw = Math.max(2, Math.round(w * sc)), ch = Math.max(2, Math.round(h * sc)); c.width = cw; c.height = ch;
    const g = c.getContext('2d'), rad = it.round ? Math.min(cw, ch) * 0.07 : 0;
    if (rad) { g.beginPath(); g.roundRect(0, 0, cw, ch, rad); g.clip(); }
    g.drawImage(im, 0, 0, cw, ch);
    x.save(); x.globalAlpha = cl((L - t) / 0.12);
    let sx = 1, sy = 1, dx = 0, dy = 0, dr = 0, extra = null, extra2 = false;
    const f = out(u);
    if (e === 'fade') x.globalAlpha *= f;
    else if (e === 'pop') { const b = 1.70158, p = u >= 1 ? 1 : 1 + (b + 1) * Math.pow(cl(u) - 1, 3) + b * Math.pow(cl(u) - 1, 2); sx = sy = 0.4 + 0.6 * p; x.globalAlpha *= cl(u * 3); }
    else if (e === 'neon') { x.globalAlpha *= u < 0.15 ? u / 0.15 * 0.8 : u < 0.25 ? 0.3 : u < 0.4 ? 0.7 : 1; const n = cl(1 - (u - 0.6) / 1.2); if (n > 0) { glow(x, it.color, 90 * n * Math.min(W, H) / 1080 * sc); extra = 'twice'; } }
    else if (e === 'flick') { const V = [0, 1, 0, 0.35, 1, 0, 1]; x.globalAlpha *= u >= 1 ? 1 : V[Math.floor(cl(u) * 6.99)]; }
    else if (e === 'drop') { const K = [[0, -1.1], [0.45, 0], [0.6, -0.07], [0.75, 0], [0.87, -0.02], [1, 0]]; let i = 0; while (i < 4 && u > K[i + 1][0]) i++; const p = cl((u - K[i][0]) / (K[i + 1][0] - K[i][0])); dy = (K[i][1] + (K[i + 1][1] - K[i][1]) * (i % 2 ? out(p) : p * p)) * H; if (u > 0.42 && u < 0.56) { sx = 1.08; sy = 0.92; } else if (u < 0.42) { sy = 1.12; sx = 0.95; } }
    else if (e === 'stretch') { sy = 1 + 1.3 * (1 - f); x.globalAlpha *= cl(u * 3.3); }
    else if (e === 'write' || e === 'select') { const q = io(u); g.globalCompositeOperation = 'destination-in'; g.fillStyle = '#000'; g.fillRect(0, 0, cw * q, ch); extra = e; }
    else if (e === 'pixel') { const B = Math.max(4, Math.round(Math.max(cw, ch) / 18)), p = cl(u); if (p < 1) { const hot = []; g.globalCompositeOperation = 'destination-in'; g.beginPath(); for (let i = 0; i * B < cw; i++) for (let j = 0; j * B < ch; j++) { const r = R(); if (r < p) g.rect(i * B, j * B, B + 0.5, B + 0.5); else if (r < p + 0.14) hot.push([i, j]); } g.fillStyle = '#000'; g.fill(); g.globalCompositeOperation = 'source-over'; g.fillStyle = it.color; hot.forEach((o) => g.fillRect(o[0] * B, o[1] * B, B, B)); } }
    else if (e === 'shots') {
      const way = it.way || 'recta', sg = it.dir === 'r' ? -1 : 1, v = 1 - f; x.globalAlpha *= u <= 0 ? 0 : 1;
      if (way === 'trazo') { if (u < 0) { x.restore(); return; } sx = sy = u < 0.45 ? out(u / 0.45) * 1.07 : 1 + 0.07 * cl(1 - (u - 0.45) / 0.45); dr = -(it.gdir === 'r' ? -1 : 1) * 24 * v; const hl = cl(1 - (u - 0.4) / 1.4); if (hl > 0) { glow(x, it.color, 70 * hl * Math.min(W, H) / 1080 * sc); extra2 = true; } } else if (way === 'arriba') dy = -h * 0.8 * v; else if (way === 'abajo') dy = h * 0.8 * v; else if (way === 'zoom') { sx = sy = 0.4 + 0.6 * f; } else if (way === 'curva') { dx = -sg * w * 1.1 * v; dy = h * 0.7 * v - Math.sin(f * Math.PI) * h * 0.5; } else { dx = -sg * w * 0.45 * v; dy = h * 0.1 * v; }
      if (way !== 'zoom' && way !== 'trazo') { dr = -sg * 14 * v; sx = sy = 0.8 + 0.2 * f; }
      const rv = way === 'trazo' ? 1 : io(u / 0.6); if (rv < 1) { g.globalCompositeOperation = 'destination-in'; g.fillStyle = '#000'; g.fillRect(sg > 0 ? 0 : cw * (1 - rv), 0, cw * rv, ch); }
      extra = 'shots';
    }
    x.translate(cx + dx, cy + dy); x.rotate((rot + dr) * Math.PI / 180); x.scale(sx, sy);
    x.drawImage(c, -w / 2, -h / 2, w, h); if (extra === 'twice' || extra2) x.drawImage(c, -w / 2, -h / 2, w, h);
    x.shadowBlur = 0; if (it.lay === 'fan') { x.strokeStyle = '#fff'; x.lineWidth = Math.max(w, h) * 0.016; x.beginPath(); x.roundRect(-w / 2, -h / 2, w, h, it.round ? Math.min(w, h) * 0.07 : 0); x.stroke(); }
    const k = Math.min(W, H) / 1080, q = io(u);
    if (extra === 'write') { if (u < 1 || (u < 2.5 && Math.floor(u * 4) % 2 === 0)) { x.fillStyle = it.color; x.fillRect(-w / 2 + w * q, -h / 2 - 8 * k, 6 * k, h + 16 * k); } }
    else if (extra === 'select' && u < 1.4) { x.globalAlpha *= cl((1.4 - u) / 0.2); const X = -w / 2 + w * q; x.strokeStyle = it.color; x.lineWidth = 4 * k; x.strokeRect(-w / 2, -h / 2, w * q, h); x.fillStyle = '#fff'; [[-w / 2, -h / 2], [-w / 2, h / 2], [X, -h / 2], [X, h / 2]].forEach((p) => { x.fillRect(p[0] - 8 * k, p[1] - 8 * k, 16 * k, 16 * k); x.strokeRect(p[0] - 8 * k, p[1] - 8 * k, 16 * k, 16 * k); }); x.translate(X, h / 2); x.fillStyle = it.color; cursorArt(x, 'arrow', 56 * k); }
    else if (extra === 'shots' && u < 1.6) { x.fillStyle = it.color; glow(x, it.color, 40 * k * sc); const a = w / 2, b = h / 2, p = [[-a, -b], [a, -b], [a, b], [-a, b], [-a, -b]]; stroke(x, p, io((u - 0.45) / 1.05), io(u / 0.9), Math.max(w, h) * 0.014 * (+it.w || 1), 0, 0); }
    x.restore();
  }

  // lista = todas; T = segundo del video
  function draw(ctx, list, T, W, H, fps, k) {
    const act = activeAt(list, T, fps); if (!act.length) return;
    const tr = document.createElement('canvas');
    act.forEach((it) => {
      const t = T - it.t, u = t / D(it, fps);
      if (it.a !== 'img' && it.role === 'trans') { // en lienzo aparte: el hueco no debe borrar lo demas
        tr.width = ctx.canvas.width; tr.height = ctx.canvas.height; const g = tr.getContext('2d'); g.scale(k, k); trans(g, it, u / 2, W, H); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(tr, 0, 0); return;
      }
      ctx.save(); ctx.setTransform(k, 0, 0, k, 0, 0);
      if (it.a === 'img') drawImg(ctx, it, t, W, H, fps, list);
      else {
        const R = rng(it.seed), path = it.path && it.path !== 'azar' ? it.path : KINDS[Math.floor(R() * KINDS.length)], q = { W, H, R, path, k: Math.min(W, H) / 1080, w: +it.w || 1, s: (+it.s || 100) / 100, cx: W * it.x / 100, cy: H * it.y / 100 };
        ctx.fillStyle = ctx.strokeStyle = it.color;
        if (/^(trails|streak|lines|arcs|spark|slash|wave)$/.test(it.a)) glow(ctx, it.color, 30 * q.k * k);
        DRAW[it.a](ctx, it, u, q);
      }
      ctx.restore();
    });
    // trazo y chispas de las capturas, por encima de todas
    const seen = {};
    act.forEach((a) => {
      if (a.a !== 'img' || a.entry !== 'shots' || a.way !== 'trazo' || seen[a.g || a.id]) return; seen[a.g || a.id] = 1;
      const G = a.g ? list.filter((q) => q.g === a.g) : [a], t0 = Math.min(...G.map((q) => q.t)), t1 = Math.max(...G.map((q) => q.t)), D1 = D(a, fps), td = D1 * 0.6 + (t1 - t0) + 0.1, u = (T - t0) / td; if (u < 0 || u > 2.2) return;
      ctx.save(); ctx.setTransform(k, 0, 0, k, 0, 0); ctx.fillStyle = mixW(a.color, 0.35); glow(ctx, a.color, 34 * k);
      const R = rng(G[0].seed), Q = G.map((q) => q._q || [W * q.x / 100, H * q.y / 100, W * q.s / 100]), b = Q[0][2], sg = G[0].gdir === 'r' ? -1 : 1, A = Q[0], B = Q[Q.length - 1], sty = Math.floor(R() * 3), z = Math.min(W, H) / 1080;
      const pts = sty === 0 ? [[A[0] - sg * b * 0.75, A[1] + b * 0.15], [A[0] - sg * b * 0.1, A[1] - b * 0.22]] : sty === 1 ? [[A[0] - sg * b * 0.5, A[1] - b * 0.9], [A[0] - sg * b * 0.35, A[1] - b * 0.2], [A[0], A[1] - b * 0.05]] : [[A[0] + sg * b * 0.4, A[1] - b * 0.7], [A[0] - sg * b * 0.3, A[1] - b * 0.45], [A[0] - sg * b * 0.25, A[1] - b * 0.02]];
      Q.slice(Q.length > 2 ? 1 : 0, -1).forEach((q) => pts.push([q[0] + sg * b * 0.16, q[1] - b * 0.08]));
      pts.push([B[0] + sg * b * 0.12, B[1] - b * 0.1], [B[0] + sg * b * 0.1, B[1] + b * 0.5]);
      if (u < 1.3) stroke(ctx, spline(pts, 14), io((u - 0.3) / 1), io(u), 19 * z * (+a.w || 1), 0.92, 0.04);
      const e = pts[pts.length - 1]; for (let i = 0; i < 5; i++) { const an = Math.PI / 2 - sg * 0.25 + (i - 2) * 0.5 + (R() - 0.5) * 0.2, g = b * (0.05 + R() * 0.05), l = b * (0.13 + R() * 0.16), v = (T - t0 - td * 0.82) / D1 - R() * 0.15; stroke(ctx, [[e[0] + Math.cos(an) * g, e[1] + Math.sin(an) * g], [e[0] + Math.cos(an) * (g + l), e[1] + Math.sin(an) * (g + l)]], out((v - 0.25) / 0.55), out(v / 0.45), 9 * z * (+a.w || 1), 0.4, 0.1); }
      ctx.restore();
    });
  }
  root.CapAnims = { LIST, INFO, PATHS, ENTRIES, LAYS, WAYS, draw, activeAt, length, ready, image };
})(window);
