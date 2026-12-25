// ★K1c-1：出す 道具が 受け付ける 公開（kou）を 倉庫へ 入れ、数を 倉庫から 読む★ 2026-12-25
//   定め＝C:/Users/zeroa/reports/daikome_shadow_k1c1_v2_2026-12-25.md。倉庫は 偽（tests/lib/kura-nise.mjs）・期待は 手で 書いた
//   数える 線と 終わりの 番号は jusho-ban-p2b.test.js・tsukau は jusho-ban-b2a.test.js
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import * as B from '../../scripts/jusho-ban.mjs';
import { ANON, KAGI, MIHARI_DAME, kuraNise, kuraOf, res } from '../lib/kura-nise.mjs';

const SET = '0123456789abcdef';
const HEAD = 'b'.repeat(40);
const AT = '2026-12-25T00:00:00.000Z';
const NOW = new Date('2026-12-26T00:00:00.000Z');
const T_KOU = 'dk_jusho_kage_kou';
const T_KAGE = 'dk_jusho_kage';
const kouNo = (y) => y.method === 'POST' && y.table === T_KOU;

describe('kouIreru・kouYomu', () => {
  const K = { set: SET, at: AT, run: 'r'.repeat(64) };
  it('1行 入る・書いた 字の まま', async () => {
    const w = kuraNise();
    await B.kouIreru(kuraOf(w), K);
    expect(w.kou).toEqual([{ afure: 0, ...K }]);
  });
  it('同じ 鍵が 在る＝止め（409・上書き しない）', async () => {
    const w = kuraNise({ kou: [{ ...K, afure: 5 }] });
    await expect(B.kouIreru(kuraOf(w), K)).rejects.toThrow(/409/);
    expect(w.kou).toEqual([{ ...K, afure: 5 }]);
  });
  it('入れた のに 読み戻すと 無い／run が 違う＝止め', async () => {
    const nai = kuraNise({ hen: (k) => (kouNo(k) ? res(201, '') : undefined) });
    await expect(B.kouIreru(kuraOf(nai), K)).rejects.toThrow(/kou/);
    const chigau = kuraNise({
      hen: (k) => {
        if (!kouNo(k)) return undefined;
        k.w.kou.push({ ...K, run: 'x', afure: 0 });
        return res(201, '');
      },
    });
    await expect(B.kouIreru(kuraOf(chigau), K)).rejects.toThrow(/kou/);
  });
  it('届かない＝送り直さずに 止め（1通だけ）', async () => {
    const w = kuraNise({
      hen: (k) => {
        if (kouNo(k)) throw new Error(`net ${KAGI}`);
      },
    });
    const e = await B.kouIreru(kuraOf(w), K).catch((x) => x);
    expect(e).toBeInstanceOf(B.Mon);
    expect(e.message).not.toContain(KAGI);
    expect(w.yobi.filter(kouNo).length).toBe(1);
  });
  it('afure が 数で ない＝止め', async () => {
    const w = kuraNise({ kou: [{ ...K, afure: null }] });
    await expect(B.kouYomu(kuraOf(w), K)).rejects.toThrow(/afure/);
  });
});

describe('kageMon（書く 前の 門）', () => {
  it('本物と 同じ 口＝通る・1行も 増えない', async () => {
    const w = kuraNise();
    await B.kageMon(kuraOf(w), NOW);
    expect([w.kou, w.rows]).toEqual([[], []]);
    expect(w.yobi.map((y) => `${y.method} ${y.table}`)).toEqual([
      `GET ${T_KOU}`,
      `GET ${T_KAGE}`,
      'GET rpc/dk_jusho_kage_mihari',
      'POST rpc/dk_jusho_kage_ireru',
    ]);
  });
  it('送る 形は 倉庫の 関数の 決まりに 合う（kou の 所まで 届く 形）', async () => {
    let b;
    const w = kuraNise();
    const kura = kuraOf(w);
    const f = kura.fetch;
    kura.fetch = (u, i) => {
      if (u.includes('/rpc/dk_jusho_kage_ireru')) b = JSON.parse(i.body);
      return f(u, i);
    };
    await B.kageMon(kura, NOW);
    expect(b.p_set).toMatch(/^[0-9a-f]{16}$/);
    expect(b.p_dev).toMatch(/^[0-9a-f]{16}$/);
    expect(b.p_run).toMatch(/^[0-9a-f]{64}$/);
    expect(b).toMatchObject({
      p_at: NOW.toISOString(),
      p_os: 'other',
      p_msg: 'start',
      p_why: '',
      p_n: null,
      p_throw: null,
      p_diff: null,
      p_town: null,
    });
  });
  const dame = (table, st, body) => (k) => (k.table === table ? res(st, body, '*/0') : undefined);
  for (const [name, hen] of [
    ['kou が 読めない', dame(T_KOU, 403, '')],
    ['数の 表が 無い', dame(T_KAGE, 404, '')],
    ['関数が 無い', dame('rpc/dk_jusho_kage_ireru', 404, '')],
    ['関数が true', dame('rpc/dk_jusho_kage_ireru', 200, 'true')],
    ['関数が null', dame('rpc/dk_jusho_kage_ireru', 200, 'null')],
    ['関数の 返しが JSON で ない', dame('rpc/dk_jusho_kage_ireru', 200, '<html>')],
  ])
    it(`${name}＝止め`, async () => {
      await expect(B.kageMon(kuraOf(kuraNise({ hen })), NOW)).rejects.toThrow(B.Mon);
    });
});

describe('kageYomu（全部 読む）', () => {
  const Q = { set: SET, at: AT };
  const gyou = (n) =>
    Array.from({ length: n }, (_, i) => ({
      ...Q,
      run: 'r',
      dev: String(i).padStart(16, '0'),
      msg: 'start',
      why: '',
    }));
  for (const [n, pages] of [
    [0, 1],
    [999, 1],
    [1000, 1],
    [1001, 2],
    [2000, 2],
  ])
    it(`${n}行＝${pages}頁で 全部・他の 公開は 入らない`, async () => {
      const w = kuraNise({ rows: [...gyou(n), { ...gyou(1)[0], at: 'hoka' }] });
      const y = await B.kageYomu(kuraOf(w), Q);
      expect([y.rows.length, y.dame, w.yobi.length]).toEqual([n, null, pages]);
    });
  it('頁の 間に 1行 増えて ずれた＝最初から 読み直して 全部', async () => {
    const w = kuraNise({
      rows: gyou(1500),
      hen: (k) => {
        if (k.n === 1) k.w.rows.push({ ...gyou(1)[0], dev: '-' }); // 先頭に 入る
      },
    });
    const y = await B.kageYomu(kuraOf(w), Q);
    expect([y.rows.length, y.dame, w.yobi.length]).toEqual([1501, null, 4]);
  });
  it('3回 読んでも 総数と 合わない＝だめ（読めた 行は 返す）', async () => {
    const w = kuraNise({ hen: () => res(206, gyou(2), '0-1/3') });
    const w2 = kuraNise({ hen: (k) => (k.off ? res(206, [], '*/3') : res(206, gyou(2), '0-1/3')) });
    for (const x of [w, w2]) {
      const y = await B.kageYomu(kuraOf(x), Q);
      expect(y.rows.length).toBe(2);
      expect(y.dame).toBeInstanceOf(B.Mon);
      expect(x.yobi.length).toBe(6);
    }
  });
  it('総数の 無い 返し・並びで ない 返し＝だめ', async () => {
    for (const r of [() => res(200, []), () => res(200, '{}', '*/0')]) {
      const y = await B.kageYomu(kuraOf(kuraNise({ hen: r })), Q);
      expect(y.dame).toBeInstanceOf(B.Mon);
    }
  });
  it('届かない＝3回まで やり直す', async () => {
    const f = (kai) =>
      kuraNise({
        rows: gyou(1),
        hen: (k) => {
          if (k.n < kai) throw new Error('net');
        },
      });
    expect((await B.kageYomu(kuraOf(f(2)), Q)).rows.length).toBe(1);
    expect((await B.kageYomu(kuraOf(f(3)), Q)).dame).toBeInstanceOf(B.Mon);
  });
});

// ---------- ban を 書く 口（dasu の 後ろ半分・modosu。tsukau は b2a）----------
const RUN = { business: '1', registry: '2', kotae: '3', tile: '4', sochi: '5', io: '6' };
// 鍵の 順に 並べた JSON の sha（手で 書いた）
const TAG = B.sha256(
  Buffer.from('{"business":"1","io":"6","kotae":"3","registry":"2","sochi":"5","tile":"4"}')
);
function isshiki() {
  const bufs = Object.fromEntries(B.NAMES.map((n) => [n, Buffer.from(n)]));
  const files = Object.fromEntries(B.NAMES.map((n) => [n, B.sha256(bufs[n])]));
  const meta = { v: 3, files, run: RUN };
  return { bufs, meta, mb: B.metaBytes(meta), id: B.setIdOf(meta) };
}
const X = isshiki();
function sekai({ ban = null, ...kuraIn } = {}) {
  const jun = [];
  const m = new Map();
  if (ban) m.set('ban.json', Buffer.from(JSON.stringify(ban)));
  const hen = kuraIn.hen;
  const kura = kuraNise({
    ...kuraIn,
    hen: (k) => {
      jun.push(`${k.method} ${k.table}`);
      return hen && hen(k);
    },
  });
  const store = {
    get: async (n) => (m.has(n) ? { st: 200, buf: m.get(n) } : { st: 404, buf: Buffer.from('') }),
    getFresh: async (n) => {
      jun.push(`yomu ${n}`);
      return store.get(n);
    },
    list: async () => [],
    put: async (n, buf) => {
      if (n === 'ban.json') jun.push('kaku ban');
      m.set(n, buf);
      return { st: 200, buf: Buffer.from('') };
    },
  };
  return {
    jun,
    kura,
    store,
    ban: () => m.has('ban.json') && JSON.parse(m.get('ban.json').toString('utf8')),
  };
}
const deps = { headOf: () => HEAD, waitPub: async () => 0 };
const dasu = (w, o = {}) =>
  B.dasuOku(w.store, { ...X, o: { to: 'prod', ...o }, head: HEAD, kura: kuraOf(w.kura) }, deps);
const RIREKI = { set: X.id, state: 'shadow', head: HEAD, at: AT, by: 'dasu' };
const OFF = {
  v: 3,
  state: 'off',
  set: X.id,
  metaSha: 'm',
  head: 'nogit',
  at: AT,
  rireki: [RIREKI, { ...RIREKI, state: 'off' }],
};
const modosu = (w) =>
  B.modosu(
    { to: 'test', set: X.id },
    {
      ...deps,
      store: w.store,
      kura: kuraOf(w.kura),
      runAt: () => RUN,
      loadSet: async () => ({ meta: X.meta, metaSha: 'm', bufs: {} }),
      checkSet: () => ({ code: {}, files: {} }),
      git: () => Buffer.from(''),
      now: () => NOW,
    }
  );

describe('ban を 書く 口は 先に kou を 入れる', () => {
  for (const [name, f, ban] of [
    ['dasu', dasu, null],
    ['modosu', modosu, OFF],
  ]) {
    it(`${name}：kou→読み戻し→ban の 読み直し→書く・at と run は ban の 字`, async () => {
      const w = sekai({ ban });
      await f(w);
      const b = w.ban();
      expect(b.state).toBe('shadow');
      expect(w.kura.kou).toEqual([{ afure: 0, set: X.id, at: b.at, run: TAG }]);
      const i = w.jun.indexOf(`POST ${T_KOU}`);
      expect(w.jun.slice(i, i + 4)).toEqual([
        `POST ${T_KOU}`,
        `GET ${T_KOU}`,
        'yomu ban.json',
        'kaku ban',
      ]);
    });
    it(`${name}：kou が 入らない／読み戻せない＝ban は 前の まま`, async () => {
      const ireDame = (k) => (kouNo(k) ? res(500, '') : undefined);
      const modosenai = (k) =>
        k.method === 'GET' && k.table === T_KOU && k.w.kou.length ? res(500, '') : undefined;
      for (const hen of [ireDame, modosenai]) {
        const w = sekai({ ban, hen });
        await expect(f(w)).rejects.toThrow(/500/);
        expect(w.jun).not.toContain('kaku ban');
        expect(w.ban()).toEqual(ban || false);
      }
    });
  }
  it('modosu：送り口が 無い＝kou も ban も 書かない', async () => {
    const w = sekai({
      ban: OFF,
      hen: (k) => (k.table === 'rpc/dk_jusho_kage_ireru' ? res(404, '') : undefined),
    });
    await expect(modosu(w)).rejects.toThrow(/送り口/);
    expect([w.kura.kou, w.ban()]).toEqual([[], OFF]);
  });
  // K1d：期限の 消しが 決めた 通りで なければ 裏を 出さない
  const yomenai = ['読めない', { hen: (k) => (/mihari/.test(k.table) ? res(403, '') : undefined) }];
  for (const [name, x] of [...MIHARI_DAME.map(([n, mihari]) => [n, { mihari }]), yomenai])
    it(`modosu：期限の 消しが ${name}＝kou も ban も 書かない`, async () => {
      const w = sekai({ ban: OFF, ...x });
      await expect(modosu(w)).rejects.toThrow(/期限の 消し/);
      expect([w.kura.kou, w.ban()]).toEqual([[], OFF]);
    });
  it('2回目の 公開（off の 後）＝at の 違う 行が もう 1つ', async () => {
    const w = sekai({ ban: OFF, kou: [{ set: X.id, at: AT, run: TAG, afure: 0 }] });
    await dasu(w);
    expect(w.kura.kou.map((k) => k.at)).toEqual([AT, w.ban().at]);
  });
});

describe('dasu「もう この 一式が 出て いる」', () => {
  const ima = (state) => ({
    ...OFF,
    state,
    rireki: [{ ...RIREKI, state, by: state === 'on' ? 'tsukau' : 'dasu' }],
  });
  it('shadow・今の (set,at,run) の kou が 在る＝書かずに 0', async () => {
    const w = sekai({ ban: ima('shadow'), kou: [{ set: X.id, at: AT, run: TAG, afure: 0 }] });
    await dasu(w);
    expect(w.jun).not.toContain('kaku ban');
    expect(w.kura.kou.length).toBe(1);
  });
  it('shadow・kou が 無い（K1c-1 の 前の 公開）／run が 違う＝止め「kesu → dasu」', async () => {
    for (const kou of [[], [{ set: X.id, at: AT, run: 'f'.repeat(64), afure: 0 }]])
      await expect(dasu(sekai({ ban: ima('shadow'), kou }))).rejects.toThrow(/kesu → dasu/);
  });
  it('on は kou を 見ない・--stop-after meta は 数の 倉庫に 触らない', async () => {
    for (const [ban, o] of [
      [ima('on'), {}],
      [null, { 'stop-after': 'meta' }],
    ]) {
      const w = sekai({ ban });
      await dasu(w, o);
      expect(w.kura.yobi).toEqual([]);
      expect(w.jun).not.toContain('kaku ban');
    }
  });
});

describe('字で 見る 所', () => {
  const SRC = fs
    .readFileSync(path.join(__dirname, '../../scripts/jusho-ban.mjs'), 'utf8')
    .replace(/\r/g, '');
  const naka = (a) => SRC.slice(SRC.indexOf(a), SRC.indexOf('\n}\n', SRC.indexOf(a)));
  it('dasu：門（kageMon）は 置き場に 触る 前・外すのは stop-after meta だけ', () => {
    const d = naka('async function dasu(o)');
    const i = d.indexOf("if (o['stop-after'] !== 'meta') await kageMon(");
    expect(i).toBeGreaterThan(0);
    expect(d.indexOf('new Store(')).toBeGreaterThan(i);
    expect(d.indexOf('probe(')).toBeGreaterThan(i);
  });
  it('kesu は 数の 倉庫を 見ない（倉庫が 落ちて いても 消せる）', () => {
    const k = SRC.slice(
      SRC.indexOf('export function kesuPlan'),
      SRC.indexOf('async function loadSet(')
    );
    expect(k).toContain('async function kesuBody');
    expect(k).not.toMatch(/kura|kou|kage/i);
  });
  it('Sentry を 読む 所も その 鍵も 残って いない', () => {
    expect(SRC).not.toMatch(/sentry/i);
  });
  it('客の 鍵は 送り口だけ・倉庫の 鍵は 送り口に 使わない', async () => {
    const w = kuraNise();
    const kura = kuraOf(w);
    const f = kura.fetch;
    const tsukatta = [];
    kura.fetch = (u, i) => {
      tsukatta.push([u.includes('/rpc/dk_jusho_kage_ireru'), i.headers.apikey]);
      return f(u, i);
    };
    await B.kageMon(kura, NOW);
    expect(tsukatta).toEqual([
      [false, KAGI],
      [false, KAGI],
      [false, KAGI], // 期限の 消しの 様子（K1d）
      [true, ANON],
    ]);
  });
});
