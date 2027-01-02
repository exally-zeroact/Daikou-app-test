// 月次集計・売上表・給料の画面の字と見た目 2027-01-02 WORDS-4 組B（画面の関数をそのまま動かす・期待値は手で書いた）
import { describe, it, expect } from 'vitest';
const fs = require('node:fs');
const path = require('node:path');
const PayrollPeriod = require('../../js/payroll-period.js');

const yomu = (f) =>
  fs.readFileSync(path.resolve(__dirname, '..', '..', f), 'utf8').replace(/\r\n/g, '\n');
const KY = yomu('js/kyuryo.js');
const SK = yomu('shukei.html');
const UR = yomu('uriage.html');
// 関数1つを字で取る（終わり＝同じ字下げの「}」）
function toru(src, na) {
  const m = new RegExp('\\n( *)function ' + na + '\\(').exec(src);
  expect(m, na + ' が無い').toBeTruthy();
  const owari = src.indexOf('\n' + m[1] + '}\n', m.index);
  return src.slice(m.index, owari + m[1].length + 3);
}
// 関数の束を、足りない物（kankyou）を渡して動かす
function ugokasu(src, nas, kankyou, kaesu) {
  const k = Object.keys(kankyou);
  return new Function(
    ...k,
    nas.map((n) => toru(src, n)).join('\n') + '\nreturn ' + (kaesu || nas[nas.length - 1]) + ';'
  )(...k.map((x) => kankyou[x]));
}
const esc = (x) => String(x);
const ji = (h) => h.replace(/<[^>]*>/g, '');
const hako = (ids) => {
  const o = {};
  ids.forEach((i) => {
    o[i] = { value: '', textContent: '', innerHTML: '', style: {}, querySelectorAll: () => [] };
  });
  return o;
};

describe('明細の1人の画面：空のますは「—」', () => {
  const nashi = (v) => (v === null ? '' : String(v));
  const html = (cells) =>
    ugokasu(KY, ['msGyou', 'msHi', 'yen', 'hrs', 'mdw', 'msHako'], {
      esc,
      WD: ['日', '月', '火', '水', '木', '金', '土'],
      SLIP_F: {
        pay: (c) => nashi(c.pay),
        hours: (c) => nashi(c.hours),
        pool: (c) => nashi(c.poolHours),
        car: (c, i) => nashi(c.carSales[i]),
      },
      showCarSalesNow: () => true,
      PayrollDaily: { haraiGaku: (x) => x },
      payByFloor: () => false,
      yoruNashi: () => false,
      adjGyou: () => '',
      PERIOD: { rangeLabel: '8/1 〜 8/2' },
      PDF_OSHI: {},
    })({ employee_id: 't', kasegi: 0, totalPay: 0, totalHours: 9, cells }, 0, [
      { i: 0, car: { label: '1号車' } },
      { i: 1, car: { label: '3号車' } },
    ]);
  const gyou = (h) =>
    h
      .split(/<div class="ms-hi(?= |")/)
      .slice(2)
      .map((g) =>
        g
          .slice(g.indexOf('<span'))
          .replace(/<i>.*?<\/i>/g, '')
          .split('</span>')
          .map(ji)
          .slice(0, 6)
      );
  const h = html([
    { date: '2026-08-01', pay: 0, hours: 9, poolHours: 16, carSales: [9800, null] },
    { date: '2026-08-02', pay: null, hours: null, poolHours: null, carSales: [null, null] },
  ]);
  it('働いた日の0は0のまま・無い物は—・合計の行も', () => {
    expect(gyou(h)).toEqual([
      ['8/1(土)', '0', '9', '16', '9800', '—'],
      ['8/2(日)', '—', '—', '—', '—', '—'],
      ['合計', '0', '9.00', '16.00', '9,800', '—'],
    ]);
  });
  it('狭い幅で消す印（ms-kara）は空のますにだけ付く', () => {
    expect((h.match(/ms-car ms-kara/g) || []).length).toBe(4);
  });
});

describe('「履歴 N」の釦は0件の時だけ出さない', () => {
  it('人：0件＝無し・開いていたら閉じる／1件＝在る／読めない＝在る', () => {
    const HIRAKU = { a: true, b: true };
    const RAW = { rireki: [{ employee_id: 'b' }] };
    const f = ugokasu(
      KY,
      ['rirekiNoHito', 'rirekiAru', 'rirekiHiraita'],
      { RAW, RIREKI_HIRAKU: HIRAKU },
      '{ aru: rirekiAru, hiraita: rirekiHiraita }'
    );
    expect([f.aru('a'), f.hiraita('a'), HIRAKU.a]).toEqual([false, false, false]);
    expect([f.aru('b'), f.hiraita('b')]).toEqual([true, true]);
    RAW.rireki = null;
    expect(f.aru('a')).toBe(true);
  });
  it('人の欄の釦と一覧は上の決まりを通る', () => {
    expect(KY).toMatch(/\(rirekiAru\(e\.employee_id\)\s*\? ' <button[^\n]*data-rireki="' \+/);
    expect(KY.match(/data-rireki="' \+/g)).toHaveLength(1);
    expect(KY.match(/rirekiHiraita\(e\.employee_id\) \? rirekiNoGyou/g)).toHaveLength(2);
  });
  it('役割：甲1件は在る・乙0件は無い（開いた印も消す）／読めない＝「履歴 ?」', () => {
    const el = hako(['roleBody']);
    const RAW = { yakuRireki: [{ yaku: '甲' }] };
    const HIRAKU = { 甲: false, 乙: true };
    const roles = { 甲: { rate: 0.3, floor: 1 }, 乙: { rate: 0.2, floor: 1 } };
    const f = ugokasu(KY, ['yakuRirekiNo', 'renderRoles'], {
      RAW,
      esc,
      SET: {},
      SET_YONDA: true,
      PayrollDaily: { normSettings: () => ({ roles }) },
      yakuNoHiAtai: () => null,
      yakuHi: () => '',
      yakuMotoNo: (r) => r,
      yakuHiNoChui: () => '',
      YAKU_RIREKI_HIRAKU: HIRAKU,
      yakuRirekiNoGyou: () => '<tr>開いた</tr>',
      yakuKimariYomenai: () => false,
      yakuNokoriNo: () => [],
      yakuRirekiNoBotan: () => {},
      $: (i) => el[i],
      document: { querySelectorAll: () => [] },
    });
    const kazu = () => el.roleBody.innerHTML.match(/data-yrk="[^"]*">[^<]*/g);
    f();
    expect(kazu()).toEqual(['data-yrk="甲">履歴 1']);
    expect(el.roleBody.innerHTML).not.toContain('開いた');
    expect(HIRAKU.乙).toBe(false);
    RAW.yakuRireki = null;
    f();
    expect(kazu()).toEqual(['data-yrk="甲">履歴 ?', 'data-yrk="乙">履歴 ?']);
  });
  it('締め日：0件＝隠して閉じる／1件・読めない＝出す', () => {
    const el = hako(['pHi', 'pRirekiBtn', 'pHiChui', 'pRireki']);
    const RAW = { shimeRireki: [{ rireki_id: 'r', from_date: '2026-10-05', value: {} }] };
    const k = { RAW, esc, shimeHi: () => '', shimeNoNa: () => '', $: (i) => el[i] };
    const f = new Function(
      ...Object.keys(k),
      'var SHIME_RIREKI_HIRAKU = true;' +
        toru(KY, 'hiSura') +
        toru(KY, 'renderShimeRireki') +
        'return function () { renderShimeRireki(); return SHIME_RIREKI_HIRAKU; };'
    )(...Object.values(k));
    expect(f()).toBe(true);
    expect([el.pRirekiBtn.style.display, el.pRirekiBtn.textContent]).toEqual(['', '履歴 1']);
    expect(el.pHiChui.textContent).toBe('2026/10/5より前の分が変わります');
    RAW.shimeRireki = null;
    f();
    expect([el.pRirekiBtn.style.display, el.pRirekiBtn.textContent]).toEqual(['', '履歴 ?']);
    RAW.shimeRireki = [];
    expect(f()).toBe(false);
    expect([el.pRirekiBtn.style.display, el.pRireki.style.display]).toEqual(['none', 'none']);
  });
});

describe('日付の頭の0', () => {
  it('給料の画面', () => {
    const f = ugokasu(KY, ['hiSura'], {});
    expect(['2026-12-05', '2026-01-10', '2026-10-31T00:00:00'].map((x) => f(x))).toEqual([
      '2026/12/5',
      '2026/1/10',
      '2026/10/31',
    ]);
  });
  it('月次集計の日', () => {
    expect(ugokasu(SK, ['hiNoJi'], { kHi: () => null })('2026-12-05')).toBe('5日');
    expect(ugokasu(SK, ['hiNoJi'], { kHi: () => 20 })('2026-12-05')).toBe('12/5');
  });
});

describe('何月分にするかが空：すぐ下に重ねて出さない', () => {
  const dasu = (shimeHi) => {
    const el = hako(['pMode', 'pMsg', 'pSetsumei', 'pNazukeRow', 'pShimeHi', 'pNazuke']);
    el.pMode.value = 'tsuki1';
    el.pShimeHi.value = shimeHi;
    ugokasu(KY, ['shimeKataYomu', 'kikanDashiwake'], {
      $: (i) => el[i],
      PayrollPeriod,
      nijuhachiShime: (k) => k,
      SET: {},
    })();
    return [el.pNazukeRow.style.display, el.pSetsumei.textContent];
  };
  it('20日締め＝欄だけ', () => expect(dasu('20')).toEqual(['', '']));
  it('締め日が空・おかしい＝訳は今まで通り', () => {
    expect(dasu('')).toEqual(['none', '給料の締め日を入れてください']);
    expect(dasu('45')[1]).not.toBe('');
  });
});

describe('同じ物は同じ字', () => {
  it('月次集計：駐車場代は回数・経費は会社が付けた名前を並べる（司さん 10-20）', () => {
    const c = toru(SK, 'renderChusha');
    expect(c).toContain('<th>回数</th>');
    expect(c).not.toMatch(/件数|'件/);
    expect(SK).toContain('{ k: keihiNoNa(), v: m.expense }');
  });
  it('売上表：経費を入れる所の字は1つ・3つ目の売上は月次集計と同じ大きさ', () => {
    expect(UR).toContain('<span>経費を入れる</span>');
    expect(UR).toContain("openText: '経費を入れる ▼'");
    expect(UR).toContain("['売上', g.big + ' 円', ' g-kei']");
    expect(UR).toMatch(/\.g-gyou\.g-kei b \{\n\s*font-size: 18px;/);
  });
  it('青は 0a5fd0（グラフの色だけ残す）・月次集計の — は普通の字の色', () => {
    expect(SK.match(/#007aff/gi)).toEqual(['#007aff']);
    expect(SK).toMatch(/\.g-iro0 \{\n\s*background: #007aff;/);
    expect(UR).not.toMatch(/#007aff/i);
    expect(SK).not.toMatch(/class="zero"/);
  });
});
