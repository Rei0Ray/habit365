import * as db from './db.js';
import * as store from './store.js';
import { state } from './store.js';
import { THEME_COLORS, shadesOf, baseOf, textOn, SHADE_LABELS } from './colors.js';
import {
  toKey, todayKey, addDays, daysInMonth, firstOffset, weekdayLabels, formatJP, keyToDate, diffDays,
} from './dates.js';
import {
  esc, haptic, openSheet, confirmDialog, alertDialog, toast, makeSortable, saveFile, sheetOpen,
} from './ui.js';
import { renderShareImage, renderYearImage, SIZES } from './share.js';
import * as townData from './town/data.js';
import * as townView from './town/view.js';
import { iconHTML } from './town/sprites.js';

export const APP_VERSION = '1.2.0';

// ---------------------------------------------------------------------
//  画面の状態（データではないので localStorage に保存）
// ---------------------------------------------------------------------
const now = new Date();
const ui = {
  mode: 'year', // year | month | all
  year: now.getFullYear(),
  month: now.getMonth(),
  active: null, // 表示中の目標ID
  ...loadUi(),
};
let lastToday = todayKey();

function loadUi() {
  try {
    const v = JSON.parse(localStorage.getItem('habit365.ui') || '{}');
    return { mode: ['year', 'month', 'all'].includes(v.mode) ? v.mode : 'year', active: v.active || null };
  } catch {
    return {};
  }
}
function saveUi() {
  try { localStorage.setItem('habit365.ui', JSON.stringify({ mode: ui.mode, active: ui.active })); } catch { /* noop */ }
}

const $ = (s) => document.querySelector(s);
const pager = $('#pager');
const tabsEl = $('#tabs');
const dotsEl = $('#dots');
const allView = $('#allView');
const welcome = $('#welcome');
const legendBtn = $('#legendBtn');
const bottomUi = $('#bottomUi');

const activeIndex = () => Math.max(0, state.habits.findIndex((h) => h.id === ui.active));
const activeHabit = () => state.habits[activeIndex()];

// ---------------------------------------------------------------------
//  テンプレート
// ---------------------------------------------------------------------
const TEMPLATES = [
  { name: '本を読む', emoji: '📚', color: 'orange', levels: [['30ページ以上読んだ', 0], ['10ページ以上読んだ', 1], ['1ページ以上読んだ', 2], ['本を開いた', 3]] },
  { name: '筋トレ', emoji: '💪', color: 'blue', levels: [['60分以上', 0], ['30分以上', 1], ['10分以上', 2], ['ストレッチだけ', 3]] },
  { name: '英語学習', emoji: '🔤', color: 'green', levels: [['1時間以上', 0], ['30分以上', 1], ['単語だけ', 2], ['アプリを開いた', 3]] },
  { name: '早起き', emoji: '☀️', color: 'purple', levels: [['5時台に起きた', 0], ['6時台に起きた', 1], ['7時台に起きた', 3]] },
  { name: 'ランニング', emoji: '🏃', color: 'red', levels: [['10km以上', 0], ['5km以上', 1], ['1km以上', 2], ['歩いた', 3]] },
  { name: '水を飲む', emoji: '💧', color: 'teal', levels: [['2L以上', 0], ['1.5L以上', 1], ['1L以上', 3]] },
  { name: '瞑想', emoji: '🧘', color: 'olive', levels: [['20分以上', 0], ['10分以上', 1], ['1分以上', 3]] },
  { name: '日記', emoji: '📝', color: 'brown', levels: [['1ページ書いた', 0], ['数行書いた', 1], ['ひとことだけ', 3]] },
];

const EMOJIS = ['📚', '💪', '🔤', '☀️', '🏃', '💧', '🧘', '📝', '🎹', '🎨', '🍳', '🧹', '💰', '🥗', '😴', '🚶', '🦷', '💊', '🌱', '📷', '✍️', '🧠', '🙏', '⭐'];

function defaultShades(n) {
  return [[1], [0, 2], [0, 1, 3], [0, 1, 2, 3], [0, 1, 2, 3, 4]][n - 1] || [1];
}

// ---------------------------------------------------------------------
//  描画：上部タブ・ドット・凡例ボタン
// ---------------------------------------------------------------------
function renderTabs() {
  const cur = ui.mode === 'all' ? null : ui.active;
  tabsEl.innerHTML =
    state.habits
      .map((h, i) => `<button class="tab ${h.id === cur ? 'on' : ''}" role="tab" aria-selected="${h.id === cur}" data-tab="${i}"><i style="background:${baseOf(h.color)}"></i>${esc(h.name)}</button>`)
      .join('') + '<button class="tab add" data-act="new" aria-label="目標を追加">＋</button>';
  const on = tabsEl.querySelector('.tab.on');
  if (on) {
    const left = on.offsetLeft - tabsEl.clientWidth / 2 + on.offsetWidth / 2;
    tabsEl.scrollTo({ left, behavior: 'smooth' });
  }
}

function renderChrome() {
  renderTabs();
  const h = activeHabit();
  const show = ui.mode !== 'all' && !!h;
  bottomUi.hidden = !h;
  dotsEl.hidden = !show;
  legendBtn.hidden = !show;
  renderTownBtn();
  if (!show) return;
  dotsEl.innerHTML = state.habits.length > 1 ? state.habits.map((x) => `<i class="${x.id === h.id ? 'on' : ''}"></i>`).join('') : '';
  const sh = shadesOf(h.color);
  legendBtn.innerHTML = `<span class="sw">${h.levels.map((l) => `<i style="background:${sh[l.shade]}"></i>`).join('')}</span>凡例`;
}

const townBtn = $('#townBtn');
function renderTownBtn() {
  townBtn.innerHTML = `${iconHTML('cabin', 0.75)}町${townData.hasNews() ? '<i class="new" aria-label="新しいアイテムあり"></i>' : ''}`;
}
townBtn.addEventListener('click', () => { haptic(8); townView.openTown(); });
window.addEventListener('town:closed', () => { if (state.habits.length) renderTownBtn(); });

/** 目標と記録、町のデータをまとめて読み直す（町で問題が起きても記録は使えるようにする） */
async function loadAll() {
  await store.load();
  try { await townData.load(); } catch (err) { console.error('town load failed', err); }
}

/** 記録に対するごほうび。町で問題が起きても、記録そのものには影響させない */
async function giveReward(habitId, date) {
  try { return await townData.grant(habitId, date); } catch (err) { console.error('reward failed', err); return null; }
}
/** 届いた物のお知らせ。o は toast のオプション（元に戻す など） */
function showReward(r, date, o = {}) {
  renderTownBtn();
  haptic(18);
  toast('', { card: townView.rewardCardHTML({ ...r, date }), main: '町へ', onMain: () => townView.openTown(date.slice(0, 7)), duration: 6000, ...o });
}

// ---------------------------------------------------------------------
//  描画：目標ページ
// ---------------------------------------------------------------------
function toolbarHTML() {
  const isYear = ui.mode === 'year';
  const isAll = ui.mode === 'all';
  const label = isYear ? `${ui.year}年` : `${ui.year}年${ui.month + 1}月`;
  const t = keyToDate(todayKey());
  const atToday = isYear ? ui.year === t.getFullYear() : ui.year === t.getFullYear() && ui.month === t.getMonth();
  return `<div class="toolbar">
    <div class="period"><button class="nav" data-act="prev" aria-label="前へ">‹</button><b>${label}</b><button class="nav" data-act="next" aria-label="次へ">›</button>${atToday ? '' : '<button class="today-chip" data-act="today">今日</button>'}</div>
    <div class="seg" role="tablist"><button class="${isYear ? 'on' : ''}" data-mode="year">年</button><button class="${ui.mode === 'month' ? 'on' : ''}" data-mode="month">月</button><button class="${isAll ? 'on' : ''}" data-mode="all">全目標</button></div>
  </div>`;
}

function cellStyle(h, key, today) {
  if (key > today) return { cls: ' fut', style: '', lv: null };
  const lv = store.levelOf(h, key);
  return { cls: key === today ? ' today' : '', style: lv ? `background:${shadesOf(h.color)[lv.level.shade]}` : '', lv };
}

function yearGridHTML(h) {
  const today = todayKey();
  const ws = state.settings.weekStart;
  let out = '<div class="year-grid">';
  for (let m = 0; m < 12; m++) {
    const dim = daysInMonth(ui.year, m);
    const st = store.rangeStats(h, toKey(ui.year, m, 1), toKey(ui.year, m, dim));
    const isCur = today.startsWith(`${ui.year}-${String(m + 1).padStart(2, '0')}`);
    out += `<div class="mini"><button class="mini-head ${isCur ? 'cur' : ''}" data-month="${m}" aria-label="${m + 1}月を月表示で見る">${m + 1}月<span>${st.done ? st.done : ''}</span></button><div class="g">`;
    for (let k = 0, off = firstOffset(ui.year, m, ws); k < off; k++) out += '<i class="cell blank"></i>';
    for (let d = 1; d <= dim; d++) {
      const key = toKey(ui.year, m, d);
      const c = cellStyle(h, key, today);
      out += `<button class="cell${c.cls}" style="${c.style}" data-d="${key}" aria-label="${m + 1}月${d}日${c.lv ? ' ' + esc(c.lv.level.label) : ''}"></button>`;
    }
    out += '</div></div>';
  }
  return out + '</div>';
}

function monthGridHTML(h) {
  const today = todayKey();
  const ws = state.settings.weekStart;
  const labels = weekdayLabels(ws);
  let out = `<div class="month"><div class="wk">${labels.map((l) => `<div class="${l === '日' ? 'sun' : l === '土' ? 'sat' : ''}">${l}</div>`).join('')}</div><div class="mg">`;
  for (let k = 0, off = firstOffset(ui.year, ui.month, ws); k < off; k++) out += '<i class="mcell blank"></i>';
  const dim = daysInMonth(ui.year, ui.month);
  for (let d = 1; d <= dim; d++) {
    const key = toKey(ui.year, ui.month, d);
    const c = cellStyle(h, key, today);
    const rec = store.getRecord(h.id, key);
    const color = c.lv ? `;color:${textOn(c.lv.level.shade)}` : '';
    out += `<button class="mcell${c.cls}" style="${c.style}${color}" data-d="${key}" aria-label="${d}日${c.lv ? ' ' + esc(c.lv.level.label) : ''}">${d}${rec && rec.note ? '<i class="note-dot"></i>' : ''}${key === today ? '<span class="today-lbl">今日</span>' : ''}</button>`;
  }
  out += '</div></div>';
  return out;
}

function statsHTML(h) {
  const isYear = ui.mode === 'year';
  const from = isYear ? toKey(ui.year, 0, 1) : toKey(ui.year, ui.month, 1);
  const to = isYear ? toKey(ui.year, 11, 31) : toKey(ui.year, ui.month, daysInMonth(ui.year, ui.month));
  const st = store.rangeStats(h, from, to);
  const longest = store.longestStreak(h, from, to);
  return `<div class="stats">
    <div class="st"><b>${st.done}<small>/ ${st.elapsed}日</small></b><span>${isYear ? '今年' : '今月'}の達成日数</span></div>
    <div class="st"><b>${st.rate}<small>%</small></b><span>達成率</span></div>
    <div class="st"><b>${store.currentStreak(h)}<small>日</small></b><span>連続中（最長 ${longest}日）</span></div>
  </div>`;
}

function notesHTML(h) {
  const prefix = `${ui.year}-${String(ui.month + 1).padStart(2, '0')}`;
  const recs = [...(state.records.get(h.id)?.values() || [])].filter((r) => r.note && r.date.startsWith(prefix)).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (!recs.length) return '';
  const sh = shadesOf(h.color);
  return `<div class="notes"><h4>今月のメモ</h4>${recs
    .map((r) => {
      const lv = store.levelOf(h, r.date);
      return `<button class="note-row" data-d="${r.date}"><i class="sq" style="background:${lv ? sh[lv.level.shade] : 'var(--empty)'}"></i><time>${formatJP(r.date, false)}</time><p>${esc(r.note)}</p></button>`;
    })
    .join('')}</div>`;
}

function pageHTML(h) {
  const sh = shadesOf(h.color);
  const streak = store.currentStreak(h);
  const today = todayKey();
  const tl = store.levelOf(h, today);
  const sub = tl ? `今日：${esc(tl.level.label)}` : streak ? `連続 ${streak}日 ・ 今日はまだ未記録` : '今日はまだ未記録';
  return `<div class="goal-head">
      <div class="ic" style="background:${sh[4]}">${esc(h.emoji || '⭐')}</div>
      <button class="goal-title" data-act="goals" aria-label="目標一覧を開く"><b><span class="nm">${esc(h.name)}</span><span class="caret">▼</span></b><small>${sub}</small></button>
      <button class="edit-btn" data-act="share-year" aria-label="この目標の1年分を画像で共有"><svg viewBox="0 0 24 24" width="17" height="17"><path fill="currentColor" d="M12 2.5 7.5 7l1.4 1.4L11 6.3V15h2V6.3l2.1 2.1L16.5 7 12 2.5ZM5 11v9.5h14V11h-3v2h1v5.5H7V13h1v-2H5Z"/></svg></button>
      <button class="edit-btn" data-act="edit" aria-label="目標を編集"><svg viewBox="0 0 24 24" width="17" height="17"><path fill="currentColor" d="M3 17.25V21h3.75L17.8 9.94l-3.75-3.75L3 17.25Zm17.7-10.2a1 1 0 0 0 0-1.42l-2.33-2.33a1 1 0 0 0-1.42 0l-1.83 1.83 3.75 3.75 1.83-1.83Z"/></svg></button>
    </div>
    ${toolbarHTML()}
    ${ui.mode === 'year' ? yearGridHTML(h) : monthGridHTML(h)}
    ${statsHTML(h)}
    ${ui.mode === 'month' ? notesHTML(h) : ''}
    <p class="hint-text">${ui.mode === 'year' ? 'マスをタップして記録 ・ 月の名前で月表示へ' : 'マスをタップして記録'}${state.habits.length > 1 ? ' ・ 左右スワイプで目標を切り替え' : ''}</p>`;
}

function renderPager() {
  const keepTop = new Map([...pager.querySelectorAll('.page')].map((p) => [p.dataset.habit, p.scrollTop]));
  pager.innerHTML = state.habits.map((h) => `<section class="page" data-habit="${h.id}" aria-label="${esc(h.name)}">${pageHTML(h)}</section>`).join('');
  pager.querySelectorAll('.page').forEach((p) => { if (keepTop.has(p.dataset.habit)) p.scrollTop = keepTop.get(p.dataset.habit); });
  snapToActive();
}

function refreshPage(habitId, popKey) {
  const page = pager.querySelector(`.page[data-habit="${habitId}"]`);
  const h = store.getHabit(habitId);
  if (!page || !h) return;
  const top = page.scrollTop;
  page.innerHTML = pageHTML(h);
  page.scrollTop = top;
  if (popKey) {
    const c = page.querySelector(`[data-d="${popKey}"]`);
    if (c) c.classList.add('pop');
  }
}

function snapToActive(smooth = false) {
  const i = activeIndex();
  pager.scrollTo({ left: i * pager.clientWidth, behavior: smooth ? 'smooth' : 'instant' });
}

// ---------------------------------------------------------------------
//  描画：全目標（月表示・共有用）
// ---------------------------------------------------------------------
function renderAllView() {
  const today = todayKey();
  const ws = state.settings.weekStart;
  const dim = daysInMonth(ui.year, ui.month);
  const off = firstOffset(ui.year, ui.month, ws);
  const cards = state.habits
    .map((h) => {
      const st = store.rangeStats(h, toKey(ui.year, ui.month, 1), toKey(ui.year, ui.month, dim));
      let g = '';
      for (let k = 0; k < off; k++) g += '<i class="cell blank"></i>';
      for (let d = 1; d <= dim; d++) {
        const key = toKey(ui.year, ui.month, d);
        const c = cellStyle(h, key, today);
        g += `<button class="cell${c.cls}" style="${c.style}" data-bulk="${key}" aria-label="${d}日"></button>`;
      }
      return `<div class="sgoal">
        <div class="info"><b><span>${esc(h.emoji || '')}</span><span class="nm">${esc(h.name)}</span></b>
        <span class="pct" style="color:${baseOf(h.color)}">${st.done}<small> / ${st.elapsed}日</small></span>
        <span class="sub">達成率 ${st.rate}% ・ 連続 ${store.currentStreak(h)}日</span></div>
        <div class="sg">${g}</div></div>`;
    })
    .join('');
  allView.innerHTML = `${toolbarHTML()}
    <div class="share-card"><div class="sh"><b>${ui.year}年${ui.month + 1}月</b><span>MY HABITS</span></div>${cards}</div>
    <div class="all-actions"><button class="btn" data-act="bulk-today">今日をまとめて記録</button><button class="btn insta" data-act="share">画像を保存・共有</button></div>
    <p class="hint-text">マスをタップすると、その日の全目標をまとめて記録できます</p>`;
}

// ---------------------------------------------------------------------
//  描画：はじめての画面
// ---------------------------------------------------------------------
function renderWelcome() {
  const cols = ['orange', 'blue', 'green', 'purple', 'red', 'teal', 'olive'];
  let logo = '';
  for (let i = 0; i < 21; i++) {
    const c = cols[i % 7];
    const s = [0, 1, 2, 3, 1, 2, 4][(i * 5) % 7];
    logo += `<i style="background:${shadesOf(c)[s]}"></i>`;
  }
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
  welcome.innerHTML = `<div class="logo">${logo}</div>
    <h1>毎日を、<br>1マスずつ塗っていこう。</h1>
    <p class="lead">続けたいことを決めて、できた日はマスを色で塗るだけ。<br>どれくらいできたかで色の濃さを変えられます。</p>
    <h3>テンプレートから始める</h3>
    <div class="tpl-grid">${TEMPLATES.map((t, i) => {
      const sh = shadesOf(t.color);
      return `<button class="tpl" data-tpl="${i}"><span class="ic" style="background:${sh[4]}">${t.emoji}</span><span><b>${t.name}</b><small>${t.levels.length}段階</small></span></button>`;
    }).join('')}</div>
    <button class="btn dark" style="width:100%;margin-top:14px;flex:none;display:block" data-act="new">＋ 自分で目標を作る</button>
    ${standalone ? '' : `<div class="install-tip">📱 <b>ホーム画面に追加</b>すると、アプリのように使えます。<br>${isIOS ? 'Safariの共有ボタン（□↑）→「ホーム画面に追加」' : 'ブラウザのメニュー（⋮）→「アプリをインストール」または「ホーム画面に追加」'}</div>`}`;
}

// ---------------------------------------------------------------------
//  全体の描画
// ---------------------------------------------------------------------
function renderAll() {
  const empty = state.habits.length === 0;
  welcome.hidden = !empty;
  $('.topbar').hidden = false;
  if (empty) {
    pager.hidden = true;
    allView.hidden = true;
    bottomUi.hidden = true;
    tabsEl.innerHTML = '';
    renderWelcome();
    return;
  }
  if (!store.getHabit(ui.active)) ui.active = state.habits[0].id;
  pager.hidden = ui.mode === 'all';
  allView.hidden = ui.mode !== 'all';
  if (ui.mode === 'all') renderAllView();
  else renderPager();
  renderChrome();
  renderBanner();
  saveUi();
}

// ---------------------------------------------------------------------
//  操作
// ---------------------------------------------------------------------
function setMode(mode) {
  if (mode === ui.mode) return;
  if (mode !== 'year' && ui.mode === 'year') {
    // 年表示から切り替えたときは、今日の月（その年でなければ1月）を表示
    const t = keyToDate(todayKey());
    ui.month = ui.year === t.getFullYear() ? t.getMonth() : 0;
  }
  ui.mode = mode;
  haptic(5);
  renderAll();
}

function shiftPeriod(dir) {
  if (ui.mode === 'year') ui.year += dir;
  else {
    ui.month += dir;
    if (ui.month < 0) { ui.month = 11; ui.year--; }
    if (ui.month > 11) { ui.month = 0; ui.year++; }
  }
  renderAll();
}

function goToday() {
  const t = keyToDate(todayKey());
  ui.year = t.getFullYear();
  ui.month = t.getMonth();
  renderAll();
}

function goToHabit(index, smooth = true) {
  const h = state.habits[index];
  if (!h) return;
  ui.active = h.id;
  if (ui.mode === 'all') {
    ui.mode = 'month';
    renderAll();
    return;
  }
  snapToActive(smooth);
  renderChrome();
  saveUi();
}

// スワイプで目標が変わったら上部タブなどを追従させる
let scrollRaf = 0;
pager.addEventListener('scroll', () => {
  cancelAnimationFrame(scrollRaf);
  scrollRaf = requestAnimationFrame(() => {
    const i = Math.round(pager.scrollLeft / Math.max(1, pager.clientWidth));
    const h = state.habits[i];
    if (h && h.id !== ui.active) {
      ui.active = h.id;
      closeLegend();
      renderChrome();
      saveUi();
    }
  });
}, { passive: true });

window.addEventListener('resize', () => snapToActive());

// ---------------------------------------------------------------------
//  凡例ポップアップ
// ---------------------------------------------------------------------
let legendEl = null;
function closeLegend() {
  if (!legendEl) return;
  legendEl.forEach((n) => n.remove());
  legendEl = null;
}
function toggleLegend() {
  if (legendEl) return closeLegend();
  const h = activeHabit();
  if (!h) return;
  const sh = shadesOf(h.color);
  const shade = document.createElement('div');
  shade.className = 'legend-shade';
  const pop = document.createElement('div');
  pop.className = 'legend-pop';
  pop.setAttribute('role', 'dialog');
  pop.innerHTML = `<h4>${esc(h.emoji || '')} ${esc(h.name)} の凡例</h4>${h.levels
    .map((l) => `<div class="lg"><i style="background:${sh[l.shade]}"></i>${esc(l.label)}</div>`)
    .join('')}<div class="lg"><i style="background:var(--empty)"></i>未達成</div><button class="lg-edit" data-act="edit">達成度を編集 ›</button>`;
  shade.addEventListener('click', closeLegend);
  pop.addEventListener('click', (e) => {
    if (e.target.closest('[data-act="edit"]')) { closeLegend(); openEditor(h); }
  });
  document.body.append(shade, pop);
  legendEl = [shade, pop];
  haptic(5);
}
legendBtn.addEventListener('click', toggleLegend);

// ---------------------------------------------------------------------
//  記録シート（1つの目標・1日）
// ---------------------------------------------------------------------
function openDaySheet(habitId, date) {
  const h = store.getHabit(habitId);
  if (!h) return;
  let cur = date;
  let noteTimer = null;
  let noteDirty = false;
  const sh = shadesOf(h.color);

  const flushNote = async () => {
    clearTimeout(noteTimer);
    if (!noteDirty) return;
    noteDirty = false;
    const ta = sheet.body.querySelector('textarea.note');
    if (ta) await store.setRecord(h.id, cur, { note: ta.value.trim() });
  };

  const draw = () => {
    const rec = store.getRecord(h.id, cur);
    const lv = store.levelOf(h, cur);
    const isToday = cur === todayKey();
    const canNext = addDays(cur, 1) <= todayKey();
    const hasNote = rec && rec.note;
    sheet.body.innerHTML = `
      <div class="day-nav">
        <button class="nav" data-day="-1" aria-label="前の日">‹</button>
        <div class="d"><b>${formatJP(cur)}</b><small>${keyToDate(cur).getFullYear()}年${isToday ? ' ・ 今日' : ''}</small></div>
        <button class="nav" data-day="1" ${canNext ? '' : 'disabled'} aria-label="次の日">›</button>
      </div>
      <div class="day-goal"><span>${esc(h.emoji || '')}</span>${esc(h.name)} — どれくらいできた？</div>
      ${h.levels.map((l) => `<button class="opt ${lv && lv.level.id === l.id ? 'sel' : ''}" data-level="${l.id}"><i class="sq" style="background:${sh[l.shade]}"></i><span class="lbl">${esc(l.label)}</span><span class="ck">✓</span></button>`).join('')}
      <button class="opt clear ${!lv ? 'sel' : ''}" data-level=""><i class="sq"></i><span class="lbl">未達成</span><span class="ck">✓</span></button>
      <div class="note-box">${hasNote ? `<textarea class="note" placeholder="メモ（任意）" maxlength="1000">${esc(rec.note)}</textarea>` : '<button class="note-toggle" data-act="note">＋ メモを追加</button>'}</div>`;
  };

  const sheet = openSheet({
    html: '',
    onClose: () => { flushNote().then(() => refreshPage(h.id)); },
  });
  draw();

  sheet.body.addEventListener('click', async (e) => {
    const day = e.target.closest('[data-day]');
    if (day) {
      await flushNote();
      const next = addDays(cur, Number(day.dataset.day));
      if (next > todayKey()) return;
      cur = next;
      haptic(4);
      draw();
      return;
    }
    if (e.target.closest('[data-act="note"]')) {
      e.target.closest('.note-box').innerHTML = '<textarea class="note" placeholder="メモ（任意）" maxlength="1000"></textarea>';
      sheet.body.querySelector('textarea.note').focus();
      return;
    }
    const opt = e.target.closest('[data-level]');
    if (opt) {
      await flushNote();
      const levelId = opt.dataset.level || null;
      const before = store.levelOf(h, cur);
      if ((before ? before.level.id : null) === levelId) { sheet.close(); return; }
      sheet.body.querySelectorAll('.opt').forEach((o) => o.classList.toggle('sel', o === opt));
      haptic(10);
      const date = cur;
      const prev = await store.setRecord(h.id, date, { level: levelId });
      if (levelId) db.requestPersist();
      const reward = levelId ? await giveReward(h.id, date) : null;
      setTimeout(() => {
        sheet.close();
        refreshPage(h.id, date);
        const lvl = h.levels.find((l) => l.id === levelId);
        const undo = {
          action: '元に戻す',
          onAction: async () => {
            await store.restoreRecord(h.id, date, prev);
            if (reward) await reward.undo();
            refreshPage(h.id, date);
            renderTownBtn();
            if (ui.mode === 'all') renderAllView();
          },
        };
        if (reward && reward.items.length) showReward(reward, date, undo);
        else toast(lvl ? `${formatJP(date, false)}：${lvl.label}${reward ? `（+${reward.coins}コイン）` : ''}` : `${formatJP(date, false)}：未達成にしました`, { color: lvl ? sh[lvl.shade] : null, ...undo });
      }, 160);
    }
  });
  sheet.body.addEventListener('input', (e) => {
    if (!e.target.matches('textarea.note')) return;
    noteDirty = true;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(flushNote, 600);
  });
}

// ---------------------------------------------------------------------
//  まとめて記録シート（全目標・1日）
// ---------------------------------------------------------------------
function openBulkSheet(date) {
  let cur = date;
  const draw = () => {
    const canNext = addDays(cur, 1) <= todayKey();
    sheet.body.innerHTML = `
      <div class="day-nav">
        <button class="nav" data-day="-1" aria-label="前の日">‹</button>
        <div class="d"><b>${formatJP(cur)}</b><small>${keyToDate(cur).getFullYear()}年${cur === todayKey() ? ' ・ 今日' : ''}</small></div>
        <button class="nav" data-day="1" ${canNext ? '' : 'disabled'} aria-label="次の日">›</button>
      </div>
      <div class="day-goal">すべての目標をまとめて記録</div>
      ${state.habits.map((h) => {
        const sh = shadesOf(h.color);
        const lv = store.levelOf(h, cur);
        return `<div class="bulk-goal"><div class="bh"><span>${esc(h.emoji || '')}</span>${esc(h.name)}<span class="cur">${lv ? esc(lv.level.label) : '未達成'}</span></div>
          <div class="chips">${h.levels.map((l) => `<button class="lchip ${lv && lv.level.id === l.id ? 'sel' : ''}" style="background:${sh[l.shade]};color:${textOn(l.shade)};padding:0 10px" data-h="${h.id}" data-l="${l.id}">${esc(l.label)}</button>`).join('')}
          <button class="lchip none ${!lv ? 'sel' : ''}" data-h="${h.id}" data-l="">未達成</button></div></div>`;
      }).join('')}`;
  };
  // まとめて記録した分のごほうびは、閉じたときに1回でお知らせする
  const got = { items: [], coins: 0, friend: null, date: null };
  const sheet = openSheet({
    html: '',
    full: false,
    onClose: () => {
      renderAll();
      if (got.items.length) showReward(got, got.date);
      else if (got.coins) toast(`+${got.coins}コイン`);
    },
  });
  draw();
  sheet.body.addEventListener('click', async (e) => {
    const day = e.target.closest('[data-day]');
    if (day) {
      const next = addDays(cur, Number(day.dataset.day));
      if (next > todayKey()) return;
      cur = next;
      haptic(4);
      draw();
      return;
    }
    const chip = e.target.closest('[data-h]');
    if (chip) {
      haptic(8);
      const date = cur;
      await store.setRecord(chip.dataset.h, date, { level: chip.dataset.l || null });
      db.requestPersist();
      const r = chip.dataset.l ? await giveReward(chip.dataset.h, date) : null;
      if (r) {
        got.items.push(...r.items);
        got.coins += r.coins;
        got.friend = r.friend || got.friend;
        got.date = date;
      }
      const top = sheet.body.scrollTop;
      draw();
      sheet.body.scrollTop = top;
      if (ui.mode === 'all') renderAllView();
    }
  });
}

// ---------------------------------------------------------------------
//  目標一覧シート（直接移動・並び替え）
// ---------------------------------------------------------------------
function openGoalList() {
  const draw = () => {
    const today = todayKey();
    sheet.body.innerHTML = `<p class="sheet-note">タップでその目標へ移動 ／ 右の ≡ をドラッグして並び替え（左右スワイプの順番になります）</p>
    <ul class="glist">${state.habits.map((h) => {
      const sh = shadesOf(h.color);
      let spark = '';
      for (let i = 13; i >= 0; i--) {
        const lv = store.levelOf(h, addDays(today, -i));
        spark += `<i style="background:${lv ? sh[lv.level.shade] : 'var(--empty)'}"></i>`;
      }
      const total = state.records.get(h.id)?.size || 0;
      return `<li class="gitem ${h.id === ui.active && ui.mode !== 'all' ? 'cur' : ''}" data-id="${h.id}">
        <span class="ic" style="background:${sh[4]}">${esc(h.emoji || '⭐')}</span>
        <button class="main" data-go="${h.id}"><b>${esc(h.name)}</b><small>記録 ${total}日 ・ 連続 ${store.currentStreak(h)}日</small><span class="spark">${spark}</span></button>
        <span class="handle" data-handle aria-label="並び替え"><svg width="18" height="18" viewBox="0 0 24 24"><path fill="currentColor" d="M4 7h16v2H4zm0 4h16v2H4zm0 4h16v2H4z"/></svg></span></li>`;
    }).join('')}</ul>
    <button class="add-row" data-act="new">＋ 新しい目標を追加</button>`;
    makeSortable(sheet.body.querySelector('.glist'), '.gitem', async (items) => {
      await store.reorderHabits(items.map((it) => it.dataset.id));
      renderAll();
      toast('並び順を保存しました');
    });
  };
  const sheet = openSheet({ head: { title: '目標一覧', left: '', right: '閉じる' }, onRight: (s) => s.close() });
  draw();
  sheet.body.addEventListener('click', (e) => {
    const go = e.target.closest('[data-go]');
    if (go) {
      sheet.close();
      goToHabit(state.habits.findIndex((h) => h.id === go.dataset.go));
      return;
    }
    if (e.target.closest('[data-act="new"]')) {
      sheet.close();
      openEditor(null);
    }
  });
}

// ---------------------------------------------------------------------
//  目標の作成・編集シート
// ---------------------------------------------------------------------
function openEditor(habit, template) {
  const isNew = !habit;
  const base = habit
    ? JSON.parse(JSON.stringify(habit))
    : template
      ? { id: store.uid(), name: template.name, emoji: template.emoji, color: template.color, levels: template.levels.map(([label, shade]) => ({ id: store.uid(), label, shade })) }
      : { id: store.uid(), name: '', emoji: '⭐', color: THEME_COLORS[state.habits.length % THEME_COLORS.length].id, levels: [['しっかりできた', 0], ['できた', 1], ['少しだけ', 3]].map(([label, shade]) => ({ id: store.uid(), label, shade })) };
  const draft = JSON.parse(JSON.stringify(base));
  const initial = JSON.stringify(draft);
  let openShade = null;
  let emojiOpen = false;
  const usedCounts = habit ? store.countByLevel(habit.id) : {};

  const levelsHTML = () => {
    const sh = shadesOf(draft.color);
    return draft.levels.map((l, i) => `<div class="lvl" data-lid="${l.id}">
        <div class="lvl-row">
          <button class="lvl-sw" style="background:${sh[l.shade]}" data-shade-toggle="${l.id}" aria-label="色を選ぶ"></button>
          <input type="text" value="${esc(l.label)}" placeholder="例：${['30ページ以上読んだ', '10ページ以上読んだ', '1ページ以上読んだ', '本を開いた', 'ちょっとだけ'][i] || '達成度'}" data-label="${l.id}" maxlength="40" enterkeyhint="done">
          ${draft.levels.length > 1 ? `<button class="del" data-del="${l.id}" aria-label="削除">×</button>` : ''}
          <span class="handle" data-handle aria-label="並び替え"><svg width="16" height="16" viewBox="0 0 24 24"><path fill="currentColor" d="M4 7h16v2H4zm0 4h16v2H4zm0 4h16v2H4z"/></svg></span>
        </div>
        ${openShade === l.id ? `<div class="shades">${sh.map((c, j) => `<button class="${j === l.shade ? 'on' : ''}" style="background:${c}" data-shade="${j}" data-for="${l.id}" aria-label="${SHADE_LABELS[j]}"></button>`).join('')}<span>明度<br>5段階</span></div>` : ''}
      </div>`).join('');
  };

  const previewHTML = () => {
    const sh = shadesOf(draft.color);
    const seq = [0, 1, 1, 2, -1, 0, 3, 1, 2, 2, 0, -1, 1, 3, 1, 0, 2, -1, 1, 1, 0, 3, 2, 1, 0, 1, -1, 2];
    const lv = draft.levels;
    return `<div class="preview"><small>塗ったときのイメージ</small><div class="pg">${seq.map((s) => {
      const l = s < 0 ? null : lv[Math.min(s, lv.length - 1)];
      return `<i style="background:${l ? sh[l.shade] : 'var(--empty)'}"></i>`;
    }).join('')}</div></div>`;
  };

  const draw = () => {
    const sh = shadesOf(draft.color);
    sheet.body.innerHTML = `
      <div class="fl"><label for="gName">習慣化したいこと</label>
        <div class="name-row"><button class="emoji-btn" data-act="emoji" style="background:${sh[4]}" aria-label="アイコンを選ぶ">${esc(draft.emoji || '⭐')}</button>
        <input class="inp" id="gName" type="text" value="${esc(draft.name)}" placeholder="例：本を読む" maxlength="30" enterkeyhint="done"></div>
        ${emojiOpen ? `<div class="emoji-panel">${EMOJIS.map((em) => `<button class="${em === draft.emoji ? 'on' : ''}" data-emoji="${em}">${em}</button>`).join('')}<div class="emoji-free"><input class="inp" id="emojiFree" type="text" placeholder="好きな絵文字を入力" maxlength="4"></div></div>` : ''}
      </div>
      <div class="fl"><div class="lab">テーマ色</div>
        <div class="pal">${THEME_COLORS.map((c) => `<button class="${c.id === draft.color ? 'on' : ''}" style="background:${c.base}" data-color="${c.id}" aria-label="${c.name}"></button>`).join('')}</div>
      </div>
      <div class="fl"><div class="lab">達成度 <small>${draft.levels.length} / 5 ・ 色の四角をタップで濃さを変更</small></div>
        <div class="lvls">${levelsHTML()}</div>
        ${draft.levels.length < 5 ? '<button class="add-row" data-act="add-level">＋ 達成度を追加</button>' : ''}
        <div style="height:10px"></div>${previewHTML()}
      </div>
      ${isNew ? '' : '<div class="fl"><button class="btn danger" style="width:100%;display:block" data-act="delete">この目標を削除</button></div>'}`;
    makeSortable(sheet.body.querySelector('.lvls'), '.lvl', (items) => {
      const ids = items.map((it) => it.dataset.lid);
      draft.levels.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
      redrawLevels();
    });
  };

  const redrawLevels = () => {
    const box = sheet.body.querySelector('.lvls');
    box.innerHTML = levelsHTML();
    sheet.body.querySelector('.preview').outerHTML = previewHTML();
  };

  const sheet = openSheet({
    full: true,
    head: { title: isNew ? '新しい目標' : '目標を編集', left: 'キャンセル', right: '保存' },
    beforeClose: async () => {
      if (JSON.stringify(draft) === initial) return true;
      return confirmDialog({ title: '変更を保存せずに閉じますか？', ok: '破棄して閉じる', danger: true });
    },
    onRight: async (s) => {
      const nameInput = s.body.querySelector('#gName');
      draft.name = draft.name.trim();
      if (!draft.name) {
        nameInput.classList.remove('err');
        void nameInput.offsetWidth;
        nameInput.classList.add('err');
        nameInput.focus();
        toast('「習慣化したいこと」を入力してください');
        return;
      }
      draft.levels.forEach((l, i) => { l.label = l.label.trim() || `達成度${i + 1}`; });
      if (habit) {
        const remaining = new Set(draft.levels.map((l) => l.id));
        const lost = Object.entries(usedCounts).filter(([id]) => !remaining.has(id)).reduce((a, [, n]) => a + n, 0);
        if (lost && !(await confirmDialog({ title: '削除した達成度の記録があります', message: `削除した達成度で記録していた ${lost}日分は「未達成」に戻ります。よろしいですか？`, ok: '保存する', danger: true }))) return;
      }
      const saved = await store.saveHabit(draft);
      if (state.habits.length === 1) await townData.load().catch((err) => console.error(err));
      s.close({ force: true });
      ui.active = saved.id;
      if (ui.mode === 'all') ui.mode = 'year';
      renderAll();
      requestAnimationFrame(() => snapToActive());
      toast(isNew ? `「${saved.name}」を追加しました` : '保存しました');
    },
  });
  draw();

  sheet.body.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'gName') draft.name = t.value;
    if (t.dataset.label) {
      const l = draft.levels.find((x) => x.id === t.dataset.label);
      if (l) l.label = t.value;
    }
    if (t.id === 'emojiFree' && t.value.trim()) {
      draft.emoji = [...t.value.trim()].slice(0, 2).join('');
      sheet.body.querySelector('.emoji-btn').textContent = draft.emoji;
    }
  });
  sheet.body.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.target.blur(); });
  sheet.body.addEventListener('click', async (e) => {
    const t = e.target;
    if (t.closest('[data-act="emoji"]')) { emojiOpen = !emojiOpen; draw(); return; }
    const em = t.closest('[data-emoji]');
    if (em) { draft.emoji = em.dataset.emoji; emojiOpen = false; draw(); return; }
    const col = t.closest('[data-color]');
    if (col) { draft.color = col.dataset.color; haptic(5); draw(); return; }
    const tog = t.closest('[data-shade-toggle]');
    if (tog) { openShade = openShade === tog.dataset.shadeToggle ? null : tog.dataset.shadeToggle; redrawLevels(); return; }
    const sd = t.closest('[data-shade]');
    if (sd) {
      const l = draft.levels.find((x) => x.id === sd.dataset.for);
      l.shade = Number(sd.dataset.shade);
      haptic(5);
      redrawLevels();
      return;
    }
    const del = t.closest('[data-del]');
    if (del) {
      const l = draft.levels.find((x) => x.id === del.dataset.del);
      const n = usedCounts[l.id] || 0;
      if (n && !(await confirmDialog({ title: `「${l.label}」を削除しますか？`, message: `この達成度で ${n}日分 記録されています。保存すると、その日は「未達成」に戻ります。`, ok: '削除', danger: true }))) return;
      draft.levels = draft.levels.filter((x) => x.id !== l.id);
      draw();
      return;
    }
    if (t.closest('[data-act="add-level"]')) {
      const used = new Set(draft.levels.map((l) => l.shade));
      const shade = [0, 1, 2, 3, 4].find((s) => !used.has(s)) ?? 4;
      const id = store.uid();
      draft.levels.push({ id, label: '', shade });
      draft.levels.sort((a, b) => a.shade - b.shade);
      draw();
      const input = sheet.body.querySelector(`[data-label="${id}"]`);
      input && input.focus();
      return;
    }
    if (t.closest('[data-act="delete"]')) {
      const n = state.records.get(habit.id)?.size || 0;
      const ok = await confirmDialog({
        title: `「${habit.name}」を削除しますか？`,
        message: `${n}日分の記録も削除されます。\n（削除前のデータは「設定 › 自動バックアップ」から復元できます）`,
        ok: '削除する',
        danger: true,
      });
      if (!ok) return;
      await store.deleteHabit(habit.id);
      sheet.close({ force: true });
      renderAll();
      toast('削除しました');
    }
  });
}

// ---------------------------------------------------------------------
//  共有画像シート
// ---------------------------------------------------------------------
/**
 * 共有画像シート
 *   kind: 'month' … 全目標・月まとめ ／ 'year' … 1つの目標・1年分
 */
function openShareSheet(init = {}) {
  const opt = {
    kind: init.kind || 'month',
    size: '4:5',
    ids: new Set(state.habits.map((h) => h.id)),
    habitId: init.habitId || ui.active || state.habits[0]?.id,
    year: ui.year,
    month: ui.month,
  };
  let blob = null;
  let url = null;
  let job = 0;
  const sheet = openSheet({
    full: true,
    head: { title: '共有画像', left: '閉じる', right: '' },
    onClose: () => url && URL.revokeObjectURL(url),
  });
  const draw = () => {
    const isYear = opt.kind === 'year';
    const period = isYear ? `${opt.year}年` : `${opt.year}年${opt.month + 1}月`;
    sheet.body.innerHTML = `
      <div class="seg share-kind"><button class="${!isYear ? 'on' : ''}" data-kind="month">月まとめ（全目標）</button><button class="${isYear ? 'on' : ''}" data-kind="year">1年分（1つの目標）</button></div>
      <div class="share-period"><button class="nav" data-shift="-1" aria-label="前へ">‹</button><b>${period}</b><button class="nav" data-shift="1" aria-label="次へ">›</button></div>
      <div class="share-opts">${Object.entries(SIZES).map(([k, v]) => `<button class="opt-chip ${opt.size === k ? 'on' : ''}" data-size="${k}">${v.label}</button>`).join('')}</div>
      <div class="share-opts">${state.habits.map((h) => {
        const on = isYear ? opt.habitId === h.id : opt.ids.has(h.id);
        return `<button class="opt-chip ${on ? 'on' : ''}" data-id="${h.id}"><i style="background:${baseOf(h.color)}"></i>${esc(h.name)}</button>`;
      }).join('')}</div>
      <p class="sheet-note" style="margin-top:-4px">${isYear ? '画像にする目標を1つ選んでください' : '画像に載せる目標を選べます（複数可）'}</p>
      <div class="share-preview" id="sharePrev"><div class="spinner"></div></div>
      <button class="btn insta" style="width:100%;display:block" data-act="save" disabled>画像を保存・共有</button>
      <p class="hint-text">iPhoneは共有メニューの「画像を保存」で写真アプリに保存できます</p>`;
    build();
  };
  const build = async () => {
    const my = ++job;
    const prev = sheet.body.querySelector('#sharePrev');
    const btn = sheet.body.querySelector('[data-act="save"]');
    btn.disabled = true;
    const ws = state.settings.weekStart;
    let b;
    if (opt.kind === 'year') {
      const habit = store.getHabit(opt.habitId);
      if (!habit) { prev.innerHTML = '<p class="hint-text">目標を選んでください</p>'; return; }
      prev.innerHTML = '<div class="spinner"></div>';
      b = await renderYearImage({ habit, year: opt.year, size: opt.size, weekStart: ws });
    } else {
      const habits = state.habits.filter((h) => opt.ids.has(h.id));
      if (!habits.length) { prev.innerHTML = '<p class="hint-text">目標を1つ以上選んでください</p>'; return; }
      prev.innerHTML = '<div class="spinner"></div>';
      b = await renderShareImage({ habits, year: opt.year, month: opt.month, size: opt.size, weekStart: ws });
    }
    if (my !== job) return;
    blob = b;
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(b);
    prev.innerHTML = `<img src="${url}" alt="共有画像のプレビュー">`;
    btn.disabled = false;
  };
  const fileName = () => {
    if (opt.kind === 'year') {
      const h = store.getHabit(opt.habitId);
      const name = (h ? h.name : '').replace(/[\\/:*?"<>|\s]+/g, '_');
      return `365masu-${name}-${opt.year}.png`;
    }
    return `365masu-${opt.year}-${String(opt.month + 1).padStart(2, '0')}.png`;
  };
  sheet.body.addEventListener('click', async (e) => {
    const k = e.target.closest('[data-kind]');
    if (k) { opt.kind = k.dataset.kind; haptic(5); draw(); return; }
    const sh = e.target.closest('[data-shift]');
    if (sh) {
      const dir = Number(sh.dataset.shift);
      if (opt.kind === 'year') opt.year += dir;
      else {
        opt.month += dir;
        if (opt.month < 0) { opt.month = 11; opt.year--; }
        if (opt.month > 11) { opt.month = 0; opt.year++; }
      }
      draw();
      return;
    }
    const s = e.target.closest('[data-size]');
    if (s) { opt.size = s.dataset.size; draw(); return; }
    const g = e.target.closest('[data-id]');
    if (g) {
      if (opt.kind === 'year') {
        opt.habitId = g.dataset.id;
        sheet.body.querySelectorAll('[data-id]').forEach((c) => c.classList.toggle('on', c === g));
      } else {
        if (opt.ids.has(g.dataset.id)) opt.ids.delete(g.dataset.id); else opt.ids.add(g.dataset.id);
        g.classList.toggle('on');
      }
      build();
      return;
    }
    if (e.target.closest('[data-act="save"]') && blob) {
      const r = await saveFile(blob, fileName(), { title: '365マス' });
      if (r === 'downloaded') toast('画像を保存しました');
    }
  });
  draw();
}

// ---------------------------------------------------------------------
//  設定シート
// ---------------------------------------------------------------------
function fmtDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
}

async function exportBackup() {
  const snap = await db.exportSnapshot('export');
  snap.appVersion = APP_VERSION;
  const blob = new Blob([JSON.stringify(snap, null, 1)], { type: 'application/json' });
  const name = `365masu-backup-${todayKey()}.json`;
  const r = await saveFile(blob, name, { title: '365マス バックアップ' });
  if (r === 'cancelled') return false;
  await store.updateDevice({ lastBackupAt: new Date().toISOString() });
  toast('バックアップを書き出しました');
  renderBanner();
  return true;
}

function pickFile() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.onchange = () => resolve(input.files[0] || null);
    input.click();
  });
}

async function importBackup() {
  const file = await pickFile();
  if (!file) return false;
  let snap;
  try {
    snap = db.migrateSnapshot(JSON.parse(await file.text()));
  } catch (err) {
    await alertDialog('読み込めませんでした', err instanceof SyntaxError ? 'ファイルが壊れているか、バックアップファイルではありません。' : err.message);
    return false;
  }
  const ok = await confirmDialog({
    title: 'バックアップを読み込みますか？',
    message: `目標 ${snap.data.habits.length}件・記録 ${snap.data.habitRecords.length}日分\n（${fmtDateTime(snap.exportedAt)} に書き出し）\n\n今のデータは、このバックアップの内容に置き換わります。今のデータは自動バックアップに残るので、あとから戻すこともできます。`,
    ok: '読み込む',
  });
  if (!ok) return false;
  await db.replaceWithSnapshot(snap, 'バックアップ読み込み前の自動バックアップ');
  await loadAll();
  renderAll();
  toast('バックアップを読み込みました');
  return true;
}

async function openBackupList() {
  const list = await db.listBackups();
  const sheet = openSheet({
    head: { title: '自動バックアップ', left: '', right: '閉じる' },
    onRight: (s) => s.close(),
    html: `<p class="sheet-note">目標の削除・バックアップの読み込み・アプリのデータ形式の更新の前に、自動でこの端末内に保存されます（最新8件）。</p>
      ${list.length ? `<div class="group">${list.map((b) => `<button class="srow" data-bk="${b.id}"><span class="k">${fmtDateTime(b.createdAt)}<small>${esc(b.reason || '')}<br>目標 ${b.habits}件・記録 ${b.records}日分</small></span><span class="chev">›</span></button>`).join('')}</div>` : '<p class="hint-text">まだ自動バックアップはありません</p>'}`,
  });
  sheet.body.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-bk]');
    if (!b) return;
    const ok = await confirmDialog({ title: 'この時点に戻しますか？', message: '今のデータは、戻す前に自動バックアップされます。', ok: '復元する' });
    if (!ok) return;
    const snap = await db.getBackupSnapshot(Number(b.dataset.bk));
    await db.replaceWithSnapshot(snap, '復元前の自動バックアップ');
    await loadAll();
    sheet.close();
    renderAll();
    toast('復元しました');
  });
}

async function openSettings() {
  const persisted = await db.isPersisted();
  const sheet = openSheet({ full: true, head: { title: '設定', left: '', right: '閉じる' }, onRight: (s) => s.close() });
  const draw = () => {
    const last = state.device.lastBackupAt;
    const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
    sheet.body.innerHTML = `
      <div class="sec"><h4>表示</h4><div class="group">
        <div class="srow"><span class="k">週の始まり</span><div class="seg"><button class="${state.settings.weekStart === 0 ? 'on' : ''}" data-ws="0">日曜</button><button class="${state.settings.weekStart === 1 ? 'on' : ''}" data-ws="1">月曜</button></div></div>
      </div></div>
      <div class="sec"><h4>データとバックアップ</h4><div class="group">
        <button class="srow" data-act="export"><span class="k">バックアップを書き出す<small>${last ? `前回：${fmtDateTime(last)}` : 'まだ書き出していません'}</small></span><span class="chev">›</span></button>
        <button class="srow" data-act="import"><span class="k">バックアップから読み込む<small>機種変更・データの引っ越しに</small></span><span class="chev">›</span></button>
        <button class="srow" data-act="backups"><span class="k">自動バックアップ<small>削除や読み込みの前の状態に戻せます</small></span><span class="chev">›</span></button>
        <div class="srow"><span class="k">データの保存状態<small>${persisted ? 'ブラウザが勝手にデータを消さないよう保護されています' : 'ホーム画面に追加して使うと、より安全に保存されます'}</small></span><span class="badge ${persisted ? 'ok' : 'warn'}">${persisted ? '保護中' : '通常'}</span></div>
      </div>
      <p class="sheet-note" style="margin-top:8px">データはこの端末の中だけに保存されます。アプリをアップデートしてもデータはそのまま残ります。アプリ（ホーム画面のアイコン）を削除したり、ブラウザのサイトデータを消したりするとデータも消えるので、ときどきバックアップを書き出しておくと安心です。</p></div>
      <div class="sec"><h4>ホーム画面に追加する方法</h4><div class="group"><div class="help">${isIOS
        ? '<b>iPhone / iPad</b>：Safariでこのページを開き、下の共有ボタン（□↑）→「ホーム画面に追加」'
        : '<b>Android</b>：Chromeでこのページを開き、右上のメニュー（⋮）→「アプリをインストール」または「ホーム画面に追加」'}</div></div></div>
      <div class="sec"><h4>このアプリについて</h4><div class="group">
        <div class="srow"><span class="k">バージョン</span><span class="v">${APP_VERSION}（データ形式 v${db.FORMAT_VERSION}）</span></div>
        <button class="srow" data-act="update"><span class="k">アップデートを確認</span><span class="chev">›</span></button>
        <div class="srow"><span class="k">フォント<small>Noto Sans JP（SIL Open Font License 1.1）</small></span></div>
      </div></div>`;
  };
  draw();
  sheet.body.addEventListener('click', async (e) => {
    const ws = e.target.closest('[data-ws]');
    if (ws) { await store.updateSettings({ weekStart: Number(ws.dataset.ws) }); draw(); renderAll(); return; }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'export') { if (await exportBackup()) draw(); }
    if (act === 'import') { if (await importBackup()) sheet.close(); }
    if (act === 'backups') openBackupList();
    if (act === 'update') checkForUpdate(true);
  });
}

// ---------------------------------------------------------------------
//  バックアップのおすすめ表示
// ---------------------------------------------------------------------
function renderBanner() {
  const el = $('#banner');
  const first = store.firstRecordDate();
  const d = state.device;
  const daysSince = (iso) => (iso ? (Date.now() - new Date(iso)) / 86400000 : Infinity);
  const show = first && diffDays(first, todayKey()) >= 14 && daysSince(d.lastBackupAt) >= 30 && daysSince(d.backupNudgeAt) >= 7 && ui.mode !== 'all';
  el.innerHTML = show
    ? `<div class="banner"><p>${d.lastBackupAt ? '前回のバックアップから30日以上たちました。' : '記録が増えてきました。'}バックアップを書き出しておくと安心です。</p><button class="b-act" data-act="banner-export">書き出す</button><button class="b-x" data-act="banner-close" aria-label="閉じる">×</button></div>`
    : '';
}
$('#banner').addEventListener('click', async (e) => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'banner-export') await exportBackup();
  if (act === 'banner-close') { await store.updateDevice({ backupNudgeAt: new Date().toISOString() }); renderBanner(); }
});

// ---------------------------------------------------------------------
//  画面全体のタップ処理
// ---------------------------------------------------------------------
document.getElementById('app').addEventListener('click', (e) => {
  const t = e.target;
  const cell = t.closest('[data-d]');
  if (cell && pager.contains(cell)) {
    const key = cell.dataset.d;
    if (key > todayKey()) { toast('未来の日はまだ記録できません'); return; }
    const page = cell.closest('.page');
    openDaySheet(page.dataset.habit, key);
    return;
  }
  const bulk = t.closest('[data-bulk]');
  if (bulk) {
    if (bulk.dataset.bulk > todayKey()) { toast('未来の日はまだ記録できません'); return; }
    openBulkSheet(bulk.dataset.bulk);
    return;
  }
  const m = t.closest('[data-month]');
  if (m) { ui.month = Number(m.dataset.month); ui.mode = 'month'; haptic(5); renderAll(); return; }
  const mode = t.closest('[data-mode]');
  if (mode) { setMode(mode.dataset.mode); return; }
  const tab = t.closest('[data-tab]');
  if (tab) { goToHabit(Number(tab.dataset.tab)); return; }
  const tpl = t.closest('[data-tpl]');
  if (tpl) { openEditor(null, TEMPLATES[Number(tpl.dataset.tpl)]); return; }
  const act = t.closest('[data-act]')?.dataset.act;
  switch (act) {
    case 'prev': shiftPeriod(-1); break;
    case 'next': shiftPeriod(1); break;
    case 'today': goToday(); break;
    case 'edit': openEditor(activeHabit()); break;
    case 'goals': openGoalList(); break;
    case 'new': openEditor(null); break;
    case 'share': openShareSheet({ kind: 'month' }); break;
    case 'share-year': openShareSheet({ kind: 'year', habitId: activeHabit()?.id }); break;
    case 'bulk-today': openBulkSheet(todayKey()); break;
    default: break;
  }
});
$('#settingsBtn').addEventListener('click', openSettings);

// 日付が変わったら（アプリを開きっぱなしで翌日になった等）描き直す
function checkDayChange() {
  const t = todayKey();
  if (t !== lastToday) {
    lastToday = t;
    const d = keyToDate(t);
    ui.year = d.getFullYear();
    ui.month = d.getMonth();
    renderAll();
    townView.refresh();
  }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkDayChange(); });
setInterval(checkDayChange, 60 * 1000);

// ---------------------------------------------------------------------
//  アプリのアップデート（Service Worker）
//  ※アップデートで入れ替わるのはアプリ本体だけ。データ（IndexedDB）はそのまま。
// ---------------------------------------------------------------------
let swReg = null;
function promptUpdate(worker) {
  toast('新しいバージョンがあります', {
    action: '更新する',
    duration: 15000,
    onAction: () => worker.postMessage({ type: 'SKIP_WAITING' }),
  });
}
async function checkForUpdate(manual) {
  if (!swReg) { if (manual) toast('この環境ではアップデート確認ができません'); return; }
  try {
    await swReg.update();
    if (swReg.waiting) promptUpdate(swReg.waiting);
    else if (manual && !swReg.installing) toast('最新のバージョンです');
  } catch {
    if (manual) toast('確認できませんでした（オフラインかもしれません）');
  }
}
async function registerSW() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  try {
    swReg = await navigator.serviceWorker.register('sw.js');
    if (swReg.waiting && navigator.serviceWorker.controller) promptUpdate(swReg.waiting);
    swReg.addEventListener('updatefound', () => {
      const w = swReg.installing;
      w && w.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) promptUpdate(w);
      });
    });
    // 初回インストール時（もともと制御されていない）には再読み込みしない
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloaded || !hadController) return;
      reloaded = true;
      location.reload();
    });
  } catch (err) {
    console.warn('SW registration failed', err);
  }
}

// ---------------------------------------------------------------------
//  起動
// ---------------------------------------------------------------------
async function boot() {
  db.onBlocked(() => toast('別のタブで「365マス」が開いています。そちらを閉じてください', { duration: 8000 }));
  try {
    await db.openDB();
    await loadAll();
  } catch (err) {
    console.error(err);
    welcome.hidden = false;
    if (err && err.name === 'VersionError') {
      // データの方が新しい形式（古いアプリが開かれている）→ アプリ本体を最新にする
      welcome.innerHTML = `<h1>アプリの更新が必要です</h1><p class="lead">データは新しいバージョンのアプリで保存されています。データはそのまま残っているので安心してください。<br>下のボタンでアプリを最新にします。</p><button class="btn dark" style="display:block;width:100%" id="forceUpdate">アプリを最新にする</button>`;
      document.getElementById('forceUpdate').onclick = async () => {
        try {
          for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
          for (const k of await caches.keys()) if (k.startsWith('shell-')) await caches.delete(k);
        } catch { /* noop */ }
        location.reload();
      };
      return;
    }
    welcome.innerHTML = `<h1>データを開けませんでした</h1><p class="lead">プライベートブラウズでは保存できない場合があります。通常のモードで開き直してください。<br><small>${esc(err && err.message)}</small></p>`;
    return;
  }
  renderAll();
  // スワイプ位置を確実に合わせる
  requestAnimationFrame(() => snapToActive());
  registerSW();
  setTimeout(() => townView.preloadFonts().catch(() => {}), 2500);
}

boot();

// デバッグ・テスト用（ブラウザのコンソールから確認できる）
window.__habit365 = { state, ui, store, db, townData, townView, renderAll, sheetOpen };
