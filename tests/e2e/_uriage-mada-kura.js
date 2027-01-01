// ★作り物の 倉庫＝経費を 書く 分★（売上表の「まだの字」の 試験・e2e と vitest の 両方が 使う）2027-01-02 T3
//   読みは _kane-kura.js。書きは ★着いた 順に・送った 物だけ★ 行へ 重ねる（本物の merge-duplicates／dk_keihi_kai と 同じ）
//   window.__okuri＝送った 物（順）。kaesu('ok'｜'ng'＝倉庫に 入らず 失敗｜'todoita'＝倉庫に 入って 返事だけ 失敗)
//   window.__jidou＝'ok' 等＝すぐ 返す／''＝試験が 返すまで 待つ
//   頁を 読み込み直しても 書いた 物は 残る（sessionStorage）
const { kuraJi } = require('./_kane-kura.js');

const CO = '11111111-2222-3333-4444-555555555555';
const co = { company_id: CO, name: '見張り用' };
const IMA = '2026-12-15T12:00:00+09:00';
const kai = (id, dev, hi, yen) => ({
  shift_id: id,
  company_id: CO,
  device_id: dev,
  started_at: hi + 'T20:00:00+09:00',
  ended_at: hi + 'T23:00:00+09:00',
  elapsed_sec: 10800,
  fare_total_yen: yen,
  trip_count: 1,
  actual_total_m: 1000,
  total_distance_m: 2000,
  excluded: false,
  denshi_meter_yen: null,
  denshi_uchi_ochi_at: null,
});
const gyou = (id, o) =>
  Object.assign(
    {
      shift_id: id,
      company_id: CO,
      toll_yen: 0,
      bridge_yen: 0,
      other_yen: 0,
      expenses: {},
      hours: null,
      denshi_yen: null,
      seikyu_yen: null,
      seikyu_mita: null,
      denshi_uchi_yen: null,
      denshi_uchi_kieta: null,
      uriage_yen: null,
      uriage_at: null,
    },
    o
  );
const kind = (id, label, n) => ({
  company_id: CO,
  kind_id: id,
  label,
  sort_order: n,
  active: true,
  deleted_at: null,
  pay_how: 'atobarai',
});

// 12月：1号車 12/3 10,000円・12/4 8,000円／2号車 12/5 9,000円（高速 300）。11月：1号車 11/10 5,000円
function zai(o) {
  return Object.assign(
    {
      dk_shifts: [
        kai('n1', 'd1', '2026-11-10', 5000),
        kai('s1', 'd1', '2026-12-03', 10000),
        kai('s2', 'd1', '2026-12-04', 8000),
        kai('s3', 'd2', '2026-12-05', 9000),
      ],
      dk_shift_edits: [gyou('s1'), gyou('s3', { toll_yen: 300 })],
      dk_manual_days: [],
      dk_device_labels: [
        { company_id: CO, device_id: 'd1', label: '1号車', sort_order: 1 },
        { company_id: CO, device_id: 'd2', label: '2号車', sort_order: 2 },
      ],
      dk_expense_kinds: [
        kind('toll', '高速', 10),
        kind('bridge', '橋', 20),
        kind('kwash', '洗車', 30),
        kind('kpark', '駐車', 40),
      ],
      dk_sales_settings: [{ company_id: CO, kaisha_shime_hi: null }],
      dk_payroll_settings: [],
      dk_month_extras: [],
      dk_day_extras: [],
      dk_meisai_hi_goukei: [],
      dk_meisai_gyoumu_goukei: [],
    },
    o
  );
}

// 頁の 中で 動く（_kane-kura の rest に 被せる）
function kaki(jidou) {
  const S = window.DKSession;
  const T = window.__T;
  const moto = S.rest;
  const NA = '__kuraEdits';
  const nokori = window.sessionStorage.getItem(NA);
  if (nokori) T.dk_shift_edits = JSON.parse(nokori);
  window.__okuri = [];
  window.__jidou = jidou;
  function kaku(p, b) {
    const id = b.shift_id || b.p_shift;
    const mae = T.dk_shift_edits.filter((x) => x.shift_id === id)[0];
    const ne = Object.assign({}, mae || { shift_id: id, toll_yen: 0, bridge_yen: 0, other_yen: 0 });
    if (p.indexOf('rpc/dk_keihi_kai') === 0)
      ne.expenses = Object.assign({}, ne.expenses, { [b.p_kagi]: b.p_yen });
    else Object.assign(ne, b);
    // ★行を 作り直す★（読みが 渡した 行を 書き換えると 画面の 控えまで 変わる）
    T.dk_shift_edits = T.dk_shift_edits.filter((x) => x.shift_id !== id).concat([ne]);
    window.sessionStorage.setItem(NA, JSON.stringify(T.dk_shift_edits));
  }
  S.rest = function (s, p, o) {
    if (!o || o.method !== 'POST' || !/^(dk_shift_edits|rpc\/dk_keihi_kai)/.test(p))
      return moto(s, p, o);
    const b = JSON.parse(o.body);
    return new Promise(function (ok) {
      const x = {
        p: String(p),
        b: b,
        sunda: false,
        kaesu: function (dou) {
          if (x.sunda) return;
          x.sunda = true;
          if (dou !== 'ng') kaku(x.p, b);
          ok({
            ok: dou === 'ok',
            status: dou === 'ok' ? 200 : 500,
            json: () => Promise.resolve({ ok: dou === 'ok' }),
          });
        },
      };
      window.__okuri.push(x);
      if (window.__jidou) x.kaesu(window.__jidou);
    });
  };
  // 読みの 数（読み直したか）
  window.__yomi = 0;
  const motoList = S.softList;
  S.softList = function (s, p, st) {
    if (String(p).indexOf('dk_shift_edits') === 0) window.__yomi++;
    return motoList(s, p, st);
  };
}
// 差し替える js（dk-session.js の 代わり）
const js = (o) =>
  kuraJi((o && o.T) || zai(), co, [co]) +
  ';(' +
  kaki.toString() +
  ')(' +
  JSON.stringify(o && o.jidou !== undefined ? o.jidou : 'ok') +
  ');';

// 送った 物を [回, 欄, 額] に（額の 列は 1つだけ）
const mijikaku = (x) =>
  x.b.p_kagi
    ? [x.b.p_shift, x.b.p_kagi, x.b.p_yen]
    : [x.b.shift_id].concat(
        Object.keys(x.b)
          .filter((k) => !/^(shift_id|company_id|updated_at)$/.test(k))
          .reduce((a, k) => a.concat([k.replace(/_yen$/, ''), x.b[k]]), [])
      );

module.exports = { js, zai, kai, gyou, kind, mijikaku, CO, co, IMA };
