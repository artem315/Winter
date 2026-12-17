'use strict';
/* Холст — файлы: открытие, сохранение проекта, экспорт, буфер обмена. */
(function () {
  const H = window.H;
  const io = (H.io = {});

  const baseName = (name) => name.replace(/\.[^.]+$/, '');

  io.loadImage = (blob) =>
    new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        const c = H.makeCanvas(img.naturalWidth, img.naturalHeight);
        c.getContext('2d').drawImage(img, 0, 0);
        URL.revokeObjectURL(url);
        resolve(c);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Не удалось прочитать изображение'));
      };
      img.src = url;
    });

  const loadDataUrl = (src) =>
    new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Повреждённый слой в проекте'));
      img.src = src;
    });

  io.openFiles = async (files) => {
    for (const f of files) {
      try {
        if (/\.holst$/i.test(f.name)) await io.openProject(f);
        else {
          const c = await io.loadImage(f);
          const d = H.docFromImage(c, baseName(f.name));
          d.fileName = f.name;
        }
      } catch (err) {
        H.toast(`«${f.name}»: ${err.message}`);
      }
    }
  };

  io.placeFiles = async (files) => {
    for (const f of files) {
      try {
        const c = await io.loadImage(f);
        H.ops.pasteCanvas(c, undefined, undefined, baseName(f.name));
      } catch (err) {
        H.toast(`«${f.name}»: ${err.message}`);
      }
    }
  };

  /* Формат проекта .holst — JSON со слоями в PNG. */
  io.saveProject = () => {
    const d = H.doc;
    if (!d) return H.toast('Нет открытого документа');
    const data = {
      app: 'holst',
      version: 1,
      name: d.name,
      width: d.width,
      height: d.height,
      active: d.active,
      layers: d.layers.map((l) => ({
        name: l.name, visible: l.visible, opacity: l.opacity, blend: l.blend,
        data: l.canvas.toDataURL('image/png'),
      })),
    };
    io.download(new Blob([JSON.stringify(data)], { type: 'application/json' }), d.name + '.holst').then((ok) => {
      if (!ok) return;
      d.dirty = false;
      H.emit('change');
    });
  };

  io.openProject = async (file) => {
    const data = JSON.parse(await file.text());
    if (data.app !== 'holst' || !Array.isArray(data.layers)) throw new Error('это не проект Холста');
    const d = new H.Doc(data.name || baseName(file.name), data.width, data.height);
    for (const ld of data.layers) {
      const img = await loadDataUrl(ld.data);
      const l = new H.Layer(ld.name, d.width, d.height);
      l.canvas.getContext('2d').drawImage(img, 0, 0);
      l.visible = ld.visible !== false;
      l.opacity = typeof ld.opacity === 'number' ? ld.opacity : 1;
      l.blend = ld.blend || 'source-over';
      d.layers.push(l);
    }
    if (!d.layers.length) d.layers.push(new H.Layer('Слой 1', d.width, d.height));
    d.active = H.clamp(data.active | 0, 0, d.layers.length - 1);
    H.initHistory(d, 'Открытие проекта');
    H.addDoc(d);
  };

  io.exportImage = (type, quality = 0.92) => {
    const d = H.doc;
    if (!d) return H.toast('Нет открытого документа');
    const mime = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' }[type];
    const flat = H.flatten(d, type === 'jpeg' ? '#ffffff' : null);
    flat.toBlob((blob) => {
      if (!blob) return H.toast('Не удалось сохранить изображение');
      io.download(blob, `${d.name}.${type === 'jpeg' ? 'jpg' : type}`);
    }, mime, quality);
  };

  const FILTERS = {
    png: [{ name: 'Изображение PNG', extensions: ['png'] }],
    jpg: [{ name: 'Изображение JPEG', extensions: ['jpg', 'jpeg'] }],
    webp: [{ name: 'Изображение WebP', extensions: ['webp'] }],
    holst: [{ name: 'Проект Холста', extensions: ['holst'] }],
  };

  /** Сохраняет файл: в приложении — через окно «Сохранить как», в браузере — скачиванием. */
  io.download = async (blob, filename) => {
    if (window.holstNative) {
      const ext = filename.split('.').pop().toLowerCase();
      try {
        const saved = await window.holstNative.saveFile(filename, await blob.arrayBuffer(), FILTERS[ext] || []);
        if (saved) H.toast('Сохранено: ' + saved);
        return !!saved;
      } catch (err) {
        H.toast('Не удалось сохранить: ' + err.message);
        return false;
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    return true;
  };

  /* ---------- системный буфер обмена ---------- */
  io.writeClipboard = (canvas) => {
    try {
      if (!navigator.clipboard || !window.ClipboardItem) return;
      canvas.toBlob((blob) => {
        if (!blob) return;
        navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).catch(() => {});
      }, 'image/png');
    } catch (_) {
      /* системный буфер недоступен — остаётся внутренний */
    }
  };

  /** Вставка из системного буфера; если там нет картинки — из внутреннего. */
  io.pasteFromSystem = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.read) {
        const items = await navigator.clipboard.read();
        for (const it of items) {
          const type = it.types.find((t) => t.startsWith('image/'));
          if (type) {
            const c = await io.loadImage(await it.getType(type));
            if (H.clipboard && sameImage(c, H.clipboard.canvas)) return H.ops.pasteInternal();
            return H.ops.pasteCanvas(c);
          }
        }
      }
    } catch (_) {
      /* нет доступа — используем внутренний буфер */
    }
    H.ops.pasteInternal();
  };

  io.handlePasteEvent = async (e) => {
    const items = e.clipboardData ? [...e.clipboardData.items] : [];
    const it = items.find((i) => i.kind === 'file' && i.type.startsWith('image/'));
    if (it) {
      const c = await io.loadImage(it.getAsFile());
      if (H.clipboard && sameImage(c, H.clipboard.canvas)) return H.ops.pasteInternal();
      return H.ops.pasteCanvas(c);
    }
    H.ops.pasteInternal();
  };

  function sameImage(a, b) {
    return a.width === b.width && a.height === b.height;
  }
})();
