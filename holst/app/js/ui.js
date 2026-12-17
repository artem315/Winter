'use strict';
/* Холст — интерфейс: меню, панели, диалоги, клавиатура и мышь. */
(function () {
  const H = window.H;
  const ui = (H.ui = {});
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') e.className = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k !== null && k !== undefined) e.append(k);
    return e;
  };
  ui.el = el;

  /* ---------- уведомления ---------- */
  let toastTimer = 0;
  H.toast = (msg) => {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  };

  /* ---------- диалоги ---------- */
  ui.dialog = (cfg) => {
    const back = el('div', { class: 'modal-back' });
    const form = el('form', { class: 'modal', autocomplete: 'off' });
    const inputs = {};
    const read = () => {
      const v = {};
      for (const f of cfg.fields || []) {
        const inp = inputs[f.id];
        if (!inp) continue;
        if (f.type === 'check') v[f.id] = inp.checked;
        else if (f.type === 'range' || f.type === 'number') v[f.id] = parseFloat(inp.value) || 0;
        else v[f.id] = inp.value;
      }
      return v;
    };
    const api = {
      set(id, value) {
        const f = cfg.fields.find((x) => x.id === id), inp = inputs[id];
        if (!inp) return;
        if (f.type === 'check') inp.checked = value;
        else inp.value = value;
        if (inp._num) inp._num.value = value;
      },
      values: read,
    };
    const changed = (id) => cfg.onInput && cfg.onInput(read(), id, api);

    form.append(el('h3', {}, cfg.title));
    if (cfg.text) form.append(el('div', { class: 'modal-text', html: cfg.text }));
    for (const f of cfg.fields || []) {
      let inp;
      const row = el('label', { class: 'field field-' + f.type });
      if (f.type === 'check') {
        inp = el('input', { type: 'checkbox' });
        inp.checked = !!f.value;
        row.append(inp, el('span', {}, f.label));
        inp.addEventListener('change', () => changed(f.id));
      } else {
        row.append(el('span', { class: 'field-label' }, f.label));
        if (f.type === 'range') {
          inp = el('input', { type: 'range', min: f.min, max: f.max, step: f.step || 1, value: f.value });
          const num = el('input', { type: 'number', class: 'num', min: f.min, max: f.max, step: f.step || 1, value: f.value });
          inp._num = num;
          inp.addEventListener('input', () => {
            num.value = inp.value;
            changed(f.id);
          });
          num.addEventListener('input', () => {
            inp.value = num.value;
            changed(f.id);
          });
          row.append(inp, num, f.unit ? el('span', { class: 'unit' }, f.unit.trim()) : null);
        } else if (f.type === 'select') {
          inp = el('select', {}, f.options.map(([v, t]) => el('option', { value: v }, t)));
          inp.value = f.value;
          inp.addEventListener('change', () => changed(f.id));
          row.append(inp);
        } else if (f.type === 'textarea') {
          inp = el('textarea', { rows: f.rows || 4 });
          inp.value = f.value || '';
          inp.addEventListener('input', () => changed(f.id));
          row.append(inp);
        } else {
          inp = el('input', { type: f.type, min: f.min, max: f.max, step: f.step, value: f.value });
          inp.addEventListener('input', () => changed(f.id));
          row.append(inp, f.unit ? el('span', { class: 'unit' }, f.unit) : null);
        }
      }
      inputs[f.id] = inp;
      form.append(row);
    }
    const close = () => {
      back.remove();
      document.removeEventListener('keydown', onKey, true);
    };
    const cancel = () => {
      close();
      cfg.onCancel && cfg.onCancel();
    };
    const ok = () => {
      const v = read();
      if (cfg.validate) {
        const err = cfg.validate(v);
        if (err) return H.toast(err);
      }
      close();
      cfg.onOk && cfg.onOk(v);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cancel();
      }
    };
    const btns = el('div', { class: 'modal-buttons' });
    if (!cfg.noCancel) btns.append(el('button', { type: 'button', class: 'btn', onclick: cancel }, cfg.cancelText || 'Отмена'));
    btns.append(el('button', { type: 'submit', class: 'btn primary' }, cfg.okText || 'OK'));
    form.append(btns);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      ok();
    });
    form.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.tagName === 'TEXTAREA' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        ok();
      }
    });
    back.append(form);
    back.addEventListener('pointerdown', (e) => {
      if (e.target === back) cancel();
    });
    document.addEventListener('keydown', onKey, true);
    $('#modal-root').append(back);
    const first = form.querySelector('textarea, input:not([type=range]):not([type=checkbox]), select');
    if (first) {
      first.focus();
      if (first.select) first.select();
    }
    cfg.onOpen && cfg.onOpen(read(), api);
    return { close, api };
  };
  ui.isModalOpen = () => !!$('#modal-root').firstChild;

  const PRESETS = [
    ['custom', 'Свой размер'],
    ['1920x1080', 'Full HD — 1920 × 1080'],
    ['1280x720', 'HD — 1280 × 720'],
    ['1080x1080', 'Квадрат — 1080 × 1080'],
    ['1080x1920', 'Сторис — 1080 × 1920'],
    ['2480x3508', 'A4, 300 dpi — 2480 × 3508'],
    ['800x600', '800 × 600'],
    ['512x512', 'Иконка — 512 × 512'],
    ['64x64', 'Пиксель-арт — 64 × 64'],
  ];
  let docCounter = 1;
  ui.newDocDialog = () => {
    ui.dialog({
      title: 'Новый документ',
      okText: 'Создать',
      fields: [
        { id: 'name', label: 'Имя', type: 'text', value: 'Без названия ' + docCounter },
        { id: 'preset', label: 'Шаблон', type: 'select', options: PRESETS, value: '1920x1080' },
        { id: 'width', label: 'Ширина', type: 'number', min: 1, max: 16000, value: 1920, unit: 'px' },
        { id: 'height', label: 'Высота', type: 'number', min: 1, max: 16000, value: 1080, unit: 'px' },
        { id: 'bg', label: 'Фон', type: 'select', value: 'white', options: [['white', 'Белый'], ['transparent', 'Прозрачный'], ['bgcolor', 'Фоновый цвет'], ['black', 'Чёрный']] },
      ],
      onInput(v, id, api) {
        if (id === 'preset' && v.preset !== 'custom') {
          const [w, h] = v.preset.split('x');
          api.set('width', w);
          api.set('height', h);
        } else if (id === 'width' || id === 'height') api.set('preset', 'custom');
      },
      validate: (v) => (v.width < 1 || v.height < 1 || v.width > 16000 || v.height > 16000 ? 'Размер должен быть от 1 до 16000 пикселей' : null),
      onOk(v) {
        docCounter++;
        const bg = { white: '#ffffff', black: '#000000', transparent: 'transparent', bgcolor: H.bg }[v.bg];
        H.newDoc(v.name.trim() || 'Без названия', Math.round(v.width), Math.round(v.height), bg);
      },
    });
  };

  ui.imageSizeDialog = () => {
    const d = H.doc;
    if (!d) return;
    const ratio = d.width / d.height;
    ui.dialog({
      title: 'Размер изображения',
      fields: [
        { id: 'width', label: 'Ширина', type: 'number', min: 1, max: 16000, value: d.width, unit: 'px' },
        { id: 'height', label: 'Высота', type: 'number', min: 1, max: 16000, value: d.height, unit: 'px' },
        { id: 'keep', label: 'Сохранять пропорции', type: 'check', value: true },
      ],
      onInput(v, id, api) {
        if (!v.keep) return;
        if (id === 'width') api.set('height', Math.max(1, Math.round(v.width / ratio)));
        if (id === 'height') api.set('width', Math.max(1, Math.round(v.height * ratio)));
      },
      validate: (v) => (v.width < 1 || v.height < 1 || v.width > 16000 || v.height > 16000 ? 'Размер должен быть от 1 до 16000 пикселей' : null),
      onOk: (v) => H.ops.imageSize(Math.round(v.width), Math.round(v.height)),
    });
  };

  ui.canvasSizeDialog = () => {
    const d = H.doc;
    if (!d) return;
    ui.dialog({
      title: 'Размер холста',
      fields: [
        { id: 'width', label: 'Ширина', type: 'number', min: 1, max: 16000, value: d.width, unit: 'px' },
        { id: 'height', label: 'Высота', type: 'number', min: 1, max: 16000, value: d.height, unit: 'px' },
        {
          id: 'anchor', label: 'Привязка', type: 'select', value: '0.5,0.5',
          options: [
            ['0,0', 'Слева сверху'], ['0.5,0', 'Сверху'], ['1,0', 'Справа сверху'],
            ['0,0.5', 'Слева'], ['0.5,0.5', 'По центру'], ['1,0.5', 'Справа'],
            ['0,1', 'Слева снизу'], ['0.5,1', 'Снизу'], ['1,1', 'Справа снизу'],
          ],
        },
      ],
      validate: (v) => (v.width < 1 || v.height < 1 || v.width > 16000 || v.height > 16000 ? 'Размер должен быть от 1 до 16000 пикселей' : null),
      onOk(v) {
        const [ax, ay] = v.anchor.split(',').map(Number);
        H.ops.canvasSize(Math.round(v.width), Math.round(v.height), ax, ay);
      },
    });
  };

  ui.exportDialog = (type) => {
    if (!H.doc) return H.toast('Нет открытого документа');
    ui.dialog({
      title: type === 'jpeg' ? 'Экспорт JPEG' : 'Экспорт WebP',
      okText: 'Сохранить',
      fields: [{ id: 'q', label: 'Качество', type: 'range', min: 1, max: 100, value: 90, unit: '%' }],
      text: type === 'jpeg' ? 'JPEG не хранит прозрачность — прозрачные места станут белыми.' : '',
      onOk: (v) => H.io.exportImage(type, v.q / 100),
    });
  };

  const FONTS = ['Arial', 'Verdana', 'Tahoma', 'Trebuchet MS', 'Georgia', 'Times New Roman', 'Courier New', 'Impact', 'Comic Sans MS', 'Segoe UI', 'system-ui'];
  ui.textDialog = (p) => {
    const prev = ui._textPrefs || { font: 'Arial', size: 48, bold: false, italic: false, align: 'left', lineHeight: 1.2 };
    ui.dialog({
      title: 'Текст',
      okText: 'Добавить',
      fields: [
        { id: 'text', label: 'Надпись', type: 'textarea', value: '', rows: 3 },
        { id: 'font', label: 'Шрифт', type: 'select', value: prev.font, options: FONTS.map((f) => [f, f]) },
        { id: 'size', label: 'Кегль', type: 'number', min: 4, max: 2000, value: prev.size, unit: 'px' },
        { id: 'align', label: 'Выравнивание', type: 'select', value: prev.align, options: [['left', 'По левому краю'], ['center', 'По центру'], ['right', 'По правому краю']] },
        { id: 'bold', label: 'Жирный', type: 'check', value: prev.bold },
        { id: 'italic', label: 'Курсив', type: 'check', value: prev.italic },
      ],
      text: 'Цвет — основной цвет палитры. Ctrl+Enter — добавить.',
      validate: (v) => (!v.text.trim() ? 'Введите текст' : null),
      onOk(v) {
        ui._textPrefs = { font: v.font, size: v.size, bold: v.bold, italic: v.italic, align: v.align, lineHeight: 1.2 };
        H.drawText(p, { ...v, lineHeight: 1.2 });
      },
    });
  };

  ui.layerPropsDialog = () => {
    const d = H.doc;
    if (!d) return;
    const l = d.layer;
    ui.dialog({
      title: 'Свойства слоя',
      fields: [
        { id: 'name', label: 'Имя', type: 'text', value: l.name },
        { id: 'opacity', label: 'Непрозрачность', type: 'range', min: 0, max: 100, value: Math.round(l.opacity * 100), unit: '%' },
        { id: 'blend', label: 'Режим наложения', type: 'select', value: l.blend, options: BLENDS },
      ],
      onOk(v) {
        l.name = v.name.trim() || l.name;
        l.opacity = v.opacity / 100;
        l.blend = v.blend;
        H.commit('Свойства слоя');
      },
    });
  };

  const KEYS_HELP = [
    ['Инструменты', [['V', 'Перемещение'], ['M / O / L', 'Выделение: прямоугольник / овал / лассо'], ['C', 'Кадрирование'], ['I', 'Пипетка'], ['B / N / E', 'Кисть / Карандаш / Ластик'], ['G / Q', 'Заливка / Градиент'], ['T / U', 'Текст / Фигуры'], ['H / Z', 'Рука / Масштаб'], ['Пробел', 'Временно — рука']]],
    ['Кисть и цвет', [['[ ]', 'Размер кисти'], ['Shift+[ ]', 'Жёсткость'], ['1…0', 'Непрозрачность 10…100%'], ['X', 'Поменять цвета'], ['D', 'Цвета по умолчанию'], ['Alt+щелчок', 'Пипетка в кисти и заливке']]],
    ['Документ', [['Ctrl+N / O / S', 'Создать / Открыть / Сохранить проект'], ['Ctrl+Shift+S', 'Экспорт PNG'], ['Ctrl+Z, Ctrl+Shift+Z', 'Отменить, повторить'], ['Ctrl+A / D', 'Выделить всё / снять'], ['Ctrl+C / X / V', 'Копировать / вырезать / вставить'], ['Ctrl+J / E', 'Дублировать слой / объединить с нижним'], ['Ctrl+0 / 1', 'По размеру окна / 100%'], ['Ctrl+колесо', 'Масштаб']]],
  ];
  ui.helpDialog = () => {
    const html = KEYS_HELP.map(([h, rows]) => `<h4>${h}</h4><table>${rows.map(([k, t]) => `<tr><td><kbd>${k}</kbd></td><td>${t}</td></tr>`).join('')}</table>`).join('');
    ui.dialog({ title: 'Горячие клавиши', text: `<div class="keys-help">${html}</div>`, fields: [], noCancel: true, okText: 'Закрыть' });
  };
  ui.aboutDialog = () => {
    ui.dialog({
      title: 'О программе',
      text: '<div class="about"><img src="icon.svg" alt="" width="64" height="64"><div><b>Холст 1.0</b><br>Растровый графический редактор со слоями, кистями, выделениями и фильтрами.<br><br>Весь код написан с нуля для этого проекта; сторонние библиотеки в редакторе не используются.</div></div>',
      fields: [], noCancel: true, okText: 'Закрыть',
    });
  };

  /* ---------- меню ---------- */
  const F = () => H.filterMenu;
  const MENUS = [
    ['Файл', [
      ['Создать…', 'Ctrl+N', () => ui.newDocDialog()],
      ['Открыть…', 'Ctrl+O', () => $('#file-input').click()],
      ['Поместить как слой…', 'Ctrl+Shift+P', () => (H.doc ? $('#place-input').click() : H.toast('Сначала откройте документ'))],
      '-',
      ['Сохранить проект (.holst)', 'Ctrl+S', () => H.io.saveProject()],
      ['Экспорт PNG', 'Ctrl+Shift+S', () => H.io.exportImage('png')],
      ['Экспорт JPEG…', '', () => ui.exportDialog('jpeg')],
      ['Экспорт WebP…', '', () => ui.exportDialog('webp')],
      '-',
      ['Закрыть документ', 'Ctrl+W', () => H.closeDoc()],
    ]],
    ['Правка', [
      ['Отменить', 'Ctrl+Z', () => H.ops.undo()],
      ['Повторить', 'Ctrl+Shift+Z', () => H.ops.redo()],
      ['Повторить', 'Ctrl+Y', () => H.ops.redo(), true],
      '-',
      ['Вырезать', 'Ctrl+X', () => H.ops.cut()],
      ['Копировать', 'Ctrl+C', () => H.ops.copy(false)],
      ['Копировать совмещённые', 'Ctrl+Shift+C', () => H.ops.copy(true)],
      ['Вставить', 'Ctrl+V', () => H.io.pasteFromSystem()],
      '-',
      ['Залить основным цветом', 'Alt+Backspace', () => H.ops.fillWith(H.fg, 'Заливка основным')],
      ['Залить фоновым цветом', 'Ctrl+Backspace', () => H.ops.fillWith(H.bg, 'Заливка фоновым')],
      ['Очистить', 'Delete', () => H.ops.clear()],
      ['Очистить', 'Backspace', () => H.ops.clear(), true],
    ]],
    ['Изображение', [
      ['Размер изображения…', 'Ctrl+Alt+I', () => ui.imageSizeDialog()],
      ['Размер холста…', 'Ctrl+Alt+C', () => ui.canvasSizeDialog()],
      '-',
      ['Повернуть на 90° по часовой', '', () => H.ops.rotate(90)],
      ['Повернуть на 90° против часовой', '', () => H.ops.rotate(-90)],
      ['Повернуть на 180°', '', () => H.ops.rotate(180)],
      ['Отразить по горизонтали', '', () => H.ops.flipImage(true)],
      ['Отразить по вертикали', '', () => H.ops.flipImage(false)],
      '-',
      ['Кадрировать по выделению', '', () => H.ops.cropToSelection()],
      ['Обрезать прозрачные края', '', () => H.ops.trim()],
      ['Свести слои', '', () => H.ops.flattenImage()],
    ]],
    ['Слои', [
      ['Новый слой', 'Ctrl+Shift+N', () => H.ops.newLayer()],
      ['Дублировать слой', 'Ctrl+J', () => H.ops.duplicateLayer()],
      ['Удалить слой', '', () => H.ops.deleteLayer()],
      ['Свойства слоя…', '', () => ui.layerPropsDialog()],
      '-',
      ['Объединить с нижним', 'Ctrl+E', () => H.ops.mergeDown()],
      ['Переместить выше', 'Ctrl+]', () => H.ops.moveLayer(1)],
      ['Переместить ниже', 'Ctrl+[', () => H.ops.moveLayer(-1)],
      '-',
      ['Отразить слой по горизонтали', '', () => H.ops.flipLayer(true)],
      ['Отразить слой по вертикали', '', () => H.ops.flipLayer(false)],
    ]],
    ['Выделение', [
      ['Выделить всё', 'Ctrl+A', () => H.ops.selectAll()],
      ['Снять выделение', 'Ctrl+D', () => H.ops.deselect()],
    ]],
    ['Коррекция', [
      ['Яркость/Контраст…', 'Ctrl+M', () => F().brightnessContrast()],
      ['Цветовой тон/Насыщенность…', 'Ctrl+U', () => F().hueSat()],
      ['Автоконтраст', 'Ctrl+Shift+L', () => F().autoContrast()],
      '-',
      ['Инверсия', 'Ctrl+I', () => F().invert()],
      ['Обесцветить', 'Ctrl+Shift+U', () => F().desaturate()],
      ['Сепия', '', () => F().sepia()],
      ['Порог…', '', () => F().threshold()],
      ['Постеризация…', '', () => F().posterize()],
    ]],
    ['Фильтры', [
      ['Размытие по Гауссу…', '', () => F().blur()],
      ['Резкость…', '', () => F().sharpen()],
      ['Шум…', '', () => F().noise()],
      ['Пикселизация…', '', () => F().pixelate()],
      ['Виньетка…', '', () => F().vignette()],
    ]],
    ['Просмотр', [
      ['Увеличить', 'Ctrl++', () => H.doc && H.zoomStep(1)],
      ['Уменьшить', 'Ctrl+-', () => H.doc && H.zoomStep(-1)],
      ['По размеру окна', 'Ctrl+0', () => H.doc && H.fitView(H.doc, true)],
      ['Реальный размер (100%)', 'Ctrl+1', () => H.doc && (H.doc.zoom = 1, H.centerView())],
    ]],
    ['Справка', [
      ['Горячие клавиши', 'F1', () => ui.helpDialog()],
      ['О программе', '', () => ui.aboutDialog()],
    ]],
  ];

  // Сочетания клавиш привязаны к физическим клавишам, поэтому работают и в русской раскладке.
  function keyFromCode(e) {
    const c = e.code || '';
    if (c.startsWith('Key')) return c.slice(3).toLowerCase();
    if (c.startsWith('Digit')) return c.slice(5);
    const map = { Equal: '=', NumpadAdd: '=', Minus: '-', NumpadSubtract: '-', BracketLeft: '[', BracketRight: ']', Numpad0: '0', Numpad1: '1' };
    if (map[c]) return map[c];
    return e.key;
  }
  const comboOf = (e) => `${e.ctrlKey || e.metaKey ? 'c' : ''}${e.shiftKey ? 's' : ''}${e.altKey ? 'a' : ''}:${keyFromCode(e)}`;
  function parseShortcut(s) {
    let key = s.endsWith('++') ? '=' : s.split('+').pop();
    const mods = s.split('+');
    key = key.length === 1 ? key.toLowerCase() : key;
    if (key === '-') key = '-';
    return `${mods.includes('Ctrl') ? 'c' : ''}${mods.includes('Shift') ? 's' : ''}${mods.includes('Alt') ? 'a' : ''}:${key}`;
  }
  const shortcuts = {};

  let openMenu = null;
  function buildMenus() {
    const nav = $('#menus');
    for (const [title, items] of MENUS) {
      const drop = el('div', { class: 'dropdown' });
      for (const it of items) {
        if (it === '-') {
          drop.append(el('div', { class: 'sep' }));
          continue;
        }
        const [label, sc, fn, hidden] = it;
        if (sc) shortcuts[parseShortcut(sc)] = fn;
        if (hidden) continue;
        drop.append(
          el('button', { class: 'menu-item', type: 'button', onclick: () => { closeMenus(); fn(); } },
            el('span', {}, label), el('span', { class: 'sc' }, sc))
        );
      }
      const top = el('button', { class: 'menu-top', type: 'button' }, title);
      const wrap = el('div', { class: 'menu' }, top, drop);
      top.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (openMenu === wrap) closeMenus();
        else {
          closeMenus();
          wrap.classList.add('open');
          openMenu = wrap;
        }
      });
      top.addEventListener('pointerenter', () => {
        if (openMenu && openMenu !== wrap) {
          closeMenus();
          wrap.classList.add('open');
          openMenu = wrap;
        }
      });
      nav.append(wrap);
    }
    document.addEventListener('pointerdown', (e) => {
      if (openMenu && !openMenu.contains(e.target)) closeMenus();
    });
  }
  function closeMenus() {
    if (openMenu) openMenu.classList.remove('open');
    openMenu = null;
  }

  /* ---------- панель инструментов ---------- */
  function buildToolbar() {
    const box = $('#tools');
    for (const t of H.toolOrder) {
      const b = el('button', { class: 'tool', type: 'button', title: `${t.name} (${t.key.toUpperCase()})`, 'data-tool': t.id, html: H.icon(t.icon) });
      b.addEventListener('click', () => H.setTool(t.id));
      box.append(b);
    }
  }
  function syncToolbar() {
    document.querySelectorAll('.tool').forEach((b) => b.classList.toggle('active', b.dataset.tool === H.tool.id));
    updateCursor();
  }
  function updateCursor() {
    const t = H.currentTool();
    let c = t.cursor || 'default';
    if (c === 'zoom-in' && H.keys.alt) c = 'zoom-out';
    H.viewCanvas.style.cursor = c;
  }

  /* ---------- панель параметров ---------- */
  const OPTS = {
    size: { label: 'Размер', type: 'range', min: 1, max: 500, unit: 'px' },
    hardness: { label: 'Жёсткость', type: 'range', min: 0, max: 100, scale: 100, unit: '%' },
    opacity: { label: 'Непрозр.', type: 'range', min: 1, max: 100, scale: 100, unit: '%' },
    pencilSize: { label: 'Размер', type: 'range', min: 1, max: 64, unit: 'px' },
    tolerance: { label: 'Допуск', type: 'range', min: 0, max: 255 },
    contiguous: { label: 'Смежные', type: 'check' },
    sampleAll: { label: 'Все слои', type: 'check' },
    gradType: { label: 'Тип', type: 'select', options: [['linear', 'Линейный'], ['radial', 'Радиальный']] },
    gradMode: { label: 'Цвета', type: 'select', options: [['fg-bg', 'Основной → фоновый'], ['fg-tr', 'Основной → прозрачный']] },
    shape: { label: 'Фигура', type: 'select', options: [['rect', 'Прямоугольник'], ['round', 'Скруглённый'], ['ellipse', 'Эллипс'], ['line', 'Линия']] },
    shapeFill: { label: 'Заливка', type: 'check' },
    shapeStroke: { label: 'Обводка', type: 'check' },
    strokeWidth: { label: 'Толщина', type: 'range', min: 1, max: 100, unit: 'px' },
    shapeNewLayer: { label: 'Новый слой', type: 'check' },
  };
  const optInputs = {};
  function buildOptions() {
    const t = H.tool;
    $('#tool-name').innerHTML = H.icon(t.icon) + `<span>${t.name}</span>`;
    const box = $('#tool-options');
    box.innerHTML = '';
    for (const k in optInputs) delete optInputs[k];
    for (const id of t.options || []) {
      const o = OPTS[id];
      const scale = o.scale || 1;
      const wrap = el('label', { class: 'opt opt-' + o.type });
      if (o.type === 'check') {
        const inp = el('input', { type: 'checkbox' });
        inp.checked = !!H.opts[id];
        inp.addEventListener('change', () => setOpt(id, inp.checked));
        wrap.append(inp, el('span', {}, o.label));
        optInputs[id] = { set: (v) => (inp.checked = v) };
      } else if (o.type === 'select') {
        const inp = el('select', {}, o.options.map(([v, l]) => el('option', { value: v }, l)));
        inp.value = H.opts[id];
        inp.addEventListener('change', () => setOpt(id, inp.value));
        wrap.append(el('span', {}, o.label), inp);
        optInputs[id] = { set: (v) => (inp.value = v) };
      } else {
        const v = Math.round(H.opts[id] * scale);
        const range = el('input', { type: 'range', min: o.min, max: o.max, value: v });
        const num = el('input', { type: 'number', class: 'num', min: o.min, max: o.max, value: v });
        range.addEventListener('input', () => {
          num.value = range.value;
          setOpt(id, range.value / scale);
        });
        num.addEventListener('input', () => {
          const n = H.clamp(parseFloat(num.value) || o.min, o.min, o.max);
          range.value = n;
          setOpt(id, n / scale);
        });
        wrap.append(el('span', {}, o.label), range, num, o.unit ? el('span', { class: 'unit' }, o.unit) : null);
        optInputs[id] = {
          set: (val) => {
            range.value = Math.round(val * scale);
            num.value = Math.round(val * scale);
          },
        };
      }
      box.append(wrap);
    }
    if (t.id === 'crop' && t.rect) {
      box.append(
        el('button', { class: 'btn primary small', type: 'button', onclick: () => t.apply() }, 'Применить'),
        el('button', { class: 'btn small', type: 'button', onclick: () => t.cancel() }, 'Отмена')
      );
    }
    if (t.hint) box.append(el('span', { class: 'hint' }, t.hint));
  }
  function setOpt(id, v) {
    H.opts[id] = v;
    if (optInputs[id]) optInputs[id].set(v);
    saveSettings();
    H.requestRender(false);
  }
  H.setOpt = setOpt;

  /* ---------- цвет ---------- */
  let hsv = { h: 0, s: 0, v: 0 };
  function rgbToHsv(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let h = 0;
    if (d) {
      if (mx === r) h = ((g - b) / d) % 6;
      else if (mx === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    return { h, s: mx ? d / mx : 0, v: mx };
  }
  function hsvToHex({ h, s, v }) {
    const f = (n) => {
      const k = (n + h / 60) % 6;
      return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
    };
    return H.rgbToHex(f(5) * 255, f(3) * 255, f(1) * 255);
  }
  H.setColor = (which, hex, fromPicker) => {
    H[which] = hex.toLowerCase();
    if (which === 'fg' && !fromPicker) {
      const { r, g, b } = H.hexToRgb(hex);
      const n = rgbToHsv(r, g, b);
      if (n.s === 0) n.h = hsv.h;
      if (n.v === 0) n.s = hsv.s;
      hsv = n;
    }
    syncColors();
    saveSettings();
  };
  function drawPicker() {
    const sv = $('#sv'), hue = $('#hue');
    const c = sv.getContext('2d'), w = sv.width, h = sv.height;
    c.fillStyle = `hsl(${hsv.h},100%,50%)`;
    c.fillRect(0, 0, w, h);
    let g = c.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, '#fff');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, '#000');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    const mx = hsv.s * w, my = (1 - hsv.v) * h;
    c.lineWidth = 2;
    c.strokeStyle = hsv.v > 0.5 && hsv.s < 0.5 ? '#000' : '#fff';
    c.beginPath();
    c.arc(mx, my, 6, 0, Math.PI * 2);
    c.stroke();

    const hc = hue.getContext('2d');
    g = hc.createLinearGradient(0, 0, hue.width, 0);
    for (let i = 0; i <= 6; i++) g.addColorStop(i / 6, `hsl(${i * 60},100%,50%)`);
    hc.fillStyle = g;
    hc.fillRect(0, 0, hue.width, hue.height);
    const hx = (hsv.h / 360) * hue.width;
    hc.fillStyle = '#fff';
    hc.strokeStyle = '#000';
    hc.lineWidth = 1;
    hc.fillRect(hx - 2, 0, 4, hue.height);
    hc.strokeRect(hx - 2.5, 0.5, 5, hue.height - 1);
  }
  function syncColors() {
    document.querySelectorAll('.sw-fg').forEach((e) => (e.style.background = H.fg));
    document.querySelectorAll('.sw-bg').forEach((e) => (e.style.background = H.bg));
    const hex = $('#hex');
    if (document.activeElement !== hex) hex.value = H.fg.replace('#', '').toUpperCase();
    const { r, g, b } = H.hexToRgb(H.fg);
    $('#rgb-info').textContent = `R ${r}  G ${g}  B ${b}`;
    drawPicker();
    H.requestRender(false);
  }
  function dragOn(canvas, fn) {
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      fn(e);
      const mv = (ev) => fn(ev);
      const up = () => {
        canvas.removeEventListener('pointermove', mv);
        canvas.removeEventListener('pointerup', up);
      };
      canvas.addEventListener('pointermove', mv);
      canvas.addEventListener('pointerup', up);
    });
  }
  const SWATCHES = ['#000000', '#3a3a3a', '#7a7a7a', '#b5b5b5', '#ffffff', '#e53935', '#fb8c00', '#fdd835', '#7cb342', '#26a69a',
    '#1e88e5', '#3949ab', '#8e24aa', '#d81b60', '#6d4c41', '#ffcdd2', '#ffe0b2', '#fff9c4', '#dcedc8', '#b2dfdb', '#bbdefb', '#c5cae9', '#e1bee7', '#f8bbd0'];
  function buildColor() {
    dragOn($('#sv'), (e) => {
      const r = $('#sv').getBoundingClientRect();
      hsv.s = H.clamp((e.clientX - r.left) / r.width, 0, 1);
      hsv.v = 1 - H.clamp((e.clientY - r.top) / r.height, 0, 1);
      H.setColor('fg', hsvToHex(hsv), true);
    });
    dragOn($('#hue'), (e) => {
      const r = $('#hue').getBoundingClientRect();
      hsv.h = H.clamp((e.clientX - r.left) / r.width, 0, 1) * 359.9;
      H.setColor('fg', hsvToHex(hsv), true);
    });
    $('#hex').addEventListener('change', (e) => {
      const v = e.target.value.trim().replace('#', '');
      if (/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v)) H.setColor('fg', H.rgbToHex(...Object.values(H.hexToRgb(v))));
      else syncColors();
    });
    const sw = $('#swatches');
    for (const c of SWATCHES) {
      const b = el('button', { class: 'swatch', type: 'button', title: `${c} — щелчок: основной, правая кнопка: фоновый` });
      b.style.background = c;
      b.addEventListener('click', () => H.setColor('fg', c));
      b.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        H.setColor('bg', c);
      });
      sw.append(b);
    }
    const native = $('#native-color');
    let nativeTarget = 'fg';
    document.querySelectorAll('.sw-fg, .sw-bg').forEach((s) =>
      s.addEventListener('click', () => {
        nativeTarget = s.classList.contains('sw-fg') ? 'fg' : 'bg';
        native.value = H[nativeTarget];
        native.click();
      })
    );
    native.addEventListener('input', () => H.setColor(nativeTarget, native.value));
    document.querySelectorAll('.swap-colors').forEach((b) => b.addEventListener('click', swapColors));
    document.querySelectorAll('.reset-colors').forEach((b) => b.addEventListener('click', resetColors));
  }
  function swapColors() {
    const f = H.fg;
    H.setColor('fg', H.bg);
    H.setColor('bg', f);
  }
  function resetColors() {
    H.setColor('fg', '#000000');
    H.setColor('bg', '#ffffff');
  }

  /* ---------- слои ---------- */
  const BLENDS = [
    ['source-over', 'Обычный'], ['multiply', 'Умножение'], ['screen', 'Экран'], ['overlay', 'Перекрытие'],
    ['darken', 'Замена тёмным'], ['lighten', 'Замена светлым'], ['color-dodge', 'Осветление основы'], ['color-burn', 'Затемнение основы'],
    ['hard-light', 'Жёсткий свет'], ['soft-light', 'Мягкий свет'], ['difference', 'Разница'], ['exclusion', 'Исключение'],
    ['hue', 'Цветовой тон'], ['saturation', 'Насыщенность'], ['color', 'Цветность'], ['luminosity', 'Яркость'],
  ];
  const EYE = '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M1.5 10S4.5 4.5 10 4.5 18.5 10 18.5 10 15.5 15.5 10 15.5 1.5 10 1.5 10z"/><circle cx="10" cy="10" r="2.6"/></svg>';
  function buildLayersPanel() {
    const blend = $('#layer-blend');
    BLENDS.forEach(([v, t]) => blend.append(el('option', { value: v }, t)));
    blend.addEventListener('change', () => {
      if (!H.doc) return;
      H.doc.layer.blend = blend.value;
      H.commit('Режим наложения');
    });
    const op = $('#layer-opacity'), opn = $('#layer-opacity-num');
    const liveOpacity = (v) => {
      if (!H.doc) return;
      H.doc.layer.opacity = H.clamp(v, 0, 100) / 100;
      op.value = opn.value = Math.round(H.doc.layer.opacity * 100);
      H.requestRender();
    };
    op.addEventListener('input', () => liveOpacity(+op.value));
    opn.addEventListener('input', () => liveOpacity(+opn.value));
    op.addEventListener('change', () => H.doc && H.commit('Непрозрачность слоя'));
    opn.addEventListener('change', () => H.doc && H.commit('Непрозрачность слоя'));
    const actions = {
      'layer-new': () => H.ops.newLayer(),
      'layer-dup': () => H.ops.duplicateLayer(),
      'layer-del': () => H.ops.deleteLayer(),
      'layer-up': () => H.ops.moveLayer(1),
      'layer-down': () => H.ops.moveLayer(-1),
      'layer-merge': () => H.ops.mergeDown(),
    };
    for (const [id, fn] of Object.entries(actions)) $('#' + id).addEventListener('click', fn);
  }
  function renderLayers() {
    const list = $('#layer-list');
    list.innerHTML = '';
    const d = H.doc;
    document.querySelectorAll('#panel-layers .needs-doc').forEach((e) => (e.disabled = !d));
    if (!d) return;
    const l = d.layer;
    $('#layer-blend').value = l.blend;
    $('#layer-opacity').value = $('#layer-opacity-num').value = Math.round(l.opacity * 100);
    for (let i = d.layers.length - 1; i >= 0; i--) {
      const layer = d.layers[i];
      const thumb = H.makeCanvas(44, 32);
      const tc = thumb.getContext('2d');
      const k = Math.min(44 / d.width, 32 / d.height);
      const tw = d.width * k, th = d.height * k;
      tc.drawImage(layer.canvas, (44 - tw) / 2, (32 - th) / 2, tw, th);
      thumb.className = 'thumb';
      const eye = el('button', { class: 'eye' + (layer.visible ? '' : ' off'), type: 'button', title: 'Видимость', html: EYE });
      eye.addEventListener('click', (e) => {
        e.stopPropagation();
        layer.visible = !layer.visible;
        H.commit(layer.visible ? 'Показать слой' : 'Скрыть слой');
      });
      const name = el('span', { class: 'lname', title: 'Двойной щелчок — переименовать' }, layer.name);
      const meta = el('span', { class: 'lmeta' }, (layer.opacity < 1 ? Math.round(layer.opacity * 100) + '% ' : '') + (layer.blend !== 'source-over' ? BLENDS.find((b) => b[0] === layer.blend)[1] : ''));
      const row = el('div', { class: 'layer' + (i === d.active ? ' active' : '') }, eye, thumb, el('div', { class: 'lcol' }, name, meta));
      row.addEventListener('click', () => {
        if (d.active === i) return;
        d.active = i;
        renderLayers();
      });
      name.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        const inp = el('input', { class: 'rename', value: layer.name });
        name.replaceWith(inp);
        inp.focus();
        inp.select();
        let done = false;
        const finish = (save) => {
          if (done) return;
          done = true;
          if (save && inp.value.trim() && inp.value.trim() !== layer.name) {
            layer.name = inp.value.trim();
            H.commit('Переименовать слой');
          } else renderLayers();
        };
        inp.addEventListener('keydown', (ev) => {
          ev.stopPropagation();
          if (ev.key === 'Enter') finish(true);
          if (ev.key === 'Escape') finish(false);
        });
        inp.addEventListener('blur', () => finish(true));
      });
      list.append(row);
    }
  }

  /* ---------- история ---------- */
  function renderHistory() {
    const list = $('#history-list');
    list.innerHTML = '';
    const d = H.doc;
    if (!d) return;
    d.history.forEach((h, i) => {
      const row = el('div', { class: 'hist' + (i === d.hIndex ? ' active' : '') + (i > d.hIndex ? ' future' : '') }, h.label);
      row.addEventListener('click', () => H.restore(d, i));
      list.append(row);
    });
    const act = list.querySelector('.active');
    if (act) act.scrollIntoView({ block: 'nearest' });
  }

  /* ---------- вкладки, приветствие, строка состояния ---------- */
  function renderTabs() {
    const tabs = $('#tabs');
    tabs.innerHTML = '';
    for (const d of H.docs) {
      const close = el('button', { class: 'tab-close', type: 'button', title: 'Закрыть' }, '×');
      close.addEventListener('click', (e) => {
        e.stopPropagation();
        H.closeDoc(d);
      });
      const tab = el('div', { class: 'tab' + (d === H.doc ? ' active' : ''), title: `${d.name} — ${d.width}×${d.height}` },
        el('span', {}, d.name + (d.dirty ? ' •' : '')), el('span', { class: 'tab-zoom' }, Math.round(d.zoom * 100) + '%'), close);
      tab.addEventListener('click', () => H.doc !== d && H.setDoc(d));
      tab.addEventListener('auxclick', (e) => e.button === 1 && H.closeDoc(d));
      tabs.append(tab);
    }
    $('#welcome').style.display = H.docs.length ? 'none' : '';
  }
  function renderStatus() {
    const d = H.doc;
    $('#st-zoom').value = d ? Math.round(d.zoom * 1000) / 10 : '';
    $('#st-zoom').disabled = !d;
    $('#st-size').textContent = d ? `${d.width} × ${d.height} px` : '';
    $('#st-layers').textContent = d ? `Слоёв: ${d.layers.length}` : '';
  }

  /* ---------- настройки между запусками ---------- */
  const SETTINGS_KEY = 'holst.settings.v1';
  let saveTimer = 0;
  function saveSettings() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify({ opts: H.opts, fg: H.fg, bg: H.bg, tool: H.tool.id }));
      } catch (_) { /* хранилище недоступно */ }
    }, 300);
  }
  function loadSettings() {
    try {
      const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
      if (!s) return;
      Object.assign(H.opts, s.opts || {});
      if (s.fg) H.fg = s.fg;
      if (s.bg) H.bg = s.bg;
      if (s.tool && H.toolById(s.tool)) H.tool = H.toolById(s.tool);
    } catch (_) { /* повреждённые настройки — пропускаем */ }
  }

  /* ---------- мышь и перо на холсте ---------- */
  H.keys = { alt: false, space: false };
  let pointer = null;
  function bindCanvas() {
    const cv = H.viewCanvas;
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('pointerdown', (e) => {
      if (!H.doc || pointer) return;
      closeMenus();
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
      cv.setPointerCapture(e.pointerId);
      const s = H.screenFromEvent(e);
      const p = H.toDoc(s);
      if (e.button === 1) {
        pointer = { pan: true, s, x: H.doc.panX, y: H.doc.panY, id: e.pointerId };
        return;
      }
      if (e.button !== 0) return;
      const t = H.currentTool();
      if (e.altKey && t.altPicks) {
        H.pickColor(p, false);
        pointer = { pick: true, id: e.pointerId };
        return;
      }
      pointer = { tool: t, id: e.pointerId };
      t.down && t.down(p, e, s);
      H.requestRender();
    });
    cv.addEventListener('pointermove', (e) => {
      if (!H.doc) return;
      const s = H.screenFromEvent(e);
      const p = H.toDoc(s);
      H.mouse.x = p.x;
      H.mouse.y = p.y;
      H.mouse.inside = true;
      const inDoc = p.x >= 0 && p.y >= 0 && p.x < H.doc.width && p.y < H.doc.height;
      $('#st-pos').textContent = inDoc ? `X: ${Math.floor(p.x)}  Y: ${Math.floor(p.y)}` : '';
      if (pointer && pointer.id === e.pointerId) {
        if (pointer.pan) {
          H.doc.panX = pointer.x + s.x - pointer.s.x;
          H.doc.panY = pointer.y + s.y - pointer.s.y;
        } else if (pointer.pick) H.pickColor(p, false);
        else if (pointer.tool && pointer.tool.move) {
          const evs = pointer.tool.coalesced && e.getCoalescedEvents ? e.getCoalescedEvents() : [];
          if (evs.length) for (const ce of evs) pointer.tool.move(H.toDoc(H.screenFromEvent(ce)), ce, H.screenFromEvent(ce));
          else pointer.tool.move(p, e, s);
          pointer.tool.afterMove && pointer.tool.afterMove();
        }
      }
      H.requestRender(false);
    });
    const end = (e) => {
      if (!pointer || pointer.id !== e.pointerId) return;
      const t = pointer.tool;
      pointer = null;
      if (t && t.up && H.doc) t.up(H.toDoc(H.screenFromEvent(e)), e);
      if (H.tempTool && !H.keys.space) {
        H.tempTool = null;
        updateCursor();
      }
      H.requestRender();
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    cv.addEventListener('pointerleave', () => {
      H.mouse.inside = false;
      $('#st-pos').textContent = '';
      H.requestRender(false);
    });
    cv.addEventListener(
      'wheel',
      (e) => {
        if (!H.doc) return;
        e.preventDefault();
        const s = H.screenFromEvent(e);
        if (e.ctrlKey || e.metaKey || e.altKey) {
          H.zoomTo(H.doc.zoom * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0018)), s.x, s.y);
        } else {
          const k = e.deltaMode ? 30 : 1;
          if (e.shiftKey && !e.deltaX) H.doc.panX -= e.deltaY * k;
          else {
            H.doc.panX -= e.deltaX * k;
            H.doc.panY -= e.deltaY * k;
          }
          H.requestRender(false);
        }
      },
      { passive: false }
    );
    new ResizeObserver(() => H.requestRender(false)).observe(cv.parentElement);
  }

  /* ---------- клавиатура ---------- */
  function bindKeys() {
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Alt') {
        e.preventDefault();
        H.keys.alt = true;
        updateCursor();
      }
      if (ui.isModalOpen()) return;
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable) {
        if (e.key === 'Escape') e.target.blur();
        return;
      }
      if (e.key === 'F1') {
        e.preventDefault();
        return ui.helpDialog();
      }
      const t = H.currentTool();
      if (t.onKey && !e.ctrlKey && !e.metaKey && t.onKey(e)) {
        e.preventDefault();
        return;
      }
      const combo = comboOf(e);
      if (combo === 'c:v') {
        // даём сработать системному событию paste; если его не будет — вставим сами
        ui._pasteHandled = false;
        setTimeout(() => {
          if (!ui._pasteHandled) H.io.pasteFromSystem();
        }, 120);
        return;
      }
      if (shortcuts[combo]) {
        e.preventDefault();
        closeMenus();
        shortcuts[combo]();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (!H.keys.space && !pointer) {
          H.keys.space = true;
          H.tempTool = H.toolById('hand');
          updateCursor();
        }
        return;
      }
      const k = keyFromCode(e);
      if (e.key === 'Escape') {
        closeMenus();
        if (H.doc && H.doc.selection) H.ops.deselect();
        return;
      }
      if (k === '[' || k === ']') {
        e.preventDefault();
        const dir = k === ']' ? 1 : -1;
        if (e.shiftKey) setOpt('hardness', H.clamp(Math.round((H.opts.hardness + dir * 0.1) * 10) / 10, 0, 1));
        else if (H.tool.id === 'pencil') setOpt('pencilSize', H.clamp(H.opts.pencilSize + dir, 1, 64));
        else {
          const s = H.opts.size;
          const step = s < 10 ? 1 : s < 50 ? 5 : s < 100 ? 10 : 25;
          setOpt('size', H.clamp(s + dir * step, 1, 500));
        }
        return;
      }
      if (/^[0-9]$/.test(k) && !e.shiftKey && (H.tool.options || []).includes('opacity')) {
        setOpt('opacity', k === '0' ? 1 : +k / 10);
        return;
      }
      if (k === 'x' && !e.shiftKey) return swapColors();
      if (k === 'd' && !e.shiftKey) return resetColors();
      const tool = H.toolOrder.find((tt) => tt.key === k);
      if (tool && !e.shiftKey) H.setTool(tool.id);
    });
    document.addEventListener('keyup', (e) => {
      if (e.key === 'Alt') {
        H.keys.alt = false;
        updateCursor();
      }
      if (e.code === 'Space' && H.keys.space) {
        H.keys.space = false;
        if (!pointer) {
          H.tempTool = null;
          updateCursor();
        }
      }
    });
    window.addEventListener('blur', () => {
      H.keys.alt = false;
      H.keys.space = false;
      if (!pointer) H.tempTool = null;
      updateCursor();
    });
    document.addEventListener('paste', (e) => {
      if (ui.isModalOpen()) return;
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea') return;
      e.preventDefault();
      ui._pasteHandled = true;
      H.io.handlePasteEvent(e).catch((err) => H.toast(err.message));
    });
  }

  /* ---------- перетаскивание файлов ---------- */
  function bindDrop() {
    const ws = $('#workspace');
    let depth = 0;
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', (e) => e.preventDefault());
    ws.addEventListener('dragenter', (e) => {
      e.preventDefault();
      depth++;
      ws.classList.add('drop');
    });
    ws.addEventListener('dragleave', () => {
      if (--depth <= 0) {
        depth = 0;
        ws.classList.remove('drop');
      }
    });
    ws.addEventListener('drop', (e) => {
      e.preventDefault();
      depth = 0;
      ws.classList.remove('drop');
      const files = [...e.dataTransfer.files];
      if (!files.length) return;
      if (e.shiftKey && H.doc) H.io.placeFiles(files);
      else H.io.openFiles(files);
    });
  }

  /* ---------- запуск ---------- */
  ui.init = () => {
    H.viewCanvas = $('#view');
    loadSettings();
    buildMenus();
    buildToolbar();
    buildColor();
    buildLayersPanel();
    bindCanvas();
    bindKeys();
    bindDrop();

    $('#file-input').addEventListener('change', (e) => {
      H.io.openFiles([...e.target.files]);
      e.target.value = '';
    });
    $('#place-input').addEventListener('change', (e) => {
      H.io.placeFiles([...e.target.files]);
      e.target.value = '';
    });
    $('#welcome-new').addEventListener('click', () => ui.newDocDialog());
    $('#welcome-open').addEventListener('click', () => $('#file-input').click());
    $('#st-zoom').addEventListener('change', (e) => {
      const v = parseFloat(e.target.value);
      if (H.doc && v > 0) H.zoomTo(v / 100);
    });
    $('#st-zoom').addEventListener('keydown', (e) => e.key === 'Enter' && e.target.blur());

    H.on('tool', () => {
      syncToolbar();
      buildOptions();
      saveSettings();
    });
    H.on('change', () => {
      renderLayers();
      renderHistory();
      renderTabs();
      renderStatus();
    });
    H.on('zoom', () => {
      renderStatus();
      renderTabs();
    });

    // анимация «муравьёв» выделения
    setInterval(() => {
      if (H.doc && H.doc.selection) {
        H.antOffset = (H.antOffset + 1) % 8;
        H.requestRender(false);
      }
    }, 110);

    // предупредить о несохранённых изменениях при закрытии окна
    window.addEventListener('beforeunload', (e) => {
      if (H.docs.some((d) => d.dirty)) {
        e.preventDefault();
        e.returnValue = '';
      }
    });

    H.setColor('fg', H.fg);
    H.emit('tool');
    H.emit('change');
    H.requestRender();
  };
})();
