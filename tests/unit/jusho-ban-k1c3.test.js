// ★K1c-3：裏の 比べの 終わりの 知らせ（kazu）と 掃除（souji）★ 2026-12-25
//   定め＝C:/Users/zeroa/reports/daikome_shadow_k1c3_v2_2026-12-25.md。倉庫は 偽（tests/lib/kura-nise.mjs）・期待は 手で 書いた
//   わざと壊す＝C:/Users/zeroa/reports/daikome_k1c3_kowasu.mjs
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath, pathToFileURL } from 'url';
import * as B from '../../scripts/jusho-ban.mjs';
import { runOfShow } from '../../scripts/jusho-run.mjs';
import { KAGI, kuraNise, kuraOf, res } from '../lib/kura-nise.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const H = 3600 * 1000;
const NOW = new Date('2026-12-25T00:00:00.000Z');
const mae = (h, now = NOW) => new Date(now.getTime() - h * H).toISOString(); // 今から h時間 前
const yomu = (p) => fs.readFileSync(path.join(REPO, p), 'utf8').replace(/\r/g, '');
const RUN = runOfShow(yomu);
const META = { v: 3, files: {}, run: RUN };
const SET = B.setIdOf(META);
const S2 = '2'.repeat(16);
const kou = (at, set = SET) => ({ set, at, run: B.runTag(RUN), afure: 0 });
const banOf = (state, at, set = SET, over = {}) => ({
  v: 4,
  state,
  set,
  metaSha: 'm',
  head: 'a'.repeat(40),
  at,
  rireki: [{ set: SET, state: 'shadow', head: 'a'.repeat(40), at: mae(48) }],
  ...over,
});
const J = (x) => (typeof x === 'string' ? x : JSON.stringify(x));

// ---------- kazu（同じ プロセス・外は 偽）----------
async function kazu(ban, { kous = [], rows = [], banSt = 200, hen } = {}) {
  const w = kuraNise({ kou: kous, rows, hen });
  const log = [];
  const f = async (url, init = {}) => {
    const u = String(url);
    if (u.includes('/rest/v1/')) return w.fetch(u, init);
    if ((init.method || 'GET') !== 'GET') throw new Error('GET で ない');
    if (u.includes('/ban.json')) {
      if (banSt === 'net') throw new TypeError('fetch failed');
      return res(banSt, J(ban));
    }
    if (u.includes(`/sets/${SET}.json`)) return res(200, B.metaBytes(META).toString('utf8'));
    return res(404, '{}');
  };
  const deps = {
    fetch: f,
    keyOf: () => KAGI,
    headOf: () => 'b'.repeat(40),
    runAt: () => RUN,
    now: () => NOW,
    log: (x) => log.push(x),
  };
  let v, e;
  try {
    v = await B.kazu({ cmd: 'kazu', to: 'test' }, deps);
  } catch (x) {
    e = x;
  }
  expect(w.yobi.every((y) => y.method === 'GET')).toBe(true);
  return { v, e, log, shirase: log.filter((x) => /^(知らせ| {2})/.test(x)) };
}
const A48 = mae(48);
const D30 = 30 * 24;
const TH = {
  set: SET,
  at: A48,
  run: B.runTag(RUN),
  dev: '0'.repeat(16),
  msg: 'why',
  why: 'throw',
  os: 'ios',
};
// 線の 下に いる（24時間を 越えて 両方の OS が 始めた）
const YOI = ['ios', 'android'].map((os, i) => ({
  ...TH,
  dev: String(i + 1).padStart(16, '0'),
  msg: 'start',
  why: '',
  os,
  hajime: mae(1),
}));
const KIRE = (n) =>
  `知らせ 裏は 切れて いる・数が 残って いる（${n}日）。出し直すなら 消さない・これで 終わりなら 数を 紙へ 残してから souji`;

describe('終わりの 知らせ（kazu）', () => {
  it('裏が 出て いる：30日の 前は 無し・丁度から 出る・残る kou を 並べる・0 は 5 に なる', async () => {
    const f = (h) => kazu(banOf('shadow', A48), { rows: YOI, kous: [kou(A48), kou(mae(h), S2)] });
    const a = await f(D30 - 0.001);
    expect([a.v, a.shirase]).toEqual([0, []]);
    const b = await f(D30);
    expect([b.v, b.shirase]).toEqual([
      5,
      [
        '知らせ 30日 たった＝数を 紙へ 残す → kesu → souji',
        `  ${S2} ${mae(D30)}`,
        `  ${SET} ${A48}`,
      ],
    ]);
    expect(b.log[0]).toBe(b.shirase[0]); // 一番 初め
  });
  it('切った 後：10日＝出し直すなら 消さない・30日＝souji・残り 0＝片付いて いる（0の まま）', async () => {
    const f = (h) => kazu(banOf('off', mae(1)), { rows: YOI, kous: [kou(A48), kou(mae(h), S2)] });
    const a = await f(240);
    expect([a.v, a.shirase[0]]).toEqual([5, KIRE(10)]);
    expect((await f(D30)).shirase[0]).toBe('知らせ 30日 たった＝数を 紙へ 残す → souji');
    const c = await kazu(banOf('off', mae(1)));
    expect(c.shirase).toEqual(['知らせ 数は 片付いて いる']);
    expect(B.shirase([], { jotai: 'off' }, NOW).kiku).toBe(false);
  });
  it('on：今の 公開は 残って 良い・set か at が 違えば 古い 公開', () => {
    const b = { jotai: 'on', ban: { set: SET, at: A48 } };
    expect(B.shirase([kou(A48)], b, NOW)).toEqual({ ji: [], kiku: false });
    for (const k of [kou(mae(72)), kou(A48, S2)]) {
      const s = B.shirase([kou(A48), k], b, NOW);
      expect(s.ji).toEqual([
        `知らせ 裏の 古い 公開が 残って いる（${k.at === A48 ? 2 : 3}日）＝数を 紙へ 残してから souji`,
        `  ${k.set} ${k.at}`,
      ]);
      expect(s.kiku).toBe(true);
    }
  });
  it('止める 線＋切れて いる＋kou 在り＝知らせが 出て 4', async () => {
    const r = await kazu(banOf('off', mae(1)), { kous: [kou(A48)], rows: [TH] });
    expect([r.v, r.shirase[0]]).toEqual([4, KIRE(2)]);
  });
  it('最後の 裏の kou が 無い＋古い kou＝知らせが 出てから 3', async () => {
    const r = await kazu(banOf('off', mae(1)), { kous: [kou(mae(240), S2)] });
    expect(r.shirase[0]).toBe(KIRE(10));
    expect(r.e).toBeInstanceOf(B.Mon);
    expect(r.e.message).toMatch(/kou/);
  });
  const WAKARAN = '知らせ 裏の 状態が 分からない（2日）＝もう1度 kazu';
  const KOWA = '知らせ ban が 壊れて いる・数が 残って いる（2日）＝kesu の 案内に 従う';
  for (const [name, ban, banSt, ji] of [
    ['404', '{}', 404, KIRE(2)],
    ['JSON で ない', '{', 200, KOWA],
    ['知らない v', banOf('shadow', A48, SET, { v: 9 }), 200, KOWA],
    ['on の set が 無い', banOf('on', A48, null), 200, KOWA],
    ['on の at が 数', banOf('on', 5), 200, KOWA],
    ['500', '{}', 500, WAKARAN],
    ['届かない', '{}', 'net', WAKARAN],
  ])
    it(`ban が ${name}＝字を 出してから 投げる`, async () => {
      const r = await kazu(ban, { banSt, kous: [kou(A48)], rows: YOI });
      expect(r.shirase).toEqual([ji, `  ${SET} ${A48}`]);
      expect(r.e).toBeInstanceOf(Error);
    });
  it('kou 0 の 時に 数が 残って いるとは 言わない（壊れた・読めない）', () => {
    const f = (jotai) => B.shirase([], { jotai }, NOW).ji;
    expect(f('koware')).toEqual(['知らせ ban が 壊れて いる＝kesu の 案内に 従う']);
    expect(f('yomenai')).toEqual(['知らせ 裏の 状態が 分からない＝もう1度 kazu']);
  });
  it('at が おかしい kou：日数に 入れない・どの 状態でも 出る', () => {
    const yomenai = kou('x', S2);
    const saki = kou(mae(-0.001), S2);
    for (const k of [yomenai, saki]) {
      const s = B.shirase([kou(A48), k], { jotai: 'shadow' }, NOW);
      expect(s).toEqual({ ji: ['知らせ at が おかしい kou', `  ${S2} ${k.at}`], kiku: true });
      expect(B.shirase([kou(A48), k], { jotai: 'off' }, NOW).ji[0]).toBe(KIRE(2));
    }
    expect(B.shirase([yomenai], { jotai: 'nai' }, NOW).ji[0]).toMatch(/（日数は 分からない）/);
  });
  it('知らせの kou が 読めない＝その 字・中身が 4 なら 4・他は 投げる', async () => {
    const hen = (k) => (k.table === 'dk_jusho_kage_kou' ? res(500, 'naka') : undefined);
    const a = await kazu(banOf('shadow', A48), { rows: [TH], hen });
    expect([a.v, a.log[0]]).toEqual([4, '知らせ 読めない']);
    // 知らせの 1回だけ 読めず 中身は 0 だった 時も 0 と 言わない
    const ichi = (k) => (k.table === 'dk_jusho_kage_kou' && k.n === 0 ? res(500, '') : undefined);
    const b = await kazu(banOf('shadow', A48), { rows: YOI, kous: [kou(A48)], hen: ichi });
    expect(b.log.at(-1)).toMatch(/判定 今は 何も 無い/);
    expect(b.e).toBeInstanceOf(B.Mon);
  });
});

describe('kouZen（全部 読む）', () => {
  const N = (n) => Array.from({ length: n }, (_, i) => kou(mae(i), S2));
  for (const [n, kai] of [
    [0, 1],
    [1000, 1],
    [1001, 2],
  ])
    it(`${n}つ＝${kai}頁で 全部`, async () => {
      const w = kuraNise({ kou: N(n) });
      expect([(await B.kouZen(kuraOf(w))).length, w.yobi.length]).toEqual([n, kai]);
    });
  it('総数と 合わない・行が 空＝止め', async () => {
    for (const body of [[kou(A48)], [null, null]]) {
      const w = kuraNise({ hen: (k) => (k.off ? res(200, [], '*/2') : res(206, body, '0-0/2')) });
      await expect(B.kouZen(kuraOf(w))).rejects.toThrow(B.Mon);
    }
  });
});

// ---------- souji（同じ プロセス）----------
async function souji(ban, kous, { yaru = true, st = 200, rows = [], hen, now, getFresh } = {}) {
  const w = kuraNise({ kou: kous, rows, hen });
  const log = [];
  const store = {
    getFresh: getFresh || (async () => ({ st, buf: Buffer.from(J(ban)) })),
  };
  let v, e;
  try {
    v = await B.souji(
      { cmd: 'souji', to: 'test', yaru },
      { store, kura: kuraOf(w), now: now || (() => NOW), log: (x) => log.push(x) }
    );
  } catch (x) {
    e = x;
  }
  const kesu = w.yobi.filter((y) => y.method !== 'GET');
  expect(kesu.every((y) => y.method === 'DELETE' && y.table === 'dk_jusho_kage_kou')).toBe(true);
  return { v, e, log, kesu: kesu.length, kou: w.kou.map((k) => [k.set, k.at]), rows: w.rows };
}
const OFF = banOf('off', mae(1));
describe('掃除（souji）', () => {
  it('切れて いる＝1時間 以上 前を 全部 消して 0・数の 行も 消える・無印は 消さずに 5', async () => {
    const kous = [kou(A48), kou(mae(1), S2)];
    const a = await souji(OFF, kous, { rows: YOI });
    expect([a.v, a.kou, a.rows]).toEqual([0, [], []]);
    expect(a.log).toContain(`消した ${SET} ${A48} 2行`);
    const b = await souji(OFF, kous, { rows: YOI, yaru: false });
    expect([b.v, b.kesu, b.kou.length, b.rows.length]).toEqual([5, 0, 2, 2]);
    expect(b.log).toContain(`消す 物 ${SET} ${A48} 2行`);
  });
  it('kou 0＝0（2度打ち）・ban 無し（404）でも 消える', async () => {
    for (const yaru of [true, false]) expect((await souji(OFF, [], { yaru })).v).toBe(0);
    const r = await souji('{}', [kou(A48)], { st: 404 });
    expect([r.v, r.kou]).toEqual([0, []]);
  });
  it('1時間 たたない 公開（出して いる 途中）は 残って 5', async () => {
    const wakai = kou(mae(0.999), S2);
    for (const yaru of [true, false]) {
      const r = await souji(OFF, [wakai], { yaru });
      expect([r.v, r.kesu, r.kou.length]).toEqual([5, 0, 1]);
    }
    const r = await souji(OFF, [kou(A48), wakai]);
    expect([r.v, r.kou]).toEqual([5, [[S2, wakai.at]]]);
  });
  it('on＝今の 公開だけ 残して 0・同じ set の 古い at も 同じ at の 別 set も 消す', async () => {
    const r = await souji(banOf('on', A48), [kou(A48), kou(mae(72)), kou(A48, S2)]);
    expect([r.v, r.kou]).toEqual([0, [[SET, A48]]]);
    // on に した ばかり（1時間 前より 後）でも 今の 公開は 待ちに 数えない
    const w = mae(0.5);
    expect((await souji(banOf('on', w), [kou(w)])).v).toBe(0);
  });
  it('off の 時は ban と 同じ set・at の 公開も 消す', async () => {
    expect((await souji(banOf('off', A48), [kou(A48)])).kou).toEqual([]);
  });
  it('消すのは その 1つだけ（同じ set・同じ at の 若い 公開を 巻き込まない）', async () => {
    const wakai = mae(0.5);
    const r = await souji(OFF, [kou(A48), kou(wakai), kou(A48, S2), kou(wakai, S2)]);
    expect(r.kou).toEqual([
      [SET, wakai],
      [S2, wakai],
    ]);
  });
  for (const [name, ban, st] of [
    ['裏が 出て いる', banOf('shadow', A48), 200],
    ['JSON で ない', '{', 200],
    ['知らない state', banOf('x', A48), 200],
    ['on の at が 無い', banOf('on', null), 200],
    ['500', '{}', 500],
  ])
    it(`ban が ${name}＝1行も 消さずに 止め`, async () => {
      const r = await souji(ban, [kou(A48)], { st });
      expect(r.e).toBeInstanceOf(B.Mon);
      expect([r.kesu, r.kou.length]).toEqual([0, 1]);
    });
  it('ban に 届かない＝1行も 消さずに 止め', async () => {
    const getFresh = async () => {
      throw new B.Mon('届かない');
    };
    const r = await souji(OFF, [kou(A48)], { getFresh });
    expect([r.e.message, r.kesu]).toEqual(['届かない', 0]);
  });
  it('at が おかしい kou＝消さず・他を 済ませてから 3（無印も 3）・その 番号を 出す', async () => {
    for (const hen of [kou('x', S2), kou(mae(-1), S2)]) {
      const r = await souji(OFF, [hen, kou(A48)]);
      expect([r.v, r.kou]).toEqual([3, [[S2, hen.at]]]);
      expect(r.log.join('\n')).toMatch(new RegExp(`残り ${S2} ${hen.at} at が おかしい`));
      expect((await souji(OFF, [hen], { yaru: false })).v).toBe(3);
    }
  });
  it('消えた と 返ったのに 残って いる＝3', async () => {
    const r = await souji(OFF, [kou(A48)], {
      hen: (k) => (k.method === 'DELETE' ? res(204, '') : undefined),
    });
    expect([r.v, r.kou.length]).toEqual([3, 1]);
  });
  it('消せない（403）＝止め・本文は 出さない', async () => {
    const r = await souji(OFF, [kou(A48)], {
      hen: (k) => (k.method === 'DELETE' ? res(403, 'naka-no-ji') : undefined),
    });
    expect(r.e).toBeInstanceOf(B.Mon);
    expect(r.e.message).toMatch(/403/);
    expect(r.e.message).not.toMatch(/naka/);
  });
  it('走って いる 間：1時間を 越えた 物は 残り（5）・新しく 入った 公開は おかしい と 言わない', async () => {
    let t = 0;
    const ATO = new Date(NOW.getTime() + 0.2 * H);
    const now = () => (t++ ? ATO : NOW);
    const wakai = kou(mae(0.9), S2);
    const hen = (k) => {
      if (k.method === 'DELETE') k.w.kou.push(kou(mae(0.1, ATO), '3'.repeat(16)));
    };
    const r = await souji(OFF, [kou(A48), wakai], { now, hen });
    expect([r.v, r.kou.length]).toEqual([5, 2]);
  });
});

describe('引数', () => {
  it('--yaru は 値を 取らない・前でも 後でも・souji だけ', () => {
    for (const a of [
      ['souji', '--yaru', '--to', 'prod'],
      ['souji', '--to', 'prod', '--yaru'],
    ])
      expect(B.parseArgs(a)).toEqual({ cmd: 'souji', to: 'prod', yaru: true });
    expect(B.parseArgs(['souji', '--to', 'test'])).toEqual({ cmd: 'souji', to: 'test' });
    expect(() => B.parseArgs(['kesu', '--to', 'test', '--yaru'])).toThrow(B.Mon);
  });
  it('souji は 1つだけ 選ぶ 旗・知らない 旗を 断る', () => {
    for (const x of [['--set', SET], ['--at', A48], ['--kasane'], ['--yare', '1']])
      expect(() => B.parseArgs(['souji', '--to', 'test', ...x])).toThrow(B.Mon);
  });
});

// ---------- 命令を 子プロセスで（引数と 終わりの 番号）----------
const NISE = pathToFileURL(path.join(REPO, 'tests/fixtures/jusho-kazu-nise.mjs')).href;
describe('souji の 終わりの 番号（子プロセス）', () => {
  const ima = new Date();
  const furui = kou(mae(48, ima));
  const hen = kou('x', S2);
  for (const [name, state, kous, args, want, nokori] of [
    ['--yaru 前', 'off', [furui], ['--yaru', '--to', 'test'], 0, 0],
    ['--yaru 後', 'off', [furui], ['--to', 'test', '--yaru'], 0, 0],
    ['無印', 'off', [furui], ['--to', 'test'], 5, 1],
    ['おかしい at', 'off', [furui, hen], ['--to', 'test', '--yaru'], 3, 1],
    ['裏が 出て いる', 'shadow', [furui], ['--to', 'test', '--yaru'], 3, 1],
    ['--set を 付けた', 'off', [furui], ['--to', 'test', '--yaru', '--set', SET], 3, 1],
  ])
    it(`${name}→${want}`, () => {
      const W = { souji: true, ban: banOf(state, mae(1, ima)), rows: [], kou: kous };
      const p = spawnSync(
        process.execPath,
        ['--import', NISE, 'scripts/jusho-ban.mjs', 'souji', ...args],
        { cwd: REPO, encoding: 'utf8', input: JSON.stringify(W) }
      );
      expect(p.stdout + p.stderr).not.toContain(KAGI);
      expect(p.status).toBe(want);
      expect(JSON.parse(/NISE (.*)/.exec(p.stdout)[1])).toHaveLength(nokori);
    }, 30000);
});
