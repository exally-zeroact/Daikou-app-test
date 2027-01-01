// ★M2b2b 打った 請求書を 書く 関数 public.dk_seikyu_uchi★ 2027-01-02
//   定め＝reports/daikome_kotoba_2027-01-01/sadame_m2b2b_kansuu_v6.md
//   動きは 倉庫の 試し（tests/db-tameshi/seikyu-uchi.rollback.sql）で 見る。ここは 紙の 形（書く 列・鍵の 順・権限）と 当てる 道具
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FILE,
  FILE_MODOSU,
  chigai,
  kumitate,
  kumitateModosu,
  tarinai,
} from '../../scripts/apply-seikyu-uchi.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const yomu = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const S = yomu(FILE);
const M = yomu(FILE_MODOSU);
const SQL = S.replace(/--.*$/gm, '').replace(/\s+/g, ' ');

describe('倉庫の 紙（' + FILE + '）', () => {
  it('書くのは dk_shift_edits の 額・控え・updated_at だけ（空に する 1つ・打つ 1つ）', () => {
    expect(
      SQL.match(/\b(insert into|delete from|update daikome\.\w+|update daikou\.\w+)/g)
    ).toEqual(['update daikome.dk_shift_edits', 'insert into']);
    expect(SQL).toContain('set seikyu_yen = null, seikyu_mita = null, updated_at = now() where');
    expect(SQL).toContain(
      'insert into daikome.dk_shift_edits as e (shift_id, company_id, seikyu_yen, seikyu_mita, updated_at)'
    );
    expect(SQL).toContain(
      'do update set seikyu_yen = excluded.seikyu_yen, seikyu_mita = excluded.seikyu_mita, updated_at = excluded.updated_at;'
    );
  });
  it('鍵＝回 → 別の 文で 額 → 比べ → 書く の 順', () => {
    const jun = [
      'order by s.shift_id for no key update;',
      'order by e.shift_id for update;',
      "'reason', 'chigau'",
      'update daikome.dk_shift_edits e',
      'insert into daikome.dk_shift_edits',
    ].map((x) => SQL.indexOf(x));
    expect(jun.every((x) => x > 0)).toBe(true);
    expect(jun).toEqual([...jun].sort((a, b) => a - b));
  });
  it('途中の 失敗を 握りつぶさない（exception の 受けが 無い＝全部 戻る）', () => {
    expect(SQL).not.toMatch(/\bexception\b/i);
  });
});

describe('当てる 道具（scripts/apply-seikyu-uchi.mjs）', () => {
  it('紙の まま＝関数 1つと 権限 2つ・関数の 外に 行を 書く 文が 無い', () => {
    const { kansuu, okuru } = kumitate(S);
    expect(okuru.split(kansuu).join('')).not.toMatch(/\b(update|insert|delete|alter|drop)\b/i);
    expect(okuru).toContain('from public, anon, service_role;');
    expect(kumitateModosu(M)).toBe(
      'drop function if exists public.dk_seikyu_uchi(uuid, integer, jsonb);'
    );
  });
  it('CRLF の 手元でも 同じ 字を 送る', () => {
    expect(kumitate(S.replace(/\n/g, '\r\n'))).toEqual(kumitate(S));
  });
  it('決まりの 外の 文・invoker・search_path・権限が 欠ける・関数が 2つ／0＝投げる', () => {
    for (const s of [
      S + '\nupdate daikome.dk_shift_edits set seikyu_yen = 0;',
      S.replace('\nsecurity definer\n', '\nsecurity invoker\n'),
      S.replace("set search_path = ''", 'set search_path = public'),
      S.replace('from public, anon, service_role;', 'from public;'),
      S.replace(/^grant execute.*$/m, ''),
      S + S,
      '',
    ]) {
      expect(s).not.toBe(S);
      expect(() => kumitate(s)).toThrow();
    }
    expect(() => kumitateModosu(M + '\ndrop table daikome.dk_shift_edits;')).toThrow();
  });
  it('前の 3つ（控えの 列・窓の saigo・引き金）が 1つでも 無ければ 足りないと 言う', () => {
    expect(tarinai({ retsu: 1, saigo: 1, hikigane: 2 })).toEqual([]);
    expect(tarinai({ retsu: 0, saigo: 1, hikigane: 2 })).toHaveLength(1);
    expect(tarinai({ retsu: 1, saigo: 0, hikigane: 2 })).toHaveLength(1);
    expect(tarinai({ retsu: 1, saigo: 1, hikigane: 1 })).toHaveLength(1);
  });
  it('読み戻し＝合えば 空・1つ 違えば 言う', () => {
    const { kansuu } = kumitate(S);
    const yoi = () => ({
      kansuu: [
        {
          hiki: 'p_shift uuid, p_yen integer, p_mita jsonb',
          kaeri: 'json',
          src: kansuu,
          definer: true,
          cfg: 'search_path=""',
          yoberu: 'authenticated',
        },
      ],
    });
    expect(chigai(yoi(), kansuu)).toEqual([]);
    for (const f of [
      (y) => (y.kansuu[0].src += ' '),
      (y) => (y.kansuu[0].hiki = 'p_shift uuid'),
      (y) => (y.kansuu[0].definer = false),
      (y) => (y.kansuu[0].cfg = null),
      (y) => (y.kansuu[0].yoberu = 'anon,authenticated'),
      (y) => (y.kansuu[0].yoberu = null),
      (y) => y.kansuu.pop(),
      (y) => y.kansuu.push(y.kansuu[0]),
    ]) {
      const y = yoi();
      f(y);
      expect(chigai(y, kansuu).length).toBeGreaterThan(0);
    }
  });
});
