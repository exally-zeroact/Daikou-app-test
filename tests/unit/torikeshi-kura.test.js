// ============================================================
// TORIKESHI 件1 KURA（取り消した 乗車の 跡）2026-12-18 定め＝reports/daikome_torikeshi_v8_1kura.md
//   ①SQL（1取引・表の 形・権限・窓の invoker・引き金・notify）＝字で 見る（倉庫には 繋がない）
//   ②窓の 紙（windows-public.sql）と 当てる 紙が 同じ 窓
//   ③K2 の 断り＝元の ファイルと 道具の ARU に 同じ 1行
//   ④入力の 画面：読み（res[16]・自分の 帯）・灰色の 行・［この回を外す］を 出さない（期待値で 動かす）
// ============================================================
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(__dirname, '..', '..');
const yomu = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const SQL = yomu('supabase/apply-torikeshi.sql');
const naka = SQL.split('\n')
  .filter((x) => !x.trim().startsWith('--'))
  .join('\n');
const MADO_RE = /create or replace view public\.dk_torikeshi_mado as[\s\S]*?;\n/;

describe('① apply-torikeshi.sql', () => {
  it('1つの 取引（begin で 始まり commit で 終わる）・notify は 中', () => {
    const bun = naka.trim();
    expect(bun.startsWith('begin;')).toBe(true);
    expect(bun.endsWith('commit;')).toBe(true);
    expect((naka.match(/^begin;$/gm) || []).length).toBe(1);
    expect((naka.match(/^commit;$/gm) || []).length).toBe(1);
    expect(naka.indexOf("notify pgrst, 'reload schema';")).toBeLessThan(naka.indexOf('commit;'));
  });
  it('表の 形（列・NOT NULL・鍵・2回 流せる）', () => {
    expect(naka).toContain('create table if not exists daikome.dk_torikeshi (');
    for (const x of [
      'id bigserial primary key,',
      'company_id uuid not null references daikome.dk_companies(company_id) on delete cascade,',
      'device_id text not null,',
      'shift_started_at timestamptz not null,',
      'trip_start_ms bigint not null,',
      'distance_m integer,',
      'fare_yen integer,',
      'customer_name text,',
      'payment_type text,',
      'torikeshi_at timestamptz not null default now(),',
      'jimusho_hazushi boolean not null default false,',
      'unique (company_id, device_id, shift_started_at, trip_start_ms)',
    ])
      expect(naka).toContain(x);
  });
  it('権限：持ち主は select だけ・書くのは service_role（列の 番号も）・RLS', () => {
    for (const x of [
      'alter table daikome.dk_torikeshi enable row level security;',
      'revoke all on daikome.dk_torikeshi from public, anon, authenticated;',
      'grant select on daikome.dk_torikeshi to authenticated;',
      'grant select, insert, update on daikome.dk_torikeshi to service_role;',
      'grant usage, select on sequence daikome.dk_torikeshi_id_seq to service_role;',
      'using (company_id in (select c.company_id from daikome.dk_companies c where c.owner_id = auth.uid()));',
      'using (daikome.is_dk_admin());',
    ])
      expect(naka).toContain(x);
    // authenticated・anon に 書く 権限を 渡さない／delete は 誰にも 渡さない
    expect(naka).not.toMatch(/grant[^;]*(insert|update|delete)[^;]*to (anon|authenticated)/i);
    expect(naka).not.toMatch(/grant[^;]*delete[^;]*on daikome\.dk_torikeshi/i);
    // policy は select だけ
    const pols = naka.match(/create policy [^;]*;/g) || [];
    expect(pols.length).toBe(2);
    for (const p of pols) expect(p).toContain('for select to authenticated');
  });
  it('窓：読むだけ・invoker を 付け直す・anon は 断る・書く 窓は 作らない', () => {
    expect(naka).toMatch(MADO_RE);
    expect(naka).toContain('alter view public.dk_torikeshi_mado set (security_invoker = true);');
    expect(naka.indexOf('alter view public.dk_torikeshi_mado')).toBeGreaterThan(
      naka.indexOf('create or replace view public.dk_torikeshi_mado')
    );
    expect(naka).toContain(
      'revoke all on public.dk_torikeshi_mado from public, anon, authenticated;'
    );
    expect(naka).toContain('grant select on public.dk_torikeshi_mado to authenticated;');
    expect((naka.match(/create or replace view/g) || []).length).toBe(1);
    expect(naka).toContain(
      'LEFT JOIN daikome.dk_shifts s ON s.company_id = t.company_id AND s.device_id = t.device_id AND s.started_at = t.shift_started_at'
    );
  });
  it('引き金：今 在る dk_kaisha_on_dake を 使う（drop if exists ＋ create）・関数は 作らない', () => {
    expect(naka).toContain('drop trigger if exists dk_kaisha_on_dake on daikome.dk_torikeshi;');
    expect(naka).toContain(
      'create trigger dk_kaisha_on_dake before insert or update or delete on daikome.dk_torikeshi\n  for each row execute function daikome.dk_kaisha_on_dake();'
    );
    expect(naka).not.toMatch(/create (or replace )?function/i);
  });
});

describe('② 窓の 紙と 同じ 窓', () => {
  it('windows-public.sql の 窓＝当てる 紙の 窓（字が 同じ）', () => {
    const w = yomu('supabase/windows-public.sql');
    const a = naka.match(MADO_RE)[0];
    const b = w.match(MADO_RE);
    expect(b).not.toBe(null);
    expect(b[0]).toBe(a);
    expect(w).toContain('alter view public.dk_torikeshi_mado set (security_invoker = true);');
  });
});

describe('③ K2 の 断り', () => {
  let M;
  beforeAll(async () => {
    M = await import(pathToFileURL(path.join(ROOT, 'scripts', 'apply-te-gyou.mjs')).href);
  });
  const LINE =
    'or exists (select 1 from daikome.dk_torikeshi x where x.company_id = v_co and x.device_id = v_sh.device_id and x.shift_started_at = v_sh.started_at)';
  it('元の K2 ファイルの has_trips の 中に 1行・道具の ARU に 同じ 字', () => {
    const k2 = yomu('supabase/apply-k2-shift-hazusu.sql');
    expect(k2.split(LINE).length).toBe(2);
    const a = k2.indexOf(LINE);
    const b = k2.indexOf("return json_build_object('ok', false, 'reason', 'has_trips');");
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    expect(k2.slice(a, b)).toMatch(/^[^;]*\n {4}then\n {6}$/);
    expect(M.K2.ARU.map((x) => x[0])).toContain(LINE);
    // 道具で 切り出した 塊にも 在る（--k2 --ateru で 消えない）
    const [k] = M.kumitate({ [M.K2.file]: k2 }, [M.K2]);
    expect(k.block).toContain(LINE);
  });
});

// ── 入力の 画面の 関数を 切り出して 動かす（chusha-gamen.test.js と 同じ 形）──
const ny = yomu('nyuryoku.html');
function kansuu(na, mae, ato) {
  const a = ny.indexOf('function ' + na + '(');
  const b = ny.indexOf('\n        }\n', a);
  expect(a).toBeGreaterThan(0);
  // eslint-disable-next-line no-new-func
  return new Function((mae || '') + ny.slice(a, b + 11) + (ato || '') + '\nreturn ' + na + ';')();
}
const kiri = (na) => {
  const a = ny.indexOf('function ' + na + '(');
  return ny.slice(a, ny.indexOf('\n        }\n', a) + 11);
};

describe('④ 入力の 画面', () => {
  it('読みは res[16]（末に 足す）・自分の 読み数え stT・保存の 門（LOAD）に 入れない', () => {
    expect(ny).toContain(
      "'dk_torikeshi_mado?select=shift_id,shift_started_at,trip_start_ms,distance_m,fare_yen,customer_name,payment_type,jimusho_hazushi&company_id=eq.' +"
    );
    expect(ny).toContain(
      "'&order=trip_start_ms.asc&limit=1000',\n              stT\n            ),"
    );
    const a = ny.indexOf("'dk_meisai_hi_goukei?select=date,chusha,chusha_kensuu&date=eq.'");
    const b = ny.indexOf("'dk_torikeshi_mado?select=");
    const c = ny.indexOf('          ]);\n          return {\n            co: COMPANY.company_id,');
    expect(b).toBeGreaterThan(a);
    expect(c).toBeGreaterThan(b);
    expect(ny).toContain('var tk = torikeshiYomu(stT.failed > 0, res[16]);');
    expect(ny).toContain('[stE, stK, stX, stM, stEmp, stW, stP, stG].forEach(function (st) {');
    expect(ny).toContain("el.textContent = on ? '取り消した記録を読めませんでした' : '';");
  });
  it('torikeshiYomu：失敗・1000行＝null（帯）・shift_id ごと', () => {
    const f = kansuu('torikeshiYomu');
    expect(f(true, [])).toBe(null);
    expect(f(false, null)).toBe(null);
    expect(f(false, new Array(1000).fill({ shift_id: 'a' }))).toBe(null);
    expect(f(false, [])).toEqual({});
    expect(
      f(false, [
        { shift_id: 'a', trip_start_ms: 1 },
        { shift_id: 'b', trip_start_ms: 2 },
        { shift_id: 'a', trip_start_ms: 3 },
        { shift_id: null, trip_start_ms: 4 },
      ])
    ).toEqual({
      a: [
        { shift_id: 'a', trip_start_ms: 1 },
        { shift_id: 'a', trip_start_ms: 3 },
      ],
      b: [{ shift_id: 'b', trip_start_ms: 2 }],
    });
  });
  const mae = (tk) =>
    'var TORIKESHI = ' +
    JSON.stringify(tk) +
    ';\nvar JST_MS = 9 * 3600 * 1000;\n' +
    kiri('esc') +
    kiri('hhmm');
  it('灰色の 行：取消 N回 ¥X＋1件ずつ（時刻・距離・料金・無い 値＝—）・事務所の 直しを 外した 印', () => {
    // 2026-12-10 23:05 JST＝14:05Z
    const ms = Date.parse('2026-12-10T14:05:00Z');
    const f = kansuu(
      'torikeshiHtml',
      mae({
        s1: [
          {
            shift_id: 's1',
            trip_start_ms: ms,
            distance_m: 4250,
            fare_yen: 3200,
            jimusho_hazushi: false,
          },
          {
            shift_id: 's1',
            trip_start_ms: null,
            distance_m: null,
            fare_yen: null,
            jimusho_hazushi: true,
          },
        ],
      })
    );
    const h = f({ shift_id: 's1' });
    expect(h).toContain(
      '<div class="torikeshi" style="opacity:.7"><div class="kai-ttl">取消 2回 3,200円</div>'
    );
    expect(h).toContain('<span class="flabel">23:05・4.3km・3,200円</span>');
    expect(h).toContain('<span class="flabel">—・—・—</span>');
    // 説明の 字は 出さない（2027-01-02）
    expect(h).not.toContain('元に戻しました');
    expect(f({ shift_id: 'nai' })).toBe('');
    expect(f(null)).toBe('');
  });
  it('2件 走り＋1件 取消＝灰色は 1件（合計の 読みには 入れない）', () => {
    const f = kansuu(
      'torikeshiHtml',
      mae({ s1: [{ shift_id: 's1', trip_start_ms: 0, distance_m: 0, fare_yen: 1500 }] })
    );
    const h = f({ shift_id: 's1' });
    expect(h).toContain('取消 1回 1,500円');
    expect((h.match(/class="frow"/g) || []).length).toBe(1);
    // 合計・給料・保存の 所は TORIKESHI を 読まない（読むのは 描き方・外せるか・読みの 3か所だけ）
    const yobi = ny.match(/TORIKESHI\[/g) || [];
    expect(yobi.length).toBe(2);
  });
  it('両方の 描き方に 灰色の 行', () => {
    expect(ny).toContain('torikeshiHtml(sh.runs[0]); // TORIKESHI 2026-12-18');
    expect(ny).toContain('h += torikeshiHtml(s); // TORIKESHI 2026-12-18');
  });
  it('kaiHazuseru：取消の 跡が 在る 回は false・読めない だけでは 止めない', () => {
    globalThis.UriageAgg = require('../../js/uriage-agg.js');
    const s = {
      shift_id: 's1',
      ended_at: '2026-12-10T15:00:00Z',
      trip_count: 0,
      actual_total_m: 0,
      fare_total_yen: 0,
    };
    const mk = (tk, yomenai) =>
      kansuu(
        'kaiHazuseru',
        'var EDITS = {};\nvar TORIKESHI = ' +
          JSON.stringify(tk) +
          ';\nvar TORIKESHI_YOMENAI = ' +
          yomenai +
          ';\n'
      );
    expect(mk({}, false)(s)).toBe(true);
    expect(mk({ s1: [{ shift_id: 's1' }] }, false)(s)).toBe(false);
    expect(mk({ s2: [{ shift_id: 's2' }] }, false)(s)).toBe(true);
    expect(mk({}, true)(s)).toBe(true);
  });
});
