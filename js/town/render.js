// 町の描画。低い解像度（1ドット=1px）の canvas に町全体を描き、画面側で拡大して見せる。
import { TW, TH, Px, SP, mul, mixc, toCanvas, spriteCanvas, SOX, SOY } from './sprites.js';
import { N, footprint } from './data.js';

export const W = N * TW * 2 + 16; // 町の絵の大きさ
export const H = N * TH * 2 + 78;
export const OX = W / 2;
export const OY = 60;
/** マス → 絵の上の座標 */
export const project = (x, y) => [OX + (x - y) * TW, OY + (x + y) * TH];
/** 絵の上の座標 → マス（小数） */
export const unproject = (px, py) => {
  const a = (px - OX) / TW;
  const b = (py - OY) / TH;
  return [(a + b) / 2, (b - a) / 2];
};

/** 地面の種類 */
export const GROUNDS = {
  g: { n: '草', c: ['#9ccb6b', '#93c364', '#aed67c'] },
  f: { n: '森', c: ['#86b861', '#7dae5a', '#9ccb6b'] },
  s: { n: '雪', c: ['#eef5fa', '#e3edf5', '#ffffff'] },
  k: { n: '砂もよう', c: ['#e9dfc6', '#ddd0b2', '#f4ecd8'] },
  d: { n: '土', c: ['#cfa673', '#c59a67', '#dbb685'] },
  w: { n: '水', c: ['#66bfca', '#4ba3b8', '#b6e8e6'] },
  h: { n: '花畑', c: ['#9ccb6b', '#ffb3c7', '#fff0a0'] },
  t: { n: '石だたみ', c: ['#cfcbc2', '#b9b4aa', '#e2dfd7'] },
};

const tiles = new Map();
/** 地面1マス分の絵（使い回す） */
function tile(kind, x, y) {
  const v = (x % 2) + (y % 2) * 2;
  const key = kind + v;
  if (tiles.has(key)) return tiles.get(key);
  const p = new Px(TW * 2 + 2, TH * 2 + 2, TW + 1, 0);
  const g = GROUNDS[kind];
  p.poly([[0, 0], [TW, TH], [0, TH * 2], [-TW, TH]], (X, Y) => {
    const h = ((X + v * 5) * 31 + (Y + v * 3) * 57 + X * Y * 7) & 63;
    const e = Math.abs(X + 0.5) / TW + Math.abs(Y + 0.5 - TH) / TH;
    if (kind === 'future') return e > 0.8 ? '#cdb48c' : h < 6 ? '#d3bb95' : '#dfcba8';
    if (kind === 'today') return e > 0.72 ? '#ffb02e' : h < 6 ? '#fff0c4' : '#ffe3a0';
    if (kind === 'rest') return h < 7 ? '#fff3a8' : h > 57 ? '#ffc7d8' : '#b4a06f';
    if (!g) { // 塗った色の石だたみ
      if (e > 0.86) return mul(kind, 0.72);
      return (X + 40 + (Y >> 2) * 3) % 6 === 0 || Y % 4 === 0 ? mul(kind, 0.88) : h < 9 ? mixc(kind, '#ffffff', 0.28) : kind;
    }
    const c = g.c;
    if (kind === 'w') return h < 5 ? c[2] : h > 56 ? c[1] : c[0];
    if (kind === 'k') return ((Y * 2 + X) >> 1) % 4 === 0 ? c[1] : c[0];
    if (kind === 'h') return h < 9 ? c[1] : h > 57 ? c[2] : h === 30 ? '#ffffff' : c[0];
    if (kind === 't') return (X + 40 + (Y >> 2) * 3) % 6 === 0 || Y % 4 === 0 ? c[1] : h < 8 ? c[2] : c[0];
    return h < 3 ? c[2] : h > 60 ? c[1] : (x + y) % 2 ? c[0] : mixc(c[0], c[1], 0.55);
  });
  const cv = toCanvas(p);
  tiles.set(key, cv);
  return cv;
}

let plate = null;
function plateCanvas() {
  if (plate) return plate;
  const c = new Px(W, H, OX, OY);
  c.p3([[0, N, 0], [N, N, 0], [N, N, -10], [0, N, -10]], (x, y) => (y - (x + N * TW) * 0.5 - N * TH < 3 ? '#7fb055' : ((x * 7 + y * 13) & 15) === 0 ? '#c08a5a' : '#a8744a'));
  c.p3([[N, N, 0], [N, 0, 0], [N, 0, -10], [N, N, -10]], (x, y) => (y - (N * TW - x) * 0.5 - N * TH < 3 ? '#649446' : ((x * 7 + y * 13) & 15) === 0 ? '#96633f' : '#835638'));
  return (plate = toCanvas(c));
}

export function makeCanvas(w = W, h = H) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** 地面と道を描く（物を動かしている間は描き直さなくてよい） */
export function paintGround(cv, ground, road) {
  const x = cv.getContext('2d');
  x.clearRect(0, 0, W, H);
  x.drawImage(plateCanvas(), 0, 0);
  const rc = new Map(road.map((r) => [r[1] * N + r[0], r[2]]));
  for (let v = 0; v < N; v++) for (let u = 0; u < N; u++) {
    const k = rc.get(v * N + u) || (GROUNDS[ground[v * N + u]] ? ground[v * N + u] : 'g');
    const [px, py] = project(u, v);
    x.drawImage(tile(k, u, v), px - TW - 1, py);
  }
}

const FLAT = new Set(['pond', 'steps', 'bridge', 'rink', 'flowers']);
const depth = (it) => { const [w, d] = footprint(it); return it.x + it.y + (w + d) / 2; };

/**
 * 物を描く。o: { items, car:{x,y,dir}, night, fade(車の手前を透かす), skip }
 */
export function paintItems(cv, o) {
  const x = cv.getContext('2d');
  x.imageSmoothingEnabled = false;
  const list = o.items.filter((i) => i !== o.skip).map((it) => ({ it, k: depth(it) }));
  x.fillStyle = 'rgba(40,40,60,.16)';
  for (const { it } of list) {
    if (FLAT.has(it.i)) continue;
    const [w, d] = footprint(it);
    const [a, b] = project(it.x + w / 2 + 0.1, it.y + d / 2);
    x.beginPath();
    x.ellipse(a, b, (w + d) * 4.6, (w + d) * 2.3, 0, 0, 7);
    x.fill();
  }
  if (o.car) list.push({ car: o.car, k: o.car.x + o.car.y + 1.05 });
  list.sort((a, b) => a.k - b.k);
  let carBox = null;
  for (const e of list) {
    if (e.car) {
      const [a, b] = project(e.car.x, e.car.y);
      const [id, flip] = [['car', 0], ['car', 1], ['carback', 0], ['carback', 1]][e.car.dir];
      x.drawImage(spriteCanvas(id, !!flip), Math.round(a) - SOX, Math.round(b) - SOY);
      carBox = [a, b];
      continue;
    }
    const [a, b] = project(e.it.x, e.it.y);
    const [w, d] = footprint(e.it);
    // さんぽ中、車の手前にある物は半透明にする
    const over = carBox && Math.abs(a + ((w - d) * TW) / 2 - carBox[0]) < 16 + (w + d) * 6 && b - carBox[1] < 52;
    if (over) x.globalAlpha = 0.32;
    x.drawImage(spriteCanvas(e.it.i, !!e.it.f), a - SOX, b - SOY);
    x.globalAlpha = 1;
  }
  if (o.night) paintNight(x, o);
}

/** 夜：全体を暗くして、明かりのまわりだけ明るくする */
function paintNight(x, o) {
  x.save();
  x.globalCompositeOperation = 'source-atop';
  const dark = makeCanvas(x.canvas.width, x.canvas.height);
  const d = dark.getContext('2d');
  d.fillStyle = 'rgba(24,28,84,.54)';
  d.fillRect(0, 0, dark.width, dark.height);
  const glow = (px, py, r) => {
    d.globalCompositeOperation = 'destination-out';
    for (const [k, al] of [[1, 0.28], [0.7, 0.3], [0.42, 0.4]]) {
      d.fillStyle = `rgba(0,0,0,${al})`;
      d.beginPath();
      d.ellipse(px, py, r * k, r * k * 0.75, 0, 0, 7);
      d.fill();
    }
    d.globalCompositeOperation = 'source-over';
    d.fillStyle = 'rgba(255,180,80,.16)';
    d.beginPath();
    d.ellipse(px, py, r, r * 0.75, 0, 0, 7);
    d.fill();
  };
  for (const it of o.items) {
    const g = SP[it.i].g;
    if (!g || it === o.skip) continue;
    const [a, b] = project(it.x, it.y);
    glow(a + (it.f ? -1 : 1) * g[0], b + g[1], g[2] * 1.15);
  }
  if (o.car) { const [a, b] = project(o.car.x + 0.5, o.car.y + 0.5); glow(a, b - 4, 30); }
  x.drawImage(dark, 0, 0);
  x.restore();
}

/** 町を1枚の絵にする（地図・共有画像用） */
export function townCanvas({ ground, road, items, night }) {
  const c = makeCanvas();
  paintGround(c, ground, road);
  paintItems(c, { items, night });
  return c;
}
