// ============================================================
// ★作り物の 倉庫の dk_seikyu_uchi★ 2027-01-02 M2b2c（supabase/apply-seikyu-uchi.sql と 同じ 判じ・同じ 順）
//   頁の 中でも 動く（文字に して 渡す＝外の 物を 使わない）。SQL の 試験と 同じ 場合で 食い違わない 事は
//   tests/unit/seikyu-uchi-tsukurimono.test.js が 見る（期待は tests/db-tameshi/seikyu-uchi.rollback.sql の 字）
//   F＝{ shifts, edits, goukei（窓 dk_meisai_gyoumu_goukei の 行） }・b＝頼み・co＝呼んだ 人の 会社・make(前の 行, 書いた 列)＝引き金（無くてよい）
// ============================================================
function seikyuUchi(F, b, co, make) {
  const ID = /^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$/;
  const DAME = { ok: false, reason: 'dame' };
  const ms = (x) =>
    Date.parse(
      String(x)
        .replace(' ', 'T')
        .replace(/([+-]\d\d)$/, '$1:00')
        .replace(/\.(\d{3})\d+/, '.$1')
    );
  const hiOf = (x) => new Date(ms(x) + 9 * 3600000).toISOString().slice(0, 10);
  const nai = (v) => (v === undefined ? null : v);
  const m = b.p_mita;
  const yen = nai(b.p_yen);
  const me = nai(b.p_shift);
  if (!co || (yen !== null && (!Number.isInteger(yen) || yen < 0 || yen > 99999999))) return DAME;
  if (!m || !Array.isArray(m.gyou) || !Array.isArray(m.akeru)) return DAME;
  if (!m.gyou.every((g) => g && ID.test(g.id)) || !m.akeru.every((x) => ID.test(x))) return DAME;
  const ids = m.gyou.map((g) => g.id);
  const akeru = m.akeru.filter((x) => x !== me);
  if (!ids.length || !akeru.every((x) => ids.includes(x)) || (me !== null && !ids.includes(me)))
    return DAME;
  const sh = (id) => (F.shifts || []).find((s) => s.shift_id === id);
  const s0 = sh(ids[0]);
  if (!s0 || s0.company_id !== co) return DAME;
  const hi = hiOf(s0.started_at);
  const kuruma = (F.shifts || []).filter(
    (s) => s.company_id === co && s.device_id === s0.device_id && hiOf(s.started_at) === hi
  );
  if (new Set(ids).size !== ids.length || !ids.every((id) => kuruma.some((s) => s.shift_id === id)))
    return DAME;
  if (kuruma.some((s) => s.excluded && (s.shift_id === me || akeru.includes(s.shift_id))))
    return DAME;
  const ed = (id) => (F.edits || []).find((e) => e.shift_id === id);
  const sugata = () =>
    kuruma
      .map((s) => {
        const e = ed(s.shift_id) || {};
        return {
          id: s.shift_id,
          hazu: !!s.excluded,
          yen: nai(e.seikyu_yen),
          mita: nai(e.seikyu_mita),
        };
      })
      .sort((x, y) => (x.id < y.id ? -1 : 1));
  const gyou = (F.goukei || []).filter((g) => {
    const s = ids.includes(g.shift_id) && sh(g.shift_id);
    return s && !s.excluded && String(g.date).slice(0, 10) === hi;
  });
  const goukei = gyou.reduce((a, g) => a + g.goukei, 0);
  const toki = gyou.map((g) => nai(g.saigo)).filter((x) => x !== null);
  const saigo = toki.length ? Math.max(...toki.map(ms)) : null;
  // 比べ＝jsonb と 同じ（鍵が 無い・型が 違う も 違い）
  const onaji = (g, i) =>
    Object.keys(g).sort().join() === 'hazu,id,mita,yen' &&
    ['id', 'hazu', 'yen', 'mita'].every((k) => g[k] === i[k]);
  const mita = m.gyou.slice().sort((x, y) => (x.id < y.id ? -1 : 1));
  const ima = sugata();
  if (
    mita.length !== ima.length ||
    !mita.every((g, i) => onaji(g, ima[i])) ||
    m.goukei !== goukei ||
    m.saigo !== saigo
  )
    return { ok: false, reason: 'chigau' };
  akeru.forEach((id) => {
    const e = ed(id);
    if (e) Object.assign(e, { seikyu_yen: null, seikyu_mita: null });
  });
  if (me !== null) {
    const toki4 = (seikyuUchi.toki = Math.max(Date.now(), (seikyuUchi.toki || 0) + 1));
    const kaku = {
      shift_id: me,
      seikyu_yen: yen,
      seikyu_mita:
        yen === null
          ? null
          : goukei + '@' + (saigo === null ? '' : saigo) + '@' + yen + '@' + toki4,
    };
    const mae = ed(me) ? JSON.parse(JSON.stringify(ed(me))) : null;
    if (mae) Object.assign(ed(me), kaku);
    else (F.edits = F.edits || []).push(Object.assign({ company_id: co }, kaku));
    if (make) make(mae, kaku);
  }
  return { ok: true, gyou: sugata() };
}

module.exports = { seikyuUchi };
