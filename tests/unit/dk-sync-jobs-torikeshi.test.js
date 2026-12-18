'use strict';
// ============================================================
// TORIKESHI 件2 EDGE 2026-12-18 定め＝reports/daikome_torikeshi_v8_2edge.md §2・§4〜§8
//   本物の dk-sync-jobs/index.ts を typescript で JS に して、esm.sh の import を 偽の 倉庫に、
//   meisai-row.js を 本物の 物に 差し替え、Deno.serve の 手を 呼ぶ（dk-fix-fare-seikyu.test.js と 同じ 形）。
//   倉庫の 関数 dk_torikeshi_ireru の 中身（外す 範囲）は SQL の 試験＝supabase/test-torikeshi-ireru.sql（テスト版で 流す）。
//   ここの 偽の rpc は「入れるのは 1回だけ・その 勤務の 全部の 行を 返す」だけ。
// ============================================================
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..', '..');
const SRC = fs.readFileSync(path.join(ROOT, 'supabase/functions/dk-sync-jobs/index.ts'), 'utf8');
const MR_URL =
  'file://' + path.join(ROOT, 'supabase/functions/dk-sync-jobs/meisai-row.js').replace(/\\/g, '/');

const get = (r, c) => (c === 'extra->>dk_ref' ? r.extra && r.extra.dk_ref : r[c]);

function nise(db, fail, log) {
  fail = fail || {};
  let uid = 0;
  function q(table0) {
    const table = table0 === 'dk_torikeshi_mado' ? 'dk_torikeshi' : table0;
    const st = { f: [], op: 'select', vals: null, sel: false, single: false, conflict: null };
    const rows = () => db[table] || (db[table] = []);
    const match = (r) => st.f.every((fn) => fn(r));
    const b = {
      select() {
        st.sel = true;
        return b;
      },
      update(vals) {
        st.op = 'update';
        st.vals = vals;
        return b;
      },
      insert(vals) {
        st.op = 'insert';
        st.vals = Array.isArray(vals) ? vals : [vals];
        return b;
      },
      upsert(vals, o) {
        st.op = 'upsert';
        st.vals = vals;
        st.conflict = (o && o.onConflict).split(',');
        return b;
      },
      delete() {
        st.op = 'delete';
        return b;
      },
      eq(c, v) {
        st.f.push((r) => get(r, c) === v);
        return b;
      },
      is(c, v) {
        st.f.push((r) => (get(r, c) === undefined ? null : get(r, c)) === v);
        return b;
      },
      in(c, vs) {
        st.f.push((r) => vs.indexOf(get(r, c)) >= 0);
        return b;
      },
      like(c, pat) {
        const head = pat.replace(/%$/, '').replace(/\\(.)/g, '$1');
        st.f.push((r) => String(get(r, c) || '').indexOf(head) === 0);
        return b;
      },
      run() {
        const k = table0 + ':' + st.op;
        log.push(k);
        if (fail[k]) return { data: null, error: { message: 'nise fail ' + k } };
        if (st.op === 'insert') {
          st.vals.forEach((v) => rows().push({ ...v }));
          return { data: null, error: null };
        }
        if (st.op === 'upsert') {
          let r = rows().find((x) => st.conflict.every((c) => x[c] === st.vals[c]));
          if (r) Object.assign(r, st.vals);
          else rows().push((r = { shift_id: 'sh' + ++uid, ...st.vals }));
          return { data: [{ shift_id: r.shift_id }], error: null };
        }
        const hit = rows().filter(match);
        if (st.op === 'update') {
          hit.forEach((r) => Object.assign(r, st.vals));
          return { data: st.sel ? hit.map((r) => ({ ...r })) : null, error: null };
        }
        if (st.op === 'delete') {
          db[table] = rows().filter((r) => !match(r));
          return { data: null, error: null };
        }
        return { data: hit.map((r) => ({ ...r })), error: null };
      },
      maybeSingle() {
        const r = b.run();
        if (r.error) return Promise.resolve(r);
        return Promise.resolve({ data: (r.data || [])[0] || null, error: null });
      },
      single() {
        const r = b.run();
        if (r.error) return Promise.resolve(r);
        return Promise.resolve({ data: (r.data || [])[0] || null, error: null });
      },
      then(ok, ng) {
        return Promise.resolve(b.run()).then(ok, ng);
      },
    };
    return b;
  }
  // 偽の dk_torikeshi_ireru＝入れるのは 1回だけ・この 勤務の 全部の 行を 返す（外す 範囲は SQL の 試験）
  async function rpc(name, a) {
    log.push('rpc:' + name);
    if (name !== 'dk_torikeshi_ireru') throw new Error('nise rpc ' + name);
    if (fail['rpc']) return { data: null, error: { message: 'nise fail rpc' } };
    const t = db.dk_torikeshi || (db.dk_torikeshi = []);
    const onaji = (r) =>
      r.company_id === a.p_company &&
      r.device_id === a.p_device &&
      r.shift_started_at === a.p_started;
    a.p_rows.forEach((r) => {
      if (typeof r.trip_start_ms !== 'number') return;
      if (t.some((x) => onaji(x) && x.trip_start_ms === r.trip_start_ms)) return;
      t.push({
        company_id: a.p_company,
        device_id: a.p_device,
        shift_started_at: a.p_started,
        ...r,
        jimusho_hazushi: false,
      });
    });
    db.rpcArgs = (db.rpcArgs || []).concat([a]);
    return {
      data: t.filter(onaji).sort((x, y) => x.trip_start_ms - y.trip_start_ms),
      error: null,
    };
  }
  return {
    createClient() {
      return { from: q, rpc };
    },
  };
}

async function yobu(db, body, fail) {
  const MR = await import(MR_URL);
  const js = ts.transpileModule(
    SRC.replace(
      /^import \{ createClient \} from [^\n]+\n/m,
      'const { createClient } = __nise;\n'
    ).replace(/import \{([\s\S]*?)\} from '\.\/meisai-row\.js';/, 'const {$1} = __mr;'),
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } }
  ).outputText;
  let te = null;
  const env = { DK_MEISAI_AUTOPUSH: '1', SUPABASE_URL: 'u', SUPABASE_SERVICE_ROLE_KEY: 'k' };
  const Deno = { serve: (h) => (te = h), env: { get: (k) => env[k] } };
  const log = [];
  // eslint-disable-next-line no-new-func
  new Function('Deno', '__nise', '__mr', js)(Deno, nise(db, fail, log), MR);
  const r = await te(
    new Request('http://x/', {
      method: 'POST',
      body: JSON.stringify({ url_token: 'tok', device_id: 'd1', ...body }),
    })
  );
  return { status: r.status, j: await r.json(), log };
}

const S = Date.parse('2026-12-17T10:00:00.000Z'); // 日本時間 19:00
const S2 = Date.parse('2026-12-17T13:00:00.000Z');
const ISO = new Date(S).toISOString();
const ref = (seq, s0) => 'd1:' + (s0 || S) + ':' + seq;

function db0(o) {
  o = o || {};
  return {
    dk_companies: [{ company_id: 'c1', owner_id: 'u1', home_city: null, url_token: 'tok' }],
    dk_company_devices: [{ company_id: 'c1', device_id: 'd1' }],
    dk_device_labels: [],
    dk_shifts: [],
    dk_trips: o.trips || [],
    dk_torikeshi: o.kura || [],
    meisai: o.meisai || [],
    dk_meisai_hazushi: o.hazushiKiroku || [],
  };
}
// 乗車（端末の 送り）
function trip(ms, fare, d, o) {
  o = o || {};
  return {
    seq: o.seq,
    start_time: ms,
    end_time: ms === null ? null : ms + 600000,
    distance_m: d,
    fare_yen: fare,
    customer_id: o.inv ? 'k1' : null,
    customer_name: o.inv ? '甲社' : '',
    payment_type: o.inv ? 'invoice' : 'cash',
    start_address: 'A',
    end_address: 'B',
    waypoints: [],
  };
}
function shift(trips, o) {
  o = o || {};
  const live = trips;
  return {
    start_time: o.start || S,
    end_time: (o.start || S) + 3 * 3600000,
    elapsed_sec: 10800,
    total_distance_m: 20000,
    actual_total_m: o.actual === undefined ? live.reduce((a, t) => a + t.distance_m, 0) : o.actual,
    empty_distance_m: o.empty === undefined ? 5000 : o.empty,
    fare_total_yen: o.fare === undefined ? live.reduce((a, t) => a + t.fare_yen, 0) : o.fare,
    trip_count: o.count === undefined ? live.length : o.count,
    trips,
    ...(o.torikeshi ? { torikeshi_trips: o.torikeshi } : {}),
  };
}
const kuraRow = (ms, o) => ({
  company_id: 'c1',
  device_id: 'd1',
  shift_started_at: ISO,
  trip_start_ms: ms,
  distance_m: (o && o.d) || 1000,
  fare_yen: (o && o.fare) || 1500,
  payment_type: (o && o.pt) || 'cash',
  jimusho_hazushi: false,
});
const meisaiRow = (id, seq, o) => ({
  id,
  user_id: 'u1',
  company: '甲社',
  date: '2026-12-17',
  destination: 'A→B',
  amount: 2000,
  distance: 3,
  note: '',
  deleted_at: (o && o.deleted_at) || null,
  extra: { dk_source: 'daikome', dk_ref: ref(seq), dk_meter_yen: 2000 },
});
const tripsOf = (db) =>
  db.dk_trips
    .slice()
    .sort((a, b) => a.seq - b.seq)
    .map((t) => [t.seq, t.fare_yen]);

describe('MERGE RULE（meisai-row.js torikeshiZaseki・端末の 件3 と 同じ 1本）', () => {
  it('定めの 例＝trips [null,1000,3000a,3000b]＋送った 取消 [2000]＋倉庫だけ [1500]', async () => {
    const MR = await import(MR_URL);
    const t3a = { start_time: 3000, name: 'a' };
    const t3b = { start_time: 3000, name: 'b' };
    const z = MR.torikeshiZaseki({
      trips: [{ start_time: null }, { start_time: 1000 }, t3a, t3b],
      torikeshi: [{ trip_start_ms: 2000 }],
      kiroku: [{ trip_start_ms: 1500 }, { trip_start_ms: 2000 }],
    });
    // 手で 書いた 答え（定め §MERGE RULE fixture）
    expect(z.map((x) => [x.key, x.seq, x.torikeshi ? 'cancel' : 'live'])).toEqual([
      [null, 1, 'live'],
      [1000, 2, 'live'],
      [1500, 3, 'cancel'],
      [2000, 4, 'cancel'],
      [3000, 5, 'live'],
      [3000, 6, 'live'],
    ]);
    expect(z[4].item).toBe(t3a);
    expect(z[5].item).toBe(t3b);
    expect(z.map((x) => x.kara)).toEqual(['trip', 'trip', 'kura', 'okuri', 'trip', 'trip']);
  });

  it('3000 を 取り消す＝2席とも 取消・席 5,6 は 残る（まとめない）', async () => {
    const MR = await import(MR_URL);
    const z = MR.torikeshiZaseki({
      trips: [
        { start_time: null },
        { start_time: 1000 },
        { start_time: 3000 },
        { start_time: 3000 },
      ],
      torikeshi: [{ trip_start_ms: 2000 }],
      kiroku: [{ trip_start_ms: 1500 }, { trip_start_ms: 2000 }, { trip_start_ms: 3000 }],
    });
    expect(z.map((x) => [x.key, x.seq, x.torikeshi])).toEqual([
      [null, 1, false],
      [1000, 2, false],
      [1500, 3, true],
      [2000, 4, true],
      [3000, 5, true],
      [3000, 6, true],
    ]);
  });

  it('取消の 前と 同じ 席の 数＝seq が ずれない', async () => {
    const MR = await import(MR_URL);
    const mae = MR.torikeshiZaseki({
      trips: [{ start_time: 1000 }, { start_time: 2000 }, { start_time: 3000 }],
    });
    const ato = MR.torikeshiZaseki({
      trips: [{ start_time: 1000 }, { start_time: 3000 }],
      torikeshi: [{ trip_start_ms: 2000 }],
    });
    expect(ato.map((x) => [x.key, x.seq])).toEqual(mae.map((x) => [x.key, x.seq]));
  });
});

describe('planMeisaiHazushi＝取消の 席は 外す・戻さない（§6）', () => {
  it('生きた 行は 外す／端末が 外した 行は 戻さず 記録も 捨てない', async () => {
    const MR = await import(MR_URL);
    const ts0 = '2026-12-17T12:00:00.000Z';
    const p = MR.planMeisaiHazushi({
      deviceId: 'd1',
      shiftStartMs: S,
      trips: [{ seq: 1, payment_type: 'invoice', customer_id: 'k1', customer_name: '甲社' }],
      existing: [
        { id: 'a', extra: { dk_ref: ref(2) }, deleted_at: null },
        { id: 'b', extra: { dk_ref: ref(3) }, deleted_at: ts0 },
        { id: 'c', extra: { dk_ref: ref(1) }, deleted_at: ts0 },
      ],
      kiroku: [
        { meisai_id: 'b', hidden_at: ts0 },
        { meisai_id: 'c', hidden_at: ts0 },
      ],
      torikeshi: [2, 3],
    });
    expect(p.hides).toEqual([{ id: 'a', ref: ref(2) }]);
    expect(p.restores).toEqual([{ id: 'c', ref: ref(1) }]); // 取消で ない 席は 今まで通り
    expect(p.sutekiroku).toEqual([]);
  });

  it('記録が 在る まま 生き返った 取消の 行＝外し直す・記録は 捨てない（korekaraHazusu）', async () => {
    const MR = await import(MR_URL);
    const p = MR.planMeisaiHazushi({
      deviceId: 'd1',
      shiftStartMs: S,
      trips: [],
      existing: [{ id: 'a', extra: { dk_ref: ref(2) }, deleted_at: null }],
      kiroku: [{ meisai_id: 'a', hidden_at: '2026-12-17T12:00:00.000Z' }],
      torikeshi: [2],
    });
    expect(p.hides).toEqual([{ id: 'a', ref: ref(2) }]);
    expect(p.sutekiroku).toEqual([]);
  });
});

describe('dk-sync-jobs 本物の index.ts（偽の 倉庫）', () => {
  it('b 取消が 無い＝rpc を 呼ばず 今までと 同じ（端末の seq・端末の 合計）', async () => {
    const db = db0();
    const r = await yobu(db, {
      shifts: [
        shift([trip(1000, 1500, 1000, { seq: 1 }), trip(2000, 2000, 3000, { seq: 2, inv: 1 })]),
      ],
    });
    expect(r.status).toBe(200);
    expect(r.j).toEqual({ ok: true, accepted: [S], meisai: r.j.meisai });
    expect(r.log.filter((x) => x.startsWith('rpc:'))).toEqual([]);
    expect(r.log).toContain('dk_torikeshi_mado:select');
    expect(tripsOf(db)).toEqual([
      [1, 1500],
      [2, 2000],
    ]);
    expect(db.dk_shifts[0]).toMatchObject({
      fare_total_yen: 3500,
      trip_count: 2,
      actual_total_m: 4000,
      empty_distance_m: 5000,
    });
    expect(db.meisai.map((m) => m.extra.dk_ref)).toEqual([ref(2)]);
    expect(r.j.meisai.some((x) => String(x).startsWith('torikeshi:'))).toBe(false);
  });

  it('送った 取消＝rpc 1回・dk_trips は 生きた 席だけ（seq 1,3）・取消の 明細は 外す', async () => {
    const db = db0({
      meisai: [meisaiRow('m2', 2)],
      trips: [{ shift_id: 'x', seq: 9 }],
    });
    const r = await yobu(db, {
      shifts: [
        shift([trip(1000, 1500, 1000), trip(3000, 1800, 2000)], {
          torikeshi: [
            {
              trip_start_ms: 2000,
              distance_m: 3000.4,
              fare_yen: 2000,
              customer_name: '甲社',
              payment_type: 'invoice',
              torikeshi_at: S + 9000000,
            },
            { trip_start_ms: 'x', fare_yen: 1 }, // 数で ない 鍵は 落とす（§2）
          ],
        }),
      ],
    });
    expect(r.j.accepted).toEqual([S]);
    expect(db.rpcArgs).toHaveLength(1);
    expect(db.rpcArgs[0]).toEqual({
      p_company: 'c1',
      p_device: 'd1',
      p_started: ISO,
      p_rows: [
        {
          trip_start_ms: 2000,
          distance_m: 3000,
          fare_yen: 2000,
          customer_name: '甲社',
          payment_type: 'invoice',
          torikeshi_at: new Date(S + 9000000).toISOString(),
        },
      ],
    });
    expect(tripsOf(db).filter((t) => t[0] !== 9)).toEqual([
      [1, 1500],
      [3, 1800],
    ]);
    expect(db.dk_trips.some((t) => t.shift_id === 'x')).toBe(true); // よその 勤務は 触らない
    // 端末の 合計は 取消を 含まない（件3）＝そのまま
    expect(db.dk_shifts[0]).toMatchObject({ fare_total_yen: 3300, trip_count: 2 });
    const m2 = db.meisai.find((m) => m.id === 'm2');
    expect(m2.deleted_at).not.toBe(null);
    expect(db.dk_meisai_hazushi).toEqual([
      { meisai_id: 'm2', dk_ref: ref(2), hidden_at: m2.deleted_at },
    ]);
    expect(r.j.meisai).toContain('torikeshi:1席');

    // c 送り直し＝新しい 行 0・同じ 形（外した 行は 戻さない）
    const r2 = await yobu(db, {
      shifts: [
        shift([trip(1000, 1500, 1000), trip(3000, 1800, 2000)], {
          torikeshi: [{ trip_start_ms: 2000, fare_yen: 2000, payment_type: 'invoice' }],
        }),
      ],
    });
    expect(r2.j.accepted).toEqual([S]);
    expect(db.dk_torikeshi).toHaveLength(1);
    expect(db.meisai.find((m) => m.id === 'm2').deleted_at).toBe(m2.deleted_at);
    expect(tripsOf(db).filter((t) => t[0] !== 9)).toEqual([
      [1, 1500],
      [3, 1800],
    ]);
  });

  it('c 入れられない（rpc 落ち）＝この 勤務は 受け取らない・何も 書かない・他の 勤務は 受け取る・返事に 数', async () => {
    const db = db0();
    const r = await yobu(
      db,
      {
        shifts: [
          shift([trip(1000, 1500, 1000)], { torikeshi: [{ trip_start_ms: 2000, fare_yen: 1 }] }),
          shift([trip(S2 + 1000, 1500, 1000)], { start: S2 }),
        ],
      },
      { rpc: true }
    );
    expect(r.j.accepted).toEqual([S2]);
    expect(r.j.torikeshi_tobashita).toBe(1);
    expect(db.dk_shifts.map((x) => x.started_at)).toEqual([new Date(S2).toISOString()]);
    expect(db.dk_torikeshi).toEqual([]);
  });

  it('c 倉庫の 取消を 読めない＝受け取らない（端末が 送り直す）', async () => {
    const db = db0();
    const r = await yobu(
      db,
      { shifts: [shift([trip(1000, 1500, 1000)])] },
      { 'dk_torikeshi_mado:select': true }
    );
    expect(r.j.accepted).toEqual([]);
    expect(r.j.torikeshi_tobashita).toBe(1);
    expect(db.dk_shifts).toEqual([]);
    expect(db.dk_trips).toEqual([]);
  });

  it('i 古い 写し（倉庫で 取消・trips[] に 生きて 来た）＝dk_trips に 入れない・業務の 合計から 引き 空車に 足す', async () => {
    const db = db0({ kura: [kuraRow(2000)] });
    const r = await yobu(db, {
      shifts: [
        shift([trip(1000, 1500, 1000), trip(2000, 2000, 3000), trip(3000, 1800, 2000)], {
          empty: 5000,
        }),
      ],
    });
    expect(r.j.accepted).toEqual([S]);
    expect(r.log.filter((x) => x.startsWith('rpc:'))).toEqual([]);
    expect(tripsOf(db)).toEqual([
      [1, 1500],
      [3, 1800],
    ]);
    expect(db.dk_shifts[0]).toMatchObject({
      fare_total_yen: 5300 - 2000,
      trip_count: 3 - 1,
      actual_total_m: 6000 - 3000,
      empty_distance_m: 5000 + 3000,
    });
    expect(r.j.meisai).toContain('torikeshi:1席/古い写し1');
  });

  it('§7 引いて 負に ならない（下は 0）', async () => {
    const db = db0({ kura: [kuraRow(2000)] });
    await yobu(db, {
      shifts: [shift([trip(2000, 2000, 3000)], { fare: 500, count: 0, actual: 100 })],
    });
    expect(db.dk_shifts[0]).toMatchObject({ fare_total_yen: 0, trip_count: 0, actual_total_m: 0 });
  });

  it('b 全部 取消＝dk_trips 0行（前の 行も 消す）', async () => {
    const db = db0({ kura: [kuraRow(1000)] });
    await yobu(db, { shifts: [shift([trip(1000, 1500, 1000)])] });
    const sid = db.dk_shifts[0].shift_id;
    db.dk_trips.push({ shift_id: sid, seq: 1, fare_yen: 1500 });
    const r = await yobu(db, {
      shifts: [shift([], { torikeshi: [{ trip_start_ms: 1000, fare_yen: 1500 }] })],
    });
    expect(r.j.accepted).toEqual([S]);
    expect(db.dk_trips.filter((t) => t.shift_id === sid)).toEqual([]);
  });

  it('定めの 例を 通しで＝dk_trips の seq は 1,2,5,6・取消の 席 3,4 の 明細は 外す', async () => {
    const db = db0({
      kura: [kuraRow(1500, { pt: 'invoice' })],
      meisai: [meisaiRow('m3', 3), meisaiRow('m4', 4), meisaiRow('m5', 5)],
    });
    const r = await yobu(db, {
      shifts: [
        shift(
          [
            trip(null, 1000, 500),
            trip(1000, 1100, 600),
            trip(3000, 1200, 700, { inv: 1 }),
            trip(3000, 1300, 800),
          ],
          { torikeshi: [{ trip_start_ms: 2000, fare_yen: 900, payment_type: 'cash' }] }
        ),
      ],
    });
    expect(r.j.accepted).toEqual([S]);
    expect(tripsOf(db)).toEqual([
      [1, 1000],
      [2, 1100],
      [5, 1200],
      [6, 1300],
    ]);
    const del = (id) => db.meisai.find((m) => m.id === id).deleted_at !== null;
    expect([del('m3'), del('m4'), del('m5')]).toEqual([true, true, false]);
  });
});
