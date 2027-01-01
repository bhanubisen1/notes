import { Editor } from './editor.js';

const $ = s => document.querySelector(s), body = document.body;
const host = window.chrome.webview;
const send = (cmd, data) => host.postMessage({ cmd, ...data });
const stickyId = new URLSearchParams(location.search).get('note');
const DAY = 864e5;

// ---------- icons ----------
const I = {
  sidebar: '<rect x="2.5" y="3.5" width="15" height="13" rx="3"/><path d="M8 3.5v13M4.8 7h1M4.8 9.5h1"/>',
  compose: '<path d="M16.5 10.5v4a2.5 2.5 0 0 1-2.500 2.500h-8.500a2.500 2.500 0 0 1-2.500-2.500v-8.500a2.500 2.500 0 0 1 2.500-2.500h4"/><path d="M8.200 11.800l.5-2.300 7-7a1.270 1.270 0 0 1 1.800 1.800l-7 7z"/>',
  search: '<circle cx="8.700" cy="8.700" r="5.200"/><path d="M12.700 12.700l4 4"/>',
  clear: '<circle cx="10" cy="10" r="8" fill="currentColor" stroke="none" opacity=".6"/><path d="M7.300 7.300l5.400 5.400M12.700 7.300l-5.400 5.400" stroke="var(--pane)"/>',
  back: '<path d="M12.500 4L6.500 10l6 6" stroke-width="2"/>',
  aa: '<path d="M1.800 15L6 4.800 10.200 15M3.200 11.700h5.600"/><circle cx="14.800" cy="12" r="3"/><path d="M17.800 8.900V15"/>',
  check: '<circle cx="4.700" cy="5.500" r="2.400"/><path d="M3.700 5.500l.8.800 1.300-1.500M10 5.500h7.500"/><circle cx="4.700" cy="14" r="2.400"/><path d="M10 14h7.500"/>',
  photo: '<rect x="2.500" y="3.800" width="15" height="12.400" rx="2.800"/><circle cx="7" cy="8" r="1.400"/><path d="M3 14.200l3.800-3.300 2.700 2.200 3.500-3.600 4.300 4.100"/>',
  popout: '<path d="M16.800 11.500v2.500a2.500 2.500 0 0 1-2.500 2.500H6a2.500 2.500 0 0 1-2.500-2.500V5.700a2.500 2.500 0 0 1 2.500-2.500h2.500"/><path d="M12 3.200h4.800V8M16.500 3.500l-6.300 6.300"/>',
  more: '<circle cx="10" cy="10" r="7.300"/><g fill="currentColor" stroke="none"><circle cx="6.700" cy="10" r="1"/><circle cx="10" cy="10" r="1"/><circle cx="13.300" cy="10" r="1"/></g>',
  gear: '<path d="M3 6h7M14.500 6H17M3 14h2.500M10 14h7"/><circle cx="12.200" cy="6" r="2.100"/><circle cx="7.700" cy="14" r="2.100"/>',
  pin: '<path d="M7 3h6M8 3v4.700L5.700 10.300c-.3.400-.1 1.200.6 1.200h7.400c.7 0 .9-.8.600-1.200L12 7.700V3M10 11.500V17"/>',
  folder: '<path d="M2.500 6.200A2.200 2.200 0 0 1 4.700 4h2.600c.6 0 1.100.2 1.500.6l.9.900h5.600a2.200 2.200 0 0 1 2.200 2.200v6.100a2.200 2.200 0 0 1-2.200 2.200H4.700a2.200 2.200 0 0 1-2.200-2.200z"/><path d="M2.500 8.500h15"/>',
  trash: '<path d="M3.500 5.500h13M8 5.500V4a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1.500M5 5.500l.8 9.700A2 2 0 0 0 7.800 17h4.400a2 2 0 0 0 2-1.800l.8-9.700M8.500 8.800v5M11.500 8.800v5"/>',
  plusCircle: '<circle cx="10" cy="10" r="7.300"/><path d="M10 6.800v6.400M6.800 10h6.400"/>',
  tick: '<path d="M4.500 10.500l3.700 3.700 7.300-8.200"/>',
  copy: '<rect x="7" y="7" width="10" height="10" rx="2.300"/><path d="M13 7V5.300A2.300 2.300 0 0 0 10.700 3H5.300A2.300 2.300 0 0 0 3 5.300v5.400A2.300 2.300 0 0 0 5.300 13H7"/>',
  undo: '<path d="M7 4L3.500 7.500 7 11M4 7.500h7.500a4.500 4.500 0 0 1 0 9H8"/>',
  edit: '<path d="M4 16l.8-3.200 8.700-8.700a1.700 1.700 0 0 1 2.400 2.400L7.200 15.200z"/>',
  keys: '<rect x="2" y="5" width="16" height="10.500" rx="2.500"/><path d="M5.200 8.300h.1M8.400 8.300h.1M11.600 8.300h.1M14.800 8.300h.1M6.500 12.200h7"/>',
  bigNote: '<rect x="3.500" y="2.500" width="13" height="15" rx="2.500"/><path d="M3.500 6h13M6.500 9.500h7M6.500 12.500h4.500"/>',
};
const icon = n => `<svg viewBox="0 0 20 20" aria-hidden="true">${I[n]}</svg>`;
for (const el of document.querySelectorAll('[data-icon]')) el.innerHTML = icon(el.dataset.icon);
for (const el of document.querySelectorAll('.tool[data-tip]')) el.setAttribute('aria-label', el.dataset.tip);
$('#top').innerHTML = icon('pin');

// ---------- state ----------
const notes = new Map();
let set = { zoom: 1, sidebar: true, listW: 268, folder: 'all', sel: null, folders: [] };
let win = { top: false, max: false, autostart: false, hotkey: '', theme: 'auto', popped: [] };
let cur = null, query = '', dirty = false, saveT = 0, showCreated = false;
const fresh = new Set(); // new notes that have nothing in them yet, so are not on disk

const ed = new Editor($('#ed'), {
  change: onEdit,
  selection: s => { fmt = s; if (fmtOpen) paintFormat(); },
  openLink: url => send('open', { url }),
  openImage: src => send('openMedia', { name: src.split('/').pop() }),
  saveImage, problem: toast,
});
let fmt = {}, fmtOpen = null;

const live = () => [...notes.values()].filter(n => !n.deleted);
const folderName = id => set.folders.find(f => f.id === id)?.name;
const saveSettings = () => { if (!stickyId) send('settings', { data: JSON.stringify(set) }); };
const store = n => send('save', { id: n.id, data: JSON.stringify(n) });

// ---------- saving ----------
function onEdit() {
  const n = notes.get(cur); if (!n) return;
  Object.assign(n, ed.summary(), { html: ed.html, modified: Date.now() });
  fresh.delete(n.id);
  dirty = true;
  clearTimeout(saveT); saveT = setTimeout(flush, 300);
  paintWhen(); title(); queueList();
}
function flush() {
  clearTimeout(saveT);
  if (!dirty) return;
  dirty = false;
  const n = notes.get(cur);
  if (n) store(n);
}
let listT = 0;
const queueList = () => { if (!stickyId && !listT) listT = setTimeout(() => { listT = 0; renderList(); }, 90); };
const title = () => { document.title = (stickyId && notes.get(cur)?.title) || 'Notes'; };

function saveImage(file) {
  return new Promise((ok, no) => {
    if (file.size > 40e6) return no(new Error('That picture is over 40 MB'));
    const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' }[file.type];
    if (!ext) return no(new Error('Only PNG, JPEG, GIF and WebP pictures can be added'));
    const req = crypto.randomUUID(), fr = new FileReader();
    waiting.set(req, { ok, no });
    fr.onerror = () => no(new Error('That picture could not be read'));
    fr.onload = () => send('media', { req, ext, b64: fr.result.split(',')[1] });
    fr.readAsDataURL(file);
  });
}
const waiting = new Map();

// ---------- dates ----------
const midnight = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const clock = t => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
function shortDate(t) {
  const m = midnight();
  if (t >= m) return clock(t);
  if (t >= m - DAY) return 'Yesterday';
  if (t >= m - 6 * DAY) return new Date(t).toLocaleDateString(undefined, { weekday: 'long' });
  return new Date(t).toLocaleDateString(undefined, { day: '2-digit', month: '2-digit', year: '2-digit' });
}
function groupOf(t) {
  const m = midnight(), d = new Date(t);
  if (t >= m) return 'Today';
  if (t >= m - DAY) return 'Yesterday';
  if (t >= m - 7 * DAY) return 'Previous 7 Days';
  if (t >= m - 30 * DAY) return 'Previous 30 Days';
  return d.getFullYear() === new Date().getFullYear() ? d.toLocaleDateString(undefined, { month: 'long' }) : String(d.getFullYear());
}
function paintWhen() {
  const n = notes.get(cur); if (!n) return;
  const t = showCreated ? n.created : n.modified;
  $('#when').textContent = (showCreated ? 'Created ' : '') + new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) + ' at ' + clock(t);
}

// ---------- list ----------
const words = () => query.toLowerCase().split(/\s+/).filter(Boolean);
function visible() {
  const w = words(), f = set.folder;
  return [...notes.values()]
    .filter(n => f === 'trash' ? n.deleted : !n.deleted && (f === 'all' || n.folder === f))
    .filter(n => !w.length || w.every(x => (n.text || '').toLowerCase().includes(x)))
    .sort((a, b) => f === 'trash' ? b.deleted - a.deleted : (!!b.pinned - !!a.pinned) || b.modified - a.modified);
}
function marked(text, w) {
  const out = document.createDocumentFragment();
  if (!w.length) { out.append(text); return out; }
  const re = new RegExp('(' + w.map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'ig');
  text.split(re).forEach((s, i) => { if (i % 2) { const m = document.createElement('mark'); m.textContent = s; out.append(m); } else if (s) out.append(s); });
  return out;
}
function snippet(n, w) {
  const s = n.snip || (n.thumb ? 'Picture' : 'No additional text');
  if (!w.length) return s;
  const t = (n.text || '').replace(/\n/g, ' '), low = t.toLowerCase(), from = (n.title || '').length;
  const k = w.map(x => low.indexOf(x, from)).filter(x => x >= 0).sort((a, b) => a - b)[0];
  return k > 24 ? '…' + t.slice(Math.max(from, k - 16)) : s;
}
const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };

const rowKey = new Map();
function renderList() {
  if (stickyId) return;
  const rows = $('#rows'), w = words(), list = visible(), old = new Map(), keep = new Map();
  for (const r of rows.querySelectorAll('.row')) { keep.set(r.dataset.id, r); old.set(r.dataset.id, r.offsetTop); }
  const out = [];
  let g = null;
  for (const n of list) {
    const name = w.length ? (out.length ? g : 'Results') : set.folder === 'trash' ? null : n.pinned ? 'Pinned' : groupOf(n.modified);
    if (name && name !== g) { const h = el('div', 'ghead', name); if (name === 'Pinned') h.insertAdjacentHTML('afterbegin', icon('pin')); out.push(h); }
    g = name;
    const date = set.folder === 'trash' ? left(n) : shortDate(n.modified), fold = set.folder === 'all' ? folderName(n.folder) : '';
    const todo = n.todo ? `${n.done}/${n.todo} done` : '';
    const key = [n.title, n.snip, date, fold, n.thumb, n.color, todo, w.join(' ')].join('\u0001');
    let r = keep.get(n.id);
    if (!r || rowKey.get(n.id) !== key) {
      r = el('div', 'row'); r.dataset.id = n.id; r.draggable = true; r.setAttribute('role', 'option');
      const t = el('b'), p = el('p'), sn = el('span');
      t.append(marked(n.title || 'New Note', w)); sn.append(marked(snippet(n, w), w));
      p.append(el('time', '', date), sn);
      const box = el('div', '', t, p);
      if (fold || todo) { const s = el('small'); if (fold) { s.innerHTML = icon('folder'); s.append(fold); } if (todo) s.append((fold ? ' · ' : '') + todo); box.append(s); }
      r.append(box);
      if (n.color) { const d = el('i', 'dot'); d.dataset.color = n.color; r.append(d); }
      if (n.thumb) { const im = el('img'); im.src = n.thumb; im.draggable = false; r.append(im); }
      rowKey.set(n.id, key);
    }
    r.classList.toggle('on', n.id === cur); r.setAttribute('aria-selected', n.id === cur);
    out.push(r);
  }
  if (!list.length) out.push(el('div', 'empty', w.length ? `Nothing found for “${query.trim()}”` : set.folder === 'trash' ? 'Nothing deleted' : 'No notes yet'));
  rows.replaceChildren(...out);
  // slide rows to their new places
  if (old.size && !matchMedia('(prefers-reduced-motion: reduce)').matches && list.length < 150)
    for (const r of rows.querySelectorAll('.row')) {
      const was = old.get(r.dataset.id), d = was === undefined ? null : was - r.offsetTop;
      if (d) r.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.22,.8,.24,1)' });
      else if (d === null) r.animate([{ opacity: 0, transform: 'scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'ease-out' });
    }
  $('#where').textContent = set.folder === 'all' ? 'All Notes' : set.folder === 'trash' ? 'Recently Deleted' : folderName(set.folder);
  $('#count').textContent = list.length ? `${list.length} ${list.length === 1 ? 'note' : 'notes'}` : '';
  renderFolders();
}
const left = n => { const d = Math.max(1, Math.ceil((n.deleted + 30 * DAY - Date.now()) / DAY)); return `${d} ${d === 1 ? 'day' : 'days'} left`; };

// ---------- folders ----------
let naming = null;
function renderFolders() {
  if (naming) return;
  const all = live(), box = $('#folders'), gone = notes.size - all.length;
  const item = (id, name, ic, n) => {
    const b = el('button', 'folder' + (set.folder === id ? ' on' : '')); b.dataset.id = id;
    b.innerHTML = icon(ic); b.append(el('span', 'n', name), el('em', '', n ? String(n) : ''));
    return b;
  };
  box.replaceChildren(item('all', 'All Notes', 'bigNote', all.length),
    ...(set.folders.length ? [el('div', 'fhead', 'Folders')] : []),
    ...set.folders.map(f => item(f.id, f.name, 'folder', all.filter(n => n.folder === f.id).length)),
    ...(gone || set.folder === 'trash' ? [el('div', 'fhead', ''), item('trash', 'Recently Deleted', 'trash', gone)] : []));
}
function pickFolder(id) {
  set.folder = id; saveSettings(); body.classList.remove('drawer');
  const list = visible();
  renderList();
  if (!body.classList.contains('narrow') && !list.some(n => n.id === cur)) open(list[0]?.id || null);
}
function nameFolder(f) {
  const isNew = !f;
  if (isNew) { f = { id: crypto.randomUUID(), name: '' }; set.folders.push(f); renderFolders(); }
  const b = $(`.folder[data-id="${f.id}"]`), inp = el('input');
  inp.value = f.name; inp.placeholder = 'Folder name'; inp.maxLength = 60; naming = f.id;
  b.querySelector('.n').replaceWith(inp); inp.focus(); inp.select();
  const end = ok => {
    if (naming !== f.id) return;
    naming = null;
    const v = inp.value.trim();
    if (ok && v) f.name = v; else if (isNew) set.folders = set.folders.filter(x => x !== f);
    saveSettings(); renderList();
    if (isNew && ok && v) pickFolder(f.id);
  };
  inp.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') end(true); if (e.key === 'Escape') end(false); };
  inp.onblur = () => end(true);
}
function dropFolder(f) {
  const inside = [...notes.values()].filter(n => n.folder === f.id), at = set.folders.indexOf(f);
  set.folders = set.folders.filter(x => x !== f);
  for (const n of inside) { n.folder = null; store(n); }
  if (set.folder === f.id) set.folder = 'all';
  saveSettings(); renderList();
  toast(`Folder “${f.name}” removed. Its notes are in All Notes.`, 'Undo', () => {
    set.folders.splice(at, 0, f); for (const n of inside) { n.folder = f.id; store(n); } saveSettings(); renderList();
  });
}
function moveTo(n, id) { n.folder = id; store(n); renderList(); toast(id ? `Moved to ${folderName(id)}` : 'Moved to All Notes'); }

// ---------- opening, adding, deleting ----------
function leave() {
  const n = notes.get(cur); if (!n) return;
  flush();
  if (n.deleted || win.popped.includes(n.id) || !(fresh.has(n.id) || (!n.text && !n.thumb && ed.isEmpty))) return;
  notes.delete(n.id);
  if (!fresh.delete(n.id)) send('purge', { id: n.id });
}
function open(id, focus) {
  if (id !== cur) leave();
  const n = notes.get(id) || null, same = n && cur === n.id;
  cur = n ? n.id : null;
  body.classList.toggle('nonote', !n);
  body.classList.toggle('trashed', !!n?.deleted);
  if (n && !same) {
    ed.load(n.html); ed.setReadOnly(!!n.deleted); $('#page').scrollTop = 0;
    if (!stickyId) { set.sel = n.id; saveSettings(); }
  }
  if (n && stickyId) body.dataset.color = n.color || '';
  showCreated = false; paintWhen(); title(); light();
  renderList();
  if (n && focus) ed[focus === 'start' ? 'focusStart' : 'focusEnd']();
}
function view(v) {
  body.classList.toggle('at-list', v === 'list'); body.classList.toggle('at-note', v === 'note');
  if (v === 'list' && body.classList.contains('narrow')) { leave(); renderList(); $('#rows').focus({ preventScroll: true }); }
}
function blank(extra) {
  const now = Date.now();
  return { id: crypto.randomUUID(), html: '', title: '', snip: '', text: '', thumb: '', todo: 0, done: 0, created: now, modified: now, folder: folderName(set.folder) ? set.folder : null, pinned: false, deleted: 0, color: '', ...extra };
}
function addNote() {
  if (stickyId) return send('showMain');
  if (query) { $('#q').value = query = ''; body.classList.remove('searching'); }
  if (set.folder === 'trash') set.folder = 'all';
  const here = notes.get(cur);
  if (here && fresh.has(here.id) && ed.isEmpty) { view('note'); return ed.focusStart(); }
  const n = blank();
  notes.set(n.id, n); fresh.add(n.id);
  view('note'); open(n.id, 'start');
  $('#rows').scrollTop = 0;
}
function addSticky() {
  const n = blank({ color: 'yellow' });
  notes.set(n.id, n); store(n); send('popout', { id: n.id }); renderList();
}
function popout(id = cur) {
  const n = notes.get(id); if (!n || n.deleted) return;
  if (id === cur) flush();
  fresh.delete(id); store(n);
  if (!win.popped.includes(id)) win.popped.push(id);
  send('popout', { id });
}
function remove(id = cur) {
  const n = notes.get(id); if (!n) return;
  if (n.deleted) return purge(id);
  const list = visible(), k = list.findIndex(x => x.id === id), next = list[k + 1] || list[k - 1];
  if (id === cur) flush();
  if (fresh.has(id) || (!n.text && !n.thumb)) {
    notes.delete(id); if (!fresh.delete(id)) send('purge', { id });
  } else { n.deleted = Date.now(); store(n); }
  if (stickyId) return send('close');
  if (id === cur) { cur = null; open(next?.id || null); if (body.classList.contains('narrow')) view('list'); } else renderList();
  if (n.deleted) toast('Moved to Recently Deleted', 'Undo', () => { n.deleted = 0; store(n); open(n.id); });
}
function recover(id = cur) {
  const n = notes.get(id); if (!n) return;
  n.deleted = 0; if (n.folder && !folderName(n.folder)) n.folder = null;
  store(n);
  if (set.folder === 'trash') set.folder = 'all';
  cur = null; open(id); toast('Note recovered');
}
function purge(id) {
  ask('Delete this note forever?', 'It cannot be recovered after this.', 'Delete', () => {
    const list = visible(), k = list.findIndex(x => x.id === id), next = list[k + 1] || list[k - 1];
    notes.delete(id); send('purge', { id });
    if (id === cur) { cur = null; open(next?.id || null); if (body.classList.contains('narrow')) view('list'); } else renderList();
  });
}
function pinNote(n) { n.pinned = !n.pinned; store(n); renderList(); }
function setColor(n, c) { n.color = c; store(n); if (stickyId) body.dataset.color = c; renderList(); }

// ---------- menus, sheets, tips, toast ----------
function closeMenu() { const had = $('#layer').firstChild; $('#layer').replaceChildren(); fmtOpen = null; document.querySelectorAll('.tool.on').forEach(x => x.classList.remove('on')); return !!had; }
function float(box, at) {
  closeMenu(); $('#layer').append(box);
  const r = box.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight;
  let x, y;
  if (at instanceof Element) { const b = at.getBoundingClientRect(); x = b.right - w; if (b.left + w < innerWidth - 8) x = Math.max(8, b.left + b.width / 2 - w / 2); y = b.bottom + 4; at.classList.add('on'); }
  else { x = at.x; y = at.y; if (y + h > innerHeight - 8) y = Math.max(8, y - h); }
  box.style.left = Math.max(8, Math.min(x, innerWidth - w - 8)) + 'px';
  box.style.top = Math.max(8, Math.min(y, innerHeight - h - 8)) + 'px';
  hideTip();
}
function menu(items, at) {
  const m = el('div', 'pop-menu'); m.setAttribute('role', 'menu');
  for (const it of items) {
    if (!it) continue;
    if (it === '-') { m.append(el('div', 'sep')); continue; }
    if (it instanceof Element) { m.append(it); continue; }
    if (it.head) { m.append(el('div', 'mlab', it.head)); continue; }
    const b = el('button', 'mi' + (it.bad ? ' bad' : '')); b.setAttribute('role', 'menuitem');
    if (it.icon) b.innerHTML = icon(it.icon);
    if ('on' in it && !it.toggle) { const t = el('span', 'tick'); if (it.on) t.innerHTML = icon('tick'); b.append(t); }
    b.append(el('span', 'lab', it.label));
    if (it.key) b.append(el('kbd', '', it.key));
    if (it.toggle) { const s = el('span', 'switch' + (it.on ? ' on' : '')); b.append(s); b.onclick = () => { it.on = !it.on; s.classList.toggle('on', it.on); it.run(it.on); }; }
    else b.onclick = () => { closeMenu(); it.run(); };
    m.append(b);
  }
  m.onmousedown = e => e.preventDefault(); // keep the text selection
  float(m, at);
}
function colors(n) {
  const c = el('div', 'colors');
  for (const k of ['', 'yellow', 'orange', 'pink', 'purple', 'blue', 'green']) {
    const b = el('button', (n.color || '') === k ? 'on' : ''); if (k) b.dataset.color = k;
    b.setAttribute('aria-label', k || 'No color'); b.onclick = () => { closeMenu(); setColor(n, k); };
    c.append(b);
  }
  return c;
}
function noteMenu(n, at) {
  if (n.deleted) return menu([{ icon: 'undo', label: 'Recover', run: () => recover(n.id) }, '-', { icon: 'trash', label: 'Delete Forever', bad: true, run: () => purge(n.id) }], at);
  menu([
    { icon: 'pin', label: n.pinned ? 'Unpin from Top of List' : 'Pin to Top of List', run: () => pinNote(n) },
    !stickyId && { icon: 'popout', label: 'Open as Sticky Note', run: () => popout(n.id) },
    stickyId && { icon: 'bigNote', label: 'Show in Notes', run: () => { flush(); send('showMain', { id: n.id }); } },
    !stickyId && set.folders.length && { icon: 'folder', label: 'Move to Folder…', run: () => menu([{ head: 'Move to' }, { label: 'No folder', on: !n.folder, run: () => moveTo(n, null) }, ...set.folders.map(f => ({ label: f.name, on: n.folder === f.id, run: () => moveTo(n, f.id) }))], at) },
    { icon: 'copy', label: 'Copy All Text', run: () => { if (n.id === cur) navigator.clipboard.writeText(ed.plain()); else navigator.clipboard.writeText(n.text); toast('Copied'); } },
    at instanceof Element && n.id === cur && { icon: 'photo', label: 'Add Picture…', run: () => $('#file').click() },
    '-', { head: 'Color' }, colors(n), '-',
    { icon: 'trash', label: 'Delete', bad: true, run: () => remove(n.id) },
  ], at);
}
function settingsMenu(at) {
  const seg = (opts, val, run) => {
    const s = el('div', 'seg');
    for (const [v, l] of opts) { const b = el('button', v === val ? 'on' : '', l); b.onclick = () => { s.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); run(v); }; s.append(b); }
    return s;
  };
  menu([
    { head: 'Appearance' }, seg([['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], win.theme, v => { win.theme = v; send('theme', { theme: v }); }),
    { head: 'Text size' }, seg([[.88, 'Small'], [1, 'Normal'], [1.16, 'Large'], [1.36, 'Larger']], set.zoom, zoom),
    '-',
    { icon: 'pin', label: 'Keep on top', toggle: true, on: win.top, run: on => send('top', { on }) },
    { icon: 'popout', label: 'Start with Windows', toggle: true, on: win.autostart, run: on => send('autostart', { on }) },
    '-',
    { icon: 'bigNote', label: 'New Sticky Note', key: 'Ctrl Shift N', run: addSticky },
    { icon: 'folder', label: 'Show Saved Files', run: () => send('folder') },
    { icon: 'keys', label: 'Keyboard Shortcuts', run: shortcuts },
  ], at);
}
function zoom(v) { set.zoom = v; document.documentElement.style.setProperty('--zoom', v); saveSettings(); }
const ZOOMS = [.88, 1, 1.16, 1.36];
const stepZoom = d => zoom(ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS.indexOf(set.zoom) + d))] || 1);

function formatMenu(at) {
  if (fmtOpen) return closeMenu();
  const m = el('div', 'pop-menu styles'), seg = el('div', 'seg');
  m.onmousedown = e => e.preventDefault();
  for (const [c, l, k] of [['bold', 'B', 't1'], ['italic', 'I', 't2'], ['underline', 'U', 't3'], ['strikeThrough', 'S', 't4']]) {
    const b = el('button', '', el('span', k, l)); b.dataset.mark = c; b.setAttribute('aria-label', c); b.onclick = () => { ed.mark(c); paintFormat(); }; seg.append(b);
  }
  m.append(seg);
  const row = (t, label, cls, key) => { const b = el('button', 'mi ' + cls), k = el('span', 'tick'); b.dataset.type = t; b.append(k, el('span', 'lab', label)); if (key) b.append(el('kbd', '', key)); b.onclick = () => { closeMenu(); ed.setType(t); }; m.append(b); };
  row('title', 'Title', 's-title'); row('heading', 'Heading', 's-heading'); row('sub', 'Subheading', 's-sub'); row('body', 'Body', ''); row('mono', 'Monospaced', 's-mono');
  m.append(el('div', 'sep'));
  row('bullet', '•  Bulleted List', ''); row('dash', '–  Dashed List', ''); row('number', '1. Numbered List', ''); row('quote', 'Block Quote', '');
  float(m, at); fmtOpen = m; paintFormat();
}
function paintFormat() {
  if (!fmtOpen) return;
  for (const b of fmtOpen.querySelectorAll('[data-mark]')) b.classList.toggle('on', !!fmt[b.dataset.mark]);
  for (const b of fmtOpen.querySelectorAll('[data-type]')) b.firstChild.innerHTML = b.dataset.type === fmt.type ? icon('tick') : '';
}
function sheet(...kids) {
  closeMenu(); hideTip();
  const s = el('div', 'sheet', ...kids), sh = el('div', 'shade', s);
  sh.onmousedown = e => { if (e.target === sh) closeMenu(); };
  $('#layer').append(sh); return s;
}
function ask(h, p, go, run) {
  const no = el('button', '', 'Cancel'), yes = el('button', 'go', go);
  sheet(el('h2', '', h), el('p', '', p), el('footer', '', no, yes));
  no.onclick = closeMenu; yes.onclick = () => { closeMenu(); run(); }; no.focus();
}
function shortcuts() {
  const k = el('div', 'keys'), ok = el('button', '', 'Done');
  for (const [a, b] of [['Show or hide Notes, from anywhere', win.hotkey.replace(/\+/g, ' ') || 'Not available'], ['New note', 'Ctrl N'], ['New sticky note', 'Ctrl Shift N'], ['Keep on top', 'Ctrl Shift P'], ['Search', 'Ctrl F'], ['Checklist', 'Ctrl Shift L'], ['Tick or untick', 'Ctrl Shift U'], ['Title, heading, body', 'Ctrl Shift T H B'], ['Move line up or down', 'Alt ↑ ↓'], ['Indent a list', 'Tab'], ['Text size', 'Ctrl + −']]) k.append(el('span', '', a), el('kbd', '', b));
  const p = el('p', '', 'You can also type “- ”, “1. ”, “[] ” or “# ” at the start of a line.'); p.style.marginTop = '14px';
  sheet(el('h2', '', 'Keyboard shortcuts'), k, p, el('footer', '', ok)); ok.onclick = closeMenu; ok.focus();
}
let toastT;
function toast(text, act, run) {
  const t = $('#toast'); clearTimeout(toastT);
  t.replaceChildren(el('span', '', text));
  if (act) { const b = el('button', '', act); b.onclick = () => { t.classList.remove('on'); run(); }; t.append(b); }
  t.classList.add('on'); toastT = setTimeout(() => t.classList.remove('on'), act ? 6000 : 2200);
}
let tipT;
function hideTip() { clearTimeout(tipT); $('#tip').classList.remove('on'); }
document.addEventListener('mouseover', e => {
  const b = e.target.closest?.('[data-tip]'); hideTip(); if (!b || $('#layer').firstChild) return;
  tipT = setTimeout(() => {
    const t = $('#tip'), r = b.getBoundingClientRect(); t.replaceChildren(b.dataset.tip); if (b.dataset.key) t.append(el('kbd', '', b.dataset.key));
    t.style.left = Math.max(6, Math.min(r.left + r.width / 2 - t.offsetWidth / 2, innerWidth - t.offsetWidth - 6)) + 'px'; t.style.top = r.bottom + 6 + 'px'; t.classList.add('on');
  }, 550);
});
document.addEventListener('mousedown', e => { hideTip(); if (!e.target.closest('#layer') && !e.target.closest('.tool.on')) closeMenu(); }, true);

// ---------- window ----------
function paintWin() {
  const t = $('#top'); t.setAttribute('aria-pressed', win.top); t.dataset.tip = win.top ? 'On top of other windows' : 'Keep on top'; t.dataset.key = 'Ctrl Shift P'; t.setAttribute('aria-label', 'Keep on top');
  body.classList.toggle('maxed', win.max);
}
const toggleTop = () => send('top', { on: !win.top });
$('#top').onclick = toggleTop;
for (const b of document.querySelectorAll('[data-win]')) b.onclick = () => {
  if (b.dataset.win === 'close') { leave(); if (stickyId && !notes.has(cur)) cur = null; if (!stickyId) renderList(); }
  send(b.dataset.win);
};
for (const g of document.querySelectorAll('#grips i')) g.onmousedown = e => { if (!e.button) send('resize', { edge: +g.dataset.edge }); };
addEventListener('blur', () => { body.classList.add('away'); flush(); });
addEventListener('focus', () => {
  body.classList.remove('away');
  // Windows hands focus to the first button: give it back to the text
  setTimeout(() => { const a = document.activeElement; if (!ed.readOnly && cur && !$('#layer').firstChild && (a === body || a?.matches('.tool, .light')) && !(body.classList.contains('narrow') && body.classList.contains('at-list'))) { if (ed.pos()) ed.root.focus({ preventScroll: true }); else ed.focusEnd(); } }, 30);
});

function fit() {
  const w = innerWidth, was = body.classList.contains('narrow');
  if (!w) return;
  body.classList.toggle('wide', w >= 840); body.classList.toggle('narrow', w < 540);
  body.classList.toggle('noside', w >= 840 && !set.sidebar);
  if (w >= 840) body.classList.remove('drawer');
  if (was !== body.classList.contains('narrow')) { body.classList.add('still'); requestAnimationFrame(() => requestAnimationFrame(() => body.classList.remove('still'))); if (was && !cur) open(visible()[0]?.id || null); }
  closeMenu();
}
addEventListener('resize', fit);
function sidebar() { if (body.classList.contains('wide')) { set.sidebar = !set.sidebar; saveSettings(); fit(); } else body.classList.toggle('drawer'); }
$('#scrim').onclick = () => body.classList.remove('drawer');
$('#split').onmousedown = e => {
  e.preventDefault(); const x0 = e.clientX, w0 = $('#list').offsetWidth; body.style.cursor = 'col-resize';
  const mv = m => { set.listW = Math.max(218, Math.min(440, innerWidth - 320, w0 + m.clientX - x0)); document.documentElement.style.setProperty('--list-w', set.listW + 'px'); };
  const up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); body.style.cursor = ''; saveSettings(); };
  addEventListener('mousemove', mv); addEventListener('mouseup', up);
};

// ---------- wiring ----------
const DO = {
  new: addNote, sidebar, back: () => view('list'), recover: () => recover(),
  format: b => formatMenu(b), check: () => ed.setType('check'), photo: () => $('#file').click(), popout: () => popout(),
  settings: b => settingsMenu(b), more: b => notes.get(cur) && noteMenu(notes.get(cur), b),
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-do]'); if (!b) return;
  const was = b.classList.contains('on');
  if (was) closeMenu(); else DO[b.dataset.do](b);
});
for (const b of document.querySelectorAll('#note .bar .tool')) b.addEventListener('mousedown', e => e.preventDefault()); // keep the caret
$('#file').onchange = e => { ed.addImages([...e.target.files]); e.target.value = ''; };
$('#when').onclick = () => { showCreated = !showCreated; paintWhen(); };
$('#page').addEventListener('mousedown', e => { if (e.target === $('#page') && !ed.readOnly) { e.preventDefault(); ed.focusEnd(); } });
$('#addFolder').onclick = () => nameFolder();

const rows = $('#rows');
rows.addEventListener('mousedown', e => { const r = e.target.closest('.row'); if (r && !e.button && !body.classList.contains('narrow')) { if (r.dataset.id !== cur) open(r.dataset.id); } });
rows.addEventListener('click', e => { const r = e.target.closest('.row'); if (r && body.classList.contains('narrow')) { open(r.dataset.id); view('note'); } });
rows.addEventListener('dblclick', e => { const r = e.target.closest('.row'); if (r && !body.classList.contains('narrow')) popout(r.dataset.id); });
rows.addEventListener('contextmenu', e => { const r = e.target.closest('.row'); if (r) noteMenu(notes.get(r.dataset.id), { x: e.clientX, y: e.clientY }); });
rows.addEventListener('keydown', e => {
  const list = visible(), k = list.findIndex(n => n.id === cur);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault(); const n = list[k < 0 ? 0 : k + (e.key === 'ArrowDown' ? 1 : -1)];
    if (n) { open(n.id); rows.querySelector('.row.on')?.scrollIntoView({ block: 'nearest' }); }
  } else if (e.key === 'Enter' && cur) { e.preventDefault(); view('note'); if (!ed.readOnly) ed.focusEnd(); }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && cur) { e.preventDefault(); remove(); }
});
rows.addEventListener('dragstart', e => { const r = e.target.closest('.row'); if (!r) return; e.dataTransfer.setData('application/x-note-id', r.dataset.id); e.dataTransfer.effectAllowed = 'move'; if (!set.folders.length) e.preventDefault(); });
const fbox = $('#folders');
fbox.addEventListener('click', e => { const f = e.target.closest('.folder'); if (f && !naming) pickFolder(f.dataset.id); });
fbox.addEventListener('dblclick', e => { const f = set.folders.find(x => x.id === e.target.closest('.folder')?.dataset.id); if (f && !naming) nameFolder(f); });
fbox.addEventListener('contextmenu', e => {
  const f = set.folders.find(x => x.id === e.target.closest('.folder')?.dataset.id); if (!f) return;
  menu([{ icon: 'edit', label: 'Rename', run: () => nameFolder(f) }, { icon: 'trash', label: 'Remove Folder', bad: true, run: () => dropFolder(f) }], { x: e.clientX, y: e.clientY });
});
const overF = (e, on) => { const f = e.target.closest?.('.folder'); document.querySelectorAll('.folder.over').forEach(x => x.classList.remove('over')); if (on && f && f.dataset.id !== 'trash' && e.dataTransfer.types.includes('application/x-note-id')) { f.classList.add('over'); e.preventDefault(); return f; } };
fbox.addEventListener('dragover', e => overF(e, true)); fbox.addEventListener('dragleave', e => overF(e, false));
fbox.addEventListener('drop', e => { const f = overF(e, true), n = notes.get(e.dataTransfer.getData('application/x-note-id')); overF(e, false); if (f && n) moveTo(n, f.dataset.id === 'all' ? null : f.dataset.id); });

const q = $('#q');
function light() {
  if (!CSS.highlights) return;
  const r = query ? ed.find(words()) : [];
  if (r.length) CSS.highlights.set('found', new Highlight(...r)); else CSS.highlights.delete('found');
}
function search() {
  query = q.value; body.classList.toggle('searching', !!query);
  renderList();
  const list = visible();
  if (query.trim() && !body.classList.contains('narrow') && list.length && !list.some(n => n.id === cur)) open(list[0].id);
  light();
}
q.oninput = search;
$('#clear').onclick = () => { q.value = ''; search(); q.focus(); };
q.onkeydown = e => {
  if (e.key === 'Escape') { e.stopPropagation(); if (q.value) { q.value = ''; search(); } else rows.focus(); }
  if (e.key === 'ArrowDown' || e.key === 'Enter') { e.preventDefault(); const f = visible()[0]; if (f) { if (!visible().some(n => n.id === cur)) open(f.id); rows.focus(); if (e.key === 'Enter') { view('note'); ed.focusEnd(); } } }
};

document.addEventListener('contextmenu', e => { if (!e.target.closest('#ed') && e.target.nodeName !== 'INPUT') e.preventDefault(); });
document.addEventListener('dragover', e => { if (!e.target.closest?.('#ed, #folders')) { e.preventDefault(); e.dataTransfer.dropEffect = 'none'; } });
document.addEventListener('drop', e => { if (!e.target.closest?.('#ed, #folders')) e.preventDefault(); });
document.addEventListener('keydown', e => {
  const k = e.key.toLowerCase(), c = e.ctrlKey && !e.altKey;
  const run = f => { e.preventDefault(); f(); };
  if (e.key === 'Escape') { if (closeMenu()) return; if (body.classList.contains('drawer')) return body.classList.remove('drawer'); if (body.classList.contains('narrow') && !stickyId && body.classList.contains('at-note')) view('list'); return; }
  if (!c) return;
  if (k === 'n') run(e.shiftKey ? (stickyId ? () => send('showMain') : addSticky) : addNote);
  else if (k === 'p') run(e.shiftKey ? toggleTop : () => {});
  else if (k === 'f' && !e.shiftKey && !stickyId) run(() => { view('list'); q.focus(); q.select(); });
  else if (k === 'w') run(() => $('[data-win=close]').click());
  else if (k === '=' || k === '+') run(() => stepZoom(1));
  else if (k === '-') run(() => stepZoom(-1));
  else if (k === '0') run(() => zoom(1));
  else if (k === '\\' && !stickyId) run(sidebar);
});

// ---------- messages from Windows ----------
const WELCOME = `<div class="ln" data-t="title">Welcome to Notes</div><div class="ln" data-t="body">Just start typing. Everything saves by itself.</div><div class="ln" data-t="heading">Try these</div><div class="ln" data-t="check">Click this circle to tick it off</div><div class="ln" data-t="check">Press the pin next to the colored buttons to keep Notes on top</div><div class="ln" data-t="check">Drag the window narrow, and it becomes a small notes list</div><div class="ln" data-t="check">Double-click a note in the list to open it as a sticky note</div><div class="ln" data-t="body"><br></div><div class="ln" data-t="body">Closing the window only hides it. Bring it back with <b>HOTKEY</b> or the icon near the clock.</div>`;

host.addEventListener('message', ({ data: m }) => {
  if (m.evt === 'init') start(m);
  else if (m.evt === 'win') { delete m.evt; Object.assign(win, m); paintWin(); }
  else if (m.evt === 'note') {
    const n = m.note, mine = notes.get(n.id);
    if (stickyId && n.id !== stickyId) return;
    if (stickyId && n.deleted) { dirty = false; return send('close'); }
    notes.set(n.id, n);
    if (n.id === cur) {
      if (!dirty && ed.html !== n.html && (!mine || mine.modified <= n.modified)) ed.load(n.html, { keep: document.hasFocus() });
      if (stickyId) body.dataset.color = n.color || '';
      body.classList.toggle('trashed', !!n.deleted); ed.setReadOnly(!!n.deleted); paintWhen(); title();
    }
    queueList();
  }
  else if (m.evt === 'gone') {
    notes.delete(m.id);
    if (stickyId === m.id) { dirty = false; cur = null; send('close'); } else if (cur === m.id) { dirty = false; cur = null; open(visible()[0]?.id || null); } else queueList();
  }
  else if (m.evt === 'settings') { if (stickyId && m.settings) { set = { ...set, ...m.settings }; document.documentElement.style.setProperty('--zoom', set.zoom); } }
  else if (m.evt === 'media') { const w = waiting.get(m.req); waiting.delete(m.req); if (w) m.error ? w.no(new Error(m.error)) : w.ok(m.url); }
  else if (m.evt === 'new') addNote();
  else if (m.evt === 'newSticky') addSticky();
  else if (m.evt === 'select') { if (notes.has(m.id)) { if (!visible().some(n => n.id === m.id)) { set.folder = 'all'; q.value = query = ''; body.classList.remove('searching'); } open(m.id); view('note'); } }
  else if (m.evt === 'flush') flush();
  else if (m.evt === 'error') toast('Could not save: ' + m.text);
});

function start(m) {
  for (const n of m.notes) notes.set(n.id, n);
  set = { ...set, ...(m.settings || {}) }; win = { ...win, ...m.win };
  document.documentElement.style.setProperty('--zoom', set.zoom); document.documentElement.style.setProperty('--list-w', set.listW + 'px');
  body.classList.toggle('sticky', !!stickyId); body.classList.toggle('away', !document.hasFocus());
  paintWin();
  if (stickyId) { open(stickyId); ed.focusEnd(); return send('ready'); }
  for (const n of [...notes.values()]) if (n.deleted && Date.now() - n.deleted > 30 * DAY) { notes.delete(n.id); send('purge', { id: n.id }); }
  if (!m.settings && !notes.size) {
    const n = blank({ html: WELCOME.replace('HOTKEY', win.hotkey || 'the desktop icon') });
    notes.set(n.id, n); ed.load(n.html); Object.assign(n, ed.summary(), { html: ed.html }); store(n); saveSettings();
  }
  if (set.folder !== 'all' && set.folder !== 'trash' && !folderName(set.folder)) set.folder = 'all';
  body.classList.add('still'); view('list'); fit();
  const first = visible();
  open(first.some(n => n.id === set.sel) ? set.sel : first[0]?.id || null);
  setTimeout(() => body.classList.remove('still'), 60);
  // dates in the list roll over at midnight
  setInterval(() => queueList(), 60000);
  send('ready');
}
send('hello');
