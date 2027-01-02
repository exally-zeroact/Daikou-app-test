// ============================================================
// JOUHA 2026-12-21 事務所の 乗車の 履歴で 現金・電子決済の 額を 直す＝倉庫の 紙（字で 見る）と 入力の 画面
//   紙＝C:/Users/zeroa/reports/daikome_jimusho_jouha_rireki_v3.md・_v1b.md・_v4.md
//   ①apply-jouha-naoshi.sql（1取引・表の 形・権限・窓の invoker・関数の 判じと 鍵の 順・直しの 履歴の 仕掛け）
//     ＝倉庫には 繋がない。関数の 期待値（確かめ 1〜4・H・G1）は tests/db-tameshi/jouha-naosu.rollback.sql（席が テスト線で 流す）
//   ②windows-public.sql の 窓＝当てる 紙の 窓／仕掛けの 字＝apply-naoshi-rireki.mjs の shikake()
//   ③入力の 画面：読み（res[19]・res[20]）・履歴の 行（時刻順・請求書は 欄なし・印は 効いている 時だけ・電子決済の 字）
//     ・返事の 字・同じ 欄を 2回 押しても 送りは 1回（期待値で 動かす）
// ============================================================
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// 塗る字の 決まり（欄の 額）は 本物の js/jippi-hozon.js を 使う（2027-01-02 Y1）
beforeAll(async () => {
  globalThis.window = globalThis;
  await import('../../js/jippi-hozon.js');
});

const ROOT = path.resolve(__dirname, '..', '..');
const yomu = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const SQL = yomu('supabase/apply-jouha-naoshi.sql');
const naka = SQL.split('\n')
  .filter((x) => !x.trim().startsWith('--'))
  .join('\n');
const MADO_RE = /create or replace view public\.dk_jouha_naoshi as[\s\S]*?;\n/;
const fn = (() => {
  const a = naka.indexOf('create or replace function public.dk_jouha_naosu(');
  const b = naka.indexOf('\n$fn$;', a);
  return naka.slice(a, b);
})();

describe('① apply-jouha-naoshi.sql', () => {
  it('1つの 取引・notify は 中', () => {
    const bun = naka.trim();
    expect(bun.startsWith('begin;')).toBe(true);
    expect(bun.endsWith('commit;')).toBe(true);
    expect((naka.match(/^begin;$/gm) || []).length).toBe(1);
    expect((naka.match(/^commit;$/gm) || []).length).toBe(1);
    expect(naka.indexOf("notify pgrst, 'reload schema';")).toBeLessThan(naka.indexOf('commit;'));
  });
  it('表の 形（列・NOT NULL・0以上・鍵・2回 流せる）', () => {
    expect(naka).toContain('create table if not exists daikome.dk_jouha_naoshi (');
    for (const x of [
      'company_id uuid not null references daikome.dk_companies(company_id) on delete cascade,',
      'device_id text not null,',
      'shift_started_at timestamptz not null,',
      'seq integer not null,',
      'trip_started_at timestamptz not null,',
      'amount integer not null check (amount >= 0),',
      'meter_yen integer not null,',
      'updated_at timestamptz not null default now(),',
      'primary key (company_id, device_id, shift_started_at, seq)',
    ])
      expect(naka).toContain(x);
  });
  it('権限：持ち主は select だけ・書くのは 関数と service_role・RLS', () => {
    for (const x of [
      'alter table daikome.dk_jouha_naoshi enable row level security;',
      'revoke all on daikome.dk_jouha_naoshi from public, anon, authenticated;',
      'grant select on daikome.dk_jouha_naoshi to authenticated;',
      'grant select, insert, update, delete on daikome.dk_jouha_naoshi to service_role;',
      'using (company_id in (select c.company_id from daikome.dk_companies c where c.owner_id = auth.uid()));',
    ])
      expect(naka).toContain(x);
    expect(naka).not.toMatch(/grant[^;]*(insert|update|delete)[^;]*to (anon|authenticated)/i);
    const pols = naka.match(/create policy [^;]*;/g) || [];
    expect(pols.length).toBe(1);
    expect(pols[0]).toContain('for select to authenticated');
  });
  it('窓：invoker を 付け直す・anon は 断る・受け口は 読む と 消すだけ', () => {
    expect(naka).toMatch(MADO_RE);
    expect(naka).toContain('alter view public.dk_jouha_naoshi set (security_invoker = true);');
    expect(naka.indexOf('alter view public.dk_jouha_naoshi')).toBeGreaterThan(
      naka.indexOf('create or replace view public.dk_jouha_naoshi')
    );
    expect(naka).toContain(
      'revoke all on public.dk_jouha_naoshi from public, anon, authenticated;'
    );
    expect(naka).toContain('grant select on public.dk_jouha_naoshi to authenticated;');
    expect(naka).toContain('grant select, delete on public.dk_jouha_naoshi to service_role;');
  });
  it('関数：definer・search_path・authenticated だけ・判じの 順（①〜⑤）', () => {
    expect(fn).toContain(
      'create or replace function public.dk_jouha_naosu(p_shift_id uuid, p_seq integer, p_amount integer, p_hikae integer)'
    );
    expect(fn).toMatch(/\nsecurity definer\n/);
    expect(fn).toContain("set search_path = ''");
    expect(naka).toContain(
      'revoke all on function public.dk_jouha_naosu(uuid, integer, integer, integer) from public, anon;'
    );
    expect(naka).toContain(
      'grant execute on function public.dk_jouha_naosu(uuid, integer, integer, integer) to authenticated;'
    );
    const jun = ["'not_yours'", "'no_trip'", "'invoice'", "'no_key'", "'no_total'", "'chigau'"].map(
      (x) => fn.indexOf(x)
    );
    jun.forEach((i) => expect(i).toBeGreaterThan(0));
    expect(jun.slice().sort((a, b) => a - b)).toEqual(jun);
    expect(fn).toContain("v_t.payment_type not in ('cash', 'denshi')");
    expect(fn).toContain('if v_t.started_at is null then');
    expect(fn).toContain('if v_sh.fare_total_yen is null then');
    expect(fn).toContain('if v_t.fare_yen is distinct from p_hikae then');
    expect(fn).toContain('p_amount < 0');
  });
  it('鍵の 順 dk_shifts（for no key update）→ dk_trips → 表 → dk_shift_edits・書きは 鍵の 後', () => {
    const i = (x) => fn.indexOf(x);
    const a = i('for no key update;');
    const b = i('from daikome.dk_trips t');
    const c = i('from daikome.dk_jouha_naoshi n');
    const d = i('for update of e;');
    const w = i('insert into daikome.dk_jouha_naoshi');
    expect(a > 0 && a < b && b < c && c < d && d < w).toBe(true);
  });
  it('⑥ meter_yen：効いている 行（始め 同じ かつ 額＝今の fare_yen）だけ 残す・他は 今の fare_yen（_v4 止め1）', () => {
    expect(fn).toContain('v_meter := v_t.fare_yen;');
    expect(fn).toContain(
      'if v_r.trip_started_at = v_t.started_at and v_r.amount = v_t.fare_yen then\n      v_meter := v_r.meter_yen;'
    );
    expect(fn).toContain('on conflict (company_id, device_id, shift_started_at, seq) do update');
    expect(fn).toContain('meter_yen = excluded.meter_yen');
  });
  it('⑦〜⑩：乗車の 額・合計に 差・電子決済なら denshi_meter に 差・その 回の 売上の 手打ちを 外す・距離は 触らない', () => {
    expect(fn).toContain(
      'update daikome.dk_trips t set fare_yen = p_amount where t.trip_id = v_t.trip_id;'
    );
    expect(fn).toContain('set fare_total_yen = s.fare_total_yen + v_sa');
    expect(fn).toContain("if v_t.payment_type = 'denshi' then");
    expect(fn).toContain('set denshi_meter_yen = coalesce(s.denshi_meter_yen, 0) + v_sa');
    expect(fn).toContain('set uriage_yen = null, uriage_at = null');
    expect(fn).not.toMatch(/distance|trip_count|seikyu_yen/);
    // 請求書の 手打ちは 外さない（請求書の 乗車は 明細で 直す）
    expect(fn).not.toContain('daikou.meisai');
  });
});

describe('①b 止めた 会社の 引き金', () => {
  it('dk_kaisha_on_dake を 表に 1本（apply-kaisha-on-dake.sql と 同じ 形）・表の 後', () => {
    const x =
      'create trigger dk_kaisha_on_dake before insert or update or delete on daikome.dk_jouha_naoshi\n  for each row execute function daikome.dk_kaisha_on_dake();';
    expect(naka).toContain('drop trigger if exists dk_kaisha_on_dake on daikome.dk_jouha_naoshi;');
    expect(naka).toContain(x);
    expect((naka.match(/create trigger /g) || []).length).toBe(1);
    expect(naka.indexOf(x)).toBeGreaterThan(naka.indexOf('create table if not exists'));
  });
});

describe('② 窓の 紙・直しの 履歴の 仕掛け', () => {
  it('windows-public.sql の 窓＝当てる 紙の 窓（字が 同じ）', () => {
    const w = yomu('supabase/windows-public.sql');
    const m1 = naka.match(MADO_RE)[0];
    const m2 = w.match(MADO_RE);
    expect(m2).not.toBe(null);
    expect(m2[0]).toBe(m1);
    expect(w).toContain('alter view public.dk_jouha_naoshi set (security_invoker = true);');
  });
  let R;
  beforeAll(async () => {
    R = await import(pathToFileURL(path.join(ROOT, 'scripts', 'apply-naoshi-rireki.mjs')).href);
  });
  it('仕掛け 3本＝apply-naoshi-rireki.mjs の shikake() の 字と 同じ・名簿に 在る', () => {
    expect(R.TAISHO).toContain('daikome.dk_jouha_naoshi');
    const mine = R.shikake().filter((x) => x.includes(' on daikome.dk_jouha_naoshi '));
    expect(mine.length).toBe(3);
    for (const x of mine) expect(naka).toContain(x);
    expect(naka.indexOf(mine[0])).toBeGreaterThan(naka.indexOf('create table if not exists'));
  });
});

// ── 入力の 画面の 関数を 切り出して 動かす（torikeshi-kura.test.js と 同じ 形）──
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
const kakusu = (na) => {
  const a = ny.indexOf('var ' + na + ' = {');
  return ny.slice(a, ny.indexOf('\n        };\n', a) + 11);
};

const tr = (seq, ms, fare, pt, o) =>
  Object.assign(
    {
      shift_id: 's1',
      seq,
      fare_yen: fare,
      payment_type: pt,
      customer_name: pt === 'invoice' ? '甲社' : '',
      started_at: ms === null ? null : new Date(ms).toISOString().replace('Z', '+00:00'),
      start_address: '駅前',
      end_address: '山手',
    },
    o || {}
  );
const T = (h, m) => Date.parse('2099-12-01T00:00:00Z') + (h - 9) * 3600000 + m * 60000; // 日本時間 h:m

describe('③ 入力の 画面', () => {
  it('読みは res[19]（乗車）・res[20]（直しの 行）・保存の 門（LOAD）に 入れない・末に 足す', () => {
    expect(ny).toContain(
      "'dk_trips?select=shift_id,seq,fare_yen,payment_type,customer_name,started_at,start_address,end_address&shift_id=in.(' +"
    );
    expect(ny).toContain(
      "'dk_jouha_naoshi?select=device_id,shift_started_at,seq,trip_started_at,amount,meter_yen&company_id=eq.' +"
    );
    expect(ny).toContain('var jy = jouhaYomu(res[19], res[20], RAW.zen);');
    const a = ny.indexOf("'dk_shifts?select=shift_id,denshi_uchi_ochi_at");
    const b = ny.indexOf("'dk_trips?select=shift_id,seq,");
    const c = ny.indexOf("'dk_jouha_naoshi?select=");
    const d = ny.indexOf('          ]);\n          return {\n            co: COMPANY.company_id,');
    expect(a < b && b < c && c < d).toBe(true);
    expect(ny).toContain('[stE, stK, stX, stM, stEmp, stW, stP, stG].forEach(function (st) {');
    // 書くのは rpc 1本だけ
    expect((ny.match(/rpc\/dk_jouha_naosu/g) || []).length).toBe(1);
  });
  it('頭の 決まりに 1行（乗車の 額は 関数 dk_jouha_naosu だけ）', () => {
    expect(ny).toContain('★乗車の 額は 関数 dk_jouha_naosu だけ');
  });
  it('jouhaYomu：窓が 無い＝nai・読めない／1000行＝yomenai・表の 行は 端末＋始めで 回に 置く', () => {
    const f = kansuu('jouhaYomu');
    expect(f('nai', []).joutai).toBe('nai');
    expect(f([], 'nai').joutai).toBe('nai');
    expect(f('yomenai', []).joutai).toBe('yomenai');
    expect(f([], 'yomenai').joutai).toBe('yomenai');
    expect(f(new Array(1000).fill({ shift_id: 's1' }), []).joutai).toBe('yomenai');
    const shifts = [
      { shift_id: 's1', device_id: 'd1', started_at: '2099-12-01T10:00:00+00:00' },
      { shift_id: 's2', device_id: 'd2', started_at: '2099-12-01T10:00:00+00:00' },
    ];
    const r = f(
      [tr(1, T(19, 10), 1800, 'cash'), tr(1, T(20, 0), 900, 'cash', { shift_id: 's2' })],
      [{ device_id: 'd2', shift_started_at: '2099-12-01T10:00:00.000Z', seq: 1, amount: 1 }],
      shifts
    );
    expect(r.joutai).toBe('');
    expect(Object.keys(r.trips).sort()).toEqual(['s1', 's2']);
    expect(Object.keys(r.naoshi)).toEqual(['s2:1']);
  });

  const mae = (o) =>
    'var JOUHA = ' +
    JSON.stringify(o.jouha) +
    ';\nvar JOUHA_NAOSHI = ' +
    JSON.stringify(o.naoshi || {}) +
    ";\nvar JOUHA_JOUTAI = '" +
    (o.joutai || '') +
    "';\nvar JOUHA_KEKKA = null; var JOUHA_AKETA = {}; var HI = '2099-12-01'; var YOMENAI = '';\nvar RAW = { shifts: " +
    JSON.stringify(o.shifts || [{ shift_id: 's1', fare_total_yen: 7300 }]) +
    ' };\nvar JST_MS = 9 * 3600 * 1000;\nvar NJ = globalThis.MadaNoJi.nuru;\n' +
    kiri('esc') +
    kiri('hhmm') +
    kiri('jouhaKiiteru');
  const sanbon = () => [
    tr(3, T(21, 5), 2500, 'denshi'),
    tr(1, T(19, 10), 1800, 'cash'),
    tr(2, T(20, 30), 3000, 'invoice'),
  ];

  it('確かめ1 現金1,800・請求書3,000・電子決済2,500の日＝3行・時刻順・請求書の 行に 欄なし', () => {
    const f = kansuu('jouhaRirekiHtml', mae({ jouha: { s1: sanbon() } }));
    const h = f({ ids: ['s1'] }, 'd1');
    expect(h).toContain('乗車の履歴（3回）');
    // 2026-12-26 案1：左＝時刻と 支払・その 下に 場所／請求書は 額を 右に 出す（欄なし）
    const i1 = h.indexOf(
      '19:10 <span style="display: inline-block">現金</span><small>駅前→山手</small>'
    );
    const i2 = h.indexOf(
      '20:30 <span style="display: inline-block">請求書</span><small>駅前→山手</small></span><span class="mise-gaku">3,000円</span>'
    );
    const i3 = h.indexOf(
      '21:05 <span style="display: inline-block">電子決済</span><small>駅前→山手</small>'
    );
    expect(i1 > 0 && i1 < i2 && i2 < i3).toBe(true);
    expect((h.match(/data-jouha-sid=/g) || []).length).toBe(2);
    // 請求書の 行に 説明の 字は 出さない（直すのは すぐ 下の「請求書の明細」）2027-01-02
    expect(h).not.toContain('請求書の明細で直します');
    expect(h.slice(i2, i3)).not.toContain('class="hint"');
    expect(h).toContain('data-jouha-seq="1" data-jouha-hikae="1800"');
    expect(h).toContain('data-jouha-seq="3" data-jouha-hikae="2500"');
    // 電子決済は 押す 前に 字で 出す
    expect((h.match(/data-jouha-denshi="1"/g) || []).length).toBe(1);
    expect(h).toContain('直すと、入れた電子決済の額が消えます');
    expect(h).not.toContain('PayPay');
  });
  it('確かめ2 印「事務所で直した（メーター 1,800円）」は 効いている 行だけ', () => {
    const t1 = tr(1, T(19, 10), 2000, 'cash');
    const kiiteru = {
      's1:1': { seq: 1, amount: 2000, meter_yen: 1800, trip_started_at: t1.started_at },
    };
    let h = kansuu('jouhaRirekiHtml', mae({ jouha: { s1: [t1] }, naoshi: kiiteru }))(
      { ids: ['s1'] },
      'd1'
    );
    expect(h).toContain('事務所で直した（メーター 1,800円）');
    expect(h).toContain('data-jouha-hikae="2000"');
    // 運転手が 勝った 残り（額が 違う）・始めが 違う＝印なし
    for (const n of [
      { seq: 1, amount: 2500, meter_yen: 1800, trip_started_at: t1.started_at },
      { seq: 1, amount: 2000, meter_yen: 1800, trip_started_at: '2099-12-01T10:11:00+00:00' },
    ]) {
      h = kansuu('jouhaRirekiHtml', mae({ jouha: { s1: [t1] }, naoshi: { 's1:1': n } }))(
        { ids: ['s1'] },
        'd1'
      );
      expect(h).not.toContain('事務所で直した');
    }
  });
  it('始めの 時刻が 無い・合計が 無い 回＝欄を 出さず 訳／時刻 無しは 後ろ', () => {
    const h = kansuu(
      'jouhaRirekiHtml',
      mae({
        jouha: {
          s1: [tr(1, null, 1800, 'cash'), tr(2, T(19, 0), 900, 'cash')],
          s9: [tr(1, T(18, 0), 700, 'cash', { shift_id: 's9' })],
        },
        shifts: [
          { shift_id: 's1', fare_total_yen: 2700 },
          { shift_id: 's9', fare_total_yen: null },
        ],
      })
    )({ ids: ['s1', 's9'] }, 'd1');
    expect(h).toContain('時刻の記録が無いので直せません');
    expect(h).toContain('合計の記録が無いので直せません');
    expect((h.match(/data-jouha-sid=/g) || []).length).toBe(1);
    expect(h.indexOf('18:00')).toBeLessThan(h.indexOf('19:00'));
    expect(h.indexOf('19:00')).toBeLessThan(
      h.indexOf(
        '— <span style="display: inline-block">現金</span><small>駅前→山手</small></span><span class="mise-gaku">1,800円</span>'
      )
    );
  });
  it('読めない＝赤の 訳・欄なし／窓が 無い 線＝履歴ごと 出さない／乗車 0＝出さない', () => {
    let h = kansuu('jouhaRirekiHtml', mae({ jouha: {}, joutai: 'yomenai' }))({ ids: ['s1'] }, 'd1');
    expect(h).toContain('乗車の履歴を読めませんでした');
    expect(h).not.toContain('data-jouha-sid');
    h = kansuu('jouhaRirekiHtml', mae({ jouha: { s1: sanbon() }, joutai: 'nai' }))(
      { ids: ['s1'] },
      'd1'
    );
    expect(h).toBe('');
    h = kansuu('jouhaRirekiHtml', mae({ jouha: {} }))({ ids: ['s1'] }, 'd1');
    expect(h).toBe('');
  });
  it('描く 所＝明細の 行の 前', () => {
    const a = ny.indexOf('naka += jouhaRirekiHtml(sh, dev);');
    const b = ny.indexOf('naka += meisaiGyouHtml(sh, dev);');
    expect(a > 0 && a < b).toBe(true);
  });

  const jiF = () =>
    kansuu('jouhaNaosuJi', kakusu('JOUHA_WAKE') + "var MEISAI_WAKARAN = '直せたか分かりません';\n");
  it('返事の 字（紙 _v1b 網 h）・英語の 誤り文を 出さない', () => {
    const f = jiF();
    const r200 = { ok: true, status: 200 };
    expect(f(r200, { ok: true, uriage_hazushita: 0 }).ji).toBe('直しました');
    expect(f(r200, { ok: true, denshi: true, uriage_hazushita: 1 }).ji).toBe(
      '直しました。電子決済の額が消えました。入れ直してください。前に入れた売上（1件）は消しました'
    );
    expect(f(r200, { ok: false, reason: 'chigau' }).ji).toContain('他の画面で変わりました');
    expect(f(r200, { ok: false, reason: 'invoice' }).ji).toContain('請求書の明細で直してください');
    expect(f(r200, { ok: false, reason: 'no_trip' }).ji).toContain('開き直してください');
    expect(f(r200, { ok: false, reason: 'no_shift' }).ji).toContain('開き直してください');
    expect(f(r200, { ok: false, reason: 'no_key' }).ji).toContain('時刻の記録が無いので直せません');
    expect(f(r200, { ok: false, reason: 'no_total' }).ji).toContain(
      '合計の記録が無いので直せません'
    );
    expect(f(r200, { ok: false, reason: 'not_yours' }).ok).toBe(false);
    expect(f({ ok: false, status: 404 }, null).ji).toContain('今は使えません');
    expect(f({ ok: false, status: 500 }, { message: 'relation does not exist' }).ji).toBe(
      '直せたか分かりません'
    );
    expect(f(r200, { ok: false, reason: 'something_new' }).ji).toBe('直せたか分かりません');
  });

  // saveJouha を 偽の 周りで 動かす（rpc は 返事を 待たせる）
  function saveKankyou(henji) {
    const st = { okuri: [], load: 0, err: [], kekka: null, kaesu: null };
    const mae2 =
      'var SESS = {}; var COMPANY = { company_id: "c1" }; var HI = "2099-12-01"; var JOUHA_MACHI = {}; var JOUHA_KEKKA = null; var JOUHA_AKETA = {};\n' +
      'var ERR_KAGI = {}; var MEISAI_MAX = 2147483647; var DETA = { d1: { ids: ["s1"] } };\n' +
      'var MEISAI_WAKARAN = "直せたか分かりません";\n' +
      'var JippiHozon = { seiri: function (s) { return String(s).trim(); }, yomuEn: function (t) { return /^[0-9]+$/.test(t) ? Number(t) : undefined; } };\n' +
      'function yomenaiNara() { return false; } function errNuru() {} function akeru() {}\n' +
      'var document = { querySelector: function () { return null; } }; var CSS = { escape: String };\n' +
      'function junbanSubete(k, ids, f) { return f(); }\n' +
      'var MADA = { gyouMachi: function () {} }; var JOUHA_TASHA = []; function okuruHikae(i, ima) { return ima; }\n' +
      'function hozonDekita() {} function hozonDekinai(k, ji) { __st.err.push(ji); }\n' +
      'function tojiru() {} function tojiHenji() {}\n' +
      'function uraTanomu() { __st.load++; __st.kekka = JOUHA_KEKKA; }\n' +
      'var DKSession = { rest: function (s, p, o) { __st.okuri.push({ p: p, body: JSON.parse(o.body) }); return new Promise(function (res) { __st.kaesu = function () { res({ ok: true, status: 200, json: function () { return Promise.resolve(__henji); } }); }; }); } };\n' +
      kakusu('JOUHA_WAKE') +
      kiri('jouhaNaosuJi');
    // eslint-disable-next-line no-new-func
    const f = new Function('__st', '__henji', mae2 + kiri('saveJouha') + '\nreturn saveJouha;')(
      st,
      henji
    );
    // 返事の 受け手（本物＝kotaeOf・2027-01-02 Y1）
    const k = {
      okuru() {},
      ok() {},
      dasu() {},
      dame() {},
      ng: (ji) => st.err.push(ji),
    };
    const inp = (v) => {
      const at = {
        'data-jouha-sid': 's1',
        'data-jouha-seq': '1',
        'data-jouha-hikae': '1800',
        'data-jouha-dev': 'd1',
      };
      return { value: v, getAttribute: (k) => at[k], closest: () => null };
    };
    return { f: (i) => f(i, k), st, inp };
  }
  it('確かめ3 同じ 欄を 2回 押し→送りは 1回・送る 物は shift_id・seq・額・控え', async () => {
    const k = saveKankyou({ ok: true, uriage_hazushita: 0 });
    const p = k.f(k.inp('2000'));
    k.f(k.inp('2000')); // 返事の 前の 2回目（blur の change）
    expect(k.st.okuri.length).toBe(1);
    expect(k.st.okuri[0]).toEqual({
      p: 'rpc/dk_jouha_naosu',
      body: { p_shift_id: 's1', p_seq: 1, p_amount: 2000, p_hikae: 1800 },
    });
    k.st.kaesu();
    await p;
    expect(k.st.load).toBe(1);
    expect(k.st.kekka.ji).toBe('直しました');
    // 返事の 後は また 送れる
    k.f(k.inp('2100'));
    expect(k.st.okuri.length).toBe(2);
  });
  it('確かめ4 別の 窓で 先に 直した（chigau）→「他の画面で変わりました」・読み直す', async () => {
    const k = saveKankyou({ ok: false, reason: 'chigau', ima: 2500 });
    const p = k.f(k.inp('2000'));
    k.st.kaesu();
    await p;
    expect(k.st.err[0]).toContain('他の画面で変わりました');
    expect(k.st.load).toBe(1);
  });
  it('f マイナス・字・2147483647越え＝送らない／空＝元の 額／同じ 額＝送らない／0円は 送れる', () => {
    for (const v of ['-1', 'abc', '2147483648']) {
      const k = saveKankyou({ ok: true });
      k.f(k.inp(v));
      expect(k.st.okuri.length).toBe(0);
    }
    let k = saveKankyou({ ok: true });
    const i = k.inp('');
    k.f(i);
    expect(i.value).toBe('1800');
    expect(k.st.okuri.length).toBe(0);
    k.f(k.inp('1800'));
    expect(k.st.okuri.length).toBe(0);
    k = saveKankyou({ ok: true });
    k.f(k.inp('0'));
    expect(k.st.okuri.length).toBe(1);
  });
  it('繋ぎ：data-jouha-sid の 欄の change で saveJouha', () => {
    expect(ny).toContain("else if (at('data-jouha-sid') !== null)");
    expect(ny).toContain("if (r.syu === 'jouha') return saveJouha(i, k);");
  });
});
