// アプリの状態（メモリ上）と、データの読み書き。
// 画面はこの store を通してだけデータを変更する。
import * as db from './db.js';
import { todayKey, addDays, keyToDate, dateToKey } from './dates.js';

export const state = {
  habits: [], // order 順
  records: new Map(), // habitId -> Map(date -> record)
  settings: { weekStart: 0 },
  device: { lastBackupAt: null, backupNudgeAt: null, onboarded: false },
};

const listeners = new Set();
export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function emit(what) {
  for (const fn of listeners) fn(what);
}

export function uid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

export async function load() {
  const [habits, records, settings, device] = await Promise.all([
    db.getAll('habits'),
    db.getAll('habitRecords'),
    db.getMeta('settings', {}),
    db.getMeta('device.info', {}),
  ]);
  state.habits = habits.sort((a, b) => a.order - b.order);
  state.records = new Map();
  for (const h of state.habits) state.records.set(h.id, new Map());
  for (const r of records) {
    if (!state.records.has(r.habitId)) continue;
    state.records.get(r.habitId).set(r.date, r);
  }
  state.settings = { weekStart: 0, ...settings };
  state.device = { lastBackupAt: null, backupNudgeAt: null, onboarded: false, ...device };
  emit('all');
}

// ---------------- 設定 ----------------
export async function updateSettings(patch) {
  state.settings = { ...state.settings, ...patch };
  await db.setMeta('settings', state.settings);
  emit('settings');
}

export async function updateDevice(patch) {
  state.device = { ...state.device, ...patch };
  await db.setMeta('device.info', state.device);
}

// ---------------- 目標 ----------------
export function getHabit(id) {
  return state.habits.find((h) => h.id === id);
}

export async function saveHabit(habit) {
  const now = new Date().toISOString();
  const exists = getHabit(habit.id);
  if (!exists) {
    habit.createdAt = now;
    habit.order = state.habits.length ? Math.max(...state.habits.map((h) => h.order)) + 1 : 0;
    state.habits.push(habit);
    state.records.set(habit.id, new Map());
  } else {
    Object.assign(exists, habit);
    habit = exists;
  }
  habit.updatedAt = now;

  // 削除された達成度の記録は「未達成」に戻す（メモは残す）
  const levelIds = new Set(habit.levels.map((l) => l.id));
  const changed = [];
  for (const rec of state.records.get(habit.id).values()) {
    if (rec.level && !levelIds.has(rec.level)) {
      rec.level = null;
      rec.updatedAt = now;
      changed.push(rec);
    }
  }
  await db.put('habits', habit);
  if (changed.length) {
    for (const r of changed) if (!r.note) state.records.get(habit.id).delete(r.date);
    await db.putMany('habitRecords', changed.filter((r) => r.note));
    for (const r of changed.filter((r) => !r.note)) await db.remove('habitRecords', [r.habitId, r.date]);
  }
  emit('habits');
  return habit;
}

/** 達成度ごとの記録数（削除確認に使う） */
export function countByLevel(habitId) {
  const counts = {};
  for (const r of state.records.get(habitId)?.values() || []) if (r.level) counts[r.level] = (counts[r.level] || 0) + 1;
  return counts;
}

export async function deleteHabit(id) {
  await db.createAutoBackup(`目標「${getHabit(id)?.name || ''}」を削除する前の自動バックアップ`);
  await db.removeHabitWithRecords(id);
  state.habits = state.habits.filter((h) => h.id !== id);
  state.records.delete(id);
  emit('habits');
}

export async function reorderHabits(ids) {
  ids.forEach((id, i) => {
    const h = getHabit(id);
    if (h) h.order = i;
  });
  state.habits.sort((a, b) => a.order - b.order);
  await db.putMany('habits', state.habits);
  emit('habits');
}

// ---------------- 記録 ----------------
export function getRecord(habitId, date) {
  return state.records.get(habitId)?.get(date) || null;
}

/** 記録の達成度情報 { level, index } を返す。未達成なら null */
export function levelOf(habit, date) {
  const rec = getRecord(habit.id, date);
  if (!rec || !rec.level) return null;
  const index = habit.levels.findIndex((l) => l.id === rec.level);
  if (index < 0) return null;
  return { level: habit.levels[index], index };
}

/**
 * 記録を保存。level が null かつメモも空なら記録自体を削除。
 * 戻り値は「元に戻す」用の、変更前の記録。
 */
export async function setRecord(habitId, date, { level, note }) {
  const map = state.records.get(habitId);
  const prev = map.get(date) ? { ...map.get(date) } : null;
  const next = {
    habitId,
    date,
    level: level === undefined ? prev?.level ?? null : level,
    note: note === undefined ? prev?.note ?? '' : note,
    updatedAt: new Date().toISOString(),
  };
  if (!next.level && !next.note) {
    map.delete(date);
    await db.remove('habitRecords', [habitId, date]);
  } else {
    map.set(date, next);
    await db.put('habitRecords', next);
  }
  emit('records');
  return prev;
}

/** setRecord の取り消し */
export async function restoreRecord(habitId, date, prev) {
  const map = state.records.get(habitId);
  if (!map) return;
  if (prev) {
    map.set(date, prev);
    await db.put('habitRecords', prev);
  } else {
    map.delete(date);
    await db.remove('habitRecords', [habitId, date]);
  }
  emit('records');
}

// ---------------- 集計 ----------------
function achieved(habit, date) {
  return !!levelOf(habit, date);
}

/** 期間 [from, to] の達成日数と、経過日数（未来は数えない） */
export function rangeStats(habit, from, to) {
  const today = todayKey();
  const end = to < today ? to : today;
  let done = 0;
  let elapsed = 0;
  if (end >= from) {
    for (let d = from; d <= end; d = addDays(d, 1)) {
      elapsed++;
      if (achieved(habit, d)) done++;
    }
  }
  return { done, elapsed, rate: elapsed ? Math.round((done / elapsed) * 100) : 0 };
}

/** 現在の連続日数（今日がまだ未記録なら昨日までで数える） */
export function currentStreak(habit) {
  let d = todayKey();
  if (!achieved(habit, d)) d = addDays(d, -1);
  let n = 0;
  while (achieved(habit, d)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

/** 期間内の最長連続日数 */
export function longestStreak(habit, from, to) {
  const dates = [...(state.records.get(habit.id)?.keys() || [])].filter((d) => d >= from && d <= to && achieved(habit, d)).sort();
  let best = 0;
  let run = 0;
  let prev = null;
  for (const d of dates) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

export function totalRecords() {
  let n = 0;
  for (const m of state.records.values()) n += m.size;
  return n;
}

/** 最初の記録日（バックアップのおすすめ表示用） */
export function firstRecordDate() {
  let first = null;
  for (const m of state.records.values()) for (const d of m.keys()) if (!first || d < first) first = d;
  return first;
}

export { keyToDate, dateToKey };
