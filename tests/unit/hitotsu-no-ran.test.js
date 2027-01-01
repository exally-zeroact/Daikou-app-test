// ============================================================
// ★★1つの 欄の 保存は その 欄だけを 送る★★ 2027-01-02 T1
//   紙 reports/daikome_kotoba_2027-01-01/sadame_tebiki_1ran_v3_T1.md。期待値は 手で 書いた（式から 作らない）
//   穴：前に 読んだ 他の 欄も 一緒に 送り、別の 端末が 後から 直した 額を 古い 額に 戻した
// ============================================================
import { describe, it, expect } from 'vitest';
globalThis.window = globalThis;
require('../../js/jippi-hozon.js');
const J = globalThis.JippiHozon;

function okutta(henji) {
  const log = [];
  globalThis.DKSession = {
    rest(sess, p, o) {
      log.push({ p, body: JSON.parse(o.body) });
      return henji
        ? henji()
        : Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) });
    },
  };
  return log;
}
// 手元の 行＝全部の 欄に 前の 額が 在る
const KAI = {
  shift_id: 's1',
  company_id: 'c1',
  toll_yen: 11,
  bridge_yen: 12,
  other_yen: 13,
  denshi_yen: 14,
  seikyu_yen: 15,
  denshi_uchi_yen: 16,
  uriage_yen: 17,
  hours: 18,
  expenses: { kabc: 19 },
};
const HI = {
  company_id: 'c1',
  work_date: '2026-08-03',
  device_id: 'd1',
  sales_yen: 21,
  hours: 22,
  trip_count: 23,
  toll_yen: 24,
  bridge_yen: 25,
  other_yen: 26,
  denshi_yen: 27,
  seikyu_yen: 28,
  actual_total_m: 29,
  total_distance_m: 30,
  expenses: { kabc: 31 },
};

describe('送った 鍵の 一覧（一字ずつ）', () => {
  const KAI_SAKI = 'dk_shift_edits?on_conflict=shift_id';
  for (const [f, v, retsu, atai] of [
    ['toll', '800', 'toll_yen', 800],
    ['bridge', '500', 'bridge_yen', 500],
    ['other', '300', 'other_yen', 300],
    ['denshi_yen', '700', 'denshi_yen', 700],
    ['seikyu_yen', '8000', 'seikyu_yen', 8000],
    ['seikyu_yen', '', 'seikyu_yen', null],
    ['denshi_uchi_yen', '2500', 'denshi_uchi_yen', 2500],
    ['denshi_uchi_yen', '', 'denshi_uchi_yen', null],
  ])
    it('回の ' + f + '「' + v + '」', async () => {
      const log = okutta();
      await J.saveJippi({}, 's1', 'c1', KAI, f, v);
      expect(log.length).toBe(1);
      expect(log[0].p).toBe(KAI_SAKI);
      expect(Object.keys(log[0].body).sort()).toEqual(
        ['company_id', retsu, 'shift_id', 'updated_at'].sort()
      );
      expect(log[0].body).toMatchObject({ shift_id: 's1', company_id: 'c1', [retsu]: atai });
    });
  const HI_SAKI = 'dk_manual_days?on_conflict=company_id,work_date,device_id';
  for (const [f, v, retsu, atai] of [
    ['sales_yen', '9,000', 'sales_yen', 9000],
    ['hours', '7.75', 'hours', 7.75],
    ['trip_count', '3', 'trip_count', 3],
    ['toll', '800', 'toll_yen', 800],
    ['bridge', '500', 'bridge_yen', 500],
    ['other', '300', 'other_yen', 300],
    ['denshi_yen', '700', 'denshi_yen', 700],
    ['seikyu_yen', '8000', 'seikyu_yen', 8000],
    ['seikyu_yen', '', 'seikyu_yen', 0],
    ['actual_total_km', '12.3', 'actual_total_m', 12300],
    ['total_distance_km', '45.6', 'total_distance_m', 45600],
    ['total_distance_km', '', 'total_distance_m', null],
  ])
    it('手の 日の ' + f + '「' + v + '」', async () => {
      const log = okutta();
      await J.saveTebiki({}, 'c1', '2026-08-03', 'd1', HI, f, v);
      expect(log.length).toBe(1);
      expect(log[0].p).toBe(HI_SAKI);
      expect(Object.keys(log[0].body).sort()).toEqual(
        ['company_id', 'device_id', retsu, 'updated_at', 'work_date'].sort()
      );
      expect(log[0].body).toMatchObject({
        company_id: 'c1',
        work_date: '2026-08-03',
        device_id: 'd1',
        [retsu]: atai,
      });
    });
  it('足した 経費＝倉庫の 関数へ 鍵1つ（expenses の 丸ごとは 送らない）', async () => {
    const log = okutta();
    await J.saveJippi({}, 's1', 'c1', KAI, 'kxyz', '500');
    await J.saveTebiki({}, 'c1', '2026-08-03', 'd1', HI, 'kxyz', '');
    expect(log).toEqual([
      {
        p: 'rpc/dk_keihi_kai',
        body: { p_company: 'c1', p_shift: 's1', p_kagi: 'kxyz', p_yen: 500 },
      },
      {
        p: 'rpc/dk_keihi_kuruma',
        body: {
          p_company: 'c1',
          p_hi: '2026-08-03',
          p_device: 'd1',
          p_kagi: 'kxyz',
          p_yen: 0,
        },
      },
    ]);
  });
});

describe('足した 経費の 失敗（古い 丸ごとの 保存へ 落とさない）', () => {
  const kotae = (ok, status, j) => () =>
    Promise.resolve({ ok, status, json: () => Promise.resolve(j) });
  for (const [na, h] of [
    ['{ok:false}', kotae(true, 200, { ok: false })],
    ['中身が 無い', kotae(true, 200, null)],
    ['関数が 無い 404', kotae(false, 404, { code: 'PGRST202' })],
    ['断り 400（P0001・22003）', kotae(false, 400, { code: 'P0001' })],
    ['断り 403（42501）', kotae(false, 403, { code: '42501' })],
    [
      '字が 読めない',
      () => Promise.resolve({ ok: true, json: () => Promise.reject(new Error('x')) }),
    ],
    ['通信が 切れた', () => Promise.reject(new Error('Failed to fetch'))],
  ])
    it(na + '＝投げる・送りは 1回だけ', async () => {
      for (const f of [
        () => J.saveJippi({}, 's1', 'c1', KAI, 'kxyz', '500'),
        () => J.saveTebiki({}, 'c1', '2026-08-03', 'd1', HI, 'kxyz', '500'),
      ]) {
        const log = okutta(h);
        let nageta = false;
        await f().catch(() => (nageta = true));
        expect(nageta).toBe(true);
        expect(log.length).toBe(1);
      }
    });
});

describe('返り（行の 形）と 重ねる 関数', () => {
  it('手元の 行＋打った 物・okutta は 数え上げに 出ない・元の 行は 変えない', async () => {
    okutta();
    const r = await J.saveJippi({}, 's1', 'c1', KAI, 'toll', '800');
    expect(r).toMatchObject({ ...KAI, toll_yen: 800 });
    expect(r.okutta).toEqual({ retsu: { toll_yen: 800 } });
    expect(Object.keys(r)).not.toContain('okutta');
    expect(JSON.stringify(r)).not.toContain('okutta');
    const k = await J.saveJippi({}, 's1', 'c1', KAI, 'kxyz', '500');
    expect(k.expenses).toEqual({ kabc: 19, kxyz: 500 });
    expect(k.okutta).toEqual({ keihi: { kxyz: 500 } });
    expect([KAI.toll_yen, KAI.expenses]).toEqual([11, { kabc: 19 }]);
  });
  it('行が 無かった＝倉庫の 既定値で 全部の 列が 在る', async () => {
    okutta();
    const r = await J.saveJippi({}, 's1', 'c1', {}, 'toll', '800');
    delete r.updated_at;
    expect({ ...r }).toEqual({
      shift_id: 's1',
      company_id: 'c1',
      toll_yen: 800,
      bridge_yen: 0,
      other_yen: 0,
      other_label: '',
      note: '',
      hours: null,
      expenses: null,
      denshi_yen: null,
      seikyu_yen: null,
      uriage_yen: null,
      uriage_at: null,
      trip_count_naoshi: null,
      actual_total_m_naoshi: null,
      total_distance_m_naoshi: null,
      denshi_uchi_yen: null,
      denshi_uchi_kieta: null,
      seikyu_mita: null,
    });
    const h = await J.saveTebiki({}, 'c1', '2026-08-03', 'd1', undefined, 'kxyz', '500');
    delete h.updated_at;
    expect({ ...h }).toEqual({
      company_id: 'c1',
      work_date: '2026-08-03',
      device_id: 'd1',
      sales_yen: 0,
      hours: 0,
      toll_yen: 0,
      bridge_yen: 0,
      other_yen: 0,
      trip_count: 0,
      note: '',
      expenses: { kxyz: 500 },
      denshi_yen: null,
      actual_total_m: null,
      total_distance_m: null,
      seikyu_yen: null,
    });
  });
  it('返事が 来た 時の 今の 行へ 送った 物だけ 写す（逆順でも 両方 残る）', async () => {
    okutta();
    const kou = await J.saveJippi({}, 's1', 'c1', KAI, 'toll', '800');
    const hashi = await J.saveJippi({}, 's1', 'c1', KAI, 'bridge', '500');
    const a = await J.saveJippi({}, 's1', 'c1', KAI, 'kp', '300');
    const b = await J.saveJippi({}, 's1', 'c1', KAI, 'ks', '500');
    for (const jun of [
      [kou, hashi, a, b],
      [b, a, hashi, kou],
    ]) {
      const g = jun.reduce((ima, r) => J.kasaneru(ima, r), KAI);
      expect([g.toll_yen, g.bridge_yen, g.expenses]).toEqual([
        800,
        500,
        { kabc: 19, kp: 300, ks: 500 },
      ]);
    }
    // 今の 行が 無い＝返りごと／okutta の 無い 返り＝今まで 通り 重ねる
    expect(J.kasaneru(undefined, kou)).toMatchObject({ toll_yen: 800, bridge_yen: 12 });
    expect(J.kasaneru({ a: 1, b: 2 }, { b: 3 })).toEqual({ a: 1, b: 3 });
  });
});
