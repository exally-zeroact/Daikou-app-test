'use strict';
// ============================================================
// ★精算の 前に［キャンセル］した 代行の 行と 今日の 合計を 戻す★ 2026-12-18 CAND1（司さん「直せ」）
//   紙＝reports/daikome_cand1_cancel_kyou_v2.md。
//   前は 精算画面（renderFare）で 足した 行と 今日の 合計が、［戻る］→［キャンセル］の 後も 残った
//   （履歴に 無い 乗車・ホームの 数が 多い）。
//   ★本物の 塊を index.html から 切り出して 回す★（renderFare の 保存の 塊・onCancelTrip の 戻しの 塊・
//     _historyDedupeUpsert・_kyouWoKaku・_jouShaKirokuHozon・_kyanseruNoModoshi・_kyouKakinaoshi）。
//   期待値は 手で 書いた 数（前の 乗車 1000m・1000円／今回 5000m・3000円）。
// ============================================================
const fs = require('fs');
const path = require('path');

const H = fs.readFileSync(path.resolve(__dirname, '..', '..', 'index.html'), 'utf8');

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
function kiridasu(hajime, owari) {
  const a = H.indexOf(hajime);
  if (a < 0) throw new Error('塊の 頭が 見つからない: ' + hajime.slice(0, 30));
  const b = H.indexOf(owari, a);
  if (b < 0) throw new Error('塊の 終わりが 見つからない');
  return H.slice(a, b + owari.length);
}

const HOZON = kiridasu(
  '        if (!histSaved) {\n          // ★保存済みの 印は 書けた 時だけ 立てる★',
  '            _kyouMiHozon = false;\n        }'
);
const MODOSHI = kiridasu(
  '        // ★精算画面で 足した 行と 今日の 合計を 戻す★',
  '/* 戻せなくても 取消は 進める（今までと 同じ） */\n        }'
);

const T0 = new Date(2026, 0, 5, 20, 0, 0).getTime();
const TK = T0 + 60 * 60 * 1000; // 今回の 代行の 始まり（数）
const HK = 'daikou_history_' + new Date(T0).toDateString();

function makeSrc(kyou) {
  return `
${tori('_historyDedupeUpsert')}${tori('_kyouWoKaku')}${tori('_jouShaKirokuHozon')}
${tori('_kyanseruNoModoshi')}${tori('_kyouKakinaoshi')}
var histSaved = false, _kyouMiHozon = false, _histHozonShippaiShirase = false;
var todayDist = ${kyou.dist}, todayCount = ${kyou.count}, todayFareYen = ${kyou.fare}, lastGoodTotalM = 0;
var surchargeOn = false, extras = [], discounts = [];
var appState = 'idle';
var shirase = [];
function showToastLong(m) { shirase.push(m); }
var TK = null;
var T0 = ${T0};
var Business = { getState: () => ({ start_time: T0 }), getCurrentTrip: () => ({ start_time: TK }) };
function byouga(s, fare, total) { ${HOZON} }
function torikeshi() { ${MODOSHI} }
function kakutei() { appState = 'fare'; histSaved = false; _histHozonShippaiShirase = false; _kyouMiHozon = false; }
function modoru() { appState = 'driving'; histSaved = false; }
function kuusha() { appState = 'idle'; }
function fareNiSuru() { appState = 'fare'; }
return {
  byouga, torikeshi, kakutei, modoru, kuusha, fareNiSuru, kakinaoshi: _kyouKakinaoshi,
  setTK(k) { TK = k; },
  get st() { return { _kyouMiHozon, todayDist, todayCount, todayFareYen, shirase: shirase.slice() }; },
};
`;
}

function nisemono() {
  const m = new Map();
  let dame = () => false;
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => {
      if (dame(k)) throw new Error('QuotaExceededError');
      m.set(k, v);
    },
    removeItem: (k) => m.delete(k),
    m,
    setDame(f) {
      dame = f;
    },
  };
}

const MAE = JSON.stringify([{ trip_key: 111, distance_m: 1000, fare: 1000 }]);
const MAE_KYOU = { dist: 1000, count: 1, fare: 1000 };
const KARA_KYOU = { dist: 0, count: 0, fare: 0 };

function scen(tk, steps, rireki, kyou) {
  const ls = nisemono();
  if (rireki !== null) ls.m.set(HK, rireki);
  // eslint-disable-next-line no-new-func
  const A = new Function('localStorage', makeSrc(kyou))(ls);
  A.setTK(tk);
  let nageta = 0;
  const kyouNoKiroku = [];
  for (const st of steps) {
    try {
      if (st === 'kakutei') A.kakutei();
      else if (st === 'modoru') A.modoru();
      else if (st === 'torikeshi') A.torikeshi();
      else if (st === 'kuusha') A.kuusha();
      else if (st === 'fare') A.fareNiSuru();
      else if (st === 'kakinaoshi') {
        A.kakinaoshi();
        kyouNoKiroku.push(JSON.parse(ls.getItem('daikou_today') || 'null'));
      } else if (st === 'kowasu') ls.m.set(HK, '壊れた字');
      else if (st.startsWith('dame:')) {
        const k = st.slice(5);
        ls.setDame(
          k === 'nashi' ? () => false : (x) => x === (k === 'rireki' ? HK : 'daikou_today')
        );
      } else if (st.startsWith('byouga'))
        for (let i = 0; i < +st.slice(6); i++) A.byouga({ distance_m: 5000 }, 3000, 3000);
    } catch (_) {
      nageta++;
    }
  }
  let hist = null;
  try {
    hist = JSON.parse(ls.getItem(HK));
  } catch (_) {
    hist = ls.getItem(HK);
  }
  const k = JSON.parse(ls.getItem('daikou_today') || 'null');
  return {
    hist,
    kyou: k ? { dist: k.dist, count: k.count, fare: k.fare } : null,
    mem: { dist: A.st.todayDist, count: A.st.todayCount, fare: A.st.todayFareYen },
    st: A.st,
    nageta,
    kyouNoKiroku,
  };
}

const SEISAN_MODORU_TORIKESHI = ['kakutei', 'byouga3', 'modoru', 'torikeshi'];

describe('★CAND1 精算の 前の［キャンセル］で 行と 今日の 合計を 戻す（12-18）★', () => {
  it('前に 何も 無い 日：精算→戻る→キャンセル＝行 0・今日 0（保存も 手元も）', () => {
    const r = scen(TK, SEISAN_MODORU_TORIKESHI, null, KARA_KYOU);
    expect(r.nageta).toBe(0);
    expect(r.hist).toEqual([]);
    expect(r.kyou).toEqual({ dist: 0, count: 0, fare: 0 });
    expect(r.mem).toEqual({ dist: 0, count: 0, fare: 0 });
    expect(r.st.shirase).toEqual([]);
  });

  it('精算し直し 2回（精算→戻る→精算→戻る）の 後の キャンセルも 0', () => {
    const r = scen(
      TK,
      ['kakutei', 'byouga2', 'modoru', 'kakutei', 'byouga3', 'modoru', 'torikeshi'],
      null,
      KARA_KYOU
    );
    expect(r.hist).toEqual([]);
    expect(r.kyou).toEqual({ dist: 0, count: 0, fare: 0 });
    expect(r.mem).toEqual({ dist: 0, count: 0, fare: 0 });
  });

  it('前の 乗車 1件＋今回 → 前の 1件（1000m・1件・1000円）だけ 残る', () => {
    const mae = scen(TK, ['kakutei', 'byouga3', 'modoru'], MAE, MAE_KYOU);
    // 精算画面で 足された 事の 確かめ（直す 前の 形）
    expect(mae.hist.length).toBe(2);
    expect(mae.mem).toEqual({ dist: 6000, count: 2, fare: 4000 });
    const r = scen(TK, SEISAN_MODORU_TORIKESHI, MAE, MAE_KYOU);
    expect(r.hist).toEqual([{ trip_key: 111, distance_m: 1000, fare: 1000 }]);
    expect(r.kyou).toEqual({ dist: 1000, count: 1, fare: 1000 });
    expect(r.mem).toEqual({ dist: 1000, count: 1, fare: 1000 });
  });

  it('鍵が 無い（start_time が 数で ない）＝何もしない（行も 今日も そのまま・0 に しない）', () => {
    for (const tk of [null, '1767600000000']) {
      const r = scen(tk, SEISAN_MODORU_TORIKESHI, MAE, MAE_KYOU);
      expect(r.hist.length).toBe(2);
      expect(r.kyou).toEqual({ dist: 6000, count: 2, fare: 4000 });
      expect(r.mem).toEqual({ dist: 6000, count: 2, fare: 4000 });
      expect(r.st.shirase).toEqual([]);
    }
  });

  it('履歴が 壊れて 読めない＝何もしない（壊れた 字も 今日も そのまま）', () => {
    const r = scen(TK, ['kakutei', 'byouga3', 'modoru', 'kowasu', 'torikeshi'], MAE, MAE_KYOU);
    expect(r.nageta).toBe(0);
    expect(r.hist).toBe('壊れた字');
    expect(r.kyou).toEqual({ dist: 6000, count: 2, fare: 4000 });
    expect(r.mem).toEqual({ dist: 6000, count: 2, fare: 4000 });
  });

  it('履歴が 書けない＝今日の 合計も 変えない＋知らせ「取消の 記録を 直せませんでした」1回', () => {
    const r = scen(TK, ['kakutei', 'byouga3', 'modoru', 'dame:rireki', 'torikeshi'], MAE, MAE_KYOU);
    expect(r.nageta).toBe(0);
    expect(r.hist.length).toBe(2);
    expect(r.kyou).toEqual({ dist: 6000, count: 2, fare: 4000 });
    expect(r.mem).toEqual({ dist: 6000, count: 2, fare: 4000 });
    expect(r.st.shirase.length).toBe(1);
    expect(r.st.shirase[0]).toMatch(/^取消の 記録を 直せませんでした/);
  });

  it('今日の 合計だけ 書けない＝行は 外し 手元は 戻す・知らせ 1回・空車で 書けるように なったら 書き直す（精算画面の 中では 書かない）', () => {
    const r = scen(
      TK,
      [
        'kakutei',
        'byouga3',
        'modoru',
        'dame:kyou',
        'torikeshi',
        'kuusha',
        'kakinaoshi', // まだ 書けない
        'dame:nashi',
        'fare',
        'kakinaoshi', // 精算画面の 中＝書かない（renderFare が 書く）
        'kuusha',
        'kakinaoshi', // 空車＝書く
      ],
      MAE,
      MAE_KYOU
    );
    expect(r.nageta).toBe(0);
    expect(r.hist).toEqual([{ trip_key: 111, distance_m: 1000, fare: 1000 }]);
    expect(r.st.shirase.length).toBe(1);
    expect(r.st.shirase[0]).toMatch(/^今日の 合計が 保存できませんでした/);
    // 1回目・2回目は 古い 合計（6000m）のまま、3回目で 1000m に 書き直る
    expect(r.kyouNoKiroku.map((k) => k.dist)).toEqual([6000, 6000, 1000]);
    expect(r.kyou).toEqual({ dist: 1000, count: 1, fare: 1000 });
    expect(r.st._kyouMiHozon).toBe(false);
  });

  it('_kyanseruNoModoshi：同じ 鍵 2行は 全部 外す・鍵の 無い 古い 行は 外さない・0 未満は 0', () => {
    const ls = nisemono();
    ls.m.set(
      'h',
      JSON.stringify([
        { trip_key: 5, distance_m: 700, fare: 900 },
        { distance_m: 300, fare: 400 },
        { trip_key: 5, distance_m: 800, fare: 1100 },
        null,
      ])
    );
    // eslint-disable-next-line no-new-func
    const f = new Function(
      'localStorage',
      `${tori('_kyouWoKaku')}${tori('_kyanseruNoModoshi')} return _kyanseruNoModoshi;`
    )(ls);
    const r = f(ls, 'h', 5, { dist: 1000, count: 1, fareYen: 1500, total: 9 });
    expect(r.kekka).toBe('ok');
    expect(r.today).toEqual({ dist: 0, count: 0, fareYen: 0 });
    expect(JSON.parse(ls.getItem('h'))).toEqual([{ distance_m: 300, fare: 400 }, null]);
    // 行が 無い 鍵＝nashi・何も 書かない
    const n = f(ls, 'h', 6, { dist: 1, count: 1, fareYen: 1, total: 0 });
    expect(n.kekka).toBe('nashi');
    // 配列で ない 履歴＝nashi
    ls.m.set('h', '{"x":1}');
    expect(f(ls, 'h', 5, { dist: 1, count: 1, fareYen: 1, total: 0 }).kekka).toBe('nashi');
  });

  it('本物の 置き場：戻しは confirm の 後・Meter を 捨てる 前／書き直しは updateBusinessDashboard の 頭', () => {
    const c = tori('onCancelTrip');
    const iConfirm = c.indexOf("if (!confirm('この代行を取消します。");
    const iModoshi = c.indexOf('_kyanseruNoModoshi(');
    const iMeter = c.indexOf('Meter.stop();');
    expect(iConfirm).toBeGreaterThan(0);
    expect(iModoshi).toBeGreaterThan(iConfirm);
    expect(iMeter).toBeGreaterThan(iModoshi);
    expect(tori('updateBusinessDashboard')).toMatch(
      /^function updateBusinessDashboard\(\) \{\s*(\/\/[^\n]*\n\s*)*if \(typeof _kyouKakinaoshi === 'function'\) _kyouKakinaoshi\(\);/
    );
  });
});
