// =====================================================================
//  Captionation - motor de corte por guion (propio, sin dependencias)
//  Entradas: guion (texto), clips [{start, dur}] en segundos dentro del audio unido,
//  palabras [{t, from, to}] en ms y la energia del audio. Salida: tomas por frase y trozos a montar.
// =====================================================================
(function (root) {
  'use strict';
  const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ]/g, '');
  const FILL = new Set(['eh', 'em', 'mmm', 'mm', 'este', 'ah', 'uh', 'um', 'ehm']);

  // ---------- energia: un valor en dB cada 10 ms
  function parseWav(buf) {
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    const tag = (o) => String.fromCharCode(buf[o], buf[o + 1], buf[o + 2], buf[o + 3]);
    if (tag(0) !== 'RIFF') throw new Error('El audio no es WAV.');
    let o = 12, fmt = null, data = null;
    while (o + 8 <= buf.length) {
      const id = tag(o), n = dv.getUint32(o + 4, true);
      if (id === 'fmt ') fmt = { code: dv.getUint16(o + 8, true), ch: dv.getUint16(o + 10, true), rate: dv.getUint32(o + 12, true), bits: dv.getUint16(o + 22, true) };
      if (id === 'data') { data = { o: o + 8, n: Math.min(n, buf.length - o - 8) }; break; }
      o += 8 + n + (n & 1);
    }
    if (!fmt || !data) throw new Error('El audio WAV está incompleto.');
    const bytes = fmt.bits / 8, frame = bytes * fmt.ch, step = Math.round(fmt.rate / 100), total = Math.floor(data.n / frame), db = new Float32Array(Math.ceil(total / step));
    const isF = fmt.code === 3 || (fmt.code === 65534 && fmt.bits === 32);
    const read = fmt.bits === 16 ? (p) => dv.getInt16(p, true) / 32768 : fmt.bits === 24 ? (p) => ((buf[p] | buf[p + 1] << 8 | buf[p + 2] << 16) << 8) / 2147483648 : isF ? (p) => dv.getFloat32(p, true) : (p) => dv.getInt32(p, true) / 2147483648;
    for (let i = 0; i < db.length; i++) {
      let sum = 0, n = 0;
      const end = Math.min(total, (i + 1) * step);
      for (let k = i * step; k < end; k += 2) { const v = read(data.o + k * frame); sum += v * v; n++; }
      db[i] = 10 * Math.log10((n ? sum / n : 0) + 1e-10);
    }
    return { db, dur: total / fmt.rate };
  }
  // umbral entre el ruido de fondo y la voz. Separa los dos grupos (no depende de cuanto silencio haya)
  function threshold(db, a, b) {
    const i0 = Math.max(0, Math.floor(a * 100)), i1 = Math.min(db.length, Math.ceil(b * 100)), s = Array.from(db.subarray(i0, i1)).filter((x) => x > -95).sort((x, y) => x - y);
    if (s.length < 20) return -45;
    const lo0 = s[Math.floor(s.length * 0.05)], hi0 = s[Math.floor(s.length * 0.95)];
    if (hi0 - lo0 < 8) return lo0 - 1; // todo suena igual: no hay silencios fiables
    let t = (lo0 + hi0) / 2;
    for (let k = 0; k < 12; k++) {
      let n0 = 0, n1 = 0, m0 = 0, m1 = 0;
      for (const x of s) if (x < t) { n0++; m0 += x; } else { n1++; m1 += x; }
      if (!n0 || !n1) break;
      t = m0 / n0 + (m1 / n1 - m0 / n0) * 0.4;
    }
    return Math.max(lo0 + 4, Math.min(t, hi0 - 10));
  }
  // tramos con voz dentro de [a,b] (segundos); une huecos menores a minSil
  function speech(db, a, b, thr, minSil) {
    const out = [], i0 = Math.max(0, Math.round(a * 100)), i1 = Math.min(db.length, Math.round(b * 100));
    let st = -1, last = -1;
    for (let i = i0; i < i1; i++) {
      if (db[i] <= thr) continue;
      if (st < 0) st = i;
      else if ((i - last) / 100 > minSil) { out.push([st / 100, (last + 1) / 100]); st = i; }
      last = i;
    }
    if (st >= 0) out.push([st / 100, (last + 1) / 100]);
    return out.filter((x) => x[1] - x[0] >= 0.06);
  }

  // ---------- guion -> frases
  function phrases(text) {
    const out = [];
    text.replace(/\r/g, '').split('\n').forEach((raw) => {
      let l = raw.trim();
      if (!l || /^[-=_*#\s]+$/.test(l)) return;
      l = l.replace(/^#+\s*/, '').replace(/^[-•*–]\s+/, '').replace(/^\d{1,2}[.)]\s+/, '');
      l = l.replace(/\[[^\]]*\]|\([^)]*\)|\*\*?/g, ' ');                                   // indicaciones de plano
      l = l.replace(/^\s*(hook|gancho|intro|cta|cierre|desarrollo|voz( en off)?|vo|locuci[oó]n|texto|plano|escena|toma|creador(a)?|talento)\s*\d*\s*[:.\-–]\s*/i, '');
      if (/^\s*(hook|gancho|intro|cta|cierre|desarrollo|voz en off|escena|toma|plano)\s*\d*\s*:?\s*$/i.test(l)) return;
      (l.match(/[^.!?…]+(?:[.!?…]+(?=\s|$)|[.!?…](?=\S))*[.!?…]*/g) || []).forEach((p) => { p = p.replace(/\s+/g, ' ').trim(); if (p.split(' ').some((w) => norm(w))) out.push(p); });
    });
    // una frase de 1-2 palabras sola da falsos positivos: se une a la siguiente
    const res = [];
    for (let i = 0; i < out.length; i++) {
      let p = out[i];
      while (p.split(' ').filter((w) => norm(w)).length < 3 && i + 1 < out.length) p += ' ' + out[++i];
      res.push(p);
    }
    if (res.length > 1 && res[res.length - 1].split(' ').length < 3) { const z = res.pop(); res[res.length - 1] += ' ' + z; }
    return res;
  }

  function lev(a, b) {
    let p = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const c = [i];
      for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      p = c;
    }
    return p[b.length];
  }
  function subCost(a, b, memo) {
    if (a === b) return 0;
    const k = a + '|' + b; let v = memo.get(k);
    if (v === undefined) { const m = Math.max(a.length, b.length), d = lev(a, b) / m; v = d <= 0.34 && m > 3 ? d : 1; memo.set(k, v); }
    return v;
  }

  // todas las veces que la frase se dice (aunque sea con errores) dentro de W[i0,i1)
  function findTakes(S, W, i0, i1, memo, loose) {
    const n = S.length, m = i1 - i0; if (!n || !m) return [];
    let prev = new Float32Array(m + 1), ps = new Int32Array(m + 1);
    for (let j = 0; j <= m; j++) ps[j] = j;
    for (let i = 1; i <= n; i++) {
      const cur = new Float32Array(m + 1), cs = new Int32Array(m + 1);
      cur[0] = i; cs[0] = 0;
      for (let j = 1; j <= m; j++) {
        const w = W[i0 + j - 1].n, ins = FILL.has(w) ? 0.2 : loose ? 0.3 : 0.7;
        let c = prev[j - 1] + subCost(S[i - 1], w, memo), s = ps[j - 1];
        if (prev[j] + 1 < c) { c = prev[j] + 1; s = ps[j]; }
        if (cur[j - 1] + ins < c) { c = cur[j - 1] + ins; s = cs[j - 1]; }
        cur[j] = c; cs[j] = s;
      }
      prev = cur; ps = cs;
    }
    const cand = [];
    for (let j = 1; j <= m; j++) {
      const score = 1 - prev[j] / n;
      if (score >= (loose ? 0.5 : 0.6) && ps[j] < j) cand.push({ a: i0 + ps[j], b: i0 + j - 1, score });
    }
    cand.sort((x, y) => y.score - x.score || (x.b - x.a) - (y.b - y.a));
    const out = [];
    cand.forEach((c) => { if (!out.some((o) => c.a <= o.b && o.a <= c.b)) out.push(c); });
    return out.sort((x, y) => x.a - y.a);
  }

  // data: {words:[{t,from,to}], clips:[{start,dur}], db}
  function match(scriptText, data) {
    const W = data.words.map((w, o) => ({ o, t: w.t, n: norm(w.t), from: w.from, to: w.to })).filter((w) => w.n);
    const memo = new Map(), P = phrases(scriptText);
    const thr = data.clips.map((c) => threshold(data.db, c.start, c.start + c.dur));
    const spans = data.clips.map((c, k) => {
      let a = W.findIndex((w) => w.from / 1000 >= c.start - 0.15); if (a < 0) a = W.length;
      let b = a; const end = c.start + c.dur - 0.05;
      while (b < W.length && W[b].from / 1000 < end) b++;
      return [a, b, k];
    });
    const items = P.map((text, i) => {
      const S = text.split(/\s+/).map(norm).filter(Boolean), takes = [];
      // si nadie la dijo parecida, segunda pasada mas permisiva (parafraseos): queda como dudosa
      let loose = false, found = spans.map(([a, b, k]) => [k, findTakes(S, W, a, b, memo)]);
      if (!found.some((f) => f[1].length)) { loose = true; found = spans.map(([a, b, k]) => [k, findTakes(S, W, a, b, memo, true)]); }
      found.forEach(([k, list]) => list.forEach((t) => {
        const e = edges(W, t, data, data.clips[k], thr[k]);
        const inner = speech(data.db, e.from, e.to, thr[k], 0.7).length - 1;
        takes.push({ clip: k, a: t.a, b: t.b, score: t.score, from: e.from, to: e.to, gaps: Math.max(0, inner), loose, text: W.slice(t.a, t.b + 1).map((w) => w.t).join(' ') });
      }));
      return { i, text, takes, chosen: -1 };
    });
    // mejor combinacion: fidelidad al guion + toma tardia + continuidad con la frase anterior
    const val = (t, all) => t.score * 10 - t.gaps * 0.5 + (all.length > 1 ? all.indexOf(t) / (all.length - 1) * 0.9 : 0);
    let layer = null;
    items.forEach((it) => {
      if (!it.takes.length) return;
      const cur = it.takes.map((t) => {
        let best = { v: 0, prev: null };
        if (layer) {
          best = { v: -1e9, prev: null };
          layer.forEach((p) => {
            const near = p.take.clip === t.clip && t.a > p.take.b, gap = t.from - p.take.to;
            const v = p.v + (near ? (gap < 2.5 ? 1.1 : gap < 15 ? 0.4 : 0.15) : 0) - (p.take.clip === t.clip && t.a <= p.take.b && t.b >= p.take.a ? 6 : 0);
            if (v > best.v) best = { v, prev: p };
          });
        }
        return { v: best.v + val(t, it.takes), prev: best.prev, take: t, it };
      });
      layer = cur;
    });
    if (layer) { let p = layer.reduce((x, y) => (y.v > x.v ? y : x)); while (p) { p.it.chosen = p.it.takes.indexOf(p.take); p = p.prev; } }
    return { items, thr, W };
  }
  // ajusta inicio y fin de la toma a donde realmente empieza y acaba la voz
  function edges(W, t, data, clip, thr) {
    const lo = Math.max(clip.start, t.a > 0 ? Math.min(W[t.a].from / 1000, W[t.a - 1].to / 1000) : clip.start), hi = Math.min(clip.start + clip.dur, t.b + 1 < W.length ? Math.max(W[t.b].to / 1000, W[t.b + 1].from / 1000) : clip.start + clip.dur);
    let a = W[t.a].from / 1000, b = W[t.b].to / 1000;
    const loud = (s) => data.db[Math.max(0, Math.min(data.db.length - 1, Math.round(s * 100)))] > thr;
    let g = 0;
    if (loud(a)) { while (a > lo && g++ < 35 && (loud(a) || loud(a - 0.02))) a -= 0.01; } else { while (a < b && g++ < 60 && !loud(a)) a += 0.01; }
    g = 0;
    if (loud(b)) { while (b < hi && g++ < 45 && (loud(b) || loud(b + 0.02))) b += 0.01; } else { while (b > a && g++ < 60 && !loud(b)) b -= 0.01; }
    return { from: Math.max(clip.start, a), to: Math.min(clip.start + clip.dur, Math.max(b, a + 0.1)) };
  }

  // trozos finales. o: {clean, minSil, padIn, padOut, handle}
  function pieces(res, data, o) {
    const out = [];
    res.items.forEach((it) => {
      const t = it.takes[it.chosen]; if (!t) return;
      const c = data.clips[t.clip], end = c.start + c.dur;
      const push = (a, b, first) => out.push({ clip: t.clip, from: Math.max(c.start, a), to: Math.min(end, b), phrase: it.i, first, says: [[res.W[t.a].o, res.W[t.b].o]] });
      if (o.clean) speech(data.db, t.from, t.to, res.thr[t.clip], o.minSil).forEach((s, k) => push(s[0] - o.padIn, s[1] + o.padOut, k === 0));
      else push(t.from - o.handle, t.to + o.handle, true);
    });
    return join(out, o);
  }
  // sin guion: todo lo que tenga voz
  function silencePieces(data, o) {
    const out = [];
    data.clips.forEach((c, k) => {
      const thr = threshold(data.db, c.start, c.start + c.dur);
      speech(data.db, c.start, c.start + c.dur, thr, o.minSil).forEach((s) => out.push({ clip: k, from: Math.max(c.start, s[0] - o.padIn), to: Math.min(c.start + c.dur, s[1] + o.padOut), phrase: -1, first: true }));
    });
    return join(out, o);
  }
  // une trozos seguidos que se tocan o se pisan (no repite material)
  function join(list) {
    const out = [];
    list.forEach((p) => {
      const q = out[out.length - 1];
      if (q && q.clip === p.clip && p.from <= q.to + 0.02 && p.from >= q.from) { q.to = Math.max(q.to, p.to); if (p.says) q.says = (q.says || []).concat(p.says); return; }
      out.push(Object.assign({}, p));
    });
    return out;
  }
  // palabras con el tiempo del corte ya montado (para subtitular sin volver a transcribir).
  // Con guion se usan las palabras de la toma elegida; los tiempos de Whisper no alcanzan para decidir en los bordes.
  function remap(words, list) {
    let T = 0;
    const ps = list.map((p) => { const q = { from: p.from, to: p.to, T, says: p.says }; T += p.to - p.from; return q; }), out = [];
    const put = (w, cand, max) => {
      const mid = (w.from + w.to) / 2000; let best = null, bd = 1e9;
      cand.forEach((p) => { const d = mid < p.from ? p.from - mid : mid > p.to ? mid - p.to : 0; if (d < bd) { bd = d; best = p; } });
      if (!best || bd > max) return;
      const cl = (s) => Math.max(best.from, Math.min(best.to, s)) - best.from + best.T;
      out.push({ t: w.t, from: Math.round(cl(w.from / 1000) * 1000), to: Math.round(cl(w.to / 1000) * 1000) });
    };
    if (list.some((p) => p.says)) {
      const seen = new Set();
      ps.forEach((p) => (p.says || []).forEach((s) => {
        const k = s.join(); if (seen.has(k)) return; seen.add(k);
        const cand = ps.filter((q) => (q.says || []).some((x) => x.join() === k));
        for (let i = s[0]; i <= s[1]; i++) put(words[i], cand, 1e9);
      }));
    } else words.forEach((w) => put(w, ps, 0.6));
    // orden y duracion minima (sin alterar el orden hablado)
    for (let i = 0; i < out.length; i++) {
      if (i && out[i].from < out[i - 1].from + 20) out[i].from = out[i - 1].from + 20;
      if (out[i].to < out[i].from + 60) out[i].to = out[i].from + 60;
    }
    return out;
  }
  root.CPTCut = { parseWav, threshold, speech, phrases, match, pieces, silencePieces, remap, norm };
})(typeof window !== 'undefined' ? window : module.exports);
