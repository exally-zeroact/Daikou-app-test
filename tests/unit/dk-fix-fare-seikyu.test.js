'use strict';
// ============================================================
// 件⑧ 2026-11-14 dk-fix-fare が 入力の 請求書の 手打ち（dk_shift_edits.seikyu_yen）を 外すか
//   司さん「請求書アプリで金額直しても事務所の入力の請求書に反映されんのはなぜ・お互い反映やないんか」
//   本物の index.ts を typescript で JS に して、esm.sh の import を 偽の 倉庫に 差し替え、Deno.serve の 手を 呼ぶ。
//   2027-01-02 外す 中身は 倉庫の 口 dk_seikyu_shirase_hi（本物は tests/db-tameshi/seikyu-hi.rollback.sql で 確かめる）。
//     ここは 呼ぶ 条件・渡す 物・返りの 写し・転んだ 時だけ（口は 偽物＝呼ばれた 時の 代行の 額も 控える）
//   わざと壊す：excluded の 確かめを 外す／⑥を ③の 前へ 動かす／日の 境を UTC に ⇒ 全部 赤（下の「壊し」）
// ============================================================
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..', '..');
const SRC = fs.readFileSync(path.join(ROOT, 'supabase/functions/dk-fix-fare/index.ts'), 'utf8');

function nise(db, fail) {
  fail = fail || {};
  function q(table) {
    const st = { table, f: [], op: 'select', vals: null, sel: false, count: false };
    const rows = () => db[table] || (db[table] = []);
    const match = (r) => st.f.every((fn) => fn(r));
    const b = {
      select() {
        st.sel = true;
        return b;
      },
      update(vals, o) {
        st.op = 'update';
        st.vals = vals;
        st.count = !!(o && o.count);
        return b;
      },
      eq(c, v) {
        st.f.push((r) => r[c] === v);
        return b;
      },
      gte(c, v) {
        st.gte = true;
        st.f.push((r) => Date.parse(r[c]) >= Date.parse(v));
        return b;
      },
      lt(c, v) {
        st.f.push((r) => Date.parse(r[c]) < Date.parse(v));
        return b;
      },
      in(c, vs) {
        st.f.push((r) => vs.indexOf(r[c]) >= 0);
        return b;
      },
      not(c, op, v) {
        if (op !== 'is' || v !== null) throw new Error('nise: not ' + op);
        st.f.push((r) => r[c] !== null && r[c] !== undefined);
        return b;
      },
      run() {
        const k = table + ':' + st.op;
        const k2 = k + ':' + (st.vals ? Object.keys(st.vals).join(',') : st.gte ? 'gte' : '');
        if (fail[k] || fail[k2]) return { data: null, error: { message: 'nise fail ' + k } };
        const hit = rows().filter(match);
        if (st.op === 'update') {
          hit.forEach((r) => Object.assign(r, st.vals));
          return {
            data: st.sel ? hit.map((r) => ({ ...r })) : null,
            error: null,
            count: hit.length,
          };
        }
        return { data: hit.map((r) => ({ ...r })), error: null };
      },
      maybeSingle() {
        const r = b.run();
        if (r.error) return Promise.resolve(r);
        return Promise.resolve({ data: r.data[0] || null, error: null });
      },
      then(ok, ng) {
        return Promise.resolve(b.run()).then(ok, ng);
      },
    };
    return b;
  }
  return {
    createClient() {
      return {
        auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
        from: q,
        rpc: async (na, a) => {
          (db.yobi || (db.yobi = [])).push({ na, a, fares: db.dk_trips.map((t) => t.fare_yen) });
          if (fail.rpc) return { data: null, error: { message: 'nise fail rpc' } };
          return { data: 'kotae' in fail ? fail.kotae : { n: 1, n0: 0 }, error: null };
        },
      };
    },
  };
}

function yobu(src, db, fail) {
  const js = ts.transpileModule(
    src.replace(/^import \{ createClient \} from [^\n]+\n/m, 'const { createClient } = __nise;\n'),
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } }
  ).outputText;
  let te = null;
  const Deno = { serve: (h) => (te = h), env: { get: (k) => k } };
  // eslint-disable-next-line no-new-func
  new Function('Deno', '__nise', js)(Deno, nise(db, fail));
  return te(
    new Request('http://x/', {
      method: 'POST',
      headers: { Authorization: 'Bearer t' },
      body: JSON.stringify({ meisai_id: 'm1' }),
    })
  ).then(async (r) => ({ status: r.status, j: await r.json() }));
}

// 11/11 の 形：d1 が 日本時間 11/11 に 2回（17:07 と 22:00）・同じ 日に 別の 車 d2・前の 日の d1・使わない 回
const S1 = Date.parse('2026-11-11T08:07:00.000Z'); // 日本時間 17:07
function db0(o) {
  o = o || {};
  return {
    meisai: [
      {
        id: 'm1',
        user_id: 'u1',
        amount: 14000,
        deleted_at: null,
        extra: { dk_source: 'daikome', dk_ref: 'd1:' + S1 + ':2' },
      },
    ],
    dk_companies: [{ company_id: 'c1', owner_id: 'u1', status: o.status || 'on' }],
    dk_company_devices: [
      { company_id: 'c1', device_id: 'd1' },
      { company_id: 'c1', device_id: 'd2' },
    ],
    dk_shifts: [
      {
        shift_id: 'a',
        company_id: 'c1',
        device_id: 'd1',
        started_at: new Date(S1).toISOString(),
        excluded: o.aEx || null,
      },
      {
        shift_id: 'b',
        company_id: 'c1',
        device_id: 'd1',
        started_at: '2026-11-11T13:00:00.000Z',
        excluded: null,
      },
      // 日本時間 11/12 0:00 ちょうど＝次の 日／11/11 0:00 ちょうど＝同じ 日
      {
        shift_id: 'tsugi',
        company_id: 'c1',
        device_id: 'd1',
        started_at: '2026-11-11T15:00:00.000Z',
        excluded: null,
      },
      {
        shift_id: 'atama',
        company_id: 'c1',
        device_id: 'd1',
        started_at: '2026-11-10T15:00:00.000Z',
        excluded: null,
      },
      {
        shift_id: 'mae',
        company_id: 'c1',
        device_id: 'd1',
        started_at: '2026-11-10T14:59:59.999Z',
        excluded: null,
      },
      {
        shift_id: 'tome',
        company_id: 'c1',
        device_id: 'd1',
        started_at: '2026-11-11T10:00:00.000Z',
        excluded: true,
      },
      {
        shift_id: 'd2',
        company_id: 'c1',
        device_id: 'd2',
        started_at: '2026-11-11T09:00:00.000Z',
        excluded: null,
      },
      {
        shift_id: 'yoso',
        company_id: 'c9',
        device_id: 'd1',
        started_at: '2026-11-11T09:30:00.000Z',
        excluded: null,
      },
    ],
    dk_trips: [
      { shift_id: 'a', seq: 1, fare_yen: 4500 },
      { shift_id: 'a', seq: 2, fare_yen: o.seq2 === false ? undefined : 1400 },
    ].filter((t) => t.fare_yen !== undefined),
    dk_shift_edits: ['a', 'b', 'tsugi', 'atama', 'mae', 'tome', 'd2', 'yoso'].map((id) => ({
      shift_id: id,
      seikyu_yen: id === 'b' ? 0 : 5900,
      uriage_yen: null,
    })),
  };
}
// 前の 形（回の 直しを 直に 書く）に 戻って いないか＝回の 直しは 1字も 動かない
const edits = (db) => JSON.stringify(db.dk_shift_edits);
const YOBI = { p_company: 'c1', p_device: 'd1', p_date: '2026-11-11' };
// 直した 回の 始まりを 替える（明細の 結びも 一緒に）
function dbToki(iso, o) {
  const db = db0(o);
  const ms = Date.parse(iso);
  db.meisai[0].extra.dk_ref = 'd1:' + ms + ':2';
  db.dk_shifts[0].started_at = new Date(ms).toISOString();
  return db;
}

describe('件⑧ dk-fix-fare が 入力の 請求書の 手打ちを 外す（車×日・倉庫の 口 1つ）', () => {
  it('額が 直った 後に 1回・会社／端末／日本時間の 日を 渡す・数を そのまま 返す', async () => {
    const db = db0();
    const mae = edits(db);
    const r = await yobu(SRC, db, { kotae: { n: 1, n0: 1 } });
    expect(r.status).toBe(200);
    expect(r.j.ok).toBe(true);
    expect(r.j.shift_total).toBe(4500 + 14000);
    expect(r.j.seikyu_hazushita).toBe(1);
    expect(r.j.seikyu_zero_hazushita).toBe(1);
    expect(r.j.shirase_ochi).toBe(false);
    expect(db.yobi.length).toBe(1);
    expect(db.yobi[0].na).toBe('dk_seikyu_shirase_hi');
    expect(db.yobi[0].a).toEqual(YOBI);
    expect(db.yobi[0].fares).toContain(14000); // ③の 後
    expect(edits(db)).toBe(mae);
  });

  it('打った 額が 無い 日＝0件・0', async () => {
    const r = await yobu(SRC, db0(), { kotae: { n: 0, n0: 0 } });
    expect(r.j.seikyu_hazushita).toBe(0);
    expect(r.j.seikyu_zero_hazushita).toBe(0);
    expect(r.j.shirase_ochi).toBe(false);
  });

  it.each([
    ['2026-11-10T15:00:00.000Z', '2026-11-11'], // 日本時間 0:00 ちょうど＝その 日
    ['2026-11-10T14:59:59.999Z', '2026-11-10'],
    ['2026-12-31T15:30:00.000Z', '2027-01-01'], // 年の 境
  ])('日の 境は 日本時間 %s → %s', async (iso, hi) => {
    const db = dbToki(iso);
    const r = await yobu(SRC, db);
    expect(r.j.ok).toBe(true);
    expect(db.yobi[0].a.p_date).toBe(hi);
  });

  it('直した 回が excluded＝呼ばない（止め2）', async () => {
    const db = db0({ aEx: true });
    const r = await yobu(SRC, db);
    expect(r.j.ok).toBe(true);
    expect(r.j.seikyu_hazushita).toBe(0);
    expect(r.j.shirase_ochi).toBe(false);
    expect(db.yobi).toBeUndefined();
  });

  it('止めた 会社（off）＝何も 直さない・409 off（T1 2026-11-29）', async () => {
    const db = db0({ status: 'off' });
    const before = JSON.stringify(db);
    const r = await yobu(SRC, db);
    expect(r.status).toBe(409);
    expect(r.j.reason).toBe('off');
    expect(JSON.stringify(db)).toBe(before);
  });

  it('代行が 見つからない（no_trip）＝何も 直っていない＝呼ばない（止め3）', async () => {
    const db = db0({ seq2: false });
    const r = await yobu(SRC, db);
    expect(r.j.reason).toBe('no_trip');
    expect(db.yobi).toBeUndefined();
  });

  it('代行を 直せない＝呼ばない（止め3）', async () => {
    const db = db0();
    const r = await yobu(SRC, db, { 'dk_trips:update': true });
    expect(r.status).toBe(500);
    expect(db.yobi).toBeUndefined();
  });

  it.each([
    ['口が 転んだ', { rpc: true }],
    ['返りが 空', { kotae: null }],
  ])('%s＝額は 直っている＝ok:true・数 0・shirase_ochi:true（黙らない）', async (_, f) => {
    const db = db0();
    db.dk_shift_edits.find((e) => e.shift_id === 'a').uriage_yen = 7000;
    const r = await yobu(SRC, db, f);
    expect(r.status).toBe(200);
    expect(r.j.ok).toBe(true);
    expect(r.j.updated).toBe(1);
    expect(r.j.uriage_hazushita).toBe(1); // 売上の 知らせは 残る
    expect(r.j.seikyu_hazushita).toBe(0);
    expect(r.j.seikyu_zero_hazushita).toBe(0);
    expect(r.j.shirase_ochi).toBe(true);
  });

  it('手で 入れた 行（駐車場代など）＝何も しない', async () => {
    const db = db0();
    db.meisai[0].extra = {};
    const r = await yobu(SRC, db);
    expect(r.j.reason).toBe('not_daikome');
    expect(db.yobi).toBeUndefined();
  });

  it('壊し：excluded を 見ない／③の 前／UTC の 日／うち 0 を 返さない ⇒ 全部 赤', async () => {
    const exNashi = SRC.replace('if (shift.excluded !== true) {', 'if (true) {');
    expect(exNashi).not.toBe(SRC);
    const a = db0({ aEx: true });
    await yobu(exNashi, a);
    expect(a.yobi).toHaveLength(1);

    const utc = SRC.replace('const jst = 9 * 3600 * 1000;', 'const jst = 0;');
    expect(utc).not.toBe(SRC);
    const b = dbToki('2026-11-10T15:00:00.000Z');
    await yobu(utc, b);
    expect(b.yobi[0].a.p_date).not.toBe('2026-11-11');

    const zeroNashi = SRC.replace(
      'seikyu_zero_hazushita: seikyuZero,',
      'seikyu_zero_hazushita: 0,'
    );
    expect(zeroNashi).not.toBe(SRC);
    const z = await yobu(zeroNashi, db0(), { kotae: { n: 1, n0: 1 } });
    expect(z.j.seikyu_zero_hazushita).not.toBe(1);

    // ③の 前へ 動かす＝代行が 見つからない 時も 呼んで しまう
    const i = SRC.indexOf('  // ⑥ ');
    const j = SRC.indexOf('  return json({\n    ok: true,');
    const mae =
      SRC.slice(0, i).replace('  // ③ その代行1件の', SRC.slice(i, j) + '  // ③ その代行1件の') +
      SRC.slice(j)
        .replace('seikyu_hazushita: seikyuHazushita', 'seikyu_hazushita: 0')
        .replace('seikyuZero', '0')
        .replace('shiraseOchi', 'false');
    const c = db0({ seq2: false });
    await yobu(mae, c);
    expect(c.yobi, '★③の 前でも 赤に ならない★').toHaveLength(1);
  });
});
