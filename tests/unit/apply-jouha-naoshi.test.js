// ============================================================
// scripts/apply-jouha-naoshi.mjs の 守り 2026-12-21 JOUHA（apply-meisai-naosu.test.js と 同じ 形）
//   ①本物の SQL は 通る（文は 決まった 形だけ・関数の 塊を 返す）
//   ②決まりの 外の 文（drop table・truncate・別の 表への grant・文の 重ね）・begin/commit 抜けは 止まる
//   ③関数の 中：他の 表へ insert／update・距離の 列・delete・execute は 止まる
//   ④security invoker・search_path の 違いは 止まる（注釈の 字では 通さない）
//   ⑤在って ほしい 字（控えの 比べ・効いている 判じ 等）を 消すと 止まる
//   ⑥読み戻しの 判じ：良い 姿は OK・anon の 実行権・invoker 抜け・引き金の 数・決まりの 形が 違えば NG
//   ⑦道具が 数える 呼べる 人の 2文・仕掛け 3本＝SQL の 字／道具の 順（apply-jouha-naoshi → apply-naoshi-rireki）が 頭に
// ============================================================
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..', '..');
let M;
beforeAll(async () => {
  M = await import(pathToFileURL(path.join(ROOT, 'scripts', 'apply-jouha-naoshi.mjs')).href);
});
const SQL = fs
  .readFileSync(path.join(ROOT, 'supabase', 'apply-jouha-naoshi.sql'), 'utf8')
  .replace(/\r\n/g, '\n');
const kae = (a, b) => {
  const s = SQL.replace(a, b);
  expect(s, a + ' が SQL に 無い').not.toBe(SQL);
  return s;
};

describe('apply-jouha-naoshi の 守り', () => {
  it('① 本物の SQL は 通る・関数の 塊を 返す', () => {
    const b = M.shiraberu(SQL);
    expect(b.startsWith(M.K.atama)).toBe(true);
    expect(b.trimEnd().endsWith('$fn$;')).toBe(true);
    // 2回 流しても 落ちない 形
    expect(SQL).toContain('create table if not exists daikome.dk_jouha_naoshi (');
    expect(SQL).toContain('drop policy if exists dk_jouha_naoshi_owner_sel');
    expect(SQL).toContain('drop trigger if exists dk_kaisha_on_dake on daikome.dk_jouha_naoshi;');
  });
  it('② 決まりの 外の 文・begin/commit 抜け・同じ 文の 重ねは 止まる', () => {
    for (const w of [
      'drop table daikome.dk_trips;',
      'truncate daikome.dk_jouha_naoshi;',
      'grant insert on daikome.dk_jouha_naoshi to authenticated;',
      'grant select on public.dk_jouha_naoshi to anon;',
      'drop table if exists daikome.dk_jouha_naoshi;',
      'alter table daikome.dk_jouha_naoshi disable row level security;',
      "notify pgrst, 'reload schema';",
    ]) {
      const s = kae('-- 6 窓を 倉庫の API に 知らせる', w + '\n-- 6 窓を 倉庫の API に 知らせる');
      expect(() => M.shiraberu(s), w).toThrow();
    }
    expect(() => M.shiraberu(kae('\nbegin;\n', '\n'))).toThrow('begin');
    expect(() => M.shiraberu(kae('\ncommit;\n', '\n'))).toThrow('commit');
    // 注釈に 隠した 文は 当たらない＝通っても 害なし・字の 中の ; も 文に しない
    expect(() =>
      M.shiraberu(kae('-- 6 窓を', '-- drop table daikome.dk_trips;\n-- 6 窓を'))
    ).not.toThrow();
  });
  it('③ 関数の 中：他の 表へ 入れる・書き換える・距離・delete・execute は 止まる', () => {
    const mae = '  -- ⑦ 乗車の 額（距離には 触らない）';
    for (const [w, re] of [
      ['insert into daikou.meisai (id) values (gen_random_uuid());', /daikou\.meisai/],
      [
        'update daikome.dk_employees e set fare_yen = 0 where e.employee_id = v_uid;',
        /dk_employees/,
      ],
      [
        'update daikome.dk_trips t set distance_m = 0 where t.trip_id = v_t.trip_id;',
        /列|distance/,
      ],
      ['delete from daikome.dk_jouha_naoshi n where n.seq = p_seq;', /delete/],
      ["execute 'select 1';", /execute/],
    ]) {
      const s = kae(mae, '  ' + w + '\n' + mae);
      expect(() => M.shiraberu(s), w).toThrow(re);
    }
  });
  it('④ security invoker・search_path の 違いは 止まる', () => {
    expect(() => M.shiraberu(kae('\nsecurity definer\n', '\nsecurity invoker\n'))).toThrow(
      'security'
    );
    expect(() =>
      M.shiraberu(kae("set search_path = ''\nas $fn$", 'set search_path = public\nas $fn$'))
    ).toThrow('search_path');
    expect(() =>
      M.shiraberu(
        kae(
          "set search_path = ''\nas $fn$",
          "-- set search_path = ''\nset search_path = public\nas $fn$"
        )
      )
    ).toThrow('search_path');
  });
  it('⑤ 在って ほしい 字を 消すと 止まる（控えの 比べ・効いている 判じ・no_key）', () => {
    expect(() => M.shiraberu(kae('v_t.fare_yen is distinct from p_hikae', 'false'))).toThrow(
      '在って'
    );
    expect(() =>
      M.shiraberu(
        kae(
          'if v_r.trip_started_at = v_t.started_at and v_r.amount = v_t.fare_yen then',
          'if true then'
        )
      )
    ).toThrow('在って');
    expect(() => M.shiraberu(kae('if v_t.started_at is null then', 'if false then'))).toThrow(
      '在って'
    );
  });

  const yoi = () => ({
    rls: true,
    invoker: true,
    mado_retsu: 8,
    kimari: [{ na: 'dk_jouha_naoshi_owner_sel', cmd: 'SELECT' }],
    anon: false,
    pub: false,
    auth: true,
    definer: true,
    config: 'search_path=""',
    d: M.shiraberu(SQL),
    auth_kaku: false,
    srv_kesu: true,
    kaisha: 1,
    naoshi: [
      'dk_naoshi_dk_jouha_naoshi_i',
      'dk_naoshi_dk_jouha_naoshi_u',
      'dk_naoshi_dk_jouha_naoshi_d',
    ],
    hikigane_zen: 4,
    gyou: 0,
  });
  it('⑥ 読み戻し：良い 姿は OK・壊した 姿は 全部 NG', () => {
    expect(M.hanjiru(yoi())).toEqual([]);
    expect(M.hanjiru({ ...yoi(), gyou: 12 })).toEqual([]); // 2回目（行が 在る）でも OK
    for (const [k, v] of [
      ['anon', true],
      ['pub', true],
      ['auth', false],
      ['invoker', false],
      ['rls', false],
      ['mado_retsu', 7],
      ['kimari', [{ na: 'dk_jouha_naoshi_owner_sel', cmd: 'ALL' }]],
      ['definer', false],
      ['config', 'search_path=public'],
      ['auth_kaku', true],
      ['srv_kesu', false],
      ['kaisha', 0],
      ['naoshi', ['dk_naoshi_dk_jouha_naoshi_i', 'dk_naoshi_dk_jouha_naoshi_u']],
      ['hikigane_zen', 3],
      ['d', ''],
    ])
      expect(M.hanjiru({ ...yoi(), [k]: v }).length, k).toBeGreaterThan(0);
    expect(M.hanjiru(null).length).toBeGreaterThan(5);
  });
  it('⑥ 読み戻しの 問いは anon の 実行権を proacl（aclexplode）で 実測・引き金 4本を 読む', () => {
    expect(M.YOMIMODOSHI).toContain('aclexplode(coalesce(p.proacl, acldefault');
    expect(M.YOMIMODOSHI).toContain("rolname = 'anon'");
    expect(M.YOMIMODOSHI).toContain("g.tgname = 'dk_kaisha_on_dake'");
    expect(M.YOMIMODOSHI).toContain("to_regprocedure('daikome.dk_naoshi_kiroku()')");
  });
  it('⑦ 呼べる 人の 2文・仕掛け 3本＝SQL の 字／道具の 順が 頭と 紙に', () => {
    for (const k of M.KENGEN) expect(SQL).toContain(k);
    expect(M.K.sig).toBe('dk_jouha_naosu(uuid,integer,integer,integer)');
    const src = fs.readFileSync(path.join(ROOT, 'scripts', 'apply-jouha-naoshi.mjs'), 'utf8');
    expect(src).toContain('★道具の 順★ この 道具 → scripts/apply-naoshi-rireki.mjs');
    expect(SQL).toContain('★道具の 順★ apply-jouha-naoshi.mjs → apply-naoshi-rireki.mjs');
    const nr = fs.readFileSync(path.join(ROOT, 'scripts', 'apply-naoshi-rireki.mjs'), 'utf8');
    expect(nr).toContain('scripts/apply-jouha-naoshi.mjs');
  });
});
