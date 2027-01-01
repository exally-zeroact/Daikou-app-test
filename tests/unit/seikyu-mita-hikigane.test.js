// ★M2b2a 控えを 知らない 古い 画面が 打った 請求書の 引き金★ 2027-01-02
//   定め＝reports/daikome_kotoba_2027-01-01/sadame_m2b2a_hikigane_v4.md
//   動きは 倉庫の 試し（tests/db-tameshi/seikyu-mita-hikigane.rollback.sql）で 見る。ここは 紙の 形（額に 触らない・権限・戻し）
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FILE_MODOSU,
  HIKIGANE,
  NA,
  chigai,
  kumitate,
  kumitateModosu,
} from '../../scripts/apply-seikyu-mita-hikigane.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const yomu = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const FILE = 'supabase/apply-seikyu-mita-hikigane.sql';
const nashi = (s) => s.replace(/--.*$/gm, '');

describe('倉庫の 紙（' + FILE + '）', () => {
  let SQL;
  beforeAll(() => {
    SQL = nashi(yomu(FILE));
  });
  it('額 seikyu_yen に 代入しない（控えだけを null に する）', () => {
    expect(SQL).not.toMatch(/seikyu_yen\s*:?=/);
    expect(SQL.match(/\bset\s+seikyu_mita = null/g)).toHaveLength(1);
    expect(SQL.match(/new\.seikyu_mita := null/g)).toHaveLength(1);
  });
  it('2つとも 呼んだ 人の 権限・security definer は 無い', () => {
    expect(SQL.match(/security invoker/g)).toHaveLength(2);
    expect(SQL).not.toMatch(/security definer/i);
  });
  it('額の 列を 書く 時だけ 動く（高速代 だけの 保存・控え だけの 直しでは 動かない）', () => {
    expect(SQL).toContain('before update of seikyu_yen on daikome.dk_shift_edits');
    expect(SQL).toContain('after insert or update of seikyu_yen on daikome.dk_shift_edits');
  });
  it('戻しの 紙が 作った 物を 全部 落とし、額・控えに 触らない', () => {
    const m = nashi(yomu('supabase/modosu-seikyu-mita-hikigane.sql'));
    for (const n of ['dk_seikyu_mita_mae', 'dk_seikyu_mita_ato']) {
      expect(SQL).toContain('create trigger ' + n);
      expect(m).toContain('drop trigger if exists ' + n + ' on daikome.dk_shift_edits;');
      expect(m).toContain('drop function if exists daikome.' + n + '();');
    }
    expect(m).not.toMatch(/\b(update|delete|alter table)\b/i);
  });
});

describe('当てる 道具（scripts/apply-seikyu-mita-hikigane.mjs）', () => {
  const S = yomu(FILE);
  const M = yomu(FILE_MODOSU);
  it('紙の まま＝関数 2つと 引き金 2つを 送る・行を 書く 文は 関数の 外に 無い', () => {
    const { kansuu, okuru } = kumitate(S);
    expect(Object.keys(kansuu)).toEqual(['dk_seikyu_mita_mae', 'dk_seikyu_mita_ato']);
    expect(okuru.match(/^create trigger /gm)).toHaveLength(2);
    const soto = okuru.split('$$').filter((_, i) => i % 2 === 0);
    expect(soto.join('')).not.toMatch(/\b(update daikome|insert into|delete from|alter table)\b/i);
    expect(kumitateModosu(M)).not.toMatch(/\b(update|insert|delete|alter)\b/i);
  });
  it('CRLF の 手元でも 同じ 字を 送る', () => {
    expect(kumitate(S.replace(/\n/g, '\r\n'))).toEqual(kumitate(S));
  });
  it('決まりの 外の 文・definer・引き金の 時機が 違う・文が 欠ける＝投げる', () => {
    for (const s of [
      S + '\nupdate daikome.dk_shift_edits set seikyu_yen = 0;',
      S.replace('plpgsql security invoker', 'plpgsql security definer'),
      S.replace('before update of seikyu_yen', 'before update'),
      S.replace('revoke all on function daikome.dk_seikyu_mita_ato() from public;', ''),
    ]) {
      expect(s).not.toBe(S);
      expect(() => kumitate(s)).toThrow();
    }
    expect(() => kumitateModosu(M + '\ndrop table daikome.dk_shift_edits;')).toThrow();
  });
  it('読み戻し＝合えば 空・1つ 違えば 言う', () => {
    const { kansuu } = kumitate(S);
    const yoi = () => ({
      kansuu: NA.map((na) => ({
        na,
        src: kansuu[na],
        definer: false,
        cfg: 'search_path=""',
        pub: false,
      })),
      hikigane: NA.map((na) => ({ na, def: HIKIGANE[na], on: 'O' })),
    });
    expect(chigai(yoi(), kansuu)).toEqual([]);
    for (const f of [
      (y) => (y.kansuu[0].src += ' '),
      (y) => (y.kansuu[1].definer = true),
      (y) => (y.kansuu[1].cfg = null),
      (y) => (y.kansuu[0].pub = true),
      (y) => y.kansuu.pop(),
      (y) => y.hikigane.pop(),
      (y) => (y.hikigane[0].on = 'D'),
      (y) => (y.hikigane[1].def = HIKIGANE.dk_seikyu_mita_mae),
    ]) {
      const y = yoi();
      f(y);
      expect(chigai(y, kansuu).length).toBeGreaterThan(0);
    }
  });
});
