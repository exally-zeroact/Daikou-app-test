// ============================================================
// DENSHI1a 倉庫（打った 電子決済の 列・空に 戻す 引き金・印を 消す 口）2026-12-19
//   定め＝reports/daikome_denshi1a_v6.md。倉庫の 中身の 確かめは tests/db-tameshi/denshi-uchi.rollback.sql
//   ここは 字で 見る（倉庫には 繋がない）：
//   ①列の 紙が 門（sql-guard）を 通る・窓の 末尾・windows-public.sql と 同じ 窓
//   ②引き金と 口の 塊が 道具の 守りを 通る・呼べる 人と 引き金の 文が ファイルと 道具で 同じ
//   ③K2 の 断り＝元の ファイルと 道具の ARU に 同じ 1行／④履歴の ato に 新しい 列
//   ⑤当てた 後の 確かめ（ATO_NO_KAKUNIN）に 列の 紙が 在る
// ============================================================
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(__dirname, '..', '..');
const yomu = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const imp = (f) => import(pathToFileURL(path.join(ROOT, f)).href);
const RETSU = yomu('supabase/apply-denshi-uchi.sql');
const HIKI = yomu('supabase/apply-denshi-uchi-hikigane.sql');
const SHIFTS_RE = /create or replace view public\.dk_shifts as[\s\S]*?;\n/;

describe('① apply-denshi-uchi.sql（列・窓）', () => {
  it('門（sql-guard）を 通る・触る 棚は 2つだけ', async () => {
    const { guard } = await imp('scripts/sql-guard.mjs');
    const g = guard(RETSU);
    expect(g.reasons).toEqual([]);
    expect(g.tables).toEqual(['daikome.dk_shift_edits', 'daikome.dk_shifts']);
  });
  it('列と check（負は 入らない）', () => {
    expect(RETSU).toContain('add column if not exists denshi_uchi_yen integer');
    expect(RETSU).toContain('check (denshi_uchi_yen >= 0)');
    expect(RETSU).toContain('add column if not exists denshi_uchi_kieta integer;');
    expect(RETSU).toContain('add column if not exists denshi_uchi_ochi_at timestamptz;');
    const naka = RETSU.split('\n')
      .filter((x) => !x.trim().startsWith('--'))
      .join('\n');
    expect(naka).not.toMatch(/dk_manual_days/);
  });
  it('窓の 末尾に 足す（edits 19列・shifts 20列）・security_invoker を 付け直す', () => {
    const ed = RETSU.match(
      /create or replace view public\.dk_shift_edits as\s*select([\s\S]*?)from daikome/
    );
    const ec = ed[1].split(',').map((x) => x.trim());
    expect(ec.length).toBe(19);
    expect(ec.slice(-3)).toEqual([
      'total_distance_m_naoshi',
      'denshi_uchi_yen',
      'denshi_uchi_kieta',
    ]);
    const sh = RETSU.match(
      /create or replace view public\.dk_shifts as\s*SELECT([\s\S]*?)FROM daikome/
    );
    const sc = sh[1].split(',').map((x) => x.trim());
    expect(sc.length).toBe(20);
    expect(sc.slice(-2)).toEqual(['denshi_meter_yen', 'denshi_uchi_ochi_at']);
    expect(RETSU).toContain('alter view public.dk_shift_edits set (security_invoker = true);');
    expect(RETSU).toContain('alter view public.dk_shifts set (security_invoker = true);');
  });
  it('windows-public.sql の dk_shifts の 窓＝当てる 紙の 窓（字が 同じ）', () => {
    const w = yomu('supabase/windows-public.sql').match(SHIFTS_RE);
    expect(w).not.toBe(null);
    expect(w[0]).toBe(RETSU.match(SHIFTS_RE)[0]);
  });
});

describe('② 引き金と 口（apply-denshi-uchi.mjs）', () => {
  let M;
  let Y;
  beforeAll(async () => {
    M = await imp('scripts/apply-denshi-uchi.mjs');
    Y = await imp('scripts/apply-yaku-namae.mjs');
  });
  it('塊が 守りを 通り、ARU／NAI が ファイルの 字で 揃う', async () => {
    const { kumitate } = await imp('scripts/apply-te-gyou.mjs');
    const kumi = kumitate({ [M.FILE]: HIKI }, M.KANSUU);
    expect(kumi.length).toBe(2);
    for (const { k, block } of kumi) {
      expect(Y.kazoeru(block, k).ok, k.na).toBe(true);
    }
  });
  it('呼べる 人と 引き金は 道具の 字＝ファイルの 末尾', () => {
    for (const l of [...M.KENGEN, ...M.HIKIGANE]) expect(HIKI).toContain(l + '\n');
    expect(M.HIKIGANE[1]).toContain(
      'after insert or update of denshi_meter_yen on daikome.dk_shifts for each row'
    );
    expect(M.KENGEN.join('\n')).not.toMatch(/to anon|to public/);
  });
  it('引き金の 関数は lock_timeout・definer・search_path ""', () => {
    const a = HIKI.indexOf('create or replace function daikome.dk_denshi_uchi_kara()');
    const head = HIKI.slice(a, HIKI.indexOf('$fn$', a));
    expect(head).toContain('security definer');
    expect(head).toContain("set search_path = ''");
    expect(head).toMatch(/set lock_timeout = '\d+s'/);
  });
  it('他の 書く 表・列は 断る（守りが 効く）', async () => {
    const { kumitate } = await imp('scripts/apply-te-gyou.mjs');
    const warui = HIKI.replace(
      'set denshi_uchi_ochi_at = now()',
      'set denshi_uchi_ochi_at = now(), excluded_x = true'
    );
    expect(() => kumitate({ [M.FILE]: warui }, M.KANSUU)).toThrow();
  });
});

describe('③ K2 の 断り／④ 履歴／⑤ 当てた 後の 確かめ', () => {
  it('K2：元の ファイルの has_edits と 道具の ARU に 同じ 1行', async () => {
    const { K2 } = await imp('scripts/apply-te-gyou.mjs');
    const LINE = 'or v_e.denshi_uchi_yen is not null';
    expect(K2.ARU.map((x) => x[0])).toContain(LINE);
    const k2 = yomu('supabase/apply-k2-shift-hazusu.sql');
    const a = k2.indexOf("'reason', 'has_trips'");
    const b = k2.indexOf("'reason', 'has_edits'");
    const i = k2.indexOf(LINE);
    expect(i).toBeGreaterThan(a);
    expect(i).toBeLessThan(b);
  });
  it('履歴の 関数の ato に 新しい 列・道具の 守りを 通る', async () => {
    const R = await imp('scripts/apply-naoshi-rireki.mjs');
    const src = yomu(R.FILE);
    expect(() => R.kiridasu(src)).not.toThrow();
    for (const c of ['denshi_uchi_yen', 'denshi_uchi_kieta', 'denshi_uchi_ochi_at'])
      expect(src).toContain(`'${c}', s.j -> '${c}'`);
  });
  it('ATO_NO_KAKUNIN に apply-denshi-uchi.sql（列・check・窓の 末尾・invoker）', async () => {
    const { ATO_NO_KAKUNIN } = await imp('scripts/apply-supabase-sql.mjs');
    const k = ATO_NO_KAKUNIN['supabase/apply-denshi-uchi.sql'];
    expect(Array.isArray(k)).toBe(true);
    expect(k.length).toBeGreaterThanOrEqual(5);
    expect(k.some((x) => x.q.includes('dk_shift_edits_denshi_uchi_yen_ck'))).toBe(true);
  });
});
