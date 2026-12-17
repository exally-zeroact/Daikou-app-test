// ============================================================
// ★止まった側の数え（RSLOG）の 関数の 確かめ部★ 2026-12-17
//   定め＝reports/daikome_rslog_A_2026-12-17.md v3 要件6
//   鍵の外・値の外・50件超・1日上限・OFF・HMAC が日で変わる・sha256 と当たらない・
//   読み出しは行を返さない・読み出し鍵違い/未設定＝401・会社の門（未設定＝誰も書かない）・offroad 200で done
// ============================================================
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as C from '../../supabase/functions/dk-stop-side/stop-side-core.js';

const ROOT = path.resolve(__dirname, '..', '..');
const INDEX = fs.readFileSync(path.join(ROOT, 'supabase/functions/dk-stop-side/index.ts'), 'utf8');

const ok1 = (o = {}) => ({ v: 1, press: 'start', kind: 'offroad-L', off: '6-10', diff: false, ver: '4d7d051', ...o });

describe('★1件の 確かめ（鍵6つ・値の 決まり）★', () => {
  it('定めの 通りなら 通り、送る物は 5つの 値だけ（v は 書かない）', () => {
    expect(C.checkItem(ok1())).toEqual({ press: 'start', kind: 'offroad-L', off: '6-10', diff: false, ver: '4d7d051' });
  });
  it('鍵が 多い（座標を 混ぜた）・足りない＝捨てる', () => {
    expect(C.checkItem({ ...ok1(), lat: 34.06 })).toBeNull();
    const x = ok1();
    delete x.ver;
    expect(C.checkItem(x)).toBeNull();
  });
  it('値の 外＝捨てる', () => {
    expect(C.checkItem(ok1({ v: 2 }))).toBeNull();
    expect(C.checkItem(ok1({ press: 'stop' }))).toBeNull();
    expect(C.checkItem(ok1({ kind: 'left' }))).toBeNull();
    expect(C.checkItem(ok1({ off: '5' }))).toBeNull();
    expect(C.checkItem(ok1({ diff: 'no' }))).toBeNull();
    expect(C.checkItem(ok1({ ver: 'x'.repeat(41) }))).toBeNull();
    expect(C.checkItem(ok1({ ver: '今治市' }))).toBeNull();
    expect(C.checkItem([])).toBeNull();
    expect(C.checkItem(null)).toBeNull();
  });
  it('道の上は <6 だけ・道の外は 6 以上だけ', () => {
    expect(C.checkItem(ok1({ kind: 'onroad', off: '<6' }))).not.toBeNull();
    expect(C.checkItem(ok1({ kind: 'onroad', off: '20+' }))).toBeNull();
    expect(C.checkItem(ok1({ kind: 'offroad-R', off: '<6' }))).toBeNull();
  });
});

describe('★書く 物の 決め（50件・1日300・200で 止める）★', () => {
  const many = (n, o) => Array.from({ length: n }, () => ok1(o));
  it('used は 送られた 全部（入れた＋捨てた＋断った）', () => {
    const items = [...many(3), { bad: 1 }, ok1({ off: '9' })];
    const p = C.planWrite(items, 0, 0);
    expect(p).toMatchObject({ done: false, used: 5, dropped: 2, refused: 0 });
    expect(p.rows).toHaveLength(3);
  });
  it('1日 300 の 残りだけ 入れ、残りは 断る（used に 数える）', () => {
    const p = C.planWrite(many(50), 290, 0);
    expect(p.rows).toHaveLength(10);
    expect(p.refused).toBe(40);
    expect(p.used).toBe(50);
    expect(C.planWrite(many(5), 300, 0).rows).toHaveLength(0);
    expect(C.planWrite(many(5), 999, 0).rows).toHaveLength(0);
  });
  it('道の外が 200 に 着いたら done・1行も 書かない', () => {
    expect(C.planWrite(many(5), 0, 199).done).toBe(false);
    const p = C.planWrite(many(5), 0, 200);
    expect(p).toMatchObject({ done: true, used: 5 });
    expect(p.rows).toHaveLength(0);
  });
  it('50件超は 関数が 413 で 全部 断る（字で 縛る）', () => {
    expect(C.MAX_BATCH).toBe(50);
    expect(INDEX).toMatch(/items\.length > MAX_BATCH\) return json\(\{ ok: false, reason: 'too_many' \}, 413\)/);
  });
});

describe('★会社の 門（未設定＝誰も 書かない）★', () => {
  it('split・trim・空は 入れない', () => {
    expect([...C.companyList(' a , ,b ')]).toEqual(['a', 'b']);
    expect(C.companyList('').size).toBe(0);
    expect(C.companyList(undefined).size).toBe(0);
    expect(C.companyList(' , ').has('')).toBe(false);
  });
  it('関数の 確かめの 順＝url_token → 端末 → OFF → 会社の門 → 数え', () => {
    // 頭の 注釈を 飛ばして 本体（Deno.serve の 後）で 数える
    const body = INDEX.indexOf('Deno.serve');
    const at = (re) => {
      const i = INDEX.slice(body).search(re);
      return i < 0 ? -1 : body + i;
    };
    const a = at(/\.from\('dk_companies'\)/);
    const b = at(/\.from\('dk_company_devices'\)/);
    const c = at(/STOPSIDE_OFF/);
    const d = at(/companyList\(env\('STOPSIDE_COMPANY_IDS'\)\)/);
    const e = at(/\.from\('dk_stop_side'\)\s*\.select\('id', \{ count/);
    for (const x of [a, b, c, d, e]) expect(x).toBeGreaterThan(body);
    expect(a).toBeLessThan(b);
    expect(b).toBeLessThan(c);
    expect(INDEX.indexOf("env('STOPSIDE_OFF')", body)).toBeLessThan(d);
    expect(d).toBeLessThan(INDEX.indexOf('.from(\'dk_stop_side\')', d));
    expect(INDEX).toMatch(/return json\(\{ ok: true, off: true, done: true, used \}\);\s*\}/);
  });
  it('OFF は off だけ（done で ない＝止めを 外せば また 測れる）', () => {
    expect(INDEX).toMatch(/env\('STOPSIDE_OFF'\) === '1'\) return json\(\{ ok: true, off: true, used \}\)/);
  });
});

describe('★d_hash（日で 変わる・sha256 と 当たらない）★', () => {
  const dev = '7f3c2a1e-0b4d-4e8a-9c6f-1234567890ab';
  it('同じ 端末でも 日が 違えば 違う・同じ日なら 同じ', async () => {
    const a = await C.dHash('k1', dev, '2026-12-17');
    const b = await C.dHash('k1', dev, '2026-12-18');
    const a2 = await C.dHash('k1', dev, '2026-12-17');
    expect(a).toMatch(/^[0-9a-f]{16}$/);
    expect(a).not.toBe(b);
    expect(a).toBe(a2);
  });
  it('device_id の sha256（日つきも）と 当たらない・鍵が 違えば 違う', async () => {
    const h = await C.dHash('k1', dev, '2026-12-17');
    const s1 = createHash('sha256').update(dev).digest('hex').slice(0, 16);
    const s2 = createHash('sha256').update(dev + '|2026-12-17').digest('hex').slice(0, 16);
    expect(h).not.toBe(s1);
    expect(h).not.toBe(s2);
    expect(await C.dHash('k2', dev, '2026-12-17')).not.toBe(h);
  });
  it('日付は 日本の 日（朝9時に 変わらない）', () => {
    expect(C.jstDay(Date.UTC(2026, 11, 17, 14, 59))).toBe('2026-12-17'); // 23:59 JST
    expect(C.jstDay(Date.UTC(2026, 11, 17, 15, 0))).toBe('2026-12-18'); // 0:00 JST
    expect(C.dayMinus('2026-12-17', 365)).toBe('2025-12-17');
  });
});

describe('★読み出し（数だけ・鍵が 要る）★', () => {
  it('鍵 未設定・空・違い・長さ違い＝通さない', () => {
    expect(C.readKeyOk('', '')).toBe(false);
    expect(C.readKeyOk(undefined, 'x')).toBe(false);
    expect(C.readKeyOk('  ', '  ')).toBe(false);
    expect(C.readKeyOk('abc', '')).toBe(false);
    expect(C.readKeyOk('abc', 'abd')).toBe(false);
    expect(C.readKeyOk('abc', 'abcd')).toBe(false);
    expect(C.readKeyOk('abc', 'abc')).toBe(true);
    expect(INDEX).toMatch(/readKeyOk\(env\('STOPSIDE_READ_KEY'\), req\.headers\.get\('x-stopside-read'\)\)\) \{\s*return json\(\{ ok: false, reason: 'unauthorized' \}, 401\)/);
  });
  it('行・d_hash・日 は 返さない＝数と p と Wilson だけ', () => {
    const rows = [
      { kind: 'offroad-L', off: '6-10', diff: false, d_hash: 'aaaaaaaaaaaaaaaa', day: '2026-12-17' },
      { kind: 'offroad-L', off: '10-20', diff: true, d_hash: 'aaaaaaaaaaaaaaaa', day: '2026-12-17' },
      { kind: 'offroad-R', off: '6-10', diff: false, d_hash: 'bbbbbbbbbbbbbbbb', day: '2026-12-18' },
      { kind: 'onroad', off: '<6', diff: false, d_hash: 'bbbbbbbbbbbbbbbb', day: '2026-12-18' },
    ];
    const g = C.aggregate(rows);
    const s = JSON.stringify(g);
    expect(s).not.toMatch(/aaaaaaaa|bbbbbbbb|2026-12/);
    expect(g.total).toBe(4);
    expect(g.counts['offroad-L|6-10|0']).toBe(1);
    expect(g.counts['offroad-L|10-20|1']).toBe(1);
    expect(g.offroad).toMatchObject({ L: 2, R: 1, n: 3 });
    expect(g.offroad.p).toBeCloseTo(2 / 3, 10);
    expect(g.done).toBe(false);
    // 関数は 読む 列を kind, off, diff だけに 絞る
    expect(INDEX).toMatch(/\.select\('kind, off, diff'\)/);
  });
  it('Wilson 95%（期待値）: 140/200 → 0.6332〜0.7593（手の計算）', () => {
    const w = C.wilson(140, 200);
    expect(w.lo).toBeCloseTo(0.6332, 3);
    expect(w.hi).toBeCloseTo(0.7593, 3);
    expect(C.wilson(0, 0)).toBeNull();
  });
});

describe('★読み出しは 1000 行で 切れない（本番前 taiketsu 止め）★', () => {
  // 倉庫と 同じく 1回に 1000 行までしか 返さない 偽の 倉庫
  const kura = (n, failAt = -1) => {
    const all = Array.from({ length: n }, (_, i) => ({ kind: i % 10 < 7 ? 'offroad-L' : 'offroad-R', off: '6-10', diff: false }));
    const calls = [];
    const f = async (from, to) => {
      calls.push([from, to]);
      if (calls.length - 1 === failAt) return { data: null, error: { message: 'x' } };
      return { data: all.slice(from, Math.min(to + 1, from + 1000)), error: null };
    };
    return { f, calls };
  };
  it('2500 行＝全部 数える（L 1750・R 750・done）', async () => {
    const { f, calls } = kura(2500);
    const { rows, error } = await C.readAllPages(f);
    expect(error).toBeNull();
    const g = C.aggregate(rows);
    expect(g.total).toBe(2500);
    expect(g.offroad).toMatchObject({ L: 1750, R: 750, n: 2500 });
    expect(g.done).toBe(true);
    expect(calls).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });
  it('ちょうど 1000 行＝次の 頁を 読んで 0 で 終わる・0 行＝1回で 終わる', async () => {
    const a = kura(1000);
    expect((await C.readAllPages(a.f)).rows.length).toBe(1000);
    expect(a.calls.length).toBe(2);
    const b = kura(0);
    expect((await C.readAllPages(b.f)).rows).toEqual([]);
    expect(b.calls.length).toBe(1);
  });
  it('途中の 頁で 失敗＝削れた 数を 返さず 失敗', async () => {
    const { f } = kura(2500, 1);
    const r = await C.readAllPages(f);
    expect(r.rows).toBeNull();
    expect(r.error).toBeTruthy();
  });
  it('関数の 読み出しは readAllPages を id の 順の range で 使う（limit で 読まない）', () => {
    expect(INDEX).toMatch(/readAllPages\(/);
    expect(INDEX).toMatch(/\.order\('id'\)\.range\(from, to\)/);
    expect(INDEX).not.toMatch(/\.limit\(200000\)/);
  });
});
