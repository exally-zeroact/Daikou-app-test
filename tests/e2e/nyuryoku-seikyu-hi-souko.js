// ============================================================
// ★作り物の 倉庫の dk_seikyu_hi★ 2027-01-02 B9（supabase/apply-seikyu-hi-kuchi.sql の 断り・判じと 同じ 順）
//   頁の 中へ 字で 入れる（外の 物を 使わない）。同じ 答えに なる 事は tests/unit/seikyu-hi-tsukurimono.test.js が 見る
//   （期待は 紙 sadame_b2_v7.md の 表＝tests/db-tameshi/seikyu-hi.rollback.sql の B2 の 行と 同じ 字）
//   F.manualDays の 行＝窓の 形（seikyu_hi_yen・seikyu_jun・seikyu_ban・seikyu_at・seikyu_ato）
//   F.hiJun＝順の 表（[{ hi, dev, koto, toki, ban }]・行が 無い 車日の 事も 残る）。F.hiJun に 無い 車日の 初めの 番号は 行の 字を 使う
// ============================================================
function seikyuHi(F, b, co, ima) {
  const ms = Date.parse(b.p_uchi);
  const kaeshi = (ok, reason, yen, koto, ban, okureta) => ({
    ok: ok,
    reason: reason,
    yen: yen,
    koto: koto,
    ban: ban,
    okureta: okureta,
    ima: new Date(ima).toISOString(),
  });
  const jibun = (x) => x.device_id === b.p_device && (!x.company_id || x.company_id === co);
  const y = b.p_yen;
  if (
    !/^\d{4}-\d\d-\d\d$/.test(b.p_date || '') ||
    !(y === null || (Number.isInteger(y) && y >= 0 && y <= 99999999)) ||
    !isFinite(ms) ||
    ms < ima - 24 * 3600000 ||
    ms > ima + 5 * 60000 ||
    !((F.labels || []).some(jibun) || (F.shifts || []).some(jibun))
  )
    return kaeshi(false, 'dame', null, null, null, false);
  const jun = (F.hiJun = F.hiJun || []);
  const te = (F.manualDays = F.manualDays || []);
  const gyou = te.filter((m) => jibun(m) && String(m.work_date).slice(0, 10) === b.p_date)[0];
  const koto = jun.filter((j) => j.hi === b.p_date && j.dev === b.p_device);
  if (!koto.length && gyou && gyou.seikyu_ban) {
    const k = { hi: b.p_date, dev: b.p_device, koto: gyou.seikyu_jun, ban: gyou.seikyu_ban };
    k.toki = gyou.seikyu_at ? Date.parse(gyou.seikyu_at) : 0;
    jun.push(k);
    koto.push(k);
  }
  const saigo = koto[koto.length - 1];
  const naoNuki = koto.filter((j) => j.koto !== 'nao').pop();
  const yen = gyou && gyou.seikyu_hi_yen != null ? gyou.seikyu_hi_yen : null;
  const ban = saigo ? saigo.ban : null;
  const okureta = !!saigo && saigo.toki > ms;
  if (ban !== (b.p_mita === undefined ? null : b.p_mita) && (y === null ? yen !== null : okureta))
    return kaeshi(false, 'ato', yen, naoNuki ? naoNuki.koto : null, ban, okureta);
  // 回の 古い 額は 外した 回も 全部 空
  const hiOf = (x) =>
    new Date(
      Date.parse(
        String(x)
          .replace(' ', 'T')
          .replace(/([+-]\d\d)$/, '$1:00')
      ) +
        9 * 3600000
    )
      .toISOString()
      .slice(0, 10);
  const kai = (F.shifts || [])
    .filter((s) => jibun(s) && hiOf(s.started_at) === b.p_date)
    .map((s) => s.shift_id);
  (F.edits || []).forEach((e) => {
    if (kai.indexOf(e.shift_id) >= 0) e.seikyu_yen = null;
  });
  const k = {
    hi: b.p_date,
    dev: b.p_device,
    koto: y === null ? 'keshi' : 'gaku',
    toki: Math.max(saigo ? saigo.toki : -Infinity, Math.min(ms, ima)),
    ban: 1 + Math.max.apply(null, [1000].concat(jun.map((j) => j.ban))),
  };
  jun.push(k);
  if (gyou || y !== null) {
    const g = gyou || {
      company_id: co,
      work_date: b.p_date,
      device_id: b.p_device,
      sales_yen: 0,
      hours: 0,
      toll_yen: 0,
      bridge_yen: 0,
      other_yen: 0,
      trip_count: 0,
      denshi_yen: 0,
      denshi_jun: null,
      denshi_ato: 0,
      expenses: {},
    };
    if (!gyou) te.push(g);
    Object.assign(g, { seikyu_hi_yen: y, seikyu_jun: k.koto, seikyu_ban: k.ban, seikyu_ato: 0 });
    if (k.koto === 'gaku') g.seikyu_at = new Date(k.toki).toISOString();
  }
  return kaeshi(true, null, y, k.koto, k.ban, okureta);
}

// 外で 起きた 事（乗車・明細の 直し＝'make'／番号だけ 進む＝'nao'）を 順の 表と 手の 行へ
function seikyuKoto(F, hi, dev, koto, toki) {
  const jun = (F.hiJun = F.hiJun || []);
  const ban = 1 + Math.max.apply(null, [1000].concat(jun.map((j) => j.ban)));
  jun.push({ hi: hi, dev: dev, koto: koto, toki: toki, ban: ban });
  (F.manualDays || []).forEach((m) => {
    if (m.device_id !== dev || String(m.work_date).slice(0, 10) !== hi) return;
    m.seikyu_ban = ban;
    if (koto !== 'nao') m.seikyu_jun = koto;
  });
  return ban;
}

// ★自前の 作り物（頁の 中の S.rest）に 足す 字★：dk_ima・dk_seikyu_hi・手の 行の 読み。
//   kuchi(p, o) が null で なければ その 返事。co＝会社の id・labels／shifts／edits／tes＝頁の 中の 式（字）
function kuchiJs(co, labels, shifts, edits, tes) {
  return (
    'var hiF={labels:' +
    labels +
    ',shifts:' +
    shifts +
    ',edits:' +
    edits +
    ',manualDays:' +
    tes +
    '};window.__hiF=hiF;var hiSuru=' +
    seikyuHi.toString() +
    ';' +
    'function kuchi(p,o){p=String(p);var b=null;' +
    'if(p==="rpc/dk_ima")b=new Date().toISOString();' +
    'else if(p==="rpc/dk_seikyu_hi")b=hiSuru(hiF,JSON.parse(o.body),' +
    co +
    ',Date.now());' +
    'else return null;' +
    'return Promise.resolve({ok:true,status:200,text:function(){return Promise.resolve("");},json:function(){return Promise.resolve(b);}});}' +
    'function teRows(p){var d=/work_date=eq\\.([^&]*)/.exec(p),v=/device_id=eq\\.([^&]*)/.exec(p);' +
    'return hiF.manualDays.filter(function(m){return (!d||m.work_date===decodeURIComponent(d[1]))&&(!v||m.device_id===decodeURIComponent(v[1]));});}'
  );
}

module.exports = { seikyuHi, seikyuKoto, kuchiJs };
