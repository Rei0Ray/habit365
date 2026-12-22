// 汎用UI部品：ボトムシート / 確認ダイアログ / トースト / ドラッグ並び替え
const layer = () => document.getElementById('layer');

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function haptic(ms = 8) {
  try { navigator.vibrate && navigator.vibrate(ms); } catch { /* noop */ }
}

// ---------------------------------------------------------------------
//  ボトムシート（Android の戻るボタンでも閉じられる）
// ---------------------------------------------------------------------
const stack = [];
let ignorePop = 0;
// シートを閉じた直後に別のシートを開くとき、履歴の「戻る」が終わってから
// 新しい履歴を積むための待ち合わせ
let historyIdle = Promise.resolve();
let resolveIdle = null;

function historyBack() {
  ignorePop++;
  historyIdle = new Promise((res) => { resolveIdle = res; });
  history.back();
  // 念のため、popstate が来なくても先に進めるようにする
  setTimeout(() => { if (resolveIdle) { resolveIdle(); resolveIdle = null; } }, 400);
}

window.addEventListener('popstate', () => {
  if (ignorePop > 0) {
    ignorePop--;
    if (resolveIdle) { resolveIdle(); resolveIdle = null; }
    return;
  }
  const top = stack[stack.length - 1];
  if (top) top.close({ fromHistory: true });
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && stack.length) stack[stack.length - 1].close();
});

/**
 * @param {object} o
 *   html: シートの中身 / head: {title,left,right} 上部の見出しとボタン
 *   full: 全画面に近い高さ / onClose: 閉じた後 / beforeClose: falseを返すと閉じない
 */
export function openSheet(o) {
  const bd = document.createElement('div');
  bd.className = 'backdrop';
  const el = document.createElement('div');
  el.className = 'sheet' + (o.full ? ' full' : '') + (o.className ? ' ' + o.className : '');
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  const head = o.head
    ? `<div class="sheet-head"><button class="sh-btn" data-sheet="left">${o.head.left ?? ''}</button><b>${o.head.title ?? ''}</b><button class="sh-btn r" data-sheet="right">${o.head.right ?? ''}</button></div>`
    : '';
  el.innerHTML = `<div class="grab-zone"><div class="grab"></div></div>${head}<div class="body">${o.html || ''}</div>`;
  layer().append(bd, el);
  requestAnimationFrame(() => requestAnimationFrame(() => { bd.classList.add('show'); el.classList.add('show'); }));

  let closed = false;
  const api = {
    el,
    body: el.querySelector('.body'),
    async close(opts = {}) {
      if (closed) return;
      if (!opts.force && o.beforeClose && (await o.beforeClose()) === false) {
        if (opts.fromHistory) history.pushState({ sheet: true }, '');
        return;
      }
      closed = true;
      const i = stack.indexOf(api);
      if (i >= 0) stack.splice(i, 1);
      if (!opts.fromHistory && api.pushed) historyBack();
      document.activeElement && document.activeElement.blur && document.activeElement.blur();
      bd.classList.remove('show');
      el.classList.remove('show');
      setTimeout(() => { bd.remove(); el.remove(); }, 320);
      o.onClose && o.onClose();
    },
  };
  historyIdle.then(() => { if (!closed) { history.pushState({ sheet: true }, ''); api.pushed = true; } });
  stack.push(api);
  bd.addEventListener('click', () => api.close());
  if (o.head) {
    el.querySelector('[data-sheet="left"]').addEventListener('click', () => (o.onLeft ? o.onLeft(api) : api.close()));
    el.querySelector('[data-sheet="right"]').addEventListener('click', () => o.onRight && o.onRight(api));
  }
  enableSwipeDown(el, api);
  return api;
}

/**
 * 全画面の画面（町など）。シートと同じく、戻るボタンで閉じられる。
 *   beforeClose: falseを返すと閉じない / onClose: 閉じた後
 */
export function openScreen(o) {
  const el = document.createElement('section');
  el.className = 'screen' + (o.className ? ' ' + o.className : '');
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  if (o.label) el.setAttribute('aria-label', o.label);
  el.innerHTML = o.html || '';
  layer().append(el);
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('show')));
  let closed = false;
  const api = {
    el,
    close(opts = {}) {
      if (closed) return;
      if (!opts.force && o.beforeClose && o.beforeClose() === false) {
        if (opts.fromHistory) history.pushState({ sheet: true }, '');
        return;
      }
      closed = true;
      const i = stack.indexOf(api);
      if (i >= 0) stack.splice(i, 1);
      if (!opts.fromHistory && api.pushed) historyBack();
      el.classList.remove('show');
      setTimeout(() => el.remove(), 300);
      o.onClose && o.onClose();
    },
  };
  historyIdle.then(() => { if (!closed) { history.pushState({ sheet: true }, ''); api.pushed = true; } });
  stack.push(api);
  return api;
}

/** つまみ部分を下にスワイプして閉じる */
function enableSwipeDown(el, api) {
  const zone = el.querySelector('.grab-zone');
  let y0 = null;
  let dy = 0;
  zone.addEventListener('pointerdown', (e) => {
    y0 = e.clientY; dy = 0;
    zone.setPointerCapture(e.pointerId);
    el.style.transition = 'none';
  });
  zone.addEventListener('pointermove', (e) => {
    if (y0 === null) return;
    dy = Math.max(0, e.clientY - y0);
    el.style.transform = `translateY(${dy}px)`;
  });
  const end = () => {
    if (y0 === null) return;
    y0 = null;
    el.style.transition = '';
    el.style.transform = '';
    if (dy > 90) api.close();
  };
  zone.addEventListener('pointerup', end);
  zone.addEventListener('pointercancel', end);
}

export function closeAllSheets() {
  for (const s of [...stack].reverse()) s.close({ force: true });
}

export function sheetOpen() {
  return stack.length > 0;
}

// ---------------------------------------------------------------------
//  確認ダイアログ
// ---------------------------------------------------------------------
export function confirmDialog({ title, message = '', ok = 'OK', cancel = 'キャンセル', danger = false }) {
  return new Promise((resolve) => {
    const bd = document.createElement('div');
    bd.className = 'backdrop dlg';
    const el = document.createElement('div');
    el.className = 'dialog';
    el.setAttribute('role', 'alertdialog');
    el.innerHTML = `<h3>${esc(title)}</h3>${message ? `<p>${esc(message)}</p>` : ''}<div class="acts">${cancel ? `<button class="btn" data-a="0">${esc(cancel)}</button>` : ''}<button class="btn ${danger ? 'danger' : 'dark'}" data-a="1">${esc(ok)}</button></div>`;
    layer().append(bd, el);
    requestAnimationFrame(() => requestAnimationFrame(() => { bd.classList.add('show'); el.classList.add('show'); }));
    const done = (v) => {
      bd.classList.remove('show'); el.classList.remove('show');
      setTimeout(() => { bd.remove(); el.remove(); }, 250);
      resolve(v);
    };
    el.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b) done(b.dataset.a === '1'); });
    bd.addEventListener('click', () => done(false));
  });
}

export const alertDialog = (title, message) => confirmDialog({ title, message, cancel: null });

// ---------------------------------------------------------------------
//  トースト（「元に戻す」付き）
// ---------------------------------------------------------------------
let toastWrap = null;
let toastTimer = null;
export function clearToast() {
  clearTimeout(toastTimer);
  if (toastWrap) toastWrap.innerHTML = '';
}

/** card: 文章の代わりに出すHTML（届いたお知らせ用） / main: 大きいボタン */
export function toast(msg, { action, onAction, duration = 2800, color, card, main, onMain } = {}) {
  if (!toastWrap) {
    toastWrap = document.createElement('div');
    toastWrap.className = 'toast-wrap';
    document.body.append(toastWrap);
  }
  clearTimeout(toastTimer);
  toastWrap.innerHTML = '';
  const t = document.createElement('div');
  t.className = 'toast';
  t.setAttribute('role', 'status');
  if (card) {
    t.className = 'toast card';
    t.innerHTML = `${card}<div class="rw-act">${main ? `<button class="rw-main" data-main>${esc(main)}</button>` : ''}${action ? `<button data-undo>${esc(action)}</button>` : ''}</div>`;
  } else t.innerHTML = `${color ? `<i class="sq" style="background:${color}"></i>` : ''}<span>${esc(msg)}</span>${action ? `<button>${esc(action)}</button>` : ''}`;
  toastWrap.append(t);
  const hide = () => { t.classList.add('out'); setTimeout(() => t.remove(), 200); };
  if (main) t.querySelector('[data-main]').addEventListener('click', () => { hide(); onMain && onMain(); });
  if (action) t.querySelector(card ? '[data-undo]' : 'button').addEventListener('click', () => { hide(); onAction && onAction(); });
  toastTimer = setTimeout(hide, duration);
}

// ---------------------------------------------------------------------
//  ドラッグで並び替え（ハンドル [data-handle] を掴んで動かす）
// ---------------------------------------------------------------------
export function makeSortable(list, itemSelector, onDrop) {
  list.addEventListener('pointerdown', (e) => {
    const handle = e.target.closest('[data-handle]');
    if (!handle || !list.contains(handle)) return;
    const item = handle.closest(itemSelector);
    if (!item) return;
    e.preventDefault();
    const items = [...list.querySelectorAll(itemSelector)];
    const startIndex = items.indexOf(item);
    const rects = items.map((it) => it.getBoundingClientRect());
    const y0 = e.clientY;
    let target = startIndex;
    handle.setPointerCapture(e.pointerId);
    item.classList.add('dragging');
    items.forEach((it) => { if (it !== item) it.style.transition = 'transform .2s cubic-bezier(.2,.8,.2,1)'; });
    item.style.transition = 'none';
    haptic(12);

    const move = (ev) => {
      const dy = ev.clientY - y0;
      item.style.transform = `translateY(${dy}px) scale(1.02)`;
      const center = rects[startIndex].top + rects[startIndex].height / 2 + dy;
      let t = 0;
      for (let i = 0; i < rects.length; i++) if (center > rects[i].top + rects[i].height / 2) t = i;
      if (center < rects[0].top + rects[0].height / 2) t = 0;
      if (t !== target) { target = t; haptic(5); }
      const h = rects[startIndex].height + 9;
      items.forEach((it, i) => {
        if (it === item) return;
        let shift = 0;
        if (startIndex < target && i > startIndex && i <= target) shift = -h;
        if (startIndex > target && i < startIndex && i >= target) shift = h;
        it.style.transform = shift ? `translateY(${shift}px)` : '';
      });
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      items.forEach((it) => { it.style.transition = ''; it.style.transform = ''; });
      item.classList.remove('dragging');
      if (target !== startIndex) {
        const order = items.slice();
        order.splice(startIndex, 1);
        order.splice(target, 0, item);
        order.forEach((it) => list.append(it));
        // リストの末尾に固定要素（追加ボタンなど）がある場合は後ろへ戻す
        list.querySelectorAll('[data-sortable-tail]').forEach((n) => list.append(n));
        onDrop(order);
      }
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  });
}

// ---------------------------------------------------------------------
//  ファイルの保存（スマホでは共有シート、PCではダウンロード）
// ---------------------------------------------------------------------
export async function saveFile(blob, filename, { title } = {}) {
  const file = new File([blob], filename, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: title || filename });
      return 'shared';
    } catch (err) {
      if (err && err.name === 'AbortError') return 'cancelled';
      // 共有に失敗した場合はダウンロードにフォールバック
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}
