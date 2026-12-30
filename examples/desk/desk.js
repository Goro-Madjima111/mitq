'use strict';

const $ = (selector, root = document) => root.querySelector(selector);
const all = selector => Array.from(document.querySelectorAll(selector));
const call = (name, ...args) => window.mitq.call(name, ...args);
const work = $('#work');
const panels = new Map();
const keyPrefix = 'mitq-desk:v1:';

function element(tag, className = '', text = '') {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
}
function button(style, title, action, icon) {
  const el = element('button', style);
  el.title = title;
  el.setAttribute('aria-label', title);
  if (icon) el.innerHTML = glyph(icon, 16);
  el.onclick = action;
  return el;
}
function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(keyPrefix + key)) ?? fallback;
  } catch {
    $('#saveStatus').hidden = false;
    return fallback;
  }
}
function save(key, value) {
  try {
    localStorage.setItem(keyPrefix + key, JSON.stringify(value));
    return true;
  } catch {
    $('#saveStatus').hidden = false;
    return false;
  }
}
let noticeTimeout;
function notify(message) {
  clearTimeout(noticeTimeout);
  $('#notice').textContent = message;
  $('#notice').hidden = false;
  noticeTimeout = setTimeout(() => $('#notice').hidden = true, 2800);
}
function report(error) {
  console.error(error);
  notify('Не удалось выполнить действие. Попробуйте ещё раз.');
}
// Each tool sends its next action only after MITQ returned the previous state.
function serial(handler) {
  let pending = Promise.resolve();
  return (...args) => pending = pending.then(() => handler(...args)).catch(report);
}

let stack = [], front = '';
const command = serial(async (id, action) => {
  stack = await call('windows', stack, id, action);
  front = stack.filter(row => row[1] > 0).pop()?.[0] || '';
  for (const [name, panel] of panels) {
    const {win, running} = panel;
    const z = stack.findIndex(row => row[0] === name);
    const mode = stack[z]?.[1] || 0;
    win.hidden = mode <= 0;
    win.style.zIndex = z + 1;
    win.classList.toggle('active', name === front);
    win.classList.toggle('max', Math.abs(mode) === 2);
    const max = $('.maximize', win);
    const label = Math.abs(mode) === 2 ? 'Восстановить' : 'Развернуть';
    max.title = label;
    max.setAttribute('aria-label', label);
    max.innerHTML = glyph(Math.abs(mode) === 2 ? 'restore' : 'maximize', 15);
    running.hidden = !mode;
    running.classList.toggle('active', name === front);
  }
});

function place(panel, x, y) {
  const {win, width, height} = panel;
  win.style.left = Math.max(0, Math.min(x, work.clientWidth - width)) + 'px';
  win.style.top = Math.max(0, Math.min(y, work.clientHeight - height)) + 'px';
}
function buildWindow([id, name, tint, width, height], index) {
  const open = () => {
    showPanel();
    command(id, 'open');
  };
  const launch = (style, handler, size) => {
    const btn = button(style, name, handler);
    btn.append(sprite(id, size), element('span', '', name));
    return btn;
  };
  $('#shortcuts').append(launch('shortcut', open, 58));
  $('#allapps').append(launch('', open, 28));
  const running = launch('running key', () => command(id, 'toggle'), 24);
  running.hidden = true;
  $('#running').append(running);

  const win = element('section', 'window');
  win.hidden = true;
  win.dataset.app = id;
  win.setAttribute('aria-label', name);
  win.style.setProperty('--tint', tint);
  win.style.width = width + 'px';
  win.style.height = height + 'px';
  const bar = element('div', 'titlebar');
  bar.append(sprite(id, 24), element('b', '', name), element('div', 'grip'));
  for (const [action, label] of [['minimize','Свернуть'], ['maximize','Развернуть'], ['close','Закрыть']]) {
    bar.append(button(action, label, () => command(id, action), action));
  }
  const content = element('div', 'body ' + id);
  content.append($('#' + id).content.cloneNode(true));
  win.append(bar, content);
  $('#windows').append(win);
  const panel = {win, running, width, height};
  panels.set(id, panel);
  const left = id === 'tasks' ? Math.max(innerHeight <= 590 ? 220 : 123, work.clientWidth * .40 - width)
    : (work.clientWidth - width) / 2 + (index % 3) * 36;
  const top = id === 'tasks' ? work.clientHeight * .21 : (work.clientHeight - height) / 2 + (index % 3) * 21;
  place(panel, left, top);
  win.onpointerdown = e => {
    if (front !== id && !e.target.closest('.titlebar button')) command(id, 'open');
  };
  bar.ondblclick = e => {
    if (!e.target.closest('button')) command(id, 'maximize');
  };
  bar.onpointerdown = e => {
    if (e.button || e.target.closest('button') || win.classList.contains('max')) return;
    const dx = e.clientX - win.offsetLeft, dy = e.clientY - win.offsetTop;
    bar.setPointerCapture(e.pointerId);
    bar.onpointermove = p => place(panel, p.clientX - dx, p.clientY - dy);
    bar.onlostpointercapture = () => bar.onpointermove = null;
  };
}
window.addEventListener('resize', () => {
  for (const panel of panels.values()) {
    const style = panel.win.style;
    place(panel, parseFloat(style.left), parseFloat(style.top));
  }
});

function setupTasks(initial) {
  const form = $('.tasks form'), input = $('input', form), list = $('.todo');
  $('.plant').append(sprite('flower', 62));
  $('button', form).innerHTML = glyph('plus');
  let rows = read('tasks', initial);
  function edit(label, index) {
    const field = element('input');
    field.maxLength = 100;
    field.value = label.textContent;
    field.setAttribute('aria-label', 'Текст задачи');
    label.replaceWith(field);
    field.select();
    field.onkeydown = e => {
      if (e.key === 'Escape') field.value = label.textContent;
      if (['Escape','Enter'].includes(e.key)) field.blur();
    };
    field.onblur = () => {
      field.replaceWith(label);
      if (field.value.trim()) update('edit', index, field.value.trim());
    };
  }
  function rowFor([text, checked], index) {
    const row = element('div', checked ? 'row done' : 'row');
    const toggle = () => update('toggle', index);
    const tick = button('tick', text, toggle, checked ? 'check' : null);
    tick.setAttribute('aria-pressed', String(checked));
    const label = button('label', text, toggle);
    label.textContent = text;
    row.append(tick, label, button('edit', 'Изменить', () => edit(label,index), 'edit'),
      button('remove', 'Удалить', () => update('delete', index), 'trash'));
    return row;
  }
  const update = serial(async (action, index = -1, text = '') => {
    const [next, done, progress] = await call('tasks', rows, action, index, text);
    if (action === 'add' && next.length === rows.length) return notify('В списке уже 80 задач');
    rows = next;
    if (action !== 'read') save('tasks', rows);
    $('.progress').textContent = done + ' из ' + rows.length + ' выполнено';
    $('.meter div').style.width = progress + '%';
    list.replaceChildren(...rows.map(rowFor));
    if (!rows.length) list.append(element('p', '', 'Добавьте первую задачу'));
    if (action === 'add') {
      if (input.value.trim() === text) input.value = '';
      list.scrollTop = list.scrollHeight;
    }
  });
  form.onsubmit = e => {
    e.preventDefault();
    if (input.value.trim()) update('add', -1, input.value.trim());
    input.focus();
  };
  return update('read');
}

function setupNotes(initial) {
  const title = $('.noteTitle'), body = $('.paper textarea'), select = $('.notes select');
  const add = $('.notes .add'), remove = $('.notes .remove');
  remove.innerHTML = glyph('trash');
  let [pages, index] = read('notes', [initial, 0]);
  let confirmTimeout;
  function cancelDelete() {
    clearTimeout(confirmTimeout);
    delete remove.dataset.confirm;
  }
  const count = () => $('.count').textContent = body.value.length + ' / ' + body.maxLength;
  const persist = () => {
    $('.save').textContent = save('notes', [pages, index]) ? 'Сохранено' : 'Без сохранения';
  };
  function render() {
    cancelDelete();
    select.replaceChildren(...pages.map(([name], i) => new Option(name || 'Без названия', i)));
    select.selectedIndex = index;
    [title.value, body.value] = pages[index];
    add.disabled = pages.length >= 8;
    count();
  }
  const update = serial(async (action, target, name = '', text = '') => {
    [pages, index] = await call('notebook', pages, action, target, name, text);
    persist();
    if (action === 'save') select.options[index].textContent = name || 'Без названия';
    else render();
  });
  title.oninput = body.oninput = () => {
    cancelDelete();
    count();
    $('.save').textContent = 'Сохранение…';
    update('save', index, title.value, body.value);
  };
  select.onchange = () => update('read', select.selectedIndex);
  add.onclick = async () => { await update('new', index); title.focus(); };
  remove.onclick = () => {
    if (title.value || body.value) {
      if (remove.dataset.confirm !== 'yes') {
        remove.dataset.confirm = 'yes';
        notify('Нажмите корзину ещё раз, чтобы удалить заметку');
        confirmTimeout = setTimeout(cancelDelete, 2400);
        return;
      }
    }
    cancelDelete();
    update('delete', index);
  };
  render();
}

function setupCalc() {
  const display = $('.lcd output'), hint = $('.lcd small');
  let value = '0', left = null, op = '', replace = false;
  const format = n => String(n).replace('.', ',');
  async function apply(operator) {
    const [ok, result] = await call('calculate', left ?? 0, operator, Number(value));
    if (!ok || !Number.isFinite(result)) {
      hint.textContent = ok ? 'Слишком большое число' : result;
      left = null;
      op = '';
      value = '0';
      replace = true;
      return false;
    }
    value = String(Number(result.toPrecision(12)));
    replace = true;
    return true;
  }
  async function handle(key) {
    if (key === 'AC') {
      left = null;
      op = '';
      value = '0';
      replace = false;
      hint.textContent = '';
    } else if (/^[0-9,]$/.test(key)) {
      if (replace) value = '0';
      replace = false;
      if (!op) hint.textContent = '';
      if (key === ',') {
        if (!value.includes('.')) value += '.';
      } else if (value.length < 13) value = value === '0' ? key : value + key;
    } else if (key === 'del') {
      value = replace || value.includes('e') ? '0' : value.slice(0,-1) || '0';
      if (value === '-') value = '0';
      replace = false;
      if (!op) hint.textContent = '';
    } else if (key === '±' || key === '%') {
      if (await apply(key)) replace = value.includes('e');
    } else {
      if (op && (!replace || key === '=')) {
        hint.textContent = format(left) + ' ' + op + ' ' + format(value) + ' =';
        if (!(await apply(op))) return;
      }
      if (key === '=') {
        op = '';
        left = null;
      } else {
        left = Number(value);
        op = key;
        hint.textContent = format(left) + ' ' + op;
      }
      replace = true;
    }
  }
  const press = serial(async key => {
    await handle(key);
    display.textContent = format(value);
    display.style.fontSize = (value.length > 12 ? 20 : value.length > 9 ? 26 : 35) + 'px';
  });
  const keys = 'AC ± % ÷ 7 8 9 × 4 5 6 − 1 2 3 + 0 , del ='.split(' ');
  for (const key of keys) {
    const btn = button('key' + ('±%÷×−+'.includes(key) ? ' op' : ''),
      key === 'del' ? 'Стереть' : key, () => press(key), key === 'del' ? 'del' : null);
    if (key !== 'del') btn.textContent = key;
    $('.numpad').append(btn);
  }
  document.addEventListener('keydown', e => {
    if (front !== 'calc' || e.altKey || e.ctrlKey || e.metaKey || !$('#menu').hidden || !$('#cal').hidden) return;
    const key = ({Enter:'=', Backspace:'del', Delete:'AC', Escape:'AC', '.':',', '*':'×', '/':'÷', '-':'−'})[e.key] || e.key;
    if (keys.includes(key)) {
      e.preventDefault();
      press(key);
    }
  });
}

const pad = n => String(n).padStart(2, '0');
function setupTimer(minutes) {
  let mode = 0, state = [minutes[0] * 60, 0];
  const tabs = all('.tabs button'), go = $('.go');
  const update = serial(async (action, nextMode) => {
    if (nextMode !== undefined) mode = nextMode;
    const duration = minutes[mode] * 60;
    state = await call('timer', state, action, Math.floor(Date.now()/1000), duration);
    const [seconds, end] = state;
    tabs.forEach((tab,i) => tab.classList.toggle('selected', i === mode));
    $('.timerface').style.setProperty('--angle', 360 * seconds / duration + 'deg');
    $('.timerface output').textContent = pad(Math.floor(seconds / 60)) + ':' + pad(seconds % 60);
    $('.timerface small').textContent = !seconds ? 'Готово' : tabs[mode].textContent;
    go.innerHTML = glyph(end ? 'pause' : 'play', 15);
    go.append(end ? 'Пауза' : seconds && seconds < duration ? 'Продолжить' : 'Старт');
  });
  tabs.forEach((tab,i) => tab.onclick = () => update('reset', i));
  go.onclick = () => update('toggle');
  $('.reset').innerHTML = glyph('reset');
  $('.reset').onclick = () => update('reset');
  panels.get('focus').win.querySelector('.close').addEventListener('click', () => update('reset'));
  setInterval(() => { if (state[1]) update('tick'); }, 1000);
  return update('reset');
}

function setupPaint() {
  const canvas = $('.sheet canvas'), ctx = canvas.getContext('2d');
  const colors = ['#322642','#7d649b','#577cf4','#71cef7','#349a7f','#91d36f',
    '#ffce56','#ff874f','#e74768','#ffa1cd','#a46148','#ffffff'];
  const pen = $('.pen'), erase = $('.eraser'), undo = $('.undo'), redo = $('.redo');
  const past = [], future = [];
  let paper = read('pixels', Array(640).fill(11)), color = 0, erasing = false, last;
  const render = () => {
    paper.forEach((value, i) => {
      ctx.fillStyle = colors[value];
      ctx.fillRect(i % 32, Math.floor(i / 32), 1, 1);
    });
    undo.disabled = !past.length;
    redo.disabled = !future.length;
  };
  const persist = () => $('.paintStatus').textContent = save('pixels', paper) ? 'Сохранено' : 'Без сохранения';
  function checkpoint() {
    if (past.length >= 50) past.shift();
    past.push(paper.slice());
    future.length = 0;
  }
  function travel(from, to) {
    if (!from.length) return;
    to.push(paper);
    paper = from.pop();
    render();
    persist();
  }
  function choose(index) {
    erasing = index === -1;
    if (!erasing) color = index;
    pen.classList.toggle('pressed', !erasing);
    erase.classList.toggle('pressed', erasing);
    all('.palette button').forEach((btn,i) => btn.classList.toggle('chosen', i === index));
  }
  pen.innerHTML = glyph('edit');
  erase.innerHTML = glyph('erase');
  undo.innerHTML = glyph('undo');
  redo.innerHTML = glyph('redo');
  pen.onclick = () => choose(color);
  erase.onclick = () => choose(-1);
  undo.onclick = () => travel(past, future);
  redo.onclick = () => travel(future, past);
  $('.clear').onclick = () => { checkpoint(); paper.fill(11); render(); persist(); };
  colors.forEach((hex,i) => {
    const swatch = button('', hex, () => choose(i));
    swatch.style.background = hex;
    $('.palette').append(swatch);
  });
  function stroke(e) {
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor((e.clientX - rect.left - canvas.clientLeft) * 32 / canvas.clientWidth);
    const y = Math.floor((e.clientY - rect.top - canvas.clientTop) * 20 / canvas.clientHeight);
    if (x < 0 || y < 0 || x >= 32 || y >= 20) { last = null; return; }
    const [a,b] = last || [x,y];
    const steps = Math.max(1, Math.abs(a-x), Math.abs(b-y));
    for (let i = 0; i <= steps; i++) {
      const column = Math.round(a + (x-a)*i/steps), row = Math.round(b + (y-b)*i/steps);
      paper[row * 32 + column] = erasing ? 11 : color;
    }
    last = [x,y];
    render();
  }
  canvas.onpointerdown = e => {
    if (e.button || !e.isPrimary) return;
    canvas.setPointerCapture(e.pointerId);
    last = null;
    checkpoint();
    stroke(e);
  };
  canvas.onpointermove = e => { if (canvas.hasPointerCapture(e.pointerId)) stroke(e); };
  canvas.onlostpointercapture = persist;
  new ResizeObserver(([entry]) => {
    const {width, height} = entry.contentRect;
    canvas.style.width = Math.min(width, Math.max(0, height - 4) * 1.6 + 4) + 'px';
  }).observe($('.sheet'));
  choose(0);
  render();
}

let prefs = read('prefs', {theme:0, showClock:true, sound:true});
let audio;
function finished(message) {
  notify(message);
  if (!prefs.sound || !audio) return;
  const tone = audio.createOscillator(), gain = audio.createGain();
  tone.frequency.value = 740;
  gain.gain.value = .08;
  gain.gain.exponentialRampToValueAtTime(.001, audio.currentTime + .24);
  tone.connect(gain).connect(audio.destination);
  tone.start();
  tone.stop(audio.currentTime + .25);
}
function setupSettings(names) {
  const clock = $('[name=showClock]'), sound = $('[name=sound]');
  $('.about').prepend(sprite('start', 42));
  function render() {
    document.body.dataset.theme = prefs.theme;
    $('#bigclock').hidden = !prefs.showClock;
    clock.checked = prefs.showClock;
    sound.checked = prefs.sound;
    $('#sound').innerHTML = glyph(prefs.sound ? 'speaker' : 'mute', 21);
    $('#sound').title = prefs.sound ? 'Отключить звук' : 'Включить звук';
    all('.themes button').forEach((btn,i) => btn.classList.toggle('chosen', prefs.theme === i));
  }
  function set(key, value) {
    prefs[key] = value;
    save('prefs', prefs);
    render();
  }
  names.forEach((name,i) => {
    const theme = button('', name, () => set('theme', i));
    theme.append(element('span', 'themePic theme' + i), name);
    $('.themes').append(theme);
  });
  clock.onchange = () => set('showClock', clock.checked);
  sound.onchange = $('#sound').onclick = () => set('sound', !prefs.sound);
  document.addEventListener('pointerdown', () => {
    if (window.AudioContext) audio = new AudioContext();
  }, {once:true});
  render();
}

function showPanel(id) {
  for (const name of ['menu', 'cal']) {
    const panel = $('#' + name);
    panel.hidden = name !== id || !panel.hidden;
  }
  $('#start').classList.toggle('pressed', !$('#menu').hidden);
  $('#start').setAttribute('aria-expanded', String(!$('#menu').hidden));
}
function setupTray() {
  $('#start').prepend(sprite('start', 26));
  $('.brand').prepend(sprite('start', 32));
  $('#power').insertAdjacentHTML('afterbegin', glyph('power', 20));
  $('#power').onclick = () => window.close();
  $('#start').onclick = () => showPanel('menu');
  $('#hideall').innerHTML = glyph('desktop', 20);
  $('#hideall').onclick = () => command('', 'desktop');
  document.addEventListener('pointerdown', e => {
    if (!e.target.closest('.panel,#start,#clock,#bigclock')) showPanel();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') showPanel();
  });

  let month;
  const calendar = serial(async () => {
    const now = new Date(), year = month.getFullYear(), m = month.getMonth();
    const days = await call('calendar', month.getDay(), new Date(year, m+1, 0).getDate());
    const title = month.toLocaleDateString('ru-RU', {month:'long',year:'numeric'});
    $('#cal strong').textContent = title.charAt(0).toUpperCase() + title.slice(1);
    const current = year === now.getFullYear() && m === now.getMonth();
    const header = 'Пн Вт Ср Чт Пт Сб Вс'.split(' ').map(d => element('b','',d));
    $('#days').replaceChildren(...header, ...days.map(d =>
      element('span', current && d === now.getDate() ? 'selected' : '', d || '')));
  });
  const today = () => {
    month = new Date();
    month.setDate(1);
    calendar();
  };
  $('#today').onclick = today;
  $('#clock').onclick = $('#bigclock').onclick = () => {
    showPanel('cal');
    if (!$('#cal').hidden) today();
  };
  for (const btn of all('[data-shift]')) {
    const step = Number(btn.dataset.shift);
    btn.innerHTML = glyph(step < 0 ? 'back' : 'next');
    btn.onclick = () => {
      month.setMonth(month.getMonth() + step);
      calendar();
    };
  }
  function tick() {
    const now = new Date();
    const time = pad(now.getHours()) + ':' + pad(now.getMinutes());
    if ($('#clock').textContent === time) return;
    pixelTime($('#bigclock canvas'), time);
    $('#bigclock span').textContent = now.toLocaleDateString('ru-RU', {weekday:'long',day:'numeric',month:'long'});
    $('#clock').textContent = time;
    if (!$('#cal').hidden) calendar();
  }
  tick();
  setInterval(tick, 1000);
}

async function boot() {
  try {
    const [apps, tasks, notes, durations, themes] = await call('desktop');
    apps.forEach(buildWindow);
    window.mitq.on('finished', finished);
    setupTray();
    setupSettings(themes);
    setupNotes(notes);
    setupPaint();
    setupCalc();
    await setupTimer(durations);
    await setupTasks(tasks);
    await command('tasks', 'open');
    $('#boot').hidden = true;
  } catch (e) {
    console.error(e);
    $('#boot').textContent = 'Ошибка запуска MITQ Desk. ' + e.message;
  }
}
if (window.mitq) boot();
else addEventListener('mitq-ready', boot, {once:true});

