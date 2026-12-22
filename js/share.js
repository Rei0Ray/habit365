// SNS共有用の画像（全目標・月表示）を canvas で描く
import { shadesOf, textOn } from './colors.js';
import { toKey, daysInMonth, firstOffset, weekdayLabels, todayKey } from './dates.js';
import { levelOf, rangeStats, longestStreak } from './store.js';

export const SIZES = {
  '4:5': { w: 1080, h: 1350, label: '縦長 4:5', top: 84, bottom: 80 },
  '1:1': { w: 1080, h: 1080, label: '正方形 1:1', top: 72, bottom: 70 },
  '9:16': { w: 1080, h: 1920, label: 'ストーリー 9:16', top: 230, bottom: 230 },
};

const FONT = '"Noto Sans JP", sans-serif';
const INK = '#2B2622';
const SUB = '#8A8079';
const EMPTY = '#EEE9E3';
const FUTURE = '#F7F4F0';

export function rr(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function fit(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
  return t + '…';
}

export async function ensureFonts(text) {
  if (!document.fonts || !document.fonts.load) return;
  const sample = text + '0123456789年月日連続達成率/%…MYHABITS365マス';
  await Promise.all([400, 700, 900].map((w) => document.fonts.load(`${w} 40px "Noto Sans JP"`, sample).catch(() => {})));
}

/** 各レイアウト候補を比べて、マスが一番大きくなる並べ方を選ぶ */
function chooseLayout(n, area, weeks) {
  const gap = 22;
  const ip = 26; // カード内側の余白
  let best = null;
  for (let cols = 1; cols <= 3; cols++) {
    const rows = Math.ceil(n / cols);
    const cardW = (area.w - (cols - 1) * gap) / cols;
    const cardH = (area.h - (rows - 1) * gap) / rows;
    for (const style of cols === 1 ? ['side', 'stack'] : ['stack']) {
      let gridW;
      let gridH;
      if (style === 'side') {
        gridW = cardW - ip * 2 - Math.max(300, cardW * 0.4);
        gridH = cardH - ip * 2;
      } else {
        gridW = cardW - ip * 2;
        gridH = cardH - ip * 2 - 120;
      }
      const g0 = 0.14;
      const cell = Math.min(gridW / (7 + 6 * g0), gridH / (weeks + (weeks - 1) * g0));
      if (cell <= 0) continue;
      // 横長カードで余白だらけになるのを避けるため、少しだけ side を優遇
      const score = cell * (style === 'side' ? 1.04 : 1);
      if (!best || score > best.score) best = { cols, rows, cardW, cardH, style, cell: Math.min(cell, 92), gap, ip, score };
    }
  }
  return best;
}

export async function renderShareImage({ habits, year, month, size = '4:5', weekStart = 0 }) {
  const S = SIZES[size];
  const W = S.w;
  const H = S.h;
  await ensureFonts(habits.map((h) => h.name).join(''));

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // 背景（目標のテーマ色をうっすら使ったグラデーション）
  const c1 = habits[0] ? shadesOf(habits[0].color)[4] : '#FFF5EA';
  const c2 = habits[1] ? shadesOf(habits[1].color)[4] : '#FDF0F2';
  const bg = ctx.createLinearGradient(0, 0, W * 0.6, H);
  bg.addColorStop(0, c1);
  bg.addColorStop(0.55, '#FFFCF8');
  bg.addColorStop(1, c2);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const pad = 64;
  let y = S.top;
  // 見出し
  ctx.fillStyle = INK;
  ctx.textBaseline = 'alphabetic';
  ctx.font = `900 76px ${FONT}`;
  ctx.fillText(`${year}年${month + 1}月`, pad, y + 70);
  ctx.font = `700 22px ${FONT}`;
  ctx.fillStyle = SUB;
  const label = 'MY HABITS';
  ctx.save();
  ctx.textAlign = 'right';
  ctx.letterSpacing = '6px';
  ctx.fillText(label, W - pad, y + 66);
  ctx.restore();
  y += 112;

  const n = Math.max(1, habits.length);
  const offset = firstOffset(year, month, weekStart);
  const dim = daysInMonth(year, month);
  const weeks = Math.ceil((offset + dim) / 7);
  const area = { x: pad, y, w: W - pad * 2, h: H - y - S.bottom - 40 };
  const L = chooseLayout(n, area, weeks);
  const cell = L.cell;
  const g = Math.round(cell * 0.14);
  const gridW = cell * 7 + g * 6;
  const gridH = cell * weeks + g * (weeks - 1);
  const wkH = cell >= 34 ? Math.round(cell * 0.42) + 8 : 0;

  // カードの実際の高さ（中身に合わせて詰める）
  const cardH = L.style === 'side'
    ? Math.min(L.cardH, gridH + wkH + L.ip * 2)
    : Math.min(L.cardH, gridH + wkH + L.ip * 2 + 120);
  const blockH = cardH * L.rows + L.gap * (L.rows - 1);
  const y0 = area.y + Math.max(0, (area.h - blockH) / 2);
  const today = todayKey();
  const labels = weekdayLabels(weekStart);

  habits.forEach((h, i) => {
    const col = i % L.cols;
    const row = Math.floor(i / L.cols);
    // 最後の行が埋まらないときは中央寄せ
    const inRow = row === L.rows - 1 ? n - row * L.cols : L.cols;
    const rowOffset = ((L.cols - inRow) * (L.cardW + L.gap)) / 2;
    const x = area.x + rowOffset + col * (L.cardW + L.gap);
    const cy = y0 + row * (cardH + L.gap);
    const sh = shadesOf(h.color);

    ctx.save();
    ctx.shadowColor = 'rgba(60,40,20,.08)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = '#fff';
    rr(ctx, x, cy, L.cardW, cardH, 30);
    ctx.fill();
    ctx.restore();

    const from = toKey(year, month, 1);
    const to = toKey(year, month, dim);
    const st = rangeStats(h, from, to);
    let gx;
    let gy;
    if (L.style === 'side') {
      const infoW = L.cardW - L.ip * 3 - gridW;
      const ix = x + L.ip + 6;
      const fs = Math.max(26, Math.min(40, infoW / 7.5));
      let ty = cy + L.ip + fs + 4;
      ctx.fillStyle = INK;
      ctx.font = `900 ${fs}px ${FONT}`;
      ctx.fillText(fit(ctx, `${h.emoji ? h.emoji + ' ' : ''}${h.name}`, infoW - 6), ix, ty);
      ty += fs * 2.2;
      ctx.fillStyle = sh[1];
      ctx.font = `900 ${fs * 1.8}px ${FONT}`;
      ctx.fillText(String(st.done), ix, ty);
      const nw = ctx.measureText(String(st.done)).width;
      ctx.fillStyle = SUB;
      ctx.font = `500 ${fs * 0.62}px ${FONT}`;
      ctx.fillText(`/ ${st.elapsed}日`, ix + nw + 8, ty);
      ty += fs * 1.15;
      ctx.font = `500 ${fs * 0.6}px ${FONT}`;
      ctx.fillText(`達成率 ${st.rate}%`, ix, ty);
      gx = x + L.cardW - L.ip - gridW;
      gy = cy + (cardH - gridH - wkH) / 2 + wkH;
    } else {
      const ix = x + L.ip;
      const fs = Math.max(24, Math.min(36, L.cardW / 13));
      ctx.fillStyle = INK;
      ctx.font = `900 ${fs}px ${FONT}`;
      ctx.fillText(fit(ctx, `${h.emoji ? h.emoji + ' ' : ''}${h.name}`, L.cardW - L.ip * 2), ix, cy + L.ip + fs);
      const ty = cy + L.ip + fs + fs * 1.75;
      ctx.fillStyle = sh[1];
      ctx.font = `900 ${fs * 1.4}px ${FONT}`;
      ctx.fillText(String(st.done), ix, ty);
      const nw = ctx.measureText(String(st.done)).width;
      ctx.fillStyle = SUB;
      ctx.font = `500 ${fs * 0.6}px ${FONT}`;
      ctx.fillText(`/ ${st.elapsed}日 ・ 達成率 ${st.rate}%`, ix + nw + 8, ty);
      gx = x + (L.cardW - gridW) / 2;
      gy = cy + L.ip + 120 + wkH;
    }

    if (wkH) {
      ctx.font = `500 ${Math.round(cell * 0.3)}px ${FONT}`;
      ctx.fillStyle = '#B5ABA3';
      ctx.textAlign = 'center';
      labels.forEach((l, k) => ctx.fillText(l, gx + k * (cell + g) + cell / 2, gy - 10));
      ctx.textAlign = 'left';
    }
    for (let d = 1; d <= dim; d++) {
      const p = offset + d - 1;
      const cx = gx + (p % 7) * (cell + g);
      const cyy = gy + Math.floor(p / 7) * (cell + g);
      const key = toKey(year, month, d);
      const lv = levelOf(h, key);
      const r = Math.max(4, cell * 0.22);
      if (key > today) {
        ctx.fillStyle = FUTURE;
        rr(ctx, cx, cyy, cell, cell, r);
        ctx.fill();
        ctx.strokeStyle = '#E7E0D8';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else {
        ctx.fillStyle = lv ? sh[lv.level.shade] : EMPTY;
        rr(ctx, cx, cyy, cell, cell, r);
        ctx.fill();
      }
      if (key === today) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = Math.max(3, cell * 0.08);
        rr(ctx, cx - ctx.lineWidth, cyy - ctx.lineWidth, cell + ctx.lineWidth * 2, cell + ctx.lineWidth * 2, r + 3);
        ctx.stroke();
      }
      if (cell >= 44) {
        ctx.fillStyle = key > today ? '#CFC6BE' : lv ? textOn(lv.level.shade) : '#8A8079';
        ctx.globalAlpha = lv ? 0.9 : 0.75;
        ctx.font = `500 ${Math.round(cell * 0.27)}px ${FONT}`;
        ctx.fillText(String(d), cx + cell * 0.14, cyy + cell * 0.36);
        ctx.globalAlpha = 1;
      }
    }
  });

  // 透かし
  ctx.fillStyle = '#B5ABA3';
  ctx.font = `500 22px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText('made with 365マス', W - pad, H - S.bottom + 30);
  ctx.textAlign = 'left';

  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}

// =====================================================================
//  1つの目標・1年分の画像
// =====================================================================
export async function renderYearImage({ habit, year, size = '4:5', weekStart = 0 }) {
  const S = SIZES[size];
  const W = S.w;
  const H = S.h;
  await ensureFonts(habit.name + habit.levels.map((l) => l.label).join('') + '最長連続日月');

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const sh = shadesOf(habit.color);
  const today = todayKey();

  // 背景
  const bg = ctx.createLinearGradient(0, 0, W * 0.5, H);
  bg.addColorStop(0, sh[4]);
  bg.addColorStop(0.6, '#FFFCF8');
  bg.addColorStop(1, sh[4]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const pad = 60;
  let y = S.top - 10;

  // 見出し：年 ＋ 目標名
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = SUB;
  ctx.font = `700 30px ${FONT}`;
  ctx.fillText(`${year}年`, pad, y + 30);
  ctx.save();
  ctx.textAlign = 'right';
  ctx.letterSpacing = '6px';
  ctx.font = `700 22px ${FONT}`;
  ctx.fillText('MY HABIT', W - pad, y + 28);
  ctx.restore();
  ctx.fillStyle = INK;
  ctx.font = `900 64px ${FONT}`;
  ctx.fillText(fit(ctx, `${habit.emoji ? habit.emoji + ' ' : ''}${habit.name}`, W - pad * 2), pad, y + 108);
  y += 132;

  // 数字（達成日数・達成率・最長連続）
  const from = toKey(year, 0, 1);
  const to = toKey(year, 11, 31);
  const st = rangeStats(habit, from, to);
  const best = longestStreak(habit, from, to);
  const stats = [
    [String(st.done), `/ ${st.elapsed}日`, '達成日数'],
    [String(st.rate), '%', '達成率'],
    [String(best), '日', '最長連続'],
  ];
  let sx = pad;
  for (const [num, unit, label] of stats) {
    ctx.fillStyle = sh[1];
    ctx.font = `900 58px ${FONT}`;
    ctx.fillText(num, sx, y + 58);
    const nw = ctx.measureText(num).width;
    ctx.fillStyle = SUB;
    ctx.font = `500 24px ${FONT}`;
    ctx.fillText(unit, sx + nw + 6, y + 58);
    ctx.font = `500 20px ${FONT}`;
    ctx.fillText(label, sx, y + 88);
    sx += Math.max(nw + ctx.measureText(unit).width + 60, 230);
  }
  y += 116;

  // 凡例（下側）の高さを先に計算
  ctx.font = `500 22px ${FONT}`;
  const items = [...habit.levels.map((l) => ({ c: sh[l.shade], t: l.label })), { c: EMPTY, t: '未達成' }];
  const legendRows = [];
  let row = [];
  let rowW = 0;
  const maxW = W - pad * 2 - 48;
  for (const it of items) {
    const w = 26 + 10 + ctx.measureText(it.t).width + 28;
    if (row.length && rowW + w > maxW) { legendRows.push(row); row = []; rowW = 0; }
    row.push({ ...it, w });
    rowW += w;
  }
  if (row.length) legendRows.push(row);
  const legendH = legendRows.length * 40 + 8;

  // カード（12か月 ＋ 凡例）
  const cardX = pad;
  const cardY = y;
  const cardW = W - pad * 2;
  const cardH = H - S.bottom - 30 - cardY;
  const ip = 30;
  const area = { w: cardW - ip * 2, h: cardH - ip * 2 - legendH - 16 };

  // 12か月の並べ方（2〜4列）でマスが一番大きくなるものを選ぶ
  const labelH = 40;
  const gr = 0.16;
  let L = null;
  for (const cols of [2, 3, 4]) {
    const rows = 12 / cols;
    const gx = 34;
    const gy = 22;
    const mw = (area.w - gx * (cols - 1)) / cols;
    const mh = (area.h - gy * (rows - 1)) / rows - labelH;
    const cell = Math.min(mw / (7 + 6 * gr), mh / (6 + 5 * gr));
    if (!L || cell > L.cell) L = { cols, rows, gx, gy, cell };
  }
  const cell = Math.min(L.cell, 70);
  const g = cell * gr;
  const mw = cell * 7 + g * 6;
  const mh = labelH + cell * 6 + g * 5;
  const blockW = mw * L.cols + L.gx * (L.cols - 1);
  const blockH = mh * L.rows + L.gy * (L.rows - 1);

  // カードを中身の高さに合わせる
  const realCardH = Math.min(cardH, blockH + legendH + ip * 2 + 16);
  const cy0 = cardY + Math.max(0, (cardH - realCardH) / 2);
  ctx.save();
  ctx.shadowColor = 'rgba(60,40,20,.08)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = '#fff';
  rr(ctx, cardX, cy0, cardW, realCardH, 32);
  ctx.fill();
  ctx.restore();

  const bx = cardX + (cardW - blockW) / 2;
  const by = cy0 + ip;
  const r = Math.max(3, cell * 0.22);
  for (let m = 0; m < 12; m++) {
    const mx = bx + (m % L.cols) * (mw + L.gx);
    const my = by + Math.floor(m / L.cols) * (mh + L.gy);
    const isCurMonth = today.startsWith(`${year}-${String(m + 1).padStart(2, '0')}`);
    ctx.fillStyle = isCurMonth ? INK : '#5D544E';
    ctx.font = `700 ${Math.round(Math.min(26, Math.max(18, cell * 0.62)))}px ${FONT}`;
    ctx.fillText(`${m + 1}月`, mx, my + labelH - 14);
    const off = firstOffset(year, m, weekStart);
    const dim = daysInMonth(year, m);
    for (let d = 1; d <= dim; d++) {
      const p = off + d - 1;
      const x = mx + (p % 7) * (cell + g);
      const yy = my + labelH + Math.floor(p / 7) * (cell + g);
      const key = toKey(year, m, d);
      if (key > today) {
        ctx.fillStyle = FUTURE;
        rr(ctx, x, yy, cell, cell, r);
        ctx.fill();
        ctx.strokeStyle = '#E9E2DA';
        ctx.lineWidth = 1;
        ctx.stroke();
      } else {
        const lv = levelOf(habit, key);
        ctx.fillStyle = lv ? sh[lv.level.shade] : EMPTY;
        rr(ctx, x, yy, cell, cell, r);
        ctx.fill();
      }
      if (key === today) {
        const lw = Math.max(2.5, cell * 0.1);
        ctx.strokeStyle = INK;
        ctx.lineWidth = lw;
        rr(ctx, x - lw, yy - lw, cell + lw * 2, cell + lw * 2, r + 2);
        ctx.stroke();
      }
    }
  }

  // 凡例
  let ly = by + blockH + 16 + 26;
  ctx.font = `500 22px ${FONT}`;
  for (const rowItems of legendRows) {
    const total = rowItems.reduce((a, it) => a + it.w, 0) - 28;
    let lx = cardX + (cardW - total) / 2;
    for (const it of rowItems) {
      ctx.fillStyle = it.c;
      rr(ctx, lx, ly - 21, 26, 26, 6);
      ctx.fill();
      ctx.fillStyle = '#5D544E';
      ctx.fillText(it.t, lx + 36, ly);
      lx += it.w;
    }
    ly += 40;
  }

  // 透かし
  ctx.fillStyle = '#B5ABA3';
  ctx.font = `500 22px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText('made with 365マス', W - pad, H - S.bottom + 34);
  ctx.textAlign = 'left';

  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}
