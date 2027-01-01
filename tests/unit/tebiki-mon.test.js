// ============================================================
// M1 手入力の 日と メーターを 足さない（倉庫の 門・3b・入力の 画面の 字）2027-01-02
//   紙＝reports/daikome_kotoba_2027-01-01/sadame_m1_v4.md 決め 1・3b・4・5
//   ★門が 倉庫で 本当に 拒むかは ここでは 見ない★＝tests/db-tameshi/tebiki-mon.rollback.sql（テスト線の 倉庫・必ず rollback）
//   ここは：SQL の 塊が 道具の 守りを 通る・字が 紙の 通り・戻す SQL が 元の 字・画面の 字（期待値は 手で 書いた）
// ============================================================
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

globalThis.window = globalThis;
require('../../js/jippi-hozon.js');
const J = globalThis.JippiHozon;
const NJ = globalThis.MadaNoJi.nuru;
const ROOT = path.resolve(__dirname, '..', '..');
const yomu = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const imp = (f) => import(pathToFileURL(path.join(ROOT, f)).href);

const MON = yomu('supabase/apply-tebiki-mon.sql');
const MON_M = yomu('supabase/modosu-tebiki-mon.sql');
const MUSUBU = yomu('supabase/apply-te-gyou-musubu.sql');
const MUSUBU_M = yomu('supabase/modosu-te-gyou-musubu.sql');
const MOTO = yomu('supabase/apply-te-gyou.sql');
const src = {
  'supabase/apply-tebiki-mon.sql': MON,
  'supabase/apply-te-gyou-musubu.sql': MUSUBU,
  'supabase/modosu-te-gyou-musubu.sql': MUSUBU_M,
  'supabase/apply-te-gyou.sql': MOTO,
};

describe('倉庫の 門と 3b の SQL（当てる 道具の 守り）', () => {
  let M;
  let T;
  let Y;
  beforeAll(async () => {
    M = await imp('scripts/apply-tebiki-mon.mjs');
    T = await imp('scripts/apply-te-gyou.mjs');
    Y = await imp('scripts/apply-yaku-namae.mjs');
  });
  const block = (k, s) => T.kumitate(Object.assign({}, src, s || {}), [k])[0].block;

  it('門の 塊が 守りを 通る・書かない・definer・search_path 空', () => {
    const b = block(M.MON);
    expect(Y.kazoeru(b, M.MON).ok).toBe(true);
    const atama = b.slice(0, b.indexOf('$fn$'));
    expect(atama).toContain('security definer');
    expect(atama).toContain("set search_path = ''");
  });
  it('門の 字＝額の 2列だけ coalesce(x,0) で 比べ、変わらなければ 勤務を 見る 前に 通す', () => {
    const b = block(M.MON);
    const i = (x) => {
      const n = b.indexOf(x);
      expect(n, x).toBeGreaterThan(0);
      return n;
    };
    const jun = [
      i("if tg_op = 'UPDATE' then"),
      i('coalesce(old.denshi_yen, 0) = coalesce(new.denshi_yen, 0)'),
      i('coalesce(old.seikyu_yen, 0) = coalesce(new.seikyu_yen, 0)'),
      i('coalesce(new.denshi_yen, 0) = 0 and coalesce(new.seikyu_yen, 0) = 0'),
      i('from daikome.dk_manual_days m'),
      i('from daikome.dk_shifts s'),
      i("errcode = 'DK001'"),
    ];
    expect([...jun].sort((x, y) => x - y)).toEqual(jun);
    for (const x of [
      's.company_id = new.company_id',
      's.device_id = new.device_id',
      's.excluded is not true',
      "s.started_at >= (new.work_date::timestamp at time zone 'Asia/Tokyo')",
      "s.started_at < ((new.work_date + 1)::timestamp at time zone 'Asia/Tokyo')",
      'm.company_id = new.company_id',
      'm.work_date = new.work_date',
      'm.device_id = new.device_id',
    ])
      expect(b, x).toContain(x);
    // 額の 2列 の 他は 見ない（時間・経費・売上の 保存は 通す）
    expect(b).not.toMatch(/(old|new)\.(hours|sales_yen|expenses|toll_yen|trip_count)/);
  });
  it('1字 変えると 割れる（外した 回・日本時間・0 の 比べ）', () => {
    for (const [a, z] of [
      ['s.excluded is not true', 'true'],
      ['coalesce(old.seikyu_yen, 0) = coalesce(new.seikyu_yen, 0)', 'true'],
      ["errcode = 'DK001'", "errcode = 'P0001'"],
    ]) {
      const s = MON.replace(a, z);
      expect(s).not.toBe(MON);
      const b = block(M.MON, { 'supabase/apply-tebiki-mon.sql': s });
      expect(Y.kazoeru(b, M.MON).ok, a).toBe(false);
    }
  });
  it('呼べる 人 無し・before insert or update・delete は 入らない・道具の 字＝ファイルの 末尾', () => {
    for (const l of [...M.MON_KENGEN, ...M.MON_HIKIGANE]) expect(MON).toContain(l + '\n');
    expect(M.MON_KENGEN).toEqual([
      'revoke all on function daikome.dk_tebiki_mon() from public, anon, authenticated;',
    ]);
    expect(M.MON.auth).toBe(false);
    expect(M.MON_HIKIGANE[1]).toBe(
      'create trigger dk_tebiki_mon before insert or update on daikome.dk_manual_days for each row execute function daikome.dk_tebiki_mon();'
    );
  });
  it('3b＝手入力の 日を 見ない・元の ファイルの 関数と 1字も 違わない', () => {
    const b = block(M.MUSUBU);
    expect(Y.kazoeru(b, M.MUSUBU).ok).toBe(true);
    expect(b).not.toContain('dk_manual_days');
    expect(b).toBe(block(T.KANSUU[0]));
    for (const l of M.MUSUBU_KENGEN) {
      expect(MUSUBU).toContain(l + '\n');
      expect(MOTO).toContain(l + '\n');
      expect(MUSUBU_M).toContain(l + '\n');
    }
  });
  it('戻す SQL＝3b は 前の 字（手入力の 請求書が 在れば 結ばない）だけが 違う・門は 引き金と 関数を 消す', () => {
    const b = block(M.MUSUBU_MODOSU);
    expect(Y.kazoeru(b, M.MUSUBU_MODOSU).ok).toBe(true);
    const a = b.indexOf('  -- v5.2');
    const z = b.indexOf('  select s.shift_id into v_sh');
    expect(a).toBeGreaterThan(0);
    expect(b.slice(a, z)).toContain('coalesce(md.seikyu_yen, 0) <> 0');
    expect(b.slice(0, a) + b.slice(z)).toBe(block(M.MUSUBU));
    expect(M.MON_MODOSU).toEqual([
      'drop trigger if exists dk_tebiki_mon on daikome.dk_manual_days;',
      'drop function if exists daikome.dk_tebiki_mon();',
    ]);
    for (const l of M.MON_MODOSU) expect(MON_M).toContain(l + '\n');
  });
  it('門と 3b は 別の ファイル（当てる 順＝門 → 画面 → 3b）', () => {
    expect(MON).not.toContain('function daikome.dk_te_gyou_shift');
    expect(MUSUBU).not.toContain('function daikome.dk_tebiki_mon');
  });
});

describe('入力の 画面の 字（決め 4・5）', () => {
  const ny = yomu('nyuryoku.html');
  const kiru = (na) => {
    const a = ny.indexOf('function ' + na + '(');
    expect(a, na).toBeGreaterThan(0);
    return ny.slice(a, ny.indexOf('\n        }\n', a) + 11);
  };
  // teHantei＝どちらを 使うか（M1c-c・字ごとの 試験は tests/integration/nyuryoku-te-jun.test.js）。ここは 全部 メーターを 使う 車（jun 5）
  const teHantei = (TEBIKI) => (dev) => {
    const t = TEBIKI[dev];
    return t
      ? { denshi: { te: t.denshi_yen || 0, jun: 5 }, seikyu: { te: t.seikyu_yen || 0, jun: 5 } }
      : null;
  };
  const tsukuru = (na, TEBIKI) =>
    // eslint-disable-next-line no-new-func
    new Function(
      'teHantei',
      'TEBIKI',
      'RAW',
      'NJ',
      'JippiHozon',
      'esc',
      kiru(na) + '\nreturn ' + na + ';'
    )(teHantei(TEBIKI || {}), TEBIKI || {}, RAW, NJ, J, (x) => String(x));
  // 会社の 経費の 名前（消した 名前も）
  const RAW = {
    kindsZen: [
      { kind_id: 'toll', label: '高速代' },
      { kind_id: 'k1', label: '洗車', deleted_at: '2026-01-01' },
    ],
  };
  const ji = (h) => h.replace(/<[^>]*>/g, '');

  it('5：使っていない 額だけ 出す・両方 0 なら 出さない・釦は 無い', () => {
    const f = tsukuru('tebikiNokoriHtml', {
      A: { denshi_yen: 5000, seikyu_yen: 3000 },
      B: { denshi_yen: 0, seikyu_yen: 3000 },
      C: { denshi_yen: 5000, seikyu_yen: null },
      D: { denshi_yen: 0, seikyu_yen: 0, hours: 5 },
      E: { denshi_yen: 0, seikyu_yen: 0, sales_yen: 0, hours: 0, toll_yen: 0, expenses: { k1: 0 } },
      F: {
        denshi_yen: 5000,
        sales_yen: 12000,
        trip_count: 3,
        actual_total_m: 12500,
        total_distance_m: 30000,
        hours: 4.5,
        toll_yen: 800,
        expenses: { k1: 1000, k9: 200 },
      },
    });
    expect(ji(f('A'))).toBe('手入力の電子決済 5,000円・請求書 3,000円は使っていません');
    expect(ji(f('B'))).toBe('手入力の請求書 3,000円は使っていません');
    expect(ji(f('C'))).toBe('手入力の電子決済 5,000円は使っていません');
    // 2027-01-02 Y2 決め8：倉庫に 在る 物を 全部（0 と 空は 出さない）
    expect(ji(f('D'))).toBe('手入力の時間 5は使っていません');
    expect(ji(f('F'))).toBe(
      '手入力の電子決済 5,000円・売上 12,000円・回数 3回・実車距離 12.5km・総走行距離 30km・時間 4.5・高速代 800円・洗車 1,000円・その他 200円は使っていません'
    );
    expect(f('E')).toBe('');
    expect(f('Z')).toBe('');
    expect(f('A')).not.toMatch(/<button|data-man-del/);
  });
  it('5：メーターの 車の 中だけに 出す', () => {
    const s = kiru('shaHitotsu');
    const a = s.indexOf('} else if (sh) {');
    const n = s.indexOf('naka += tebikiNokoriHtml(dev);');
    const z = s.indexOf('var t = TEBIKI[dev] || {};');
    expect(a).toBeGreaterThan(0);
    expect(n).toBeGreaterThan(a);
    expect(n).toBeLessThan(z);
  });
  it('4：門の 字＝打った 額・種類ごと・他の 欄は 空（今の 字）', () => {
    const f = tsukuru('tebikiMonJi');
    expect(f('denshi_yen', '5,000')).toBe(
      '電子決済 5,000円は保存していません。メーターの欄に打ち直してください'
    );
    expect(f('seikyu_yen', '3000')).toBe(
      '請求書 3,000円は保存していません。メーターの欄に打ち直してください'
    );
    expect(f('hours', '5')).toBe('');
    expect(f('sales_yen', '5000')).toBe('');
  });

  // 本物の saveTebiki を 動かす（倉庫の 返事だけ 作り物）
  async function hozon(r, field, value) {
    const ERR = {};
    let yonda = 0;
    const f = new Function(
      'COMPANY',
      'yomenaiNara',
      'HI',
      'TEBIKI_HI',
      'TEBIKI',
      'teJunban',
      'SESS',
      'JippiHozon',
      'shirushiNuru',
      'uraTanomu',
      'esc',
      kiru('tebikiMonJi') + kiru('tebikiMonKa') + kiru('saveTebiki') + '\nreturn saveTebiki;'
    )(
      { company_id: 'c' },
      () => false,
      '2026-03-05',
      '2026-03-05',
      { A: { hours: 5 } },
      (dev, k, t) => Promise.resolve().then(t),
      {},
      Object.assign({}, J, { saveTebiki: () => Promise.reject(r) }),
      () => {},
      () => yonda++,
      String
    );
    // 返事の 受け手（本物＝kotaeOf）。mon＝門の 字（日・車名つき）で 出す 印
    await f('A', field, value, {
      ok: () => {},
      ng: (m, _r, mon) => Object.assign(ERR, { ji: m, mon: !!mon }),
    });
    return { ERR, yonda };
  }
  const henji = (status, j) => ({ ok: false, status, json: () => Promise.resolve(j) });
  it('4：門（DK001）＝読み直して 門の 印（字は errNuru が tebikiMonJi で 出す）', async () => {
    expect(await hozon(henji(400, { code: 'DK001' }), 'denshi_yen', '5000')).toEqual({
      ERR: { ji: '保存できませんでした。通信を確認してください。', mon: true },
      yonda: 1,
    });
  });
  it('4：他の 失敗＝今の 字・読み直さない（字の 無い 返事・通信の 失敗も）', async () => {
    const IMA = {
      ERR: { ji: '保存できませんでした。通信を確認してください。', mon: false },
      yonda: 0,
    };
    expect(await hozon(henji(400, { code: 'P0001' }), 'seikyu_yen', '3000')).toEqual(IMA);
    expect(
      await hozon(
        { ok: false, status: 500, json: () => Promise.reject(new Error('x')) },
        'seikyu_yen',
        '3000'
      )
    ).toEqual(IMA);
    expect(await hozon(new Error('net'), 'seikyu_yen', '3000')).toEqual(IMA);
  });
  it('4：時間だけの 保存が 門に 当たった（古い 写し）＝今の 字で 読み直す', async () => {
    expect(await hozon(henji(400, { code: 'DK001' }), 'hours', '6')).toEqual({
      ERR: { ji: '保存できませんでした。通信を確認してください。', mon: false },
      yonda: 1,
    });
  });
  it('4：メーターの 欄に 打ち直せたら その 種類の 字を 消す', () => {
    // 同じ 日・車・項目 だけ（動きは e2e nyuryoku-mada-no-ji の 11）
    expect(kiru('kotaeOf')).toContain('return e.mon && e.meta.hi === r.hi');
    expect(kiru('errNuru')).toContain('tebikiMonJi(m.f, e.ji)');
  });
});
