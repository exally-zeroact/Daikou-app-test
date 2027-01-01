// ★T2 足した 経費を 鍵 1つだけ 直す 関数 2つ★ 2027-01-02
//   定め＝reports/daikome_kotoba_2027-01-01/sadame_tebiki_1ran_v3_T2.md
//   動きは 倉庫の 試し（tests/db-tameshi/keihi-1kagi.rollback.sql）で 見る。ここは 紙の 形（1文・書く 列・権限）と 当てる 道具
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FILE,
  FILE_MODOSU,
  KANSUU,
  chigai,
  kumitate,
  kumitateModosu,
  tarinai,
} from '../../scripts/apply-keihi-1kagi.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const yomu = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const S = yomu(FILE);
const M = yomu(FILE_MODOSU);

describe('倉庫の 紙（' + FILE + '）', () => {
  const naka = kumitate(S).kansuu;
  const kuruma = naka.dk_keihi_kuruma.replace(/\s+/g, ' ').trim();
  const kai = naka.dk_keihi_kai.replace(/\s+/g, ' ').trim();
  it('中身は 1文（読んでから 書く 2文に しない）・窓へ 鍵＋expenses＋updated_at だけを 書く', () => {
    for (const x of [kuruma, kai]) {
      expect(x.match(/;/g)).toHaveLength(1);
      expect(x.endsWith(';')).toBe(true);
      expect(x).toContain('|| excluded.expenses, updated_at = now() where m.expenses is null or');
    }
    expect(kuruma).toContain(
      'insert into public.dk_manual_days as m (company_id, work_date, device_id, expenses, updated_at)'
    );
    expect(kai).toContain(
      'insert into public.dk_shift_edits as m (shift_id, company_id, expenses, updated_at)'
    );
  });
  it('回は その 会社の 回から 取る（頼みの 会社を そのまま 書かない）', () => {
    expect(kai).toContain(
      'from public.dk_shifts s where s.shift_id = p_shift and s.company_id = p_company and'
    );
  });
  it('鍵と 額の 断りは 2つの 関数で 同じ 字', () => {
    const mon = (x) => x.match(/char_length\(p_kagi\).*?p_yen >= 0/)[0];
    expect(mon(kuruma)).toBe(
      "char_length(p_kagi) between 1 and 64 and p_kagi not in ('toll', 'bridge', 'other', 'sales', 'trip_count', 'hours') and p_kagi !~ '_(yen|m|km)$' and p_yen >= 0"
    );
    expect(mon(kai)).toBe(mon(kuruma));
  });
});

describe('当てる 道具（scripts/apply-keihi-1kagi.mjs）', () => {
  it('紙の まま＝関数 2つと 権限 4つ・関数の 外に 行を 書く 文が 無い', () => {
    const { kansuu, okuru } = kumitate(S);
    const soto = Object.values(kansuu).reduce((s, x) => s.split(x).join(''), okuru);
    expect(soto).not.toMatch(/\b(update|insert|delete|alter|drop)\b/i);
    expect(soto.match(/from public, anon, service_role;/g)).toHaveLength(2);
    expect(soto.match(/to authenticated;/g)).toHaveLength(2);
    expect(kumitateModosu(M)).toBe(
      'drop function if exists public.dk_keihi_kuruma(uuid, date, text, text, integer);\n' +
        'drop function if exists public.dk_keihi_kai(uuid, uuid, text, integer);'
    );
  });
  it('CRLF の 手元でも 同じ 字を 送る', () => {
    expect(kumitate(S.replace(/\n/g, '\r\n'))).toEqual(kumitate(S));
  });
  it('決まりの 外の 文・definer・search_path・権限が 欠ける・関数が 4つ／0＝投げる', () => {
    for (const s of [
      S + "\nupdate daikome.dk_shift_edits set expenses = '{}';",
      S.replace('\nsecurity invoker\n', '\nsecurity definer\n'),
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
  it('窓の 列・窓の security_invoker・表の RLS が 1つでも 欠ければ 足りないと 言う', () => {
    expect(tarinai({ retsu: 2, mado: 3, rls: 3 })).toEqual([]);
    expect(tarinai({ retsu: 1, mado: 3, rls: 3 })).toHaveLength(1);
    expect(tarinai({ retsu: 2, mado: 2, rls: 3 })).toHaveLength(1);
    expect(tarinai({ retsu: 2, mado: 3, rls: 2 })).toHaveLength(1);
  });
  it('読み戻し＝合えば 空・1つ 違えば 言う（2つの 関数の どちらでも）', () => {
    const { kansuu } = kumitate(S);
    const yoi = () => ({
      kansuu: KANSUU.map(({ na, hiki }) => ({
        na,
        hiki,
        kaeri: 'jsonb',
        src: kansuu[na],
        definer: false,
        cfg: 'search_path=""',
        yoberu: 'authenticated',
      })),
    });
    expect(chigai(yoi(), kansuu)).toEqual([]);
    for (const i of [0, 1])
      for (const f of [
        (y) => (y.kansuu[i].src += ' '),
        (y) => (y.kansuu[i].hiki = 'p_shift uuid'),
        (y) => (y.kansuu[i].kaeri = 'json'),
        (y) => (y.kansuu[i].definer = true),
        (y) => (y.kansuu[i].cfg = null),
        (y) => (y.kansuu[i].yoberu = 'anon,authenticated'),
        (y) => (y.kansuu[i].yoberu = null),
        (y) => y.kansuu.splice(i, 1),
        (y) => (y.kansuu[i] = y.kansuu[1 - i]),
        (y) => y.kansuu.push(y.kansuu[i]),
      ]) {
        const y = yoi();
        f(y);
        expect(chigai(y, kansuu).length).toBeGreaterThan(0);
      }
  });
});
