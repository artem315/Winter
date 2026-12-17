'use strict';
/* Холст — инструменты. Каждый инструмент получает точку в координатах документа. */
(function () {
  const H = window.H;
  H.tools = [];
  H.tool = null;
  H.tempTool = null;
  H.toolById = (id) => H.tools.find((t) => t.id === id);
  H.currentTool = () => H.tempTool || H.tool;
  H.setTool = (id) => {
    const t = H.toolById(id);
    if (!t || H.tool === t) return;
    if (H.tool && H.tool.cancel) H.tool.cancel();
    H.tool = t;
    H.emit('tool');
    H.requestRender(false);
  };
  const T = (def) => {
    H.tools.push(def);
    return def;
  };

  /* Иконки нарисованы вручную, 20×20, обводка currentColor. */
  const I = {
    move: '<path d="M10 2v16M2 10h16M10 2 7.5 4.5M10 2l2.5 2.5M10 18l-2.5-2.5M10 18l2.5-2.5M2 10l2.5-2.5M2 10l2.5 2.5M18 10l-2.5-2.5M18 10l-2.5 2.5"/>',
    rect: '<rect x="3" y="4.5" width="14" height="11" stroke-dasharray="2.2 2"/>',
    ellipse: '<ellipse cx="10" cy="10" rx="7.5" ry="5.5" stroke-dasharray="2.2 2"/>',
    lasso: '<path d="M6.5 13.5C3.8 12.6 2.5 10.9 2.5 9c0-3.3 3.4-5.5 7.5-5.5s7.5 2.2 7.5 5.2-3.3 5.3-7.5 5.3c-1.3 0-2.5-.2-3.5-.5"/><path d="M6.5 13.5c-1.4.6-1.6 1.9-.6 2.6 1 .7.6 1.7-.4 2.4"/>',
    crop: '<path d="M5.5 2v12.5H18M2 5.5h12.5V18"/>',
    eyedropper: '<path d="M12.5 3.5a2.1 2.1 0 0 1 3 0l1 1a2.1 2.1 0 0 1 0 3l-2 2-4-4zM11.5 6.5l-7 7-.8 3.3 3.3-.8 7-7"/>',
    brush: '<path d="M17 3c-2 1.4-6 5.3-8.2 8.1l1.4 1.4C13 10.2 16.6 6.4 18 4.3zM8.2 11.7c-2.4 0-3.6 1.6-3.6 3.5 0 1-.7 1.8-2.1 2.3 2.9 1.1 6.9.4 7.2-3.3"/>',
    pencil: '<path d="M3 17l1-4.3L13.7 3a1.4 1.4 0 0 1 2 0l1.3 1.3a1.4 1.4 0 0 1 0 2L7.3 16zM12 4.8l3.2 3.2"/>',
    eraser: '<path d="M8 17h9.5M3.4 12.6l7.8-7.8a1.6 1.6 0 0 1 2.2 0l3.4 3.4a1.6 1.6 0 0 1 0 2.2L10.9 17H7.8l-4.4-4.4zM7 9l5.6 5.6"/>',
    fill: '<path d="M3.5 9.5 9.8 3.2l6.6 6.6-6.3 6.3a1.6 1.6 0 0 1-2.2 0L3.5 11.7a1.6 1.6 0 0 1 0-2.2zM3.6 10.6h12.6M17.5 13.5s1.7 2.1 1.7 3.1a1.7 1.7 0 0 1-3.4 0c0-1 1.7-3.1 1.7-3.1z"/>',
    gradient: '<rect x="2.5" y="4.5" width="15" height="11" rx="1"/><path d="M6 4.5v11M9 4.5v11M11.5 4.5v11" stroke-dasharray="1.5 1.5"/>',
    text: '<path d="M4 5V3.5h12V5M10 3.5v13M7.3 16.5h5.4"/>',
    shape: '<rect x="2.5" y="2.5" width="9" height="9" rx="1"/><circle cx="12.5" cy="12.5" r="5"/>',
    hand: '<path d="M6.5 10.5V5a1.4 1.4 0 0 1 2.8 0v4.5M9.3 9.5V3.4a1.4 1.4 0 0 1 2.8 0v6.1M12.1 9.5V4.8a1.4 1.4 0 0 1 2.8 0V11M14.9 9.8a1.4 1.4 0 0 1 2.8 0v2.7c0 3.6-2.7 5.9-6 5.9h-.8c-2 0-3.6-1-4.7-2.7l-2.7-4.2a1.3 1.3 0 0 1 2.2-1.4l.8 1.2"/>',
    zoom: '<circle cx="8.5" cy="8.5" r="5.5"/><path d="m12.5 12.5 5 5M6 8.5h5M8.5 6v5"/>',
  };
  H.icon = (name) => `<svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${I[name] || ''}</svg>`;

  /** Активный слой, если на нём можно рисовать. */
  function target() {
    const d = H.doc;
    if (!d || !d.layer) return null;
    if (!d.layer.visible) {
      H.toast('Слой скрыт — включите его видимость, чтобы рисовать');
      return null;
    }
    return d.layer;
  }
  H.targetLayer = target;

  function screenCircle(ctx, p, r, square) {
    const s = H.toScreen(p);
    ctx.lineWidth = 1;
    for (const [col, off] of [['rgba(0,0,0,.8)', 0.5], ['rgba(255,255,255,.9)', -0.5]]) {
      ctx.strokeStyle = col;
      ctx.beginPath();
      if (square) ctx.rect(s.x - r + off, s.y - r + off, r * 2 - off * 2, r * 2 - off * 2);
      else ctx.arc(s.x, s.y, Math.max(1, r + off), 0, Math.PI * 2);
      ctx.stroke();
    }
    if (r < 4) {
      ctx.strokeStyle = 'rgba(255,255,255,.9)';
      ctx.beginPath();
      ctx.moveTo(s.x - 6, s.y); ctx.lineTo(s.x - 3, s.y);
      ctx.moveTo(s.x + 3, s.y); ctx.lineTo(s.x + 6, s.y);
      ctx.moveTo(s.x, s.y - 6); ctx.lineTo(s.x, s.y - 3);
      ctx.moveTo(s.x, s.y + 3); ctx.lineTo(s.x, s.y + 6);
      ctx.stroke();
    }
  }

  /* ---------- кисть, карандаш, ластик ---------- */
  const tipCache = new Map();
  function makeTip(d, hard, color) {
    const n = Math.ceil(d) + 2;
    const c = H.makeCanvas(n, n);
    const g = c.getContext('2d');
    const r = d / 2, cx = n / 2;
    if (hard >= 0.99 || d <= 2) {
      g.fillStyle = color;
    } else {
      const grad = g.createRadialGradient(cx, cx, 0, cx, cx, r);
      grad.addColorStop(0, H.rgba(color, 1));
      grad.addColorStop(Math.max(0, Math.min(0.99, hard)), H.rgba(color, 1));
      grad.addColorStop(1, H.rgba(color, 0));
      g.fillStyle = grad;
    }
    g.beginPath();
    g.arc(cx, cx, Math.max(0.5, r), 0, Math.PI * 2);
    g.fill();
    return c;
  }
  function getTip(size, hard, color) {
    const s = Math.max(1, Math.round(size * 2) / 2);
    const key = s + '|' + hard.toFixed(2) + '|' + color;
    let t = tipCache.get(key);
    if (!t) {
      if (tipCache.size > 96) tipCache.clear();
      t = makeTip(s, hard, color);
      tipCache.set(key, t);
    }
    return t;
  }

  function strokeTool(def) {
    const mode = def.mode;
    let stroke = null, sctx = null, layer = null, pcv = null, last = null, lastSize = 1, carry = 0, lastEnd = null;

    const baseSize = () => (mode === 'pencil' ? H.opts.pencilSize : H.opts.size);
    const sizeFor = (e) => {
      const b = baseSize();
      return e && e.pointerType === 'pen' && e.pressure > 0 ? Math.max(1, b * e.pressure) : b;
    };
    function dab(p, s) {
      if (mode === 'pencil') {
        const n = Math.max(1, Math.round(s));
        sctx.fillRect(Math.floor(p.x) - Math.floor((n - 1) / 2), Math.floor(p.y) - Math.floor((n - 1) / 2), n, n);
      } else {
        const tip = getTip(s, H.opts.hardness, mode === 'eraser' ? '#000000' : H.fg);
        sctx.drawImage(tip, p.x - tip.width / 2, p.y - tip.height / 2);
      }
    }
    function line(a, b, s0, s1) {
      const dx = b.x - a.x, dy = b.y - a.y, dist = Math.hypot(dx, dy);
      if (dist === 0) return;
      const spacing = mode === 'pencil' ? 0.7 : Math.max(0.5, Math.min(s0, s1) * 0.1);
      let t = spacing - carry;
      while (t <= dist) {
        const k = t / dist;
        dab({ x: a.x + dx * k, y: a.y + dy * k }, s0 + (s1 - s0) * k);
        t += spacing;
      }
      carry = dist - (t - spacing);
    }
    function refresh() {
      const c = pcv.getContext('2d');
      c.globalCompositeOperation = 'source-over';
      c.globalAlpha = 1;
      c.clearRect(0, 0, pcv.width, pcv.height);
      c.drawImage(layer.canvas, 0, 0);
      c.globalCompositeOperation = mode === 'eraser' ? 'destination-out' : 'source-over';
      c.globalAlpha = H.opts.opacity;
      c.drawImage(stroke, 0, 0);
      H.requestRender();
    }

    return T({
      ...def,
      cursor: 'crosshair',
      coalesced: true,
      altPicks: mode !== 'eraser',
      options: mode === 'pencil' ? ['pencilSize', 'opacity'] : ['size', 'hardness', 'opacity'],
      down(p, e) {
        layer = target();
        if (!layer) return;
        const d = H.doc;
        stroke = H.makeCanvas(d.width, d.height);
        sctx = stroke.getContext('2d');
        sctx.fillStyle = mode === 'eraser' ? '#000' : H.fg;
        if (d.selection) sctx.clip(d.selection.path);
        pcv = H.makeCanvas(d.width, d.height);
        H.preview = { layer, canvas: pcv };
        carry = 0;
        lastSize = sizeFor(e);
        if (e.shiftKey && lastEnd && lastEnd.doc === d) {
          dab(lastEnd, lastSize); // Shift+щелчок — прямая линия от прошлой точки
          line(lastEnd, p, lastSize, lastSize);
        } else dab(p, lastSize);
        last = p;
        refresh();
      },
      move(p, e) {
        if (!stroke) return;
        const s = sizeFor(e);
        line(last, p, lastSize, s);
        last = p;
        lastSize = s;
      },
      afterMove() {
        if (stroke) refresh();
      },
      up() {
        if (!stroke) return;
        const c = layer.canvas.getContext('2d');
        c.save();
        c.globalAlpha = H.opts.opacity;
        c.globalCompositeOperation = mode === 'eraser' ? 'destination-out' : 'source-over';
        c.drawImage(stroke, 0, 0);
        c.restore();
        H.touch(layer);
        H.preview = null;
        stroke = pcv = null;
        lastEnd = { x: last.x, y: last.y, doc: H.doc };
        H.commit(def.name);
      },
      cancel() {
        stroke = pcv = null;
        H.preview = null;
      },
      overlay(ctx, doc) {
        if (!H.mouse.inside) return;
        screenCircle(ctx, H.mouse, (baseSize() * doc.zoom) / 2, mode === 'pencil');
      },
    });
  }

  /* ---------- перемещение ---------- */
  T({
    id: 'move', name: 'Перемещение', key: 'v', icon: 'move', cursor: 'move',
    hint: 'Перетаскивайте слой. Если есть выделение — двигается только выделенная часть.',
    st: null,
    down(p) {
      const layer = target();
      if (!layer) return;
      const d = H.doc;
      const snap = H.cloneCanvas(layer.canvas);
      let float = snap, base = H.makeCanvas(d.width, d.height);
      if (d.selection) {
        float = H.makeCanvas(d.width, d.height);
        const f = float.getContext('2d');
        f.clip(d.selection.path);
        f.drawImage(snap, 0, 0);
        base = H.cloneCanvas(snap);
        const b = base.getContext('2d');
        b.save();
        b.clip(d.selection.path);
        b.clearRect(0, 0, d.width, d.height);
        b.restore();
      }
      const pcv = H.makeCanvas(d.width, d.height);
      this.st = { layer, float, base, pcv, start: p, sel: d.selection, dx: 0, dy: 0 };
      H.preview = { layer, canvas: pcv };
      this.paint();
    },
    paint() {
      const s = this.st, c = s.pcv.getContext('2d');
      c.clearRect(0, 0, s.pcv.width, s.pcv.height);
      c.drawImage(s.base, 0, 0);
      c.drawImage(s.float, s.dx, s.dy);
      H.requestRender();
    },
    move(p, e) {
      const s = this.st;
      if (!s) return;
      let dx = Math.round(p.x - s.start.x), dy = Math.round(p.y - s.start.y);
      if (e.shiftKey) {
        if (Math.abs(dx) > Math.abs(dy)) dy = 0;
        else dx = 0;
      }
      s.dx = dx;
      s.dy = dy;
      if (s.sel) H.doc.selection = H.Selection.translate(s.sel, dx, dy);
      this.paint();
    },
    up() {
      const s = this.st;
      if (!s) return;
      this.st = null;
      H.preview = null;
      if (!s.dx && !s.dy) {
        H.requestRender();
        return;
      }
      s.layer.canvas = s.pcv;
      H.touch(s.layer);
      H.commit('Перемещение');
    },
    cancel() {
      if (this.st && this.st.sel) H.doc.selection = this.st.sel;
      this.st = null;
      H.preview = null;
    },
    onKey(e) {
      const map = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      const m = map[e.key];
      if (!m || !H.doc || this.st) return false;
      const k = e.shiftKey ? 10 : 1;
      this.down({ x: 0, y: 0 });
      if (!this.st) return true;
      this.move({ x: m[0] * k, y: m[1] * k }, {});
      this.up();
      return true;
    },
  });

  /* ---------- выделения ---------- */
  function marquee(id, name, key, icon, kind) {
    return T({
      id, name, key, icon, cursor: 'crosshair',
      hint: 'Shift в начале — добавить к выделению, Alt — от центра. Ctrl+D — снять выделение.',
      st: null,
      down(p, e) {
        const d = H.doc;
        const start = { x: Math.round(p.x), y: Math.round(p.y) };
        this.st = { start, add: e.shiftKey && d.selection, prev: d.selection, moved: false };
      },
      move(p, e) {
        const s = this.st;
        if (!s) return;
        const q = { x: Math.round(p.x), y: Math.round(p.y) };
        let w = q.x - s.start.x, h = q.y - s.start.y;
        if (Math.abs(w) < 1 && Math.abs(h) < 1) return;
        s.moved = true;
        let x = s.start.x, y = s.start.y;
        if (e.altKey) {
          x -= w;
          y -= h;
          w *= 2;
          h *= 2;
        }
        const sel = H.Selection[kind](x, y, w, h);
        H.doc.selection = s.add ? H.Selection.union(s.prev, sel) : sel;
        H.requestRender(false);
      },
      up() {
        const s = this.st;
        this.st = null;
        if (s && !s.moved && !s.add) H.doc.selection = null;
        H.requestRender(false);
      },
    });
  }

  /* ---------- инструменты по порядку панели ---------- */
  H.toolOrder = [];

  H.toolOrder.push(H.toolById('move'));
  H.toolOrder.push(marquee('rect', 'Прямоугольное выделение', 'm', 'rect', 'rect'));
  H.toolOrder.push(marquee('ellipse', 'Овальное выделение', 'o', 'ellipse', 'ellipse'));

  H.toolOrder.push(
    T({
      id: 'lasso', name: 'Лассо', key: 'l', icon: 'lasso', cursor: 'crosshair',
      hint: 'Обведите область. Shift в начале — добавить к выделению.',
      st: null,
      down(p, e) {
        this.st = { pts: [p], add: e.shiftKey && H.doc.selection, prev: H.doc.selection };
      },
      move(p) {
        if (!this.st) return;
        const pts = this.st.pts, l = pts[pts.length - 1];
        if (Math.hypot(p.x - l.x, p.y - l.y) * H.doc.zoom > 2) pts.push(p);
        H.requestRender(false);
      },
      up() {
        const s = this.st;
        this.st = null;
        if (!s) return;
        if (s.pts.length < 3) {
          if (!s.add) H.doc.selection = null;
        } else {
          const sel = H.Selection.poly(s.pts);
          H.doc.selection = s.add ? H.Selection.union(s.prev, sel) : sel;
        }
        H.requestRender(false);
      },
      cancel() {
        this.st = null;
      },
      overlay(ctx) {
        if (!this.st) return;
        ctx.lineWidth = 1;
        for (const [col, dash] of [['#000', []], ['#fff', [4, 4]]]) {
          ctx.strokeStyle = col;
          ctx.setLineDash(dash);
          ctx.beginPath();
          this.st.pts.forEach((pt, i) => {
            const s = H.toScreen(pt);
            if (i) ctx.lineTo(s.x, s.y);
            else ctx.moveTo(s.x, s.y);
          });
          ctx.stroke();
        }
      },
    })
  );

  H.toolOrder.push(
    T({
      id: 'crop', name: 'Кадрирование', key: 'c', icon: 'crop', cursor: 'crosshair',
      hint: 'Выделите рамку и нажмите Enter или «Применить». Esc — отмена.',
      rect: null, st: null,
      down(p) {
        this.st = { start: { x: Math.round(p.x), y: Math.round(p.y) } };
        this.rect = null;
        H.emit('tool');
      },
      move(p, e) {
        if (!this.st) return;
        const d = H.doc, s = this.st.start;
        let x2 = H.clamp(Math.round(p.x), 0, d.width), y2 = H.clamp(Math.round(p.y), 0, d.height);
        if (e.shiftKey) {
          const m = Math.max(Math.abs(x2 - s.x), Math.abs(y2 - s.y));
          x2 = s.x + Math.sign(x2 - s.x || 1) * m;
          y2 = s.y + Math.sign(y2 - s.y || 1) * m;
        }
        const x = H.clamp(Math.min(s.x, x2), 0, d.width), y = H.clamp(Math.min(s.y, y2), 0, d.height);
        const xe = H.clamp(Math.max(s.x, x2), 0, d.width), ye = H.clamp(Math.max(s.y, y2), 0, d.height);
        this.rect = { x, y, w: xe - x, h: ye - y };
        H.requestRender(false);
      },
      up() {
        this.st = null;
        if (this.rect && (this.rect.w < 1 || this.rect.h < 1)) this.rect = null;
        H.emit('tool');
        H.requestRender(false);
      },
      apply() {
        if (!this.rect || !H.doc) return;
        const r = this.rect;
        this.rect = null;
        H.ops.cropTo(r);
        H.emit('tool');
      },
      cancel() {
        this.rect = null;
        this.st = null;
        H.emit('tool');
        H.requestRender(false);
      },
      onKey(e) {
        if (!this.rect) return false;
        if (e.key === 'Enter') this.apply();
        else if (e.key === 'Escape') this.cancel();
        else return false;
        return true;
      },
      overlay(ctx, doc) {
        if (!this.rect) return;
        const a = H.toScreen(this.rect), z = doc.zoom;
        const w = this.rect.w * z, h = this.rect.h * z;
        const o = H.toScreen({ x: 0, y: 0 });
        ctx.fillStyle = 'rgba(0,0,0,.55)';
        ctx.beginPath();
        ctx.rect(o.x, o.y, doc.width * z, doc.height * z);
        ctx.rect(a.x, a.y, w, h);
        ctx.fill('evenodd');
        ctx.strokeStyle = 'rgba(255,255,255,.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let i = 1; i < 3; i++) {
          ctx.moveTo(a.x + (w * i) / 3, a.y);
          ctx.lineTo(a.x + (w * i) / 3, a.y + h);
          ctx.moveTo(a.x, a.y + (h * i) / 3);
          ctx.lineTo(a.x + w, a.y + (h * i) / 3);
        }
        ctx.stroke();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(a.x, a.y, w, h);
        ctx.fillStyle = '#fff';
        for (const [cx, cy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) ctx.fillRect(a.x + cx * w - 4, a.y + cy * h - 4, 8, 8);
      },
    })
  );

  H.toolOrder.push(
    T({
      id: 'eyedropper', name: 'Пипетка', key: 'i', icon: 'eyedropper', cursor: 'crosshair',
      hint: 'Щелчок — основной цвет, Alt+щелчок — фоновый. Берёт цвет со всех видимых слоёв.',
      down(p, e) {
        this.pick(p, e.altKey);
        this.held = e.altKey;
        this.active = true;
      },
      move(p) {
        if (this.active) this.pick(p, this.held);
      },
      up() {
        this.active = false;
      },
      pick(p, toBg) {
        H.pickColor(p, toBg);
      },
    })
  );

  H.pickColor = (p, toBg) => {
    const d = H.doc;
    const x = Math.floor(p.x), y = Math.floor(p.y);
    if (x < 0 || y < 0 || x >= d.width || y >= d.height) return;
    if (H._needComp) {
      H.composite(d);
      H._needComp = false;
    }
    const px = d.comp.getContext('2d').getImageData(x, y, 1, 1).data;
    if (px[3] === 0) return;
    H.setColor(toBg ? 'bg' : 'fg', H.rgbToHex(px[0], px[1], px[2]));
  };

  H.toolOrder.push(strokeTool({ id: 'brush', name: 'Кисть', key: 'b', icon: 'brush', mode: 'brush', hint: 'Alt+щелчок — взять цвет. Shift+щелчок — прямая линия. [ и ] — размер.' }));
  H.toolOrder.push(strokeTool({ id: 'pencil', name: 'Карандаш', key: 'n', icon: 'pencil', mode: 'pencil', hint: 'Жёсткие пиксельные линии без сглаживания. Shift+щелчок — прямая линия.' }));
  H.toolOrder.push(strokeTool({ id: 'eraser', name: 'Ластик', key: 'e', icon: 'eraser', mode: 'eraser', hint: 'Стирает до прозрачности. [ и ] — размер.' }));

  /* ---------- заливка ---------- */
  H.toolOrder.push(
    T({
      id: 'fill', name: 'Заливка', key: 'g', icon: 'fill', cursor: 'crosshair', altPicks: true,
      options: ['tolerance', 'contiguous', 'sampleAll', 'opacity'],
      hint: 'Заливает область похожего цвета основным цветом.',
      down(p) {
        const layer = target();
        if (!layer) return;
        const d = H.doc, W = d.width, Ht = d.height;
        const x = Math.floor(p.x), y = Math.floor(p.y);
        if (x < 0 || y < 0 || x >= W || y >= Ht) return;
        const src = H.opts.sampleAll ? H.composite(d, H.makeCanvas(W, Ht)) : layer.canvas;
        const sd = src.getContext('2d').getImageData(0, 0, W, Ht).data;
        const tol = H.opts.tolerance;
        const k0 = (y * W + x) * 4;
        const tr = sd[k0], tg = sd[k0 + 1], tb = sd[k0 + 2], ta = sd[k0 + 3];
        const match = (i) => {
          const k = i * 4;
          return Math.abs(sd[k] - tr) <= tol && Math.abs(sd[k + 1] - tg) <= tol &&
            Math.abs(sd[k + 2] - tb) <= tol && Math.abs(sd[k + 3] - ta) <= tol;
        };
        const mask = new Uint8Array(W * Ht);
        if (H.opts.contiguous) {
          const stack = [x, y];
          while (stack.length) {
            const cy = stack.pop(), cx = stack.pop();
            let l = cx;
            while (l >= 0 && !mask[cy * W + l] && match(cy * W + l)) l--;
            l++;
            let r = cx;
            while (r < W && !mask[cy * W + r] && match(cy * W + r)) r++;
            r--;
            if (l > r) continue;
            for (let i = l; i <= r; i++) mask[cy * W + i] = 1;
            for (const ny of [cy - 1, cy + 1]) {
              if (ny < 0 || ny >= Ht) continue;
              let run = false;
              for (let i = l; i <= r; i++) {
                const idx = ny * W + i;
                const ok = !mask[idx] && match(idx);
                if (ok && !run) {
                  stack.push(i, ny);
                  run = true;
                } else if (!ok) run = false;
              }
            }
          }
        } else {
          for (let i = 0; i < W * Ht; i++) if (match(i)) mask[i] = 1;
        }
        const selM = H.selMask(d);
        const sm = selM ? selM.getContext('2d').getImageData(0, 0, W, Ht).data : null;
        const out = new ImageData(W, Ht);
        const o = out.data;
        const { r, g, b } = H.hexToRgb(H.fg);
        for (let i = 0; i < W * Ht; i++) {
          if (!mask[i]) continue;
          const a = sm ? sm[i * 4 + 3] : 255;
          if (!a) continue;
          o[i * 4] = r;
          o[i * 4 + 1] = g;
          o[i * 4 + 2] = b;
          o[i * 4 + 3] = a;
        }
        const fc = H.makeCanvas(W, Ht);
        fc.getContext('2d').putImageData(out, 0, 0);
        const c = layer.canvas.getContext('2d');
        c.save();
        c.globalAlpha = H.opts.opacity;
        c.drawImage(fc, 0, 0);
        c.restore();
        H.touch(layer);
        H.commit('Заливка');
      },
    })
  );

  /* ---------- градиент ---------- */
  H.toolOrder.push(
    T({
      id: 'gradient', name: 'Градиент', key: 'q', icon: 'gradient', cursor: 'crosshair', altPicks: true,
      options: ['gradType', 'gradMode', 'opacity'],
      hint: 'Протяните линию. Shift — шаг 45°. Цвета берутся из основного и фонового.',
      st: null,
      down(p) {
        const layer = target();
        if (!layer) return;
        const d = H.doc;
        const pcv = H.makeCanvas(d.width, d.height);
        this.st = { layer, a: p, b: p, pcv };
      },
      move(p, e) {
        const s = this.st;
        if (!s) return;
        let b = p;
        if (e.shiftKey) {
          const ang = Math.round(Math.atan2(p.y - s.a.y, p.x - s.a.x) / (Math.PI / 4)) * (Math.PI / 4);
          const len = Math.hypot(p.x - s.a.x, p.y - s.a.y);
          b = { x: s.a.x + Math.cos(ang) * len, y: s.a.y + Math.sin(ang) * len };
        }
        s.b = b;
        this.paint();
      },
      paint() {
        const s = this.st, d = H.doc;
        const g = H.makeCanvas(d.width, d.height);
        const gc = g.getContext('2d');
        const len = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
        const grad = H.opts.gradType === 'radial'
          ? gc.createRadialGradient(s.a.x, s.a.y, 0, s.a.x, s.a.y, Math.max(1, len))
          : gc.createLinearGradient(s.a.x, s.a.y, s.b.x, s.b.y);
        grad.addColorStop(0, H.fg);
        grad.addColorStop(1, H.opts.gradMode === 'fg-tr' ? H.rgba(H.fg, 0) : H.bg);
        if (d.selection) gc.clip(d.selection.path);
        gc.fillStyle = grad;
        gc.fillRect(0, 0, d.width, d.height);
        const c = s.pcv.getContext('2d');
        c.clearRect(0, 0, d.width, d.height);
        c.globalAlpha = 1;
        c.drawImage(s.layer.canvas, 0, 0);
        c.globalAlpha = H.opts.opacity;
        c.drawImage(g, 0, 0);
        c.globalAlpha = 1;
        H.preview = { layer: s.layer, canvas: s.pcv };
        H.requestRender();
      },
      up() {
        const s = this.st;
        this.st = null;
        if (!s) return;
        H.preview = null;
        if (Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) < 1) {
          H.requestRender();
          return;
        }
        s.layer.canvas = s.pcv;
        H.touch(s.layer);
        H.commit('Градиент');
      },
      cancel() {
        this.st = null;
        H.preview = null;
      },
      overlay(ctx) {
        if (!this.st) return;
        const a = H.toScreen(this.st.a), b = H.toScreen(this.st.b);
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(0,0,0,.6)';
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        ctx.lineWidth = 1;
        ctx.strokeStyle = '#fff';
        ctx.stroke();
        for (const pt of [a, b]) {
          ctx.fillStyle = '#fff';
          ctx.beginPath(); ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#000'; ctx.stroke();
        }
      },
    })
  );

  /* ---------- текст ---------- */
  H.toolOrder.push(
    T({
      id: 'text', name: 'Текст', key: 't', icon: 'text', cursor: 'text',
      hint: 'Щёлкните по холсту, чтобы добавить надпись. Текст ляжет на новый слой.',
      down(p) {
        if (!H.doc) return;
        H.ui.textDialog(p);
      },
    })
  );

  H.drawText = (p, v) => {
    const d = H.doc;
    const l = H.addLayer(d, 'Текст: ' + v.text.replace(/\s+/g, ' ').slice(0, 24));
    const c = l.canvas.getContext('2d');
    if (d.selection) c.clip(d.selection.path);
    c.fillStyle = v.color || H.fg;
    c.textBaseline = 'top';
    c.textAlign = v.align;
    c.font = `${v.italic ? 'italic ' : ''}${v.bold ? 'bold ' : ''}${v.size}px "${v.font}"`;
    const lines = v.text.split('\n');
    const lh = v.size * v.lineHeight;
    lines.forEach((ln, i) => c.fillText(ln, p.x, p.y + i * lh));
    H.touch(l);
    H.commit('Текст');
  };

  /* ---------- фигуры ---------- */
  function shapeRect(a, b, shift, fromCenter) {
    let w = b.x - a.x, h = b.y - a.y;
    if (shift) {
      const m = Math.max(Math.abs(w), Math.abs(h));
      w = Math.sign(w || 1) * m;
      h = Math.sign(h || 1) * m;
    }
    let x = a.x, y = a.y;
    if (fromCenter) {
      x -= w;
      y -= h;
      w *= 2;
      h *= 2;
    }
    if (w < 0) { x += w; w = -w; }
    if (h < 0) { y += h; h = -h; }
    return { x, y, w, h };
  }
  function paintShape(ctx, a, b, e) {
    const o = H.opts;
    ctx.lineWidth = o.strokeWidth;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (o.shape === 'line') {
      let end = b;
      if (e.shiftKey) {
        const ang = Math.round(Math.atan2(b.y - a.y, b.x - a.x) / (Math.PI / 4)) * (Math.PI / 4);
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        end = { x: a.x + Math.cos(ang) * len, y: a.y + Math.sin(ang) * len };
      }
      ctx.strokeStyle = H.fg;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(end.x, end.y);
      ctx.stroke();
      return;
    }
    const r = shapeRect(a, b, e.shiftKey, e.altKey);
    const path = new Path2D();
    if (o.shape === 'ellipse') path.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2);
    else if (o.shape === 'round') path.roundRect(r.x, r.y, r.w, r.h, Math.min(r.w, r.h) * 0.2);
    else path.rect(r.x, r.y, r.w, r.h);
    const fill = o.shapeFill || !o.shapeStroke;
    if (fill) {
      ctx.fillStyle = H.fg;
      ctx.fill(path);
    }
    if (o.shapeStroke) {
      ctx.strokeStyle = fill ? H.bg : H.fg;
      ctx.stroke(path);
    }
  }

  H.toolOrder.push(
    T({
      id: 'shape', name: 'Фигуры', key: 'u', icon: 'shape', cursor: 'crosshair', altPicks: false,
      options: ['shape', 'shapeFill', 'shapeStroke', 'strokeWidth', 'shapeNewLayer'],
      hint: 'Заливка — основным цветом, обводка — фоновым (или основным без заливки). Shift — ровная фигура, Alt — от центра.',
      st: null,
      down(p, e) {
        if (!H.opts.shapeNewLayer && !target()) return;
        this.st = { a: p, b: p, e };
      },
      move(p, e) {
        if (!this.st) return;
        this.st.b = p;
        this.st.e = e;
        H.requestRender(false);
      },
      up() {
        const s = this.st;
        this.st = null;
        if (!s || Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) < 1) return H.requestRender(false);
        const d = H.doc;
        const layer = H.opts.shapeNewLayer ? H.addLayer(d, 'Фигура') : d.layer;
        const c = layer.canvas.getContext('2d');
        c.save();
        if (d.selection) c.clip(d.selection.path);
        paintShape(c, s.a, s.b, s.e);
        c.restore();
        H.touch(layer);
        H.commit('Фигура');
      },
      cancel() {
        this.st = null;
      },
      overlay(ctx, doc) {
        if (!this.st) return;
        ctx.translate(doc.panX, doc.panY);
        ctx.scale(doc.zoom, doc.zoom);
        if (doc.selection) ctx.clip(doc.selection.path);
        paintShape(ctx, this.st.a, this.st.b, this.st.e);
      },
    })
  );

  /* ---------- рука и лупа ---------- */
  H.toolOrder.push(
    T({
      id: 'hand', name: 'Рука', key: 'h', icon: 'hand', cursor: 'grab',
      hint: 'Двигайте холст. Удерживайте Пробел, чтобы временно включить руку.',
      st: null,
      down(p, e, s) {
        this.st = { s, x: H.doc.panX, y: H.doc.panY };
        H.viewCanvas.style.cursor = 'grabbing';
      },
      move(p, e, s) {
        if (!this.st) return;
        H.doc.panX = this.st.x + s.x - this.st.s.x;
        H.doc.panY = this.st.y + s.y - this.st.s.y;
        H.requestRender(false);
      },
      up() {
        this.st = null;
        H.viewCanvas.style.cursor = 'grab';
      },
    })
  );
  H.toolOrder.push(
    T({
      id: 'zoom', name: 'Масштаб', key: 'z', icon: 'zoom', cursor: 'zoom-in',
      hint: 'Щелчок — увеличить, Alt+щелчок — уменьшить. Ctrl+колесо мыши — масштаб в любом инструменте.',
      down(p, e, s) {
        H.zoomStep(e.altKey ? -1 : 1, s.x, s.y);
      },
    })
  );

  H.tool = H.toolById('brush');
})();
