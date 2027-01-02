'use strict';
// ============================================================
// ★車種の 倍率・加算は どの 道から 来ても 料金に 効かない（SHASHU）★ 2027-01-02
//   決め（司さん 01-01）＝車種の 割増は 作らない。外車・左ハンドル・MT は 追加料金で 取る。
//   紙＝reports/daikome_shashu_kesu_sadame_v2_2027-01-02.md
//   守りは 2枚：①計算（js/fare-calc.js）が 車種を 読まない ②totonoeru が 車種を 外して 出す。
//   ★期待値は 手で 書いた 数★ 1,000m まで 1,300円・3,000m は ＋100円×5（2000÷420 の 切り上げ）＝1,800円。
//     車種が 効くと 1,000m は 1,300×2＋500＝3,100円・3,000m は 4,100円＝どの 試験でも 違う 数に なる。
//   ★わざと壊して 赤（2027-01-02 実測）★ 計算だけ 戻す ⇒ ①②が 赤／totonoeru だけ 戻す ⇒ a〜c と 掃除の 形が 赤
// ============================================================
const fs = require('fs');
const path = require('path');
const { sekai, ryoukin, imaYomu, BS, HIKAE } = require('../helpers/ryokin-sekai.js');
const ima = require('../../js/fare-calc.js');
const S0 = require('../../js/fare-config-store.js');
// 直す 前（166e5cbd5）の js/fare-calc.js を 1バイトも 変えずに 置いた 見本
//   （段の数え方だけ今の決めに置き換えて読む・2027-01-02）
const { yomuDan } = require('../helpers/mae-dan.js');
const mae = yomuDan(path.join(__dirname, '../fixtures/fare-calc-MAE-2027-01-02.js'));

const SHASHU = {
  vehiclesEnabled: true,
  vehicles: [{ id: 'v1', name: '大', multiplier: 2, addon: 500, default: true }],
};
const ari = (base) => ryoukin(base || 1300, SHASHU);
const HIRU = new Date('2026-07-01T03:00:00Z'); // 水曜 昼12時（日本）
const utsushi = (o) => JSON.parse(JSON.stringify(o));
// 車種が 外れて いるか（箱の 中の 物も 見られる 様に 写して から）
const nashi = (c) => {
  const x = utsushi(c);
  expect([x.vehiclesEnabled, 'vehicles' in x]).toEqual([false, false]);
  return x;
};
// 出て来た 料金表に 車種 id を 渡して 計算した 額
const gaku = (c) => [1000, 3000].map((m) => ima.keisan(m, c, 'v1', new Set(), 0, HIRU));

describe('★計算は 車種を 読まない（変える物 1）★', () => {
  it('① 印・倍率 2・加算 500・車種 id を 直に 渡しても 素の 額', () => {
    const k = (m, c, sur, wait) => ima.keisan(m, c, 'v1', new Set(sur || []), wait || 0, HIRU);
    expect(k(1000, ari())).toBe(1300);
    expect(k(3000, ari())).toBe(1800);
    // 割増 1.5倍・待ち 15分（5分 無料＋10分×100円）・下限とも 一緒に
    const c = ari();
    c.surcharges = [{ id: 's1', name: '雨', rate: 1.5 }];
    c.wait = { enabled: true, freeMins: 5, ratePerMin: 100 };
    expect(k(3000, c, ['s1'], 900)).toBe(3700); // 1800×1.5＋1000
    c.minFare = 4000;
    expect(k(3000, c, ['s1'], 900)).toBe(4000);
  });
  it('①b 変な 車種（倍率 0・負・字・null・配列でない）でも 素の 額で 止まらない', () => {
    const v = (x) => [{ id: 'v1', ...x }];
    const hen = [
      v({ multiplier: 0, addon: 500 }),
      v({ multiplier: -1, addon: -500 }),
      v({ multiplier: '2', addon: '500' }),
      [null, ...v({ multiplier: 2 })],
      null,
      'v1',
      { id: 'v1', multiplier: 2 },
    ];
    hen.forEach((vehicles) => {
      const c = ryoukin(1300, { vehiclesEnabled: true, vehicles });
      expect([JSON.stringify(vehicles), ...gaku(c)]).toEqual([
        JSON.stringify(vehicles),
        1300,
        1800,
      ]);
    });
  });
  it('② 業務の 料金（端末の 業務の 控え）に 直に 在っても、開き直して 乗った 代行は 素の 額', async () => {
    const S = sekai();
    S.hikae(ryoukin(1300));
    S.kotae = { kengai: true };
    const w = S.mado();
    await S.todoku();
    w.hajimeru();
    expect(w.bin()).toBe(1300);
    // 前の 版が 決めた 業務の 料金＝totonoeru を 通らない ただ 1つの 道
    const b = JSON.parse(S.ls.getItem(BS));
    Object.assign(b.ryokin.config, utsushi(SHASHU));
    S.ls.setItem(BS, JSON.stringify(b));
    const m = S.mado();
    await S.todoku();
    const yen = m.noru();
    // 空振りで ない 事：メーターに 印が 入り、車種が 選ばれて いる
    expect([m.M.getFareConfig().vehiclesEnabled, m.M.getVehicleType()]).toEqual([true, 'v1']);
    expect(yen).toBe(1300);
    expect(m.M.calcFare(3000)).toBe(1800);
    expect(S.ayamari).toEqual([]);
  });
});

describe('★料金表から 車種を 外して 出す（変える物 2）★', () => {
  it('a 端末の 古い 写しに 在る → 外れて 出る・次の 代行も 素の 額', async () => {
    const S = sekai();
    S.hikae(ari());
    S.kotae = { kengai: true };
    const w = S.mado();
    await S.todoku();
    expect(JSON.parse(S.ls.getItem(HIKAE)).config.vehiclesEnabled).toBe(true); // 写しには 在る
    expect(gaku(nashi(w.F.yomuOffline().config))).toEqual([1300, 1800]);
    expect(gaku(nashi(w.F.kimeru(null).config))).toEqual([1300, 1800]);
    w.hajimeru();
    expect(w.noru()).toBe(1300);
    expect(w.M.calcFare(3000)).toBe(1800);
  });
  it('b 倉庫の 行に 在る → メーターが 取った 物・焼いた 写し・事務所が 読んだ 物が 外れて いる', async () => {
    const S = sekai();
    S.hikae(ryoukin(1500));
    S.kotae = { kengai: true };
    const w = S.mado();
    await S.todoku();
    const r = await w.toru(ari());
    expect(r.ok).toBe(true);
    expect(gaku(nashi(r.config))).toEqual([1300, 1800]);
    nashi(JSON.parse(S.ls.getItem(HIKAE)).config);
    w.hajimeru();
    expect(w.bin()).toBe(1300);
    w.ctx.fetch = async () => ({ ok: true, json: async () => [{ config: ari() }] });
    const j = await w.F.yomu({}, 'c1');
    expect(j.moto).toBe('souko');
    expect(gaku(nashi(j.config))).toEqual([1300, 1800]);
  });
  it('c ［前の料金に戻す］：前の 記録に 在る → 倉庫へ 送る 物・返る 物が 外れて いる', async () => {
    const S = sekai();
    const w = S.mado();
    const okutta = [];
    w.ctx.fetch = async (url, q) => {
      if (q && q.method === 'POST') okutta.push([url.split('?')[0], JSON.parse(q.body)]);
      const rows = /history\?select=before_config/.test(url)
        ? [{ before_config: ari() }]
        : [{ config: ryoukin(1500) }];
      return { ok: true, json: async () => rows };
    };
    const r = await w.F.modosu({}, 'c1', 'a@b', ima.hyouNoKatachi);
    expect(gaku(nashi(r))).toEqual([1300, 1800]);
    expect(okutta.map((x) => x[0])).toEqual(['dk_fare_config', 'dk_fare_config_history']);
    expect(gaku(nashi(okutta[0][1].config))).toEqual([1300, 1800]);
    nashi(okutta[1][1].after_config);
  });
  it('totonoeru：車種だけ 外す・他の 鍵は 1字も 同じ・渡した 物は 変わらない', () => {
    const c = ari(1700);
    c.tiersEnabled = true;
    c.tiers = [{ from_m: 1000, to_m: null, add_distance_m: 350, add_fare: 120 }];
    c.surcharges = [{ id: 's1', name: '雨', rate: 0.9, active_default: true, color: '#007AFF' }];
    c.autoSurcharges.kikan = [{ id: 'k', name: 'GW', from: '04-29', to: '05-05', rate: 1.3 }];
    c.autoSurcharges.kasanari = 'ookii';
    c.minFare = 1000;
    c.maxFare = 9000;
    c.shiranai = { a: [1, null, 'x'] };
    const moto = JSON.stringify(c);
    const matsu = JSON.parse(moto);
    matsu.vehiclesEnabled = false;
    delete matsu.vehicles;
    expect(JSON.stringify(S0.totonoeru(c))).toBe(JSON.stringify(matsu));
    expect(JSON.stringify(c)).toBe(moto);
    for (const vehicles of [null, 'v1', { id: 'v1' }, 0])
      nashi(S0.totonoeru(ryoukin(1300, { vehiclesEnabled: 'true', vehicles })));
    nashi(S0.totonoeru(null));
  });
});

describe('★車種の 無い 料金表は 直す 前と 1円も 変わらない★', () => {
  const dan = [
    { from_m: 1000, to_m: 5000, add_distance_m: 420, add_fare: 100 },
    { from_m: 5000, to_m: null, add_distance_m: 350, add_fare: 120 },
  ];
  const auto = (x) => ({ autoSurcharges: Object.assign(ryoukin(1).autoSurcharges, x) });
  const night = { enabled: true, from: 22, to: 5, rate: 1.25 };
  const weekend = { enabled: true, rate: 1.1 };
  const winter = { enabled: true, from: '12-15', to: '03-15', rate: 1.15 };
  const sur = { surcharges: ['a', 'b'].map((id, i) => ({ id, name: id, rate: [1.3, 0.9][i] })) };
  const HYOU = {
    素: ryoukin(1300),
    別の額: ryoukin(900, { add_fare: 80, add_distance_m: 333 }),
    丸め1: ryoukin(1300, { rounding: 1, ...sur }),
    丸め50: ryoukin(1300, { rounding: 50, ...sur }),
    段階: ryoukin(1300, { tiersEnabled: true, tiers: dan }),
    段階を切った: ryoukin(1300, { tiersEnabled: false, tiers: dan }),
    下限上限: ryoukin(1300, { minFare: 2000, maxFare: 5000 }),
    割増割引: ryoukin(1300, sur),
    自動: ryoukin(1300, { ...sur, ...auto({ night, weekend, winter }) }),
    一番高い: ryoukin(1300, auto({ night, weekend, winter, kasanari: 'ookii' })),
    足す: ryoukin(1300, auto({ night, weekend, winter, kasanari: 'tasu' })),
    期間: ryoukin(1300, auto({ kikan: [{ from: '06-25', to: '07-05', rate: 1.4 }] })),
    待ち: ryoukin(1300, { ...sur, wait: { enabled: true, freeMins: 3, ratePerMin: 120 } }),
    車種の印が偽: ryoukin(1300, { vehicles: utsushi(SHASHU.vehicles) }),
  };
  const TOKI = {
    昼: HIRU,
    深夜: new Date('2026-07-01T14:30:00Z'), // 23:30
    土曜: new Date('2026-07-04T03:00:00Z'),
    冬の深夜の土曜: new Date('2027-01-02T15:00:00Z'), // 01-03（日）0時
  };
  const kyori = new Set();
  for (let m = 0; m <= 30000; m += 50) kyori.add(m);
  for (const s of [420, 350, 333])
    for (let m = 1000; m <= 30000; m += s) [m - 1, m, m + 1].forEach((x) => kyori.add(x));

  it('0〜30km × 料金表 × 昼・深夜・土日・冬 × 割増 × 待ち（前の 計算と 総当たり）', () => {
    let n = 0;
    const chigau = [];
    for (const [na, c] of Object.entries(HYOU))
      for (const [toki, now] of Object.entries(TOKI))
        for (const s of [[], ['a'], ['a', 'b']])
          for (const wait of [0, 1000])
            for (const m of kyori) {
              const x = [m, c, 'v1', new Set(s), wait, now, null];
              const a = mae.keisan(...x);
              const b = ima.keisan(...x);
              n++;
              if (a !== b || !Number.isFinite(b)) chigau.push([na, toki, s, wait, m, a, b]);
            }
    expect(chigau.slice(0, 5)).toEqual([]);
    expect(n).toBeGreaterThan(300000);
  });
  it('見本は 本当に 直す 前の 物（車種が 効く）・手の 数とも 合う', () => {
    expect(mae.keisan(1000, ari(), 'v1', new Set(), 0, HIRU)).toBe(3100); // 1300×2＋500
    const k = (na, m, toki, s, w) =>
      [mae, ima].map((F) => F.keisan(m, HYOU[na], null, new Set(s || []), w || 0, TOKI[toki]));
    expect(k('素', 30000, '昼')).toEqual([8300, 8300]); // 29000÷420＝69.05→70段
    expect(k('自動', 1000, '深夜')).toEqual([1630, 1630]); // 1300×1.25＝1625→10円 まるめ
    expect(k('待ち', 1000, '昼', ['a'], 600)).toEqual([2530, 2530]); // 1690＋7分×120
  });
  it('追加料金・値引きを 足し引きした 合計も 前と 同じ（画面の 本物の 式）', () => {
    const H = imaYomu('index.html');
    const fn = H.match(/function _discountTotal\(\) \{[\s\S]*?\n {6}\}/);
    const shiki = H.match(
      /(const extraTotal = extras\.reduce\([^;]*;)\s*(const total = Math\.max\([^;]*;)/
    );
    // eslint-disable-next-line no-new-func
    const goukei = new Function(
      'fare',
      'extras',
      'discounts',
      fn[0] + shiki[1] + shiki[2] + 'return total;'
    );
    const g = (F, m) =>
      goukei(
        F.keisan(m, HYOU['素'], 'v1', new Set(), 0, HIRU),
        [{ amount: 500 }, { amount: 1000 }],
        [{ amount: -300 }]
      );
    expect([g(mae, 3000), g(ima, 3000)]).toEqual([3000, 3000]); // 1800＋1500−300
    for (const m of kyori) expect(g(ima, m)).toBe(g(mae, m));
  });
});

describe('★画面に 車種の 料金の 欄が 残って いない★', () => {
  const yomu = (f) => fs.readFileSync(path.join(__dirname, '..', '..', f), 'utf8');
  it('事務所の 料金表：車種の 字も 部品の 名も 0', () => {
    const s = yomu('ryokinhyou.html')
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    expect(s).toContain('id="btnSurAdd"'); // 読めて いる
    expect(s.match(/車種|shashu|vehicle|fVehOn|vehList|btnVehAdd|kakuVeh/gi)).toBe(null);
  });
  it('料金表：消した 後に 呼び先の 無い 名前が 0（2027-01-02 madoAwase まで 消して 頁が 止まった）', () => {
    const { Linter } = require('eslint');
    const html = fs.readFileSync(path.join(__dirname, '../../ryokinhyou.html'), 'utf8');
    const js = [...html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)].map(
      (m) => m[1]
    );
    expect(js.join('').length).toBeGreaterThan(10000); // 読めて いる
    const nai = js.flatMap((c) =>
      new Linter().verify(c, {
        env: { browser: true, es2022: true },
        parserOptions: { ecmaVersion: 2022 },
        rules: { 'no-undef': 2 },
      })
    );
    expect(nai.map((x) => x.message)).toEqual([]);
  });
  it('メーターの 料金設定：車種の 欄・関数・呼び口が 0', () => {
    const s = yomu('index.html');
    expect(s).toContain('_fare_addSurcharge()');
    expect(
      s.match(
        /車種別料金|車種追加|_fare_vehicles|_fare_previewVehicles|_fare_addVehicle|renderVehicles|vehiclesEnabled|fc\.vehicles/g
      )
    ).toBe(null);
  });
});
