'use strict';
// ============================================================
// JOUHA 2026-12-21 事務所の 乗車の 履歴で 現金・PayPay の 額を 直す＝受け口（dk-sync-jobs）と planJouhaModoshi
//   紙＝C:/Users/zeroa/reports/daikome_jimusho_jouha_rireki_v3c.md（A〜G）・_v4.md（E・E2・G1・G2・R1〜R5）
//   本物の dk-sync-jobs/index.ts を typescript で JS に して、esm.sh の import を 偽の 倉庫に、
//   meisai-row.js を 本物の 物に 差し替え、Deno.serve の 手を 呼ぶ（dk-sync-jobs-torikeshi.test.js と 同じ 形）。
//   事務所の 押し（倉庫の 関数 dk_jouha_naosu）は ここでは 下の jimusho()＝紙 _v3 ①〜⑨＋_v4 ⑥ を JS で 写した 物。
//   関数の 本物の 中身は 倉庫の 試験 tests/db-tameshi/jouha-naosu.rollback.sql（テスト線の 倉庫で 席が 流す）。
// ============================================================
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..', '..');
const SRC = fs.readFileSync(path.join(ROOT, 'supabase/functions/dk-sync-jobs/index.ts'), 'utf8');
const MR_URL =
  'file://' + path.join(ROOT, 'supabase/functions/dk-sync-jobs/meisai-row.js').replace(/\\/g, '/');

const get = (r, c) => (c === 'extra->>dk_ref' ? r.extra && r.extra.dk_ref : r[c]);

// 偽の 倉庫。hooks[鍵]＝その 読み書きの 後に 走らせる 手（n＝何回目）。fail[鍵]＝true か 回数の 配列
function nise(db, fail, log, hooks) {
  fail = fail || {};
  hooks = hooks || {};
  const kazu = {};
  let uid = 0;
  function q(table0) {
    const table = table0 === 'dk_torikeshi_mado' ? 'dk_torikeshi' : table0;
    const st = { f: [], op: 'select', vals: null, sel: false, conflict: null };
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
        kazu[k] = (kazu[k] || 0) + 1;
        const f = fail[k];
        if (f === true || (Array.isArray(f) && f.indexOf(kazu[k]) >= 0))
          return { data: null, error: { message: 'nise fail ' + k } };
        let out;
        if (st.op === 'insert') {
          st.vals.forEach((v) => rows().push({ ...v }));
          out = { data: null, error: null };
        } else if (st.op === 'upsert') {
          let r = rows().find((x) => st.conflict.every((c) => x[c] === st.vals[c]));
          if (r) Object.assign(r, st.vals);
          else rows().push((r = { shift_id: 'sh' + ++uid, ...st.vals }));
          out = { data: [{ shift_id: r.shift_id }], error: null };
        } else {
          const hit = rows().filter(match);
          if (st.op === 'update') {
            hit.forEach((r) => Object.assign(r, st.vals));
            out = { data: st.sel ? hit.map((r) => ({ ...r })) : null, error: null };
          } else if (st.op === 'delete') {
            db[table] = rows().filter((r) => !match(r));
            out = { data: st.sel ? hit.map((r) => ({ ...r })) : null, error: null };
          } else out = { data: hit.map((r) => ({ ...r })), error: null };
        }
        if (hooks[k]) hooks[k](kazu[k]);
        return out;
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
  async function rpc(name) {
    log.push('rpc:' + name);
    throw new Error('nise rpc ' + name);
  }
  return {
    createClient() {
      return { from: q, rpc };
    },
  };
}

async function yobu(db, body, fail, hooks) {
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
  new Function('Deno', '__nise', '__mr', js)(Deno, nise(db, fail, log, hooks), MR);
  const r = await te(
    new Request('http://x/', {
      method: 'POST',
      body: JSON.stringify({ url_token: 'tok', device_id: 'd1', ...body }),
    })
  );
  return { status: r.status, j: await r.json(), log };
}

const S = Date.parse('2026-12-17T10:00:00.000Z'); // 日本時間 19:00
const ISO = new Date(S).toISOString();
const T1 = S + 10 * 60000; // 現金
const T2 = S + 40 * 60000; // 請求書
const T3 = S + 70 * 60000; // PayPay
const pg = (ms) => new Date(ms).toISOString().replace('Z', '+00:00'); // 倉庫が 返す 字の 形

function db0(o) {
  o = o || {};
  return {
    dk_companies: [{ company_id: 'c1', owner_id: 'u1', home_city: null, url_token: 'tok' }],
    dk_company_devices: [{ company_id: 'c1', device_id: 'd1' }],
    dk_device_labels: [],
    dk_shifts: [],
    dk_trips: [],
    dk_torikeshi: [],
    meisai: [],
    dk_meisai_hazushi: [],
    dk_jouha_naoshi: o.jouha || [],
  };
}
function trip(ms, fare, pt, o) {
  o = o || {};
  const inv = pt === 'invoice';
  const t = {
    start_time: ms,
    end_time: ms + 600000,
    distance_m: 3000,
    fare_yen: fare,
    customer_id: inv ? 'k1' : null,
    customer_name: inv ? '甲社' : '',
    payment_type: pt,
    start_address: 'A',
    end_address: 'B',
    waypoints: [],
  };
  if (o.seq !== undefined) t.seq = o.seq;
  return t;
}
function shift(trips, o) {
  o = o || {};
  return {
    start_time: S,
    end_time: S + 3 * 3600000,
    elapsed_sec: 10800,
    total_distance_m: 20000,
    actual_total_m: 9000,
    empty_distance_m: 5000,
    fare_total_yen: o.fare === undefined ? trips.reduce((a, t) => a + t.fare_yen, 0) : o.fare,
    trip_count: trips.length,
    trips,
  };
}
// 現金1,800／請求書3,000／PayPay2,500＝合計7,300（紙 _v3 の 勤務）
const san = (cash, paypay, o) => {
  o = o || {};
  const s = o.seqNashi ? undefined : 1;
  return shift([
    trip(T1, cash, 'cash', { seq: s }),
    trip(T2, 3000, 'invoice', { seq: o.seqNashi ? undefined : 2 }),
    trip(T3, paypay === undefined ? 2500 : paypay, 'denshi', { seq: o.seqNashi ? undefined : 3 }),
  ]);
};

// 事務所の 押し＝倉庫の 関数 dk_jouha_naosu を JS で 写した 物（紙 _v3 ①〜⑩・_v4 ⑥）。返り＝reason か 'ok'
let tick = 0;
function jimusho(db, seq, amount, hikae) {
  const sh = db.dk_shifts.find((x) => x.started_at === ISO);
  if (!sh) return 'no_shift';
  const t = db.dk_trips.find((x) => x.shift_id === sh.shift_id && x.seq === seq);
  if (!t) return 'no_trip';
  if (t.payment_type !== 'cash' && t.payment_type !== 'denshi') return 'invoice';
  if (!t.started_at) return 'no_key';
  if (sh.fare_total_yen === null || sh.fare_total_yen === undefined) return 'no_total';
  if (t.fare_yen !== hikae) return 'chigau';
  const onaji = (r) =>
    r.company_id === 'c1' && r.device_id === 'd1' && r.shift_started_at === ISO && r.seq === seq;
  const r = db.dk_jouha_naoshi.find(onaji);
  const kiiteru =
    r && Date.parse(r.trip_started_at) === Date.parse(t.started_at) && r.amount === t.fare_yen;
  const meter = kiiteru ? r.meter_yen : t.fare_yen;
  db.dk_jouha_naoshi = db.dk_jouha_naoshi.filter((x) => !onaji(x));
  tick++;
  db.dk_jouha_naoshi.push({
    company_id: 'c1',
    device_id: 'd1',
    shift_started_at: ISO,
    seq,
    trip_started_at: pg(Date.parse(t.started_at)),
    amount,
    meter_yen: meter,
    updated_at: '2026-12-21T00:00:' + String(tick % 60).padStart(2, '0') + '.' + tick + '+00:00',
  });
  const sa = amount - t.fare_yen;
  t.fare_yen = amount;
  sh.fare_total_yen += sa;
  if (t.payment_type === 'denshi') sh.denshi_meter_yen = (sh.denshi_meter_yen || 0) + sa;
  return 'ok';
}

const sh0 = (db) => db.dk_shifts.find((x) => x.started_at === ISO);
const fareOf = (db, seq) => {
  const s = sh0(db);
  const t = db.dk_trips.find((x) => x.shift_id === s.shift_id && x.seq === seq);
  return t && t.fare_yen;
};
const genkin = (db) => {
  // その日の 現金（メーター合計−請求書−電子決済）の 材料
  const s = sh0(db);
  return s.fare_total_yen - 3000 - (s.denshi_meter_yen || 0);
};
const ukeTa = (r) => r.j.accepted.indexOf(S) >= 0;

// ── planJouhaModoshi（紙 _v3c「重ねる」） ──
describe('planJouhaModoshi（効かせる／消す）', () => {
  const kiroku = (seq, fare, pt, ms) => ({ seq, fare_yen: fare, payment_type: pt, started_ms: ms });
  const gyou = (seq, amount, meter, ms, o) =>
    Object.assign(
      { seq, amount, meter_yen: meter, trip_started_at: pg(ms), updated_at: 'u' + seq },
      o || {}
    );
  it('端末の 額＝meter ⇒ 効かせる・差を 足す（現金・PayPay）', async () => {
    const MR = await import(MR_URL);
    const p = MR.planJouhaModoshi(
      [kiroku(1, 1800, 'cash', T1), kiroku(2, 3000, 'invoice', T2), kiroku(3, 2500, 'denshi', T3)],
      [gyou(1, 2000, 1800, T1), gyou(3, 2300, 2500, T3)]
    );
    expect(p.bySeq).toEqual({ 1: 2000, 3: 2300 });
    expect(p.sa).toBe(0); // +200 −200
    expect(p.kesu).toEqual([]);
  });
  it('端末の 額≠meter（運転手が 直した）⇒ 消す・効かせない', async () => {
    const MR = await import(MR_URL);
    const r = gyou(1, 2000, 1800, T1);
    const p = MR.planJouhaModoshi([kiroku(1, 2200, 'cash', T1)], [r]);
    expect(p.bySeq).toEqual({});
    expect(p.sa).toBe(0);
    expect(p.kesu).toEqual([r]);
  });
  it('乗車が 無い／始めの 時刻が 違う・無い／請求書に 変えた ⇒ 消す', async () => {
    const MR = await import(MR_URL);
    const r = gyou(1, 2000, 1800, T1);
    expect(MR.planJouhaModoshi([], [r]).kesu).toEqual([r]);
    expect(MR.planJouhaModoshi([kiroku(1, 1800, 'cash', T1 + 1)], [r]).kesu).toEqual([r]);
    expect(MR.planJouhaModoshi([kiroku(1, 1800, 'cash', null)], [r]).kesu).toEqual([r]);
    expect(MR.planJouhaModoshi([kiroku(1, 1800, 'invoice', T1)], [r]).kesu).toEqual([r]);
  });
  it('始めの 時刻は ms で 比べる（"+00:00"・"Z"・ミリ秒つき 同じ 瞬間）', async () => {
    const MR = await import(MR_URL);
    const ms = T1 + 123;
    const z = gyou(1, 2000, 1800, ms, { trip_started_at: new Date(ms).toISOString() });
    const p0 = gyou(1, 2000, 1800, ms, { trip_started_at: '2026-12-17T10:10:00.123000+00:00' });
    expect(MR.planJouhaModoshi([kiroku(1, 1800, 'cash', ms)], [z]).bySeq).toEqual({ 1: 2000 });
    expect(MR.planJouhaModoshi([kiroku(1, 1800, 'cash', ms)], [p0]).bySeq).toEqual({ 1: 2000 });
  });
  it('行の 無い 勤務は 空（今と 1円も 変わらない）・形の 外の 行は 触らない', async () => {
    const MR = await import(MR_URL);
    expect(MR.planJouhaModoshi([kiroku(1, 1800, 'cash', T1)], [])).toEqual({
      bySeq: {},
      sa: 0,
      kesu: [],
    });
    expect(MR.planJouhaModoshi([kiroku(1, 1800, 'cash', T1)], [gyou(1, null, 1800, T1)])).toEqual({
      bySeq: {},
      sa: 0,
      kesu: [],
    });
  });
});

// ── 受け口（紙 _v3c A〜G・_v4 E/E2/G1/G2） ──
describe('受け口 R1〜R5（期待値）', () => {
  it('A 事務所2,000→運転手2,200で 送る→2,200・行が 消える→運転手1,800に 戻して 送る→1,800', async () => {
    const db = db0();
    expect(ukeTa(await yobu(db, { shifts: [san(1800)] }))).toBe(true);
    expect(jimusho(db, 1, 2000, 1800)).toBe('ok');
    expect(sh0(db).fare_total_yen).toBe(7500);
    expect(ukeTa(await yobu(db, { shifts: [san(2200)] }))).toBe(true);
    expect(fareOf(db, 1)).toBe(2200);
    expect(sh0(db).fare_total_yen).toBe(7700);
    expect(db.dk_jouha_naoshi).toEqual([]);
    expect(ukeTa(await yobu(db, { shifts: [san(1800)] }))).toBe(true);
    expect(fareOf(db, 1)).toBe(1800); // 事務所の 2,000 は 生き返らない
    expect(sh0(db).fare_total_yen).toBe(7300);
  });

  it('B 事務所2,000→運転手2,200（行が 消える）→事務所2,500（meter 2,200）→変えずに 送り直し→2,500', async () => {
    const db = db0();
    await yobu(db, { shifts: [san(1800)] });
    jimusho(db, 1, 2000, 1800);
    await yobu(db, { shifts: [san(2200)] });
    expect(jimusho(db, 1, 2500, 2200)).toBe('ok');
    expect(db.dk_jouha_naoshi[0].meter_yen).toBe(2200);
    expect(ukeTa(await yobu(db, { shifts: [san(2200)] }))).toBe(true);
    expect(fareOf(db, 1)).toBe(2500);
    expect(sh0(db).fare_total_yen).toBe(8000);
    expect(genkin(db)).toBe(2500);
    expect(db.dk_jouha_naoshi.length).toBe(1);
  });

  it('C 請求書の 乗車が 無い 勤務（現金・PayPay だけ）で 事務所2,000→送り直し→2,000', async () => {
    const db = db0();
    const s = () =>
      shift([trip(T1, 1800, 'cash', { seq: 1 }), trip(T3, 2500, 'denshi', { seq: 2 })]);
    await yobu(db, { shifts: [s()] });
    jimusho(db, 1, 2000, 1800);
    const r = await yobu(db, { shifts: [s()] });
    expect(ukeTa(r)).toBe(true);
    expect(r.log).toContain('dk_jouha_naoshi:select'); // 請求書の 門の 外で 読む
    expect(fareOf(db, 1)).toBe(2000);
    expect(sh0(db).fare_total_yen).toBe(4500);
  });

  it('D seq が ずれ trip_started_at が 違う→効かせない・行を 消す・額は 端末の 額', async () => {
    const db = db0();
    await yobu(db, { shifts: [san(1800)] });
    jimusho(db, 1, 2000, 1800);
    // 端末で 1本目を 消して 並べ直した（seq 1 は 前の 2本目＝始めが 違う）
    const s = shift([trip(T2 + 1, 1800, 'cash', { seq: 1 }), trip(T3, 2500, 'denshi', { seq: 2 })]);
    expect(ukeTa(await yobu(db, { shifts: [s] }))).toBe(true);
    expect(fareOf(db, 1)).toBe(1800);
    expect(db.dk_jouha_naoshi).toEqual([]);
    expect(sh0(db).fare_total_yen).toBe(4300);
  });

  it('G seq を 送らない 端末（i+1）で 事務所2,000→変えずに 送り直し→2,000 の まま', async () => {
    const db = db0();
    await yobu(db, { shifts: [san(1800, 2500, { seqNashi: true })] });
    expect(jimusho(db, 1, 2000, 1800)).toBe('ok');
    expect(ukeTa(await yobu(db, { shifts: [san(1800, 2500, { seqNashi: true })] }))).toBe(true);
    expect(fareOf(db, 1)).toBe(2000);
    expect(sh0(db).fare_total_yen).toBe(7500);
  });

  it('G（_v4 R3）消すの 間に 事務所が 直す→消えた 数が 足りない→R1 から やり直し→後で 届いた 端末（2,200）が 勝つ', async () => {
    const db = db0();
    await yobu(db, { shifts: [san(1800)] });
    jimusho(db, 1, 2000, 1800);
    let hashitta = 0;
    const r = await yobu(db, { shifts: [san(2200)] }, null, {
      'dk_jouha_naoshi:select': (n) => {
        if (n === 1) hashitta += jimusho(db, 1, 2500, 2000) === 'ok' ? 1 : 0; // R1 と R3 の 間
      },
    });
    expect(hashitta).toBe(1);
    expect(r.log.filter((x) => x === 'dk_jouha_naoshi:delete').length).toBe(2);
    expect(ukeTa(r)).toBe(true);
    expect(fareOf(db, 1)).toBe(2200);
    expect(db.dk_jouha_naoshi).toEqual([]);
  });

  it('E 表を 読んだ 後に 事務所が 直す→R5 で やり直し→倉庫の 乗車・合計＝事務所の 額（受け取る）', async () => {
    const db = db0();
    await yobu(db, { shifts: [san(1800)] });
    jimusho(db, 1, 2000, 1800);
    const r = await yobu(db, { shifts: [san(1800)] }, null, {
      'dk_jouha_naoshi:select': (n) => {
        if (n === 1) expect(jimusho(db, 1, 2500, 2000)).toBe('ok');
      },
    });
    expect(r.log.filter((x) => x === 'dk_shifts:upsert').length).toBe(2); // やり直しで 2回 書いた
    expect(ukeTa(r)).toBe(true);
    expect(fareOf(db, 1)).toBe(2500);
    expect(sh0(db).fare_total_yen).toBe(8000);
    expect(genkin(db)).toBe(2500);
    expect(db.dk_jouha_naoshi[0].meter_yen).toBe(1800);
  });

  it('E（同じ 送りの 中で 2回目の 押し＝画面の 控え 2,500 は R4 が 上書きした 2,000 と 違う＝chigau）→受け取る・事務所の 2,500', async () => {
    const db = db0();
    await yobu(db, { shifts: [san(1800)] });
    jimusho(db, 1, 2000, 1800);
    const kotae = [];
    const r = await yobu(db, { shifts: [san(1800)] }, null, {
      'dk_jouha_naoshi:select': (n) => {
        if (n === 1) kotae.push(jimusho(db, 1, 2500, 2000));
        if (n === 3) kotae.push(jimusho(db, 1, 3000, 2500)); // 画面は 1回目の 押しの 後に 2,500 を 読んだ
      },
    });
    expect(kotae).toEqual(['ok', 'chigau']);
    expect(ukeTa(r)).toBe(true);
    expect(fareOf(db, 1)).toBe(2500);
    expect(sh0(db).fare_total_yen).toBe(8000);
  });

  it('E（R5 の 2回目も 違う＝2回目の 押しが R4 の 上書きの 間の 額を 控えに 通った）→受け取らない・印は 消えて 見える（紙 _v4 が 受け入れた 残り）', async () => {
    const db = db0();
    await yobu(db, { shifts: [san(1800)] });
    jimusho(db, 1, 2000, 1800);
    const r = await yobu(db, { shifts: [san(1800)] }, null, {
      'dk_jouha_naoshi:select': (n) => {
        if (n === 1 || n === 3) jimusho(db, 1, n === 1 ? 2500 : 3000, fareOf(db, 1));
      },
    });
    expect(ukeTa(r)).toBe(false);
    expect(r.j.meisai.join('\n')).toContain('jouha:');
    // 印は 効いている 行だけ（amount＝乗車の 額）＝ここでは 出ない＝黙って 戻った 様には 見えない
    const g = db.dk_jouha_naoshi[0];
    expect(g.amount === fareOf(db, 1)).toBe(false);
    // 次の 送り：meter（2,000）≠ 端末（1,800）＝運転手の 額
    expect(ukeTa(await yobu(db, { shifts: [san(1800)] }))).toBe(true);
    expect(fareOf(db, 1)).toBe(1800);
  });

  it('E2 R3 の 消すが 2回 転ぶ→受け取らない→倉庫の 乗車・合計・現金＝事務所の 額の まま', async () => {
    const db = db0();
    await yobu(db, { shifts: [san(1800)] });
    jimusho(db, 1, 2000, 1800);
    const r = await yobu(db, { shifts: [san(2200)] }, { 'dk_jouha_naoshi:delete': true });
    expect(ukeTa(r)).toBe(false);
    expect(r.log.filter((x) => x === 'dk_jouha_naoshi:delete').length).toBe(2);
    expect(r.log).not.toContain('dk_shifts:upsert');
    expect(r.log).not.toContain('dk_trips:delete');
    expect(fareOf(db, 1)).toBe(2000);
    expect(sh0(db).fare_total_yen).toBe(7500);
    expect(genkin(db)).toBe(2000);
    expect(db.dk_jouha_naoshi.length).toBe(1);
  });

  it('R3 が 1回だけ 転ぶ→やり直しで 消せた→受け取る（端末の 2,200）', async () => {
    const db = db0();
    await yobu(db, { shifts: [san(1800)] });
    jimusho(db, 1, 2000, 1800);
    const r = await yobu(db, { shifts: [san(2200)] }, { 'dk_jouha_naoshi:delete': [1] });
    expect(ukeTa(r)).toBe(true);
    expect(fareOf(db, 1)).toBe(2200);
    expect(db.dk_jouha_naoshi).toEqual([]);
  });

  it('G1 効いていない 行（運転手2,200で 勝ったが 消すが 転んだ 残り・meter 1,800）を 事務所が 直す→meter＝2,200→変えずに 送り直し→事務所の 額', async () => {
    const db = db0();
    await yobu(db, { shifts: [san(2200)] });
    // 残り：amount 2,000・meter 1,800（倉庫の 乗車は 2,200）
    db.dk_jouha_naoshi.push({
      company_id: 'c1',
      device_id: 'd1',
      shift_started_at: ISO,
      seq: 1,
      trip_started_at: pg(T1),
      amount: 2000,
      meter_yen: 1800,
      updated_at: '2026-12-20T00:00:00.000001+00:00',
    });
    expect(jimusho(db, 1, 2500, 2200)).toBe('ok');
    expect(db.dk_jouha_naoshi[0].meter_yen).toBe(2200);
    expect(ukeTa(await yobu(db, { shifts: [san(2200)] }))).toBe(true);
    expect(fareOf(db, 1)).toBe(2500);
    expect(sh0(db).fare_total_yen).toBe(8000);
  });

  it('G2 端末で 直して まだ 送っていない（2,200）間に 事務所が 2,500→次の 送りで 2,200（後で 届いた 端末が 勝つ）', async () => {
    const db = db0();
    await yobu(db, { shifts: [san(1800)] });
    expect(jimusho(db, 1, 2500, 1800)).toBe('ok');
    expect(ukeTa(await yobu(db, { shifts: [san(2200)] }))).toBe(true);
    expect(fareOf(db, 1)).toBe(2200);
    expect(sh0(db).fare_total_yen).toBe(7700);
    expect(db.dk_jouha_naoshi).toEqual([]);
  });

  it('F 表の 読みが 誤り→受け取らない（accepted に 入らない）・勤務も 乗車も 書かない', async () => {
    const db = db0();
    const r = await yobu(db, { shifts: [san(1800)] }, { 'dk_jouha_naoshi:select': true });
    expect(ukeTa(r)).toBe(false);
    expect(r.log).not.toContain('dk_shifts:upsert');
    expect(db.dk_shifts).toEqual([]);
    expect(db.dk_trips).toEqual([]);
  });

  it('F（R5 の 読みが 誤り）→受け取らない', async () => {
    const db = db0();
    const r = await yobu(db, { shifts: [san(1800)] }, { 'dk_jouha_naoshi:select': [2, 4] });
    expect(ukeTa(r)).toBe(false);
  });

  it('PayPay を 事務所が 2,300 に→送り直し→乗車 2,300・denshi_meter 2,300・合計 7,100（引き金は 変わらない 値で 走らない）', async () => {
    const db = db0();
    await yobu(db, { shifts: [san(1800)] });
    expect(sh0(db).denshi_meter_yen).toBe(2500);
    expect(jimusho(db, 3, 2300, 2500)).toBe('ok');
    expect(ukeTa(await yobu(db, { shifts: [san(1800)] }))).toBe(true);
    expect(fareOf(db, 3)).toBe(2300);
    expect(sh0(db).denshi_meter_yen).toBe(2300);
    expect(sh0(db).fare_total_yen).toBe(7100);
  });

  it('古い 端末（fare_total_yen が 数で ない）＝表を 効かせない・行を 消さない', async () => {
    const db = db0();
    await yobu(db, { shifts: [san(1800)] });
    jimusho(db, 1, 2000, 1800);
    const s = san(2200);
    s.fare_total_yen = null;
    const r = await yobu(db, { shifts: [s] });
    expect(ukeTa(r)).toBe(true);
    expect(r.log).not.toContain('dk_jouha_naoshi:delete');
    expect(fareOf(db, 1)).toBe(2200);
    expect(db.dk_jouha_naoshi.length).toBe(1);
  });

  it('行の 無い 勤務は 今と 同じ（読みは 2回・消すは 0回・額は 端末の まま）', async () => {
    const db = db0();
    const r = await yobu(db, { shifts: [san(1800)] });
    expect(ukeTa(r)).toBe(true);
    expect(r.log.filter((x) => x === 'dk_jouha_naoshi:select').length).toBe(2);
    expect(r.log).not.toContain('dk_jouha_naoshi:delete');
    expect(sh0(db).fare_total_yen).toBe(7300);
    expect(r.j.meisai.join('\n')).not.toContain('jouha:');
  });

  it('順：R1 の 読み → R3 の 消す → 勤務 → 乗車 → R5 の 読み', async () => {
    const db = db0();
    await yobu(db, { shifts: [san(1800)] });
    jimusho(db, 1, 2000, 1800);
    const r = await yobu(db, { shifts: [san(2200)] });
    const i = (k, from) => r.log.indexOf(k, from || 0);
    const r1 = i('dk_jouha_naoshi:select');
    const r3 = i('dk_jouha_naoshi:delete');
    const r4 = i('dk_shifts:upsert');
    const tr = i('dk_trips:insert');
    const r5 = i('dk_jouha_naoshi:select', r1 + 1);
    expect(r1).toBeGreaterThanOrEqual(0);
    expect(r1 < r3 && r3 < r4 && r4 < tr && tr < r5).toBe(true);
  });
});

describe('受け口の 字（守り）', () => {
  it('読む・消すは 窓 dk_jouha_naoshi・消すは 鍵＋updated_at・誤りは 受け取らない', () => {
    expect(SRC).toContain(".from('dk_jouha_naoshi')");
    expect(SRC).toContain(".select('seq,trip_started_at,amount,meter_yen,updated_at')");
    expect(SRC).toContain(".eq('updated_at', r.updated_at)");
    expect(SRC).toContain('for (let kai = 0; kai < 2; kai++) {');
    expect(SRC).toContain('if (sErr || !shiftRow) continue shiftLoop;');
  });
});
