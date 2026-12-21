// 日付ユーティリティ。日付はすべて "YYYY-MM-DD" 文字列（端末のローカル日付）で扱う。
// 将来ジャーナルやTodoを追加しても、同じ日付キーで横断的に扱えるようにしている。

export const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

const pad = (n) => String(n).padStart(2, '0');

export function toKey(y, m, d) {
  // m は 0 始まり
  return `${y}-${pad(m + 1)}-${pad(d)}`;
}

export function dateToKey(date) {
  return toKey(date.getFullYear(), date.getMonth(), date.getDate());
}

export function keyToDate(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function todayKey() {
  return dateToKey(new Date());
}

export function addDays(key, n) {
  const d = keyToDate(key);
  d.setDate(d.getDate() + n);
  return dateToKey(d);
}

export function daysInMonth(y, m) {
  return new Date(y, m + 1, 0).getDate();
}

export function daysInYear(y) {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 366 : 365;
}

/** 月の1日が、週の何列目から始まるか（weekStart: 0=日曜始まり, 1=月曜始まり） */
export function firstOffset(y, m, weekStart) {
  return (new Date(y, m, 1).getDay() - weekStart + 7) % 7;
}

export function weekdayLabels(weekStart) {
  return [...WEEKDAYS.slice(weekStart), ...WEEKDAYS.slice(0, weekStart)];
}

export function formatJP(key, withWeekday = true) {
  const d = keyToDate(key);
  const s = `${d.getMonth() + 1}月${d.getDate()}日`;
  return withWeekday ? `${s}（${WEEKDAYS[d.getDay()]}）` : s;
}

export function formatFullJP(key) {
  const d = keyToDate(key);
  return `${d.getFullYear()}年${formatJP(key)}`;
}

/** 2つの日付キーの差（日数） b - a */
export function diffDays(a, b) {
  return Math.round((keyToDate(b) - keyToDate(a)) / 86400000);
}
