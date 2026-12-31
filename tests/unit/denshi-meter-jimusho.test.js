// B 事務所（メーターの 電子決済）2026-12-15 司さん ア
//   電子決済＝メーター分（業務の denshi_meter_yen・いつも 足す）＋手入力分（車＞日＞月 の 優先は 手入力だけ）
//   現金＝売上−請求書−電子決済。読めない メーター分（字・負・売上 越え）⇒ 止める／null⇒0円
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const ROOT = path.resolve(__dirname, '..', '..');
const yomu = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
function kansuu(src, na, mae) {
  const a = src.indexOf('function ' + na + '(');
  const b = src.indexOf('\n        }\n', a);
  expect(a).toBeGreaterThan(0);
  // eslint-disable-next-line no-new-func
  return new Function((mae || '') + src.slice(a, b + 11) + '\nreturn ' + na + ';')();
}
const sk = yomu('shukei.html');
// 2026-12-20 U2a＝お金の 日ごとは js/kane-hi.js（本体は 元の まま 切り出した）
const K = require(path.join(ROOT, 'js', 'kane-hi.js'));
const ny = yomu('nyuryoku.html');
const { jippiJi } = require('../helpers/jippi-wake.js');
const dateOf = (t) => String(t).slice(0, 10);
const zen = () => true;
const gyo = (hi, fare, meter, ex) => ({
  shift_id: 's' + hi + fare,
  started_at: hi + 'T20:00:00+09:00',
  fare_total_yen: fare,
  denshi_meter_yen: meter,
  excluded: ex || false,
});

describe('meterHiTsukuru（日ごとの メーター分）', () => {
  const f = K.meterHiTsukuru;
  it('日ごとに 足す・null と 無い 列は 0円・除いた 業務は 数えない', () => {
    const r = f(
      [
        gyo('2026-03-01', 20000, 3000),
        gyo('2026-03-01', 10000, 2000),
        gyo('2026-03-02', 9000, null),
        { shift_id: 'x', started_at: '2026-03-03T20:00:00+09:00', fare_total_yen: 5000 },
        gyo('2026-03-04', 9000, 9000, true),
        gyo('2026-03-05', 9000, 0),
      ],
      dateOf,
      zen
    );
    expect(r).toEqual({ hi: { '2026-03-01': 5000 }, dame: '' });
  });
  it('字・負・小数・売上 越え ⇒ dame（日を 書く）', () => {
    for (const v of ['500', -1, 10.5, 9001, NaN]) {
      const r = f([gyo('2026-03-07', 9000, v)], dateOf, zen);
      expect(r.dame).toBe('メーターの 電子決済が 読めません（3月7日の 業務）');
      expect(r.hi).toEqual({});
    }
    // 売上と 同じ 額は 読める
    expect(f([gyo('2026-03-07', 9000, 9000)], dateOf, zen).dame).toBe('');
  });
  it('その 年の 期間で ない 日は 見ない（止めも しない）', () => {
    const r = f([gyo('2025-12-30', 9000, -5)], dateOf, (d) => d >= '2026-01-01');
    expect(r).toEqual({ hi: {}, dame: '' });
  });
});

describe('denshiPaysTsukuru（手入力の 優先に メーター分を 巻き込まない）', () => {
  const f = K.denshiPaysTsukuru;
  const o = (x) =>
    Object.assign(
      {
        kuruma: {},
        hiDe: {},
        pp: {},
        meter: {},
        tsukiNoHi: (d) => (d.slice(0, 4) === '2026' ? Number(d.slice(5, 7)) : 0),
        tsukiKagi: (d) => d.slice(0, 7),
        kikanStart: (km) => '2026-' + ('0' + km).slice(-2) + '-01',
        year: 2026,
      },
      x
    );
  const wa = (pays, kagi) =>
    pays.filter((p) => p.pay_date.slice(0, 7) === kagi).reduce((a, p) => a + p.denshi_yen, 0);
  it('車ごとが 在る 月＝車ごとだけ＋メーター分', () => {
    const p = f(
      o({
        kuruma: { '2026-03-01': 2000 },
        hiDe: { '2026-03-02': 500 },
        pp: { '2026-03': 9999 },
        meter: { '2026-03-01': 5000, '2026-03-05': 300 },
      })
    );
    expect(wa(p, '2026-03')).toBe(7300);
    expect(p.filter((x) => x.meter === true).map((x) => x.denshi_yen)).toEqual([5000, 300]);
  });
  it('メーター分だけの 月でも 月ごとの 手入力は 消えない', () => {
    const p = f(o({ pp: { '2026-04': 7000 }, meter: { '2026-04-03': 1000 } }));
    expect(wa(p, '2026-04')).toBe(8000);
  });
  it('日ごとが 在る 月＝日ごと（月ごとは 使わない）＋メーター分', () => {
    const p = f(
      o({
        hiDe: { '2026-05-02': 1500 },
        pp: { '2026-05': 9999 },
        meter: { '2026-05-02': 2500 },
      })
    );
    expect(wa(p, '2026-05')).toBe(4000);
  });
  it('期間の 外の 日の メーター分は 足さない', () => {
    const p = f(o({ meter: { '2025-12-31': 1000 } }));
    expect(p).toEqual([]);
  });
});

describe('日の 表（KaneHi.uriageHi）＝売上 30000・請求書 8000・メーター 5000・手入力 2000', () => {
  it('電子 7000・現金 15000', () => {
    const pays = [{ pay_date: '2026-03-01', invoice_yen: 8000, denshi_yen: 0 }].concat(
      K.denshiPaysTsukuru({
        kuruma: { '2026-03-01': 2000 },
        hiDe: {},
        pp: {},
        meter: { '2026-03-01': 5000 },
        tsukiNoHi: () => 3,
        tsukiKagi: (d) => d.slice(0, 7),
        kikanStart: () => '2026-03-01',
        year: 2026,
      })
    );
    const hi = K.uriageHi({
      pays,
      kikanDates: ['2026-03-01', '2026-03-02'],
      byDate: { '2026-03-01': { car1: { sales: 30000, expense: 0 } } },
      genkinDame: false,
    });
    expect(hi[1]).toEqual({ uriage: 30000, keihi: 0, seikyu: 8000, denshi: 7000, genkin: 15000 });
  });
  it('現金が マイナスでも 0に しない', () => {
    const hi = K.uriageHi({
      pays: [{ pay_date: '2026-03-01', invoice_yen: 0, denshi_yen: 5000, meter: true }],
      kikanDates: ['2026-03-01'],
      byDate: { '2026-03-01': { car1: { sales: 3000, expense: 0 } } },
      genkinDame: false,
    });
    expect(hi[1].genkin).toBe(-2000);
  });
});

describe('電子決済の 表の 分け（denshiWake）', () => {
  it('メーターと 手入力を 分ける', () => {
    const f = kansuu(sk, 'denshiWake');
    expect(
      f(
        [
          { pay_date: '2026-03-01', invoice_yen: 8000, denshi_yen: 0 },
          { pay_date: '2026-03-01', denshi_yen: 2000 },
          { pay_date: '2026-03-01', denshi_yen: 5000, meter: true },
          { pay_date: '2026-03-09', denshi_yen: 300, meter: true },
        ],
        (d) => d.slice(0, 7)
      )
    ).toEqual({ '2026-03': { meter: 5300, te: 2000 } });
  });
});

describe('止めと 読みの 形（shukei・nyuryoku）', () => {
  it('業務の 読みに 列を 足す（1回の 読み）', () => {
    expect(sk).toContain('actual_total_m,excluded,denshi_meter_yen');
    expect(ny).toContain('total_distance_m,excluded,denshi_meter_yen&company_id=eq.');
  });
  it('読めない メーター分は 年を 止め、訳に 日を 出す', () => {
    // DENSHI1（12-19）：打った 車日は 飛ばす＝4つ目の 引数
    // U2a（12-20）：本体は js/kane-hi.js＝recalc は KaneHi.* を 直に 呼ぶ（包みを 残さない）
    expect(sk).toMatch(
      /METER = KaneHi\.meterHiTsukuru\(\s*RAW\.shifts,\s*PayrollDaily\.dateOf,\s*tsukiNoHi,\s*function \(s, d\) \{/
    );
    expect(sk).toContain('!!METER.dame');
    // 訳の 字＝関数を 動かして 返る 字で 見る（2027-01-01 J9e4c・前は 源の 字を 縛って いた）
    const meter = K.meterHiTsukuru([gyo('2026-03-07', 9000, 9001)], dateOf, zen).dame;
    expect(jippiJi({ meter })).toEqual({
      err: 'メーターの 電子決済が 読めません（3月7日の 業務）。入力で その 日の 車の 電子決済を 打ってください。それまで 月次の 売上・給料・紙は 出しません。',
      kami: 'メーターの 電子決済が 読めません（3月7日の 業務）。紙は 出せません',
      hyou: 'メーターの 電子決済が 読めません（3月7日の 業務）',
    });
  });
});

describe('入力の 電子決済の 欄の 横（meterDenshiYen）', () => {
  const f = kansuu(ny, 'meterDenshiYen');
  const runs = [gyo('2026-03-01', 20000, 3000), gyo('2026-03-01', 10000, null)];
  it('その 欄の 業務の 分だけ・null は 0円', () => {
    expect(f(runs, [runs[0].shift_id, runs[1].shift_id])).toBe(3000);
    expect(f(runs, [runs[1].shift_id])).toBe(0);
  });
  it('読めない 値は null（0円と 出さない）・除いた 業務は 数えない', () => {
    const bad = [gyo('2026-03-01', 1000, 2000)];
    expect(f(bad, [bad[0].shift_id])).toBe(null);
    const ex = [gyo('2026-03-01', 1000, 500, true)];
    expect(f(ex, [ex[0].shift_id])).toBe(0);
  });
  it('字の 見本', () => {
    const h = kansuu(ny, 'denshiMeterHintHtml');
    expect(h({ denshiMeter: 5000 })).toContain(
      'メーターの 分は 入れない（上の 行に 自動で 入っています）'
    );
    expect(h(null)).toBe('');
    expect(h({})).toBe('');
  });
  // 2026-12-18 PAYPAY-DISP 司さん「PayPayで清算おしたのにこっちに反映されてない」
  it('電子決済（メーター）の 行＝額を 見せるだけ・保存しない（data-f 無し）・読めない 時は 0円と 出さない', () => {
    const r = kansuu(ny, 'denshiMeterRowHtml');
    const h = r({ denshiMeter: 4800 });
    expect(h).toContain('電子決済（メーター）');
    expect(h).toMatch(/fmeter">4,800<\/div><span class="en">円<\/span>/);
    expect(h).not.toContain('data-f=');
    expect(h).not.toContain('<input');
    const ng = r({ denshiMeter: null });
    expect(ng).toContain('読めません');
    expect(ng).not.toMatch(/>0</);
    expect(r(null)).toBe('');
    expect(r({})).toBe('');
    expect(r({ denshiMeter: 0 })).toMatch(/fmeter">0<\/div>/);
  });
  it('メーターの 車は 打つ 欄を「電子決済（それ以外）」・手で 入れた 日の 車は「電子決済」のまま', () => {
    expect(ny).toContain('h += denshiMeterRowHtml(mi);');
    expect(ny).toContain(
      "(mi && mi.denshiMeter !== undefined ? '電子決済（それ以外）' : '電子決済')"
    );
  });
});
