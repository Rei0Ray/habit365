// テーマ色と、その明度違い5段階の色を作る。
// 記録データには「色そのもの」ではなく「段階番号(0〜4)」を保存しているので、
// あとからテーマ色を変えても過去の記録の色が自動で追従する。

export const THEME_COLORS = [
  { id: 'orange', name: 'オレンジ', base: '#E8742A' },
  { id: 'red', name: 'レッド', base: '#E0483E' },
  { id: 'pink', name: 'ピンク', base: '#DB5494' },
  { id: 'purple', name: 'パープル', base: '#8A63CC' },
  { id: 'blue', name: 'ブルー', base: '#3D78D8' },
  { id: 'teal', name: 'ターコイズ', base: '#2399AC' },
  { id: 'green', name: 'グリーン', base: '#2F9E62' },
  { id: 'olive', name: 'オリーブ', base: '#8E9E22' },
  { id: 'yellow', name: 'イエロー', base: '#E2A817' },
  { id: 'brown', name: 'ブラウン', base: '#8D6E57' },
  { id: 'navy', name: 'ネイビー', base: '#34508C' },
  { id: 'gray', name: 'グレー', base: '#6B625B' },
];

export const SHADE_LABELS = ['いちばん濃い', '濃い', 'ふつう', '薄い', 'いちばん薄い'];

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex([r, g, b]) {
  return '#' + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
}

function mix(hex, target, t) {
  const a = hexToRgb(hex);
  const b = hexToRgb(target);
  return rgbToHex(a.map((v, i) => v + (b[i] - v) * t));
}

const cache = new Map();

/** テーマ色から5段階の色（0=いちばん濃い 〜 4=いちばん薄い）を返す */
export function shadesOf(colorId) {
  if (cache.has(colorId)) return cache.get(colorId);
  const base = (THEME_COLORS.find((c) => c.id === colorId) || THEME_COLORS[0]).base;
  const s = [mix(base, '#1a1008', 0.3), base, mix(base, '#ffffff', 0.36), mix(base, '#ffffff', 0.6), mix(base, '#ffffff', 0.8)];
  cache.set(colorId, s);
  return s;
}

export function baseOf(colorId) {
  return shadesOf(colorId)[1];
}

/** 段階番号の色の上に乗せる文字色 */
export function textOn(shade) {
  return shade <= 1 ? '#ffffff' : '#3a2f28';
}
