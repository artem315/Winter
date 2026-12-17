'use strict';
/* Холст — команды меню: правка, изображение, слои, фильтры. */
(function () {
  const H = window.H;

  function doc() {
    if (!H.doc) {
      H.toast('Сначала создайте или откройте документ');
      return null;
    }
    return H.doc;
  }
  function eachLayer(d, fn) {
    d.layers.forEach((l) => {
      l.canvas = fn(l.canvas) || l.canvas;
      H.touch(l);
    });
  }

  const ops = (H.ops = {
    /* ---------- правка ---------- */
    undo() {
      const d = doc();
      if (d && d.hIndex > 0) H.restore(d, d.hIndex - 1);
    },
    redo() {
      const d = doc();
      if (d && d.hIndex < d.history.length - 1) H.restore(d, d.hIndex + 1);
    },
    selectAll() {
      const d = doc();
      if (!d) return;
      d.selection = H.Selection.rect(0, 0, d.width, d.height);
      H.requestRender(false);
    },
    deselect() {
      const d = doc();
      if (!d) return;
      d.selection = null;
      H.requestRender(false);
    },
    clear(label = 'Очистить') {
      const d = doc();
      const l = d && H.targetLayer();
      if (!l) return;
      const c = l.canvas.getContext('2d');
      c.save();
      if (d.selection) c.clip(d.selection.path);
      c.clearRect(0, 0, d.width, d.height);
      c.restore();
      H.touch(l);
      H.commit(label);
    },
    fillWith(color, label) {
      const d = doc();
      const l = d && H.targetLayer();
      if (!l) return;
      const c = l.canvas.getContext('2d');
      c.save();
      if (d.selection) c.clip(d.selection.path);
      c.fillStyle = color;
      c.fillRect(0, 0, d.width, d.height);
      c.restore();
      H.touch(l);
      H.commit(label);
    },
    copy(merged = false) {
      const d = doc();
      if (!d) return false;
      const b = H.selBounds(d);
      if (!b) return false;
      const src = merged ? H.composite(d, H.makeCanvas(d.width, d.height)) : d.layer.canvas;
      const c = H.makeCanvas(b.w, b.h);
      const g = c.getContext('2d');
      g.translate(-b.x, -b.y);
      if (d.selection) g.clip(d.selection.path);
      g.drawImage(src, 0, 0);
      H.clipboard = { canvas: c, x: b.x, y: b.y };
      H.io.writeClipboard(c);
      H.toast(merged ? 'Скопировано (все слои)' : 'Скопировано');
      return true;
    },
    cut() {
      if (ops.copy(false)) ops.clear('Вырезать');
    },
    pasteCanvas(canvas, x, y, name = 'Вставленный слой') {
      if (!H.doc) {
        H.docFromImage(canvas, 'Из буфера');
        return;
      }
      const d = H.doc;
      const l = H.addLayer(d, name);
      if (x === undefined || x + canvas.width <= 0 || y + canvas.height <= 0 || x >= d.width || y >= d.height) {
        x = Math.round((d.width - canvas.width) / 2);
        y = Math.round((d.height - canvas.height) / 2);
      }
      l.canvas.getContext('2d').drawImage(canvas, x, y);
      H.touch(l);
      d.selection = null;
      H.commit('Вставить');
    },
    pasteInternal() {
      if (!H.clipboard) {
        H.toast('Буфер обмена пуст');
        return;
      }
      ops.pasteCanvas(H.clipboard.canvas, H.clipboard.x, H.clipboard.y);
    },

    /* ---------- слои ---------- */
    newLayer() {
      const d = doc();
      if (!d) return;
      H.addLayer(d);
      H.commit('Новый слой');
    },
    duplicateLayer() {
      const d = doc();
      if (!d) return;
      const src = d.layer;
      const l = H.addLayer(d, src.name + ' копия', H.cloneCanvas(src.canvas));
      l.opacity = src.opacity;
      l.blend = src.blend;
      l.visible = src.visible;
      H.commit('Дублировать слой');
    },
    deleteLayer() {
      const d = doc();
      if (!d) return;
      if (d.layers.length <= 1) {
        H.toast('В документе должен остаться хотя бы один слой');
        return;
      }
      d.layers.splice(d.active, 1);
      d.active = Math.max(0, d.active - 1);
      H.commit('Удалить слой');
    },
    mergeDown() {
      const d = doc();
      if (!d) return;
      if (d.active === 0) {
        H.toast('Под этим слоем нет другого слоя');
        return;
      }
      const top = d.layer, bottom = d.layers[d.active - 1];
      const c = bottom.canvas.getContext('2d');
      c.save();
      c.globalAlpha = top.visible ? top.opacity : 0;
      c.globalCompositeOperation = top.blend;
      c.drawImage(top.canvas, 0, 0);
      c.restore();
      H.touch(bottom);
      d.layers.splice(d.active, 1);
      d.active--;
      H.commit('Объединить с нижним');
    },
    moveLayer(dir) {
      const d = doc();
      if (!d) return;
      const j = d.active + dir;
      if (j < 0 || j >= d.layers.length) return;
      [d.layers[d.active], d.layers[j]] = [d.layers[j], d.layers[d.active]];
      d.active = j;
      H.commit(dir > 0 ? 'Слой выше' : 'Слой ниже');
    },
    flipLayer(horizontal) {
      const d = doc();
      const l = d && H.targetLayer();
      if (!l) return;
      l.canvas = flipCanvas(l.canvas, horizontal);
      H.touch(l);
      H.commit(horizontal ? 'Отразить слой по горизонтали' : 'Отразить слой по вертикали');
    },
    flattenImage() {
      const d = doc();
      if (!d) return;
      const flat = H.composite(d, H.makeCanvas(d.width, d.height));
      const l = new H.Layer('Фон', d.width, d.height, flat);
      d.layers = [l];
      d.active = 0;
      H.commit('Свести слои');
    },

    /* ---------- изображение ---------- */
    imageSize(w, h) {
      const d = doc();
      if (!d) return;
      eachLayer(d, (src) => {
        // поэтапное уменьшение даёт более чистый результат
        let cur = src;
        while (cur.width / 2 >= w && cur.height / 2 >= h) {
          const half = H.makeCanvas(cur.width / 2, cur.height / 2);
          const g = half.getContext('2d');
          g.imageSmoothingQuality = 'high';
          g.drawImage(cur, 0, 0, half.width, half.height);
          cur = half;
        }
        const c = H.makeCanvas(w, h);
        const g = c.getContext('2d');
        g.imageSmoothingQuality = 'high';
        g.drawImage(cur, 0, 0, w, h);
        return c;
      });
      H.setDocSize(d, w, h);
      H.fitView(d);
      H.commit('Размер изображения');
    },
    canvasSize(w, h, ax, ay) {
      const d = doc();
      if (!d) return;
      const ox = Math.round((w - d.width) * ax), oy = Math.round((h - d.height) * ay);
      eachLayer(d, (src) => {
        const c = H.makeCanvas(w, h);
        c.getContext('2d').drawImage(src, ox, oy);
        return c;
      });
      H.setDocSize(d, w, h);
      H.fitView(d);
      H.commit('Размер холста');
    },
    rotate(deg) {
      const d = doc();
      if (!d) return;
      const swap = deg % 180 !== 0;
      eachLayer(d, (src) => {
        const c = H.makeCanvas(swap ? src.height : src.width, swap ? src.width : src.height);
        const g = c.getContext('2d');
        g.translate(c.width / 2, c.height / 2);
        g.rotate((deg * Math.PI) / 180);
        g.drawImage(src, -src.width / 2, -src.height / 2);
        return c;
      });
      if (swap) H.setDocSize(d, d.height, d.width);
      else d.selection = null;
      H.fitView(d);
      H.commit('Поворот ' + (deg === 180 ? '180°' : deg > 0 ? '90° по часовой' : '90° против часовой'));
    },
    flipImage(horizontal) {
      const d = doc();
      if (!d) return;
      eachLayer(d, (src) => flipCanvas(src, horizontal));
      d.selection = null;
      H.commit(horizontal ? 'Отразить по горизонтали' : 'Отразить по вертикали');
    },
    cropTo(r) {
      const d = doc();
      if (!d) return;
      const x = Math.round(r.x), y = Math.round(r.y), w = Math.round(r.w), h = Math.round(r.h);
      if (w < 1 || h < 1) return;
      eachLayer(d, (src) => {
        const c = H.makeCanvas(w, h);
        c.getContext('2d').drawImage(src, -x, -y);
        return c;
      });
      H.setDocSize(d, w, h);
      H.fitView(d);
      H.commit('Кадрирование');
    },
    cropToSelection() {
      const d = doc();
      if (!d) return;
      if (!d.selection) {
        H.toast('Сначала выделите область');
        return;
      }
      const b = H.selBounds(d);
      if (b) ops.cropTo(b);
    },
    trim() {
      const d = doc();
      if (!d) return;
      const flat = H.composite(d, H.makeCanvas(d.width, d.height));
      const px = flat.getContext('2d').getImageData(0, 0, d.width, d.height).data;
      let x0 = d.width, y0 = d.height, x1 = -1, y1 = -1;
      for (let y = 0; y < d.height; y++)
        for (let x = 0; x < d.width; x++)
          if (px[(y * d.width + x) * 4 + 3]) {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
      if (x1 < 0) {
        H.toast('Изображение полностью прозрачное');
        return;
      }
      ops.cropTo({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 });
    },
  });

  function flipCanvas(src, horizontal) {
    const c = H.makeCanvas(src.width, src.height);
    const g = c.getContext('2d');
    if (horizontal) {
      g.translate(src.width, 0);
      g.scale(-1, 1);
    } else {
      g.translate(0, src.height);
      g.scale(1, -1);
    }
    g.drawImage(src, 0, 0);
    return c;
  }

  /* ---------- фильтры ---------- */
  const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (mx + mn) / 2;
    if (mx !== mn) {
      const dd = mx - mn;
      s = l > 0.5 ? dd / (2 - mx - mn) : dd / (mx + mn);
      if (mx === r) h = (g - b) / dd + (g < b ? 6 : 0);
      else if (mx === g) h = (b - r) / dd + 2;
      else h = (r - g) / dd + 4;
      h /= 6;
    }
    return [h, s, l];
  }
  function hue2rgb(p, q, t) {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  }
  function hslToRgb(h, s, l) {
    if (s === 0) return [l * 255, l * 255, l * 255];
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    return [hue2rgb(p, q, h + 1 / 3) * 255, hue2rgb(p, q, h) * 255, hue2rgb(p, q, h - 1 / 3) * 255];
  }

  /** Обёртка: функция над пикселями → функция над холстом. */
  const px = (fn) => (src, p) => {
    const c = H.cloneCanvas(src);
    const g = c.getContext('2d');
    const id = g.getImageData(0, 0, c.width, c.height);
    fn(id.data, p, c.width, c.height);
    g.putImageData(id, 0, 0);
    return c;
  };

  const F = (H.filters = {
    invert: px((d) => {
      for (let i = 0; i < d.length; i += 4) {
        d[i] = 255 - d[i];
        d[i + 1] = 255 - d[i + 1];
        d[i + 2] = 255 - d[i + 2];
      }
    }),
    desaturate: px((d) => {
      for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = lum(d[i], d[i + 1], d[i + 2]);
    }),
    sepia: px((d) => {
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i + 1], b = d[i + 2];
        d[i] = 0.393 * r + 0.769 * g + 0.189 * b;
        d[i + 1] = 0.349 * r + 0.686 * g + 0.168 * b;
        d[i + 2] = 0.272 * r + 0.534 * g + 0.131 * b;
      }
    }),
    brightnessContrast: px((d, p) => {
      const c = p.contrast * 2.55;
      const f = (259 * (c + 255)) / (255 * (259 - c));
      const b = p.brightness * 2.55;
      for (let i = 0; i < d.length; i += 4)
        for (let k = 0; k < 3; k++) d[i + k] = (d[i + k] - 128) * f + 128 + b;
    }),
    hueSat: px((d, p) => {
      const dh = p.hue / 360, ds = p.saturation / 100, dl = p.lightness / 100;
      for (let i = 0; i < d.length; i += 4) {
        if (!d[i + 3]) continue;
        let [h, s, l] = rgbToHsl(d[i], d[i + 1], d[i + 2]);
        h = (h + dh + 1) % 1;
        s = H.clamp(ds > 0 ? s + (1 - s) * ds : s * (1 + ds), 0, 1);
        l = H.clamp(dl > 0 ? l + (1 - l) * dl : l * (1 + dl), 0, 1);
        const [r, g, b] = hslToRgb(h, s, l);
        d[i] = r;
        d[i + 1] = g;
        d[i + 2] = b;
      }
    }),
    threshold: px((d, p) => {
      for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = lum(d[i], d[i + 1], d[i + 2]) >= p.level ? 255 : 0;
    }),
    posterize: px((d, p) => {
      const n = Math.max(2, p.levels) - 1;
      for (let i = 0; i < d.length; i += 4)
        for (let k = 0; k < 3; k++) d[i + k] = Math.round((d[i + k] / 255) * n) * (255 / n);
    }),
    noise: px((d, p) => {
      const a = p.amount * 2.55;
      for (let i = 0; i < d.length; i += 4) {
        if (!d[i + 3]) continue;
        if (p.mono) {
          const n = (Math.random() * 2 - 1) * a;
          d[i] += n;
          d[i + 1] += n;
          d[i + 2] += n;
        } else for (let k = 0; k < 3; k++) d[i + k] += (Math.random() * 2 - 1) * a;
      }
    }),
    autoContrast: px((d) => {
      const lo = [255, 255, 255], hi = [0, 0, 0];
      for (let i = 0; i < d.length; i += 4) {
        if (!d[i + 3]) continue;
        for (let k = 0; k < 3; k++) {
          if (d[i + k] < lo[k]) lo[k] = d[i + k];
          if (d[i + k] > hi[k]) hi[k] = d[i + k];
        }
      }
      for (let i = 0; i < d.length; i += 4)
        for (let k = 0; k < 3; k++) if (hi[k] > lo[k]) d[i + k] = ((d[i + k] - lo[k]) * 255) / (hi[k] - lo[k]);
    }),
    vignette: px((d, p, w, h) => {
      const cx = w / 2, cy = h / 2, maxR = Math.hypot(cx, cy), k = p.amount / 100;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const t = Math.hypot(x - cx, y - cy) / maxR;
          const f = 1 - k * Math.pow(Math.max(0, (t - 0.35) / 0.65), 1.6);
          const i = (y * w + x) * 4;
          d[i] *= f;
          d[i + 1] *= f;
          d[i + 2] *= f;
        }
    }),
    sharpen(src, p) {
      const c = H.cloneCanvas(src);
      const g = c.getContext('2d');
      const w = c.width, h = c.height;
      const inp = g.getImageData(0, 0, w, h);
      const out = g.createImageData(w, h);
      const s = inp.data, o = out.data, a = p.amount / 100;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const up = y > 0 ? i - w * 4 : i, dn = y < h - 1 ? i + w * 4 : i;
          const lf = x > 0 ? i - 4 : i, rt = x < w - 1 ? i + 4 : i;
          for (let k = 0; k < 3; k++)
            o[i + k] = s[i + k] * (1 + 4 * a) - a * (s[up + k] + s[dn + k] + s[lf + k] + s[rt + k]);
          o[i + 3] = s[i + 3];
        }
      g.putImageData(out, 0, 0);
      return c;
    },
    blur(src, p) {
      const c = H.makeCanvas(src.width, src.height);
      const g = c.getContext('2d');
      g.filter = `blur(${p.radius}px)`;
      g.drawImage(src, 0, 0);
      return c;
    },
    pixelate(src, p) {
      const s = Math.max(1, p.size);
      const small = H.makeCanvas(Math.ceil(src.width / s), Math.ceil(src.height / s));
      const sg = small.getContext('2d');
      sg.imageSmoothingQuality = 'medium';
      sg.drawImage(src, 0, 0, small.width, small.height);
      const c = H.makeCanvas(src.width, src.height);
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = false;
      g.drawImage(small, 0, 0, small.width * s, small.height * s);
      return c;
    },
  });

  /** Применить фильтр к активному слою (с учётом выделения). */
  H.applyFilter = (label, fn, params = {}) => {
    const d = doc();
    const l = d && H.targetLayer();
    if (!l) return;
    const out = fn(l.canvas, params);
    l.canvas = H.mergeWithSelection(d, l.canvas, out);
    H.touch(l);
    H.commit(label);
  };

  /** Фильтр с окном настроек и живым предпросмотром. */
  H.filterDialog = (label, fields, fn) => {
    const d = doc();
    const l = d && H.targetLayer();
    if (!l) return;
    const orig = l.canvas;
    let pending = 0, lastVals = null;
    const run = () => {
      pending = 0;
      if (!lastVals) return;
      H.preview = { layer: l, canvas: H.mergeWithSelection(d, orig, fn(orig, lastVals)) };
      H.requestRender();
    };
    const schedule = (v) => {
      lastVals = v;
      if (!pending) pending = requestAnimationFrame(run);
    };
    H.ui.dialog({
      title: label,
      fields: [...fields, { id: '_preview', label: 'Предпросмотр', type: 'check', value: true }],
      onInput(v) {
        if (v._preview) schedule(v);
        else {
          lastVals = null;
          H.preview = null;
          H.requestRender();
        }
      },
      onOpen(v) {
        schedule(v);
      },
      onOk(v) {
        if (pending) cancelAnimationFrame(pending);
        H.preview = null;
        l.canvas = H.mergeWithSelection(d, orig, fn(orig, v));
        H.touch(l);
        H.commit(label);
      },
      onCancel() {
        if (pending) cancelAnimationFrame(pending);
        H.preview = null;
        H.requestRender();
      },
    });
  };

  const R = (id, label, min, max, value, unit = '') => ({ id, label, type: 'range', min, max, value, unit });

  H.filterMenu = {
    brightnessContrast: () => H.filterDialog('Яркость/Контраст', [R('brightness', 'Яркость', -100, 100, 0), R('contrast', 'Контраст', -100, 100, 0)], F.brightnessContrast),
    hueSat: () => H.filterDialog('Цветовой тон/Насыщенность', [R('hue', 'Цветовой тон', -180, 180, 0, '°'), R('saturation', 'Насыщенность', -100, 100, 0), R('lightness', 'Яркость', -100, 100, 0)], F.hueSat),
    threshold: () => H.filterDialog('Порог', [R('level', 'Порог', 1, 255, 128)], F.threshold),
    posterize: () => H.filterDialog('Постеризация', [R('levels', 'Уровни', 2, 32, 4)], F.posterize),
    blur: () => H.filterDialog('Размытие по Гауссу', [R('radius', 'Радиус', 0, 100, 4, ' px')], F.blur),
    sharpen: () => H.filterDialog('Резкость', [R('amount', 'Сила', 1, 300, 60, '%')], F.sharpen),
    noise: () => H.filterDialog('Шум', [R('amount', 'Количество', 1, 100, 15, '%'), { id: 'mono', label: 'Монохромный', type: 'check', value: false }], F.noise),
    pixelate: () => H.filterDialog('Пикселизация', [R('size', 'Размер ячейки', 2, 200, 12, ' px')], F.pixelate),
    vignette: () => H.filterDialog('Виньетка', [R('amount', 'Сила', 1, 100, 60, '%')], F.vignette),
    invert: () => H.applyFilter('Инверсия', F.invert),
    desaturate: () => H.applyFilter('Обесцветить', F.desaturate),
    sepia: () => H.applyFilter('Сепия', F.sepia),
    autoContrast: () => H.applyFilter('Автоконтраст', F.autoContrast),
  };
})();
