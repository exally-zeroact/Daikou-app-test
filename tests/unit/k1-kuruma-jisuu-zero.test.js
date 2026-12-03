'use strict';
// ============================================================
// ★K1 車の 時数の 0 は 0時間★ 2026-12-04
//   頼み：11/27 運転手が 夜を 1回目(18:58〜 0.25h 0円 0回)／2回目(19:13〜 8.5h)に 分けた。
//         1回目を 0 に しても 0.25 に 戻った（yomuJikan が 0⇒null・carHoursOf が >0 だけ）。
//   司さんの 決め（12-03）：打った「0」は 0時間として 給料に 数える。
//   期待値（手で 出した）：1種 係数0.30／保証1000円・積立5%
//     空 ⇒ 8.75h：28,500/8.75×0.30=977 < 1000 ⇒ 1000×8.75 = 8,750
//     0  ⇒ 8.50h：28,500/8.50×0.30=1005.88… ×8.5 = 8,550
//   わざと壊す：carHoursOf の teJikan を「>0 だけ」に 戻す ⇒ 8.5/8550 が 赤
// ============================================================
globalThis.window = globalThis;
require('../../js/uriage-agg.js');
require('../../js/daiko-payroll.js');
require('../../js/payroll-period.js');
const D = require('../../js/payroll-daily.js');
require('../../js/jisuu-hozon.js');
const J = globalThis.JisuuHozon;

const S1 = {
  shift_id: 'a1',
  device_id: 'dev2',
  started_at: '2026-11-27T18:58:00+09:00',
  ended_at: '2026-11-27T19:13:00+09:00',
  elapsed_sec: 900,
  fare_total_yen: 0,
  trip_count: 0,
  total_distance_m: 0,
  actual_total_m: 0,
};
const S2 = {
  shift_id: 'a2',
  device_id: 'dev2',
  started_at: '2026-11-27T19:13:00+09:00',
  ended_at: '2026-11-28T03:43:00+09:00',
  elapsed_sec: 30600,
  fare_total_yen: 30000,
  trip_count: 5,
  total_distance_m: 0,
  actual_total_m: 0,
};

function hi(edit1, extra) {
  const ctx = D.buildCtx({
    shifts: [S1, S2],
    edits: edit1 ? [edit1] : [],
    labels: [{ device_id: 'dev2', label: '2号車' }],
    employees: [{ employee_id: 'e3', name: '仮名三六', role: '1種', active: true, sort_order: 1 }],
    workHours: [{ work_date: '2026-11-27', employee_id: 'e3', device_id: 'dev2' }],
    payrollSettings: Object.assign({ owner_device_id: 'devT' }, extra ? { pay_extra: extra } : {}),
  });
  return { r: D.computeDay('2026-11-27', ctx), di: D.dayInput('2026-11-27', ctx) };
}

describe('★K1 11/27 の 形：1回目を 0 に すると 人の 時数 8.75→8.5★', () => {
  it('空（自動）なら 8.75h・8,750円（前と 同じ）', () => {
    const { r } = hi(null);
    expect(r.poolHours).toBe(8.75);
    expect(r.staff[0].hours).toBe(8.75);
    expect(r.staff[0].pay).toBe(8750);
  });
  it('0 を 入れたら 8.5h・8,550円', () => {
    const { r } = hi({ shift_id: 'a1', hours: 0 });
    expect(r.poolHours).toBe(8.5);
    expect(r.staff[0].hours).toBe(8.5);
    expect(r.staff[0].pay).toBe(8550);
  });
  it('空に 戻すと 8.75h に 戻る', () => {
    const { r } = hi({ shift_id: 'a1', hours: null });
    expect(r.staff[0].hours).toBe(8.75);
    expect(r.staff[0].pay).toBe(8750);
  });
  it('★0 の 回は 夜の 割増の 割合の 材料（span）に 入らない★', () => {
    const Y = { yakan: { kara: '22:00', made: '05:00', mult: 1.25 } };
    expect(hi(null, Y).di.yakanByCar.dev2.span).toBe(525);
    expect(hi({ shift_id: 'a1', hours: 0 }, Y).di.yakanByCar.dev2.span).toBe(510);
    expect(hi({ shift_id: 'a1', hours: 0 }, Y).di.yakanByCar.dev2.yakan).toBe(343);
  });
});

describe('★yomuCarJikan（車の 時数の 字）★', () => {
  it('空 ⇒ null（自動）', () => {
    expect(J.yomuCarJikan('')).toBe(null);
    expect(J.yomuCarJikan('  ')).toBe(null);
    expect(J.yomuCarJikan(null)).toBe(null);
  });
  it('0・0.0 ⇒ 0', () => {
    expect(J.yomuCarJikan('0')).toBe(0);
    expect(J.yomuCarJikan('0.0')).toBe(0);
    expect(J.yomuCarJikan(0)).toBe(0);
  });
  it('数 ⇒ その値', () => {
    expect(J.yomuCarJikan('8.5')).toBe(8.5);
  });
  it('負・字 ⇒ undefined（止める）', () => {
    expect(J.yomuCarJikan('-1')).toBe(undefined);
    expect(J.yomuCarJikan('abc')).toBe(undefined);
  });
  it('★人の 時数の yomuJikan は 変えない（0 ⇒ null）★', () => {
    expect(J.yomuJikan('0')).toBe(null);
  });
  it('saveCarHours は 読めない 字を 送らずに 断る', async () => {
    await expect(J.saveCarHours({}, 'a1', 'c1', 'abc')).rejects.toMatchObject({ yomenai: true });
  });
});
