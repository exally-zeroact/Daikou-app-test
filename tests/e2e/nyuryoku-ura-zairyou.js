// ============================================================
// ★打っている 途中に 描き直さない＝裏で 読む★ の 材料 2027-01-02 Y2（紙 reports/daikome_kotoba_2027-01-01/sadame_y2_ura_v8.md）
//   e2e（nyuryoku-ura.spec.js）と 単体（tests/integration/nyuryoku-ura.test.js）が 同じ 材料・同じ 倉庫の 繋ぎを 使う
//   車A＝1号車（メーター・8/2）／車B＝2号車（手入力・売上 3,000）／車C＝3号車（手入力・売上 10,000）
// ============================================================
const K = require('./nyuryoku-souko.js');

const HI = '2026-08-02';
const TSUGI = '2026-08-03';
const A = K.CAR1;
const B = K.CAR2;
const C = '00000000-0000-4000-9000-0000000000c3';
const SA = '00000000-0000-4000-a000-000000000003'; // 車A の 回（お金が 在る）
const SA2 = '00000000-0000-4000-a000-0000000000b2'; // 車A の 0円の 回（外せる）
const SB = '00000000-0000-4000-a000-0000000000b3'; // 車B に 後から 届く 回

const te = (dev, hi, o) =>
  Object.assign(
    {
      company_id: K.CO,
      work_date: hi,
      device_id: dev,
      sales_yen: 0,
      hours: 0,
      trip_count: 0,
      toll_yen: 0,
      denshi_yen: 0,
    },
    o
  );
const kai = (id, dev, hi, o) =>
  Object.assign(
    {
      shift_id: id,
      company_id: K.CO,
      device_id: dev,
      started_at: hi + 'T02:00:00+00:00',
      ended_at: hi + 'T04:00:00+00:00',
      elapsed_sec: 7200,
      fare_total_yen: 8000,
      trip_count: 2,
      actual_total_m: 5000,
      total_distance_m: 9000,
    },
    o
  );
function zairyou(tweak) {
  return K.zairyou((F) => {
    F.labels.push({ company_id: K.CO, device_id: C, label: '3号車', sort_order: 3 });
    F.shifts = [kai(SA, A, HI)];
    F.workHours = [];
    F.manualDays = [
      te(B, HI, { sales_yen: 3000 }),
      te(C, HI, { sales_yen: 10000 }),
      te(B, TSUGI, { sales_yen: 5000, toll_yen: 700 }),
    ];
    F.meisai = [{ id: 'm1', shift_id: SA, date: HI, name: 'お客', amount: 2000, seq: 1 }];
    F.trips = [
      {
        shift_id: SA,
        seq: 1,
        fare_yen: 1800,
        payment_type: 'cash',
        started_at: HI + 'T02:10:00+00:00',
      },
    ];
    if (tweak) tweak(F);
  });
}
// 0円の 回を 足す（［この回を消す］が 出る）・hazushi＝もう 外して ある（［戻す］が 出る）
const zeroKai = (F, hazushi) =>
  F.shifts.push(
    kai(SA2, A, HI, {
      started_at: HI + 'T05:00:00+00:00',
      ended_at: HI + 'T06:00:00+00:00',
      fare_total_yen: 0,
      trip_count: 0,
      actual_total_m: 0,
      total_distance_m: 0,
      excluded: !!hazushi,
    })
  );

// ★倉庫の 繋ぎ★（頁の 中で 動く：e2e＝page.evaluate／単体＝そのまま）。全部 window の 札で 動かす
//   __q＝書いた 物（kaesu(dou) で 返す・'korobi'＝500・'kireta'＝書けたが 返事が 切れる・'todokazu'＝書けず 切れる・他の 字＝その 符号で 400）／__tomeru＝返事を 試験が 返す
//   __yomi＝画面の 読み（全部の 読み）の 日／__yomiTome＝その 返事を 止める（__yomiQ[i]() で 返す・中身は 読んだ 時の 姿）
//   __yomiDame＝読みが 転ぶ
function tsunagu(w) {
  const S = w.DKSession;
  const moto = S.rest;
  const henji = (ok, st, j) => ({
    ok: ok,
    status: st,
    text: () => Promise.resolve(JSON.stringify(j)),
    json: () => Promise.resolve(j),
  });
  w.__q = [];
  w.__yomi = [];
  w.__yomiQ = [];
  w.__tomeru = w.__yomiTome = w.__yomiDame = false;
  const rpc = (p, b) => {
    const F = w.__F;
    if (p === 'rpc/dk_shift_hazusu') {
      F.shifts.forEach((x) => {
        if (x.shift_id === b.p_shift_id) x.excluded = b.p_hazusu;
      });
      return henji(true, 200, { ok: true });
    }
    const au =
      p === 'rpc/dk_meisai_naosu'
        ? F.meisai.filter((m) => m.id === b.p_meisai_id)[0]
        : F.trips.filter((t) => t.shift_id === b.p_shift_id && t.seq === b.p_seq)[0];
    const k = p === 'rpc/dk_meisai_naosu' ? 'amount' : 'fare_yen';
    if (au[k] !== b.p_hikae) return henji(true, 200, { ok: false, reason: 'chigau' });
    au[k] = b.p_amount;
    return henji(true, 200, { ok: true });
  };
  S.rest = (s, p, o) => {
    p = String(p);
    const m = (o && o.method) || 'GET';
    if (m === 'GET') {
      if (p.indexOf('dk_meisai_gyou?') === 0)
        return Promise.resolve(henji(true, 200, JSON.parse(JSON.stringify(w.__F.meisai))));
      if (p.indexOf('dk_shifts?select=shift_id,device_id') !== 0) return moto(s, p, o);
      w.__yomi.push(p);
      if (w.__yomiDame) return Promise.resolve(henji(false, 500, {}));
      const ima = moto(s, p, o);
      if (!w.__yomiTome) return ima;
      return new Promise((ok) => w.__yomiQ.push(() => ok(ima)));
    }
    if (p === 'rpc/dk_ima') return moto(s, p, o); // 倉庫の 時計＝書く 物で ない
    const x = { p: p, m: m, body: o.body ? JSON.parse(o.body) : null };
    w.__q.push(x);
    return new Promise((ok) => {
      x.kaesu = (dou) => {
        x.kaeshita = true;
        const jikkou = () =>
          p.indexOf('rpc/') === 0 &&
          p !== 'rpc/dk_denshi_uchi_mita' &&
          p !== 'rpc/dk_seikyu_hi' &&
          p.indexOf('rpc/dk_keihi_') !== 0
            ? rpc(p, x.body)
            : moto(s, p, o);
        if (dou === 'korobi') ok(henji(false, 500, {}));
        else if (dou === 'kireta')
          // 書けたが 返事が 切れる
          Promise.resolve(jikkou()).then(() => ok(Promise.reject(new Error('Failed to fetch'))));
        else if (dou === 'todokazu') ok(Promise.reject(new Error('Failed to fetch')));
        else if (dou) ok(henji(false, 400, { code: dou }));
        else ok(jikkou());
      };
      if (!w.__tomeru) x.kaesu();
    });
  };
}

const MATSU = 'ほかの欄を打ち終えると開きます';

module.exports = { HI, TSUGI, A, B, C, SA, SA2, SB, te, kai, zairyou, zeroKai, tsunagu, MATSU };
