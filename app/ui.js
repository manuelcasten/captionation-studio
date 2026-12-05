// =====================================================================
//  Captionation - iconos, opciones con iconos, ayuda "?" y galería de entradas (panel y Studio)
// =====================================================================
(function (root) {
  'use strict';
  var P = { // iconos de 24x24, trazo
    img: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 5', neon: 'M12 3v3M12 18v3M3 12h3M18 12h3M6 6l2 2M16 16l2 2M6 18l2-2M16 8l2-2M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6', flick: 'M13 2 5 14h6l-1 8 8-12h-6z', drop: 'M12 3v11M8 10l4 4 4-4M4 20h16', stretch: 'M12 2v20M8 6l4-4 4 4M8 18l4 4 4-4',
    write: 'M4 7h9M4 12h7M4 17h9M18 4v16M16 4h4M16 20h4', select: 'M3 3h12v10M3 3v12h8M14 12l7 3-3 1.5L16.5 20z', boxes: 'M3 6h10v12H3zM15 6h2v12h-2zM20 6v12', pixel: 'M4 4h5v5H4zM15 4h5v5h-5zM9 9h6v6H9zM4 15h5v5H4zM15 15h5v5h-5z', shots: 'M3 4h5v6H3zM8 7h6v8H8zM13 11h8v10h-8z', cutout: 'M4 8h16M8 14h12M4 18h10', fade: 'M4 12h4M10 12h4M16 12h4', pop: 'M12 5v14M5 12h14M7 7l10 10M17 7 7 17', none: 'M5 12h14',
    trails: 'M3 20C6 8 14 4 21 5M18 2l3 3-4 2', streak: 'M2 13c6-4 14-4 20-2', lines: 'M2 7h14M6 12h16M3 17h11', arcs: 'M2 18C6 6 18 6 22 18M6 19c3-7 9-7 12 0', spark: 'M12 2v5M12 17v5M2 12h5M17 12h5M5 5l3 3M16 16l3 3M19 5l-3 3M5 19l3-3', load: 'M12 3a9 9 0 1 0 9 9', wave: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16', blocks: 'M3 3h5v5H3zM10 3h4v4h-4zM3 11h4v4H3zM11 11h3v3h-3zM18 5h2v2h-2z', cursor: 'M5 3l14 8-6 2-3 6z', burst: 'M12 4l2 4-2 4-2-4zM4 12l4-2 4 2-4 2zM20 12l-4 2-4-2 4-2zM12 20l-2-4 2-4 2 4z', slash: 'M3 20 21 4M8 20l3-2M13 6l3-3', arrow: 'M3 18C6 8 12 6 19 9M15 5l5 4-4 5', mark: 'M12 6c7 0 9 3 9 6s-3 6-9 6-9-3-9-6 4-7 11-7', wipe: 'M3 4h12v4H3zM3 10h18v4H3zM3 16h8v4H3z',
    right: 'M4 12h16M14 6l6 6-6 6', left: 'M20 12H4M10 6l-6 6 6 6', down: 'M12 4v16M6 14l6 6 6-6', up: 'M12 20V4M6 10l6-6 6 6', lt: 'M5 5h14v14H5zM5 5h6v6H5z', rt: 'M5 5h14v14H5zM13 5h6v6h-6z', lb: 'M5 5h14v14H5zM5 13h6v6H5z', rb: 'M5 5h14v14H5zM13 13h6v6h-6z', azar: 'M3 7h4l9 10h5M3 17h4l9-10h5M18 4l3 3-3 3M18 14l3 3-3 3',
    free: 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14', 'in': 'M4 4h16v16H4zM12 7v9M8 12l4 4 4-4', trans: 'M3 5h8v14H3zM13 5h8v14h-8zM8 12h8M14 9l3 3-3 3', bar: 'M3 10h18v4H3zM3 10h10v4H3z', square: 'M3 8h18v8H3z', ring: 'M12 4a8 8 0 1 0 8 8', x: 'M5 5l14 14M19 5 5 19', ex: 'M12 4v10M12 18v2', q: 'M8 9a4 4 0 1 1 5 4c-1 .4-1 1-1 3M12 19v1', hand: 'M9 12V4h3v7h5c2 0 2 2 2 4 0 4-2 6-6 6s-5-2-7-6l2-2z', circle: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16', dia: 'M12 3l8 9-8 9-8-9z', tri: 'M12 4l9 16H3z', under: 'M5 5v6c0 8 14 8 14 0V5M4 21h16', strike: 'M4 12h16M7 6h10M7 18h10', check: 'M4 12l6 6L20 6',
    barrido: 'M3 16c6-2 12-6 18-6', arco: 'M3 18C5 6 19 6 21 18', ola: 'M2 12c3-7 6-7 9 0s7 7 11 0', diagonal: 'M4 20 20 4', lazo: 'M3 18c8 0 14-4 14-9s-8-5-8 0 6 9 12 9', ruta: 'M3 12h5V6h8v12h5', serpiente: 'M3 6h14c5 0 5 6 0 6H7c-5 0-5 6 0 6h14', u: 'M5 4v9c0 9 14 9 14 0V4', espiral: 'M12 12c0-3 5-3 5 1s-9 6-10 0 5-11 12-6', ese: 'M18 6c-4-4-12-2-11 2s11 3 11 8-9 6-13 2', s1: 'M10 10h4v4h-4z', s2: 'M8 8h8v8H8z', s3: 'M5 5h14v14H5z', white: 'M12 4v16M9 4h6M9 20h6',
    fan: 'M3 4h5v6H3zM8 7h6v8H8zM13 11h8v10h-8z', here: 'M12 21c6-7 7-9 7-12a7 7 0 0 0-14 0c0 3 1 5 7 12M12 7v4M10 9h4', row: 'M3 8h5v8H3zM10 8h5v8h-5zM17 8h4v8h-4z', col: 'M8 3h8v5H8zM8 10h8v5H8zM8 17h8v4H8z', stack: 'M4 7h12v12H4zM7 4h13v13', stairs: 'M3 3h7v7H3zM9 9h7v6H9zM14 14h7v7h-7z', arch: 'M2 14l4-3 3 5-4 3zM9 7h6v6H9zM15 16l3-5 4 3-3 5z', curva: 'M3 20C4 8 12 4 21 6M17 3l4 3-4 4', zoom: 'M10 10h4v4h-4zM3 8V3h5M21 8V3h-5M3 16v5h5M21 16v5h-5', trazo: 'M4 4c12 0 16 6 15 15M16 16l3 4 3-4M4 14l1 1M8 18l1 1', gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4v6M9 14v6', glow: 'M12 3v4M12 17v4M3 12h4M17 12h4', quieto: 'M5 5h14v14H5z'
  };
  var OPT = {
    'dir': { l: 'right', r: 'left', t: 'down', b: 'up', lt: 'lt', rt: 'rt', lb: 'lb', rb: 'rb', azar: 'azar' }, role: { free: 'free', 'in': 'in', trans: 'trans' },
    kind: { white: 'white', color: 'neon', none: 'none', bar: 'bar', square: 'square', ring: 'ring', x: 'x', ex: 'ex', q: 'q', '!': 'ex', '?': 'q', arrow: 'cursor', hand: 'hand', pixel: 'pixel', dia: 'dia', circle: 'circle', tri: 'tri', under: 'under', line: 'under', strike: 'strike', cross: 'x', check: 'check', fan: 'fan', here: 'here', row: 'row', col: 'col', stack: 'stack', stairs: 'stairs', arch: 'arch' },
    grid: { 26: 's1', 16: 's2', 9: 's3' }, glow: { 1: 'neon', 0: 'none' }, path: { trazo: 'trazo', recta: 'right', curva: 'curva', arriba: 'down', abajo: 'up', zoom: 'zoom' }
  };
  OPT.lay = Object.assign({ free: 'here' }, OPT.kind); OPT.lay.free = 'here'; OPT.way = OPT.path; OPT.entry = {};
  var TIT = { dir: 'Hacia dónde', role: 'Cómo se usa', kind: 'Forma', grid: 'Tamaño del cuadro', glow: 'Brillo', path: 'Recorrido', lay: 'Acomodo', way: 'Cómo llegan', entry: 'Entrada' };
  function icon(k) { return '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' + (P[k] || P.free) + '"/></svg>'; }
  // un <select> se muestra como botones con icono (el select sigue guardando el valor)
  function segs(sel, key, title) {
    var m = OPT[key] || {}, box = document.createElement('div'), head = document.createElement('div'), row = document.createElement('div');
    box.className = 'icoBox'; head.className = 'icoT'; row.className = 'icoSeg'; box.appendChild(head); box.appendChild(row);
    var ht = document.createElement('span'), hv = document.createElement('b'); ht.textContent = title || TIT[key] || ''; head.appendChild(ht); head.appendChild(hv);
    function paint() {
      var o = sel.options[sel.selectedIndex]; var v = o ? o.textContent.replace(/^[^:]*: /, '') : ''; if (hv.textContent !== v) hv.textContent = v;
      for (var i = 0; i < row.children.length; i++) { row.children[i].classList.toggle('on', row.children[i].dataset.v === sel.value); if (sel.options[i]) row.children[i].title = sel.options[i].textContent.replace(/^[^:]*: /, ''); }
    }
    Array.prototype.forEach.call(sel.options, function (o) {
      var b = document.createElement('button'); b.type = 'button'; b.dataset.v = o.value; b.title = o.textContent.replace(/^[^:]*: /, '');
      b.innerHTML = icon(m[o.value] || (P[o.value] ? o.value : 'free'));
      b.onclick = function () { sel.value = o.value; sel.dispatchEvent(new Event('change', { bubbles: true })); paint(); };
      row.appendChild(b);
    });
    sel.style.display = 'none'; sel.insertAdjacentElement('afterend', box); sel.addEventListener('change', paint); box._paint = paint; paint();
    new MutationObserver(paint).observe(sel, { subtree: true, childList: true, characterData: true }); // al cambiar de idioma
    return box;
  }
  // celda de animación: icono, "?" y opciones plegadas
  function cell(c, btn, ic, help, open) {
    var i = document.createElement('span'); i.className = 'icoW'; i.innerHTML = icon(ic); btn.insertBefore(i, btn.firstChild);
    var bar = document.createElement('div'), q = document.createElement('button'), g = document.createElement('button'), h = document.createElement('div'), ops = document.createElement('div');
    bar.className = 'icoBar'; q.type = g.type = 'button'; q.textContent = '?'; q.title = 'Para qué sirve'; g.innerHTML = icon('gear'); g.title = 'Opciones'; h.className = 'icoHelp'; h.textContent = help; ops.className = 'icoOpts';
    h.style.display = 'none'; ops.style.display = open ? '' : 'none'; g.classList.toggle('on', !!open);
    var kids = Array.prototype.filter.call(c.children, function (x) { return x !== btn && !x.classList.contains('anDesc'); });
    kids.forEach(function (k) { ops.appendChild(k); });
    c.appendChild(bar); c.appendChild(h); c.appendChild(ops);
    bar.appendChild(q); if (kids.length) bar.appendChild(g);
    function wide() { c.classList.toggle('icoWide', (h.style.display !== 'none' || ops.style.display !== 'none') && c.parentElement && !c.classList.contains('full')); }
    q.onclick = function () { var s = h.style.display === 'none'; h.style.display = s ? '' : 'none'; q.classList.toggle('on', s); wide(); };
    g.onclick = function () { var s = ops.style.display === 'none'; ops.style.display = s ? '' : 'none'; g.classList.toggle('on', s); wide(); Array.prototype.forEach.call(ops.querySelectorAll('.icoBox'), function (b) { b._paint(); }); };
    Array.prototype.forEach.call(ops.querySelectorAll('select'), function (s) { segs(s, s.dataset.o); });
  }
  // galería de entradas de subtítulo, con movimiento
  var ENT = [[1, 'Pop'], [10, 'Selector'], [14, 'Píxel'], [12, 'Neón'], [9, 'Escritura'], [11, 'Caja'], [13, 'Parpadeo'], [8, 'Estirar'], [2, 'Subir'], [3, 'Fade'], [4, 'Desenfoque'], [5, 'Máquina'], [6, 'Caer'], [7, 'Zoom']];
  function entrances(sel, box) {
    ENT.forEach(function (e) {
      var b = document.createElement('button'), px = ''; b.type = 'button'; b.className = 'entC'; b.dataset.v = e[0]; b.title = e[1];
      if (e[0] === 14) for (var i = 0; i < 18; i++) px += '<u style="left:' + (i % 6) * 16.66 + '%;top:' + Math.floor(i / 6) * 33.3 + '%;animation-delay:' + ((i * 7) % 18) / 24 + 's"></u>';
      if (e[0] === 13) px = '<u></u><u></u><u></u>';
      if (e[0] === 10) px = '<s><svg viewBox="0 0 24 24"><path d="M3 2l17 9-8 2-3 8z" fill="#fff" stroke="#000"/></svg></s>';
      b.innerHTML = '<span class="entD e' + e[0] + '"><i>Hola</i>' + px + '</span><span class="entN"></span>'; b.querySelector('.entN').textContent = e[1];
      b.onclick = function () { sel.value = e[0]; sel.dispatchEvent(new Event('input', { bubbles: true })); sel.dispatchEvent(new Event('change', { bubbles: true })); paint(); };
      box.appendChild(b);
    });
    function paint() { for (var i = 0; i < box.children.length; i++) box.children[i].classList.toggle('on', box.children[i].dataset.v === sel.value); }
    sel.addEventListener('change', paint); setInterval(paint, 700); paint();
  }
  // la frase con huecos entre palabras: clic en un hueco = ahí va el emoji (el <select> guarda el valor)
  function slots(sel) {
    var box = document.createElement('div'); box.className = 'emoSlots'; sel.insertAdjacentElement('afterend', box); sel.style.position = 'absolute'; sel.style.opacity = '0'; sel.style.pointerEvents = 'none'; sel.style.width = '1px';
    function paint() {
      box.textContent = ''; box.style.display = sel.style.display === 'none' || !sel.options.length ? 'none' : '';
      var t = document.createElement('span'); t.className = 'emoSlT'; t.textContent = 'Dónde va:'; box.appendChild(t);
      Array.prototype.forEach.call(sel.options, function (o, i) {
        if (i > 0) { var w = document.createElement('span'); w.className = 'emoSlW'; w.textContent = o.textContent.replace(/^Después de /, '').replace(/^After /, ''); box.appendChild(w); }
        var g = document.createElement('button'); g.type = 'button'; g.className = 'emoSlG' + (o.value === sel.value ? ' on' : ''); g.textContent = o.value === sel.value ? '😊' : '+'; g.title = o.textContent;
        g.onmousedown = function (e) { e.preventDefault(); };
        g.onclick = function () { sel.value = o.value; sel.dispatchEvent(new Event('change', { bubbles: true })); paint(); };
        box.appendChild(g);
      });
    }
    new MutationObserver(paint).observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
    sel.addEventListener('change', paint); paint(); return box;
  }
  var css = '.emoSlots{display:flex;flex-wrap:wrap;align-items:center;gap:3px;margin:6px 0;padding:6px;border:1px dashed #19b567;border-radius:6px}.emoSlT{font-size:10px;color:var(--dim);margin-right:4px}.emoSlW{font-size:12px;font-weight:600}.emoSlG{width:22px;height:22px;padding:0;border-radius:99px;font-size:12px;line-height:1;background:transparent;color:#19b567;border:1px solid #19b567}.emoSlG.on{background:#19b567;color:#fff;width:28px;height:26px}' +
    '.ico{width:16px;height:16px;display:block}.icoW{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:7px;background:#ffffff14;flex:0 0 auto;margin-bottom:3px}' +
    '.icoBar{display:flex;gap:4px;justify-content:flex-end}.icoBar button{flex:0 0 auto;width:24px;height:22px;padding:0;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:800;border-radius:99px;background:transparent;color:var(--dim)}.icoBar button .ico{width:13px;height:13px}.icoBar button:hover,.icoBar button.on{color:#fff;border-color:#19b567;background:#19b56733}' +
    '.icoWide{grid-column:1/-1}.icoT span{margin-right:6px}.icoT b{color:var(--tx);font-weight:700}.icoHelp{font-size:11px;line-height:1.4;color:var(--tx);background:#19b56722;border-left:2px solid #19b567;padding:6px 8px}.icoOpts{display:flex;flex-direction:column;gap:6px}.icoT{font-size:10px;color:var(--dim);margin-bottom:2px}.icoT::first-letter{text-transform:uppercase}.icoSeg{display:flex;flex-wrap:wrap;gap:3px}.icoSeg button{width:28px;height:26px;padding:0;display:flex;align-items:center;justify-content:center;flex:0 0 auto;color:var(--dim)}.icoSeg button:hover{color:#fff}.icoSeg button.on{background:#19b567;border-color:#19b567;color:#fff}' +
    '.entG{display:grid;grid-template-columns:repeat(auto-fill,minmax(82px,1fr));gap:6px;margin:4px 0 6px}.entC{padding:0;display:flex;flex-direction:column;overflow:hidden;background:#141416}.entC.on{border-color:#19b567;box-shadow:0 0 0 1px #19b567 inset}.entN{font-size:10px;padding:3px 2px 5px;color:var(--dim);text-align:center;width:100%}.entC.on .entN{color:#19b567;font-weight:800}' +
    '.entD{position:relative;height:40px;width:100%;display:flex;align-items:center;justify-content:center;overflow:hidden}.entD i{position:relative;font-style:normal;font-weight:800;font-size:16px;color:#fff;display:inline-block;animation:2.2s infinite both}.entD u,.entD s{text-decoration:none;display:block}' +
    '@keyframes en1{0%{transform:scale(0)}14%{transform:scale(1.15)}20%,100%{transform:none}}.e1 i{animation-name:en1}@keyframes en2{0%{transform:translateY(24px);opacity:0}22%,100%{transform:none;opacity:1}}.e2 i{animation-name:en2}@keyframes en3{0%{opacity:0}30%,100%{opacity:1}}.e3 i{animation-name:en3}@keyframes en4{0%{filter:blur(10px);opacity:0}30%,100%{filter:none;opacity:1}}.e4 i{animation-name:en4}@keyframes en5{0%{clip-path:inset(0 100% 0 0)}40%,100%{clip-path:inset(0 0 0 0)}}.e5 i{animation-name:en5;animation-timing-function:steps(4)}@keyframes en6{0%{transform:translateY(-34px)}20%{transform:none}27%{transform:translateY(-6px)}34%,100%{transform:none}}.e6 i{animation-name:en6}@keyframes en7{0%{transform:scale(4);opacity:0}24%,100%{transform:none;opacity:1}}.e7 i{animation-name:en7}@keyframes en8{0%{transform:scaleY(3);opacity:0}26%,100%{transform:none;opacity:1}}.e8 i{animation-name:en8}' +
    '.e9 i{animation-name:en5;animation-timing-function:linear;border-right:2px solid #c8ff00;padding-right:2px}@keyframes en10{0%{clip-path:inset(0 100% 0 0)}35%,100%{clip-path:inset(0 0 0 0)}}.e10 i{animation-name:en10;outline:1.5px solid #c8ff00;outline-offset:-1px;padding:1px 6px}.e10 s{position:absolute;left:50%;top:50%;width:13px;height:13px;margin:8px 0 0 -26px;animation:en10b 2.2s infinite both}@keyframes en10b{0%{transform:none}35%{transform:translateX(50px)}70%{opacity:1}78%,100%{transform:translateX(50px);opacity:0}}' +
    '@keyframes en11{0%{color:transparent;background:#c8ff00}18%{color:transparent;background:#c8ff00;clip-path:inset(0 0 0 0)}19%{color:#fff;background:transparent}24%{opacity:.2}28%,100%{opacity:1;color:#fff;background:transparent}}.e11 i{animation-name:en11;padding:1px 6px}@keyframes en12{0%{opacity:0}8%{opacity:.8;color:#c8ff00;text-shadow:0 0 12px #c8ff00,0 0 4px #c8ff00}12%{opacity:.3}18%{opacity:1;color:#c8ff00;text-shadow:0 0 14px #c8ff00,0 0 5px #c8ff00}60%,100%{opacity:1;color:#fff;text-shadow:none}}.e12 i{animation-name:en12}@keyframes en13{0%,8%{opacity:0}9%,12%{opacity:1}13%,18%{opacity:.1}19%,23%{opacity:.8}24%,27%{opacity:.2}28%,100%{opacity:1}}.e13 i{animation-name:en13}.e13 u{position:absolute;left:0;width:100%;height:2px;background:#c8ff00;top:30%;animation:en13b 2.2s infinite both}.e13 u:nth-of-type(2){top:52%;animation-delay:.07s}.e13 u:nth-of-type(3){top:70%;animation-delay:.13s}@keyframes en13b{0%{transform:translateX(-100%)}22%,100%{transform:translateX(100%)}}' +
    '.e14 u{position:absolute;width:16.8%;height:34%;background:#141416;animation:en14 2.2s infinite both}@keyframes en14{0%{background:#141416;opacity:1}10%{background:#c8ff00;opacity:1}18%,100%{opacity:0}}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  root.CapUI = { icon: icon, segs: segs, cell: cell, entrances: entrances, slots: slots };
})(window);
