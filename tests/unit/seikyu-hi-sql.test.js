// ★請求書＝車×日に 1額：倉庫の 紙（①④⑤）の 形★ 2027-01-02
//   動きは 倉庫の 試し（tests/db-tameshi/seikyu-hi.rollback.sql・seikyu-hi-hikkoshi.rollback.sql）で 見る。
//   ここは：2か所に 書いた 同じ 字（門・結び・窓）が ずれない・書く 口が ⑤ でしか 開かない
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const yomu = (f) => fs.readFileSync(path.join(ROOT, 'supabase', f), 'utf8').replace(/\r\n/g, '\n');
const nashi = (s) => s.replace(/--.*$/gm, '');
const JUN = yomu('apply-te-jun.sql');
const KUCHI = yomu('apply-seikyu-hi-kuchi.sql');
const MADO = yomu('apply-seikyu-hi-mado.sql');
const MODOSU = yomu('modosu-seikyu-hi-mado.sql');
const HIKKOSHI = yomu('apply-seikyu-hi-hikkoshi.sql');
const TOJIRU = yomu('tojiru-seikyu-hi.sql');
const kiru = (s, a, z) => {
  const i = s.indexOf(a);
  expect(i, a).toBeGreaterThanOrEqual(0);
  const j = s.indexOf(z, i);
  expect(j, z).toBeGreaterThan(i);
  return s.slice(i, j + z.length);
};
const kansuu = (s, na) => kiru(s, 'create or replace function ' + na + '(', '\n$fn$;');
const mado = (s) =>
  kiru(s, 'create or replace view public.dk_manual_days ', 'from daikome.dk_manual_days m;');

describe('同じ 字', () => {
  it('門＝apply-tebiki-mon.sql・結び＝apply-te-gyou-musubu.sql', () => {
    expect(kansuu(MADO, 'daikome.dk_tebiki_mon')).toBe(
      kansuu(yomu('apply-tebiki-mon.sql'), 'daikome.dk_tebiki_mon')
    );
    expect(kansuu(MADO, 'daikome.dk_te_gyou_shift')).toBe(
      kansuu(yomu('apply-te-gyou-musubu.sql'), 'daikome.dk_te_gyou_shift')
    );
  });
  it('★① の 戻し＝置き換えた 口 4つを 前の 紙と 同じ 字で 戻す（残すと 空の 回を 外した 時に 手の 額が 消える）★', () => {
    const MAE = {
      'public.dk_shift_hazusu': 'apply-k2-shift-hazusu.sql',
      'public.dk_meisai_naosu': 'apply-meisai-naosu.sql',
      'public.dk_te_gyou_hazusu': 'apply-te-gyou.sql',
      'daikome.dk_torikeshi_ireru': 'apply-torikeshi-ireru.sql',
    };
    const m = yomu('modosu-te-jun.sql');
    const na = (s) =>
      [...s.matchAll(/^create or replace function (\w+\.\w+)\(/gm)].map((x) => x[1]);
    expect(na(m).sort()).toEqual(Object.keys(MAE).sort());
    for (const [k, f] of Object.entries(MAE)) {
      expect(kansuu(m, k), k).toBe(kansuu(yomu(f), k));
      // 呼べる 人の 行も 同じ
      const kengen = (s) =>
        nashi(s)
          .replace(/\s+/g, ' ')
          .match(new RegExp('(revoke|grant) [^;]*' + k.replace('.', '\\.') + '\\([^;]*;', 'g'));
      expect(kengen(m), k).toEqual(kengen(yomu(f)));
      expect(kengen(m), k).toHaveLength(2);
      expect(m.indexOf('function ' + k + '('), k).toBeLessThan(m.indexOf('drop trigger'));
    }
  });
  it('窓＝①と 戻しは 同じ・④は 古い 名 seikyu_yen だけが 式', () => {
    expect(mado(MODOSU)).toBe(mado(JUN));
    const hosoku = (s) => s.replace(/\s+/g, ' ');
    const shiki = hosoku(mado(MADO)).match(/ \(case when exists .*?\)::integer as seikyu_yen,/);
    expect(shiki[0]).toContain('then null else m.seikyu_yen end');
    expect(hosoku(mado(MADO)).replace(shiki[0], ' m.seikyu_yen,')).toBe(hosoku(mado(JUN)));
  });
  it('窓は 毎回 security_invoker=true', () => {
    for (const s of [JUN, MADO, MODOSU]) {
      const n = nashi(s).match(/create or replace view/g).length;
      expect(
        nashi(s).match(/create or replace view \S+ with \(security_invoker=true\) as/g)
      ).toHaveLength(n);
    }
  });
});

describe('書く 口 dk_seikyu_hi', () => {
  const AKERU = /grant [^;]*dk_seikyu_hi\([^;]*;/g;
  it('① で 閉じ、①④ と 戻しは 開けない・⑤ だけが 最後に 開ける', () => {
    expect(KUCHI).toContain(
      'revoke all on function public.dk_seikyu_hi(date, text, numeric, timestamptz, bigint) from public, anon, authenticated, service_role;'
    );
    for (const s of [JUN, KUCHI, MADO, MODOSU, TOJIRU]) expect(nashi(s)).not.toMatch(AKERU);
    const h = nashi(HIKKOSHI).trim();
    expect(h.match(AKERU)).toEqual([
      'grant execute on function public.dk_seikyu_hi(date, text, numeric, timestamptz, bigint) to authenticated;',
    ]);
    expect(h.endsWith(h.match(AKERU)[0])).toBe(true);
  });
  it('④ の 順＝門 → 窓 → 結ぶ・⑤ の 順＝引っ越し → DK002 → 開ける', () => {
    const jun = (s, a) => a.map((x) => nashi(s).indexOf(x));
    for (const i of [
      jun(MADO, [
        'create trigger dk_tebiki_mon',
        'create or replace view',
        'function daikome.dk_te_gyou_shift',
      ]),
      jun(HIKKOSHI, [
        'select daikome.dk_seikyu_hikkosu();',
        'create trigger dk_seikyu_kai_mon',
        'grant execute on function public.dk_seikyu_hi',
      ]),
    ]) {
      expect(i[0]).toBeGreaterThan(0);
      expect([...i].sort((a, b) => a - b)).toEqual(i);
    }
  });
  it('紙の 中で 取引を 閉じない（begin・commit は 道具）', () => {
    for (const s of [JUN, KUCHI, MADO, MODOSU, HIKKOSHI, TOJIRU])
      expect(nashi(s)).not.toMatch(/^\s*(begin|commit|rollback)\s*;/im);
  });
});
