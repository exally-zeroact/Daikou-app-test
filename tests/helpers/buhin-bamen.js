// ============================================================
// 計算の 部品（daiko-payroll.js・uriage-agg.js）が 読めない 時の 試験の 場面 2026-12-27（BUHIN）
//   単体（tests/unit/buhin-tomeru.test.js）と 画面（tests/e2e/buhin-tomeru.spec.js）が 同じ 物を 使う。全部 作り物。
//   手で 計算：12/5 業務 30,000−実費 1,000＝29,000・積立 1,450・27,550×0.3＝8,265（保証 8時間×1,000＝8,000 より 上）
//             12/6 手入力 40,000−実費 2,000＝38,000・積立 1,900・36,100×0.3＝10,830
// ============================================================
const CO = '00000000-0000-4000-8000-000000000001';

// 場面：te＝手入力の 日だけ／jikan0＝時数の 行が 無い／yaku＝人の 率は 空（役割どおり）／jibun＝決まりに 無い 役割で 人の 率だけ
//       kiroku＝役割の「何日から」（0.45・1,300）
const BAMEN = {
  業務と手入力: {},
  手入力だけ: { te: true },
  '時数 0件': { jikan0: true, yaku: true },
  '全員 自分の 率': { jibun: true },
  役割の記録: { yaku: true, kiroku: true },
};

function hyou(o) {
  return {
    dk_companies: [{ company_id: CO, name: '見張り用', status: 'active' }],
    dk_shifts: o.te
      ? []
      : [
          {
            company_id: CO,
            shift_id: 's1',
            device_id: 'd1',
            started_at: '2026-12-05T20:00:00+09:00',
            ended_at: '2026-12-06T04:00:00+09:00',
            elapsed_sec: 28800,
            fare_total_yen: 30000,
            trip_count: 5,
            total_distance_m: 20000,
            actual_total_m: 10000,
            excluded: false,
            denshi_meter_yen: 0,
            denshi_uchi_ochi_at: null,
          },
        ],
    dk_shift_edits: o.te
      ? []
      : [
          {
            company_id: CO,
            shift_id: 's1',
            toll_yen: 1000,
            bridge_yen: 0,
            other_yen: 0,
            expenses: {},
            seikyu_yen: null,
            denshi_uchi_yen: null,
            denshi_uchi_kieta: null,
            uriage_yen: null,
            uriage_at: null,
          },
        ],
    dk_device_labels: [{ company_id: CO, device_id: 'd1', label: '1号車', sort_order: 1 }],
    dk_employees: [
      {
        company_id: CO,
        employee_id: 'e1',
        name: '甲',
        role: o.jibun ? '丙' : '2種',
        active: true,
        sort_order: 1,
        pay_rate: o.yaku ? null : 0.3,
        pay_floor: o.yaku ? null : 1000,
        created_at: '2026-01-01T00:00:00Z',
      },
    ],
    dk_work_hours: ['2026-12-05', '2026-12-06'].slice(o.jikan0 ? 2 : o.te ? 1 : 0).map((d) => ({
      company_id: CO,
      work_date: d,
      employee_id: 'e1',
      device_id: 'd1',
      hours: 8,
    })),
    dk_payroll_settings: [
      {
        company_id: CO,
        pool_mode: 'others_total',
        deduct_reserve_before_rate: true,
        reserve_pool_rate: 0.05,
        reserve_owner_rate: 0.05,
        period_end_mode: 'thirds',
        roles: { '2種': { rate: 0.3, floor: 1000 } },
        updated_at: '2026-12-01T00:00:00Z',
      },
    ],
    dk_manual_days: [
      {
        company_id: CO,
        work_date: '2026-12-06',
        device_id: 'd1',
        sales_yen: 40000,
        toll_yen: 2000,
        bridge_yen: 0,
        other_yen: 0,
        expenses: {},
        hours: 8,
        trip_count: 6,
        total_distance_m: 30000,
        actual_total_m: 15000,
        // 窓の 請求書の 列（額も 事も 無い・2027-01-02 B5）
        seikyu_hi_yen: null,
        seikyu_jun: null,
        seikyu_ato: 0,
        seikyu_ban: null,
      },
    ],
    dk_expense_kinds: [
      {
        company_id: CO,
        kind_id: 'toll',
        label: '高速代',
        sort_order: 1,
        active: true,
        pay_how: 'genkin',
      },
    ],
    dk_yaku_rireki: o.kiroku
      ? [
          ['k1', 'rate', 0.45],
          ['k2', 'floor', 1300],
        ].map(([id, key, value]) => ({
          rireki_id: id,
          company_id: CO,
          yaku: '2種',
          key,
          from_date: '2026-01-01',
          value,
        }))
      : [],
  };
}

// PayrollDaily.buildCtx に 渡す 形
function raw(o) {
  const t = hyou(o);
  return {
    shifts: t.dk_shifts,
    edits: t.dk_shift_edits,
    labels: t.dk_device_labels,
    employees: t.dk_employees,
    workHours: t.dk_work_hours,
    manualDays: t.dk_manual_days,
    payrollSettings: t.dk_payroll_settings[0],
    expenseKinds: t.dk_expense_kinds,
    rireki: [],
    yakuRireki: t.dk_yaku_rireki,
    shimeRireki: [],
  };
}

// 消えない 形で 字に する（undefined・数で ない 物を JSON が 落とす・null に する のを 防ぐ）
function ji(x) {
  return JSON.stringify(
    x,
    (k, v) =>
      v === undefined ? '§undefined' : typeof v === 'number' && !isFinite(v) ? '§' + v : v,
    1
  );
}

module.exports = { CO, BAMEN, hyou, raw, ji };
