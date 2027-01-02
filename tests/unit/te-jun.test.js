// ★M1c-a 手の 額と 乗車の どちらが 後かの 記録★ 2027-01-02
//   動きは 倉庫の 試し（tests/db-tameshi/te-jun.rollback.sql）で 見る。ここは 紙の 形と 当てる 道具（scripts/apply-te-jun.mjs）
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FILE,
  FILE_KUCHI,
  FILE_MODOSU,
  FILE_MUSUBU,
  HIKIGANE,
  RETSU_ATO,
  RETSU_MAE,
  YOBERU,
  chigai,
  chigaiModosu,
  kansuuNaka,
  kumitate,
  kumitateModosu,
  musubuNaka,
  tarinai,
} from '../../scripts/apply-te-jun.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const yomu = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const S = yomu(FILE);
const U = yomu(FILE_KUCHI);
const M = yomu(FILE_MODOSU);
const SQL = S.replace(/--.*$/gm, '').replace(/\s+/g, ' ');
const K = kumitate(S, U).kansuu;
const MODOSU4 = kansuuNaka(M);
const MUSUBU = musubuNaka(yomu(FILE_MUSUBU));
const yoi = () => ({
  hyou: 2,
  kansuu: Object.entries(K).map(([na, src]) => ({
    na,
    src,
    definer: na !== 'public.dk_ima',
    cfg: 'search_path=""',
    yoberu: YOBERU[na] || '',
  })),
  hikigane: Object.entries(HIKIGANE).map(([na, def]) => ({ na, def, on: 'O' })),
  retsu: RETSU_ATO,
  invoker: 'security_invoker=true',
  musubu: '前の 字',
  mon: false,
});

describe('倉庫の 紙（' + FILE + '）', () => {
  it('控えを 取る 前に 5つの 表の 書き込みを 止める（間に 届いた 乗車が 抜けない）', () => {
    const tome = SQL.indexOf(
      'lock table daikome.dk_trips, daikome.dk_shifts, daikome.dk_shift_edits, daikou.meisai, daikome.dk_manual_days in share row exclusive mode;'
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
  it('順の 関数＝どれも definer と 空の search_path・外から 呼べない', () => {
    const na = [...SQL.matchAll(/create or replace function daikome\.(\w+)\(/g)].map((m) => m[1]);
    expect(na.length).toBeGreaterThan(14);
    expect(new Set(na).size).toBe(na.length);
    expect(SQL.match(/security definer set search_path = '' as \$fn\$/g)).toHaveLength(na.length);
    const revoke = [
      ...SQL.matchAll(
        /revoke all on function ([^;]*?) from public, anon, authenticated, service_role;/g
      ),
    ]
      .map((m) => m[1])
      .join(' ');
    for (const n of na) expect(revoke, n).toContain('daikome.' + n + '(');
  });
  it('道具が 見る 関数＝2枚の 紙が 作る 関数の 全部', () => {
    const zenbu = (S + U).match(/^create or replace function \w+\.\w+/gm);
    expect(Object.keys(K).sort()).toEqual(
      zenbu.map((x) => x.replace('create or replace function ', '')).sort()
    );
  });
});

describe('当てる 道具（scripts/apply-te-jun.mjs）', () => {
  it('CRLF の 手元でも 同じ 字を 送る', () => {
    expect(kumitate(S.replace(/\n/g, '\r\n'), U.replace(/\n/g, '\r\n'))).toEqual(kumitate(S, U));
    expect(kumitateModosu(M.replace(/\n/g, '\r\n'))).toBe(M);
  });
  it('1文字でも 違う 紙は 送らない', () => {
    for (const s of [S + ' ', S.replace('security definer', 'security invoker'), ''])
      expect(() => kumitate(s, U)).toThrow('1文字も 当てていない');
    expect(() => kumitate(S, U + ' ')).toThrow('1文字も 当てていない');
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
    expect(hen((y) => y.kansuu.shift())).toBe('関数 daikome.dk_te_kagi が 0本');
    expect(hen((y) => (y.kansuu[0].src += ' '))).toBe('関数 daikome.dk_te_kagi の 中身');
    expect(hen((y) => (y.kansuu[0].definer = false))).toBe(
      '関数 daikome.dk_te_kagi の 権限の 向き'
    );
    expect(hen((y) => (y.kansuu[0].yoberu = 'authenticated'))).toBe(
      '関数 daikome.dk_te_kagi を 呼べる 人（authenticated）'
    );
    // ★書く 口は ⑤ まで 閉じた まま★
    const kuchi = (y) => y.kansuu.find((k) => k.na === 'public.dk_seikyu_hi');
    expect(hen((y) => (kuchi(y).yoberu = 'authenticated'))).toContain('dk_seikyu_hi を 呼べる 人');
    expect(hen((y) => y.hikigane.pop())).toBe('引き金 dk_te_jun_trips_u が 0本');
    expect(hen((y) => (y.hikigane[0].on = 'D'))).toBe('引き金 dk_te_jun_edits の 形');
    expect(hen((y) => (y.retsu = RETSU_MAE))).toBe('窓の 列');
    expect(hen((y) => (y.invoker = null))).toBe('窓の security_invoker');
  });
  it('結ぶ 直しが 先に 当たって いたら 当てない（B10 の ④）・戻した 後の 当て直しは 印が 要る', () => {
    expect(tarinai(yoi(), MUSUBU, 0, false)).toEqual([]);
    expect(tarinai({ ...yoi(), musubu: MUSUBU }, MUSUBU, 0, false)[0]).toContain('--musubu-modosu');
    expect(tarinai({ ...yoi(), mon: true }, MUSUBU, 0, false)[0]).toContain('④ を 戻す');
    const modoshita = { ...yoi(), hikigane: [] };
    expect(tarinai(modoshita, MUSUBU, 3, false)[0]).toContain('3行');
    expect(tarinai(modoshita, MUSUBU, 3, true)).toEqual([]);
  });
  it('戻した 後＝引き金 0・窓は 前の 16列・★口 4つは 前の 字★', () => {
    expect(Object.keys(MODOSU4).sort()).toEqual(
      Object.keys(YOBERU)
        .filter((na) => YOBERU[na] === null)
        .sort()
    );
    const modotta = (y) => ({
      ...y,
      kansuu: y.kansuu.map((k) => (MODOSU4[k.na] ? { ...k, src: MODOSU4[k.na] } : k)),
      hikigane: [],
      retsu: RETSU_MAE,
    });
    expect(chigaiModosu(modotta(yoi()), MODOSU4)).toEqual([]);
    expect(chigaiModosu({ ...modotta(yoi()), kansuu: yoi().kansuu }, MODOSU4)).toEqual(
      Object.keys(MODOSU4).map((na) => '関数 ' + na + ' の 中身')
    );
    expect(chigaiModosu(modotta(yoi()), { ...MODOSU4, 'public.nai': '' })).toEqual([
      '関数 public.nai が 0本',
    ]);
    expect(
      chigaiModosu({ ...modotta(yoi()), hikigane: yoi().hikigane, retsu: RETSU_ATO }, MODOSU4)
    ).toEqual(['引き金が 6本 残って いる', '窓の 列']);
  });
});
