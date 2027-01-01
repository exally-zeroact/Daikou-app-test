'use strict';
// ============================================================
// ★★試験だけで 使う 小さい DOM★★ 2027-01-02 M1c-c
//   画面の 中の 動き（読む→描く→打つ→保存→描き直す）を ブラウザ無しで 動かす 為（environment:'node'・借り物は 足さない）。
//   出来る：要素の 木・innerHTML／outerHTML・querySelector（タグ・#id・.class・[属性]・:not()・子孫・, ）・closest・on* と listener
//   出来ない：大きさ・見た目（getBoundingClientRect は 全部 0）＝見切れは e2e で 見る
// ============================================================
const KARA = new Set(['input', 'br', 'img', 'meta', 'link', 'hr', 'col', 'wbr', 'source']);
const modosu = (s) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, '\u00a0')
    .replace(/&amp;/g, '&');
const kakusu = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function erabi(sel) {
  // 1つの 塊（例 input[data-f="x"].a:not(.b)）→ 当たるか
  const hitotsu = (s) => {
    const js = [];
    const re = /:not\(([^)]*)\)|\[([\w-]+)(?:="([^"]*)")?\]|\.([\w-]+)|#([\w-]+)|([\w-]+|\*)/gy;
    let m;
    let n = 0;
    while (n < s.length && (re.lastIndex = n) === n && (m = re.exec(s))) {
      n = re.lastIndex;
      const [, not, at, v, cl, id, tag] = m;
      if (not !== undefined) {
        const f = hitotsu(not);
        js.push((e) => !f(e));
      } else if (at)
        js.push((e) => e.hasAttribute(at) && (v === undefined || e.getAttribute(at) === v));
      else if (cl) js.push((e) => e.classList.contains(cl));
      else if (id) js.push((e) => e.getAttribute('id') === id);
      else if (tag !== '*') js.push((e) => e.tagName === tag.toUpperCase());
    }
    if (n !== s.length) throw new Error('小さい DOM が 読めない 選び方：' + s);
    return (e) => js.every((f) => f(e));
  };
  const xs = sel.split(',').map((x) => x.trim().split(/\s+/).map(hitotsu));
  return (e) =>
    xs.some((ks) => {
      if (!ks[ks.length - 1](e)) return false;
      let i = ks.length - 2;
      for (let p = e.parentNode; p && i >= 0; p = p.parentNode) if (p.tagName && ks[i](p)) i--;
      return i < 0;
    });
}

class Ji {
  constructor(t) {
    this.t = t;
  }
  get textContent() {
    return this.t;
  }
  get moji() {
    return kakusu(this.t);
  }
}
class Yoso {
  constructor(tag, doc) {
    this.tagName = tag.toUpperCase();
    this.ownerDocument = doc;
    this.at = new Map();
    this.ko = [];
    this.parentNode = null;
    this.style = { setProperty() {} };
    this.kiku = {};
    this.offsetHeight = 0;
  }
  get children() {
    return this.ko.filter((x) => x instanceof Yoso);
  }
  get firstChild() {
    return this.ko[0] || null;
  }
  get lastChild() {
    return this.ko[this.ko.length - 1] || null;
  }
  get lastElementChild() {
    return this.children.pop() || null;
  }
  get nextSibling() {
    const xs = this.parentNode.ko;
    return xs[xs.indexOf(this) + 1] || null;
  }
  insertBefore(x, mae) {
    if (x.parentNode) x.parentNode.ko.splice(x.parentNode.ko.indexOf(x), 1);
    x.parentNode = this;
    this.ko.splice(mae ? this.ko.indexOf(mae) : this.ko.length, 0, x);
    return x;
  }
  removeChild(x) {
    this.ko.splice(this.ko.indexOf(x), 1);
    x.parentNode = null;
    return x;
  }
  hasAttribute(k) {
    return this.at.has(k);
  }
  getAttribute(k) {
    return this.at.has(k) ? this.at.get(k) : null;
  }
  setAttribute(k, v) {
    this.at.set(k, String(v));
  }
  removeAttribute(k) {
    this.at.delete(k);
  }
  get id() {
    return this.getAttribute('id') || '';
  }
  set id(v) {
    this.setAttribute('id', v);
  }
  get className() {
    return this.getAttribute('class') || '';
  }
  set className(v) {
    this.setAttribute('class', v);
  }
  get classList() {
    const na = () => this.className.split(/\s+/).filter(Boolean);
    const oku = (xs) => (this.className = xs.join(' '));
    return {
      contains: (c) => na().includes(c),
      add: (c) => na().includes(c) || oku([...na(), c]),
      remove: (c) => oku(na().filter((x) => x !== c)),
      toggle: (c, on) => {
        const aru = on === undefined ? !na().includes(c) : !!on;
        oku([...na().filter((x) => x !== c), ...(aru ? [c] : [])]);
        return aru;
      },
    };
  }
  get disabled() {
    return this.at.has('disabled');
  }
  set disabled(v) {
    if (v) {
      this.at.set('disabled', '');
      this.blur(); // 焦点の 在る 欄を 止めると 離れる
    } else this.at.delete('disabled');
  }
  get value() {
    return this._v === undefined ? this.getAttribute('value') || '' : this._v;
  }
  set value(v) {
    this._v = String(v == null ? '' : v);
    this.selectionStart = this.selectionEnd = this._v.length;
  }
  setSelectionRange(s, e) {
    this.selectionStart = s;
    this.selectionEnd = e;
  }
  get textContent() {
    return this.ko.map((x) => x.textContent).join('');
  }
  set textContent(t) {
    this.ko = t === '' ? [] : [new Ji(String(t))];
  }
  get innerHTML() {
    return this.ko.map((x) => x.moji).join('');
  }
  set innerHTML(h) {
    this.ko.forEach((x) => (x.parentNode = null)); // 前の 中身は 木から 外れる
    this.ko = yomu(h, this.ownerDocument);
    this.ko.forEach((x) => (x.parentNode = this));
  }
  get moji() {
    const t = this.tagName.toLowerCase();
    const a = [...this.at].map(([k, v]) => ' ' + k + '="' + kakusu(v) + '"').join('');
    return '<' + t + a + '>' + (KARA.has(t) ? '' : this.innerHTML + '</' + t + '>');
  }
  get outerHTML() {
    return this.moji;
  }
  set outerHTML(h) {
    const p = this.parentNode;
    const ys = yomu(h, this.ownerDocument);
    ys.forEach((x) => (x.parentNode = p));
    p.ko.splice(p.ko.indexOf(this), 1, ...ys);
    this.parentNode = null;
  }
  insertAdjacentHTML(doko, h) {
    const ys = yomu(h, this.ownerDocument);
    const naka = doko === 'afterbegin' || doko === 'beforeend';
    const p = naka ? this : this.parentNode;
    const i = { afterbegin: 0, beforeend: this.ko.length }[doko];
    ys.forEach((x) => (x.parentNode = p));
    p.ko.splice(naka ? i : p.ko.indexOf(this) + (doko === 'afterend' ? 1 : 0), 0, ...ys);
  }
  appendChild(x) {
    return this.insertBefore(x, null);
  }
  remove() {
    if (this.parentNode) this.parentNode.removeChild(this);
  }
  contains(x) {
    for (let p = x; p; p = p.parentNode) if (p === this) return true;
    return false;
  }
  get isConnected() {
    return this.ownerDocument.documentElement.contains(this);
  }
  matches(s) {
    return erabi(s)(this);
  }
  closest(s) {
    const f = erabi(s);
    for (let p = this; p && p.tagName; p = p.parentNode) if (f(p)) return p;
    return null;
  }
  querySelectorAll(s) {
    const f = erabi(s);
    const out = [];
    const aruku = (e) =>
      e.children.forEach((c) => {
        if (f(c)) out.push(c);
        aruku(c);
      });
    aruku(this);
    return out;
  }
  querySelector(s) {
    return this.querySelectorAll(s)[0] || null;
  }
  addEventListener(k, f, saki) {
    (this.kiku[k] = this.kiku[k] || []).push([f, saki === true]);
  }
  removeEventListener() {}
  // 出来事（上から 降りて 上へ 伝わる）。on* も 呼ぶ。o＝鍵の 字（key）など
  okosu(type, o) {
    const ev = Object.assign({ type, target: this, preventDefault() {}, stopPropagation() {} }, o);
    const michi = [];
    for (let p = this; p; p = p.parentNode) michi.push(p);
    const yobu = (p, saki) => ((p.kiku || {})[type] || []).forEach(([f, s]) => s === saki && f(ev));
    [...michi].reverse().forEach((p) => yobu(p, true));
    michi.forEach((p) => {
      if (typeof p['on' + type] === 'function') p['on' + type](ev);
      yobu(p, false);
    });
  }
  click() {
    if (!this.disabled) this.okosu('click');
  }
  // 焦点＝動く 時に 前の 欄の change（字が 変わって いれば）・focusout・focusin
  focus() {
    const doc = this.ownerDocument;
    if (this.disabled || doc.activeElement === this) return;
    if (doc.activeElement) doc.activeElement.blur();
    doc.shouten = this;
    this.maeNoJi = this.value;
    this.okosu('focusin');
  }
  blur() {
    const doc = this.ownerDocument;
    if (doc.activeElement !== this) return;
    doc.shouten = null;
    if (this.maeNoJi !== this.value) this.okosu('change');
    this.okosu('focusout');
  }
  getBoundingClientRect() {
    return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 };
  }
  scrollIntoView() {}
}

function yomu(html, doc) {
  const ne = { ko: [] };
  const oya = [ne];
  const re =
    /<!--[\s\S]*?-->|<!doctype[^>]*>|<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>|<\/([\w-]+)\s*>|<([\w-]+)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*\/?>|[^<]+|</gi;
  let m;
  while ((m = re.exec(html))) {
    const ue = oya[oya.length - 1];
    if (m[2]) {
      for (let i = oya.length - 1; i > 0; i--)
        if (oya[i].tagName === m[2].toUpperCase()) {
          oya.length = i;
          break;
        }
    } else if (m[3]) {
      const e = new Yoso(m[3], doc);
      for (const a of m[4].matchAll(/([^\s=>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g))
        e.at.set(a[1].toLowerCase(), modosu(a[2] ?? a[3] ?? a[4] ?? ''));
      e.parentNode = ue === ne ? null : ue;
      ue.ko.push(e);
      if (!KARA.has(m[3].toLowerCase())) oya.push(e);
    } else if (!/^<(!|script|style)/i.test(m[0])) ue.ko.push(new Ji(modosu(m[0])));
  }
  return ne.ko;
}

function bunsho(html) {
  const doc = {
    shouten: null,
    // 木から 外れた 欄は 焦点を 失う（ブラウザと 同じ）
    get activeElement() {
      return this.shouten && this.shouten.isConnected ? this.shouten : null;
    },
    kiku: {},
    visibilityState: 'visible',
  };
  const ne = new Yoso('html', doc);
  ne.innerHTML = html;
  ne.parentNode = doc;
  doc.documentElement = ne;
  doc.body = ne.querySelector('body') || ne;
  doc.querySelector = (s) => ne.querySelector(s);
  doc.querySelectorAll = (s) => ne.querySelectorAll(s);
  doc.getElementById = (id) => ne.querySelector('#' + id);
  doc.createElement = (t) => new Yoso(t, doc);
  doc.addEventListener = (k, f, saki) => (doc.kiku[k] = doc.kiku[k] || []).push([f, saki === true]);
  return doc;
}

module.exports = { bunsho };
