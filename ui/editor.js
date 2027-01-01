// A small line-based rich text editor. Every line is <div class="ln" data-t="type">, which keeps
// headings, lists and checklists predictable. It has its own undo, so formatting undoes cleanly too.

const LIST = new Set(['bullet', 'dash', 'number', 'check']);
const TYPES = new Set(['title', 'heading', 'sub', 'body', 'mono', 'quote', ...LIST]);
const MARK = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u', INS: 'u', S: 's', STRIKE: 's', DEL: 's' };
const BLOCK = new Set(['P', 'DIV', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'MAIN', 'ASIDE', 'FIGURE', 'FIGCAPTION', 'TABLE', 'TBODY', 'THEAD', 'DL', 'DT', 'DD', 'HR', 'ADDRESS', 'DETAILS', 'SUMMARY', 'FORM']);
const SKIP = new Set(['SCRIPT', 'STYLE', 'HEAD', 'META', 'TITLE', 'LINK', 'TEMPLATE', 'NOSCRIPT', 'IFRAME', 'OBJECT', 'SVG', 'svg']);
const MEDIA = 'https://media.example/';
const safeHref = h => /^(https?:|mailto:)/i.test(h || '') ? h : null;

export function makeLine(t = 'body', i = 0, c = false) {
  const d = document.createElement('div');
  d.className = 'ln';
  d.dataset.t = TYPES.has(t) ? t : 'body';
  if (LIST.has(d.dataset.t) && i) d.dataset.i = Math.min(6, i);
  if (d.dataset.t === 'check' && c) d.dataset.c = '1';
  return d;
}

const hasContent = n => n.textContent.length > 0 || (n.nodeType === 1 || n.nodeType === 11) && !!n.querySelector('img');
const size = n => n.textContent.length + (n.querySelectorAll ? n.querySelectorAll('img').length : 0);

function tidy(line) {
  for (const el of [...line.querySelectorAll('b,i,u,s,a')].reverse()) if (!hasContent(el)) el.replaceWith(...el.childNodes);
  if (hasContent(line)) { while (line.lastChild && line.lastChild.nodeName === 'BR') line.lastChild.remove(); }
  else line.replaceChildren(document.createElement('br'));
  line.normalize();
  return line;
}

function copyInline(from, to) {
  for (const n of from.childNodes) {
    if (n.nodeType === 3) to.append(n.data);
    else if (n.nodeType !== 1 || SKIP.has(n.nodeName)) continue;
    else if (n.nodeName === 'BR') to.append(document.createElement('br'));
    else if (n.nodeName === 'IMG') {
      if ((n.getAttribute('src') || '').startsWith(MEDIA)) { const im = document.createElement('img'); im.src = n.getAttribute('src'); to.append(im); }
    } else {
      let host = to;
      const href = n.nodeName === 'A' && safeHref(n.getAttribute('href'));
      if (href) { host = document.createElement('a'); host.href = href; to.append(host); }
      else if (MARK[n.nodeName]) { host = document.createElement(MARK[n.nodeName]); to.append(host); }
      copyInline(n, host);
    }
  }
}

// our own saved markup, re-read through an allowlist
export function fromStored(html) {
  const doc = new DOMParser().parseFromString(html || '', 'text/html');
  const out = [];
  for (const n of doc.body.children) {
    const l = makeLine(n.dataset.t, +n.dataset.i || 0, n.dataset.c === '1');
    copyInline(n, l);
    out.push(tidy(l));
  }
  return out;
}

// anything from the clipboard: keeps structure and emphasis, drops fonts and colours
export function fromHtml(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const lines = [];
  let cur = null;
  const open = c => lines.push(cur = makeLine(c.t, c.i, c.c));
  const put = (node, c) => {
    if (!cur) open(c);
    let host = cur;
    for (const m of c.marks) {
      const el = document.createElement(m.href ? 'a' : m.tag);
      if (m.href) el.href = m.href;
      host.append(el); host = el;
    }
    host.append(node);
  };
  const block = (n, c) => { cur = null; walk(n, c); cur = null; };
  function walk(parent, c) {
    for (const n of parent.childNodes) {
      if (n.nodeType === 3) {
        if (c.pre) {
          n.data.replace(/\r/g, '').split('\n').forEach((s, k) => {
            if (k) { if (!cur) open(c); cur = null; }
            if (s) put(document.createTextNode(s), c);
          });
        } else {
          let s = n.data.replace(/[\s\u00a0]+/g, ' ');
          if (!cur) s = s.trimStart();
          if (s) put(document.createTextNode(s), c);
        }
        continue;
      }
      if (n.nodeType !== 1 || SKIP.has(n.nodeName)) continue;
      const tag = n.nodeName;
      if (tag === 'BR') { if (!cur) open(c); cur = null; continue; }
      if (tag === 'IMG') { if ((n.getAttribute('src') || '').startsWith(MEDIA)) { const im = document.createElement('img'); im.src = n.getAttribute('src'); put(im, c); } continue; }
      if (tag === 'H1') { block(n, { ...c, t: 'title' }); continue; }
      if (tag === 'H2') { block(n, { ...c, t: 'heading' }); continue; }
      if (/^H[3-6]$/.test(tag)) { block(n, { ...c, t: 'sub' }); continue; }
      if (tag === 'PRE') { block(n, { ...c, t: 'mono', pre: true }); continue; }
      if (tag === 'BLOCKQUOTE') { block(n, { ...c, t: 'quote' }); continue; }
      if (tag === 'UL' || tag === 'OL') { block(n, { ...c, t: tag === 'OL' ? 'number' : 'bullet', i: c.depth, depth: c.depth + 1 }); continue; }
      if (tag === 'LI') {
        const box = n.querySelector(':scope > input[type=checkbox], :scope > label > input[type=checkbox], :scope > p > input[type=checkbox]');
        block(n, box ? { ...c, t: 'check', c: box.checked } : c); continue;
      }
      if (tag === 'TR') {
        cur = null;
        const s = [...n.children].map(x => x.textContent.replace(/\s+/g, ' ').trim()).join('\t');
        if (s.trim()) put(document.createTextNode(s), c);
        cur = null; continue;
      }
      const marks = [...c.marks], st = n.style, add = t => { if (!marks.some(m => m.tag === t)) marks.push({ tag: t }); };
      const w = st && st.fontWeight, flat = /title|heading|sub/.test(c.t);
      if (!flat) {
        if (MARK[tag] === 'b' ? !/^(normal|[1-4]00)$/.test(w || '') : /^(bold|bolder|[6-9]00)$/.test(w || '')) add('b');
        if (MARK[tag] && MARK[tag] !== 'b') add(MARK[tag]);
        if (st && st.fontStyle === 'italic') add('i');
        const deco = st ? st.textDecorationLine || st.textDecoration || '' : '';
        if (/line-through/.test(deco)) add('s');
        if (/underline/.test(deco) && tag !== 'A') add('u');
      }
      const href = tag === 'A' && safeHref(n.getAttribute('href'));
      if (href && !marks.some(m => m.href)) marks.push({ href });
      const next = { ...c, marks };
      if (BLOCK.has(tag)) block(n, next); else walk(n, next);
    }
  }
  walk(doc.body, { t: 'body', i: 0, c: false, depth: 0, marks: [], pre: false });
  return lines.map(tidy);
}

export function fromText(text) {
  return text.replace(/\r/g, '').replace(/\n$/, '').split('\n').map(raw => {
    const lead = raw.match(/^[\t ]*/)[0], ind = Math.floor(lead.replace(/\t/g, '    ').length / 4);
    const s = raw.slice(lead.length);
    let m, l;
    if (m = s.match(/^[-*•]?\s*\[([ xX])\]\s+(.*)$/)) { l = makeLine('check', ind, m[1] !== ' '); l.append(m[2]); }
    else if (m = s.match(/^[•*]\s+(.*)$/)) { l = makeLine('bullet', ind); l.append(m[1]); }
    else if (m = s.match(/^[-–]\s+(.*)$/)) { l = makeLine('dash', ind); l.append(m[1]); }
    else if (m = s.match(/^\d+[.)]\s+(.*)$/)) { l = makeLine('number', ind); l.append(m[1]); }
    else { l = makeLine('body'); l.append(raw); }
    return tidy(l);
  });
}

function toText(lines) {
  return lines.map(l => {
    const t = l.dataset.t, pad = '    '.repeat(+l.dataset.i || 0), s = l.textContent;
    if (t === 'bullet') return pad + '• ' + s;
    if (t === 'dash') return pad + '- ' + s;
    if (t === 'number') return pad + (l.dataset.n || '1.') + ' ' + s;
    if (t === 'check') return pad + (l.dataset.c ? '- [x] ' : '- [ ] ') + s;
    return s;
  }).join('\n');
}

function toHtml(lines) {
  const tag = { title: 'h1', heading: 'h2', sub: 'h3', body: 'p', mono: 'pre', quote: 'blockquote' };
  let out = '', stack = [];
  const close = d => { while (stack.length > d) out += `</${stack.pop()}>`; };
  for (const l of lines) {
    const t = l.dataset.t, c = l.cloneNode(true);
    if (LIST.has(t)) {
      const d = (+l.dataset.i || 0) + 1, kind = t === 'number' ? 'ol' : 'ul';
      close(d);
      if (stack.length === d && stack[d - 1] !== kind) close(d - 1);
      while (stack.length < d) { stack.push(kind); out += `<${kind}>`; }
      out += `<li>${t === 'check' ? `<input type="checkbox"${l.dataset.c ? ' checked' : ''}> ` : ''}${c.innerHTML}</li>`;
    } else { close(0); out += `<${tag[t]}>${c.innerHTML}</${tag[t]}>`; }
  }
  close(0);
  return out;
}

const letters = n => { let s = ''; while (n > 0) { n--; s = String.fromCharCode(97 + n % 26) + s; n = Math.floor(n / 26); } return s; };
const roman = n => [[10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']].reduce((s, [v, r]) => { while (n >= v) { s += r; n -= v; } return s; }, '');

export class Editor {
  constructor(root, cb) {
    this.root = root; this.cb = cb; this.hist = []; this.at = -1; this.readOnly = false;
    document.execCommand('styleWithCSS', false, false);
    root.addEventListener('beforeinput', e => this.beforeInput(e));
    root.addEventListener('input', e => this.input(e));
    root.addEventListener('compositionend', () => { this.normalize(); this.commit('type'); });
    root.addEventListener('keydown', e => this.key(e));
    root.addEventListener('mousedown', e => this.mouse(e));
    root.addEventListener('click', e => {
      const a = e.target.closest('a');
      if (a) { e.preventDefault(); if (getSelection().isCollapsed) this.cb.openLink(a.href); }
    });
    root.addEventListener('dblclick', e => { if (e.target.nodeName === 'IMG') this.cb.openImage(e.target.src); });
    root.addEventListener('copy', e => this.copy(e));
    root.addEventListener('cut', e => { if (this.readOnly) return; this.copy(e); if (e.defaultPrevented) { this.remove(); this.done('cut'); } });
    root.addEventListener('paste', e => this.paste(e));
    root.addEventListener('dragstart', e => e.preventDefault());
    root.addEventListener('dragover', e => { if (!this.readOnly && !e.dataTransfer.types.includes('application/x-note-id')) e.preventDefault(); });
    root.addEventListener('drop', e => this.drop(e));
    document.addEventListener('selectionchange', () => { if (this.pos()) this.cb.selection(this.state()); });
  }

  get lines() { return [...this.root.children]; }

  load(html, { keep = false } = {}) {
    const p = keep && this.pos();
    const lines = fromStored(html);
    this.root.replaceChildren(...(lines.length ? lines : [tidy(makeLine('title'))]));
    this.number();
    this.hist = [this.snap(p || null)]; this.at = 0; this.last = null;
    this.flags();
    if (p) this.select(p);
  }

  setReadOnly(v) { this.readOnly = v; this.root.contentEditable = v ? 'false' : 'true'; }
  get html() { return this.root.innerHTML; }
  get isEmpty() { return !this.root.textContent.trim() && !this.root.querySelector('img'); }

  summary() {
    const ls = this.lines, texts = ls.map(l => l.textContent.replace(/\s+/g, ' ').trim());
    const k = texts.findIndex(Boolean), img = this.root.querySelector('img');
    return {
      title: k < 0 ? (img ? 'Picture' : '') : texts[k].slice(0, 200),
      snip: k < 0 ? '' : texts.slice(k + 1).filter(Boolean).join(' ').slice(0, 300),
      text: texts.filter(Boolean).join('\n'),
      thumb: img ? img.getAttribute('src') : '',
      todo: ls.filter(l => l.dataset.t === 'check' && l.textContent.trim()).length,
      done: ls.filter(l => l.dataset.t === 'check' && l.dataset.c && l.textContent.trim()).length,
    };
  }

  plain() { return toText(this.lines); }

  // ---------- positions: {l: line index, o: characters into the line} ----------
  point(node, off) {
    if (node === this.root) {
      const n = this.root.children.length;
      if (!n) return null;
      return off >= n ? { l: n - 1, o: size(this.root.children[n - 1]) } : { l: off, o: 0 };
    }
    let line = node;
    while (line && line.parentNode !== this.root) line = line.parentNode;
    if (!line || line.nodeType !== 1) return null;
    const r = document.createRange();
    r.setStart(line, 0); r.setEnd(node, off);
    return { l: [].indexOf.call(this.root.children, line), o: size(r.cloneContents()) };
  }
  pos() {
    const s = getSelection();
    if (!s.rangeCount || !this.root.contains(s.anchorNode) || !this.root.contains(s.focusNode)) return null;
    const a = this.point(s.anchorNode, s.anchorOffset), f = this.point(s.focusNode, s.focusOffset);
    return a && f ? { a, f } : null;
  }
  order(p) {
    const back = p.f.l < p.a.l || (p.f.l === p.a.l && p.f.o < p.a.o);
    const s = back ? p.f : p.a, e = back ? p.a : p.f;
    return { s, e, flat: s.l === e.l && s.o === e.o, multi: s.l !== e.l };
  }
  place({ l, o }) {
    const line = this.root.children[Math.max(0, Math.min(l, this.root.children.length - 1))];
    const w = document.createTreeWalker(line, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let n, last = null;
    while (n = w.nextNode()) {
      if (n.nodeType === 3) { if (o <= n.length) return [n, o]; o -= n.length; last = null; }
      else if (n.nodeName === 'IMG') {
        const k = [].indexOf.call(n.parentNode.childNodes, n);
        if (o === 0) return [n.parentNode, k];
        o--; last = [n.parentNode, k + 1];
      } else if (n.nodeName === 'BR' && !hasContent(line)) return [n.parentNode, [].indexOf.call(n.parentNode.childNodes, n)];
    }
    return last || [line, line.childNodes.length];
  }
  select(p) { const a = this.place(p.a), f = this.place(p.f); getSelection().setBaseAndExtent(a[0], a[1], f[0], f[1]); }
  caret(l, o) { this.select({ a: { l, o }, f: { l, o } }); }
  reveal() {
    const p = this.pos(); if (!p) return;
    this.root.children[p.f.l].scrollIntoView({ block: 'nearest' });
  }
  focusEnd() { this.root.focus({ preventScroll: true }); const k = this.root.children.length - 1; this.caret(k, size(this.root.children[k])); this.reveal(); }
  focusStart() { this.root.focus({ preventScroll: true }); this.caret(0, size(this.root.children[0])); }

  // ---------- undo ----------
  snap(sel = this.pos()) { return { html: this.root.innerHTML, sel }; }
  commit(kind) {
    const s = this.snap(), now = performance.now(), cur = this.hist[this.at];
    if (cur && cur.html === s.html) { cur.sel = s.sel; return false; }
    this.hist.length = this.at + 1;
    const g = this.last, join = g && kind === g.kind && (kind === 'type' || kind === 'del') && now - g.t < 700 && now - g.from < 5000;
    if (join) this.hist[this.at] = s;
    else { this.hist.push(s); if (this.hist.length > 250) this.hist.shift(); this.at = this.hist.length - 1; }
    this.last = { kind, t: now, from: join ? g.from : now };
    this.flags();
    this.cb.change();
    return true;
  }
  step(d) {
    const k = this.at + d;
    if (this.readOnly || k < 0 || k >= this.hist.length) return;
    this.at = k; this.last = null;
    this.root.innerHTML = this.hist[k].html;
    const sel = this.hist[k].sel;
    if (sel) this.select(sel); else this.focusEnd();
    this.reveal(); this.flags(); this.cb.change();
  }
  done(kind) { this.normalize(); this.commit(kind); this.reveal(); this.cb.selection(this.state()); }

  flags() { this.root.classList.toggle('blank', this.root.children.length === 1 && !hasContent(this.root.firstElementChild)); }

  number() {
    const c = [];
    for (const l of this.root.children) {
      const i = +l.dataset.i || 0;
      if (l.dataset.t === 'number') {
        c.length = i + 1; c[i] = (c[i] || 0) + 1;
        const n = [String, letters, roman][i % 3](c[i]) + '.';
        if (l.dataset.n !== n) l.dataset.n = n;
      } else { if (LIST.has(l.dataset.t)) c.length = Math.min(c.length, i); else c.length = 0; if (l.dataset.n) delete l.dataset.n; }
    }
  }

  // put the DOM back into "one div per line" shape after the browser has edited it
  normalize() {
    const root = this.root;
    const odd = !root.firstChild || [...root.childNodes].some(n => n.nodeType !== 1 || n.className !== 'ln' || !n.dataset.t || n.firstChild === null)
      || root.querySelector('.ln .ln, span, font, [style], strike, .ln div, .ln p');
    if (odd) {
      const p = this.pos(), out = [];
      let loose = null;
      for (const n of [...root.childNodes]) {
        if (n.nodeType === 1 && (n.classList.contains('ln') || BLOCK.has(n.nodeName))) {
          loose = null;
          const inner = n.querySelectorAll(':scope .ln, :scope div, :scope p');
          for (const src of inner.length ? inner : [n]) {
            const d = src.dataset.t ? src.dataset : n.dataset, l = makeLine(d.t, +d.i || 0, d.c === '1');
            copyInline(src, l); out.push(tidy(l));
          }
        } else if (n.nodeName !== 'BR') {
          if (!loose) out.push(loose = makeLine('body'));
          const box = document.createElement('div'); box.append(n.cloneNode(true)); copyInline(box, loose);
        }
      }
      if (!out.length) out.push(tidy(makeLine('title')));
      root.replaceChildren(...out);
      if (p) this.select(p);
    }
    this.number();
  }

  // ---------- editing primitives ----------
  cutTail(l, o) { // remove and return everything after (l, o)
    const line = this.root.children[l], r = document.createRange(), [n, k] = this.place({ l, o });
    r.setStart(n, k); r.setEnd(line, line.childNodes.length);
    return r.extractContents();
  }
  remove() {
    const p = this.pos(); if (!p) return;
    const { s, e, flat } = this.order(p);
    if (flat) return;
    const kids = this.root.children, tail = this.cutTail(e.l, e.o);
    this.cutTail(s.l, s.o);
    for (let k = e.l; k > s.l; k--) kids[k].remove();
    kids[s.l].append(tail); tidy(kids[s.l]);
    this.caret(s.l, s.o);
  }
  insert(text) {
    const { s } = this.order(this.pos()), line = this.root.children[s.l], [n, k] = this.place(s);
    if (n.nodeType === 3) n.insertData(k, text);
    else n.insertBefore(document.createTextNode(text), n.childNodes[k] || null);
    tidy(line); this.caret(s.l, s.o + text.length);
  }
  enter() {
    const { s } = this.order(this.pos()), line = this.root.children[s.l], t = line.dataset.t, len = size(line);
    const prev = line.previousElementSibling;
    if (!len && (LIST.has(t) || t === 'quote' || (t === 'mono' && prev && prev.dataset.t === 'mono' && !size(prev)))) {
      const i = +line.dataset.i || 0;
      if (LIST.has(t) && i) this.indentOf(line, i - 1); else this.retype(line, 'body');
      return;
    }
    const keep = LIST.has(t) || t === 'mono' || t === 'quote';
    const next = makeLine(keep ? t : 'body', +line.dataset.i || 0);
    if (s.o === 0 && len) { line.before(tidy(next)); this.caret(s.l + 1, 0); return; }
    next.append(this.cutTail(s.l, s.o));
    tidy(line);
    // carry bold/italic over to the new line, but not links
    if (!hasContent(next)) {
      let host = next, el = next.firstElementChild; const marks = [];
      for (; el; el = el.firstElementChild) if (MARK[el.nodeName]) marks.push(el.nodeName.toLowerCase());
      next.replaceChildren();
      if (!/title|heading|sub/.test(t)) for (const m of marks) { const x = document.createElement(m); host.append(x); host = x; }
      host.append(document.createElement('br'));
    } else tidy(next);
    line.after(next);
    this.caret(s.l + 1, 0);
  }
  joinPrev(l) {
    const line = this.root.children[l], prev = this.root.children[l - 1];
    if (!prev) return;
    const o = size(prev);
    if (!o) { prev.remove(); this.caret(l - 1, 0); return; }
    if (!size(line)) { line.remove(); this.caret(l - 1, o); return; }
    while (prev.lastChild && prev.lastChild.nodeName === 'BR') prev.lastChild.remove();
    prev.append(...line.childNodes); line.remove(); tidy(prev);
    this.caret(l - 1, o);
  }
  retype(line, t, c = false) {
    line.dataset.t = t;
    if (!LIST.has(t)) delete line.dataset.i;
    if (t === 'check' && c) line.dataset.c = '1'; else if (t !== 'check') delete line.dataset.c;
    if (/title|heading|sub/.test(t)) for (const b of line.querySelectorAll('b')) b.replaceWith(...b.childNodes);
  }
  indentOf(line, i) { if (i > 0) line.dataset.i = Math.min(6, i); else delete line.dataset.i; }

  // ---------- events ----------
  beforeInput(e) {
    const t = e.inputType;
    if (t === 'historyUndo' || t === 'historyRedo') { e.preventDefault(); this.step(t === 'historyUndo' ? -1 : 1); return; }
    if (e.isComposing) return;
    const p = this.pos(); if (!p) return;
    const { s, flat, multi } = this.order(p);
    const own = (fn, kind) => { e.preventDefault(); fn(); this.done(kind); };
    if (t === 'insertParagraph') return own(() => { this.link(s); this.remove(); this.enter(); }, 'enter');
    if (t === 'insertLineBreak' && multi) return own(() => this.remove(), 'del');
    if (t === 'insertText') {
      if (multi) return own(() => { this.remove(); this.insert(e.data); }, 'replace');
      if (flat && e.data === ' ' && this.shortcut(s)) { e.preventDefault(); this.done('format'); }
      return;
    }
    if (t.startsWith('delete') && !/Drag|Cut/.test(t)) {
      if (multi) return own(() => this.remove(), 'cutlines');
      if (!flat) return;
      const line = this.root.children[s.l];
      if (/Backward/.test(t) && s.o === 0) return own(() => {
        if (LIST.has(line.dataset.t)) { const i = +line.dataset.i || 0; if (i) this.indentOf(line, i - 1); else this.retype(line, 'body'); }
        else if (/quote|mono/.test(line.dataset.t)) this.retype(line, 'body');
        else this.joinPrev(s.l);
      }, 'join');
      if (/Forward/.test(t) && s.o >= size(line)) return own(() => {
        if (s.l + 1 >= this.root.children.length) return;
        if (!s.o) { line.remove(); this.caret(s.l, 0); } else this.joinPrev(s.l + 1);
      }, 'join');
    }
  }

  input(e) {
    if (e.isComposing) return;
    this.normalize();
    const t = e.inputType || '';
    if (t === 'insertText' && /\s/.test(e.data || '')) { const p = this.pos(); if (p) this.link({ l: p.f.l, o: p.f.o - 1 }, p); }
    this.commit(t === 'insertText' ? 'type' : t.startsWith('delete') ? 'del' : t);
  }

  // "- ", "* ", "1. ", "[] ", "# " at the start of a line
  shortcut(s) {
    const line = this.root.children[s.l], head = line.textContent.slice(0, s.o), t = line.dataset.t;
    if (!/^(body|title)$/.test(t) || (t === 'title' && s.l > 0) || line.querySelector('img')) return false;
    const to = { '*': 'bullet', '•': 'bullet', '-': 'dash', '[]': 'check', '[ ]': 'check', '[x]': 'check', '#': 'title', '##': 'heading', '###': 'sub', '>': 'quote', '```': 'mono' }[head]
      || (/^1[.)]$/.test(head) ? 'number' : null);
    if (!to) return false;
    const r = document.createRange(), a = this.place({ l: s.l, o: 0 }), b = this.place(s);
    r.setStart(...a); r.setEnd(...b); r.deleteContents();
    this.retype(line, to, head === '[x]'); tidy(line);
    this.caret(s.l, 0);
    return true;
  }

  // turn a just-typed web address into a link
  link(s, restore) {
    if (s.o < 4) return;
    const [n, k] = this.place(s);
    if (n.nodeType !== 3 || n.parentElement.closest('a')) return;
    // the address itself, leaving any closing punctuation outside the link
    const m = n.data.slice(0, k).match(/(^|\s)((?:https?:\/\/|www\.)[^\s]+\.[^\s]*[^\s.,;:!?)\]}'"])[.,;:!?)\]}'"]*$/i);
    if (!m) return;
    const word = n.splitText(m.index + m[1].length); word.splitText(m[2].length);
    const a = document.createElement('a');
    a.href = /^www\./i.test(m[2]) ? 'https://' + m[2] : m[2];
    word.replaceWith(a); a.append(word);
    if (restore) this.select(restore); else this.caret(s.l, s.o);
  }

  key(e) {
    if (this.readOnly) return;
    const c = e.ctrlKey && !e.altKey, k = e.key.toLowerCase();
    const run = fn => { e.preventDefault(); e.stopPropagation(); fn(); };
    if (c && k === 'z') return run(() => this.step(e.shiftKey ? 1 : -1));
    if (c && k === 'y') return run(() => this.step(1));
    if (c && e.shiftKey) {
      const t = { KeyT: 'title', KeyH: 'heading', KeyJ: 'sub', KeyB: 'body', KeyM: 'mono', KeyL: 'check', Digit7: 'bullet', Digit8: 'dash', Digit9: 'number' }[e.code];
      if (t) return run(() => this.setType(t));
      if (k === 'x') return run(() => this.mark('strikeThrough'));
      if (k === 'u') return run(() => this.tick());
    }
    if (c && !e.shiftKey && { b: 1, i: 1, u: 1 }[k]) return run(() => this.mark({ b: 'bold', i: 'italic', u: 'underline' }[k]));
    if (e.key === 'Tab') return run(() => this.tab(e.shiftKey ? -1 : 1));
    if (e.altKey && !e.ctrlKey && (k === 'arrowup' || k === 'arrowdown')) return run(() => this.move(k === 'arrowup' ? -1 : 1));
  }

  mouse(e) {
    const line = e.target.closest('.ln');
    if (this.readOnly || e.button || !line || line.dataset.t !== 'check') return;
    const r = line.getBoundingClientRect(), pad = parseFloat(getComputedStyle(line).paddingLeft);
    if (e.clientX > r.left + pad - 2) return;
    e.preventDefault();
    if (line.dataset.c) delete line.dataset.c; else line.dataset.c = '1';
    this.commit('tick');
    line.classList.add('pop'); setTimeout(() => { line.className = 'ln'; }, 260);
  }

  // ---------- commands ----------
  picked() {
    const p = this.pos(); if (!p) return [];
    const { s, e, multi } = this.order(p);
    return this.lines.slice(s.l, (multi && e.o === 0 ? e.l - 1 : e.l) + 1);
  }
  setType(t) {
    if (this.readOnly) return;
    if (!this.pos()) this.focusEnd();
    const p = this.pos(), ls = this.picked();
    const off = ls.every(l => l.dataset.t === t) && !/title|heading|sub|body/.test(t);
    for (const l of ls) this.retype(l, off ? 'body' : t);
    this.select(p); this.done('format');
  }
  mark(cmd) {
    if (this.readOnly) return;
    if (!this.pos()) this.focusEnd();
    document.execCommand(cmd);
    this.cb.selection(this.state());
  }
  tick() {
    const ls = this.picked().filter(l => l.dataset.t === 'check'); if (!ls.length) return;
    const on = !ls.every(l => l.dataset.c);
    for (const l of ls) if (on) l.dataset.c = '1'; else delete l.dataset.c;
    this.commit('tick');
  }
  tab(d) {
    const p = this.pos(); if (!p) return;
    const ls = this.picked();
    if (!LIST.has(ls[0].dataset.t)) { if (d > 0 && ls.length === 1) { this.remove(); this.insert('\t'); this.done('type'); } return; }
    // children move with their parent
    const base = +ls[ls.length - 1].dataset.i || 0;
    for (let n = ls[ls.length - 1].nextElementSibling; n && LIST.has(n.dataset.t) && (+n.dataset.i || 0) > base; n = n.nextElementSibling) ls.push(n);
    const before = ls[0].previousElementSibling, i0 = +ls[0].dataset.i || 0;
    const max = before && LIST.has(before.dataset.t) ? (+before.dataset.i || 0) + 1 : 0;
    if (d > 0 && i0 + 1 > max) return;
    for (const l of ls) if (LIST.has(l.dataset.t)) this.indentOf(l, Math.max(0, (+l.dataset.i || 0) + d));
    this.done('format');
  }
  move(d) {
    const p = this.pos(), ls = this.picked(); if (!p || !ls.length) return;
    const other = d < 0 ? ls[0].previousElementSibling : ls[ls.length - 1].nextElementSibling;
    if (!other) return;
    if (d < 0) ls[ls.length - 1].after(other); else ls[0].before(other);
    this.select({ a: { l: p.a.l + d, o: p.a.o }, f: { l: p.f.l + d, o: p.f.o } });
    this.done('move');
  }
  state() {
    const ls = this.picked(), t = ls.length && ls.every(l => l.dataset.t === ls[0].dataset.t) ? ls[0].dataset.t : '';
    const q = c => { try { return document.queryCommandState(c); } catch { return false; } };
    return { type: t, bold: q('bold'), italic: q('italic'), underline: q('underline'), strikeThrough: q('strikeThrough') };
  }

  // ---------- clipboard ----------
  selectedLines() {
    const p = this.pos(); if (!p) return null;
    const { s, e, flat, multi } = this.order(p);
    if (flat) return null;
    const out = [];
    for (let l = s.l; l <= e.l; l++) {
      const src = this.root.children[l], r = document.createRange();
      r.selectNodeContents(src);
      if (l === s.l) r.setStart(...this.place(s));
      if (l === e.l) r.setEnd(...this.place(e));
      const c = src.cloneNode(false); c.append(r.cloneContents());
      out.push(tidy(c));
    }
    return { lines: out, inline: !multi };
  }
  copy(e) {
    const sel = this.selectedLines(); if (!sel) return;
    e.preventDefault();
    const d = e.clipboardData;
    d.setData('text/plain', sel.inline ? sel.lines[0].textContent : toText(sel.lines));
    d.setData('text/html', sel.inline ? sel.lines[0].innerHTML : toHtml(sel.lines));
    d.setData('application/x-notes', JSON.stringify({ inline: sel.inline, html: sel.lines.map(l => l.outerHTML).join('') }));
  }
  async paste(e) {
    e.preventDefault();
    if (this.readOnly) return;
    this.take(e.clipboardData);
  }
  async drop(e) {
    if (e.dataTransfer.types.includes('application/x-note-id')) return;
    e.preventDefault();
    if (this.readOnly) return;
    const c = document.caretPositionFromPoint ? document.caretPositionFromPoint(e.clientX, e.clientY) : null;
    this.root.focus();
    if (c && this.root.contains(c.offsetNode)) getSelection().setBaseAndExtent(c.offsetNode, c.offset, c.offsetNode, c.offset);
    this.take(e.dataTransfer);
  }
  async take(d) {
    const own = d.getData('application/x-notes'), html = d.getData('text/html'), text = d.getData('text/plain');
    const files = [...d.files].filter(f => f.type.startsWith('image/'));
    if (own) { const o = JSON.parse(own); return this.insertLines(fromStored(o.html), o.inline); }
    if (files.length && !text.trim()) return this.addImages(files);
    const url = text.trim();
    if (/^https?:\/\/\S+$/.test(url)) {
      const p = this.pos(), l = makeLine('body'), a = document.createElement('a');
      const { s, e, flat, multi } = p ? this.order(p) : { flat: true };
      a.href = url; a.textContent = !flat && !multi ? this.root.children[s.l].textContent.slice(s.o, e.o) || url : url;
      l.append(a);
      return this.insertLines([l], true);
    }
    if (html) { const ls = fromHtml(html); if (ls.length) return this.insertLines(ls, ls.length === 1 && ls[0].dataset.t === 'body'); }
    if (text) { const ls = fromText(text); this.insertLines(ls, ls.length === 1 && ls[0].dataset.t === 'body'); }
  }
  insertLines(ls, inline) {
    if (!this.pos()) this.focusEnd();
    this.remove();
    const { s } = this.order(this.pos()), line = this.root.children[s.l], empty = !size(line);
    const tail = this.cutTail(s.l, s.o);
    const first = ls[0], rest = ls.slice(1);
    if (!inline && empty && !(s.l === 0 && first.dataset.t === 'body')) { this.retype(line, first.dataset.t, first.dataset.c === '1'); this.indentOf(line, LIST.has(first.dataset.t) ? +first.dataset.i || 0 : 0); }
    while (line.lastChild && line.lastChild.nodeName === 'BR') line.lastChild.remove();
    if (hasContent(first)) line.append(...first.childNodes);
    let end = line;
    for (const l of rest) { end.after(l); end = l; }
    const l = s.l + rest.length, o = size(end);
    if (hasContent(tail)) { if (!o) end.replaceChildren(); end.append(tail); }
    tidy(line); tidy(end);
    this.caret(l, o);
    this.done('paste');
  }
  async addImages(files) {
    for (const f of files) {
      let url;
      try { url = await this.cb.saveImage(f); } catch (x) { this.cb.problem(x.message || 'That picture could not be added'); continue; }
      const im = document.createElement('img'); im.src = url;
      const a = makeLine('body'), b = tidy(makeLine('body'));
      a.append(im);
      if (!this.pos()) this.focusEnd();
      const p = this.order(this.pos()).s;
      if (size(this.root.children[p.l]) || p.l === 0) this.insertLines([tidy(makeLine('body')), a, b], false);
      else this.insertLines([a, b], false);
      await new Promise(r => { im.onload = im.onerror = r; setTimeout(r, 800); });
      this.reveal();
    }
  }

  // ranges for highlighting search words
  find(words) {
    const out = [];
    if (!words.length) return out;
    const w = document.createTreeWalker(this.root, NodeFilter.SHOW_TEXT);
    let n;
    while (n = w.nextNode()) {
      const s = n.data.toLowerCase();
      for (const q of words) for (let k = s.indexOf(q); k >= 0; k = s.indexOf(q, k + q.length)) {
        const r = new Range(); r.setStart(n, k); r.setEnd(n, k + q.length); out.push(r);
      }
    }
    return out;
  }
}
