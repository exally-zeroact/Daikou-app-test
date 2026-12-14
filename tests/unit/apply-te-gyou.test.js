// ============================================================
// TEGYOU（請求書アプリで 手で 足した 車つきの 行を 事務所の 車ごとの 請求書に 結ぶ）2026-12-13 定め v5.1 の 守り
//   ①本物の SQL から 関数 3本と K2 の 塊を 切り出せ、守りを 全部 通る
//   ②書いて よい 表・列の 外を 書くと 止まる（結びの 関数は 書かない・名前の 引き金は extra だけ・rpc は seikyu_yen だけ）
//   ③search_path は '' の 1行・security invoker・中の delete／insert／execute は 止まる
//   ④在って ほしい 字（持ち主の 確かめ・例外を 投げない・断る 字）を 消すと 割れる
//   ⑤道具が 書く 呼べる 人・引き金の 文＝SQL の ファイルの 末尾と 同じ字
//   ⑥窓 2本は 同じ 結び（関数 1本・同じ 手の行の 条件）・sql-guard を 通る・te は 末尾
//   ⑦入力の 画面は te を 読み、手の行の 字を 出す／事務所の 名前の 保存は 決まった 日本語の 訳だけ 出す
// ============================================================
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..', '..');
let M;
let Y;
let G;
beforeAll(async () => {
  M = await import(pathToFileURL(path.join(ROOT, 'scripts', 'apply-te-gyou.mjs')).href);
  Y = await import(pathToFileURL(path.join(ROOT, 'scripts', 'apply-yaku-namae.mjs')).href);
  G = await import(pathToFileURL(path.join(ROOT, 'scripts', 'sql-guard.mjs')).href);
});
const yomu = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const SQL = yomu('supabase/apply-te-gyou.sql');
const K2SQL = yomu('supabase/apply-k2-shift-hazusu.sql');
const src = (s, k2) => ({
  'supabase/apply-te-gyou.sql': s,
  'supabase/apply-k2-shift-hazusu.sql': k2 === undefined ? K2SQL : k2,
});
const kae = (a, b, moto = SQL) => {
  const s = moto.replace(a, b);
  expect(s, a + ' が SQL に 無い').not.toBe(moto);
  return s;
};
const KOTOWARI =
  'この車の名前は請求書アプリの明細で使っています。空や他の車と同じ名前にはできません';

describe('apply-te-gyou の 守り', () => {
  it('⑥ 駐車場代の 見分けは 必ず 真偽（coalesce … false）・hazusu は 駐車場代の 行を 外さない', () => {
    const sql = SQL;
    const kc = M.KANSUU.find((k) => k.na === 'dk_chusha');
    const kh = M.KANSUU.find((k) => k.na === 'dk_te_gyou_hazusu');
    const bc = Y.kiridasu(sql, kc);
    expect(Y.kazoeru(bc, kc).ok).toBe(true);
    // coalesce を 外すと NULL を 返し得る＝守りが 落とす
    expect(Y.kazoeru(bc.replace('    false\n  );', '    null\n  );'), kc).ok).toBe(false);
    const bh = Y.kiridasu(sql, kh);
    expect(
      Y.kazoeru(
        bh.replace('             and not daikome.dk_chusha(m.destination, m.extra)\n', ''),
        kh
      ).ok
    ).toBe(false);
  });

  it('① 関数 4本（6番 駐車場代の 見分け を 足した）と K2 を 切り出し、守りを 通る', () => {
    const kumi = M.kumitate(src(SQL), M.KANSUU);
    expect(kumi.map((x) => x.k.na)).toEqual([
      'dk_te_gyou_shift',
      'dk_te_gyou_namae',
      'dk_te_gyou_hazusu',
      'dk_chusha',
    ]);
    for (const { k, block } of kumi) {
      expect(block.startsWith(k.atama)).toBe(true);
      expect(block).not.toMatch(/\bgrant\b|\brevoke\b|\btrigger dk_/i);
      expect(Y.kazoeru(block, k).ok, k.na).toBe(true);
    }
    const [k2] = M.kumitate(src(SQL), [M.K2]);
    expect(Y.kazoeru(k2.block, M.K2).ok).toBe(true);
  });

  it('② 書いて よい 表・列の 外は 止まる', () => {
    // 結びの 関数に 書きを 足す
    const s1 = kae(
      '  if v_n is distinct from 1 then',
      '  update daikome.dk_shift_edits e set seikyu_yen = null where e.shift_id = v_sh;\n  if v_n is distinct from 1 then'
    );
    expect(() => M.kumitate(src(s1), M.KANSUU)).toThrow('dk_te_gyou_shift');
    // 名前の 引き金が 額を 書く
    const s2 = kae(
      '     set extra = m.extra || v_patch',
      '     set amount = 0, extra = m.extra || v_patch'
    );
    expect(() => M.kumitate(src(s2), M.KANSUU)).toThrow('書く 列');
    // rpc が 売上の 手打ちを 書く
    const s3 = kae(
      '         set seikyu_yen = null\n       where e.shift_id = any (v_ids)\n         and e.seikyu_yen is not null;\n      get diagnostics v_c',
      '         set seikyu_yen = null, uriage_yen = null\n       where e.shift_id = any (v_ids)\n         and e.seikyu_yen is not null;\n      get diagnostics v_c'
    );
    expect(() => M.kumitate(src(s3), M.KANSUU)).toThrow('書く 列');
    // rpc が 他の 表を 書く
    const s4 = kae(
      '      update daikome.dk_shift_edits e\n         set seikyu_yen = null',
      '      update daikome.dk_trips e\n         set seikyu_yen = null'
    );
    expect(() => M.kumitate(src(s4), M.KANSUU)).toThrow('dk_trips');
    // K2 が 他の 表を 書く
    const k2 = kae(
      '  update daikome.dk_shifts s\n     set excluded = p_hazusu',
      '  update daikome.dk_shift_edits s\n     set excluded = p_hazusu',
      K2SQL
    );
    expect(() => M.kumitate(src(SQL, k2), [M.K2])).toThrow('dk_shift_edits');
  });

  it('③ search_path・security definer・中の 危ない 語', () => {
    const s1 = SQL.replace(
      "create or replace function public.dk_te_gyou_hazusu(p_ids uuid[], p_mae jsonb)\nreturns json\nlanguage plpgsql\nsecurity definer\nset search_path = ''",
      'create or replace function public.dk_te_gyou_hazusu(p_ids uuid[], p_mae jsonb)\nreturns json\nlanguage plpgsql\nsecurity definer\nset search_path = public'
    );
    expect(s1).not.toBe(SQL);
    expect(() => M.kumitate(src(s1), M.KANSUU)).toThrow('search_path');
    const s2 = kae('stable\nsecurity definer', 'stable\nsecurity invoker');
    expect(() => M.kumitate(src(s2), M.KANSUU)).toThrow('security');
    for (const w of [
      'delete from daikou.meisai m where m.id = new.device_id::uuid;',
      "execute 'select 1';",
      'insert into daikou.meisai(id) values (gen_random_uuid());',
    ]) {
      const s = kae(
        '  v_patch := jsonb_build_object',
        '  ' + w + '\n  v_patch := jsonb_build_object'
      );
      expect(() => M.kumitate(src(s), M.KANSUU)).toThrow(/delete|insert|execute/);
    }
  });

  it('④ 在って ほしい 字を 消すと 割れる', () => {
    const kumi = (s) => M.kumitate(src(s), M.KANSUU);
    const ok = (s, na) => {
      const x = kumi(s).find((y) => y.k.na === na);
      return Y.kazoeru(x.block, x.k).ok;
    };
    // 持ち主の 確かめ（他人の 回を 探らせない）
    expect(ok(kae('auth.uid() is distinct from p_user', 'false'), 'dk_te_gyou_shift')).toBe(false);
    // 2台 同じ 名前で 結ばない
    expect(ok(kae('v_n is distinct from 1', 'v_n < 1'), 'dk_te_gyou_shift')).toBe(false);
    // 断る 字
    expect(ok(kae(KOTOWARI, '保存できません'), 'dk_te_gyou_namae')).toBe(false);
    // 例外を 外へ 出さない
    expect(
      ok(
        kae('exception when others then', 'exception when no_data_found then'),
        'dk_te_gyou_hazusu'
      )
    ).toBe(false);
    // ごみ箱の 行を 外すと 割れる（v5.1 X1＝ごみ箱の 行も 名前を 変える）
    const s = kae(
      "   where m.user_id = v_owner\n     and coalesce(m.extra ->> 'dk_source', '') = ''\n     and coalesce(m.extra ->> 'dk_ref', '') = ''\n     and btrim(coalesce(m.extra ->> 'dk_car', '')) = v_old\n     and (\n       not v_hoka\n       or (\n         exists (\n           select 1 from daikome.dk_shifts s\n            where s.company_id = new.company_id\n              and s.device_id = new.device_id\n              and s.excluded is not true\n              and s.started_at >= (m.date::timestamp at time zone 'Asia/Tokyo')\n              and s.started_at < ((m.date + 1)::timestamp at time zone 'Asia/Tokyo')\n         )\n         and not exists (\n           select 1\n             from daikome.dk_device_labels l\n             join daikome.dk_companies c on c.company_id = l.company_id and c.owner_id = v_owner\n             join daikome.dk_shifts s on s.company_id = l.company_id and s.device_id = l.device_id\n            where btrim(coalesce(l.label, '')) = v_old\n              and not (l.company_id = new.company_id and l.device_id = new.device_id)\n              and s.excluded is not true\n              and s.started_at >= (m.date::timestamp at time zone 'Asia/Tokyo')\n              and s.started_at < ((m.date + 1)::timestamp at time zone 'Asia/Tokyo')\n         )\n       )\n     );\n  return null;",
      '   where m.user_id = v_owner and m.deleted_at is null;\n  return null;'
    );
    expect(ok(s, 'dk_te_gyou_namae')).toBe(false);
  });

  it('⑤ 呼べる 人・引き金の 文＝SQL の 末尾と 同じ字・K2 の 呼べる 人＝K2 の ファイル', () => {
    for (const x of [...M.KENGEN, ...M.HIKIGANE]) expect(SQL).toContain(x);
    for (const x of M.K2_KENGEN) expect(K2SQL).toContain(x);
    // 関数の 形と 呼べる 人の 文の 形が 揃う
    expect(M.KANSUU[0].atama).toContain('(p_user uuid, p_car text, p_date date)');
    expect(M.KANSUU[2].atama).toContain('(p_ids uuid[], p_mae jsonb)');
    expect(M.KENGEN.join('\n')).toContain('daikome.dk_te_gyou_shift(uuid, text, date)');
    expect(M.KENGEN.join('\n')).toContain('public.dk_te_gyou_hazusu(uuid[], jsonb)');
    // 引き金の 関数は authenticated からも 外す・anon・PUBLIC は 全部 外す
    expect(M.KENGEN.filter((x) => /from public, anon/.test(x)).length).toBe(4); // 6番 dk_chusha を 足した
    expect(M.HIKIGANE[1]).toContain('after update of label on daikome.dk_device_labels');
    // 呼べる 人の 判じ
    const k = M.KANSUU[0];
    expect(M.kengenOk2({ anon: false, pub: false, auth: true }, k)).toBe(true);
    expect(M.kengenOk2({ anon: true, pub: false, auth: true }, k)).toBe(false);
    expect(M.kengenOk2({ anon: false, pub: false, auth: true }, M.KANSUU[1])).toBe(false);
  });

  it('⑥ 窓 2本は 同じ 結び・sql-guard を 通る・te は 末尾', () => {
    const gyou = yomu('supabase/apply-dk-meisai-gyou.sql');
    const goukei = yomu('supabase/apply-dk-meisai-gyoumu-goukei.sql');
    const TE = [
      "daikome.dk_te_gyou_shift(m.user_id, m.extra ->> 'dk_car', m.date) t(shift_id)",
      "COALESCE(m.extra ->> 'dk_source', '') = ''",
      "COALESCE(m.extra ->> 'dk_ref', '') = ''",
      "btrim(COALESCE(m.extra ->> 'dk_car', '')) <> ''",
      't.shift_id IS NOT NULL',
      'm.deleted_at IS NULL',
    ];
    for (const x of TE) {
      expect(gyou, x).toContain(x);
      expect(goukei, x).toContain(x);
    }
    expect(gyou).toMatch(/AS seq,\s*false AS te/);
    expect(gyou).toMatch(/NULL::integer AS seq,\s*true AS te/);
    for (const s of [gyou, goukei]) {
      expect(s).toContain('set (security_invoker = true)');
      expect(G.guard(s).ok).toBe(true);
    }
    // 入力の 直し・rpc・K2 も 同じ 関数 1本を 呼ぶ（結びの 決まりを 2か所に 書かない）
    expect(yomu('supabase/apply-meisai-naosu.sql')).toContain('daikome.dk_te_gyou_shift(v_uid');
    expect(SQL).toContain('daikome.dk_te_gyou_shift(v_uid, v_k.car, v_k.hi)');
    expect(K2SQL).toContain('g.te is true');
  });

  it('⑦ 入力の 画面と 事務所の 名前の 保存', () => {
    const ny = yomu('nyuryoku.html');
    expect(ny).toContain(
      'dk_meisai_gyou?select=id,shift_id,date,company,name,destination,amount,seq,te,chusha&'
    );
    expect(ny).toContain("'直しました（請求書アプリの明細）'");
    expect(ny).toContain(
      '手で足した行＝ここで直すと請求書アプリにも入ります（売上は変わりません）'
    );
    const da = yomu('dashboard.html');
    const a = da.indexOf('var LABEL_KOTOWARI');
    const b = da.indexOf('\n        }', da.indexOf('function labelNoKotowari', a));
    expect(a).toBeGreaterThan(0);
    // eslint-disable-next-line no-new-func
    const f = new Function(da.slice(a, b + 10) + '\nreturn labelNoKotowari;')();
    expect(f({ code: 'P0001', message: KOTOWARI })).toBe(KOTOWARI);
    // 英語の 生の 字・他の 訳・読めない 返事は 今まで 通りの 字
    expect(f({ message: 'dk_company_off' })).toBe('車の名前を保存できませんでした。');
    expect(f({ message: 'duplicate key value violates unique constraint' })).toBe(
      '車の名前を保存できませんでした。'
    );
    expect(f(null)).toBe('車の名前を保存できませんでした。');
    // 倉庫の 断る 字と 画面の 字が 同じ（片方だけ 直すと 訳が 出ない）
    expect(SQL).toContain("message = '" + KOTOWARI + "'");
  });
});
