'use strict';
/* Холст — ядро: документы, слои, история, отрисовка, выделение. */
(function () {
  const H = (window.H = {});

  H.MAX_HISTORY = 40;
  H.docs = [];
  H.doc = null;
  H.preview = null; // { layer, canvas } — временная подмена слоя во время рисования
  H.clipboard = null;
  H.fg = '#000000';
  H.bg = '#ffffff';
  H.opts = {
    size: 24, hardness: 0.8, opacity: 1, pencilSize: 1,
    tolerance: 32, contiguous: true, sampleAll: false,
    gradType: 'linear', gradMode: 'fg-bg',
    shape: 'rect', shapeFill: true, shapeStroke: false, strokeWidth: 4, shapeNewLayer: true,
  };
  H.mouse = { x: 0, y: 0, inside: false };
  H.antOffset = 0;

  /* ---------- утилиты ---------- */
  let uidN = 1;
  H.uid = () => uidN++;

  const listeners = {};
  H.on = (ev, fn) => (listeners[ev] || (listeners[ev] = [])).push(fn);
  H.emit = (ev, ...a) => (listeners[ev] || []).forEach((fn) => fn(...a));

  H.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  H.makeCanvas = (w, h) => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  };
  H.cloneCanvas = (src) => {
    const c = H.makeCanvas(src.width, src.height);
    c.getContext('2d').drawImage(src, 0, 0);
    return c;
  };
  H.hexToRgb = (hex) => {
    let h = String(hex).replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16) || 0;
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  };
  H.rgbToHex = (r, g, b) =>
    '#' + [r, g, b].map((v) => Math.round(H.clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
  H.rgba = (hex, a) => {
    const { r, g, b } = H.hexToRgb(hex);
    return `rgba(${r},${g},${b},${a})`;
  };

  /* ---------- модель ---------- */
  class Layer {
    constructor(name, w, h, canvas) {
      this.id = H.uid();
      this.name = name;
      this.canvas = canvas || H.makeCanvas(w, h);
      this.visible = true;
      this.opacity = 1;
      this.blend = 'source-over';
      this.version = H.uid();
    }
  }
  H.Layer = Layer;

  class Doc {
    constructor(name, w, h) {
      this.id = H.uid();
      this.name = name;
      this.width = w;
      this.height = h;
      this.layers = [];
      this.active = 0;
      this.selection = null;
      this.history = [];
      this.hIndex = -1;
      this.zoom = 1;
      this.panX = 0;
      this.panY = 0;
      this.dirty = false;
      this.comp = H.makeCanvas(w, h);
    }
    get layer() {
      return this.layers[this.active];
    }
  }
  H.Doc = Doc;

  /** Отметить, что пиксели слоя изменились (нужно для экономной истории). */
  H.touch = (layer) => {
    layer.version = H.uid();
  };

  H.setDocSize = (doc, w, h) => {
    doc.width = w;
    doc.height = h;
    doc.comp = H.makeCanvas(w, h);
    doc.selection = null;
  };

  /* ---------- история ---------- */
  function snapshot(doc, label) {
    const prev = doc.history[doc.hIndex];
    const layers = doc.layers.map((l) => {
      let canvas = null;
      if (prev) {
        const pl = prev.layers.find((x) => x.id === l.id && x.version === l.version);
        if (pl) canvas = pl.canvas; // слой не менялся — делим копию с прошлым шагом
      }
      if (!canvas) canvas = H.cloneCanvas(l.canvas);
      return { id: l.id, name: l.name, visible: l.visible, opacity: l.opacity, blend: l.blend, version: l.version, canvas };
    });
    return { label, layers, active: doc.active, width: doc.width, height: doc.height };
  }

  H.commit = (label, doc = H.doc) => {
    if (!doc) return;
    doc.history.length = doc.hIndex + 1;
    doc.history.push(snapshot(doc, label));
    while (doc.history.length > H.MAX_HISTORY) doc.history.shift();
    doc.hIndex = doc.history.length - 1;
    doc.dirty = true;
    H.requestRender();
    H.emit('change');
  };

  H.initHistory = (doc, label) => {
    doc.history = [snapshot(doc, label)];
    doc.hIndex = 0;
    doc.dirty = false;
  };

  H.restore = (doc, idx) => {
    const s = doc.history[idx];
    if (!s) return;
    if (doc.width !== s.width || doc.height !== s.height) H.setDocSize(doc, s.width, s.height);
    doc.layers = s.layers.map((sl) => {
      const l = new Layer(sl.name, 0, 0, H.cloneCanvas(sl.canvas));
      Object.assign(l, { id: sl.id, visible: sl.visible, opacity: sl.opacity, blend: sl.blend, version: sl.version });
      return l;
    });
    doc.active = Math.min(s.active, doc.layers.length - 1);
    doc.hIndex = idx;
    doc.dirty = true;
    H.preview = null;
    H.requestRender();
    H.emit('change');
  };

  /* ---------- слои ---------- */
  H.addLayer = (doc, name, canvas) => {
    const l = new Layer(name || H.nextLayerName(doc), doc.width, doc.height, canvas);
    doc.layers.splice(doc.active + 1, 0, l);
    doc.active = doc.active + 1;
    if (doc.layers.length === 1) doc.active = 0;
    return l;
  };
  H.nextLayerName = (doc) => {
    let n = doc.layers.length + 1;
    const names = new Set(doc.layers.map((l) => l.name));
    while (names.has('Слой ' + n)) n++;
    return 'Слой ' + n;
  };

  /* ---------- выделение ---------- */
  function normRect(x, y, w, h) {
    if (w < 0) { x += w; w = -w; }
    if (h < 0) { y += h; h = -h; }
    return { x, y, w, h };
  }
  H.Selection = {
    rect(x, y, w, h) {
      const b = normRect(x, y, w, h);
      const p = new Path2D();
      p.rect(b.x, b.y, b.w, b.h);
      return { path: p, bounds: b };
    },
    ellipse(x, y, w, h) {
      const b = normRect(x, y, w, h);
      const p = new Path2D();
      p.ellipse(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, b.h / 2, 0, 0, Math.PI * 2);
      return { path: p, bounds: b };
    },
    poly(points) {
      const p = new Path2D();
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      points.forEach((pt, i) => {
        if (i) p.lineTo(pt.x, pt.y);
        else p.moveTo(pt.x, pt.y);
        x0 = Math.min(x0, pt.x); y0 = Math.min(y0, pt.y);
        x1 = Math.max(x1, pt.x); y1 = Math.max(y1, pt.y);
      });
      p.closePath();
      return { path: p, bounds: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } };
    },
    union(a, b) {
      if (!a) return b;
      const p = new Path2D();
      p.addPath(a.path);
      p.addPath(b.path);
      const x = Math.min(a.bounds.x, b.bounds.x), y = Math.min(a.bounds.y, b.bounds.y);
      const x2 = Math.max(a.bounds.x + a.bounds.w, b.bounds.x + b.bounds.w);
      const y2 = Math.max(a.bounds.y + a.bounds.h, b.bounds.y + b.bounds.h);
      return { path: p, bounds: { x, y, w: x2 - x, h: y2 - y } };
    },
    translate(s, dx, dy) {
      const p = new Path2D();
      p.addPath(s.path, new DOMMatrix().translate(dx, dy));
      return { path: p, bounds: { x: s.bounds.x + dx, y: s.bounds.y + dy, w: s.bounds.w, h: s.bounds.h } };
    },
  };

  /** Целочисленный прямоугольник выделения, обрезанный по документу (или весь документ). */
  H.selBounds = (doc) => {
    if (!doc.selection) return { x: 0, y: 0, w: doc.width, h: doc.height };
    const b = doc.selection.bounds;
    const x = H.clamp(Math.floor(b.x), 0, doc.width), y = H.clamp(Math.floor(b.y), 0, doc.height);
    const x2 = H.clamp(Math.ceil(b.x + b.w), 0, doc.width), y2 = H.clamp(Math.ceil(b.y + b.h), 0, doc.height);
    if (x2 <= x || y2 <= y) return null;
    return { x, y, w: x2 - x, h: y2 - y };
  };

  H.selMask = (doc) => {
    if (!doc.selection) return null;
    const m = H.makeCanvas(doc.width, doc.height);
    const c = m.getContext('2d');
    c.fillStyle = '#fff';
    c.fill(doc.selection.path);
    return m;
  };

  /** Совмещает обработанную копию слоя с оригиналом: внутри выделения — новое, снаружи — старое. */
  H.mergeWithSelection = (doc, original, processed) => {
    if (!doc.selection) return processed;
    const out = H.cloneCanvas(original);
    const c = out.getContext('2d');
    c.save();
    c.clip(doc.selection.path);
    c.clearRect(0, 0, out.width, out.height);
    c.drawImage(processed, 0, 0);
    c.restore();
    return out;
  };

  /* ---------- композиция и отрисовка ---------- */
  H.composite = (doc, target = doc.comp) => {
    const c = target.getContext('2d');
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    c.clearRect(0, 0, target.width, target.height);
    for (const l of doc.layers) {
      if (!l.visible) continue;
      const src = H.preview && H.preview.layer === l ? H.preview.canvas : l.canvas;
      c.globalAlpha = l.opacity;
      c.globalCompositeOperation = l.blend;
      c.drawImage(src, 0, 0);
    }
    c.restore();
    return target;
  };

  H.flatten = (doc, background) => {
    const c = H.makeCanvas(doc.width, doc.height);
    const g = c.getContext('2d');
    if (background) {
      g.fillStyle = background;
      g.fillRect(0, 0, c.width, c.height);
    }
    const tmp = H.composite(doc, H.makeCanvas(doc.width, doc.height));
    g.drawImage(tmp, 0, 0);
    return c;
  };

  let checker = null;
  function checkerPattern(ctx) {
    if (!checker) {
      const c = H.makeCanvas(16, 16);
      const g = c.getContext('2d');
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, 16, 16);
      g.fillStyle = '#d4d6da';
      g.fillRect(0, 0, 8, 8);
      g.fillRect(8, 8, 8, 8);
      checker = c;
    }
    return ctx.createPattern(checker, 'repeat');
  }

  H._raf = 0;
  H._needComp = true;
  H.requestRender = (full = true) => {
    if (full) H._needComp = true;
    if (!H._raf) H._raf = requestAnimationFrame(H.draw);
  };

  H.draw = () => {
    H._raf = 0;
    const cv = H.viewCanvas;
    if (!cv) return;
    const ws = cv.parentElement;
    const dpr = window.devicePixelRatio || 1;
    const W = ws.clientWidth, Ht = ws.clientHeight;
    const pw = Math.max(1, Math.round(W * dpr)), ph = Math.max(1, Math.round(Ht * dpr));
    if (cv.width !== pw || cv.height !== ph) {
      cv.width = pw;
      cv.height = ph;
      cv.style.width = W + 'px';
      cv.style.height = Ht + 'px';
    }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#1b1c20';
    ctx.fillRect(0, 0, W, Ht);
    const doc = H.doc;
    if (!doc) return;
    if (H._needComp) {
      H.composite(doc);
      H._needComp = false;
    }
    const z = doc.zoom, x = doc.panX, y = doc.panY, w = doc.width * z, h = doc.height * z;

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.55)';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#fff';
    ctx.fillRect(x, y, w, h);
    ctx.restore();
    ctx.fillStyle = checkerPattern(ctx);
    ctx.fillRect(x, y, w, h);
    ctx.imageSmoothingEnabled = z < 1;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(doc.comp, x, y, w, h);

    // пиксельная сетка при сильном увеличении
    if (z >= 12) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      ctx.strokeStyle = 'rgba(128,128,128,.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      const i0 = Math.max(0, Math.floor(-x / z)), i1 = Math.min(doc.width, Math.ceil((W - x) / z));
      const j0 = Math.max(0, Math.floor(-y / z)), j1 = Math.min(doc.height, Math.ceil((Ht - y) / z));
      for (let i = i0; i <= i1; i++) {
        const sx = Math.round(x + i * z) + 0.5;
        ctx.moveTo(sx, y + j0 * z);
        ctx.lineTo(sx, y + j1 * z);
      }
      for (let j = j0; j <= j1; j++) {
        const sy = Math.round(y + j * z) + 0.5;
        ctx.moveTo(x + i0 * z, sy);
        ctx.lineTo(x + i1 * z, sy);
      }
      ctx.stroke();
      ctx.restore();
    }

    // «бегущие муравьи» вокруг выделения
    if (doc.selection) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(z, z);
      ctx.lineWidth = 1 / z;
      ctx.strokeStyle = '#000';
      ctx.stroke(doc.selection.path);
      ctx.strokeStyle = '#fff';
      ctx.setLineDash([4 / z, 4 / z]);
      ctx.lineDashOffset = -H.antOffset / z;
      ctx.stroke(doc.selection.path);
      ctx.restore();
    }

    const t = H.currentTool && H.currentTool();
    if (t && t.overlay) {
      ctx.save();
      t.overlay(ctx, doc);
      ctx.restore();
    }
  };

  /* ---------- координаты и масштаб ---------- */
  H.screenFromEvent = (e) => {
    const r = H.viewCanvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  H.toDoc = (s) => ({ x: (s.x - H.doc.panX) / H.doc.zoom, y: (s.y - H.doc.panY) / H.doc.zoom });
  H.toScreen = (p) => ({ x: p.x * H.doc.zoom + H.doc.panX, y: p.y * H.doc.zoom + H.doc.panY });

  H.workspaceSize = () => {
    const ws = H.viewCanvas.parentElement;
    return { w: ws.clientWidth, h: ws.clientHeight };
  };

  H.fitView = (doc = H.doc, allowUp = false) => {
    if (!doc) return;
    const { w, h } = H.workspaceSize();
    let z = Math.min((w - 48) / doc.width, (h - 48) / doc.height);
    if (!allowUp) z = Math.min(1, z);
    doc.zoom = H.clamp(z, 0.01, 64);
    H.centerView(doc);
  };
  H.centerView = (doc = H.doc) => {
    const { w, h } = H.workspaceSize();
    doc.panX = Math.round((w - doc.width * doc.zoom) / 2);
    doc.panY = Math.round((h - doc.height * doc.zoom) / 2);
    H.requestRender(false);
    H.emit('zoom');
  };
  H.zoomTo = (z, sx, sy) => {
    const doc = H.doc;
    if (!doc) return;
    if (sx === undefined) {
      const ws = H.workspaceSize();
      sx = ws.w / 2;
      sy = ws.h / 2;
    }
    z = H.clamp(z, 0.01, 64);
    const dx = (sx - doc.panX) / doc.zoom, dy = (sy - doc.panY) / doc.zoom;
    doc.zoom = z;
    doc.panX = sx - dx * z;
    doc.panY = sy - dy * z;
    H.requestRender(false);
    H.emit('zoom');
  };
  const STEPS = [0.02, 0.03, 0.05, 0.0833, 0.125, 0.1667, 0.25, 0.333, 0.5, 0.667, 1, 1.5, 2, 3, 4, 5, 6, 8, 12, 16, 24, 32, 48, 64];
  H.zoomStep = (dir, sx, sy) => {
    const z = H.doc.zoom;
    let next;
    if (dir > 0) next = STEPS.find((s) => s > z * 1.001) || 64;
    else next = [...STEPS].reverse().find((s) => s < z * 0.999) || 0.02;
    H.zoomTo(next, sx, sy);
  };

  /* ---------- документы ---------- */
  H.addDoc = (doc) => {
    H.docs.push(doc);
    H.setDoc(doc);
    H.fitView(doc);
  };
  H.setDoc = (doc) => {
    if (H.tool && H.tool.cancel) H.tool.cancel();
    H.doc = doc;
    H.preview = null;
    H.requestRender();
    H.emit('change');
    H.emit('doc');
    H.emit('zoom');
  };
  H.closeDoc = (doc = H.doc) => {
    if (!doc) return;
    if (doc.dirty && !confirm(`Закрыть «${doc.name}» без сохранения изменений?`)) return;
    const i = H.docs.indexOf(doc);
    H.docs.splice(i, 1);
    if (H.doc === doc) H.setDoc(H.docs[Math.min(i, H.docs.length - 1)] || null);
    else H.emit('change');
  };

  H.newDoc = (name, w, h, bg = '#ffffff') => {
    const d = new Doc(name, w, h);
    const l = new Layer(bg === 'transparent' ? 'Слой 1' : 'Фон', w, h);
    if (bg !== 'transparent') {
      const c = l.canvas.getContext('2d');
      c.fillStyle = bg;
      c.fillRect(0, 0, w, h);
    }
    d.layers.push(l);
    H.initHistory(d, 'Новый документ');
    H.addDoc(d);
    return d;
  };

  H.docFromImage = (img, name) => {
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    const d = new Doc(name, w, h);
    const l = new Layer('Фон', w, h);
    l.canvas.getContext('2d').drawImage(img, 0, 0);
    d.layers.push(l);
    H.initHistory(d, 'Открытие');
    H.addDoc(d);
    return d;
  };
})();
