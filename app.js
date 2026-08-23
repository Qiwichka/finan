/* Учёт финансов — PWA. Данные только в localStorage этого устройства. */
(() => {
'use strict';

const KEY = 'finan.v1';
const RING_DAYS = 365;
const CIRC = 2 * Math.PI * 106; // r=106 в SVG

const CATS = [
  { id:'terrible',  name:'Ужасно',    verdict:'no',    color:'#CF6558' },
  { id:'bad',       name:'Плохо',     verdict:'no',    color:'#C97D4E' },
  { id:'tolerable', name:'Терпимо',   verdict:'maybe', color:'#C9A24B' },
  { id:'normal',    name:'Нормально', verdict:'yes',   color:'#9BA35E' },
  { id:'good',      name:'Хорошо',    verdict:'yes',   color:'#7FA37F' },
  { id:'great',     name:'Отлично',   verdict:'yes',   color:'#6E9FA3' },
  { id:'awesome',   name:'Афигенно',  verdict:'yes',   color:'#D97757' },
];

const VERDICT = {
  no:    { tag:'Стоп-лист дня',  text:'Не покупай сегодня' },
  maybe: { tag:'Спорная покупка', text:'Можно, но подумай дважды' },
  yes:   { tag:'Разрешено',      text:'Сегодня можно купить' },
};

const $ = (s, r = document) => r.querySelector(s);
const el = (t, c, txt) => { const n = document.createElement(t); if (c) n.className = c; if (txt != null) n.textContent = txt; return n; };

/* ── Даты ──────────────────────────────────────────────────── */
const dayKey = (d = new Date()) => {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const shift = (key, n) => {
  const [y, m, d] = key.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + n));
};
const prettyDay = key => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('ru-RU', { day:'numeric', month:'long' });
};

/* ── Состояние ─────────────────────────────────────────────── */
const blank = () => ({
  name: '',
  currency: '₽',
  seed: Math.floor(Math.random() * 1e9),
  items: Object.fromEntries(CATS.map(c => [c.id, []])),
  log: {},                       // 'YYYY-MM-DD' -> сумма
  streak: { count: 0, last: null },
  daily: null,                   // { day, name, cat }
  openCats: [],
});

let S = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return blank();
    const s = Object.assign(blank(), JSON.parse(raw));
    for (const c of CATS) if (!Array.isArray(s.items[c.id])) s.items[c.id] = [];
    return s;
  } catch { return blank(); }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch { toast('Не удалось сохранить данные'); }
}

/* ── Стрик ─────────────────────────────────────────────────── */
// Возвращает актуальный стрик: жив, если отмечен сегодня или вчера.
function liveStreak() {
  const t = dayKey(), { count, last } = S.streak;
  if (!last || !count) return 0;
  if (last === t || last === shift(t, -1)) return count;
  return 0; // пропущен день → кольцо сброшено
}
function markToday() {
  const t = dayKey();
  if (S.streak.last === t) return false;
  S.streak.count = (S.streak.last === shift(t, -1) ? S.streak.count : 0) + 1;
  S.streak.last = t;
  return true;
}

/* ── Товар дня ─────────────────────────────────────────────── */
function rngFor(day) {
  let h = 2166136261 ^ S.seed;
  for (const ch of day) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => { h += 0x6D2B79F5; let x = Math.imul(h ^ h >>> 15, 1 | h); x ^= x + Math.imul(x ^ x >>> 7, 61 | x); return ((x ^ x >>> 14) >>> 0) / 4294967296; };
}
function pool() {
  return CATS.flatMap(c => S.items[c.id].map(name => ({ name, cat: c.id })));
}
function dailyPick() {
  const t = dayKey(), p = pool();
  if (!p.length) { S.daily = null; return null; }
  const stillThere = S.daily && S.daily.day === t &&
    S.items[S.daily.cat]?.includes(S.daily.name);
  if (stillThere) return S.daily;
  const r = rngFor(t);
  const it = p[Math.floor(r() * p.length)];
  S.daily = { day: t, name: it.name, cat: it.cat };
  save();
  return S.daily;
}

/* ── Формат ────────────────────────────────────────────────── */
const money = n => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(n) + ' ' + S.currency;
const sumDays = n => {
  const t = dayKey();
  let s = 0;
  for (let i = 0; i < n; i++) s += S.log[shift(t, -i)] || 0;
  return s;
};

/* ── Рендер ────────────────────────────────────────────────── */
function renderHome() {
  const t = dayKey(), streak = liveStreak();

  $('#hi-name').textContent = S.name || 'друг';
  $('#head-date').textContent = new Date().toLocaleDateString('ru-RU',
    { weekday:'long', day:'numeric', month:'long' });

  $('#streak-num').textContent = streak;
  $('#streak-cap').textContent = plural(streak, 'день подряд', 'дня подряд', 'дней подряд');
  $('#streak-sub').textContent = `${streak} / ${RING_DAYS} · ${Math.round(streak / RING_DAYS * 100)}%`;
  $('#ring-bar').style.strokeDashoffset = CIRC * (1 - Math.min(streak / RING_DAYS, 1));

  const d = dailyPick(), box = $('#verdict');
  box.className = 'verdict';
  if (!d) {
    $('#verdict-tag').textContent = 'Товар дня';
    $('#verdict-text').textContent = 'Список пуст — добавь товары в категории';
    $('#verdict-item').textContent = '';
  } else {
    const c = CATS.find(x => x.id === d.cat), v = VERDICT[c.verdict];
    box.classList.add('verdict--' + c.verdict);
    $('#verdict-tag').textContent = `${v.tag} · ${c.name}`;
    $('#verdict-text').textContent = v.text + ':';
    $('#verdict-item').textContent = d.name;
  }

  const spent = S.log[t];
  const done = S.streak.last === t;
  $('#today-val').textContent = spent != null ? money(spent) : '—';
  $('#today-box').classList.toggle('is-done', done);
  $('#go-spend').textContent = done ? 'Добавить ещё трату' : 'Записать траты';
}

function renderSpend() {
  $('#spend-cur').textContent = S.currency;
  $('#sum-today').textContent = money(sumDays(1));
  $('#sum-week').textContent  = money(sumDays(7));
  $('#sum-month').textContent = money(sumDays(30));

  const chips = $('#quick-chips');
  chips.textContent = '';
  for (const v of [100, 300, 500, 1000, 2000]) {
    const b = el('button', 'chip', '+' + v);
    b.type = 'button';
    b.addEventListener('click', () => {
      const inp = $('#spend-input');
      inp.value = String((parseAmount(inp.value) || 0) + v);
      inp.focus();
    });
    chips.append(b);
  }

  const list = $('#log-list');
  list.textContent = '';
  const days = Object.keys(S.log).filter(k => S.log[k] > 0).sort().reverse().slice(0, 30);
  if (!days.length) {
    const li = el('li'); li.append(el('div', 'empty', 'Пока ничего не записано'));
    list.append(li);
    return;
  }
  const t = dayKey();
  for (const k of days) {
    const li = el('li', 'log__row' + (k === t ? ' is-today' : ''));
    li.append(el('span', 'log__d', k === t ? 'Сегодня' : prettyDay(k)));
    li.append(el('span', 'log__a', money(S.log[k])));
    list.append(li);
  }
  renderChart();
}

/* ── График за 30 дней ─────────────────────────────────────── */
/* Одна серия → без легенды, заголовок называет её сам.
   Значения не подписаны на каждом столбце: подпись только у пика,
   остальное читается по оси, тултипу и списку «История» ниже. */
const NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs) => {
  const n = document.createElementNS(NS, tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  return n;
};
const shortNum = n => {
  if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace('.0', '') + ' млн';
  if (n >= 1000) return (n / 1000).toFixed(n >= 1e4 ? 0 : 1).replace('.0', '') + 'к';
  return String(Math.round(n));
};
const shortDay = key => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }).replace('.', '');
};

const CH = { padT: 16, padR: 42, plotH: 118, axisH: 18, gap: 2, days: 30 };
let chartOff = null; // снимает слушатели прошлой отрисовки

function chartSeries() {
  const t = dayKey(), out = [];
  for (let i = CH.days - 1; i >= 0; i--) {
    const k = shift(t, -i);
    out.push({ key: k, v: S.log[k] || 0, isToday: i === 0 });
  }
  return out;
}

function renderChart() {
  const wrap = $('#chart-wrap'), svg = $('#chart');
  const data = chartSeries();
  const total = data.reduce((a, d) => a + d.v, 0);
  const avg = total / CH.days;
  let peak = 0, peakI = 0;
  data.forEach((d, i) => { if (d.v > peak) { peak = d.v; peakI = i; } });

  $('#chart-hero').textContent = money(total);
  $('#chart-sub').textContent = total > 0
    ? `в среднем ${money(avg)} в день`
    : 'нет записанных трат';

  // hidden как атрибут: у SVGElement нет IDL-свойства hidden
  wrap.querySelector('.chart-empty')?.remove();
  $('#chart-tip').hidden = true;
  if (chartOff) { chartOff(); chartOff = null; }
  if (total <= 0) {
    svg.setAttribute('hidden', '');
    wrap.append(el('div', 'chart-empty', 'Запиши первую трату — здесь появится график'));
    return;
  }
  svg.removeAttribute('hidden');

  const W = wrap.clientWidth;
  if (!W) return; // ещё не в лейауте — перерисует ResizeObserver
  const plotW = Math.max(60, W - CH.padR);
  const H = CH.padT + CH.plotH + CH.axisH;
  const base = CH.padT + CH.plotH;
  const slot = plotW / CH.days;
  const barW = Math.max(2, slot - CH.gap);
  const yMax = peak || 1;
  const xAt = i => i * slot + CH.gap / 2;
  const hAt = v => (v <= 0 ? 0 : Math.max(3, (v / yMax) * CH.plotH));

  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('height', H);
  svg.setAttribute('aria-label',
    `График трат по дням за 30 дней. Всего ${money(total)}, в среднем ${money(avg)} в день, ` +
    `максимум ${money(peak)} — ${prettyDay(data[peakI].key)}. Значения по дням есть в списке «История» ниже.`);
  svg.textContent = '';

  // Сетка: сплошные волосяные линии (верх шкалы и базовая)
  svg.append(svgEl('line', { class: 'grid', x1: 0, y1: CH.padT, x2: plotW, y2: CH.padT }));
  svg.append(svgEl('line', { class: 'grid', x1: 0, y1: base, x2: plotW, y2: base }));
  const maxLbl = svgEl('text', { class: 'tick tick--num', x: plotW + 6, y: CH.padT + 3.5 });
  maxLbl.textContent = shortNum(peak);
  svg.append(maxLbl);

  // Опорная линия среднего — пунктир, потому что это порог, а не сетка
  const avgY = base - (avg / yMax) * CH.plotH;
  if (avg > 0 && base - avgY > 10) {
    svg.append(svgEl('line', { class: 'avg', x1: 0, y1: avgY, x2: plotW, y2: avgY }));
    const al = svgEl('text', { class: 'tick', x: plotW + 6, y: avgY + 3.5 });
    al.textContent = 'ср.';
    svg.append(al);
  }

  // Столбцы: скруглённый на 4px верх, посажены на базовую линию
  const bars = [];
  data.forEach((d, i) => {
    const x = xAt(i);
    if (d.v <= 0) {
      svg.append(svgEl('rect', { class: 'stub', x, y: base - 2, width: barW, height: 2, rx: 1 }));
      bars.push(null);
      return;
    }
    const h = hAt(d.v), y = base - h, r = Math.min(4, barW / 2, h);
    const p = svgEl('path', {
      class: 'bar',
      d: `M${x} ${base}L${x} ${y + r}Q${x} ${y} ${x + r} ${y}` +
         `L${x + barW - r} ${y}Q${x + barW} ${y} ${x + barW} ${y + r}L${x + barW} ${base}Z`,
    });
    svg.append(p);
    bars.push(p);
  });

  // Подпись только у пика
  const peakX = Math.min(Math.max(xAt(peakI) + barW / 2, 14), plotW - 14);
  const pl = svgEl('text', { class: 'peak', x: peakX, y: base - hAt(peak) - 5, 'text-anchor': 'middle' });
  pl.textContent = shortNum(peak);
  svg.append(pl);

  // Ось X: только края и середина, чтобы подписи не сталкивались
  const ticks = [
    [0, shortDay(data[0].key), 'start'],
    [14, shortDay(data[14].key), 'middle'],
    [29, 'сегодня', 'end'],
  ];
  for (const [i, txt, anchor] of ticks) {
    const x = anchor === 'start' ? 0 : anchor === 'end' ? plotW : xAt(i) + barW / 2;
    const t = svgEl('text', { class: 'tick', x, y: H - 4, 'text-anchor': anchor });
    t.textContent = txt;
    svg.append(t);
  }

  // Наведение: ближайший столбец по всей высоте — без пиксельного прицеливания
  const hit = svgEl('rect', { class: 'hit', x: 0, y: 0, width: plotW, height: H });
  svg.append(hit);
  const tip = $('#chart-tip');
  let hot = null;
  const clear = () => { if (hot) hot.classList.remove('is-hot'); hot = null; tip.hidden = true; };
  const move = e => {
    const r = svg.getBoundingClientRect();
    const px = (e.clientX - r.left) * (W / r.width);
    const i = Math.min(CH.days - 1, Math.max(0, Math.floor(px / slot)));
    const d = data[i];
    if (hot) hot.classList.remove('is-hot');
    hot = bars[i];
    if (hot) hot.classList.add('is-hot');
    tip.textContent = '';
    const b = el('b', null, money(d.v));
    const s = el('span', null, d.isToday ? 'сегодня' : prettyDay(d.key));
    tip.append(b, s);
    tip.hidden = false;
    const scale = r.width / W;
    tip.style.left = Math.min(Math.max((xAt(i) + barW / 2) * scale, 46), r.width - 46) + 'px';
    tip.style.top = (base - hAt(d.v) - 8) * scale + 'px';
  };
  svg.addEventListener('pointermove', move);
  svg.addEventListener('pointerdown', move);
  svg.addEventListener('pointerleave', clear);
  chartOff = () => {
    svg.removeEventListener('pointermove', move);
    svg.removeEventListener('pointerdown', move);
    svg.removeEventListener('pointerleave', clear);
  };
}

function renderCats() {
  const wrap = $('#cats');
  wrap.textContent = '';
  for (const c of CATS) {
    const open = S.openCats.includes(c.id);
    const box = el('div', 'cat' + (open ? ' is-open' : ''));

    const head = el('button', 'cat__head');
    head.type = 'button';
    const dot = el('span', 'cat__dot'); dot.style.setProperty('--c', c.color);
    head.append(dot, el('span', 'cat__name', c.name),
      el('span', 'cat__count', String(S.items[c.id].length)), el('span', 'cat__chev', '›'));
    head.addEventListener('click', () => {
      S.openCats = open ? S.openCats.filter(x => x !== c.id) : [...S.openCats, c.id];
      save(); renderCats();
    });

    const body = el('div', 'cat__body');
    const ul = el('ul', 'items');
    S.items[c.id].forEach((name, i) => {
      const li = el('li', 'item');
      li.append(el('span', 'item__n', name));
      const x = el('button', 'item__x', '×');
      x.type = 'button'; x.title = 'Удалить';
      x.addEventListener('click', () => {
        S.items[c.id].splice(i, 1);
        save(); renderCats(); renderHome();
      });
      li.append(x);
      ul.append(li);
    });
    body.append(ul);

    const form = el('form', 'add');
    const inp = el('input', 'input');
    inp.type = 'text'; inp.maxLength = 60; inp.placeholder = 'Что купить…';
    const add = el('button', 'btn btn--ghost', '+');
    add.type = 'submit';
    form.append(inp, add);
    form.addEventListener('submit', e => {
      e.preventDefault();
      const v = inp.value.trim();
      if (!v) return;
      if (S.items[c.id].some(n => n.toLowerCase() === v.toLowerCase())) { toast('Уже есть в списке'); return; }
      S.items[c.id].push(v);
      if (!S.openCats.includes(c.id)) S.openCats.push(c.id);
      save(); renderCats(); renderHome();
      const next = wrap.querySelectorAll('.cat')[CATS.indexOf(c)]?.querySelector('.add .input');
      next?.focus();
    });
    body.append(form);

    box.append(head, body);
    wrap.append(box);
  }

  $('#set-name').value = S.name;
  $('#set-cur').value = S.currency;
}

const renderAll = () => { renderHome(); renderSpend(); renderCats(); };

function plural(n, one, few, many) {
  const a = Math.abs(n) % 100, b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  return b === 1 ? one : many;
}

/* ── Ввод суммы ────────────────────────────────────────────── */
function parseAmount(v) {
  const n = parseFloat(String(v).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
}

/* ── Тост ──────────────────────────────────────────────────── */
let toastT;
function toast(msg) {
  const n = $('#toast');
  n.textContent = msg;
  n.classList.add('is-on');
  clearTimeout(toastT);
  toastT = setTimeout(() => n.classList.remove('is-on'), 2200);
}

/* ── Навигация по панелям ──────────────────────────────────── */
const panes = $('#panes');
const goTo = i => panes.scrollTo({ left: panes.clientWidth * i, behavior: 'smooth' });

function initNav() {
  let raf;
  panes.addEventListener('scroll', () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const i = Math.round(panes.scrollLeft / panes.clientWidth);
      document.querySelectorAll('.dot').forEach((d, k) => d.classList.toggle('is-active', k === i));
    });
  }, { passive: true });

  document.querySelectorAll('.dot').forEach(d =>
    d.addEventListener('click', () => goTo(+d.dataset.i)));

  addEventListener('keydown', e => {
    if (document.activeElement?.matches('input,select,textarea')) return;
    const i = Math.round(panes.scrollLeft / panes.clientWidth);
    if (e.key === 'ArrowRight') goTo(Math.min(i + 1, 2));
    if (e.key === 'ArrowLeft')  goTo(Math.max(i - 1, 0));
  });
}

/* ── Запуск ────────────────────────────────────────────────── */
function startApp() {
  $('#onboarding').hidden = true;
  $('#app').hidden = false;
  renderAll();
  requestAnimationFrame(() => goTo(0));
}

function initOnboarding() {
  $('#onboarding').hidden = false;
  $('#name-input').focus();
  $('#onboarding-form').addEventListener('submit', e => {
    e.preventDefault();
    const v = $('#name-input').value.trim();
    if (!v) return;
    S = Object.assign(blank(), { name: v });
    save();
    startApp();
    toast(`Добро пожаловать, ${v}!`);
  });
}

function initEvents() {
  $('#go-spend').addEventListener('click', () => { goTo(1); setTimeout(() => $('#spend-input').focus(), 350); });

  $('#spend-form').addEventListener('submit', e => {
    e.preventDefault();
    const inp = $('#spend-input');
    const n = parseAmount(inp.value);
    if (!Number.isFinite(n) || n < 0) { toast('Введи сумму'); return; }
    const t = dayKey();
    S.log[t] = Math.round(((S.log[t] || 0) + n) * 100) / 100;
    const fresh = markToday();
    save();
    inp.value = '';
    inp.blur();
    renderAll();
    toast(fresh ? `День засчитан · ${liveStreak()} ${plural(liveStreak(), 'день', 'дня', 'дней')}` : 'Трата добавлена');
    if (fresh) setTimeout(() => goTo(0), 700);
  });

  $('#set-name').addEventListener('change', e => {
    S.name = e.target.value.trim() || S.name;
    e.target.value = S.name;
    save(); renderHome();
  });
  $('#set-cur').addEventListener('change', e => {
    S.currency = e.target.value;
    save(); renderHome(); renderSpend();
  });

  $('#export-btn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `finan-${dayKey()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  $('#reset-btn').addEventListener('click', () => {
    if (!confirm('Удалить все данные: стрик, траты и списки товаров?')) return;
    localStorage.removeItem(KEY);
    S = blank();
    $('#app').hidden = true;
    $('#name-input').value = '';
    initOnboarding();
  });

  // График перерисовывается только при смене ширины — иначе ResizeObserver зациклится
  if ('ResizeObserver' in window) {
    let lastW = 0;
    new ResizeObserver(entries => {
      const w = Math.round(entries[0].contentRect.width);
      if (w && w !== lastW) { lastW = w; renderChart(); }
    }).observe($('#chart-wrap'));
  }

  // Смена суток при открытом приложении
  document.addEventListener('visibilitychange', () => { if (!document.hidden) renderAll(); });
}

function initInstall() {
  let deferred = null;
  const btn = $('#install-btn');
  addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferred = e;
    btn.hidden = false;
  });
  btn.addEventListener('click', async () => {
    if (!deferred) return;
    btn.hidden = true;
    deferred.prompt();
    await deferred.userChoice;
    deferred = null;
  });
  addEventListener('appinstalled', () => { btn.hidden = true; toast('Установлено'); });
}

initNav();
initEvents();
initInstall();
if (S.name) startApp(); else initOnboarding();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
})();
