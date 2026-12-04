// ============================================================
// ★K3+K5 車を 消す（印の 表 dk_kuruma_kesu）★ 2026-12-04
//
//   司さん「消した物は その月の 終わりまで 月の 画面に 出す・前の データは 消さない」
//   定め＝memory daikome_k3k5_sadame_2026-12-04.md v6（試験の 節を 正解表に した）
//
//   ★字では 見ない・動かして 見る★（kyuryo.js の 関数は acorn で 切り出し vm で 動かす＝K4 の 試験と 同じ）
//   期待値は 手で 出した 数：
//     12/10 に 消した 車 → 期 11/21〜12/20・12/21〜1/20 に 出る／1/21〜2/20 は 出ない（記録が 在れば 出る）
//     番号（車1・車2…）と お金の 数は 消す 前と 1つも 変わらない
// ============================================================
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const acorn = require('acorn');
globalThis.PayrollPeriod = require('../../js/payroll-period.js');
globalThis.DaikoPayroll = require('../../js/daiko-payroll.js');
globalThis.UriageAgg = require('../../js/uriage-agg.js');
globalThis.CarName = require('../../js/car-name.js');
const CN = globalThis.CarName;
const PD = require('../../js/payroll-daily.js');

const ROOT = path.resolve(__dirname, '..', '..');

function hibi(a, b) {
  const out = [];
  const d = new Date(a + 'T00:00:00Z');
  const e = new Date(b + 'T00:00:00Z');
  while (d <= e) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

describe('★月の 末日（tsukiMatsu）★', () => {
  it.each([
    ['2026-12-10', '2026-12-31'],
    ['2026-11-01', '2026-11-30'],
    ['2026-02-15', '2026-02-28'],
    ['2028-02-01', '2028-02-29'],
    ['2026-01-31', '2026-01-31'],
  ])('%s → %s', (d, want) => {
    expect(CN.tsukiMatsu(d)).toBe(want);
  });
});

describe('★印の 読み（kesuMap）★', () => {
  it('日付は 先頭10字・形の 違う 行と 端末の 無い 行は 捨てる', () => {
    expect(
      CN.kesuMap([
        { device_id: 'A', deleted_on: '2026-12-10' },
        { device_id: 'B', deleted_on: '2026-12-01T00:00:00+09:00' },
        { device_id: 'C', deleted_on: '12/10' },
        { device_id: '', deleted_on: '2026-12-10' },
        null,
      ])
    ).toEqual({ A: '2026-12-10', B: '2026-12-01' });
    expect(CN.kesuMap(null)).toEqual({});
  });
});

describe('★出す・出さないの 境（ikiteru）＝見る 範囲の 初日 ≤ 消した 月の 末日★', () => {
  const K = { A: '2026-12-10', M: '2026-12-31', F: '2026-12-01' };
  it.each([
    // [端末, 初日, 記録, 出す]
    ['A', '2026-11-21', false, true], // 消した 日を 含む 期
    ['A', '2026-12-21', false, true], // 次の 期（初日が 消した 月の 中）
    ['A', '2026-12-31', false, true], // 初日＝月末
    ['A', '2027-01-01', false, false], // 翌月の 初日
    ['A', '2027-01-21', false, false], // 1/21〜 の 期
    ['A', '2027-01-21', true, true], // 記録が 在れば 出す
    ['M', '2026-12-31', false, true], // 月末に 消した
    ['M', '2027-01-01', false, false],
    ['F', '2026-12-01', false, true], // 月初に 消した
    ['F', '2026-12-31', false, true],
    ['F', '2027-01-01', false, false],
    ['Z', '2030-01-01', false, true], // 印の 無い 車は 出す
    ['A', '', false, true], // 範囲が 分からない 時は 出す
  ])('%s 初日 %s 記録 %s → %s', (id, s, rec, want) => {
    expect(CN.ikiteru(id, K, s, rec)).toBe(want);
  });
});

describe('★［消す］［戻す］の 返りの 字（kesuKekka）★', () => {
  it.each([
    ['kesu', 200, { ok: true, kesu: 1, seki: 1 }, true, '消しました（記録は消えません）'],
    ['kesu', 200, { ok: true, kesu: 1, seki: 0 }, true, '消しました（記録は消えません）'],
    ['kesu', 200, { ok: true, kesu: 0, seki: 0 }, true, 'もう消してあります'],
    ['modosu', 200, { ok: true }, true, '戻しました。スマホでQRを読み直すと、また送れます'],
    [
      'kesu',
      200,
      { ok: false, reason: 'not_owner' },
      false,
      'この会社の持ち主でないため、できませんでした',
    ],
    [
      'modosu',
      200,
      { ok: false, reason: 'dk_company_off' },
      false,
      'この会社は今止まっています。戻せません（管理者に連絡してください）',
    ],
    [
      'kesu',
      200,
      { ok: false, reason: 'whatever_new' },
      false,
      'うまくいきませんでした。もう一度押してください',
    ],
    ['kesu', 200, { kesu: 1 }, false, 'うまくいきませんでした。もう一度押してください'], // ok が 無い
    ['kesu', 200, { ok: 'true' }, false, 'うまくいきませんでした。もう一度押してください'],
    ['kesu', 200, null, false, 'うまくいきませんでした。もう一度押してください'],
    ['kesu', 404, { ok: true }, false, 'うまくいきませんでした。もう一度押してください'],
    ['kesu', 500, null, false, 'うまくいきませんでした。もう一度押してください'],
    ['kesu', 0, null, false, 'うまくいきませんでした。もう一度押してください'],
  ])('%s %s %j → ok %s', (kind, st, j, ok, ji) => {
    const r = CN.kesuKekka(kind, st, j);
    expect(r.ok).toBe(ok);
    expect(r.ji).toBe(ji);
  });
  it('401 ⇒ ログイン切れの 字（一覧は 変えない）', () => {
    const r = CN.kesuKekka('kesu', 401, { message: 'JWT expired' });
    expect(r.ok).toBe(false);
    expect(r.ji).toContain('ログイン');
  });
  it('★生の 英語を 出さない★', () => {
    [
      [200, { ok: false, reason: 'some_error' }],
      [400, { message: 'invalid input syntax for type uuid' }],
      [500, { message: 'internal' }],
    ].forEach(([st, j]) => {
      expect(CN.kesuKekka('kesu', st, j).ji).not.toMatch(/[A-Za-z]/);
    });
  });
});

describe('★呼び口（kesuYobu）＝網が 切れても 知らない 返りでも 一覧を 変えない★', () => {
  const res = (status, text) => ({ status, text: () => Promise.resolve(text) });
  it('関数の 名前と 引数', async () => {
    const calls = [];
    const post = (p, b) => {
      calls.push([p, JSON.parse(b)]);
      return Promise.resolve(res(200, '{"ok":true,"kesu":1,"seki":1}'));
    };
    expect((await CN.kesuYobu(post, 'kesu', 'co1', 'dev1')).ok).toBe(true);
    expect((await CN.kesuYobu(post, 'modosu', 'co1', 'dev1')).ok).toBe(true);
    expect(calls).toEqual([
      ['rpc/dk_kuruma_kesu', { p_company_id: 'co1', p_device_id: 'dev1' }],
      ['rpc/dk_kuruma_modosu', { p_company_id: 'co1', p_device_id: 'dev1' }],
    ]);
  });
  it.each([
    [
      'post が 投げる',
      () => {
        throw new Error('x');
      },
    ],
    ['網が 切れる（reject）', () => Promise.reject(new TypeError('Failed to fetch'))],
    [
      '本文が 読めない',
      () => Promise.resolve({ status: 200, text: () => Promise.reject(new Error('x')) }),
    ],
    ['JSON で ない', () => Promise.resolve(res(200, '<html>'))],
    ['返りが 空', () => Promise.resolve(null)],
    ['知らない reason', () => Promise.resolve(res(200, '{"ok":false,"reason":"zzz"}'))],
  ])('%s ⇒ ok:false・もう一度押しての 字', async (_, post) => {
    const r = await CN.kesuYobu(post, 'kesu', 'co1', 'dev1');
    expect(r.ok).toBe(false);
    expect(r.ji).toBe('うまくいきませんでした。もう一度押してください');
  });
});

// ── 給料の 明細の 列（payroll-daily）──
//   車 A（4987）・B（1466）・C（名前 無し）。B を 12/10 に 消した。
const A = 'devA';
const B = 'devB';
const C = 'devC';
const LABELS = [
  { device_id: A, label: '4987', sort_order: 1, show_in_slip: true },
  { device_id: B, label: '1466', sort_order: 2, show_in_slip: true },
  { device_id: C, sort_order: 3, show_in_slip: true },
];
function ctxOf({ kesu, kesuDame, manualDays, shifts } = {}) {
  return PD.buildCtx({
    shifts: shifts || [],
    edits: [],
    workHours: [{ work_date: '2026-12-05', employee_id: 'e1', device_id: A, hours: 4 }],
    manualDays: manualDays || [
      { work_date: '2026-12-05', device_id: A, sales_yen: 20000, hours: 5 },
      { work_date: '2026-12-05', device_id: B, sales_yen: 10000, hours: 3 },
      { work_date: '2026-12-05', device_id: C, sales_yen: 5000, hours: 2 },
    ],
    adjustments: [],
    labels: LABELS,
    employees: [{ employee_id: 'e1', name: '人1', role: '2種', sort_order: 1, active: true }],
    payrollSettings: { period_end_mode: 'thirds', period_start_day: 21, pool_mode: 'others_total' },
    salesSettings: {},
    kesu: kesu,
    kesuDame: kesuDame,
  });
}
const KESU_B = [{ device_id: B, deleted_on: '2026-12-10' }];
const ids = (cars) => cars.map((c) => c.device_id);
const lab = (cars) => cars.map((c) => c.device_id + '=' + c.label);
const KI1 = hibi('2026-11-21', '2026-12-20');
const KI2 = hibi('2026-12-21', '2027-01-20');
const KI3 = hibi('2027-01-21', '2027-02-20');

describe('★締めの 段（21日 始まりの 期）★', () => {
  it('消した 期・次の 期は 出る／その 次の 期から 出ない', () => {
    const ctx = ctxOf({ kesu: KESU_B });
    expect(ids(PD.report(KI1, ctx).cars)).toEqual([A, B, C]);
    expect(ids(PD.report(KI2, ctx).cars)).toEqual([A, B, C]);
    expect(ids(PD.report(KI3, ctx).cars)).toEqual([A, C]);
  });
  it('その 期に 記録（手入れの 日）が 在れば 出る', () => {
    const ctx = ctxOf({
      kesu: KESU_B,
      manualDays: [{ work_date: '2027-01-25', device_id: B, sales_yen: 1000, hours: 1 }],
    });
    expect(ids(PD.report(KI3, ctx).cars)).toEqual([A, B, C]);
  });
  it('★外した（excluded）勤務だけ★では 記録に 数えない', () => {
    const ctx = ctxOf({
      kesu: KESU_B,
      shifts: [
        {
          shift_id: 's1',
          device_id: B,
          started_at: '2027-01-25T10:00:00+09:00',
          ended_at: '2027-01-25T12:00:00+09:00',
          excluded: true,
        },
      ],
    });
    expect(ids(PD.report(KI3, ctx).cars)).toEqual([A, C]);
  });
  it('★人の 時数（dk_work_hours）が 在る 車も 記録に 数える★', () => {
    const ctx = ctxOf({ kesu: [{ device_id: A, deleted_on: '2026-11-01' }] });
    // 期1 には A の 時数（12/05）が 在る ⇒ 出る
    expect(ids(PD.report(KI1, ctx).cars)).toContain(A);
  });
});

describe('★番号と 列の 名前は 消す 前と 同じ★', () => {
  it.each([
    ['過去の 期', KI1],
    ['消した 月の 期', KI2],
    ['後の 期', KI3],
  ])('%s：残る 車の 名前（名前の 無い 車の「車N」も）が 変わらない', (_, ki) => {
    const mae = lab(PD.report(ki, ctxOf()).cars);
    const ato = lab(PD.report(ki, ctxOf({ kesu: KESU_B })).cars);
    // 消した 車を 除けば 1つも 違わない
    expect(ato).toEqual(mae.filter((x) => ato.indexOf(x) >= 0 || !x.startsWith(B + '=')));
    ato.forEach((x) => expect(mae).toContain(x));
    expect(CN.hasUuid(ato.join(' '))).toBe(false);
  });
  it('carsZen は 絞る 前の 並び（消しても 全部）', () => {
    const r = PD.report(KI3, ctxOf({ kesu: KESU_B }));
    expect(ids(r.carsZen)).toEqual([A, B, C]);
    expect(lab(r.carsZen)).toEqual(lab(PD.report(KI3, ctxOf()).cars));
  });
  it('日を 渡さない carsOf は 絞らない', () => {
    expect(ids(PD.carsOf(ctxOf({ kesu: KESU_B })))).toEqual([A, B, C]);
  });
});

describe('★お金の 数は 1円も 変わらない★', () => {
  it.each([
    ['期1', KI1],
    ['期3', KI3],
  ])('%s', (_, ki) => {
    const mae = PD.report(ki, ctxOf());
    const ato = PD.report(ki, ctxOf({ kesu: [{ device_id: A, deleted_on: '2026-10-01' }] }));
    for (const k of ['harai', 'nokori', 'uriageZen', 'ownerShareTotal', 'staffTotalAll']) {
      expect(ato[k], k).toBe(mae[k]);
    }
    expect(ato.employees.map((e) => e.totalPay)).toEqual(mae.employees.map((e) => e.totalPay));
  });
  it('期1 の 売上 35,000（手で 出した 数）', () => {
    expect(PD.report(KI1, ctxOf({ kesu: KESU_B })).uriageZen).toBe(35000);
  });
});

describe('★印が 読めない 時（kesuDame）★', () => {
  it('印0 として 並べる＝消した 車も 出る', () => {
    const ctx = ctxOf({ kesu: KESU_B, kesuDame: true });
    expect(ctx.kesuDame).toBe(true);
    expect(ctx.kesu).toEqual({});
    expect(ids(PD.report(KI3, ctx).cars)).toEqual([A, B, C]);
  });
  it('★MS（明細と PDF の 門）に 入れない★＝印の 読みは KESU_YOMI だけで 数え LOAD に 足さない', () => {
    const SRC = fs.readFileSync(path.join(ROOT, 'js', 'kyuryo.js'), 'utf8');
    expect(SRC).toMatch(
      /DKSession\.softList\(\s*SESS,\s*kaishaDake\('dk_kuruma_kesu_mado[^']*'\),\s*KESU_YOMI\s*\)/
    );
    expect(SRC).not.toMatch(/LOAD\.(tried|failed) \+= KESU_YOMI/);
    expect(SRC).not.toMatch(/dk_kuruma_kesu_mado[^\n]*\bMS\b/);
  });
});

// ── 人ごとの 車の 箱（kyuryo.js を 切り出す）──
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
  '_empHutsuuCars',
  '_empKakushiCars',
  '_empKaishaKumi',
  '_empCarBoxes',
  'EMP_ZENBU_HAZUSHI',
  '_collectEmpCars',
]);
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
const ZEN = [
  { device_id: 'c1466', label: '1466' },
  { device_id: 'c4987', label: '4987' },
  { device_id: 'c1173', label: '1173' },
];
// 4987 を 消して 月が 過ぎた＝REP.cars に 無く carsZen に 在る
const MIERU = [ZEN[0], ZEN[2]];
function kyuryo({ labels, slip }) {
  const sb = {
    window: {},
    PayrollDaily: PD,
    CTX: { settings: { ownerDeviceId: '' } },
    RAW: { labels: labels, employees: [{ employee_id: 'e1', slip_cars: slip }] },
    REP: { cars: MIERU, carsZen: ZEN },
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
    FN + '\nthis.F={_empCarBoxes,_collectEmpCars,_empKakushiCars,EMP_ZENBU_HAZUSHI};',
    sb
  );
  return sb;
}
const LB_ON = [
  { device_id: 'c1466', show_in_slip: true },
  { device_id: 'c4987', show_in_slip: true },
  { device_id: 'c1173', show_in_slip: true },
];
const LB_4987_OFF = [
  { device_id: 'c1466', show_in_slip: true },
  { device_id: 'c4987', show_in_slip: false },
  { device_id: 'c1173', show_in_slip: true },
];
function hozon(sb, kaeru) {
  const html = sb.F._empCarBoxes({ employee_id: 'e1' });
  sb.HAKO = hakoOf(html);
  if (kaeru) kaeru(sb.HAKO);
  const v = sb.F._collectEmpCars('e1');
  return v === sb.F.EMP_ZENBU_HAZUSHI ? 'ZENBU_HAZUSHI' : v === null ? null : Array.from(v);
}

describe('★人ごとの 箱（隠した 車を 黙って 外さない・null に 化けない）★', () => {
  it('隠した 車は 箱に 出ない', () => {
    const sb = kyuryo({ labels: LB_ON, slip: null });
    expect(hakoOf(sb.F._empCarBoxes({ employee_id: 'e1' })).map((h) => h.car)).toEqual([
      'c1466',
      'c1173',
    ]);
    expect(Array.from(sb.F._empKakushiCars())).toEqual(['c4987']);
  });
  it('null の 人が そのまま 保存 ⇒ null（会社の 決まりどおりに 戻れる）', () => {
    expect(hozon(kyuryo({ labels: LB_ON, slip: null }))).toBe(null);
  });
  it('★前 null＋隠した 車を 車タブで 外していた ⇒ 保存後も null★', () => {
    expect(hozon(kyuryo({ labels: LB_4987_OFF, slip: null }))).toBe(null);
  });
  it('★隠した 車を 外していた 人（[1466,1173]）⇒ そのまま 保存で 同じ 組（null に 化けない）★', () => {
    expect(hozon(kyuryo({ labels: LB_ON, slip: ['c1466', 'c1173'] }))).toEqual(['c1466', 'c1173']);
  });
  it('隠した 車を 付けていた 人（[1466,4987]）⇒ 4987 は 残る', () => {
    expect(hozon(kyuryo({ labels: LB_ON, slip: ['c1466', 'c4987'] }))).toEqual(['c1466', 'c4987']);
  });
  it('null の 人が 1173 を 外す ⇒ [1466,4987]（隠した 車は 会社の 組から 足す）', () => {
    const v = hozon(kyuryo({ labels: LB_ON, slip: null }), (h) => {
      h.find((x) => x.car === 'c1173').checked = false;
    });
    expect(v).toEqual(['c1466', 'c4987']);
  });
  it('null の 人が 1173 を 外す・4987 は 車タブで 外し ⇒ [1466]', () => {
    const v = hozon(kyuryo({ labels: LB_4987_OFF, slip: null }), (h) => {
      h.find((x) => x.car === 'c1173').checked = false;
    });
    expect(v).toEqual(['c1466']);
  });
  it('見える 箱を 全部 外す ⇒ 送らない（全部 外しの 印）', () => {
    const v = hozon(kyuryo({ labels: LB_ON, slip: ['c1466', 'c4987'] }), (h) => {
      h.forEach((x) => (x.checked = false));
    });
    expect(v).toBe('ZENBU_HAZUSHI');
  });
});
