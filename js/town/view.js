// 「365の道」の画面：町を見る / かざる / さんぽ / お店 / 1年の地図 / 画像で共有
import { state, levelOf, getRecord } from '../store.js';
import { shadesOf } from '../colors.js';
import { todayKey, formatJP } from '../dates.js';
import { esc, haptic, openSheet, openScreen, toast, clearToast, saveFile } from '../ui.js';
import { SIZES, ensureFonts, rr, fit } from '../share.js';
import { SP, THEMES, FRIENDS, FACE_X, themeOf, iconHTML, spritePx, spriteCanvas, SOX, SOY, TW, TH } from './sprites.js';
import * as T from './data.js';
import { town } from './data.js';
import { W, H, project, unproject, GROUNDS, makeCanvas, paintGround, paintItems, townCanvas } from './render.js';

const curMonth = () => todayKey().slice(0, 7);
const addMonth = (mk, n) => { const [y, m] = T.parseMonth(mk); const d = new Date(y, m - 1 + n, 1); return T.monthKey(d.getFullYear(), d.getMonth()); };
const monthLabel = (mk) => { const [y, m] = T.parseMonth(mk); return `${y}年${m}月`; };
const coinHTML = (s = 1.5) => iconHTML('coin', s);
const clone = (o) => JSON.parse(JSON.stringify(o));

const ICON = {
  moon: '<svg viewBox="0 0 24 24" width="19" height="19"><path fill="currentColor" d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z"/></svg>',
  sun: '<svg viewBox="0 0 24 24" width="20" height="20"><circle cx="12" cy="12" r="4.6" fill="currentColor"/><path stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4"/></svg>',
  share: '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M12 2.5 7.5 7l1.4 1.4L11 6.3V15h2V6.3l2.1 2.1L16.5 7 12 2.5ZM5 11v9.5h14V11h-3v2h1v5.5H7V13h1v-2H5Z"/></svg>',
  undo: '<svg viewBox="0 0 24 24" width="19" height="19"><path fill="currentColor" d="M9 5 3.5 10.5 9 16v-3.6h5a3.3 3.3 0 0 1 0 6.6H9v2h5a5.3 5.3 0 0 0 0-10.6H9V5Z"/></svg>',
};

let current = null; // 開いている町の画面
export const isOpen = () => !!current;
/** 日付が変わった・データが入れ替わったとき */
export const refresh = () => current && current.reload();

export async function openTown(mk = curMonth()) {
  if (current) return;
  await T.ensureMonth(curMonth());
  if (current) return;
  let month = await T.ensureMonth(mk);
  let mode = 'view'; // view | edit | walk
  let road = T.roadOf(mk);
  let raf = 0;
  let dirtyG = true;
  let dirtyW = true;
  const cam = { s: 2, x: W / 2, y: H / 2 };
  const ground = makeCanvas();
  const world = makeCanvas();
  let vw = 0;
  let vh = 0;
  let dpr = 1;
  const big = makeCanvas(1, 1); // 拡大用の下書き
  const snap = (s) => Math.max(1, Math.round(s * dpr)) / dpr; // 1ドットが画面のちょうど何画素かになる倍率

  const scr = openScreen({
    className: 'town' + (town.meta.night ? ' night' : ''),
    label: '365の道',
    html: `<i class="cloud c1">${iconHTML('cloud', 2)}</i><i class="cloud c2">${iconHTML('cloud', 1.5)}</i><canvas class="tw-canvas" aria-label="町の絵"></canvas>
      <div class="tw-pop" hidden></div><div class="tw-bubble" hidden></div>
      <header class="tw-top"></header><div class="tw-side"></div><footer class="tw-bottom"></footer>`,
    beforeClose: () => {
      if (mode === 'edit') { finishEdit(); return false; }
      if (mode === 'walk') { stopWalk(); return false; }
      return true;
    },
    onClose: () => {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(walkRaf);
      ro.disconnect();
      current = null;
      window.dispatchEvent(new Event('town:closed'));
    },
  });
  const el = scr.el;
  const cv = el.querySelector('canvas');
  const ctx = cv.getContext('2d');
  const topEl = el.querySelector('.tw-top');
  const sideEl = el.querySelector('.tw-side');
  const bottomEl = el.querySelector('.tw-bottom');
  const popEl = el.querySelector('.tw-pop');
  const bubble = el.querySelector('.tw-bubble');

  // ---------------- 描画 ----------------
  let held = null; // かざる：手に持っている物 { it, from, touched }
  let car = null; // さんぽ：車
  const need = (g) => {
    if (g) dirtyG = true;
    dirtyW = true;
    draw();
  };
  const draw = () => { if (!raf) raf = requestAnimationFrame(paint); };
  // 画面の下がパネルで隠れている分だけ、中心を上にずらす
  const centerY = () => (mode === 'edit' ? (vh - bottomEl.offsetHeight + 50) / 2 : vh / 2);
  const toScreen = (px, py) => [vw / 2 + (px - cam.x) * cam.s, centerY() + (py - cam.y) * cam.s];
  const toWorld = (sx, sy) => [(sx - vw / 2) / cam.s + cam.x, (sy - centerY()) / cam.s + cam.y];

  function paint() {
    raf = 0;
    if (!vw) return;
    if (dirtyG) { paintGround(ground, month.ground, road); dirtyG = false; }
    if (dirtyW) {
      const w = world.getContext('2d');
      w.clearRect(0, 0, W, H);
      w.drawImage(ground, 0, 0);
      paintItems(world, { items: month.items, skip: held && held.from, car, night: town.meta.night && mode !== 'edit' });
      dirtyW = false;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, vw, vh);
    const [ox, oy] = toScreen(0, 0);
    drawDots(world, ox, oy);
    if (mode === 'edit') paintEdit();
  }

  /**
   * ドット絵を今の倍率で描く。半端な倍率のままだと1ドットの太さがばらついて形が崩れるので、
   * いったん整数倍に拡大してから、ちょうどの大きさになめらかに縮める。
   */
  function drawDots(src, sx, sy) {
    const S = cam.s * dpr;
    const k = Math.max(1, Math.ceil(S - 0.01));
    const X = Math.round(sx * dpr);
    const Y = Math.round(sy * dpr);
    const x0 = Math.max(0, Math.floor(-X / S));
    const y0 = Math.max(0, Math.floor(-Y / S));
    const w = Math.min(src.width, Math.ceil((cv.width - X) / S)) - x0;
    const h = Math.min(src.height, Math.ceil((cv.height - Y) / S)) - y0;
    if (w <= 0 || h <= 0) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (k - S < 0.011) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(src, x0, y0, w, h, X + x0 * k, Y + y0 * k, w * k, h * k);
    } else {
      if (big.width < w * k) big.width = w * k;
      if (big.height < h * k) big.height = h * k;
      const b = big.getContext('2d');
      b.imageSmoothingEnabled = false;
      b.clearRect(0, 0, w * k, h * k);
      b.drawImage(src, x0, y0, w, h, 0, 0, w * k, h * k);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(big, 0, 0, w * k, h * k, X + x0 * S, Y + y0 * S, w * S, h * S);
    }
    ctx.restore();
  }

  function quad(x, y) {
    ctx.beginPath();
    [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]].forEach(([a, b], i) => {
      const p = toScreen(...project(a, b));
      if (i) ctx.lineTo(...p); else ctx.moveTo(...p);
    });
    ctx.closePath();
  }

  function paintEdit() {
    ctx.strokeStyle = 'rgba(255,255,255,.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i <= T.N; i++) {
      ctx.moveTo(...toScreen(...project(i, 0)));
      ctx.lineTo(...toScreen(...project(i, T.N)));
      ctx.moveTo(...toScreen(...project(0, i)));
      ctx.lineTo(...toScreen(...project(T.N, i)));
    }
    ctx.stroke();
    if (!held) { popEl.hidden = true; return; }
    const { it } = held;
    const ok = T.canPlace(month, it, held.from);
    const [w, d] = T.footprint(it);
    for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) {
      quad(it.x + i, it.y + j);
      ctx.fillStyle = ok ? 'rgba(255,214,90,.85)' : 'rgba(230,70,60,.7)';
      ctx.fill();
    }
    const [px, py] = project(it.x, it.y);
    const [sx, sy] = toScreen(px - SOX, py - SOY - 4);
    ctx.globalAlpha = ok ? 1 : 0.65;
    drawDots(spriteCanvas(it.i, it.f), sx, sy);
    ctx.globalAlpha = 1;
    // 正面がどちらかを示す矢印（前後の形が同じ物でも向きが分かるように）
    {
      const F = (FACE_X.has(it.i) ? [[1, 0], [0, 1], [-1, 0], [0, -1]] : [[0, 1], [1, 0], [0, -1], [-1, 0]])[it.f];
      const mx = it.x + w / 2 + F[0] * (w / 2 + 0.42);
      const my = it.y + d / 2 + F[1] * (d / 2 + 0.42);
      const pt = (a, b) => toScreen(...project(mx + F[0] * a - F[1] * b, my + F[1] * a + F[0] * b));
      ctx.beginPath();
      ctx.moveTo(...pt(0.26, 0));
      ctx.lineTo(...pt(-0.2, 0.34));
      ctx.lineTo(...pt(-0.2, -0.34));
      ctx.closePath();
      ctx.fillStyle = '#2B2622';
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    // 操作ボタンは持っている物のすぐ上（画面の外に出ないように）
    popEl.hidden = false;
    popEl.classList.toggle('ng', !ok);
    const [cx, cy] = toScreen(px + ((w - d) * TW) / 2, py - topOf(it));
    const half = popEl.offsetWidth / 2 + 8;
    popEl.style.left = `${Math.max(half, Math.min(vw - half, cx))}px`;
    popEl.style.top = `${Math.max(topEl.offsetHeight + 50, cy - 12)}px`;
  }
  const tops = {};
  /** 絵の高さ（原点から上に何ドットあるか） */
  function topOf(it) {
    if (tops[it.i] === undefined) { const p = spritePx(it.i); tops[it.i] = SOY - Math.floor(p.b.findIndex((v) => v) / p.w); }
    return tops[it.i];
  }

  const minScale = () => Math.min(1.2, (vw / W) * 0.98);
  function clampCam() {
    cam.s = Math.max(minScale(), Math.min(5, cam.s));
    cam.x = Math.max(20, Math.min(W - 20, cam.x));
    cam.y = Math.max(20, Math.min(H - 10, cam.y));
  }
  /** はじめは「今日の道」と町の真ん中の間あたりを映す */
  function homeCam() {
    const path = T.pathOf(mk);
    const d = mk === curMonth() ? Number(todayKey().slice(8)) : 16;
    const [a, b] = project(...path[d - 1]);
    cam.s = snap(Math.min(3, Math.max(1.7, vw / 215)));
    cam.x = W / 2 + (a - W / 2) * 0.45;
    cam.y = H / 2 + 14 + (b - H / 2) * 0.45;
    clampCam();
  }

  const ro = new ResizeObserver(() => {
    const first = !vw;
    vw = el.clientWidth;
    vh = el.clientHeight;
    dpr = Math.min(3, window.devicePixelRatio || 1);
    cv.width = Math.round(vw * dpr);
    cv.height = Math.round(vh * dpr);
    if (first) homeCam();
    clampCam();
    paint();
  });
  ro.observe(el);

  // ---------------- 上下のボタン ----------------
  const minMonth = () => `${T.firstMonth().slice(0, 4)}-01`;
  function chrome() {
    el.dataset.mode = mode;
    el.classList.toggle('night', !!town.meta.night && mode !== 'edit');
    if (mode === 'view') {
      const n = T.paintedDays(mk);
      topEl.innerHTML = `<button class="tw-rb" data-t="close" aria-label="町を閉じる">×</button>
        <div class="tw-title"><div><button data-t="prev" aria-label="前の月" ${mk <= minMonth() ? 'disabled' : ''}>‹</button><b>${monthLabel(mk)}</b><button data-t="next" aria-label="次の月" ${mk >= curMonth() ? 'disabled' : ''}>›</button></div>
        <small>${n ? `${n}日分の道ができた` : 'マスを塗ると、道がのびていく'}</small></div>
        <button class="tw-coin" data-t="shop" aria-label="コイン ${T.coins()}枚。お店を開く">${coinHTML()}<b>${T.coins().toLocaleString()}</b></button>`;
      sideEl.innerHTML = `<button class="tw-rb" data-t="night" aria-label="${town.meta.night ? '昼にする' : '夜にする'}">${town.meta.night ? ICON.sun : ICON.moon}</button>
        <button class="tw-rb" data-t="share" aria-label="町を画像で共有">${ICON.share}</button>`;
      bottomEl.innerHTML = `<div class="tw-bar"><button class="btn" data-t="map">1年の地図</button><button class="btn" data-t="shop">お店</button><button class="btn walk" data-t="walk">さんぽ</button><button class="btn dark" data-t="edit">かざる</button></div>`;
    } else if (mode === 'edit') {
      topEl.innerHTML = `<button class="tw-rb" data-t="undo" aria-label="ひとつ戻す" ${history_.length ? '' : 'disabled'}>${ICON.undo}</button>
        <div class="tw-title"><b>かざる</b></div><button class="tw-pill" data-t="auto">おまかせ</button><button class="tw-pill dark" data-t="done">できた</button>`;
      sideEl.innerHTML = '';
    }
  }

  async function go(next) {
    if (next < minMonth() || next > curMonth()) return;
    month = await T.ensureMonth(next);
    mk = next;
    road = T.roadOf(mk);
    homeCam();
    chrome();
    need(true);
  }

  // ---------------- かざる ----------------
  let history_ = [];
  let tab = 'all';
  let brush = null; // 地面を塗っているときの種類
  const snapshot = () => { history_.push(clone(month)); if (history_.length > 60) history_.shift(); };

  function startEdit() {
    mode = 'edit';
    history_ = [];
    held = null;
    brush = null;
    if (tab === 'ground') tab = 'all';
    bottomEl.innerHTML = '<div class="tw-tray"><div class="tw-tabs" role="tablist"></div><div class="tw-items"></div><p class="tw-hint"></p></div>';
    chrome();
    tray();
    need();
  }
  function finishEdit() {
    settle();
    clearToast();
    mode = 'view';
    brush = null;
    popEl.hidden = true;
    chrome();
    need();
  }
  const TABS = [['all', 'もちもの'], ...Object.entries(THEMES).map(([k, t]) => [k, t.s]), ['friend', 'なかま'], ['ground', '地面']];
  function tray(keepScroll) {
    const box = bottomEl.querySelector('.tw-items');
    if (!box) return;
    const left = keepScroll ? box.scrollLeft : 0;
    const tabsBox = bottomEl.querySelector('.tw-tabs');
    const tl = tabsBox.scrollLeft;
    tabsBox.innerHTML = TABS.map(([k, n]) => `<button class="tab ${k === tab ? 'on' : ''}" role="tab" aria-selected="${k === tab}" data-tab="${k}">${n}</button>`).join('');
    tabsBox.scrollLeft = tl;
    const hint = bottomEl.querySelector('.tw-hint');
    if (tab === 'ground') {
      box.innerHTML = Object.entries(GROUNDS).map(([k, g]) => `<button class="ti gr ${brush === k ? 'on' : ''}" data-brush="${k}"><i style="background:linear-gradient(135deg,${g.c[0]} 50%,${g.c[1]} 50%)"></i><span>${g.n}</span></button>`).join('');
      hint.textContent = '指でなぞって塗る ・ 2本指で町を動かす';
    } else {
      const inv = T.inventory();
      const ids = [...T.ALL_ITEMS, ...FRIENDS].filter((id) => inv[id] && (tab === 'all' || (tab === 'friend' ? FRIENDS.includes(id) : themeOf(id) === tab)));
      box.innerHTML = ids.length
        ? ids.map((id) => `<button class="ti ${held && held.it.i === id ? 'on' : ''}" data-item="${id}" aria-label="${SP[id].n} ${inv[id]}個">${iconHTML(id, 1.5, 54)}<span>${SP[id].n}</span><small>×${inv[id]}</small></button>`).join('')
        : `<p class="tw-empty">${tab === 'friend' ? `ひと月に${T.FRIEND_DAYS}日分の道ができると、動物が遊びに来ます` : 'ここは空っぽ。マスを塗ると届きます'}</p>`;
      hint.textContent = held ? 'ドラッグか、マスをタップして場所を決める' : '下から選んで置く ・ 町の物をタップすると動かせる';
    }
    box.scrollLeft = left;
  }
  const saveMonth = () => T.saveMonth(month).catch(() => toast('保存できませんでした。空き容量を確認してください'));

  function hold(it, from) {
    held = { it: { ...it }, from, touched: true };
    popEl.innerHTML = '<button data-t="flip" aria-label="向きを90度変える">回す</button><button data-t="stow">しまう</button><button class="ok" data-t="place">ここに置く</button>';
    haptic(8);
    tray(true);
    need();
  }
  function holdFromTray(id) {
    settle();
    const [x, y] = unproject(...toWorld(vw / 2, centerY()));
    const it = { i: id, x: 0, y: 0, f: 0 };
    const at = T.nearestFree(month, it, Math.floor(x), Math.floor(y));
    if (!at) { toast('置ける場所がありません。何かをしまってみてください'); return; }
    hold({ ...it, x: at.x, y: at.y }, null);
  }
  /** 持っている物を置く。同じ物が残っていれば、続けて持つ */
  function place() {
    if (!held) return;
    const { it, from } = held;
    if (!T.canPlace(month, it, from)) { haptic(30); toast('ここには置けません'); return; }
    snapshot();
    if (from) month.items[month.items.indexOf(from)] = { ...it };
    else month.items.push({ ...it });
    haptic(12);
    const more = !from && T.inventory()[it.i];
    held = null;
    if (more) {
      const [w] = T.footprint(it);
      const at = T.nearestFree(month, it, it.x + w, it.y);
      if (at) { hold({ ...it, x: at.x, y: at.y }, null); held.touched = false; }
    }
    saveMonth();
    chrome();
    tray(true);
    need();
  }
  function stow() {
    if (!held) return;
    if (held.from) {
      snapshot();
      month.items.splice(month.items.indexOf(held.from), 1);
      saveMonth();
    }
    held = null;
    chrome();
    tray(true);
    need();
  }
  /** 持ったまま別の操作をしたとき：置ける場所なら置く。だめなら元のまま */
  function settle() {
    if (!held) return;
    const { it, from, touched } = held;
    const moved = !from || from.x !== it.x || from.y !== it.y || from.f !== it.f;
    if (touched && moved && T.canPlace(month, it, from)) {
      snapshot();
      if (from) month.items[month.items.indexOf(from)] = { ...it };
      else month.items.push({ ...it });
      saveMonth();
    }
    held = null;
    popEl.hidden = true;
    chrome();
    tray(true);
    need();
  }
  function moveHeld(x, y) {
    const [w, d] = T.footprint(held.it);
    const nx = Math.max(0, Math.min(T.N - w, x));
    const ny = Math.max(0, Math.min(T.N - d, y));
    if (nx === held.it.x && ny === held.it.y) return;
    held.it.x = nx;
    held.it.y = ny;
    held.touched = true;
    haptic(3);
    draw();
  }
  function undo() {
    if (held) { held = null; popEl.hidden = true; }
    const prev = history_.pop();
    if (prev) { month = prev; saveMonth(); }
    chrome();
    tray(true);
    need(true);
  }
  function auto() {
    settle();
    const inv = T.inventory();
    const ids = Object.entries(inv).flatMap(([id, n]) => Array(n).fill(id)).sort(() => Math.random() - 0.5).slice(0, 10);
    if (!ids.length) { toast('もちものが空っぽです'); return; }
    snapshot();
    const n = T.autoPlace(month, ids);
    if (!n) { history_.pop(); toast('置ける場所がありません'); return; }
    saveMonth();
    haptic(12);
    chrome();
    tray(true);
    need();
    toast(`${n}個 かざりました`, { action: '元に戻す', onAction: () => { if (mode === 'edit') undo(); } });
  }

  // 絵のドットで当たり判定（手前から）
  function hitSprite(it, wx, wy) {
    const [a, b] = project(it.x, it.y);
    const p = spritePx(it.i, it.f);
    const x = Math.round(wx - a + SOX);
    const y = Math.round(wy - b + SOY);
    for (const [i, j] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]]) {
      if (x + i >= 0 && x + i < p.w && y + j >= 0 && y + j < p.h && p.b[(y + j) * p.w + x + i]) return true;
    }
    return false;
  }
  function itemAt(wx, wy) {
    const near = (it) => { const [w, d] = T.footprint(it); return it.x + it.y + (w + d) / 2; };
    return [...month.items].sort((a, b) => near(b) - near(a)).find((it) => hitSprite(it, wx, wy)) || null;
  }

  function paintBrush(sx, sy) {
    const [x, y] = unproject(...toWorld(sx, sy)).map(Math.floor);
    if (x < 0 || y < 0 || x >= T.N || y >= T.N) return;
    const i = y * T.N + x;
    if (month.ground[i] === brush) return;
    month.ground = month.ground.slice(0, i) + brush + month.ground.slice(i + 1);
    stroke.changed = true;
    need(true);
  }

  // ---------------- 指の操作 ----------------
  const pts = new Map();
  let g = null; // { type:'pan'|'held'|'brush'|'pinch' }
  let stroke = { changed: false };
  const local = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

  cv.addEventListener('pointerdown', (e) => {
    const p = local(e);
    pts.set(e.pointerId, p);
    try { cv.setPointerCapture(e.pointerId); } catch { /* noop */ }
    if (mode === 'walk') return;
    if (pts.size === 2) {
      if (g && g.type === 'brush') endStroke();
      const [a, b] = [...pts.values()];
      g = { type: 'pinch', d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: cam.s, w: toWorld((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) };
      return;
    }
    if (pts.size > 2) return;
    g = { type: 'pan', p0: p, x: cam.x, y: cam.y, t: Date.now(), moved: false };
    if (mode === 'edit' && brush) {
      g.type = 'brush';
      stroke = { changed: false, before: clone(month) };
    } else if (held && hitSprite(held.it, ...toWorld(p[0], p[1] + 4 * cam.s))) {
      g.type = 'held';
      const [u, v] = unproject(...toWorld(...p));
      g.off = [held.it.x - u, held.it.y - v];
    }
  });
  cv.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId) || !g) return;
    const p = local(e);
    pts.set(e.pointerId, p);
    if (g.type === 'pinch') {
      if (pts.size < 2) return;
      const [a, b] = [...pts.values()];
      cam.s = (g.s * Math.hypot(a[0] - b[0], a[1] - b[1])) / Math.max(20, g.d);
      clampCam();
      const now = toWorld((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      cam.x += g.w[0] - now[0];
      cam.y += g.w[1] - now[1];
      clampCam();
      draw();
      return;
    }
    if (!g.moved && Math.hypot(p[0] - g.p0[0], p[1] - g.p0[1]) < 7) return;
    if (!g.moved && g.type === 'brush') paintBrush(...g.p0);
    g.moved = true;
    if (g.type === 'brush') paintBrush(...p);
    else if (g.type === 'held') {
      const [u, v] = unproject(...toWorld(...p));
      moveHeld(Math.round(u + g.off[0]), Math.round(v + g.off[1]));
    } else {
      cam.x = g.x - (p[0] - g.p0[0]) / cam.s;
      cam.y = g.y - (p[1] - g.p0[1]) / cam.s;
      clampCam();
      draw();
    }
  });
  function endStroke() {
    if (stroke.changed) {
      history_.push(stroke.before);
      saveMonth();
      chrome();
    }
    stroke = { changed: false };
  }
  const up = (e) => {
    if (!pts.delete(e.pointerId)) return;
    const was = g;
    if (mode === 'walk') { if (e.type === 'pointerup') togglePause(); return; }
    if (!was) return;
    if (was.type === 'pinch') { if (!pts.size) g = null; return; }
    g = null;
    const tap = e.type === 'pointerup' && !was.moved;
    if (was.type === 'brush') {
      if (tap) paintBrush(...was.p0);
      endStroke();
      return;
    }
    if (!tap) return;
    const w = toWorld(...was.p0);
    if (mode === 'view') { const it = itemAt(...w); tapTown(it, w); return; }
    if (mode !== 'edit' || was.type === 'held') return;
    const [x, y] = unproject(...w).map(Math.floor);
    const it = itemAt(...w);
    if (it && (!held || it !== held.from)) { settle(); if (month.items.includes(it)) hold(it, it); return; }
    if (held && x >= 0 && y >= 0 && x < T.N && y < T.N) moveHeld(x, y);
  };
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (mode === 'walk') return;
    const p = local(e);
    const w = toWorld(...p);
    cam.s *= Math.exp(-e.deltaY * 0.002);
    clampCam();
    const n = toWorld(...p);
    cam.x += w[0] - n[0];
    cam.y += w[1] - n[1];
    clampCam();
    draw();
  }, { passive: false });

  /** 見ているとき：道をタップ → その日の記録 ／ 物をタップ → 名前 */
  function tapTown(it, w) {
    const [x, y] = unproject(...w).map(Math.floor);
    const r = road.find((c) => c[0] === x && c[1] === y);
    if (it && !(r && !hitSprite(it, ...w))) { haptic(5); toast(SP[it.i].n); return; }
    if (!r) return;
    if (r[2] === 'future') { toast(`${formatJP(r[3])}：これからの道`); return; }
    haptic(5);
    const list = dayLines(r[3]);
    toast(list.length ? `${formatJP(r[3], false)}：${list.map((l) => `${l.name} ${l.label}`).join(' ／ ')}` : r[2] === 'today' ? '今日のマスを塗ると、ここに道ができます' : `${formatJP(r[3], false)}：花の道`, { color: list.length ? r[2] : null });
  }
  function dayLines(date) {
    return state.habits.flatMap((h) => {
      const lv = levelOf(h, date);
      const note = getRecord(h.id, date)?.note || '';
      return lv || note ? [{ name: h.name, emoji: h.emoji || '', color: lv ? shadesOf(h.color)[lv.level.shade] : null, label: lv ? lv.level.label : '', note }] : [];
    });
  }

  // ---------------- さんぽ ----------------
  let walkRaf = 0;
  let walk = null;
  let speed = 1;
  function startWalk() {
    const today = todayKey();
    const days = road.filter((r) => r[3] <= today);
    if (!days.length) return;
    mode = 'walk';
    walk = { days, i: 0, t: 0, wait: 0, last: performance.now(), paused: false, done: false, view: { ...cam } };
    cam.s = snap(Math.min(3.4, Math.max(2.4, vw / 140)));
    topEl.innerHTML = `<button class="tw-rb" data-t="stop" aria-label="さんぽをやめる">×</button><div class="tw-title"><b>さんぽ中</b></div><button class="tw-pill" data-t="speed">はやさ ×${speed}</button>`;
    sideEl.innerHTML = '';
    bottomEl.innerHTML = `<div class="tw-walk"><div class="tw-days"><span>${Number(days[0][3].slice(8))}日</span><b></b><span>${mk === curMonth() ? '今日' : `${days.length}日`}</span></div><div class="tw-prog"><i></i></div><div class="tw-walk-acts" hidden></div></div>`;
    el.dataset.mode = mode;
    arrive();
    cancelAnimationFrame(walkRaf);
    walkRaf = requestAnimationFrame(step);
  }
  function arrive() {
    const [x, y, c, date] = walk.days[walk.i];
    const nx = walk.days[walk.i + 1] || null;
    const pv = walk.days[walk.i - 1] || null;
    const dir = nx ? dirOf(x, y, nx) : pv ? dirOf(pv[0], pv[1], walk.days[walk.i]) : 0;
    car = { x, y, dir };
    const lines = dayLines(date);
    walk.wait = lines.length ? 1500 + Math.min(1800, lines.reduce((n, l) => n + 250 + l.note.length * 45, 0)) : 0;
    if (c === 'today') walk.wait = 1500;
    if (lines.length || c === 'today') {
      bubble.innerHTML = `<time>${formatJP(date)}</time>${lines.length
        ? lines.slice(0, 4).map((l) => `<div class="bl"><i style="background:${l.color || 'var(--empty)'}"></i><span><b>${esc(l.name)}</b>${l.label ? ` ${esc(l.label)}` : ''}${l.note ? `<em>${esc(l.note.length > 60 ? l.note.slice(0, 60) + '…' : l.note)}</em>` : ''}</span></div>`).join('') + (lines.length > 4 ? `<em>ほか${lines.length - 4}件</em>` : '')
        : '<div class="bl"><span>今日の道は、まだこれから</span></div>'}`;
      bubble.hidden = false;
      bubble.classList.remove('in');
      void bubble.offsetWidth;
      bubble.classList.add('in');
    } else bubble.hidden = true;
    bottomEl.querySelector('.tw-days b').textContent = `${Number(date.slice(8))}日`;
  }
  const dirOf = (x, y, [a, b]) => (a > x ? 0 : b > y ? 1 : a < x ? 2 : 3);
  function step(now) {
    if (!walk) return;
    walkRaf = requestAnimationFrame(step);
    const dt = Math.min(80, now - walk.last) * speed;
    walk.last = now;
    if (!walk.paused && !walk.done) {
      if (walk.wait > 0) walk.wait -= dt;
      else if (walk.i >= walk.days.length - 1) endWalk();
      else {
        bubble.hidden = true;
        walk.t += dt / 430;
        const a = walk.days[walk.i];
        const b = walk.days[walk.i + 1];
        if (walk.t >= 1) { walk.t = 0; walk.i++; arrive(); } else car = { x: a[0] + (b[0] - a[0]) * walk.t, y: a[1] + (b[1] - a[1]) * walk.t, dir: dirOf(a[0], a[1], b) };
      }
    }
    const [px, py] = project(car.x + 0.5, car.y + 0.5);
    const k = 1 - Math.exp(-dt / 160);
    cam.x += (px - cam.x) * k;
    cam.y += (py - 6 - cam.y) * k;
    bottomEl.querySelector('.tw-prog i').style.width = `${walk.days.length > 1 ? ((walk.i + walk.t) / (walk.days.length - 1)) * 100 : 100}%`;
    dirtyW = true;
    cancelAnimationFrame(raf);
    paint();
    if (!bubble.hidden) {
      const [sx, sy] = toScreen(px, py - 34);
      const half = bubble.offsetWidth / 2 + 10;
      bubble.style.left = `${Math.max(half, Math.min(vw - half, sx))}px`;
      bubble.style.top = `${sy}px`;
    }
  }
  function endWalk() {
    walk.done = true;
    topEl.querySelector('.tw-title b').textContent = 'とうちゃく！';
    const acts = bottomEl.querySelector('.tw-walk-acts');
    const next = addMonth(mk, 1);
    acts.innerHTML = `<button class="btn" data-t="again">もう一度</button>${next <= curMonth() && town.months.has(next) ? `<button class="btn dark" data-t="walk-next">${T.parseMonth(next)[1]}月の町へ</button>` : '<button class="btn dark" data-t="stop">町を見る</button>'}`;
    acts.hidden = false;
    haptic(20);
  }
  function togglePause() {
    if (!walk || walk.done) return;
    walk.paused = !walk.paused;
    topEl.querySelector('.tw-title b').textContent = walk.paused ? 'ひとやすみ' : 'さんぽ中';
  }
  function stopWalk() {
    cancelAnimationFrame(walkRaf);
    if (walk) Object.assign(cam, walk.view);
    walk = null;
    car = null;
    bubble.hidden = true;
    mode = 'view';
    chrome();
    need();
  }

  // ---------------- ボタン ----------------
  el.addEventListener('click', async (e) => {
    const tb = e.target.closest('[data-tab]');
    if (tb) {
      settle();
      tab = tb.dataset.tab;
      brush = tab === 'ground' ? brush || 'g' : null;
      haptic(4);
      tray();
      tb.isConnected || bottomEl.querySelector('.tab.on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
      return;
    }
    const br = e.target.closest('[data-brush]');
    if (br) { brush = br.dataset.brush; haptic(4); tray(true); return; }
    const ti = e.target.closest('[data-item]');
    if (ti) { holdFromTray(ti.dataset.item); return; }
    switch (e.target.closest('[data-t]')?.dataset.t) {
      case 'close': scr.close(); break;
      case 'prev': go(addMonth(mk, -1)); break;
      case 'next': go(addMonth(mk, 1)); break;
      case 'night': await T.saveMeta({ night: !town.meta.night }); haptic(6); chrome(); need(); break;
      case 'share': openTownShare({ mk, kind: 'month' }); break;
      case 'shop': openShop(() => chrome()); break;
      case 'map': openMap(Number(mk.slice(0, 4)), go); break;
      case 'walk': startWalk(); break;
      case 'edit': startEdit(); break;
      case 'done': finishEdit(); break;
      case 'undo': undo(); break;
      case 'auto': auto(); break;
      case 'flip': if (held) { held.it.f = (held.it.f + 1) % 4; held.touched = true; const { x, y } = held.it; held.it.x = -1; moveHeld(x, y); haptic(5); draw(); } break;
      case 'stow': stow(); break;
      case 'place': place(); break;
      case 'speed': speed = speed === 1 ? 2 : speed === 2 ? 4 : 1; e.target.closest('[data-t]').textContent = `はやさ ×${speed}`; break;
      case 'stop': stopWalk(); break;
      case 'again': { const v = walk.view; stopWalk(); startWalk(); walk.view = v; break; }
      case 'walk-next': { stopWalk(); await go(addMonth(mk, 1)); startWalk(); break; }
      default: break;
    }
  });

  current = {
    reload: async () => {
      if (mode === 'walk') stopWalk();
      held = null;
      month = await T.ensureMonth(mk);
      road = T.roadOf(mk);
      chrome();
      tray(true);
      need(true);
    },
    // テスト用
    get debug() { return { mode, mk, month, held, cam, walk, toScreen, project }; },
  };
  chrome();
  if (!town.meta.opened) intro();
  T.markSeen();
}

// ---------------------------------------------------------------------
//  はじめて開いたとき
// ---------------------------------------------------------------------
function intro() {
  const all = Object.entries(T.inventory());
  const past = [...town.rewards.values()].filter((r) => r.date).length;
  const total = all.reduce((n, [, c]) => n + c, 0);
  const top = all.sort((a, b) => b[1] - a[1]).slice(0, 8);
  const sheet = openSheet({
    className: 'tw-intro',
    html: `<h3>はじまりセットが届きました</h3>
      <p class="lead">マスを塗ると、その日の道が石だたみになって、アイテムがひとつ届きます。好きな場所にかざって、自分だけの町を作りましょう。${past ? `<br><b>これまでの記録 ${past}マス分のアイテムとコインも届いています。</b>` : ''}</p>
      <div class="tw-gift">${top.map(([id, n]) => `<div class="ti">${iconHTML(id, 1.5, 54)}<span>${SP[id].n}</span><small>×${n}</small></div>`).join('')}</div>
      <div class="tw-sum"><span>もちもの <b>${total}</b>個</span><span>${coinHTML()} <b>${T.coins().toLocaleString()}</b></span></div>
      <button class="btn dark wide" data-ok>町へ行く</button>`,
  });
  sheet.body.querySelector('[data-ok]').addEventListener('click', () => sheet.close());
}

// ---------------------------------------------------------------------
//  お店
// ---------------------------------------------------------------------
let shopTab = 'wa';
function openShop(onChange) {
  const sheet = openSheet({ full: true, head: { title: 'お店', left: '', right: '閉じる' }, onRight: (s) => s.close(), onClose: onChange });
  const draw = () => {
    const have = T.owned();
    const money = T.coins();
    sheet.body.innerHTML = `<div class="shop-top"><div class="tw-tabs">${Object.entries(THEMES).map(([k, t]) => `<button class="tab ${k === shopTab ? 'on' : ''}" data-st="${k}">${t.s}</button>`).join('')}</div><div class="tw-coin">${coinHTML()}<b>${money.toLocaleString()}</b></div></div>
      <div class="shop-grid">${THEMES[shopTab].items.map((id) => `<div class="shop-it"><div class="pic">${iconHTML(id, 2, 92)}</div><b>${SP[id].n}</b><small>${have[id] ? `${have[id]}個 持っている` : 'まだ持っていない'}</small><button class="buy ${money < SP[id].p ? 'no' : ''}" data-buy="${id}" aria-label="${SP[id].n}を${SP[id].p}コインで買う">${coinHTML(1)}${SP[id].p}</button></div>`).join('')}</div>
      <p class="hint-text">コインは、マスを塗るともらえます</p>`;
  };
  draw();
  let busy = false;
  sheet.body.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-st]');
    if (t) { shopTab = t.dataset.st; haptic(4); draw(); sheet.body.scrollTop = 0; return; }
    const b = e.target.closest('[data-buy]');
    if (!b || busy) return;
    busy = true;
    try {
      const id = b.dataset.buy;
      if (!(await T.buy(id))) { haptic(30); toast('コインが足りません'); return; }
      haptic(12);
      const top = sheet.body.scrollTop;
      draw();
      sheet.body.scrollTop = top;
      toast(`${SP[id].n} を買いました`, { action: '元に戻す', onAction: async () => { if (!(await T.unbuy(id))) toast('もう町に置いてあるので戻せません'); if (sheet.el.isConnected) draw(); onChange(); } });
    } finally { busy = false; }
  });
}

// ---------------------------------------------------------------------
//  1年の地図
// ---------------------------------------------------------------------
function monthPicture(mk) {
  const m = town.months.get(mk);
  return townCanvas({ ground: m ? m.ground : T.defaultGround(mk), road: T.roadOf(mk), items: m ? m.items : [], night: town.meta.night });
}
function openMap(year, onPick) {
  let job = 0;
  const sheet = openSheet({ full: true, className: 'tw-map' + (town.meta.night ? ' night' : ''), head: { title: '1年の地図', left: '閉じる', right: '共有' }, onRight: () => openTownShare({ mk: `${year}-01`, kind: 'year' }), onClose: () => { job++; } });
  const draw = async () => {
    const my = ++job;
    const cur = curMonth();
    const y0 = Number(T.firstMonth().slice(0, 4));
    const cells = [];
    for (let m = 0; m < 12; m++) {
      const mk = T.monthKey(year, m);
      const st = mk > cur ? 'future' : town.months.has(mk) ? 'ok' : 'none';
      const row = (m / 3) | 0;
      const col = row % 2 ? 2 - (m % 3) : m % 3;
      cells.push(`<button class="mp ${st} ${mk === cur ? 'cur' : ''} ${col === 1 ? 'mid' : ''}" style="grid-row:${row + 1};grid-column:${col + 1}" data-mk="${mk}" aria-label="${m + 1}月の町${st === 'future' ? '（これから）' : ''}"><span class="pic"></span><b>${m + 1}月</b></button>`);
    }
    // 月と月をつなぐ道（1→2→3月は右へ、4→5→6月は左へ…）
    let d = '';
    for (let m = 0; m < 12; m++) { const row = (m / 3) | 0; const col = row % 2 ? 2 - (m % 3) : m % 3; d += `${m ? 'L' : 'M'}${col * 100 + 50} ${row * 100 + (col === 1 ? 56 : 40)}`; }
    sheet.body.innerHTML = `<div class="share-period"><button class="nav" data-y="-1" ${year <= y0 ? 'disabled' : ''} aria-label="前の年">‹</button><b>${year}年</b><button class="nav" data-y="1" ${year >= Number(cur.slice(0, 4)) ? 'disabled' : ''} aria-label="次の年">›</button></div>
      <div class="mp-grid"><svg viewBox="0 0 300 400" preserveAspectRatio="none" aria-hidden="true"><path d="${d}" vector-effect="non-scaling-stroke"/></svg>${cells.join('')}</div>
      <p class="hint-text">町をタップすると、その月へ行けます</p>`;
    for (const b of sheet.body.querySelectorAll('.mp:not(.future)')) {
      await new Promise((r) => setTimeout(r, 0));
      if (my !== job) return;
      b.querySelector('.pic').append(monthPicture(b.dataset.mk));
      b.classList.add('in');
    }
  };
  sheet.body.addEventListener('click', (e) => {
    const y = e.target.closest('[data-y]');
    if (y) { year += Number(y.dataset.y); draw(); return; }
    const b = e.target.closest('[data-mk]');
    if (!b) return;
    if (b.dataset.mk > curMonth()) { toast('この町は、その月になったら届きます'); return; }
    haptic(6);
    sheet.close();
    onPick(b.dataset.mk);
  });
  draw();
}

// ---------------------------------------------------------------------
//  画像で共有
// ---------------------------------------------------------------------
export async function renderTownImage({ kind, mk, size }) {
  const S = SIZES[size];
  const night = town.meta.night;
  const year = Number(mk.slice(0, 4));
  const c = makeCanvas(S.w, S.h);
  const x = c.getContext('2d');
  await ensureFonts('の道町365の道ができたこれまで');
  const g = x.createLinearGradient(0, 0, 0, S.h);
  (night ? ['#1B2150', '#3A3F7C', '#6C5E93'] : ['#BFE3F2', '#DDF0F2', '#FBF3E2']).forEach((v, i) => g.addColorStop(i / 2, v));
  x.fillStyle = g;
  x.fillRect(0, 0, S.w, S.h);
  if (night) {
    x.fillStyle = '#FFF6CF';
    for (let i = 0; i < 70; i++) { const s = (i % 3) + 3; x.fillRect((i * 397) % S.w, (i * 211) % (S.h * 0.55), s, s); }
  }
  const ink = night ? '#fff' : '#2B2622';
  const sub = night ? '#CFD0EE' : '#6d645d';
  const drawTown = (key, cx, cy, w) => {
    const src = monthPicture(key);
    const big = makeCanvas(W * 4, H * 4);
    const b = big.getContext('2d');
    b.imageSmoothingEnabled = false;
    b.drawImage(src, 0, 0, W * 4, H * 4);
    x.imageSmoothingEnabled = true;
    x.imageSmoothingQuality = 'high';
    x.drawImage(big, cx - w / 2, cy - (w * H) / W / 2, w, (w * H) / W);
  };
  const months = [];
  for (let m = 0; m < 12; m++) months.push(T.monthKey(year, m));
  const days = (kind === 'year' ? months : [mk]).reduce((n, k) => n + T.paintedDays(k), 0);
  x.fillStyle = ink;
  x.textBaseline = 'alphabetic';
  x.textAlign = 'left';
  x.font = '900 64px "Noto Sans JP", sans-serif';
  x.fillText(kind === 'year' ? `${year}年の道` : `${monthLabel(mk)}の町`, 70, S.top + 56);
  x.fillStyle = sub;
  x.font = '700 32px "Noto Sans JP", sans-serif';
  x.fillText(`${days}日分の道ができた`, 72, S.top + 112);
  const top = S.top + 140;
  const bottom = S.h - S.bottom - 50;
  if (kind === 'year') {
    const rowH = (bottom - top) / 4;
    const colW = (S.w - 60) / 3;
    const tw = Math.min(colW * 1.04, (rowH - 26) * (W / H));
    const cur = curMonth();
    months.forEach((k, m) => {
      const cx = 30 + colW * ((m % 3) + 0.5);
      const cy = top + rowH * (((m / 3) | 0) + 0.5) - 12;
      if (k <= cur && town.months.has(k)) drawTown(k, cx, cy, tw);
      else {
        x.fillStyle = night ? 'rgba(255,255,255,.1)' : 'rgba(255,255,255,.5)';
        x.beginPath();
        const hw = tw * 0.42;
        x.moveTo(cx, cy - hw / 2); x.lineTo(cx + hw, cy); x.lineTo(cx, cy + hw / 2); x.lineTo(cx - hw, cy);
        x.fill();
      }
      x.fillStyle = night ? 'rgba(27,33,80,.75)' : 'rgba(255,255,255,.92)';
      rr(x, cx - 40, cy + tw * 0.29, 80, 38, 19);
      x.fill();
      x.fillStyle = ink;
      x.textAlign = 'center';
      x.font = '700 24px "Noto Sans JP", sans-serif';
      x.fillText(`${m + 1}月`, cx, cy + tw * 0.29 + 28);
    });
  } else {
    drawTown(mk, S.w / 2, (top + bottom) / 2 - 10, Math.min(S.w * 1.02, (bottom - top) * (W / H) * 1.04));
  }
  x.textAlign = 'right';
  x.fillStyle = sub;
  x.font = '700 28px "Noto Sans JP", sans-serif';
  x.fillText(fit(x, '365マス', 400), S.w - 70, S.h - S.bottom);
  return new Promise((res) => c.toBlob(res, 'image/png'));
}

function openTownShare({ mk, kind }) {
  const opt = { kind, size: '4:5' };
  let blob = null;
  let url = null;
  let job = 0;
  const sheet = openSheet({ full: true, head: { title: '町を共有', left: '閉じる', right: '' }, onClose: () => { job++; if (url) URL.revokeObjectURL(url); } });
  const draw = async () => {
    const my = ++job;
    blob = null;
    sheet.body.innerHTML = `<div class="seg share-kind"><button class="${opt.kind === 'month' ? 'on' : ''}" data-kind="month">${T.parseMonth(mk)[1]}月の町</button><button class="${opt.kind === 'year' ? 'on' : ''}" data-kind="year">1年の地図</button></div>
      <div class="share-opts">${Object.entries(SIZES).map(([k, v]) => `<button class="opt-chip ${opt.size === k ? 'on' : ''}" data-size="${k}">${v.label}</button>`).join('')}</div>
      <div class="share-preview"><div class="spinner"></div></div>
      <button class="btn insta wide" data-save disabled>画像を保存・共有</button>
      <p class="hint-text">目標の名前やメモは画像に入りません</p>`;
    await new Promise((r) => setTimeout(r, 30));
    const b = await renderTownImage({ kind: opt.kind, mk, size: opt.size });
    if (my !== job) return;
    blob = b;
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(b);
    sheet.body.querySelector('.share-preview').innerHTML = `<img src="${url}" alt="共有画像のプレビュー">`;
    sheet.body.querySelector('[data-save]').disabled = false;
  };
  sheet.body.addEventListener('click', async (e) => {
    const k = e.target.closest('[data-kind]');
    if (k) { opt.kind = k.dataset.kind; draw(); return; }
    const s = e.target.closest('[data-size]');
    if (s) { opt.size = s.dataset.size; draw(); return; }
    if (e.target.closest('[data-save]') && blob) {
      const r = await saveFile(blob, `365masu-town-${opt.kind === 'year' ? mk.slice(0, 4) : mk}.png`, { title: '365マス' });
      if (r === 'downloaded') toast('画像を保存しました');
    }
  });
  draw();
}

// ---------------------------------------------------------------------
//  塗ったときのお知らせ（届いた物とコイン）
// ---------------------------------------------------------------------
/** g: grant() の結果をまとめた物 { date, items, coins, friend } */
export function rewardCardHTML({ date, items, coins, friend }) {
  const first = friend || items[0];
  const rest = items.length - (friend ? 0 : 1);
  const title = friend ? `${SP[friend].n} <i>が遊びに来た！</i>` : `${SP[first].n}${rest > 0 ? ` ほか${rest}個` : ''} <i>が届いた</i>`;
  return `<div class="rw-pic">${iconHTML(first, 3, 60)}</div><div class="rw-tx"><small>${formatJP(date, false)}の道ができた！</small><b>${title}</b><span class="rw-coin">${coinHTML(1)}+${coins}</span></div>`;
}

/** 町で使う文字のフォントを先に読み込んでおく（オフラインでも同じ見た目になるように） */
export function preloadFonts() {
  const text = [...Object.values(SP).map((i) => i.n), ...Object.values(GROUNDS).map((g) => g.n), openTown, intro, openShop, openMap, openTownShare, renderTownImage, rewardCardHTML].join('').replace(/[\x00-\x7f]/g, '');
  return ensureFonts([...new Set(text)].join(''));
}
