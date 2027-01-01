// ★M1c-a 手の 額と 乗車の どちらが 後かの 記録★ 2027-01-02
//   動きは 倉庫の 試し（tests/db-tameshi/te-jun.rollback.sql）で 見る。ここは 紙の 形と 当てる 道具（scripts/apply-te-jun.mjs）
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FILE,
  FILE_MODOSU,
  FILE_MUSUBU,
  HIKIGANE,
  RETSU_ATO,
  RETSU_MAE,
  chigai,
  chigaiModosu,
  kumitate,
  kumitateModosu,
  musubuNaka,
  tarinai,
} from '../../scripts/apply-te-jun.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const yomu = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const S = yomu(FILE);
const M = yomu(FILE_MODOSU);
const SQL = S.replace(/--.*$/gm, '').replace(/\s+/g, ' ');
const K = kumitate(S).kansuu;
const MUSUBU = musubuNaka(yomu(FILE_MUSUBU));
const yoi = () => ({
  hyou: 2,
  kansuu: Object.entries(K).map(([na, src]) => ({
    na,
    src,
    definer: true,
    cfg: 'search_path=""',
    hoka: false,
  })),
  hikigane: Object.entries(HIKIGANE).map(([na, def]) => ({ na, def, on: 'O' })),
  retsu: RETSU_ATO,
  invoker: 'security_invoker=true',
  musubu: MUSUBU,
});

describe('倉庫の 紙（' + FILE + '）', () => {
  it('控えを 取る 前に 5つの 表の 書き込みを 止める（間に 届いた 乗車が 抜けない）', () => {
    const tome = SQL.indexOf(
      'lock table daikome.dk_shifts, daikome.dk_trips, daikome.dk_shift_edits, daikome.dk_manual_days, daikou.meisai in share row exclusive mode;'
    );
    expect(tome).toBeGreaterThan(0);
    expect(tome).toBeLessThan(SQL.indexOf('create table'));
    expect(SQL.indexOf("set local lock_timeout = '3s';")).toBeLessThan(tome);
  });
  it('客の 行（手の日・回・乗車・直し・明細）は 書き換えない', () => {
    expect(SQL).not.toMatch(
      /\b(insert into|update|delete from) (daikome\.dk_(shifts|trips|shift_edits|manual_days)|daikou\.meisai)\b/
    );
  });
  it('関数は 14本・どれも definer と 空の search_path・外から 呼べない', () => {
    const na = Object.keys(K);
    expect(na).toHaveLength(14);
    expect(SQL.match(/security definer set search_path = '' as \$fn\$/g)).toHaveLength(14);
    const revoke = SQL.match(
      /revoke all on function (.*?) from public, anon, authenticated, service_role;/
    )[1];
    for (const n of na) expect(revoke).toContain('daikome.' + n + '(');
  });
});

describe('当てる 道具（scripts/apply-te-jun.mjs）', () => {
  it('CRLF の 手元でも 同じ 字を 送る', () => {
    expect(kumitate(S.replace(/\n/g, '\r\n'))).toEqual(kumitate(S));
    expect(kumitateModosu(M.replace(/\n/g, '\r\n'))).toBe(M);
  });
  it('1文字でも 違う 紙は 送らない', () => {
    for (const s of [S + ' ', S.replace('security definer', 'security invoker'), ''])
      expect(() => kumitate(s)).toThrow('1文字も 当てていない');
    expect(() => kumitateModosu(M + '\ndrop table daikome.dk_te_jun;')).toThrow();
  });
  it('紙の 通り＝違い なし・欠けた 物は 名前で 出す', () => {
    expect(chigai(yoi(), K)).toEqual([]);
    const hen = (f) => {
      const y = yoi();
      f(y);
      return chigai(y, K).join('・');
    };
    expect(hen((y) => (y.hyou = 1))).toBe('表 1/2');
    expect(hen((y) => y.kansuu.shift())).toBe('関数 dk_te_gaku が 0本');
    expect(hen((y) => (y.kansuu[0].src += ' '))).toBe('関数 dk_te_gaku の 中身');
    expect(hen((y) => (y.kansuu[0].definer = false))).toBe('関数 dk_te_gaku の 権限の 向き');
    expect(hen((y) => (y.kansuu[0].hoka = true))).toBe('関数 dk_te_gaku を 外から 呼べる');
    expect(hen((y) => y.hikigane.pop())).toBe('引き金 dk_te_jun_trips_u が 0本');
    expect(hen((y) => (y.hikigane[0].on = 'D'))).toBe('引き金 dk_te_jun_edits の 形');
    expect(hen((y) => (y.retsu = RETSU_MAE))).toBe('窓の 列');
    expect(hen((y) => (y.invoker = null))).toBe('窓の security_invoker');
  });
  it('結ぶ 直しが 先に 無ければ 当てない・戻した 後の 当て直しは 印が 要る', () => {
    expect(tarinai(yoi(), MUSUBU, 0, false)).toEqual([]);
    expect(tarinai({ ...yoi(), musubu: null }, MUSUBU, 0, false)[0]).toContain('--musubu');
    const modoshita = { ...yoi(), hikigane: [] };
    expect(tarinai(modoshita, MUSUBU, 3, false)[0]).toContain('3行');
    expect(tarinai(modoshita, MUSUBU, 3, true)).toEqual([]);
  });
  it('戻した 後＝引き金 0・窓は 前の 16列', () => {
    expect(chigaiModosu({ ...yoi(), hikigane: [], retsu: RETSU_MAE })).toEqual([]);
    expect(chigaiModosu(yoi())).toEqual(['引き金が 6本 残って いる', '窓の 列']);
  });
});
