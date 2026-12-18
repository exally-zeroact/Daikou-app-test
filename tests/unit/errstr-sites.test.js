// ★ERRSTR 2026-12-04★ 客の 画面に 英語の 誤り文（e.message・倉庫の j.message・j.reason の 符号）を そのまま 出さない
//   定め＝memory daikome_errstr_sadame_2026-12-04.md v4
//   ①名簿：直した 25 か所（運転手6・管理2・給料12・事務所5）が 各々 dkErrJi を 通る
//   ②網：7つの 形（e.message 直・`: m`/`return m`・{error: e.message}・[j.message…]・String(e)・(e && e.message)・j/r.reason）を
//     js/・index-src/・事務所の html で 数え、dkErrJi の 近く でも 外す一覧 でも ない 物が 0
//   ③門：js/dk-config.js に window.dkErrJi の 塊（本番 repo でも 同じ 試験が 本番の dk-config.js を 縛る）
//   ④dkErrJi の 表
//   ⑤道（ERRSTR2 12-06）：saveErr（kyuryo-src/0200.js）と empErrJi（kyuryo-src/4600.js）に 倉庫の 400＋22003 を 通すと 範囲の 字
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(__dirname, '..', '..');
const yomu = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

// ── ① 名簿（ファイル・目印・数）。目印の 前400字〜後250字に dkErrJi が 在る 物を 数える ──
const MEIBO = [
  ['index-src/3920.js', /\(Firebase err: /g, 1],
  ['index-src/3920.js', /'削除エラー: '/g, 1],
  ['index-src/4680.js', /'保存失敗: '/g, 1],
  ['index-src/4680.js', /'削除失敗: '/g, 1],
  ['index-src/4680.js', /'較正できず\('/g, 1],
  ['index-src/4680.js', /'較正失敗: '/g, 1],
  ['js/daikome-admin.js', /'メールかパスワードが違います'/g, 1],
  ['js/daikome-admin.js', /'パスワードは6文字以上にしてください'/g, 1],
  ['js/kyuryo.js', /showErr\(msg \+ \(r\.status/g, 1],
  ['js/kyuryo.js', /return '保存できませんでした。' \+ \(st/g, 1],
  ['js/kyuryo.js', /PDF の 道具を 読めませんでした（通信）/g, 1],
  ['js/kyuryo.js', /'PDF作成に失敗：' \+\s*\((?:e|window)/g, 2],
  ['js/kyuryo.js', /'プレビュー作成に失敗：' \+\s*\((?:e|window)/g, 1],
  ['js/kyuryo.js', /'明細の 紙を 作れませんでした（'/g, 1],
  ['js/kyuryo.js', /'明細の 紙を 組めませんでした（'/g, 1],
  ['js/kyuryo.js', /給料の 設定を 確かめられませんでした（通信）/g, 1],
  ['js/kyuryo.js', /showErr\(\s*e && e\.message/g, 1],
  ['js/kyuryo.js', /'配れませんでした（'/g, 1],
  ['js/kyuryo.js', /'作り直せませんでした（'/g, 1],
  ['ryokinhyou.html', /'保存できませんでした。' \+\s*\((?:e|window)/g, 1],
  ['ryokinhyou.html', /'戻せませんでした。' \+\s*\((?:e|window)/g, 1],
  ['shukei.html', /'出せませんでした：'/g, 1],
  ['uriage.html', /'出せませんでした：'/g, 1],
  ['uriage.html', /'紙を 出せません：'/g, 1],
];

function tooruKazu(src, re) {
  let n = 0;
  for (const m of src.matchAll(re)) {
    const mawari = src.slice(Math.max(0, m.index - 400), m.index + m[0].length + 250);
    if (/dkErrJi/.test(mawari)) n++;
  }
  return n;
}

describe('ERRSTR ① 名簿：25 か所が dkErrJi を 通る', () => {
  it('名簿の 数は 25（運転手6・管理2・給料12・事務所5）', () => {
    expect(MEIBO.reduce((a, x) => a + x[2], 0)).toBe(25);
  });
  for (const [f, re, n] of MEIBO) {
    it(f + ' ' + re.source, () => {
      expect(tooruKazu(yomu(f), re)).toBe(n);
    });
  }
});

// ── ② 網 ──
const KATACHI =
  /\b(?:e|err|error|r\.error)\.message|String\((?:e|err)\)|\{ ?error: ?e\.message|\[j\.message|\b[jr]\.reason\b|:\s*m;|return m;/;
// 外す 一覧（ファイル・行の 字・訳）＝客の 画面に 出ない／符号で 分けて 日本語を 出す／別の m
const SOTO = [
  ['index-src/3600.js', /e && e\.message\) \|\| e\) \+/, 'dlog の 中'],
  [
    'index-src/3660.js',
    /e\.message と e\.stack|\(e && e\.message\) \|\| String\(e\)/,
    'console.error の 中・注',
  ],
  ['index-src/3800.js', /r\.reason === '/, '符号で 分けて 日本語'],
  [
    'index-src/3820.js',
    /r\.reason === '/,
    '符号で 分けて 日本語（切り分けの 境目が ずれた 同じ 行）',
  ],
  ['index-src/3900.js', /r\.reason === '|const reason = r && r\.reason/, '符号で 分けて 日本語'],
  [
    'index-src/3960.js',
    /r\.reason/,
    '符号で 分ける・_te_naosenai は TripEdit.naosenaiBun の 日本語',
  ],
  ['index-src/4060.html', /r\.reason === '/, '符号で 分けて 日本語'],
  ['js/business.js', /return m;/, '別の m（字でない）'],
  ['js/car-name.js', /return m;|KESU_JI\[j\.reason\]/, '別の m・表の 日本語'],
  ['js/uriage-agg.js', /return m;/, '別の m（集計）'],
  ['js/jimusho-footer.js', /return m;/, '別の m（箱の 要素）'],
  ['js/customer-master.js', /reason: \(j && j\.reason\)/, '中の 値で 返す（画面へ 出さない）'],
  ['js/job-sync.js', /reason: \(j && j\.reason\)/, '中の 値で 返す'],
  ['js/license-activate.js', /reason: \(j && j\.reason\)/, '中の 値で 返す'],
  ['js/license.js', /reason: \(r && r\.reason\)/, '中の 値で 返す'],
  [
    'js/daikome-admin.js',
    /const m = String\(r\.error\.message/,
    '英語を 調べる だけ・画面は 日本語か dkErrJi',
  ],
  ['js/data-loader.js', /throw new Error\(/, 'throw の 内側'],
  ['js/debug-trace.js', /err\.message/, '中の人用'],
  ['js/dk-config.js', /add\(e\.message\)/, 'dkErrJi 自身'],
  ['js/gps.js', /lastError = /, '中の 値'],
  ['js/map-matcher.js', /err\.message/, '中の 値・worker'],
  ['js/mm-data-pipeline.js', /lastReason = e && e\.message/, '中の 値'],
  ['js/obd-client.js', /_nama = |raw: 'ERR:'/, 'console・診断'],
  ['js/kyuryo.js', /r && r\.reason === '|r\.reason === '/, '本人の 符号で 分けて 日本語'],
  ['js/kyuryo.js', /wake = \[j\.message, j\.details, j\.hint\]/, 'dkErrJi へ 渡す（下の 行）'],
  ['js/kyuryo.js', /var m = String\(\(err && err\.message\)/, 'hnPdfWake・明細の 紙（dkErrJi へ）'],
  ['js/kyuryo.js', /var jikangire = /, '判定だけ'],
  ['js/kyuryo.js', /^\s*return m;$/, 'yakuMap の m（字でない）'],
  ['js/kyuryo.js', /YAKU_NAOSHI_WAKE\[j\.reason\]/, '表の 日本語'],
  ['js/kyuryo.js', /見本の e\.message に 当たる/, '注'],
  [
    'js/job-sync.js',
    /SS_GIVEUP\.indexOf\(j\.reason\)/,
    '止まった側の 送りを 諦める 判定だけ（画面に 出さない・RSLOG-B）',
  ],
];
// kyuryo.html は 殻（中身は js/kyuryo.js＝上の walk で 見る）
const JIMUSHO = ['ryokinhyou.html', 'shukei.html', 'uriage.html', 'daikome-admin.html'];
function narabu() {
  const out = [];
  const walk = (d) => {
    for (const f of fs.readdirSync(path.join(ROOT, d))) {
      const p = d + '/' + f;
      const s = fs.statSync(path.join(ROOT, p));
      if (s.isDirectory()) walk(p);
      else if (/\.(js|html)$/.test(f)) out.push(p);
    }
  };
  walk('js');
  walk('index-src');
  return out.concat(JIMUSHO);
}

describe('ERRSTR ② 網：生の 誤り文を 画面へ 出す 形が 外す一覧 以外 0', () => {
  it('当たり 0', () => {
    const nokori = [];
    for (const f of narabu()) {
      const L = yomu(f).split('\n');
      L.forEach((l, i) => {
        if (!KATACHI.test(l)) return;
        if (/console\.|dlog\(/.test(l)) return;
        if (/dkErrJi/.test(L.slice(Math.max(0, i - 4), i + 5).join('\n'))) return;
        if (SOTO.some(([sf, re]) => sf === f && re.test(l))) return;
        nokori.push(f + ':' + (i + 1) + ' ' + l.trim().slice(0, 100));
      });
    }
    expect(nokori).toEqual([]);
  });
});

// ── ③ 門 ──
describe('ERRSTR ③ 門：js/dk-config.js に window.dkErrJi の 塊', () => {
  it('塊が 在る', () => {
    expect(yomu('js/dk-config.js')).toMatch(/g\.dkErrJi = dkErrJi;/);
  });
});

// ── ④ 表 ──
function dkErrJiWo() {
  const win = {};
  const sb = { window: win, console: { warn() {} } };
  vm.createContext(sb);
  vm.runInContext(yomu('js/dk-config.js'), sb);
  return win.dkErrJi;
}
describe('ERRSTR ④ dkErrJi の 表', () => {
  const f = dkErrJiWo();
  const KITEI = 'うまくいきませんでした。少し待ってもう一度押してください';
  const DENPA = 'つながりませんでした。電波を確かめて、もう一度押してください';
  const OFF = 'この会社は今止まっています。保存できません（管理者に連絡してください）';
  const HANI = '入れた数が 入れられる範囲を超えています。数を確かめて入れ直してください';
  const HYOU = [
    ['new row violates row-level security policy', KITEI],
    ['TypeError: Cannot read properties of undefined', KITEI],
    ['Failed to fetch', DENPA],
    [new Error('NetworkError when attempting to fetch resource.'), DENPA],
    ['Load failed', DENPA],
    ['料金表を 保存できませんでした', '料金表を 保存できませんでした'],
    ['dk_company_off / この会社は止まっています', OFF],
    [{ message: 'dk_company_off' }, OFF],
    [{ code: 'not_owner' }, 'この会社の持ち主でないため、できませんでした'],
    [{ reason: 'no_company' }, 'この会社が見つかりませんでした。ログインし直してください'],
    ['料金表を 保存できませんでした status=403', '料金表を 保存できませんでした status=403'],
    ['Wi-Fiのある所で開いてください', 'Wi-Fiのある所で開いてください'],
    ['pdf.js読込失敗', 'pdf.js読込失敗'],
    ['PDF.js が 読めません', 'PDF.js が 読めません'],
    ['OBD-II に つながりません', 'OBD-II に つながりません'],
    ['iPhone の Safari', 'iPhone の Safari'],
    ['', KITEI],
    [undefined, KITEI],
    [null, KITEI],
    [403, KITEI],
    [{}, KITEI],
    [
      { message: 'new row violates check constraint', hint: '日本語の 手がかり' },
      '日本語の 手がかり',
    ],
    ['duplicate key value violates unique constraint "x" Key (name)=(田中) already exists.', KITEI],
    ['invalid input syntax for type integer: "あ"', KITEI],
    [{ reason: 'business_too_short_x' }, KITEI],
    [{ code: '22003', message: 'numeric field overflow' }, HANI],
    [{ code: '22003', message: 'integer out of range', details: null, hint: null }, HANI],
  ];
  for (const [e, want] of HYOU) {
    it(JSON.stringify(e === undefined ? 'undefined' : e) + ' → ' + want, () => {
      expect(f(e)).toBe(want);
    });
  }
  it('kotoba を 渡すと 既定の 代わりに その 字', () => {
    expect(f('weird english error', 'もう一度押してください')).toBe('もう一度押してください');
  });
});

// ── ⑤ 道（ERRSTR2 定め v2 §4）：倉庫の 符号を 持って dkErrJi に 着く 2道を 実物の 字から 切り出して 通す ──
function kiridasu(f, name) {
  const src = yomu(f);
  const a = src.indexOf('function ' + name + '(');
  if (a < 0) throw new Error(name + ' が ' + f + ' に 無い');
  let d = 0;
  for (let i = src.indexOf('{', a); i < src.length; i++) {
    if (src[i] === '{') d++;
    else if (src[i] === '}' && --d === 0) return src.slice(a, i + 1);
  }
  throw new Error(name + ' の 終わりが 無い');
}
function michiWo(f, name) {
  const win = {};
  const sb = { window: win, console: { warn() {} }, COMPANY: { name: '試しの会社' }, deta: [] };
  sb.showErr = (m) => sb.deta.push(m);
  vm.createContext(sb);
  vm.runInContext(yomu('js/dk-config.js'), sb);
  vm.runInContext(kiridasu(f, name) + '; this.__f = ' + name + ';', sb);
  return sb;
}
const HANI5 = '入れた数が 入れられる範囲を超えています。数を確かめて入れ直してください';
const HONBUN = JSON.stringify({
  code: '22003',
  details: null,
  hint: null,
  message: 'numeric field overflow',
});
describe('ERRSTR ⑤ 道：倉庫の 22003 が 範囲の 字に なる', () => {
  it('saveErr（0200.js）400＋22003 → 前置き＋範囲の 字（少し待って を 出さない）', async () => {
    const sb = michiWo('kyuryo-src/0200.js', 'saveErr');
    sb.__f('手当・控除を 保存できませんでした。', {
      status: 400,
      text: () => Promise.resolve(HONBUN),
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(sb.deta).toEqual(['手当・控除を 保存できませんでした。 ' + HANI5]);
  });
  it('saveErr 401 は 今の 会社名の 字の まま', () => {
    const sb = michiWo('kyuryo-src/0200.js', 'saveErr');
    sb.__f('X。', { status: 401, text: () => Promise.resolve(HONBUN) });
    expect(sb.deta).toEqual(['X。 試しの会社 には書き込めません。']);
  });
  it('empErrJi（4600.js）400＋22003 → 保存できませんでした。＋範囲の 字', () => {
    const sb = michiWo('kyuryo-src/4600.js', 'empErrJi');
    expect(sb.__f({ status: 400 }, HONBUN)).toBe('保存できませんでした。' + HANI5);
  });
  it('empErrJi 400 で 符号の 無い 英語は 今の 既定（少し待って）の まま', () => {
    const sb = michiWo('kyuryo-src/4600.js', 'empErrJi');
    expect(sb.__f({ status: 400 }, JSON.stringify({ message: 'some english error' }))).toBe(
      '保存できませんでした。少し待ってもう一度押してください'
    );
  });
});
