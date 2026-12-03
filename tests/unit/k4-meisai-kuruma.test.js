// ============================================================
// ★K4 会社設定>車の「明細に出す」が 給料明細に 効く・つかさ（持ち主）の車も 出せる★ 2026-12-03
//
//   司さん（コンサル経由 12-03）：車タブが 勝つ／全員の slip_cars を 消す（人ごとは 上書きの 時だけ）／
//   つかさ（持ち主の車）も 車タブの 印で 明細に 出せる。定め＝memory daikome_k4_sadame_2026-12-03.md v3
//
//   ★字では 見ない・動かして 見る★（前の 試験は 関数の 字そのものを 見ていた＝taiketsu 任意1・5）
//     js/kyuryo.js の 関数は 1つの IIFE の 中＝acorn で 要る 関数だけ 切り出し、vm で 動かす。
//
//   期待値（手で 出した 数）
//     1日 2026-09-01・つかさ車 own：売上 10,000・高速 1,000（経費）／車A：売上 20,000・時数 5／
//     人 e1 が 車A で 4時間（2種）
//     ⇒ 明細の 車ごとの 売上：車A 20,000・つかさ車 10,000 − 1,000 ＝ 9,000（印が 在る 時だけ 列に 出る）
//     ⇒ 差引支給・会社に 残る分・売上・給料の 合計は 印の 有る無しで 1円も 変わらない
// ============================================================
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const acorn = require('acorn');
globalThis.PayrollPeriod = require('../../js/payroll-period.js');
globalThis.DaikoPayroll = require('../../js/daiko-payroll.js');
globalThis.UriageAgg = require('../../js/uriage-agg.js');
globalThis.CarName = require('../../js/car-name.js'); // 画面と 同じ（並びは sort_order）
const PD = require('../../js/payroll-daily.js');

const ROOT = path.resolve(__dirname, '..', '..');

// ── payroll-daily（明細の 列と 額）──
function ctxOf(labels) {
  return PD.buildCtx({
    shifts: [],
    edits: [],
    workHours: [{ work_date: '2026-09-01', employee_id: 'e1', device_id: 'carA', hours: 4 }],
    manualDays: [
      { work_date: '2026-09-01', device_id: 'own', sales_yen: 10000, toll_yen: 1000, hours: 3 },
      { work_date: '2026-09-01', device_id: 'carA', sales_yen: 20000, hours: 5 },
    ],
    adjustments: [],
    labels: labels,
    employees: [{ employee_id: 'e1', name: '人1', role: '2種', sort_order: 1, active: true }],
    payrollSettings: {
      period_end_mode: 'thirds',
      period_start_day: 1,
      owner_device_id: 'own',
      pool_mode: 'others_total',
    },
    salesSettings: { toll: true },
  });
}
const L = (ownerRow) => [
  Object.assign({ device_id: 'own', label: 'つかさ', sort_order: 1 }, ownerRow),
  { device_id: 'carA', label: '1466', sort_order: 2, show_in_slip: true },
];
const ids = (cars) => cars.map((c) => c.device_id);

describe('★つかさの 車を 出すかの 判じ（ownerInSlip 1か所）★', () => {
  it('owner_in_slip が true の 時だけ 出す', () => {
    expect(PD.ownerInSlip('own', [{ device_id: 'own', owner_in_slip: true }])).toBe(true);
    expect(PD.ownerInSlip('own', [{ device_id: 'own', owner_in_slip: false }])).toBe(false);
  });
  it('行が 無い・列が 無い（名前だけ 打った）・show_in_slip が true でも 出さない', () => {
    expect(PD.ownerInSlip('own', [])).toBe(false);
    expect(PD.ownerInSlip('own', [{ device_id: 'own', label: 'つかさ' }])).toBe(false);
    expect(PD.ownerInSlip('own', [{ device_id: 'own', show_in_slip: true }])).toBe(false);
  });
  it('持ち主が 決まって いない・行が 文字の true は 出さない', () => {
    expect(PD.ownerInSlip('', [{ device_id: '', owner_in_slip: true }])).toBe(false);
    expect(PD.ownerInSlip('own', [{ device_id: 'own', owner_in_slip: 'true' }])).toBe(false);
    expect(PD.ownerInSlip('own', null)).toBe(false);
  });
});

describe('★明細の 列（carsOf）★', () => {
  it('印 true ⇒ つかさ車が 並び1 で 列に 入る', () => {
    expect(ids(PD.carsOf(ctxOf(L({ owner_in_slip: true }))))).toEqual(['own', 'carA']);
  });
  it('印 false・未設定・show_in_slip true だけ ⇒ 入らない', () => {
    expect(ids(PD.carsOf(ctxOf(L({ owner_in_slip: false }))))).toEqual(['carA']);
    expect(ids(PD.carsOf(ctxOf(L({}))))).toEqual(['carA']);
    expect(ids(PD.carsOf(ctxOf(L({ show_in_slip: true }))))).toEqual(['carA']);
  });
});

describe('★明細の 車ごとの 売上と お金の 数★', () => {
  const on = PD.report(['2026-09-01'], ctxOf(L({ owner_in_slip: true })));
  const off = PD.report(['2026-09-01'], ctxOf(L({ owner_in_slip: false })));
  const cell = (rep) => rep.employees[0].cells.find((c) => c.worked);
  it('印 true ⇒ つかさ車の 列に 売上−経費 9,000・車A 20,000', () => {
    expect(cell(on).carSales).toEqual([9000, 20000]);
  });
  it('印 false ⇒ 車A 20,000 だけ', () => {
    expect(cell(off).carSales).toEqual([20000]);
  });
  it('差引支給・会社に 残る分・売上・給料・会社の 取り分は 1円も 変わらない', () => {
    for (const k of ['harai', 'nokori', 'uriageZen', 'ownerShareTotal', 'staffTotalAll']) {
      expect(on[k], k).toBe(off[k]);
    }
    expect(on.uriageZen).toBe(29000); // 20,000 ＋ 9,000
    expect(cell(on).pay).toBe(cell(off).pay);
  });
});

// ── kyuryo.js の 関数を 切り出して 動かす ──
const SRC = fs.readFileSync(path.join(ROOT, 'js', 'kyuryo.js'), 'utf8');
const BODY = acorn.parse(SRC, { ecmaVersion: 'latest' }).body[0].expression.callee.body.body;
function kiridashi(names) {
  return names
    .map((nm) => {
      const st = BODY.find(
        (s) =>
          (s.type === 'FunctionDeclaration' && s.id.name === nm) ||
          (s.type === 'VariableDeclaration' && s.declarations.some((d) => d.id.name === nm))
      );
      if (!st) throw new Error('★js/kyuryo.js に ' + nm + ' が 無い★');
      return SRC.slice(st.start, st.end);
    })
    .join('\n');
}
const FN = kiridashi([
  'esc',
  'ownerDev',
  'carShowsInSlip',
  'empSlipCars',
  'slipCars',
  '_empHutsuuCars',
  '_empKakushiCars',
  '_empKaishaKumi',
  '_empCarBoxes',
  'EMP_ZENBU_HAZUSHI',
  '_collectEmpCars',
]);

// 人の 箱の 字（_empCarBoxes の 返り）から 偽の 箱を 作る＝document.querySelectorAll の 代わり
function hakoOf(html) {
  const out = [];
  const re = /<input[^>]*data-emp="([^"]*)"[^>]*data-car="([^"]*)"([^>]*)>/g;
  let m;
  while ((m = re.exec(html))) {
    out.push({
      emp: m[1],
      car: m[2],
      checked: / checked/.test(m[3]),
      disabled: / disabled/.test(m[3]),
      getAttribute(a) {
        return a === 'data-car' ? this.car : a === 'data-emp' ? this.emp : null;
      },
    });
  }
  return out;
}

function kyuryo({ labels, employees, owner = 'own', cars }) {
  const sb = {
    window: {},
    PayrollDaily: PD,
    CTX: { settings: { ownerDeviceId: owner } },
    RAW: { labels: labels, employees: employees },
    REP: { cars: cars },
    HAKO: [],
    document: {
      querySelectorAll() {
        return sb.HAKO;
      },
    },
  };
  sb.window.PayrollDaily = PD;
  vm.createContext(sb);
  vm.runInContext(
    FN + '\nthis.F={slipCars,_empCarBoxes,_collectEmpCars,EMP_ZENBU_HAZUSHI,carShowsInSlip};',
    sb
  );
  return sb;
}
const CARS = [
  { device_id: 'own', label: 'つかさ' },
  { device_id: 'c1466', label: '1466' },
  { device_id: 'c4987', label: '4987' },
  { device_id: 'c1173', label: '1173' },
];
// 本番 12-03 の 形：4987 を 車タブで 外した・つかさ 未設定
const LABELS = [
  { device_id: 'own', label: 'つかさ', sort_order: 1, show_in_slip: false },
  { device_id: 'c1466', show_in_slip: true },
  { device_id: 'c4987', show_in_slip: false },
  { device_id: 'c1173', show_in_slip: true },
];
const sc = (sb, emp, cars) =>
  sb.F.slipCars(cars || CARS, emp).map((x) => x.car.device_id + '@' + x.i);

describe('★明細に 出す 車（slipCars）＝車タブが 勝つ★', () => {
  it('人の 指定[1466,4987,1173]・4987 を 車タブで 外した ⇒ 1466・1173（元の 何番目も 持つ）', () => {
    const sb = kyuryo({
      labels: LABELS,
      employees: [{ employee_id: 'e1', slip_cars: ['c1466', 'c4987', 'c1173'] }],
      cars: CARS,
    });
    expect(sc(sb, 'e1')).toEqual(['c1466@1', 'c1173@3']);
  });
  it('指定なし ⇒ 車タブで 出す 車だけ', () => {
    const sb = kyuryo({ labels: LABELS, employees: [{ employee_id: 'e1' }], cars: CARS });
    expect(sc(sb, 'e1')).toEqual(['c1466@1', 'c1173@3']);
  });
  it('指定は 狭める だけ（[1173] ⇒ 1173）・文字の JSON でも 読む', () => {
    const sb = kyuryo({
      labels: LABELS,
      employees: [{ employee_id: 'e1', slip_cars: '["c1173"]' }],
      cars: CARS,
    });
    expect(sc(sb, 'e1')).toEqual(['c1173@3']);
  });
  it('車タブの 行が 無い 車（未設定）は 出す（今までと 同じ）', () => {
    const sb = kyuryo({ labels: [], employees: [{ employee_id: 'e1' }], cars: CARS.slice(1) });
    expect(sc(sb, 'e1', CARS.slice(1))).toEqual(['c1466@0', 'c4987@1', 'c1173@2']);
  });
  it('消された 車が 人の 指定に 残っていても 何も 起きない', () => {
    const sb = kyuryo({
      labels: LABELS,
      employees: [{ employee_id: 'e1', slip_cars: ['kieta', 'c1466'] }],
      cars: CARS,
    });
    expect(sc(sb, 'e1')).toEqual(['c1466@1']);
  });
});

describe('★つかさ車は 人の 指定を 見ない・owner_in_slip の 通り★', () => {
  const lab = (v) =>
    LABELS.map((l) => (l.device_id === 'own' ? Object.assign({}, l, { owner_in_slip: v }) : l));
  for (const [nm, slip] of [
    ['指定に 在る', ['own', 'c1466']],
    ['指定に 無い', ['c1466']],
    ['指定なし', null],
  ]) {
    it(nm + '：印 false ⇒ 出ない／true ⇒ 出る', () => {
      const emp = [{ employee_id: 'e1', slip_cars: slip }];
      expect(sc(kyuryo({ labels: lab(false), employees: emp, cars: CARS }), 'e1')).not.toContain(
        'own@0'
      );
      expect(sc(kyuryo({ labels: lab(true), employees: emp, cars: CARS }), 'e1')).toContain(
        'own@0'
      );
    });
  }
  it('名前だけ 打って 行が 出来た（列 無し）⇒ 出ない', () => {
    const sb = kyuryo({
      labels: [{ device_id: 'own', label: 'つかさ' }],
      employees: [{ employee_id: 'e1' }],
      cars: CARS,
    });
    expect(sb.F.carShowsInSlip('own')).toBe(false);
  });
  it('持ち主を 別の 車に 替えた ⇒ その 車は 黙って 出ない・前の つかさ車は 普通の 車の 決めに 戻る', () => {
    const sb = kyuryo({
      labels: lab(true),
      employees: [{ employee_id: 'e1' }],
      cars: CARS,
      owner: 'c1466',
    });
    expect(sb.F.carShowsInSlip('c1466')).toBe(false); // owner_in_slip を 付けていない
    expect(sb.F.carShowsInSlip('own')).toBe(false); // show_in_slip false の まま
  });
  it('持ち主が 空 ⇒ 普通の 決め（行が 無い 車は 出す）', () => {
    const sb = kyuryo({ labels: [], employees: [], cars: CARS, owner: '' });
    expect(sb.F.carShowsInSlip('own')).toBe(true);
  });
  it('PayrollDaily が 古い 版で ownerInSlip が 無い ⇒ 出さない 側', () => {
    const sb = kyuryo({ labels: lab(true), employees: [], cars: CARS });
    sb.window.PayrollDaily = {};
    sb.PayrollDaily = {};
    expect(sb.F.carShowsInSlip('own')).toBe(false);
  });
});

describe('★人の 箱（描き方と 保存の 判じ）★', () => {
  const emp = (slip) => ({ employee_id: 'e1', slip_cars: slip });
  it('つかさ車の 箱は 出ない・注が 出る', () => {
    const sb = kyuryo({ labels: LABELS, employees: [emp(null)], cars: CARS });
    const h = sb.F._empCarBoxes(emp(null));
    expect(hakoOf(h).map((b) => b.car)).toEqual(['c1466', 'c4987', 'c1173']);
    expect(h).toContain('持ち主の車は 車タブで 決めます');
  });
  it('車タブで 外した 車は 押せない・印なし・字が 出る／指定なしは 出す 車に 印', () => {
    const sb = kyuryo({ labels: LABELS, employees: [emp(null)], cars: CARS });
    const h = sb.F._empCarBoxes(emp(null));
    const b = hakoOf(h);
    expect(b.map((x) => [x.car, x.checked, x.disabled])).toEqual([
      ['c1466', true, false],
      ['c4987', false, true],
      ['c1173', true, false],
    ]);
    expect(h).toContain('（車タブで外しています）');
  });
  it('指定に 4987 が 在っても 外した 車は 印なし', () => {
    const e = emp(['c1466', 'c4987']);
    const sb = kyuryo({ labels: LABELS, employees: [e], cars: CARS });
    expect(hakoOf(sb.F._empCarBoxes(e)).map((x) => x.checked)).toEqual([true, false, false]);
  });
  function atsume(checkedCars, disabledToo) {
    const sb = kyuryo({ labels: LABELS, employees: [emp(null)], cars: CARS });
    sb.HAKO = hakoOf(sb.F._empCarBoxes(emp(null))).map((b) =>
      Object.assign(b, { checked: checkedCars.indexOf(b.car) >= 0 || (disabledToo && b.disabled) })
    );
    return { sb, v: sb.F._collectEmpCars('e1') };
  }
  it('車タブで 出す 組と 同じ ⇒ null（会社の 決まりどおり）', () => {
    expect(atsume(['c1466', 'c1173']).v).toBe(null);
  });
  it('違う 組 ⇒ その 組', () => {
    expect(atsume(['c1173']).v).toEqual(['c1173']);
  });
  it('押せない 箱は 印が 付いていても 読まない', () => {
    expect(atsume(['c1173'], true).v).toEqual(['c1173']);
  });
  it('全部 外す ⇒ 保存しない 印（null に 化けて 全部 出る、に ならない）', () => {
    const { sb, v } = atsume([]);
    expect(v).toBe(sb.F.EMP_ZENBU_HAZUSHI);
    expect(v).not.toBe(null);
  });
});

describe('★倉庫★', () => {
  const OWN = fs.readFileSync(path.join(ROOT, 'supabase', 'apply-k4-owner-in-slip.sql'), 'utf8');
  const CLR = fs.readFileSync(path.join(ROOT, 'supabase', 'apply-k4-slip-cars-clear.sql'), 'utf8');
  it('つかさの 印は 既定 false（入れた 瞬間に 誰の 明細も 変わらない）・窓は security_invoker', () => {
    expect(OWN).toMatch(/add column if not exists owner_in_slip boolean not null default false/);
    expect(OWN).toMatch(/with \(security_invoker = true\)/);
    expect(OWN).toMatch(/show_in_slip, owner_in_slip/);
  });
  it('消す 前に 写しの 表を 作る（順も 写し→消す）', () => {
    const a = CLR.indexOf('create table if not exists daikome.dk_employees_slip_cars_bak_20261203');
    const b = CLR.indexOf('update daikome.dk_employees');
    expect(a).toBeGreaterThan(-1);
    expect(b).toBeGreaterThan(a);
  });
});
