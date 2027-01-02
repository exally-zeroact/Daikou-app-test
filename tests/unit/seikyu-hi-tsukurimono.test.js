// ============================================================
// ★作り物の 倉庫の dk_seikyu_hi が 本物と 同じ 答えか★ 2027-01-02 B9
//   期待＝紙 sadame_b2_v7.md の 表（本物の SQL は tests/db-tameshi/seikyu-hi.rollback.sql の「B2-…」の 行が 同じ 字で 見る）
//   画面の 試験（e2e・integration の nyuryoku-seikyu-hi）は この 作り物に 打つ
// ============================================================
import { describe, it, expect } from 'vitest';
const fs = require('node:fs');
const path = require('node:path');
const { seikyuHi, seikyuKoto } = require('../e2e/nyuryoku-seikyu-hi-souko.js');
const SQL = fs
  .readFileSync(
    path.resolve(__dirname, '..', '..', 'supabase', 'apply-seikyu-hi-kuchi.sql'),
    'utf8'
  )
  .replace(/\r\n/g, '\n');

const H = '2026-10-03';
const fun = (n) => Date.parse(H + 'T10:00:00Z') + n * 60000; // 10時 n分
const IMA = fun(30);
const souko = () => ({
  labels: [{ device_id: 'a', company_id: 'c' }],
  shifts: [
    { shift_id: 's1', device_id: 'a', company_id: 'c', started_at: H + 'T09:00:00+09:00' },
    { shift_id: 's2', device_id: 'a', company_id: 'c', started_at: H + 'T12:00:00+09:00' },
  ],
  edits: [],
  manualDays: [],
});
const utsu = (F, yen, n, mita, o) =>
  seikyuHi(
    F,
    {
      p_date: H,
      p_device: 'a',
      p_yen: yen,
      p_uchi: new Date(fun(n)).toISOString(),
      p_mita: mita === undefined ? null : mita,
      ...o,
    },
    'c',
    IMA
  );
const te = (F) => F.manualDays.map((m) => m.seikyu_hi_yen);

describe('B2 の 表', () => {
  it('B2-1 A 7,500 が 遅れ B 6,000 が 先＝ato・今の 額と 番号が 載る', () => {
    const F = souko();
    const b = utsu(F, 6000, 5);
    expect(b).toMatchObject({ ok: true, yen: 6000, koto: 'gaku' });
    expect(utsu(F, 7500, 0)).toMatchObject({
      ...{ ok: false, reason: 'ato', yen: 6000, koto: 'gaku', ban: b.ban, okureta: true },
    });
    expect(te(F)).toEqual([6000]);
  });
  it('B2-2 B が 消した 後に A 7,500（10:00 に 打った）＝ato', () => {
    const F = souko();
    const a = utsu(F, 7000, 0);
    utsu(F, null, 5, a.ban);
    expect(utsu(F, 7500, 1, a.ban)).toMatchObject({ reason: 'ato', yen: null, koto: 'keshi' });
  });
  it('B2-3 r1 を 直した 後に A 7,500（前に 打った）＝ato・行は 残らない', () => {
    const F = souko();
    seikyuKoto(F, H, 'a', 'make', fun(5));
    expect(utsu(F, 7500, 0)).toMatchObject({ reason: 'ato', yen: null, koto: 'make' });
    expect(te(F)).toEqual([]);
  });
  it('B2-4 同じ 画面が 7,500→5,700（見た 番号が 最後）＝通る', () => {
    const F = souko();
    const a = utsu(F, 7500, 5);
    expect(utsu(F, 5700, 4, a.ban).ok).toBe(true);
    expect(te(F)).toEqual([5700]);
  });
  it('B2-6 見て いない 6,000 を 消す＝ato（打った 時刻が 後でも）', () => {
    const F = souko();
    utsu(F, 6000, 0);
    expect(utsu(F, null, 9)).toMatchObject({ reason: 'ato', yen: 6000, okureta: false });
  });
  it('B2-7 回の 古い 額 2,000 の 日を 番号なしで 消す＝通る・行なし・回は 空', () => {
    const F = souko();
    F.edits = [{ shift_id: 's1', seikyu_yen: 2000, toll_yen: 700 }];
    expect(utsu(F, null, 0)).toMatchObject({ ok: true, yen: null, koto: 'keshi' });
    expect(F.edits).toEqual([{ shift_id: 's1', seikyu_yen: null, toll_yen: 700 }]);
    expect(te(F)).toEqual([]);
  });
  it('B2-8 返事が 切れて 同じ 7,500 を 送り直す＝通る', () => {
    const F = souko();
    utsu(F, 7500, 0);
    expect(utsu(F, 7500, 0).ok).toBe(true);
    expect(te(F)).toEqual([7500]);
  });
  it('nao（額は そのまま・番号だけ 進む）＝後の 直しに 数える・返りの 事は nao を 飛ばす', () => {
    const F = souko();
    const a = utsu(F, 7500, 0);
    seikyuKoto(F, H, 'a', 'nao', fun(6));
    expect(utsu(F, 7000, 5, a.ban)).toMatchObject({ reason: 'ato', yen: 7500, koto: 'gaku' });
  });
  it('決め1 dame＝何も 書かない・23時間前・0円・上限は 通る', () => {
    for (const [yen, n, o] of [
      [-1, 0],
      [100000000, 0],
      [1.5, 0],
      ['7500', 0],
      [1, 0, { p_date: null }],
      [1, 0, { p_device: 'x' }],
      [1, 0, { p_uchi: null }],
      [1, 30 - 25 * 60],
      [1, 36],
    ]) {
      const F = souko();
      expect(utsu(F, yen, n, null, o), JSON.stringify([yen, n, o])).toMatchObject({
        ...{ ok: false, reason: 'dame', yen: null, koto: null, ban: null, okureta: false },
      });
      expect([F.manualDays, F.hiJun]).toEqual([[], undefined]);
    }
    const F = souko();
    expect(utsu(F, 0, 30 - 23 * 60).ok).toBe(true);
    expect(te(F)).toEqual([0]);
    expect(utsu(F, 99999999, 0).ok).toBe(true);
  });
  it('本物の 字＝断りの 条件と 返りの 鍵（変わったら 作り物も 直す）', () => {
    for (const w of [
      "or p_uchi < v_ima - interval '1 day' or p_uchi > v_ima + interval '5 minutes'",
      'p_yen between 0 and 99999999 and p_yen = trunc(p_yen)',
      'if v_ban is distinct from p_mita and (case when p_yen is null then v_yen is not null else v_okureta end) then',
      'greatest(v_toki, least(p_uchi, v_ima))',
      "return json_build_object('ok', true, 'reason', null, 'yen', p_yen::integer, 'koto', v_koto, 'ban', v_ban, 'okureta', v_okureta, 'ima', v_ima);",
    ])
      expect(SQL, w).toContain(w);
  });
});
