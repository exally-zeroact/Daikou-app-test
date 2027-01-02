// DENSHI1b/1d 入力の 電子決済の 欄（字①〜⑥・読む・送る中身）2026-12-19 紙 reports/daikome_denshi1b_v6.md・1d_v6.md
//   期待値は 手で 書いた（式から 作らない）
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

globalThis.window = globalThis;
require('../../js/jippi-hozon.js');
const J = globalThis.JippiHozon;
globalThis.KaneHi = require('../../js/kane-hi.js');

const ROOT = path.resolve(__dirname, '..', '..');
const src = fs.readFileSync(path.join(ROOT, 'nyuryoku.html'), 'utf8').replace(/\r\n/g, '\n');
function kiru(na) {
  const a = src.indexOf('function ' + na + '(');
  const b = src.indexOf('\n        }\n', a);
  expect(a).toBeGreaterThan(0);
  return src.slice(a, b + 11);
}
// teHantei・teRan・teKoe＝手入力の 額が 在る 車（2027-01-02 M1c-c）。ここは 手の 行が 無い 車＝今の 字の まま
const SRC = [
  'seikyuBuhin',
  'shaHantei',
  'denshiZenIds',
  'shaDenshiUtta',
  'denshiKoe',
  'koeJi',
  'teHantei',
  'teRan',
  'teKoe',
  'denshiMi',
]
  .map(kiru)
  .join('\n');
// 画面の 大域を 引数で 渡して denshiMi を 作る
function tsukuru(g) {
  // eslint-disable-next-line no-new-func
  const f = new Function(
    'DENSHI_SEN',
    'DENSHI_OCHI',
    'DENSHI_OCHI_NG',
    'RAW',
    'EDITS',
    'JippiHozon',
    'GYO_SEIKYU',
    'TEBIKI',
    'GYO_SEIKYU_NG',
    'TE_NG',
    'SEIKYU_YOMENAI',
    SRC + '\nreturn denshiMi;'
  );
  return f(
    g.sen === undefined ? 'aru' : g.sen,
    g.ochi || {},
    !!g.ochiNg,
    {
      zen: g.zen || [
        { shift_id: 'a1', device_id: 'A' },
        { shift_id: 'a2', device_id: 'A' },
      ],
    },
    g.edits || {},
    J,
    g.gyoSeikyu || {},
    g.te ? { A: g.te } : {},
    false,
    {},
    !!g.seikyuYomenai
  );
}
// 車 A の その日（2回・売上 20000）
const SH = { device_id: 'A', ids: ['a1', 'a2'], fare_total_yen: 20000, dame: false };
// 手の 行＝請求書を n円 と 打った 車日（窓の 形・2027-01-02 B9）
const teS = (n) => ({ seikyu_hi_yen: n, seikyu_jun: 'gaku', seikyu_ato: 0, seikyu_ban: 7 });
const ed = (o) => Object.assign({ denshi_yen: 0, denshi_uchi_yen: null, seikyu_yen: null }, o);

describe('読む・打ったか', () => {
  it('yomuDenshi：空＝null・0 と 整数は そのまま・変な 字は null', () => {
    expect(J.yomuDenshi('')).toBe(null);
    expect(J.yomuDenshi('0')).toBe(0);
    expect(J.yomuDenshi('3500')).toBe(3500);
    for (const s of ['-5', '1.5', 'abc']) expect(J.yomuDenshi(s), s).toBe(null);
  });
  it('denshiUtta：0 以上の 整数だけ 打った（0 も）', () => {
    expect(J.denshiUtta({ denshi_uchi_yen: 0 })).toBe(true);
    expect(J.denshiUtta({ denshi_uchi_yen: 1200 })).toBe(true);
    expect(J.denshiUtta({ denshi_uchi_yen: null })).toBe(false);
    expect(J.denshiUtta({})).toBe(false);
    expect(J.denshiUtta({ denshi_uchi_yen: -1 })).toBe(false);
    expect(J.denshiUtta({ denshi_uchi_yen: 1.5 })).toBe(false);
    expect(J.denshiUtta(null)).toBe(false);
  });
});

describe('送る 中身（saveJippi）', () => {
  const has = (b, k) => Object.prototype.hasOwnProperty.call(b, k);
  const okuru = async (cur, f, v) => {
    let b = null;
    globalThis.DKSession = {
      rest(s, p, o) {
        b = JSON.parse(o.body);
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) });
      },
    };
    const kaeri = await J.saveJippi({}, 's1', 'c1', cur, f, v);
    return { b, kaeri };
  };
  it('打った 時は denshi_uchi_yen だけ 送り・空は null・0 は 0', async () => {
    expect((await okuru({}, 'denshi_uchi_yen', '2500')).b.denshi_uchi_yen).toBe(2500);
    expect((await okuru({}, 'denshi_uchi_yen', '')).b.denshi_uchi_yen).toBe(null);
    expect((await okuru({}, 'denshi_uchi_yen', '0')).b.denshi_uchi_yen).toBe(0);
    const { b, kaeri } = await okuru(
      { shift_id: 's1', seikyu_yen: 9000, denshi_yen: 300 },
      'denshi_uchi_yen',
      '10'
    );
    // 2027-01-02 T1：打った 欄だけ
    expect(Object.keys(b).sort()).toEqual([
      'company_id',
      'denshi_uchi_yen',
      'shift_id',
      'updated_at',
    ]);
    expect(kaeri.denshi_yen, '★古い それ以外 が 消えた★').toBe(300);
    expect(kaeri.seikyu_yen).toBe(9000);
  });
  it('他の 欄の 保存では denshi_uchi_yen を 送らない（列が 無い 線・古い 写しで 戻さない）', async () => {
    for (const f of ['toll', 'bridge', 'other', 'denshi_yen', 'kind_x']) {
      const { b } = await okuru({ shift_id: 's1', denshi_uchi_yen: 4000 }, f, '100');
      expect(has(b, 'denshi_uchi_yen'), f).toBe(false);
    }
  });
});

describe('欄の 字（denshiMi）', () => {
  it('無い 線＝null（今の 2欄）', () => {
    expect(tsukuru({ sen: 'nai' })(SH, ['a1'], ed({}), 3000)).toBe(null);
  });
  it('読めない 線＝disabled・赤', () => {
    const r = tsukuru({ sen: 'yomenai' })(SH, ['a1'], ed({}), 3000);
    expect(r).toEqual({
      ph: '',
      aka: true,
      dis: true,
      hint: '電子決済を読めません。開き直してください',
    });
  });
  it('① 空に 戻せなかった 印（同じ 車の 別の 回でも）＝赤', () => {
    const r = tsukuru({ ochi: { a2: true } })(SH, ['a1'], ed({}), 3000);
    expect(r.aka).toBe(true);
    expect(r.hint).toBe('メーターの額が変わりました。電子決済を入れ直してください');
    expect(tsukuru({ ochiNg: true })(SH, ['a1'], ed({}), 3000).aka).toBe(true);
  });
  it('②＋⑥ 空に 戻した 額を 前に・空は メーターの 額を ph に', () => {
    const E = { a1: ed({ denshi_uchi_kieta: 1500 }), a2: ed({}) };
    const r = tsukuru({ edits: E })(SH, ['a1', 'a2'], E.a1, 3000);
    expect(r.ph).toBe('3000');
    expect(r.aka).toBeUndefined();
    expect(r.hint).toBe('メーターの額が変わったので、入れた額（1,500円）を消しました');
  });
  it('⑥ Y＞0＝それ以外を 含めない・別に 足す', () => {
    const E = { a1: ed({ denshi_yen: 700 }), a2: ed({}) };
    const r = tsukuru({ edits: E })(SH, ['a1', 'a2'], E.a1, 3000);
    expect(r.hint).toBe('前に入れた電子決済700円は別に足します（ここには入れない）');
  });
  it('③ 打った（X 在る・Y＞0）', () => {
    const E = { a1: ed({ denshi_uchi_yen: 2500, denshi_yen: 700 }), a2: ed({}) };
    const r = tsukuru({ edits: E })(SH, ['a1'], E.a1, 3000);
    expect(r.ph).toBe('');
    expect(r.hint).toBe(
      'メーター 3,000円。前に入れた電子決済700円は別に足します（ここには入れない）'
    );
  });
  it('③ 打った（X 読めない）', () => {
    const E = { a1: ed({ denshi_uchi_yen: 0 }) };
    expect(tsukuru({ edits: E })(SH, ['a1'], E.a1, null).hint).toBe('メーターの額を読めません');
  });
  it('③ 越え＝打った 額＋請求書（打った 物）＞売上 で 知らせ（止めない）', () => {
    const E = { a1: ed({ denshi_uchi_yen: 15000 }), a2: ed({}) };
    const r = tsukuru({ edits: E, te: teS(6000) })(SH, ['a1'], E.a1, 3000);
    expect(r.hint).toBe('メーター 3,000円。売上（20,000円）より多くなっています');
    expect(r.aka).toBeUndefined();
    // ちょうど 売上＝越えない
    const E2 = { a1: ed({ denshi_uchi_yen: 14000 }), a2: ed({}) };
    expect(tsukuru({ edits: E2, te: teS(6000) })(SH, ['a1'], E2.a1, 3000).hint).not.toContain(
      'より多く'
    );
  });
  it('③ 越え＝請求書が 打たれて いなければ メーターの 請求書（GYO_SEIKYU）で 比べる', () => {
    const E = { a1: ed({ denshi_uchi_yen: 15000 }), a2: ed({}) };
    const g = { edits: E, gyoSeikyu: { a1: 3000, a2: 2001 } };
    expect(tsukuru(g)(SH, ['a1'], E.a1, 3000).hint).toContain(
      '売上（20,000円）より多くなっています'
    );
    g.gyoSeikyu = { a1: 3000, a2: 2000 };
    expect(tsukuru(g)(SH, ['a1'], E.a1, 3000).hint).not.toContain('より多く');
  });
  it('③ 売上を 読めない 日＝比べられない 知らせ', () => {
    const E = { a1: ed({ denshi_uchi_yen: 100 }) };
    const r = tsukuru({ edits: E })(Object.assign({}, SH, { dame: true }), ['a1'], E.a1, 3000);
    expect(r.hint).toBe('メーター 3,000円。売上を読めないので、確かめられません');
  });
  it('④ 別の 回に 打った＝ph 0', () => {
    const E = { a1: ed({ denshi_uchi_yen: 2500 }), a2: ed({}) };
    expect(tsukuru({ edits: E })(SH, ['a2'], E.a2, 3000)).toEqual({
      ph: '0',
      hint: '別の回に入れた額だけで計算します（空の回は0円）',
    });
  });
  it('⑤ X 読めない・空＝赤だが 閉じない（dis なし）', () => {
    const E = { a1: ed({ denshi_yen: 400 }), a2: ed({}) };
    const r = tsukuru({ edits: E })(SH, ['a1', 'a2'], E.a1, null);
    expect(r.aka).toBe(true);
    expect(r.dis).toBeUndefined();
    expect(r.hint).toBe(
      'メーターの電子決済を読めません。額を入れてください。前に入れた電子決済400円は別に足します（ここには入れない）'
    );
  });
});

describe('線を 分ける（在る 線＝1欄・無い 線＝今の 2欄＝denshi-meter-jimusho.test.js）', () => {
  it('在る 線（読めない 線も）の メーターの 車だけ data-f=denshi_uchi_yen の 1欄', () => {
    const a = src.indexOf('function jippiHtml(');
    const naka = src.slice(a, src.indexOf('\n        }\n', a));
    const i1 = naka.indexOf('if (mi && mi.denshi) {');
    const i2 = naka.indexOf('data-f="denshi_uchi_yen"');
    const i3 = naka.indexOf('} else {');
    const i4 = naka.indexOf('h += denshiMeterRowHtml(mi);');
    expect(i1).toBeGreaterThan(0);
    expect(i2).toBeGreaterThan(i1);
    expect(i3).toBeGreaterThan(i2);
    expect(i4).toBeGreaterThan(i3);
  });
});
