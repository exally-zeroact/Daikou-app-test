// ★P3：裏だけ だった 一式を 出し直せる（客に 出した 一式の 上には まだ 出せない）★ 2026-12-25
//   定め＝C:/Users/zeroa/reports/daikome_shadow_p3_saikoukai_v2_2026-12-25.md。倉庫は 偽・期待は 手で 書いた
//   わざと壊す（12-25）：jusho-ban.mjs を 11通り 壊し 11通り とも 赤（on の 行を 見ない・--kasane 無しで 通す・2回目の 読みに 渡さない など）
import { describe, it, expect } from 'vitest';
import * as B from '../../scripts/jusho-ban.mjs';
import { kuraNise, kuraOf } from '../lib/kura-nise.mjs';

const HEAD = 'b'.repeat(40);
const isshiki = (ji) => {
  const bufs = {};
  for (const n of B.NAMES) bufs[n] = Buffer.from(n === 'g3.json' ? `{"x":"${ji}"}` : n);
  const files = Object.fromEntries(B.NAMES.map((n) => [n, B.sha256(bufs[n])]));
  const meta = { v: 3, files, run: { io: ji } };
  return { bufs, meta, mb: B.metaBytes(meta), id: B.setIdOf(meta) };
};
const X = isshiki('a');
const Y = isshiki('b');

// 偽の 倉庫：名→中身。upsert false は 在れば 断る（本物と 同じ）
function souko(over = {}) {
  const m = new Map();
  const kura = kuraNise();
  const s = {
    m,
    kura,
    banPuts: 0,
    get: async (n) => (m.has(n) ? { st: 200, buf: m.get(n) } : { st: 404, buf: Buffer.from('') }),
    getFresh: async (n) => s.get(n),
    list: async (p) => {
      const names = [...m.keys()].filter((k) => k.startsWith(`${p}/`));
      return names.map((k) => ({ name: k.slice(p.length + 1), metadata: { size: 1 } }));
    },
    put: async (n, buf, { upsert }) => {
      if (m.has(n) && !upsert) return { st: 409, buf: Buffer.from('Duplicate') };
      if (n === 'ban.json') s.banPuts++;
      m.set(n, buf);
      return { st: 200, buf: Buffer.from('') };
    },
    ...over,
  };
  return s;
}
const ban = (s) => JSON.parse(s.m.get('ban.json').toString('utf8'));
const deps = { headOf: () => HEAD, waitPub: async () => 0 };
const dasu = (s, k, kasane, to = 'prod') =>
  B.dasuOku(s, { ...k, o: { to, kasane }, head: HEAD, kura: kuraOf(s.kura) }, deps);
const kesu = (s, to = 'prod') =>
  B.kesu({ to }, { store: s, sleep: async () => {}, waitPub: async () => 0, log: () => {} });

describe('P3 要件1 secondPub', () => {
  const A = 'a'.repeat(16);
  const C = 'c'.repeat(16);
  const b = (states, set = A) => ({
    set,
    state: states.at(-1),
    rireki: states.map((state) => ({ set, state })),
  });
  // [ban, 出す 番号, kasane, to, 通るか]
  const hyou = [
    ['ban 無し', null, C, false, 'prod', true],
    ['同じ 番号・on の 行 在り', b(['shadow', 'on', 'off']), A, false, 'prod', true],
    ['裏だけ・kasane 無し・prod', b(['shadow', 'off']), C, false, 'prod', false],
    ['裏だけ・kasane 無し・test', b(['shadow', 'off']), C, false, 'test', false],
    ['裏だけ・kasane・prod', b(['shadow', 'off']), C, true, 'prod', true],
    ['裏の まま・kasane・prod', b(['shadow']), C, true, 'prod', true],
    ['on の 行 在り・kasane・prod', b(['shadow', 'on', 'off']), C, true, 'prod', false],
    ['on の 行 在り・kasane・test', b(['shadow', 'on', 'off']), C, true, 'test', true],
    ['on の 行 在り・kasane 無し・test', b(['on', 'off']), C, false, 'test', false],
    [
      '履歴に 無いが 今の ban が on',
      { set: A, state: 'on', rireki: [{ set: A, state: 'shadow' }] },
      C,
      true,
      'prod',
      false,
    ],
  ];
  for (const [name, x, id, kasane, to, ok] of hyou)
    it(`${name}＝${ok ? '通す' : '断る'}`, () => {
      const f = () => B.secondPub(x, id, kasane, to);
      if (ok) expect(f).not.toThrow();
      else expect(f).toThrow(B.Mon);
    });
  it('出し直しの 字＝前→今・出し直しで なければ null', () => {
    expect(B.secondPub(b(['shadow']), C, true, 'prod')).toBe(`出し直し ${A}→${C}`);
    expect(B.secondPub(b(['shadow']), A, true, 'prod')).toBe(null);
  });
});

describe('P3 要件3 ban が 無く 札だけ 残る', () => {
  const nokoru = async (...ks) => {
    const s = souko();
    for (const k of ks) s.m.set(`sets/${k.id}.json`, k.mb);
    return s;
  };
  for (const to of ['test', 'prod'])
    for (const [name, ks] of [
      ['別の 1つ', [X]],
      ['別と 今', [X, Y]],
    ]) {
      it(`${to}・${name}：--kasane＝裏を 書く・残りは 消さない`, async () => {
        const s = await nokoru(...ks);
        await dasu(s, Y, true, to);
        expect([ban(s).state, ban(s).set, s.banPuts]).toEqual(['shadow', Y.id, 1]);
        expect(s.m.has(`sets/${X.id}.json`)).toBe(true);
      });
      it(`${to}・${name}：--kasane 無し＝断る・0 書き`, async () => {
        const s = await nokoru(...ks);
        const n = s.m.size;
        await expect(dasu(s, Y, false, to)).rejects.toThrow(/sets/);
        expect([s.banPuts, s.m.size]).toEqual([0, n]);
      });
    }
  it('今 出す 一式だけ 残る＝--kasane 無しで 通る（今まで 通り）', async () => {
    const s = await nokoru(Y);
    await dasu(s, Y, false);
    expect(ban(s).set).toBe(Y.id);
  });
});

describe('P3 通し', () => {
  it('A shadow→off→B→off→B 出し直し→A の 上書き。on に なった 後は 別の 一式を 断る', async () => {
    const s = souko();
    await dasu(s, X, false);
    await kesu(s);
    await expect(dasu(s, Y, false)).rejects.toThrow(/--kasane/);
    await dasu(s, Y, true);
    await kesu(s);
    await dasu(s, Y, true);
    expect(ban(s).rireki.map((r) => [r.set === X.id ? 'A' : 'B', r.state].join())).toEqual([
      'A,shadow',
      'A,off',
      'B,shadow',
      'B,off',
      'B,shadow',
    ]);
    await dasu(s, X, true); // 裏の まま の 上書き（要件5）
    expect([ban(s).state, ban(s).set]).toEqual(['shadow', X.id]);
    const on = B.nextBan(ban(s), { state: 'on', set: X.id, metaSha: 'm', head: HEAD, at: 't' });
    s.m.set('ban.json', Buffer.from(JSON.stringify(on)));
    await kesu(s);
    const mae = s.banPuts;
    await expect(dasu(s, Y, true)).rejects.toThrow(/OLD/);
    expect(s.banPuts).toBe(mae);
  });
  it('ban 無し・残り 在り：書く 前に 他の 席が ban を 書いたら 断る', async () => {
    const s = souko();
    s.m.set(`sets/${X.id}.json`, X.mb);
    let n = 0;
    s.getFresh = async (k) => {
      if (n++)
        s.m.set(
          'ban.json',
          Buffer.from(JSON.stringify(B.nextBan(null, { set: X.id, state: 'off' })))
        );
      return s.get(k);
    };
    await expect(dasu(s, Y, true)).rejects.toThrow(/途中で 変わった/);
    expect(s.banPuts).toBe(0);
  });
});
