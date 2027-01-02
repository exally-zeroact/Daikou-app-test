'use strict';
// ============================================================
// ★★回数・距離の 紙＝「迎え・戻り」札を 消す・年間の 合計を 毎月 出す★★ 2026-12-20（司さん U1）
//   ①札は 回数・実車・総走行 の 3つ（迎え・戻りの 札も 表の 列も 無い・12-21）
//   ②年間の 合計の 表（その 年の 1月〜 その 月）・読めない＝「記録を読めないので出せません」（0 に しない）
//   ③数え方は 月次集計と 同じ 1か所（js/kyori-nen.js）＝1〜3月の 和＝3月までの 年間の 数
//     12月の 紙の 年間＝月次集計の 年ごとの 合計（同じ 関数・同じ 年の 期間）
//   ④手入力は 同じ 車・同じ 日の メーターが 在れば 足さない・直した 回数距離を 使う・使わない 印は 数えない
// ============================================================
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const { parseHTML } = require('./_kami-dom.js');
global.document = {
  createElement() {
    const el = { className: '', _html: '' };
    Object.defineProperty(el, 'innerHTML', {
      get() {
        return el._html;
      },
      set(v) {
        el._html = String(v);
        Object.assign(el, parseHTML(el._html));
      },
    });
    return el;
  },
};
const K = require('../../js/kami-kumu.js');
global.KamiKumu = K;
const H = require('../../js/kami-hyou.js');
const PD = require('../../js/payroll-daily.js');
const UA = require('../../js/uriage-agg.js');
global.PayrollDaily = PD;
global.UriageAgg = UA;
const KN = require('../../js/kyori-nen.js');
const PP = require('../../js/payroll-period.js');
const KK = PP.KaishaKikan || global.KaishaKikan;

const KAISHA = { name: 'ZERO代行', year: 2026, month: 3, kinds: [], denshi: false };
const D = {
  cars: [{ name: '4987', kaisuu: 10, jissha: 50, sou: 120 }],
  hi: { 1: { kaisuu: 10, jissha: 50, sou: 120 } },
  kaisuu: 10,
  jissha: 50,
  sou: 120,
};
function html(d) {
  return H.soukouTsuki(KAISHA, d)
    .map((p) => p.el._html)
    .join('');
}
function bigOf(s) {
  const m = s.match(/<div class="big">([\s\S]*?)<\/div><h2>/);
  return m ? m[1] : '';
}

describe('①札は 3つ', () => {
  it('迎え・戻りの 札が 無い・総走行が 最後（色付き）', () => {
    const b = bigOf(html(D));
    expect(b).toContain('回数');
    expect(b).toContain('実車距離');
    expect(b).toContain('総走行距離');
    expect(b, '★迎え・戻りの 札が 残っています★').not.toContain('迎え・戻り');
    expect((b.match(/class="k"/g) || []).length).toBe(3);
  });
  it('車ごとの 表にも 迎え・戻りの 列は 無い（12-21 司さん）', () => {
    expect(html(D)).not.toContain('迎え・戻り');
  });
});

describe('②年間の 合計の 表', () => {
  it('数が 出る（1月〜3月）', () => {
    const s = html(
      Object.assign({}, D, {
        nen: { year: 2026, made: 3, kaisuu: 321, jissha: 1234.5, sou: 2345.6 },
      })
    );
    expect(s).toContain('2026年1月〜3月の合計');
    expect(s).toContain('321');
    expect(s).toContain('1,234.5');
    expect(s).toContain('2,345.6');
  });
  it('1月は「1月」だけ', () => {
    const s = html(
      Object.assign({}, D, { nen: { year: 2026, made: 1, kaisuu: 1, jissha: 1, sou: 1 } })
    );
    expect(s).toContain('2026年1月の合計');
  });
  it('読めない＝「記録を読めないので出せません」・0 を 出さない', () => {
    const s = html(Object.assign({}, D, { nen: { year: 2026, made: 3, dame: true } }));
    expect(s).toContain('記録を読めないので出せません');
    const i = s.indexOf('2026年1月〜3月の合計');
    const j = s.indexOf('<h2>', i);
    expect(s.slice(i, j)).not.toContain('<table');
    expect(s.slice(i, j)).not.toContain('class="big"');
  });
  // 2026-12-20 司さん＝年間の 合計は 上の 札と 同じ 形・並びは 年間 → その 月 → 日ごと → 車ごと（一番 下）
  it('年間の 合計は 札 3つ（表に しない）・並びは 年間→月→日ごと→車ごと', () => {
    const s = html(
      Object.assign({}, D, {
        nen: { year: 2026, made: 3, kaisuu: 321, jissha: 1234.5, sou: 2345.6 },
      })
    );
    const i = s.indexOf('2026年1月〜3月の合計');
    const j = s.indexOf('<h2>', i);
    const nen = s.slice(i, j);
    expect(nen).not.toContain('<table');
    expect((nen.match(/class="k"/g) || []).length).toBe(3);
    expect(nen).toContain('321');
    const tsuki = s.indexOf('<div class="big">', j);
    const hi = s.indexOf('前半');
    const kuruma = s.indexOf('<h2>車ごと</h2>');
    expect(i).toBeGreaterThan(-1);
    expect(i < j && j < tsuki && tsuki < hi && hi < kuruma).toBe(true);
    expect(s.slice(kuruma)).not.toContain('前半');
  });
  it('nen が 無い 呼び方は 何も 足さない', () => {
    expect(html(D)).not.toMatch(/月の合計<\/h2>/);
  });
});

// 作り物の 倉庫（20日締めの 会社・1〜3月＋前の 年の 12月・4月）
const SHIFTS = [
  // 前の 年 12/15＝前の 年の 12月の 期間（入らない）
  {
    shift_id: 'a',
    device_id: 'c1',
    started_at: '2025-12-15T20:00:00+09:00',
    trip_count: 9,
    actual_total_m: 9000,
    total_distance_m: 9000,
  },
  // 12/25＝2026年 1月の 期間（20日締め）
  {
    shift_id: 'b',
    device_id: 'c1',
    started_at: '2025-12-25T20:00:00+09:00',
    trip_count: 2,
    actual_total_m: 1000,
    total_distance_m: 3000,
  },
  {
    shift_id: 'c',
    device_id: 'c1',
    started_at: '2026-02-10T20:00:00+09:00',
    trip_count: 3,
    actual_total_m: 2000,
    total_distance_m: 4000,
  },
  // 使わない 印＝数えない
  {
    shift_id: 'x',
    device_id: 'c2',
    started_at: '2026-02-11T20:00:00+09:00',
    trip_count: 50,
    actual_total_m: 50000,
    total_distance_m: 50000,
    excluded: true,
  },
  {
    shift_id: 'd',
    device_id: 'c1',
    started_at: '2026-03-20T20:00:00+09:00',
    trip_count: 4,
    actual_total_m: 3000,
    total_distance_m: 5000,
  },
  // 3/21＝4月の 期間（3月までの 紙に 入らない）
  {
    shift_id: 'e',
    device_id: 'c1',
    started_at: '2026-03-21T20:00:00+09:00',
    trip_count: 7,
    actual_total_m: 7000,
    total_distance_m: 7000,
  },
];
const MANUAL = [
  // 同じ 車・同じ 日に メーター＝足さない
  {
    device_id: 'c1',
    work_date: '2026-02-10',
    trip_count: 100,
    actual_total_m: 100000,
    total_distance_m: 100000,
  },
  // 使わない 印の 日の 手入力＝足す
  {
    device_id: 'c2',
    work_date: '2026-02-11',
    trip_count: 1,
    actual_total_m: 500,
    total_distance_m: 800,
  },
];
// 直した 回数（c の 回数 3→5）
const EDITS = [{ shift_id: 'c', trip_count_naoshi: 5 }];
const HI = 20;
function nenNoHi(y, made) {
  return (d) => {
    const t = KK.tsukiOf(d, HI);
    return t && t.year === y && t.month <= made ? t.month : 0;
  };
}
function tsuki(y, m) {
  return (d) => {
    const t = KK.tsukiOf(d, HI);
    return t && t.year === y && t.month === m ? m : 0;
  };
}

describe('③④数え方（js/kyori-nen.js）', () => {
  it('3月までの 年間＝期待値', () => {
    const k = KN.tasu(KN.moto({ shifts: SHIFTS, manualDays: MANUAL }, nenNoHi(2026, 3)), EDITS);
    // b 2 + c 5（直し）+ d 4 + 手入力 1 ＝ 12 回
    expect(k.kaisuu).toBe(12);
    expect(k.jissha).toBe(1000 + 2000 + 3000 + 500);
    expect(k.sou).toBe(3000 + 4000 + 5000 + 800);
  });
  it('1〜3月の 月ごとの 和＝3月までの 年間', () => {
    const raw = { shifts: SHIFTS, manualDays: MANUAL };
    const nen = KN.tasu(KN.moto(raw, nenNoHi(2026, 3)), EDITS);
    const wa = { kaisuu: 0, jissha: 0, sou: 0 };
    [1, 2, 3].forEach((m) => {
      const t = KN.tasu(KN.moto(raw, tsuki(2026, m)), EDITS);
      wa.kaisuu += t.kaisuu;
      wa.jissha += t.jissha;
      wa.sou += t.sou;
    });
    expect(wa).toEqual(nen);
  });
  it('12月の 年間＝月次集計の 年の 合計（年の 期間 全部）', () => {
    const raw = { shifts: SHIFTS, manualDays: MANUAL };
    const nen = KN.tasu(KN.moto(raw, nenNoHi(2026, 12)), EDITS);
    const shukeiTsukiNoHi = (d) => {
      const t = KK.tsukiOf(d, HI);
      return t && t.year === 2026 ? t.month : 0;
    };
    expect(nen).toEqual(KN.tasu(KN.moto(raw, shukeiTsukiNoHi), EDITS));
    expect(nen.kaisuu).toBe(19); // 3月までの 12 ＋ 4月の 期間の e 7
  });
});

describe('同じ 関数を 通す（月次集計・売上表）', () => {
  const yomu = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
  it('月次集計は KyoriNen を 呼ぶ（中身を 2か所に 持たない）', () => {
    const s = yomu('shukei.html');
    expect(s).toContain('<script src="js/kyori-nen.js"></script>');
    expect(s).toContain('KyoriNen.moto(RAW, tsukiNoHi)');
    expect(s).toContain('KyoriNen.tasu(list, RAW.edits)');
    expect(s).not.toContain('UriageAgg.kazuOf(x, ed[x.shift_id]');
  });
  it('売上表は KyoriNen で 年間を 数え 紙に 渡す・sw の 先取りに 在る', () => {
    const s = yomu('uriage.html');
    expect(s).toContain('<script src="js/kyori-nen.js"></script>');
    expect(s).toContain('KyoriNen.moto(');
    expect(s).toContain('nen: NEN');
    expect(yomu('sw.js')).toContain("'/js/kyori-nen.js'");
  });
  it('年間の 合計は 行の 数で「読めません」に しない（直し・手入力が 2000行を 越えても 数える）', () => {
    const s = yomu('uriage.html');
    const a = s.indexOf('function nenKazoeru(');
    const b = s.indexOf('var hi = kHi();', a);
    const tome = s.slice(a, b);
    expect(a).toBeGreaterThan(0);
    expect(tome).not.toMatch(/\.length\s*>=?\s*\d/);
    expect(s).toContain('nenKazoeru(res, edYomi.failed > 0 || mdYomi.failed > 0)');
    expect(s).toContain('dk_shift_edits?select=*&limit=2000');
    expect(s).toContain('dk_manual_days?select=*&limit=2000');
  });
});
