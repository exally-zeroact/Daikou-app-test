// M2a 2027-01-02 メーターが 明細の 額を 変えた 時刻（extra.dk_meter_at）＝打った 請求書と どちらが 後かを 見る 元
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { planMeisaiWrite } from '../../supabase/functions/dk-sync-jobs/meisai-row.js';

const IMA = 1798830000123;
const MAE = 1798820000000;
const row = (amount, destination = '松山') => ({
  company: '見本商事',
  date: '2027-01-01',
  destination,
  amount,
  distance: 5.4,
  note: '',
  extra: { dk_source: 'daikome', dk_ref: 'd:1:1', dk_distance_m: 5400, dk_meter_yen: amount },
});
const aru = (amount, ex = {}) => ({
  ...row(amount),
  id: 'a',
  deleted_at: null,
  extra: { ...row(amount).extra, dk_meter_at: MAE, tag: '残す', ...ex },
});

describe('明細に メーターの 時刻を 残す', () => {
  it('新しい 行に 付く・渡した 行は 書き換えない', () => {
    const r = row(5000);
    const p = planMeisaiWrite([r], [], IMA);
    expect(p.inserts[0].extra.dk_meter_at).toBe(IMA);
    expect(p.inserts[0].extra.dk_meter_yen).toBe(5000);
    expect(r.extra.dk_meter_at).toBeUndefined();
  });
  it('額が 変われば 進む・他の 印は 残る', () => {
    const p = planMeisaiWrite([row(6000)], [aru(5000)], IMA);
    expect(p.updates[0].patch.amount).toBe(6000);
    expect(p.updates[0].patch.extra).toMatchObject({
      dk_meter_at: IMA,
      dk_meter_yen: 6000,
      tag: '残す',
    });
  });
  it('事務所が 先に 同じ 額へ 直していても、メーターの 額が 変われば 進む', () => {
    const p = planMeisaiWrite([row(6000)], [{ ...aru(5000), amount: 6000 }], IMA);
    expect(p.updates[0].patch.amount).toBeUndefined();
    expect(p.updates[0].patch.extra.dk_meter_at).toBe(IMA);
  });
  it('同じ 額の 送り直しは 書かない', () => {
    expect(planMeisaiWrite([row(5000)], [aru(5000)], IMA).updates).toEqual([]);
  });
  it('行き先・距離だけの 直しは 時刻を 進めない', () => {
    const a = planMeisaiWrite([row(5000, '松山市湊町')], [aru(5000)], IMA);
    expect(a.updates[0].patch.destination).toBe('松山市湊町');
    expect(a.updates[0].patch.extra).toBeUndefined();
    const b = planMeisaiWrite([row(5000)], [aru(5000, { dk_distance_m: 1 })], IMA);
    expect(b.updates[0].patch.extra.dk_meter_at).toBe(MAE);
  });
  it('印の 無い 古い 行＝額が 同じなら 印だけ・額が 違えば 時刻も', () => {
    const furui = { dk_meter_yen: undefined, dk_meter_at: undefined };
    const a = planMeisaiWrite([row(5000)], [aru(5000, furui)], IMA);
    expect(a.updates[0].patch.extra.dk_meter_yen).toBe(5000);
    expect(a.updates[0].patch.extra.dk_meter_at).toBeUndefined();
    const b = planMeisaiWrite([row(6000)], [aru(5000, furui)], IMA);
    expect(b.updates[0].patch.extra.dk_meter_at).toBe(IMA);
  });
  it('dk-sync-jobs：書く 所と 戻す 所が 時刻を 渡す', () => {
    const s = readFileSync('supabase/functions/dk-sync-jobs/index.ts', 'utf8');
    expect(s).toMatch(
      /planMeisaiWrite\(rows, yomeNakatta \? \[\] : exist \|\| \[\], Date\.now\(\)\)/
    );
    const modosu = s.slice(s.indexOf('for (const r of plan.restores)'));
    expect(modosu.slice(0, 700)).toMatch(
      /deleted_at: null,\s*extra: Object\.assign\(\{\}, moto && moto\.extra, \{ dk_meter_at: Date\.now\(\) \}\)/
    );
  });
});
