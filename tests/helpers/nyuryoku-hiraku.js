'use strict';
// ============================================================
// ★入力の 画面（nyuryoku.html）を ブラウザ無しで 開く★ 2027-01-02（M1c-c で 作り Y2 で 分けた）
//   画面の 中の 台本を そのまま 動かす（作り物の 倉庫は e2e と 同じ・DOM だけ 小さい 自前 chiisai-dom.js）
// ============================================================
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const K = require('../e2e/nyuryoku-souko.js');
const Z = require('../e2e/nyuryoku-te-jun-zairyou.js');
const { bunsho } = require('./chiisai-dom.js');
const ROOT = path.resolve(__dirname, '..', '..');
const html = fs.readFileSync(path.join(ROOT, 'nyuryoku.html'), 'utf8').replace(/\r\n/g, '\n');

const matsu = async (n) => {
  for (let i = 0; i < (n || 6); i++) await new Promise((ok) => setTimeout(ok, 0));
};

// 画面を 開く（html の <script src> を 書いて ある 順に 読む）
async function hiraku(F, o) {
  const document = bunsho(html);
  const nashi = (o && o.nashi) || [];
  const w = {
    document,
    console,
    setTimeout,
    clearTimeout,
    setInterval: () => 0,
    clearInterval: () => {},
    URLSearchParams,
    URL,
    location: {
      search: '?hi=' + ((o && o.hi) || Z.HI),
      href: 'file:///nyuryoku.html',
      hostname: '',
    },
    navigator: {},
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    addEventListener() {},
    matchMedia: () => ({ matches: false }),
    getComputedStyle: () => ({}),
    CSS: { escape: (x) => x },
    innerHeight: 900,
    scrollBy() {},
    confirm: () => true,
    prompt: () => 'あたらしい車',
  };
  w.window = w;
  w.self = w;
  vm.createContext(w);
  for (const m of html.matchAll(/<script(?: src="([^"]+)"[^>]*)?>([\s\S]*?)<\/script>/g)) {
    if (m[1]) {
      const f = m[1].split('?')[0];
      if (nashi.includes(f) || /dk-env-badge|jimusho-footer/.test(f)) continue;
      let js = fs.readFileSync(path.join(ROOT, f), 'utf8');
      if (f === 'js/dk-session.js') js += K.soukoJs(F, Object.assign({ denshiSen: 'aru' }, o));
      vm.runInContext(js, w, { filename: f });
    } else if (m[2].includes('DKSession.ensure()')) {
      const shimai = m[2].lastIndexOf('})();');
      // 画面からは 押せない 道（手の 行の 保存と 読み直しが 重なる）だけ 直に 呼ぶ
      const js =
        m[2].slice(0, shimai) +
        ';window.__T = { teYominaosu: typeof teYominaosu === "function" && teYominaosu, saveTebiki: saveTebiki, load: load, kiroku: function () { return { te: TEBIKI, kai: EDITS }; }, uraTanomu: typeof uraTanomu === "function" ? uraTanomu : load };\n' +
        m[2].slice(shimai);
      vm.runInContext(js, w, { filename: 'nyuryoku.html' });
    }
  }
  await matsu();
  const sha = (dev) => document.querySelector('#shaList .sha[data-car="' + dev + '"]');
  if (!sha(Z.A)) throw new Error('画面が 描けていない');
  // 上の 欄（同じ 欄が 回ごとにも 在る 日は 先に 並ぶ 上の 欄）
  const ran = (f, dev) => sha(dev || Z.A).querySelector('input[data-f="' + f + '"]');
  return {
    w,
    F: w.__F,
    ran,
    sugata: () => Z.yomu(Z.A, document),
    utsu: (i, v) => {
      if (i.disabled) throw new Error('押せない 欄');
      i.value = v;
      i.okosu('input');
      i.okosu('change');
    },
    okuri: (t) => w.__calls.filter((c) => c.m === 'POST' && c.p.indexOf(t) === 0).map((c) => c.b),
    hi: (v) => {
      document.getElementById('hiSel').value = v;
      document.getElementById('hiSel').okosu('change');
    },
    document,
  };
}

module.exports = { hiraku, matsu };
