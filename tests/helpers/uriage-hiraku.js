'use strict';
// ============================================================
// ★売上表（uriage.html）を ブラウザ無しで 開く★ 2027-01-02 T3（nyuryoku-hiraku.js の 写し）
//   画面の 中の 台本を そのまま 動かす（倉庫は e2e と 同じ _uriage-mada-kura.js・DOM は 小さい 自前 chiisai-dom.js）
//   ★長い 待ち（600ms〜）は 時計を 持つ★＝g.susumu(ミリ秒) で 進める（20秒・8秒を 本当に 待たない）
// ============================================================
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const K = require('../e2e/_uriage-mada-kura.js');
const { bunsho } = require('./chiisai-dom.js');
const ROOT = path.resolve(__dirname, '..', '..');
const html = fs.readFileSync(path.join(ROOT, 'uriage.html'), 'utf8').replace(/\r\n/g, '\n');

const matsu = async (n) => {
  for (let i = 0; i < (n || 12); i++) await new Promise((ok) => setTimeout(ok, 0));
};

async function hiraku(o) {
  o = o || {};
  const document = bunsho(html);
  document.createDocumentFragment = () => document.createElement('div');
  document.head = document.querySelector('head');
  const ima = new Date(K.IMA).getTime();
  class Tokei extends Date {
    constructor(...a) {
      if (a.length) super(...a);
      else super(ima);
    }
    static now() {
      return ima;
    }
  }
  const timer = []; // { ms, f }
  let toki = 0;
  const kiku = {};
  const yomikomi = [];
  const tana = {};
  const w = {
    document,
    console,
    Date: Tokei,
    URLSearchParams,
    URL,
    setTimeout: (f, ms) => {
      if (!(ms >= 600)) return setTimeout(f, ms);
      const t = { itsu: toki + ms, f };
      timer.push(t);
      return t;
    },
    clearTimeout: (t) => {
      const n = timer.indexOf(t);
      if (n >= 0) timer.splice(n, 1);
      else if (t && typeof t.ref === 'function') clearTimeout(t);
    },
    setInterval: () => 0,
    clearInterval: () => {},
    location: {
      search: '',
      hash: '',
      pathname: '/uriage.html',
      href: 'https://example.test/uriage.html',
      hostname: 'example.test',
      reload: () => yomikomi.push(1),
    },
    navigator: {},
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    sessionStorage: {
      getItem: (k) => (k in tana ? tana[k] : null),
      setItem: (k, v) => (tana[k] = v),
      removeItem() {},
    },
    addEventListener: (k, f) => (kiku[k] = kiku[k] || []).push(f),
    matchMedia: () => ({ matches: false }),
    getComputedStyle: () => ({}),
    innerHeight: 900,
    scrollX: 0,
    scrollY: 0,
    scrollTo() {},
    scrollBy() {},
    fetch: () =>
      Promise.resolve({ ok: true, headers: { get: (k) => (k === 'ETag' ? w.__han : null) } }),
    __han: 'a',
  };
  w.window = w;
  w.self = w;
  w.top = w;
  vm.createContext(w);
  for (const m of html.matchAll(/<script(?: src="([^"]+)"[^>]*)?>([\s\S]*?)<\/script>/g)) {
    if (m[1]) {
      const f = m[1].split('?')[0];
      if (/dk-env-badge/.test(f)) continue;
      if (/jimusho-footer/.test(f) && !o.footer) continue;
      let js = fs.readFileSync(path.join(ROOT, f), 'utf8');
      if (f === 'js/dk-session.js') js = K.js(o);
      vm.runInContext(js, w, { filename: f });
      if (f === 'js/jippi-hozon.js' && o.naosu) o.naosu(w);
    } else vm.runInContext(m[2], w, { filename: 'uriage.html' });
  }
  await matsu();
  const $ = (s) => document.querySelector(s);
  const ran = (sid, f) => $('#list input.yen[data-sid="' + sid + '"][data-f="' + f + '"]');
  const g = {
    w,
    document,
    $,
    ran,
    matsu,
    yomikomi,
    akeru: (dev) => $('#list .rmore[data-key="' + dev + '"]').click(),
    // 欄に 入って 打つ（離れない）
    utsu: (sid, f, v) => {
      const i = ran(sid, f);
      if (!i || i.disabled) throw new Error('打てない 欄 ' + sid + ' ' + f);
      i.focus();
      i.value = v;
      i.okosu('input');
      return i;
    },
    hanareru: async () => {
      if (document.activeElement) document.activeElement.blur();
      await matsu();
    },
    // 打って 離れる
    ireru: async (sid, f, v) => {
      g.utsu(sid, f, v);
      await g.hanareru();
    },
    okuri: () => w.__okuri.map(K.mijikaku),
    kaesu: async (n, dou) => {
      w.__okuri[n].kaesu(dou || 'ok');
      await matsu();
    },
    souko: (sid) => w.__T.dk_shift_edits.find((x) => x.shift_id === sid),
    // 知らせの 箱の 行
    hako: () =>
      !$('#madaErr') || $('#madaErr').style.display === 'none'
        ? []
        : $('#madaErr').children.map((d) => d.firstChild.textContent),
    batsu: (n) => ($('#madaErr') ? $('#madaErr').querySelectorAll('.mada-kesu')[n] : undefined),
    akai: () =>
      document
        .querySelectorAll('#list .yen')
        .filter((i) => i.classList.contains('mada'))
        .map((i) => i.getAttribute('data-sid') + ' ' + i.getAttribute('data-f')),
    // 一覧の 数字（行ごと：額・経費・棒の 幅）
    suuji: () =>
      document.querySelectorAll('#list .row').map((r) => {
        const t = (s) => (r.querySelector(s) ? r.querySelector(s).textContent : '');
        const b = r.querySelector('.rbou');
        return [t('.ramt'), t('.rsub .rhiku'), b ? b.getAttribute('style') : ''];
      }),
    // 開いて いる 日ごとの 札（額・回数と 経費の 行）
    fuda: () =>
      document
        .querySelectorAll('#list .dline')
        .map((d) => [d.querySelector('.dgaku').textContent, d.querySelector('.dsub').textContent]),
    kamiMsg: () => $('#kamiMsg').textContent,
    susumu: async (ms) => {
      toki += ms;
      timer
        .filter((t) => t.itsu <= toki)
        .forEach((t) => {
          timer.splice(timer.indexOf(t), 1);
          t.f();
        });
      await matsu();
    },
    okosu: (k, ev) => (kiku[k] || []).forEach((f) => f(ev || {})),
    // 閉じる 前の 確かめが 出るか
    kakunin: () => {
      let deta = false;
      (kiku.beforeunload || []).forEach((f) => f({ preventDefault: () => (deta = true) }));
      return deta;
    },
  };
  if (!o.akenai) {
    g.akeru('d1');
    await matsu();
  }
  return g;
}

module.exports = { hiraku, matsu, K };
