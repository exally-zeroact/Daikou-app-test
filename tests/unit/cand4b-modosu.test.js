'use strict';
// ============================================================
// ★CAND4b 控えから 入力を 戻す・知らせる★ 2026-12-18（紙＝reports/daikome_cand4b_modosu_v1.md）
//   落ちて 開き直すと 追加・値引き・割増が 消え、客の 額が 変わっていた。
//   ★本物を 回す★：js/meter.js（require）と index.html の _nyuuryokuWoModosu／
//     _nyuuryokuNoShirase／_restoreMeterSnapshot を 切り出す。
//   期待値は 手で 書いた 数（5,000m 既定料金 2,300円 → 新割増×1.5＝3,450 → 旧割増×1.2＝4,140
//     ＋追加1,000 −値引き500＝4,640円）。自動割増は 無し（既定 OFF）。
// ============================================================
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const H = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const METER_JS_PATH = path.join(ROOT, 'js', 'meter.js');

function tori(name) {
  const i = H.indexOf('function ' + name + '(');
  if (i < 0) throw new Error(name + ' が 見つからない');
  let d = 0;
  for (let j = H.indexOf('{', i); j < H.length; j++) {
    if (H[j] === '{') d++;
    else if (H[j] === '}' && --d === 0) return H.slice(i, j + 1);
  }
  throw new Error(name + ' の 終わりが 見つからない');
}
const SRC = [
  tori('_nyuuryokuNoHikae'),
  tori('_nyuuryokuWoModosu'),
  tori('_nyuuryokuNoShirase'),
  tori('_restoreMeterSnapshot'),
  tori('_discountTotal'),
  tori('_modosenaiShiraseWoKesu'),
].join('\n');

function loadMeter() {
  delete require.cache[require.resolve(METER_JS_PATH)];
  return require(METER_JS_PATH);
}

function makeLS() {
  const store = Object.create(null);
  return {
    store,
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => {
      store[k] = String(v);
    },
    removeItem: (k) => {
      delete store[k];
    },
  };
}

const SURCHARGES = [
  { id: 'night1', name: '深夜', rate: 1.5 },
  { id: 'rain', name: '雨', rate: 1.1, active_default: true },
];

// index.html の 変数（let）と 本物の 関数を 1つの 箱に 置く
function hako({ enabled = true, rate = 1.2, surcharges = SURCHARGES, meterPersist } = {}) {
  const Meter = loadMeter();
  Meter.setFareConfig({ surcharges });
  // Meter.start と 同じ 既定（active_default を ON）＝本物の start は 走行の 箱が 要るので 印だけ 合わせる
  Meter.getActiveSurcharges().forEach((id) => Meter.setSurchargeActive(id, false));
  surcharges.forEach((s) => s.active_default && Meter.setSurchargeActive(s.id, true));
  const ls = makeLS();
  const win = {};
  const toasts = [];
  const drawn = [];
  // 戻せなかった 知らせの 箱（12-18 押すまで 消えない 専用の 箱）
  const hakoEl = { classList: new Set() };
  const jiEl = { textContent: '' };
  hakoEl.classList.add = hakoEl.classList.add.bind(hakoEl.classList);
  hakoEl.classList.remove = hakoEl.classList.delete.bind(hakoEl.classList);
  const document = {
    getElementById: (id) =>
      id === 'modosenaiShirase' ? hakoEl : id === 'modosenaiShiraseJi' ? jiEl : null,
  };
  const box = () => ({ mieru: hakoEl.classList.has('show'), ji: jiEl.textContent });
  const mk = new Function(
    'document',
    'Meter',
    'localStorage',
    'window',
    'showToastLong',
    'renderExtras',
    'renderDiscounts',
    'updateSurchargeBadge',
    'renderSurchargeButtons',
    'MeterPersist',
    '_meterCtx',
    'dlog',
    'appState',
    'onSend',
    `let extras = [];
     let discounts = [];
     let surchargeOn = false;
     let surchargeEnabled = ${enabled};
     let surchargeRate = ${rate};
     ${SRC}
     return {
       _nyuuryokuNoHikae, _nyuuryokuWoModosu, _nyuuryokuNoShirase, _restoreMeterSnapshot,
       _modosenaiShiraseWoKesu,
       ireru(e, d, on) { extras = e; discounts = d; surchargeOn = on; },
       get: () => ({ extras, discounts, surchargeOn }),
       goukei(distanceM) {
         let fare = Meter.calcFare(distanceM);
         if (surchargeOn) fare = Math.round(fare * surchargeRate);
         const extraTotal = extras.reduce((a, b) => a + b.amount, 0);
         return Math.max(0, fare + extraTotal - _discountTotal());
       },
     };`
  );
  const api = mk(
    document,
    Meter,
    ls,
    win,
    (m) => toasts.push(m),
    () => drawn.push('extras'),
    () => drawn.push('discounts'),
    () => drawn.push('badge'),
    () => drawn.push('buttons'),
    meterPersist,
    () => ({}),
    () => {},
    'driving',
    () => {}
  );
  return { api, Meter, ls, win, toasts, drawn, box };
}

// 落ちる 前の 端末で 書いた 控え（4a の 本物の 書き手で 作る）
function hikaeWoTsukuru(henkou) {
  const a = hako();
  a.Meter.setSurchargeActive('rain', false);
  a.Meter.setSurchargeActive('night1', true);
  a.api.ireru([{ name: '高速代', amount: 1000 }], [{ name: '常連', amount: 500 }], true);
  const n = a.api._nyuuryokuNoHikae();
  if (henkou) henkou(n);
  const saved = { distance_m: 5000, fare_yen: 4640, saved_at: Date.now(), nyuuryoku: n };
  return { saved, raw: JSON.stringify(saved), maeNoGoukei: a.api.goukei(5000) };
}

describe('CAND4b 控えから 入力を 戻す', () => {
  it('全部 戻る＝合計が 手で 書いた 4,640円・知らせ 無し・画面を 描く', () => {
    const h = hikaeWoTsukuru();
    expect(h.maeNoGoukei).toBe(4640);
    const b = hako();
    expect(b.api.goukei(5000)).not.toBe(4640); // 直す 前の 姿＝消えて 額が 変わる
    b.api._nyuuryokuWoModosu(h.saved, h.raw);
    expect(b.api.goukei(5000)).toBe(4640);
    expect(b.api.get()).toEqual({
      extras: [{ name: '高速代', amount: 1000 }],
      discounts: [{ name: '常連', amount: 500 }],
      surchargeOn: true,
    });
    expect(b.Meter.getActiveSurcharges()).toEqual(['night1']);
    expect(b.win._nyuuryokuModosenai).toBeUndefined();
    expect(b.ls.getItem('daikou_driving_state_modosenai')).toBeNull();
    expect(b.drawn).toEqual(['extras', 'discounts', 'badge', 'buttons']);
  });
  it('古い 控え（nyuuryoku 無し）＝今まで 通り・知らせ 無し', () => {
    const b = hako();
    b.api._nyuuryokuWoModosu({ distance_m: 5000, saved_at: 1 }, '{}');
    expect(b.api.get()).toEqual({ extras: [], discounts: [], surchargeOn: false });
    expect(b.Meter.getActiveSurcharges()).toEqual(['rain']);
    expect(b.win._nyuuryokuModosenai).toBeUndefined();
  });
  it('amount が "abc"＝知らせ・他は 戻る・元の 字を 写す', () => {
    const h = hikaeWoTsukuru((n) => n.extras.push({ name: '壊れ', amount: 'abc' }));
    const b = hako();
    b.api._nyuuryokuWoModosu(h.saved, h.raw);
    expect(b.api.get().extras).toEqual([{ name: '高速代', amount: 1000 }]);
    expect(b.api.goukei(5000)).toBe(4640);
    expect(b.win._nyuuryokuModosenai).toBe(true);
    expect(b.ls.getItem('daikou_driving_state_modosenai')).toBe(h.raw);
  });
  it('追加が 負＝知らせ（打つ 所と 同じく 0 以上だけ）', () => {
    const h = hikaeWoTsukuru((n) => n.extras.push({ name: '負', amount: -300 }));
    const b = hako();
    b.api._nyuuryokuWoModosu(h.saved, h.raw);
    expect(b.api.get().extras).toEqual([{ name: '高速代', amount: 1000 }]);
    expect(b.win._nyuuryokuModosenai).toBe(true);
  });
  it('設定に 無い id＝知らせ・他は 戻る', () => {
    const h = hikaeWoTsukuru((n) => {
      n.surcharge_ids.push('kieta');
      n.surcharge_rates.kieta = 2;
    });
    const b = hako();
    b.api._nyuuryokuWoModosu(h.saved, h.raw);
    expect(b.Meter.getActiveSurcharges()).toEqual(['night1']);
    expect(b.api.goukei(5000)).toBe(4640);
    expect(b.win._nyuuryokuModosenai).toBe(true);
  });
  it('ids []＝既定 ON も 外れる・知らせ 無し', () => {
    const h = hikaeWoTsukuru((n) => {
      n.surcharge_ids = [];
      n.surcharge_rates = {};
    });
    const b = hako();
    expect(b.Meter.getActiveSurcharges()).toEqual(['rain']);
    b.api._nyuuryokuWoModosu(h.saved, h.raw);
    expect(b.Meter.getActiveSurcharges()).toEqual([]);
    expect(b.win._nyuuryokuModosenai).toBeUndefined();
  });
  it('新割増の 倍率が 変わった＝知らせ・その id は 戻さない', () => {
    const h = hikaeWoTsukuru();
    const b = hako({
      surcharges: [
        { id: 'night1', name: '深夜', rate: 1.3 },
        { id: 'rain', name: '雨', rate: 1.1, active_default: true },
      ],
    });
    b.api._nyuuryokuWoModosu(h.saved, h.raw);
    expect(b.Meter.getActiveSurcharges()).toEqual([]);
    expect(b.win._nyuuryokuModosenai).toBe(true);
  });
  it('旧割増の 率が 変わった＝戻しは する・知らせ', () => {
    const h = hikaeWoTsukuru();
    const b = hako({ rate: 1.3 });
    b.api._nyuuryokuWoModosu(h.saved, h.raw);
    expect(b.api.get().surchargeOn).toBe(true);
    expect(b.win._nyuuryokuModosenai).toBe(true);
  });
  it('surchargeEnabled false＝旧割増は 戻さず 知らせ', () => {
    const h = hikaeWoTsukuru();
    const b = hako({ enabled: false });
    b.api._nyuuryokuWoModosu(h.saved, h.raw);
    expect(b.api.get().surchargeOn).toBe(false);
    expect(b.win._nyuuryokuModosenai).toBe(true);
  });
  it('ok:false・v違い・形違い・null＝知らせ', () => {
    const kata = [
      { v: 1, ok: false },
      {
        v: 2,
        ok: true,
        extras: [],
        discounts: [],
        surcharge_on: false,
        surcharge_ids: [],
        surcharge_rates: {},
      },
      {
        v: 1,
        ok: true,
        extras: [],
        discounts: [],
        surcharge_on: 'yes',
        surcharge_ids: [],
        surcharge_rates: {},
      },
      null,
    ];
    for (const n of kata) {
      const b = hako();
      const saved = { distance_m: 1, saved_at: 1, nyuuryoku: n };
      b.api._nyuuryokuWoModosu(saved, JSON.stringify(saved));
      expect(b.win._nyuuryokuModosenai).toBe(true);
      expect(b.api.get()).toEqual({ extras: [], discounts: [], surchargeOn: false });
    }
  });
});

describe('CAND4b 知らせ（1か所・1回）', () => {
  it('ok:false＋メーター控え 無し＝知らせ 1回（2回 呼んでも 1回）', () => {
    const b = hako();
    b.api._nyuuryokuWoModosu({ nyuuryoku: { v: 1, ok: false } }, 'x');
    b.api._nyuuryokuNoShirase();
    expect(b.box()).toEqual({
      mieru: true,
      ji: '追加料金・値引き・割増の一部を戻せませんでした。精算画面で確かめて下さい',
    });
    b.api._modosenaiShiraseWoKesu();
    b.api._nyuuryokuNoShirase(); // 2回目は 出さない
    expect(b.box().mieru).toBe(false);
    // 5秒で 消える #toast には 出さない（他の 知らせに 上書きされない 箱だけ）
    expect(b.toasts).toEqual([]);
  });
  it('ok:false＋「前回の続きから」有り＝1つの 文で 1回', () => {
    const mp = {
      restore: () => ({
        restored: true,
        fare_restored: true,
        notice: '前回の続きから 1,850円 / 5.3km',
      }),
    };
    const b = hako({ meterPersist: mp });
    b.api._nyuuryokuWoModosu({ nyuuryoku: { v: 1, ok: false } }, 'x');
    b.api._restoreMeterSnapshot();
    b.api._nyuuryokuNoShirase();
    expect(b.toasts).toEqual([]);
    expect(b.box()).toEqual({
      mieru: true,
      ji: '前回の続きから 1,850円 / 5.3km\n追加料金・値引き・割増の一部を戻せませんでした。精算画面で確かめて下さい',
    });
  });
  it('戻せた 時は「前回の続きから」だけ（今まで 通り）', () => {
    const mp = {
      restore: () => ({
        restored: true,
        fare_restored: true,
        notice: '前回の続きから 1,850円 / 5.3km',
      }),
    };
    const h = hikaeWoTsukuru();
    const b = hako({ meterPersist: mp });
    b.api._nyuuryokuWoModosu(h.saved, h.raw);
    b.api._restoreMeterSnapshot();
    b.api._nyuuryokuNoShirase();
    expect(b.toasts).toEqual(['前回の続きから 1,850円 / 5.3km']);
    expect(b.box().mieru).toBe(false);
  });
  it('次の 代行開始で 箱を 消す', () => {
    const st = H.indexOf("localStorage.removeItem('daikou_driving_state_modosenai');");
    expect(st).toBeGreaterThan(0);
    expect(H.slice(st, st + 300)).toContain('_modosenaiShiraseWoKesu();');
    expect(H).toContain('id="modosenaiShiraseTojiru"');
    expect(H).toContain('onclick="_modosenaiShiraseWoTojiru()"');
  });
  it('起動の 塊の 外で 呼ぶ（Business.load が こけても 通る）・戻しは Meter.start の 直後', () => {
    const blk = H.indexOf("console.error('[Business] init error:', e);");
    const call = H.indexOf('_nyuuryokuNoShirase();', blk);
    expect(blk).toBeGreaterThan(0);
    expect(call - blk).toBeLessThan(200);
    const st = H.indexOf('function checkDrivingRestore()');
    const seg = H.slice(st, st + 1500);
    expect(seg.indexOf('_nyuuryokuWoModosu(saved, raw);')).toBeGreaterThan(
      seg.indexOf('Meter.start();')
    );
  });
});
