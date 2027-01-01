// ★M2b2a 控えを 知らない 古い 画面が 打った 請求書の 引き金★ 2027-01-02
//   定め＝reports/daikome_kotoba_2027-01-01/sadame_m2b2a_hikigane_v4.md
//   動きは 倉庫の 試し（tests/db-tameshi/seikyu-mita-hikigane.rollback.sql）で 見る。ここは 紙の 形（額に 触らない・権限・戻し）
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
