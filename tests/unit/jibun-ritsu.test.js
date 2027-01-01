'use strict';
// ============================================================
// 自分の車の率 J1（計算と止め）2027-01-02
//   母数が「乗った車ごと」（per_car）の会社で、自分の車で走った人の歩合＝自分の車の1時間売上×率×時数。
//   率＝本人の率＞自分の車の率。出せない時は 0円で出さず 給料を止めて知らせる。
//   ほかの母数（others_total・all_total）の会社は 額も字も 直す前（a40ffd6ff の写し＝tests/fixtures/kyuryo-mae-a40ffd6ff）と同じ。
//   期待値は全部 手で計算した数（実装から作らない）。画面は 本物の字（js/kyuryo.js・shukei.html）を切り出して走らせる。
//
//   わざと壊して赤を見た（2027-01-02）：時数0の止め・それを数える場所（人の時数で抜ける後ろへ）・本人の印・版の印（計算2つと画面2つ）・
//     per_car の条件 4か所・null／undefined／読みの失敗を0件と見る・積立の率の種類・当日・「代わり」・売上0・日の重なり・年・
//     読みの番号・壊れた行・SQL 2つ を1つずつ外す ⇒ 29 とも赤
//   赤にならない 1つ：段階の所の「自分の車では使わない」だけを外す＝段階が見る売上は ほかの車の並びから引くので
//     自分の車では元から 0＝額が同じ
// ============================================================
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const acorn = require('acorn');

const ROOT = path.resolve(__dirname, '..', '..');
const MAE = 'tests/fixtures/kyuryo-mae-a40ffd6ff/';
const yomu = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');

// 計算の部品を読んだ世界。daiko／daily＝true なら古い版
function sekai(daiko, daily) {
  const c = vm.createContext({ console });
  [
    'js/car-name.js',
    'js/uriage-agg.js',
    (daiko ? MAE : 'js/') + 'daiko-payroll.js',
    'js/payroll-period.js',
    (daily ? MAE : 'js/') + 'payroll-daily.js',
    'js/getsuji-agg.js',
  ].forEach((f) => vm.runInContext(yomu(f), c, { filename: f }));
  return c;
}
const NEW = sekai(false, false);
const OLD = sekai(true, true);
const ji = (x) => JSON.parse(JSON.stringify(x === undefined ? null : x));

const OWN = 'own';
const HI = '2026-10-03';
const ROLES = { '2種': { rate: 0.35, floor: 1150 }, '1種': { rate: 0.3, floor: 1000 } };
const ritsu = (...l) => l.map(([from_date, value]) => ({ from_date, value }));
const R50 = ritsu(['2000-01-01', 0.5]);
// 手で入れた1日（売上 30,000・5時間）
const te = (o) => ({ work_date: HI, device_id: OWN, sales_yen: 30000, hours: 5, ...o });
const nori = (o) => ({ work_date: HI, device_id: OWN, employee_id: 'e1', hours: 5, ...o });
const hito = (o) => ({
  employee_id: 'e1',
  name: '甲',
  role: '2種',
  pay_rate: null,
  pay_floor: null,
  sort_order: 1,
  ...o,
});
function settei(o) {
  return {
    pool_mode: 'per_car',
    owner_device_id: OWN,
    deduct_reserve_before_rate: false,
    // 2つの積立の率は違う数＝取り違えると額が変わる
    reserve_pool_rate: 0.1,
    reserve_owner_rate: 0.05,
    roles: ROLES,
    pay_extra: null,
    ...o,
  };
}
function raw(o) {
  const x = o || {};
  const r = {
    shifts: x.shifts || [],
    edits: x.edits || [],
    labels: [],
    adjustments: [],
    expenseKinds: [],
    manualDays: x.manualDays || [te()],
    employees: x.employees || [hito(x.hito)],
    workHours: x.workHours || [nori()],
    payrollSettings: settei(x.st),
  };
  if (!('ritsu' in x)) r.jibunRitsu = R50;
  else if (x.ritsu !== undefined) r.jibunRitsu = x.ritsu;
  if (x.honnin) r.honnin = true;
  return r;
}
const ctxOf = (o, S) => (S || NEW).PayrollDaily.buildCtx(raw(o));
const gyou = (o, d, S) => (S || NEW).PayrollDaily.computeDay(d || HI, ctxOf(o, S)).staff[0];
const riyuu = (o, S) => ctxOf(o, S).yakuDameRiyuu;
const wake = (o, S) => [...new Set(ctxOf(o, S).yakuDame.map((x) => x.wake))];

const J_RITSU = '自分の車で走った日の率が入っていません。給料の設定で入れてください';
const J_YOMENAI = '自分の車の率を読めませんでした。開き直してください';
const J_BUHIN = '開き直してください';
const jisuu = (hi) =>
  '自分の車の時間が 0 の日があります（' +
  hi +
  '）。下の帯の「入力」でその日の車に働いた時間を入れてください';
const H_RITSU = '自分の車で走った日の率が決まっていません。事務所に知らせてください';
const h_jisuu = (hi) => '自分の車の時間が 0 の日があります（' + hi + '）。事務所に知らせてください';

// 日給が「代わり」（歩合を使わない）
const KAWARI = { pay_extra: { roles: { '2種': { nikkyu: 9000, nikkyuMode: 'kawari' } } } };

describe('自分の車で走った人の歩合（手計算）', () => {
  it('30,000円・5時間・50% ⇒ 15,000', () => {
    const s = gyou();
    expect([s.hourly, s.rate, s.byRate, s.pay]).toEqual([6000, 0.5, 15000, 15000]);
    expect(riyuu()).toBe('');
  });
  it('積立を先に引く設定 ⇒ 自分の車の積立 5% を引いて 14,250（みんなの 10% なら 13,500）', () => {
    expect(gyou({ st: { deduct_reserve_before_rate: true } }).pay).toBeCloseTo(14250, 6);
  });
  it('引かない設定で本人の率 40% ⇒ 12,000（率の記録が無くても・読めなくても止まらない）', () => {
    for (const r of [R50, [], null, undefined]) {
      expect(gyou({ hito: { pay_rate: 0.4 }, ritsu: r }).pay).toBe(12000);
      expect(riyuu({ hito: { pay_rate: 0.4 }, ritsu: r })).toBe('');
    }
  });
  it('0% ⇒ 歩合 0・止まらない・最低保証 1,150×5＝5,750 が出る／本人の率 0 も同じ', () => {
    const s = gyou({ ritsu: ritsu(['2000-01-01', 0]) });
    expect([s.byRate, s.pay]).toEqual([0, 5750]);
    expect(riyuu({ ritsu: ritsu(['2000-01-01', 0]) })).toBe('');
    expect(gyou({ hito: { pay_rate: 0 } }).byRate).toBe(0);
  });
  it('100%・実費 1,000円 ⇒ (30,000−1,000)×100%＝29,000', () => {
    const o = { ritsu: ritsu(['2000-01-01', 1]), manualDays: [te({ toll_yen: 1000 })] };
    expect(gyou(o).pay).toBe(29000);
  });
  it('人の時数 3時間 ⇒ 6,000×50%×3＝9,000／空なら車の 5時間＝15,000', () => {
    expect(gyou({ workHours: [nori({ hours: 3 })] }).pay).toBe(9000);
    expect(gyou({ workHours: [nori({ hours: 0 })] }).pay).toBe(15000);
  });
  it('50%、2月1日から 60% ⇒ 1月31日は 15,000・2月1日（当日）は 18,000（行の順に依らない）', () => {
    for (const r of [
      ritsu(['2000-01-01', 0.5], ['2026-02-01', 0.6]),
      ritsu(['2026-02-01', '0.6'], ['2000-01-01', '0.5']), // 数が字で来ても
    ]) {
      const o = {
        ritsu: r,
        manualDays: [te({ work_date: '2026-01-31' }), te({ work_date: '2026-02-01' })],
        workHours: [nori({ work_date: '2026-01-31' }), nori({ work_date: '2026-02-01' })],
      };
      expect(gyou(o, '2026-01-31').pay).toBe(15000);
      expect(gyou(o, '2026-02-01').pay).toBe(18000);
    }
  });
  it('段階の会社でも自分の車の率（段階 10,000円以上 45%・役割 35% は使わない）⇒ 15,000', () => {
    const pay_extra = { roles: { '2種': { dankai: [{ ijou: 10000, rate: 0.45 }] } } };
    expect(gyou({ st: { pay_extra } }).pay).toBe(15000);
  });
  it('会社に残る分＝自分の車 30,000 − 積立 1,500 − 給料 15,000＝13,500', () => {
    const d = NEW.PayrollDaily.computeDay(HI, ctxOf());
    expect([d.reserveOwner, d.staffTotal, d.ownerShare]).toEqual([1500, 15000, 13500]);
  });
  it('ほかの車に乗った人は直す前と同じ（率を読めなくても止まらない）', () => {
    const o = {
      manualDays: [te(), te({ device_id: 'd1', sales_yen: 20000, hours: 4 })],
      workHours: [nori({ device_id: 'd1', hours: 4 })],
      ritsu: null,
    };
    expect(ji(gyou(o))).toEqual(ji(gyou(o, HI, OLD)));
    expect(gyou(o).pay).toBe(7000); // 20,000×35%
    expect(riyuu(o)).toBe('');
  });
});

describe('止め：率が無い・読めない', () => {
  it('0件・その日より前の行が無い ⇒ 率が入っていない', () => {
    expect(riyuu({ ritsu: [] })).toBe(J_RITSU);
    expect(riyuu({ ritsu: ritsu(['2026-10-04', 0.5]) })).toBe(J_RITSU);
  });
  it('null・渡し忘れ・配列でない・行の形が1つでも壊れている ⇒ 読めない', () => {
    const dame = [
      null,
      undefined,
      {},
      '[]',
      0,
      [null],
      [{ from_date: '2000-01-01', value: null }],
      [{ from_date: '2000-01-01', value: '' }],
      [{ from_date: '2000-01-01', value: '半分' }],
      [{ from_date: '', value: 0.5 }],
      [...R50, { value: 0.5 }],
    ];
    dame.forEach((r, i) => expect(riyuu({ ritsu: r }), String(i)).toBe(J_YOMENAI));
  });
  it('日給が「代わり」の人は率が無くても止まらない（9,000円）／「足す」「高い方」は止まる', () => {
    for (const r of [[], null]) {
      expect(riyuu({ st: KAWARI, ritsu: r })).toBe('');
      expect(gyou({ st: KAWARI, ritsu: r }).pay).toBe(9000);
    }
    for (const nikkyuMode of ['tasu', 'takai']) {
      const pay_extra = { roles: { '2種': { nikkyu: 9000, nikkyuMode } } };
      expect(riyuu({ st: { pay_extra }, ritsu: [] })).toBe(J_RITSU);
    }
  });
  it('自分の車が無い会社・自分の車に誰も乗っていない ⇒ 率が読めなくても止まらない', () => {
    expect(riyuu({ st: { owner_device_id: '' }, ritsu: null })).toBe('');
    expect(riyuu({ workHours: [], ritsu: null })).toBe('');
  });
});

describe('止め：車の時数が無い', () => {
  const meter = {
    manualDays: [],
    shifts: [
      {
        shift_id: 's1',
        device_id: OWN,
        started_at: HI + 'T20:00:00+09:00',
        elapsed_sec: 420, // 7分＝0.25刻みで 0時間
        fare_total_yen: 3000,
      },
    ],
  };
  const KURUMA = {
    '人 5時間': { manualDays: [te({ hours: 0 })], workHours: [nori({ hours: 5 })] },
    '人 空': { manualDays: [te({ hours: 0 })], workHours: [nori({ hours: null })] },
    '7分のメーター': { ...meter, workHours: [nori({ hours: null })] },
  };
  const RITSU = {
    '本人 40%': { hito: { pay_rate: 0.4 } },
    '率 無し': { ritsu: [] },
    '0%': { ritsu: ritsu(['2000-01-01', 0]) },
    代わり: { st: KAWARI },
  };
  for (const k of Object.keys(KURUMA))
    for (const r of Object.keys(RITSU))
      it(k + '×' + r, () => {
        const o = { ...KURUMA[k], ...RITSU[r] };
        // 人の時数が在って率も無い時だけ、先の訳（率が無い）が出る
        const saki = k === '人 5時間' && r === '率 無し';
        expect(wake(o)).toContain('jibunJisuu');
        expect(riyuu(o)).toBe(saki ? J_RITSU : jisuu('2026/10/3'));
      });
  it('売上 0 の日・自分の車に乗った人が名簿に居ない日 ⇒ 止まらない', () => {
    const o = { manualDays: [te({ hours: 0, sales_yen: 0 })], workHours: [nori({ hours: null })] };
    expect(riyuu(o)).toBe('');
    expect(
      riyuu({ manualDays: [te({ hours: 0 })], workHours: [nori({ employee_id: 'inai' })] })
    ).toBe('');
    expect(riyuu({ manualDays: [te({ hours: 0 })], workHours: [] })).toBe('');
  });
  it('売上は経費を引く前で見る（3,000円・実費 3,000円 ⇒ 止まる）', () => {
    const manualDays = [te({ hours: 0, sales_yen: 3000, toll_yen: 3000 })];
    expect(riyuu({ manualDays })).toBe(jisuu('2026/10/3'));
  });
  it('人の時数を後から消しても止まったまま', () => {
    const manualDays = [te({ hours: 0 })];
    expect(riyuu({ manualDays, workHours: [nori({ hours: 5 })] })).toBe(jisuu('2026/10/3'));
    expect(riyuu({ manualDays, workHours: [nori({ hours: null })] })).toBe(jisuu('2026/10/3'));
  });
  it('5日 ⇒ 古い 3日＋「ほか2日」・同じ日に 2人でも 1日', () => {
    const hi = ['2026-10-21', '2026-10-03', '2026-10-15', '2026-10-09', '2026-10-07'];
    const o = {
      employees: [hito(), hito({ employee_id: 'e2', name: '乙' })],
      manualDays: hi.map((work_date) => te({ work_date, hours: 0 })),
      workHours: hi.flatMap((work_date) => [
        nori({ work_date, hours: null }),
        nori({ work_date, employee_id: 'e2', hours: null }),
      ]),
    };
    expect(riyuu(o)).toBe(jisuu('2026/10/3・2026/10/7・2026/10/9 ほか2日'));
  });
  it('2026年の月次で止めの日が 2025/11/3 だけ ⇒ 年が出る・月次も止まる', () => {
    const o = {
      manualDays: [te({ work_date: '2025-11-03', hours: 0 })],
      workHours: [nori({ work_date: '2025-11-03', hours: null })],
    };
    const m = NEW.GetsujiAgg.month(2026, 1, ctxOf(o), [], { hi: null });
    expect([m.dame, m.yaku, m.riyuu]).toEqual([true, true, jisuu('2025/11/3')]);
  });
});

describe('止めの字', () => {
  const JI = {
    jibunBuhin: [J_BUHIN, J_BUHIN],
    jibunYomenai: [J_YOMENAI, J_YOMENAI],
    jibunRitsu: [J_RITSU, H_RITSU],
    jibunJisuu: [jisuu('2026/10/3'), h_jisuu('2026/10/3')],
  };
  const DASU = {
    jibunYomenai: { ritsu: null },
    jibunRitsu: { ritsu: [] },
    jibunJisuu: { manualDays: [te({ hours: 0 })], workHours: [nori({ hours: null })] },
  };
  it('事務所と本人で字が違う・本人の字に「入力」「給料の設定」が出ない', () => {
    Object.keys(DASU).forEach((w) => {
      expect(riyuu(DASU[w]), w).toBe(JI[w][0]);
      expect(riyuu({ ...DASU[w], honnin: true }), w).toBe(JI[w][1]);
    });
    const S = sekai(true, false);
    expect(riyuu({ honnin: true }, S)).toBe(J_BUHIN);
    Object.values(JI).forEach(([, h]) => expect(h).not.toMatch(/入力|給料の設定/));
  });
  it('重なった時は1つだけ：読めない → 率が無い → 時数が無い', () => {
    const futatsu = {
      manualDays: [te(), te({ work_date: '2026-10-05', hours: 0 })],
      workHours: [nori(), nori({ work_date: '2026-10-05', hours: null })],
    };
    expect(wake({ ...futatsu, ritsu: null })).toEqual(['jibunYomenai', 'jibunJisuu']);
    expect(riyuu({ ...futatsu, ritsu: null })).toBe(J_YOMENAI);
    expect(riyuu({ ...futatsu, ritsu: [] })).toBe(J_RITSU);
    expect(riyuu(futatsu)).toBe(jisuu('2026/10/5'));
  });
  it('役割の決まりが無い人と重なっても「役割が無い人」の字に混ざらない', () => {
    const o = { hito: { role: '丙' }, ritsu: [] };
    expect(wake(o)).toEqual(['yaku', 'jibunRitsu']);
    expect(riyuu(o)).toBe(J_RITSU);
  });
});

// ── ほかの母数の会社は 1円も1字も変わらない ─────────────────
function tane(seed) {
  let s = seed;
  return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
}
// 自分の車・ほかの車 2台・3人・31日ぶん（時数 0・空・実費・止めになる役割も混ざる）
function bamen(seed, pool_mode) {
  const rnd = tane(seed);
  const hi = [];
  for (let i = 1; i <= 31; i++) hi.push('2026-10-' + String(i).padStart(2, '0'));
  const manualDays = [];
  const workHours = [];
  hi.forEach((work_date) => {
    [OWN, 'd1', 'd2'].forEach((device_id) => {
      if (rnd() < 0.3) return;
      manualDays.push({
        work_date,
        device_id,
        sales_yen: Math.floor(rnd() * 40000),
        hours: rnd() < 0.2 ? 0 : Math.round(rnd() * 32) / 4,
        toll_yen: rnd() < 0.3 ? 1000 : 0,
        trip_count: Math.floor(rnd() * 8),
        actual_total_m: Math.floor(rnd() * 90000),
      });
    });
    ['e1', 'e2', 'e3'].forEach((employee_id) => {
      if (rnd() < 0.3) return;
      workHours.push({
        work_date,
        employee_id,
        device_id: [OWN, 'd1', 'd2'][Math.floor(rnd() * 3)],
        hours: rnd() < 0.4 ? null : Math.round(rnd() * 32) / 4,
      });
    });
  });
  return {
    hi,
    raw: {
      ...raw({
        manualDays,
        workHours,
        employees: [
          hito(),
          hito({ employee_id: 'e2', name: '乙', role: '1種', pay_rate: 0.4 }),
          hito({ employee_id: 'e3', name: '丙', role: seed % 3 ? '1種' : '無い役割' }),
        ],
        st: {
          pool_mode,
          deduct_reserve_before_rate: seed % 2 === 0,
          pay_extra:
            seed % 4 ? null : { kaisu: 100, kyori: 20, roles: { '1種': { nikkyu: 5000 } } },
        },
      }),
      adjustments: [{ work_date: '2026-10-05', employee_id: 'e1', kind: 'teate', yen: 500 }],
    },
  };
}
// 画面・紙・月次が使う物を全部出す
function zenbu(S, r, hi) {
  const c = S.PayrollDaily.buildCtx(r);
  return ji({
    ctx: c,
    hibi: hi.map((d) => S.PayrollDaily.computeDay(d, c)),
    iri: hi.map((d) => S.PayrollDaily.dayInput(d, c)),
    rep: S.PayrollDaily.report(hi, c),
    tsuki: S.GetsujiAgg.year(2026, c, [], { hi: null }),
  });
}
const YOMI = { '率 在り': R50, '0件': [], '読めない（500・404・null）': null, 渡し忘れ: undefined };
const MAZARI = { '両方 新しい': [0, 0], 'daiko だけ古い': [1, 0], 'daily だけ古い': [0, 1] };

// 止めの訳の字は 2027-01-02 に普通の言葉へ言い換えた（KOTOBA 給料）＝字だけ分けて見る。
//   止まる・止まらない（字が在る・無い）と額は 直す前と同じ。字は 自分の車の率の訳が混ざらない事を見る
const JI_KAGI = ['riyuu', 'yakuDameRiyuu'];
const jiWakeru = (x, deta) =>
  JSON.parse(
    JSON.stringify(x, (k, v) => {
      if (!JI_KAGI.includes(k) || typeof v !== 'string' || !v) return v;
      deta.push(v);
      return '止めの字';
    })
  );

describe('others_total・all_total は直す前（a40ffd6ff）と全項目同じ', () => {
  for (const mode of ['others_total', 'all_total', undefined])
    for (const m of Object.keys(MAZARI))
      it(mode + '×' + m, () => {
        const S = sekai(!!MAZARI[m][0], !!MAZARI[m][1]);
        for (let seed = 1; seed <= 12; seed++) {
          const b = bamen(seed, mode);
          delete b.raw.jibunRitsu;
          const mae = zenbu(OLD, b.raw, b.hi);
          expect(mae.rep.employees.length).toBeGreaterThan(0);
          Object.keys(YOMI).forEach((y) => {
            const r = { ...b.raw, honnin: seed % 2 === 1 };
            if (YOMI[y] !== undefined) r.jibunRitsu = YOMI[y];
            const ato = zenbu(S, r, b.hi);
            const deta = [];
            expect(jiWakeru(ato, deta), y + ' 種' + seed).toEqual(jiWakeru(mae, []));
            deta.forEach((d) => expect([J_RITSU, J_YOMENAI], d).not.toContain(d));
            deta.forEach((d) => expect(d, '自分の車の率の訳が混ざった').not.toContain('自分の車'));
          });
        }
      });
  it('計算の部品だけに印（ownerCar）を渡しても、乗った車ごとでなければ使わない', () => {
    const iri = {
      date: HI,
      cars: [{ id: 'd1', sales: 20000, expense: 0, hours: 4 }],
      owner: { sales: 30000, expense: 0, hours: 5 },
      staff: [{ name: '甲', role: '2種', car: OWN, hours: 5 }],
    };
    for (const poolMode of ['others_total', 'all_total'])
      expect(
        ji(NEW.DaikoPayroll.compute({ ...iri, ownerCar: OWN, ownerRitsu: 0.5 }, { poolMode }))
      ).toEqual(ji(OLD.DaikoPayroll.compute(iri, { poolMode })));
  });
  it('見本の手計算：others_total・自分の車 30,000円に乗った人は ほかの車 20,000円÷4時間×35%×5時間＝8,750', () => {
    const o = {
      st: { pool_mode: 'others_total' },
      manualDays: [te(), te({ device_id: 'd1', sales_yen: 20000, hours: 4 })],
      ritsu: null,
    };
    expect(gyou(o).pay).toBe(8750);
    expect(gyou(o, HI, OLD).pay).toBe(8750);
  });
  it('乗った車ごとでも、ほかの車の人の行は直す前と同じ', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const b = bamen(seed, 'per_car');
      const soto = (S) => {
        const c = S.PayrollDaily.buildCtx(b.raw);
        return ji(
          b.hi.map((d) => S.PayrollDaily.computeDay(d, c).staff.filter((s) => s.car !== OWN))
        );
      };
      expect(soto(NEW).flat().length).toBeGreaterThan(5);
      expect(soto(NEW)).toEqual(soto(OLD));
    }
  });
});

// ── 画面の字を切り出して走らせる ─────────────────────────
const KY = yomu('js/kyuryo.js');
const SK = yomu('shukei.html');
function kansuu(src, na, jisage) {
  const a = src.indexOf('\n' + jisage + 'function ' + na + '(');
  const b = src.indexOf('\n' + jisage + '}\n', a + 1);
  if (a < 0 || b < 0) throw new Error(na + ' が切り出せない');
  return src.slice(a, b + jisage.length + 3);
}
function gyouNo(src, kara) {
  const l = src.split('\n').filter((x) => x.trim().startsWith(kara));
  if (l.length !== 1) throw new Error(kara + ' が1つでない：' + l.length);
  return l[0];
}
// 偽の読み（DKSession）。dame＝500・404・通信（softList が数える失敗）
function yomiKuchi(S, hyou) {
  S.SESS = {};
  S.kaishaDake = (p) => p;
  S.YOMI = [];
  S.DKSession = {
    newLoadState: () => ({ tried: 0, failed: 0 }),
    loadFailed: (st) => !!(st && st.failed > 0),
    softList(_s, p, st) {
      const t = p.split('?')[0];
      S.YOMI.push(t);
      st.tried++;
      if (hyou[t] === 'dame') {
        st.failed++;
        return Promise.resolve([]);
      }
      return Promise.resolve(hyou[t] === undefined ? [] : hyou[t]);
    },
  };
}
// 給料の画面（事務所・本人）
function kyuryoGamen(daiko, daily, hyou, honnin) {
  const S = sekai(daiko, daily);
  yomiKuchi(S, hyou || {});
  S.ERR = '';
  vm.runInContext(
    `var window = {}, SET, CTX, REP, _CAR_NAMES, SET_YOMI, SET_RETSU, SET_YONDA, LOAD_KIHON, TPL_ZAIRYO = null, LP_NO = 1;
     var JIBUN_NO = 0, JIBUN_YOMI = null, RIREKI_YOMI, YAKU_RIREKI_YOMI, SHIME_RIREKI_YOMI, KESU_YOMI, LOAD = { tried: 0, failed: 0 };
     var HONNIN = ${!!honnin}, YM = {}, PERIOD = { dates: ['${HI}'] };
     var RAW = { shifts: [], edits: [], labels: [], employees: [], workHours: [], manualDays: [], payrollSettings: null,
       rireki: [], yakuRireki: [], shimeRireki: [], jibunRitsu: null };
     function haraiKakusu() {} function kesuObi() {} function yakuMotoKesu() {} function renderHaifu() {}
     function loadPeriod() {} function empTomeBun() { return ''; } function empTomeNoJi() { return true; }
     function yakuRirekiNoIma() { return RAW.yakuRireki; } function yakuKimariYomenai() { return false; }
     var EMP_HOZONCHU = {}; function $() { return { textContent: ERR }; } function showErr(t) { ERR = t; }
     function tplHani() { return { kara: '2026-10-01', made: '2026-10-31' }; } function tplYmd() { return ''; }
     function honninUke(r) { ${gyouNo(KY, 'RAW.jibunRitsu = Array.isArray(')} }` +
      [
        'jibunRitsuYomu',
        'jibunFuruiTome',
        'loadMasters',
        'recalc',
        'uriageDameBun',
        'kyuDameBunHoka',
        'kyuDameBun',
        'tplZairyo',
      ]
        .map((na) => kansuu(KY, na, '  '))
        .join(''),
    S
  );
  return S;
}
// 月次集計
function shukeiGamen(daiko, daily, hyou) {
  const S = sekai(daiko, daily);
  yomiKuchi(S, hyou || {});
  vm.runInContext(
    `var CTX_KYU, CTX, YR, RAW = {}, RIREKI_YOMI = {}, YAKU_RIREKI_YOMI = {}, SHIME_DAME = '';
     function tsukiNoHi(d) { return String(d).slice(0, 4) === '2026' ? 1 : 0; }` +
      [
        'jibunRitsuYomu',
        'jibunFuruiTome',
        'toshiDake',
        'yakuWake',
        'yakuKamiBun',
        'yakuErrBun',
        'kamiAto',
        'errAto',
        'tsunagu',
      ]
        .map((na) => kansuu(SK, na, '        '))
        .join('') +
      SK.slice(
        SK.indexOf('        var TOMARI_JI = '),
        SK.indexOf(';\n', SK.indexOf('        var TOMARI_JI = ')) + 2
      ) +
      'function keisan() {' +
      gyouNo(SK, 'CTX_KYU = jibunFuruiTome(') +
      gyouNo(SK, 'CTX = jibunFuruiTome(') +
      `YR = GetsujiAgg.year(2026, CTX_KYU, [], { hi: null }); }`,
    S
  );
  return S;
}
const HYOU = (o) => {
  const r = raw(o);
  return {
    dk_employees: r.employees,
    dk_payroll_settings: [{ company_id: 'c1', ...r.payrollSettings }],
    dk_manual_days: r.manualDays,
    dk_work_hours: r.workHours,
  };
};
// 4つの口：その人のその日の額と止めの字を返す
const KUCHI = {
  async 事務所(v, o, yomi) {
    const S = kyuryoGamen(v[0], v[1], { ...HYOU(o), dk_jibun_ritsu_rireki: yomi });
    await S.loadMasters();
    await new Promise((ok) => setImmediate(ok));
    const r = raw(o);
    Object.assign(S.RAW, { manualDays: r.manualDays, workHours: r.workHours });
    S.recalc();
    return {
      pay: S.REP.employees[0].totalPay,
      ji: S.kyuDameBun(S.CTX),
      rep: ji(S.REP),
      failed: S.LOAD.failed,
      err: S.ERR,
    };
  },
  async 別の期間(v, o, yomi) {
    const S = kyuryoGamen(v[0], v[1], { ...HYOU(o), dk_jibun_ritsu_rireki: yomi });
    await S.loadMasters();
    await new Promise((ok) => setImmediate(ok));
    const z = await S.tplZairyo();
    const rep = S.PayrollDaily.report([HI], z.ctx);
    return { pay: rep.employees[0].totalPay, ji: S.kyuDameBunHoka(z.ctx), rep: ji(rep) };
  },
  async 本人(v, o, yomi) {
    const S = kyuryoGamen(v[0], v[1], {}, true);
    const r = raw(o);
    S.SET = r.payrollSettings;
    Object.assign(S.RAW, r, { jibunRitsu: null });
    S.honninUke(yomi === 'dame' ? {} : { jibunRitsu: yomi });
    S.recalc();
    return { pay: S.REP.employees[0].totalPay, ji: S.kyuDameBun(S.CTX), rep: ji(S.REP) };
  },
  async 月次(v, o, yomi) {
    const S = shukeiGamen(v[0], v[1], { dk_jibun_ritsu_rireki: yomi });
    Object.assign(S.RAW, raw(o), { jibunRitsu: await S.jibunRitsuYomu() });
    S.keisan();
    return {
      pay: S.YR.months[9].payTotal,
      ji: S.CTX_KYU.yakuDameRiyuu,
      dame: !!S.YR.total.dame,
      kami: S.yakuKamiBun(),
      rep: ji(S.YR),
      ctxJi: S.CTX.yakuDameRiyuu,
    };
  },
};

describe('4つの口（事務所・別の期間・本人・月次）', () => {
  it('同じ人の同じ日が同じ額＝15,000', async () => {
    for (const k of Object.keys(KUCHI)) {
      const r = await KUCHI[k]([0, 0], {}, R50);
      expect([r.pay, r.ji], k).toEqual([15000, '']);
    }
  });
  it('率の読みが失敗（500・404・通信）⇒ 乗った車ごとは止まる・帯の数（LOAD.failed）は増えない', async () => {
    for (const k of Object.keys(KUCHI)) {
      const r = await KUCHI[k]([0, 0], {}, 'dame');
      expect(r.ji, k).toBe(J_YOMENAI);
      if ('failed' in r) expect([r.failed, r.err]).toEqual([0, J_YOMENAI]);
      if ('dame' in r) expect([r.dame, r.ctxJi]).toEqual([true, J_YOMENAI]);
    }
  });
  it('率が 0件 ⇒ 事務所の字と本人の字', async () => {
    for (const k of Object.keys(KUCHI))
      expect((await KUCHI[k]([0, 0], {}, [])).ji, k).toBe(k === '本人' ? H_RITSU : J_RITSU);
  });
  it('others_total は率の読みがどうでも 全項目同じ（読めた時・0件・失敗・古い部品）', async () => {
    const o = {
      st: { pool_mode: 'others_total' },
      manualDays: [te(), te({ device_id: 'd1', sales_yen: 20000, hours: 4 })],
    };
    for (const k of Object.keys(KUCHI)) {
      const moto = await KUCHI[k]([1, 1], o, 'dame');
      expect([moto.pay, moto.ji], k).toEqual([8750, '']);
      for (const v of [
        [0, 0],
        [1, 0],
        [0, 1],
      ])
        for (const y of [R50, [], 'dame']) expect(await KUCHI[k](v, o, y), k).toEqual(moto);
    }
  });
  it('版が混ざる 3通り：乗った車ごとは全部の口で止まる（本人の率が在る人も・車の時数 0 も）', async () => {
    const BA = [
      {},
      { hito: { pay_rate: 0.4 } },
      { manualDays: [te({ hours: 0 })], workHours: [nori({ hours: null })] },
    ];
    for (const k of Object.keys(KUCHI))
      for (const o of BA) {
        for (const v of [
          [1, 0],
          [0, 1],
          [1, 1],
        ]) {
          const r = await KUCHI[k](v, o, R50);
          expect(r.ji, k + v).toBe(J_BUHIN);
          if ('dame' in r)
            expect([r.dame, r.kami]).toEqual([
              true,
              '画面が古いので紙は出せません（開き直してください）',
            ]);
        }
      }
    // 古い画面＋新しい計算＝率が渡らない ⇒ 読めない
    expect(riyuu({ ritsu: undefined })).toBe(J_YOMENAI);
  });
  it('新しい daily＋古い daiko：自分の車に誰も乗っていない・「代わり」の人だけなら止まらない', () => {
    const S = sekai(true, false);
    expect(riyuu({ workHours: [] }, S)).toBe('');
    expect(riyuu({ st: KAWARI }, S)).toBe('');
  });
  it('古い daily：自分の車が無い会社は止まらない', async () => {
    for (const k of Object.keys(KUCHI))
      expect((await KUCHI[k]([0, 1], { st: { owner_device_id: '' } }, R50)).ji, k).toBe('');
  });
  it('月次の紙の字は訳ごと', async () => {
    const o = { manualDays: [te({ hours: 0 })], workHours: [nori({ hours: null })] };
    const kami = async (x, y) => (await KUCHI.月次([0, 0], x, y)).kami;
    expect(await kami({}, 'dame')).toBe(
      '自分の車の率を読めなかったので紙は出せません（開き直してください）'
    );
    expect(await kami({}, [])).toBe('自分の車で走った日の率が入っていないので紙は出せません');
    expect(await kami(o, R50)).toBe('自分の車の時間が 0 の日があるので紙は出せません');
  });
});

// Promise.all の番号と RAW へ入れる番号が合うか（末に足した）
function yomiBan(src) {
  let out = null;
  const aruku = (x) => {
    if (!x || typeof x !== 'object') return;
    if (Array.isArray(x)) return x.forEach(aruku);
    if (x.type === 'ArrayExpression') {
      const i = x.elements.findIndex(
        (e) => e && e.type === 'CallExpression' && e.callee.name === 'jibunRitsuYomu'
      );
      if (i >= 0) out = [i, x.elements.length];
    }
    Object.keys(x).forEach((k) => aruku(x[k]));
  };
  aruku(acorn.parse(src, { ecmaVersion: 'latest' }));
  return out;
}
describe('画面のつなぎ', () => {
  const inline = [...SK.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map((m) => m[1])
    .find((s) => s.includes('jibunRitsuYomu'));
  it('読みは並びの末・同じ番号を RAW へ入れる（給料の画面は読みの中で入れる）', async () => {
    expect(yomiBan(KY)).toEqual([9, 10]);
    expect(KY).not.toContain('RAW.jibunRitsu = res[');
    expect(yomiBan(inline)).toEqual([21, 22]);
    expect(inline).toContain('RAW.jibunRitsu = res[21];');
  });
  it('給料の画面：全体の読みが終わる前に率だけ読み直した ⇒ 全体の読みが古い率に戻さない（J2）', async () => {
    const hyou = { ...HYOU({}), dk_jibun_ritsu_rireki: R50 };
    const S = kyuryoGamen(false, false, hyou);
    let ok;
    const moto = S.DKSession.softList;
    const osoi = new Promise((r) => (ok = r));
    S.DKSession.softList = (s, p, st) =>
      p.startsWith('dk_employees') ? osoi.then(() => moto(s, p, st)) : moto(s, p, st);
    S.loadMasters();
    hyou.dk_jibun_ritsu_rireki = ritsu(['2000-01-01', 0.4]);
    await S.jibunRitsuYomu();
    ok();
    await new Promise((r) => setImmediate(r));
    expect(S.RAW.employees.length).toBe(1);
    expect(S.RAW.jibunRitsu.map((x) => x.value)).toEqual([0.4]);
  });
  it('RAW の始めの値は null・1000行を越えても全部読む並びの鍵が在る', () => {
    [KY, inline].forEach((s) =>
      expect(s).toMatch(/var RAW = \{[\s\S]*?jibunRitsu: null,[\s\S]*?\};/)
    );
    expect(yomu('js/dk-session.js')).toContain(
      "dk_jibun_ritsu_rireki: 'from_date.asc,rireki_id.asc'"
    );
  });
  it('乗った車ごとで保存した時だけ「ほかの端末は開き直してください」を出す', () => {
    const a = KY.indexOf("if (body.pool_mode === 'per_car')");
    const b = KY.indexOf(';\n', KY.indexOf("else flash('setSaved', '保存しました')", a));
    const dasu = (pool_mode) => {
      const out = [];
      vm.runInNewContext(KY.slice(a, b + 1), { body: { pool_mode }, flash: (...x) => out.push(x) });
      return out;
    };
    expect(a).toBeGreaterThan(0);
    expect(dasu('per_car')).toEqual([
      ['setSaved', '保存しました。ほかの端末は開き直してください', 8000],
    ]);
    expect(dasu('others_total')).toEqual([['setSaved', '保存しました']]);
  });
});

describe('倉庫（SQL の字・当てるのは別）', () => {
  const sql = (f) =>
    yomu('supabase/' + f)
      .split('\n')
      .filter((l) => !/^\s*--/.test(l))
      .join('\n');
  it('表：空を許さない・0〜1・2000-01-01 以後・会社＋日で1行（その場で断る）・RLS', () => {
    const t = sql('apply-jibun-ritsu.sql');
    expect(t).toMatch(/from_date\s+date\s+not null[^\n]*check \(from_date >= date '2000-01-01'\)/);
    expect(t).toMatch(/value\s+numeric\s+not null[^\n]*check \(value >= 0 and value <= 1\)/);
    expect(t).toMatch(/company_id\s+uuid\s+not null references daikome\.dk_companies/);
    expect(t).toMatch(/unique \(company_id, from_date\)\n/);
    expect(t).not.toMatch(/deferrable/);
    expect(t).toContain('alter table daikome.dk_jibun_ritsu_rireki enable row level security');
    expect(t).toMatch(/with \(security_invoker = true\)/);
    expect((t.match(/create policy/g) || []).length).toBe(4);
    expect((t.match(/owner_id = auth\.uid\(\)/g) || []).length).toBe(5);
  });
  it('本人の関数：元（12-04 の版）＋ jibunRitsu の1項目だけ・会社で絞る', () => {
    const kiri = (f) => {
      const s = yomu('supabase/' + f);
      return s.slice(s.indexOf('CREATE OR REPLACE FUNCTION public.dk_kyuryo_get(')).trimEnd();
    };
    const ato = kiri('apply-jibun-ritsu-kyuryo-get.sql');
    const a = ato.indexOf('    -- 自分の車の率');
    const b = ato.indexOf('    -- ★★売上から 引く 物の 変えた 記録', a);
    expect(a).toBeGreaterThan(0);
    expect(ato.slice(0, a) + ato.slice(b)).toBe(kiri('apply-k3k5-kuruma-kesu.sql'));
    expect(ato.slice(a, b)).toContain('where j.company_id = r.company_id');
    expect(ato.slice(a, b)).toContain("'jibunRitsu', (");
    expect(yomu('supabase/apply-jibun-ritsu-kyuryo-get.sql')).toMatch(
      /当てる前に、本番の今の関数（pg_get_functiondef）と比べる/
    );
  });
});
