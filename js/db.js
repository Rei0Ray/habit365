// =====================================================================
//  データ保存レイヤー（IndexedDB）
// ---------------------------------------------------------------------
//  ■ アップデートしてもデータが消えない・移行できるための仕組み
//
//  1. アプリ本体（HTML/JS/CSS）とデータは完全に別。アプリを更新しても
//     IndexedDB の中身には触れない。
//
//  2. データには「データ形式バージョン」(FORMAT_VERSION) がついている。
//     データの形を変えたくなったら：
//       - FORMAT_VERSION を 1 つ上げる
//       - MIGRATIONS[新バージョン] に stores()（入れ物の追加）と
//         data()（中身の変換）を書く
//     起動時に、古いバージョンから順番に v1→v2→v3… と自動変換される。
//     何回分アップデートを飛ばしても大丈夫。
//
//  3. 変換の前には、必ず変換前のデータ丸ごとを backups ストアに退避する。
//
//  4. バックアップファイル（JSON）も同じ「スナップショット形式」。
//     古いファイルを読み込んでも、同じ MIGRATIONS で最新形式に変換される。
//
//  5. データは機能ごとの「箱（ストア）」に分かれている。
//     habits / habitRecords（目標と記録）、townRewards / townMonths（365の道）。将来ジャーナルや Todo を足すときは
//     新しいストア（例: journalEntries, todos）を MIGRATIONS で追加するだけで、
//     既存データには影響しない。エクスポートにも自動で含まれる。
// =====================================================================

export const DB_NAME = 'habit365';
export const APP_ID = 'habit365';

/** 現在のデータ形式バージョン。データの形を変えるときだけ上げる。 */
export const FORMAT_VERSION = 2;

/** 自動バックアップを何件まで残すか */
const MAX_AUTO_BACKUPS = 8;

// ストア（データの箱）の定義。meta と backups は特別扱い。
// keyPath: 主キー / indexes: 検索用
const STORE_DEFS = {
  meta: { keyPath: 'key' },
  habits: { keyPath: 'id' },
  habitRecords: { keyPath: ['habitId', 'date'], indexes: [['habitId', 'habitId'], ['date', 'date']] },
  townRewards: { keyPath: 'id' },
  townMonths: { keyPath: 'month' },
  backups: { keyPath: 'id', autoIncrement: true, indexes: [['createdAt', 'createdAt']] },
};

/** スナップショット（エクスポート）に含めないストア */
const NON_DATA_STORES = ['backups'];

/**
 * データ形式の移行定義。キーは「移行先のバージョン」。
 *   stores(db, tx): ストアの追加・削除など入れ物の変更
 *   data(data):     スナップショットの data 部分を受け取り、新形式にして返す（純粋関数）
 *
 * 例）将来ジャーナル機能を足すとき:
 *   3: {
 *     stores(db, tx, createStore) { createStore(db, 'journalEntries', { keyPath: 'date' }); },
 *     data(d) { d.journalEntries = d.journalEntries || []; return d; },
 *   },
 * 例）記録にメモ以外の項目を足すとき:
 *   4: {
 *     data(d) { d.habitRecords = d.habitRecords.map(r => ({ ...r, mood: null })); return d; },
 *   },
 */
export const MIGRATIONS = {
  // v2（アプリ 1.2.0）：「365の道」の箱を追加。目標と記録はそのまま。
  // これまでの記録の分のアイテムとコインは、起動時に town/data.js がまとめて渡す。
  2: {
    stores(db, tx, createStore) {
      createStore(db, 'townRewards', STORE_DEFS.townRewards);
      createStore(db, 'townMonths', STORE_DEFS.townMonths);
    },
  },
};

function createStore(db, name, def) {
  if (db.objectStoreNames.contains(name)) return;
  const store = db.createObjectStore(name, { keyPath: def.keyPath, autoIncrement: !!def.autoIncrement });
  for (const [idxName, path] of def.indexes || []) store.createIndex(idxName, path);
}

function reqP(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('transaction aborted'));
  });
}

function dataStoreNames(db) {
  return [...db.objectStoreNames].filter((n) => !NON_DATA_STORES.includes(n));
}

/**
 * トランザクション内の全データを読み出してスナップショットの data 部分を作る。
 * 古いSafariでもトランザクションが途中で閉じないよう、Promiseではなく
 * コールバックで続きの処理を同じトランザクション内で行う。
 */
function dumpAll(tx, names, done) {
  const data = {};
  let pending = names.length;
  if (!pending) return done(data);
  for (const name of names) {
    const r = tx.objectStore(name).getAll();
    r.onsuccess = () => {
      if (name === 'meta') {
        data.meta = {};
        for (const row of r.result) data.meta[row.key] = row.value;
      } else {
        data[name] = r.result;
      }
      if (--pending === 0) done(data);
    };
  }
}

/** data 部分の内容でストアを置き換える（同じトランザクション内） */
function writeAll(tx, names, data) {
  for (const name of names) {
    const store = tx.objectStore(name);
    store.clear();
    if (name === 'meta') {
      for (const [key, value] of Object.entries(data.meta || {})) store.put({ key, value });
    } else {
      for (const row of data[name] || []) store.put(row);
    }
  }
}

function makeSnapshot(data, format, reason) {
  return {
    app: APP_ID,
    format,
    exportedAt: new Date().toISOString(),
    reason: reason || 'export',
    data,
  };
}

/**
 * スナップショットを最新形式に変換する（読み込み時・DB更新時の共通処理）。
 * 元のオブジェクトは変更しない。
 */
export function migrateSnapshot(snap) {
  if (!snap || typeof snap !== 'object' || snap.app !== APP_ID || !snap.data) {
    throw new Error('このファイルは「365マス」のバックアップではないようです。');
  }
  const from = Number(snap.format) || 1;
  if (from > FORMAT_VERSION) {
    throw new Error('新しいバージョンのアプリで作られたバックアップです。アプリを最新に更新してから読み込んでください。');
  }
  let data = JSON.parse(JSON.stringify(snap.data));
  for (let v = from + 1; v <= FORMAT_VERSION; v++) {
    if (MIGRATIONS[v] && MIGRATIONS[v].data) data = MIGRATIONS[v].data(data);
  }
  data = sanitize(data);
  return { ...snap, format: FORMAT_VERSION, data };
}

/** 読み込むデータの最低限の整合性チェック */
function sanitize(data) {
  data.meta = data.meta && typeof data.meta === 'object' ? data.meta : {};
  data.habits = Array.isArray(data.habits) ? data.habits.filter((h) => h && h.id && Array.isArray(h.levels)) : [];
  const ids = new Set(data.habits.map((h) => h.id));
  data.habitRecords = Array.isArray(data.habitRecords)
    ? data.habitRecords.filter((r) => r && ids.has(r.habitId) && /^\d{4}-\d{2}-\d{2}$/.test(r.date))
    : [];
  data.townRewards = Array.isArray(data.townRewards) ? data.townRewards.filter((r) => r && typeof r.id === 'string' && Array.isArray(r.items) && Number.isFinite(r.coins)) : [];
  data.townMonths = Array.isArray(data.townMonths) ? data.townMonths.filter((m) => m && /^\d{4}-\d{2}$/.test(m.month) && Array.isArray(m.items)) : [];
  return data;
}

let dbPromise = null;
let blockedHandler = () => {};

export function onBlocked(fn) {
  blockedHandler = fn;
}

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, FORMAT_VERSION);
    req.onblocked = () => blockedHandler();
    req.onerror = () => reject(req.error);
    req.onupgradeneeded = (e) => {
      const db = req.result;
      const tx = req.transaction;
      const oldVersion = e.oldVersion;

      if (oldVersion === 0) {
        // 新規インストール：最新の入れ物をすべて作る
        for (const [name, def] of Object.entries(STORE_DEFS)) createStore(db, name, def);
        return;
      }

      // ---- 既存データの移行 ----
      // backups ストアは必ず用意（変換前データの退避先）
      createStore(db, 'backups', STORE_DEFS.backups);
      const oldNames = dataStoreNames(db);
      const needsDataMigration = Object.keys(MIGRATIONS).some((v) => v > oldVersion && v <= FORMAT_VERSION && MIGRATIONS[v].data);

      // 変換前のデータを丸ごと退避してから、入れ物と中身を変換する
      dumpAll(tx, oldNames, (oldData) => {
        try {
        tx.objectStore('backups').add({
          createdAt: new Date().toISOString(),
          reason: `アップデート前の自動バックアップ（データ形式 v${oldVersion} → v${FORMAT_VERSION}）`,
          snapshot: makeSnapshot(oldData, oldVersion, 'auto-migration'),
        });
        for (let v = oldVersion + 1; v <= FORMAT_VERSION; v++) {
          if (MIGRATIONS[v] && MIGRATIONS[v].stores) MIGRATIONS[v].stores(db, tx, createStore);
        }
        // 定義済みで足りないストアがあれば作る
        for (const [name, def] of Object.entries(STORE_DEFS)) createStore(db, name, def);
        if (needsDataMigration) {
          const migrated = migrateSnapshot(makeSnapshot(oldData, oldVersion));
          writeAll(tx, dataStoreNames(db), migrated.data);
        }
        } catch (err) {
          console.error('migration failed', err);
          tx.abort(); // 失敗したら何も変更しない（元のデータのまま）
        }
      });
    };
    req.onsuccess = () => {
      const db = req.result;
      // 別のタブで新しいバージョンが開かれたら、こちらは閉じて道を譲る
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
  });
  return dbPromise;
}

// ---------------------------------------------------------------------
//  基本操作
// ---------------------------------------------------------------------

export async function getAll(storeName) {
  const db = await openDB();
  return reqP(db.transaction(storeName).objectStore(storeName).getAll());
}

export async function put(storeName, value) {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).put(value);
  return txDone(tx);
}

export async function putMany(storeName, values) {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readwrite');
  const s = tx.objectStore(storeName);
  for (const v of values) s.put(v);
  return txDone(tx);
}

export async function remove(storeName, key) {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).delete(key);
  return txDone(tx);
}

/** 目標と、その目標の記録をまとめて削除 */
export async function removeHabitWithRecords(habitId) {
  const db = await openDB();
  const tx = db.transaction(['habits', 'habitRecords'], 'readwrite');
  tx.objectStore('habits').delete(habitId);
  const idx = tx.objectStore('habitRecords').index('habitId');
  idx.openKeyCursor(IDBKeyRange.only(habitId)).onsuccess = (e) => {
    const cur = e.target.result;
    if (cur) {
      tx.objectStore('habitRecords').delete(cur.primaryKey);
      cur.continue();
    }
  };
  return txDone(tx);
}

export async function getMeta(key, fallback) {
  const db = await openDB();
  const row = await reqP(db.transaction('meta').objectStore('meta').get(key));
  return row ? row.value : fallback;
}

export async function setMeta(key, value) {
  return put('meta', { key, value });
}

// ---------------------------------------------------------------------
//  バックアップ（書き出し / 読み込み / 自動バックアップ）
// ---------------------------------------------------------------------

/** 全データのスナップショット（= バックアップファイルの中身）を作る */
export async function exportSnapshot(reason = 'export') {
  const db = await openDB();
  const names = dataStoreNames(db);
  const tx = db.transaction(names);
  const data = await new Promise((resolve, reject) => {
    tx.onerror = () => reject(tx.error);
    dumpAll(tx, names, resolve);
  });
  return makeSnapshot(data, FORMAT_VERSION, reason);
}

/** 現在のデータを backups ストアに退避（古いものから自動で削除） */
export async function createAutoBackup(reason) {
  const snapshot = await exportSnapshot('auto');
  const db = await openDB();
  const tx = db.transaction('backups', 'readwrite');
  const store = tx.objectStore('backups');
  const done = txDone(tx);
  store.add({ createdAt: new Date().toISOString(), reason, snapshot }).onsuccess = () => {
    store.getAllKeys().onsuccess = (e) => {
      const all = e.target.result;
      if (all.length > MAX_AUTO_BACKUPS) {
        for (const key of all.slice(0, all.length - MAX_AUTO_BACKUPS)) store.delete(key);
      }
    };
  };
  return done;
}

export async function listBackups() {
  const rows = await getAll('backups');
  return rows
    .map((r) => ({
      id: r.id,
      createdAt: r.createdAt,
      reason: r.reason,
      habits: (r.snapshot.data.habits || []).length,
      records: (r.snapshot.data.habitRecords || []).length,
    }))
    .reverse();
}

export async function getBackupSnapshot(id) {
  const db = await openDB();
  const row = await reqP(db.transaction('backups').objectStore('backups').get(id));
  return row ? row.snapshot : null;
}

/**
 * スナップショットでデータを置き換える。
 * 置き換える前に、今のデータを自動バックアップしておく。
 */
export async function replaceWithSnapshot(snap, reason) {
  const migrated = migrateSnapshot(snap);
  await createAutoBackup(reason || '復元・読み込み前の自動バックアップ');
  const db = await openDB();
  const names = dataStoreNames(db);
  const tx = db.transaction(names, 'readwrite');
  const done = txDone(tx);
  // 端末固有の情報（最終バックアップ日時など。キーが device. で始まるもの）は維持する
  tx.objectStore('meta').getAll().onsuccess = (e) => {
    const keepMeta = {};
    for (const row of e.target.result) if (row.key.startsWith('device.')) keepMeta[row.key] = row.value;
    const incoming = Object.fromEntries(Object.entries(migrated.data.meta || {}).filter(([k]) => !k.startsWith('device.')));
    writeAll(tx, names, { ...migrated.data, meta: { ...incoming, ...keepMeta } });
  };
  return done;
}

/** ブラウザに「このデータを勝手に消さないで」と頼む */
export async function requestPersist() {
  try {
    if (!navigator.storage || !navigator.storage.persist) return null;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return null;
  }
}

export async function isPersisted() {
  try {
    return navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : null;
  } catch {
    return null;
  }
}
