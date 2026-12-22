// 「365の道」のルールとデータ。
// ---------------------------------------------------------------------
//  ・記録（habitRecords）には一切手を加えない。町のデータは別の箱に入れる。
//      townRewards … 届いた物とコインの台帳（1つの記録につき1回だけ）
//      townMonths  … 月ごとの町（置いた物・地面）
//      meta 'town' … お店で買った物・使ったコイン・最初の案内を見たか など
//  ・もちもの／コインの残りは保存せず、台帳から毎回計算する（ズレないように）
//      もちもの = 届いた物 + 買った物 − 町に置いた物
//      コイン   = 届いたコイン − 使ったコイン
// =====================================================================
import * as db from '../db.js';
import { state, levelOf } from '../store.js';
import { shadesOf } from '../colors.js';
import { todayKey, toKey, daysInMonth } from '../dates.js';
import { SP, THEMES, FRIENDS } from './sprites.js';

export const N = 16; // 町の広さ（N×N マス）

// ---------------- ルール（数字を変えたいときはここ） ----------------
/** 色の濃さ（0=いちばん濃い）ごとのコイン */
export const COINS = [50, 40, 30, 20, 10];
/** その日最初の記録のおまけ */
export const FIRST_BONUS = 20;
/** 最初にもらえるコイン */
const START_COINS = 300;
/** はじまりセット（もちものに入る） */
const START_ITEMS = ['tree', 'tree', 'tree', 'tree', 'momiji', 'momiji', 'lantern', 'lantern', 'toro', 'toro', 'fir', 'fir'];
/** 濃さごとの [大きい物, 中くらいの物] が出る確率 */
const ODDS = [[0.22, 0.45], [0.15, 0.42], [0.09, 0.38], [0.05, 0.32], [0.02, 0.25]];
/** ひと月にこの日数だけ道ができると、動物が1匹遊びに来る */
export const FRIEND_DAYS = 20;

export const ALL_ITEMS = Object.values(THEMES).flatMap((t) => t.items);
const sizeOf = (id) => (SP[id].p >= 600 ? 0 : SP[id].p >= 150 ? 1 : 2);
const BY_SIZE = [0, 1, 2].map((s) => ALL_ITEMS.filter((id) => sizeOf(id) === s));

// ---------------- 道の形（どれも31マス。月によって変わる） ----------------
const WAYS = [
  [[0, 3], [5, 3], [5, 12], [11, 12], [11, 6], [15, 6]],
  [[0, 12], [4, 12], [4, 4], [10, 4], [10, 11], [15, 11]],
  [[0, 7], [3, 7], [3, 2], [8, 2], [8, 10], [12, 10], [12, 8], [15, 8]],
  [[0, 10], [6, 10], [6, 3], [12, 3], [12, 11], [15, 11]],
];
function walkWay(way) {
  const out = [way[0]];
  for (let i = 1; i < way.length; i++) {
    let [x, y] = way[i - 1];
    const [tx, ty] = way[i];
    while (x !== tx || y !== ty) {
      x += Math.sign(tx - x);
      y += Math.sign(ty - y);
      out.push([x, y]);
    }
  }
  return out;
}
const PATHS = WAYS.flatMap((w) => [walkWay(w), walkWay(w.map(([x, y]) => [y, x]))]);

export const parseMonth = (mk) => mk.split('-').map(Number);
export const monthKey = (y, m) => toKey(y, m, 1).slice(0, 7); // m は 0 始まり
export const daysOf = (mk) => { const [y, m] = parseMonth(mk); return daysInMonth(y, m - 1); };
export const dayKey = (mk, d) => `${mk}-${String(d).padStart(2, '0')}`;
export function pathOf(mk) {
  const [y, m] = parseMonth(mk);
  return PATHS[(y * 12 + m) % PATHS.length];
}
/** 道のマスの集合（31日ない月も31マス分あけておく） */
export function roadSet(mk) {
  return new Set(pathOf(mk).map(([x, y]) => y * N + x));
}

/** その日の道の色。いちばん濃く塗れた目標の色。塗っていなければ null */
export function roadColor(date) {
  let best = null;
  for (const h of state.habits) {
    const lv = levelOf(h, date);
    if (lv && (!best || lv.level.shade < best.shade)) best = { shade: lv.level.shade, color: shadesOf(h.color)[lv.level.shade] };
  }
  return best ? best.color : null;
}
/** 道の状態： 色 / 'rest'（塗れなかった日＝花の道） / 'today' / 'future' */
export function roadOf(mk) {
  const today = todayKey();
  const path = pathOf(mk);
  const out = [];
  for (let d = 1; d <= daysOf(mk); d++) {
    const date = dayKey(mk, d);
    const c = date > today ? 'future' : roadColor(date) || (date === today ? 'today' : 'rest');
    out.push([path[d - 1][0], path[d - 1][1], c, date]);
  }
  return out;
}

// ---------------- 月ごとの町のはじまりの姿 ----------------
// [地面, もうひとつの地面, 最初から建っている物]
const LOOK = [
  ['s', 'g', ['torii', 'snowhouse', 'fir', 'fir', 'fir', 'lamp', 'lamp', 'snowman', 'toro', 'gift', 'bench', 'snowtree']],
  ['s', 'k', ['igloo', 'snowhouse', 'snowtree', 'snowtree', 'fir', 'fir', 'cocoa', 'lamp', 'sled', 'snowman', 'bench', 'gift']],
  ['g', 'k', ['bridge', 'sakura', 'sakura', 'sakura', 'bamboo', 'bamboo', 'toro', 'wagasa', 'flowers', 'flowers', 'steps', 'nest']],
  ['g', 'f', ['pond', 'sakura', 'sakura', 'sakura', 'sakura', 'wagasa', 'toro', 'flowers', 'flowers', 'steps', 'bamboo', 'fence']],
  ['g', 'f', ['cabin', 'tree', 'tree', 'tree', 'nest', 'post', 'flowers', 'flowers', 'fence', 'fence', 'chair', 'books']],
  ['g', 'w', ['pond', 'bridge', 'bamboo', 'bamboo', 'bamboo', 'tree', 'tree', 'shroom', 'shroom', 'steps', 'toro', 'flowers']],
  ['f', 'd', ['tent', 'tree', 'tree', 'tree', 'fire', 'log', 'log', 'lantern', 'cooler', 'scope', 'stump', 'mug']],
  ['g', 'w', ['van', 'canoe', 'tree', 'tree', 'pot', 'log', 'lantern', 'lantern', 'cooler', 'mug', 'flowers', 'stump']],
  ['g', 'k', ['tea', 'bamboo', 'bamboo', 'matsu', 'matsu', 'toro', 'toro', 'wagasa', 'steps', 'steps', 'tree', 'scope']],
  ['f', 'd', ['cabin', 'momiji', 'momiji', 'momiji', 'tree', 'shroom', 'shroom', 'shelf', 'books', 'chair', 'log', 'nest']],
  ['g', 'd', ['tea', 'momiji', 'momiji', 'momiji', 'momiji', 'matsu', 'toro', 'wagasa', 'steps', 'log', 'fire', 'bamboo']],
  ['g', 's', ['snowhouse', 'cabin', 'fir', 'fir', 'fir', 'lamp', 'lamp', 'cocoa', 'snowman', 'gift', 'gift', 'tree']],
];
export function defaultGround(mk) {
  const [y, m] = parseMonth(mk);
  const [a, b] = LOOK[m - 1];
  let s = '';
  for (let v = 0; v < N; v++) for (let u = 0; u < N; u++) s += Math.sin(u * 0.55 + m * 2 + y) + Math.cos(v * 0.5 + m) > 0.75 ? b : a;
  return s;
}

// ---------------- 状態 ----------------
export const town = {
  rewards: new Map(), // id -> { id, coins, items, ... }
  months: new Map(), // 'YYYY-MM' -> { month, items:[{i:種類, x, y, f:向き0〜3}], ground }
  meta: { bought: {}, spent: 0, opened: false, seen: 0, night: false },
};
const DEFAULT_META = () => ({ bought: {}, spent: 0, opened: false, seen: 0, night: false });

export async function saveMeta(patch) {
  town.meta = { ...town.meta, ...patch };
  await db.setMeta('town', town.meta);
}

const rewardId = (habitId, date) => `r|${date}|${habitId}`;
const pickFrom = (a) => a[(Math.random() * a.length) | 0];

function pickItem(shade, owned) {
  const [big, mid] = ODDS[shade] || ODDS[4];
  const r = Math.random();
  const pool = BY_SIZE[r < big ? 0 : r < big + mid ? 1 : 2];
  // まだ持っていない物が少し出やすい
  let id = pickFrom(pool);
  if (owned.has(id) && Math.random() < 0.5) id = pickFrom(pool);
  return id;
}

function ownedSet() {
  const s = new Set(Object.keys(town.meta.bought));
  for (const r of town.rewards.values()) for (const i of r.items) s.add(i);
  return s;
}
const hasRewardOn = (date) => state.habits.some((h) => town.rewards.has(rewardId(h.id, date)))
  || [...town.rewards.values()].some((r) => r.date === date);

/** 起動時：台帳を読み込み、まだもらっていない記録の分をまとめて渡す */
export async function load() {
  const [rewards, months, meta] = await Promise.all([db.getAll('townRewards'), db.getAll('townMonths'), db.getMeta('town', {})]);
  town.rewards = new Map(rewards.filter((r) => r && r.id && Array.isArray(r.items)).map((r) => [r.id, { ...r, items: r.items.filter((i) => SP[i]) }]));
  town.months = new Map(months.filter((m) => m && m.month && Array.isArray(m.items)).map((m) => [m.month, clean(m)]));
  town.meta = { ...DEFAULT_META(), ...meta };
  town.meta.seen = Math.min(town.meta.seen, town.rewards.size);
  await reconcile();
}

/** 置いた物のデータの点検（道の上・範囲外・重なりを取り除く → もちものに戻る） */
function clean(m) {
  const occ = roadSet(m.month);
  const items = [];
  for (const it of m.items) {
    if (!it || !SP[it.i] || !Number.isInteger(it.x) || !Number.isInteger(it.y)) continue;
    const cs = cellsOf(it);
    if (!cs || cs.some((c) => occ.has(c))) continue;
    cs.forEach((c) => occ.add(c));
    items.push({ i: it.i, x: it.x, y: it.y, f: [0, 1, 2, 3].includes(it.f) ? it.f : 0 });
  }
  const ground = typeof m.ground === 'string' && m.ground.length === N * N ? m.ground : defaultGround(m.month);
  return { month: m.month, items, ground };
}

async function reconcile() {
  if (!state.habits.length) return;
  const rows = [];
  const add = (r) => { town.rewards.set(r.id, r); rows.push(r); };
  if (!town.rewards.has('start')) add({ id: 'start', coins: START_COINS, items: [...START_ITEMS] });
  const owned = ownedSet();
  const bonus = new Set([...town.rewards.values()].map((r) => r.date).filter(Boolean));
  const monthsWithRecords = new Set();
  for (const h of state.habits) {
    for (const date of state.records.get(h.id)?.keys() || []) {
      const lv = levelOf(h, date);
      if (!lv) continue;
      monthsWithRecords.add(date.slice(0, 7));
      if (town.rewards.has(rewardId(h.id, date))) continue;
      const item = pickItem(lv.level.shade, owned);
      owned.add(item);
      add({ id: rewardId(h.id, date), date, coins: COINS[lv.level.shade], bonus: bonus.has(date) ? 0 : FIRST_BONUS, items: [item] });
      bonus.add(date);
    }
  }
  if (rows.length) await db.putMany('townRewards', rows);
  // 今まで記録していた月は、その月に届いた物で飾った状態で始める
  const cur = todayKey().slice(0, 7);
  for (const mk of [...monthsWithRecords].sort()) if (mk <= cur) await ensureMonth(mk, mk < cur);
  await ensureMonth(cur, false);
  for (const mk of monthsWithRecords) await grantFriend(mk);
}

/** 月の町を用意する（最初から建っている物つき） */
export async function ensureMonth(mk, decorate = false) {
  if (town.months.has(mk)) return town.months.get(mk);
  const gid = `m|${mk}`;
  const [, m] = parseMonth(mk);
  const set = LOOK[m - 1][2];
  if (!town.rewards.has(gid)) {
    const r = { id: gid, coins: 0, items: [...set] };
    town.rewards.set(gid, r);
    await db.put('townRewards', r);
  }
  const month = { month: mk, items: [], ground: defaultGround(mk) };
  const ids = [...set];
  if (decorate) {
    const got = [...town.rewards.values()].filter((r) => r.date && r.date.startsWith(mk)).flatMap((r) => r.items);
    ids.push(...got.slice(0, 40));
  }
  autoPlace(month, ids);
  town.months.set(mk, month);
  await db.put('townMonths', month);
  return month;
}

export async function saveMonth(month) {
  town.months.set(month.month, month);
  await db.put('townMonths', JSON.parse(JSON.stringify(month)));
}

// ---------------- 塗ったときのごほうび ----------------
/**
 * 記録に対するごほうびを渡す。1つの記録につき1回だけ。
 * すでに受け取り済みでも、前より濃い色になったらコインの差額を渡す。
 * 戻り値 { items, coins, friend, undo } / 何もなければ null
 */
export async function grant(habitId, date) {
  const h = state.habits.find((x) => x.id === habitId);
  const lv = h && levelOf(h, date);
  if (!lv) return null;
  await ensureMonth(date.slice(0, 7));
  const id = rewardId(habitId, date);
  const prev = town.rewards.get(id) || null;
  const coins = COINS[lv.level.shade] ?? COINS[4];
  if (prev) {
    if (coins <= prev.coins) return null;
    const next = { ...prev, coins };
    town.rewards.set(id, next);
    await db.put('townRewards', next);
    return { items: [], coins: coins - prev.coins, friend: null, undo: () => revoke(next, prev) };
  }
  const row = { id, date, coins, bonus: hasRewardOn(date) ? 0 : FIRST_BONUS, items: [pickItem(lv.level.shade, ownedSet())] };
  town.rewards.set(id, row);
  await db.put('townRewards', row);
  const friend = await grantFriend(date.slice(0, 7));
  return { items: row.items, coins: row.coins + row.bonus, friend, undo: () => revoke(row, null) };
}

/** 「元に戻す」用。もう使ってしまった物は取り上げない */
async function revoke(row, prev) {
  if (town.rewards.get(row.id) !== row) return;
  const back = row.coins + (row.bonus || 0) - (prev ? prev.coins + (prev.bonus || 0) : 0);
  const inv = inventory();
  if (coins() < back || (!prev && row.items.some((i) => (inv[i] || 0) < 1))) return;
  if (prev) {
    town.rewards.set(prev.id, prev);
    await db.put('townRewards', prev);
  } else {
    town.rewards.delete(row.id);
    await db.remove('townRewards', row.id);
  }
}

/** 道ができた日数 */
export function paintedDays(mk) {
  let n = 0;
  const today = todayKey();
  for (let d = 1; d <= daysOf(mk); d++) {
    const k = dayKey(mk, d);
    if (k <= today && roadColor(k)) n++;
  }
  return n;
}

async function grantFriend(mk) {
  const id = `f|${mk}`;
  if (town.rewards.has(id) || paintedDays(mk) < FRIEND_DAYS) return null;
  const have = ownedSet();
  const friend = pickFrom(FRIENDS.filter((f) => !have.has(f)).length ? FRIENDS.filter((f) => !have.has(f)) : FRIENDS);
  const row = { id, coins: 0, items: [friend] };
  town.rewards.set(id, row);
  await db.put('townRewards', row);
  return friend;
}

// ---------------- もちもの・コイン ----------------
export function owned() {
  const c = { ...town.meta.bought };
  for (const r of town.rewards.values()) for (const i of r.items) c[i] = (c[i] || 0) + 1;
  return c;
}
export function inventory() {
  const c = owned();
  for (const m of town.months.values()) for (const it of m.items) c[it.i] = (c[it.i] || 0) - 1;
  for (const k of Object.keys(c)) if (c[k] <= 0) delete c[k];
  return c;
}
export function coins() {
  let n = -town.meta.spent;
  for (const r of town.rewards.values()) n += r.coins + (r.bonus || 0);
  return Math.max(0, n);
}
export async function buy(id) {
  const p = SP[id].p;
  if (!p || coins() < p) return false;
  await saveMeta({ spent: town.meta.spent + p, bought: { ...town.meta.bought, [id]: (town.meta.bought[id] || 0) + 1 } });
  return true;
}
/** 買い物の取り消し（もう置いてしまった物は戻せない） */
export async function unbuy(id) {
  if (!town.meta.bought[id] || !inventory()[id]) return false;
  const bought = { ...town.meta.bought, [id]: town.meta.bought[id] - 1 };
  if (!bought[id]) delete bought[id];
  await saveMeta({ spent: town.meta.spent - SP[id].p, bought });
  return true;
}

/** まだ町を見ていない「新しく届いた物」があるか */
export const hasNews = () => !town.meta.opened || town.rewards.size > town.meta.seen;
export const markSeen = () => (hasNews() ? saveMeta({ opened: true, seen: town.rewards.size }) : null);

// ---------------- 配置 ----------------
export function footprint(it) {
  const s = SP[it.i];
  return it.f & 1 ? [s.d, s.w] : [s.w, s.d];
}
/** その物が使うマス。町からはみ出すときは null */
export function cellsOf(it) {
  const [w, d] = footprint(it);
  if (it.x < 0 || it.y < 0 || it.x + w > N || it.y + d > N) return null;
  const out = [];
  for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) out.push((it.y + j) * N + it.x + i);
  return out;
}
export function occupied(month, except) {
  const s = roadSet(month.month);
  for (const it of month.items) if (it !== except) (cellsOf(it) || []).forEach((c) => s.add(c));
  return s;
}
export function canPlace(month, it, except) {
  const cs = cellsOf(it);
  if (!cs) return false;
  const occ = occupied(month, except);
  return !cs.some((c) => occ.has(c));
}
/** (x,y) にいちばん近い、置ける場所 */
export function nearestFree(month, it, x, y) {
  let best = null;
  for (let v = 0; v < N; v++) for (let u = 0; u < N; u++) {
    const d = (u - x) ** 2 + (v - y) ** 2;
    if ((!best || d < best.d) && canPlace(month, { ...it, x: u, y: v })) best = { x: u, y: v, d };
  }
  return best;
}

/** おまかせ配置。道が隠れにくく、同じテーマが集まる場所を選ぶ。置けた数を返す */
export function autoPlace(month, ids) {
  const road = roadSet(month.month);
  const themeIdx = (id) => Object.values(THEMES).findIndex((t) => t.items.includes(id));
  const tall = (id) => (sizeOf(id) === 0 ? 3 : sizeOf(id) === 1 ? 2 : 1);
  const order = [...ids].sort((a, b) => SP[b].w * SP[b].d - SP[a].w * SP[a].d);
  let placed = 0;
  for (const id of order) {
    const occ = occupied(month);
    let best = null;
    for (let k = 0; k < 70; k++) {
      const it = { i: id, x: (Math.random() * N) | 0, y: (Math.random() * N) | 0, f: Math.random() < 0.88 ? (Math.random() * 2) | 0 : 2 + ((Math.random() * 2) | 0) };
      const cs = cellsOf(it);
      if (!cs || cs.some((c) => occ.has(c))) continue;
      let score = Math.random() * 1.5;
      // 背の高い物のうしろに道があると、道が見えなくなるので避ける
      for (let b = 1; b <= tall(id); b++) if (it.x - b >= 0 && it.y - b >= 0 && road.has((it.y - b) * N + it.x - b)) score -= 2;
      for (const o of month.items) {
        const dx = o.x - it.x;
        const dy = o.y - it.y;
        const dist = Math.abs(dx) + Math.abs(dy);
        if (dist <= 5 && themeIdx(o.i) === themeIdx(id)) score += 0.3;
        // 画面上で前後に重なる場所は避ける（大きい物どうしほど強く）
        const reach = tall(dx + dy > 0 ? o.i : id) + 1;
        if (Math.abs(dx - dy) <= 2 && Math.abs(dx + dy) <= reach * 2) score -= 0.7 * reach;
      }
      if (!best || score > best.score) best = { it, score };
    }
    if (best) { month.items.push(best.it); placed++; }
  }
  return placed;
}

/** 記録か町がある、いちばん古い月 */
export function firstMonth() {
  return [...town.months.keys()].sort()[0] || todayKey().slice(0, 7);
}
