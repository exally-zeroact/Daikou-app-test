// ★P2b：裏の 比べの 数を 読む 命令 kazu と、止める 線・見る 線の 試験★ 2026-12-25
//   定め＝C:/Users/zeroa/reports/daikome_shadow_p2b1_yomu_v6_2026-12-25.md・p2b2_sen_v6
//   正解＝手で 書いた 行と 手で 数えた 答え。終わりの 番号は 子プロセスの 本当の 番号で 見る
//   K1c-1（12-25）：行は 倉庫の 表の 形（daikome.dk_jusho_kage）。倉庫の 読み書きは jusho-ban-k1c.test.js
//   わざと壊す（P2b の 時）：jusho-ban.mjs を 1行ずつ 49通り 壊し 49通り とも 赤（線の 台数・時刻の 端・足し方・終わりの 番号 など）
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath, pathToFileURL } from 'url';
import * as B from '../../scripts/jusho-ban.mjs';
import { runOfShow } from '../../scripts/jusho-run.mjs';
import { KAGI } from '../lib/kura-nise.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const H = 3600 * 1000;
const AT = '2026-12-20T00:30:00.000Z';
const at = (h) => new Date(Date.parse(AT) + h * H);
const RUN = runOfShow((p) => fs.readFileSync(path.join(REPO, p), 'utf8').replace(/\r/g, ''));
const TAG = B.runTag(RUN);
const META = { v: 3, files: {}, run: RUN };
const SET = B.setIdOf(META);
const Q = { id: SET, at: AT, run: TAG };

// 端末の 番号は 16桁（短い 名から 作る）
const D = (s) => Buffer.from(s).toString('hex').padStart(16, '0');
const gyou = (msg, os, dev, over = {}) => ({
  set: SET,
  at: AT,
  run: TAG,
  dev: D(dev),
  msg,
  why: '',
  os,
  n: null,
  throw: null,
  diff: null,
  town: null,
  hajime: '2026-12-20T01:00:00+00:00',
  ...over,
});
const start = (os, dev, over) => gyou('start', os, dev, over);
const sum = (os, dev, n, town, diff, thr = 0) =>
  gyou('sum', os, dev, { n, town, diff, throw: thr });
const why = (os, dev, w, over = {}) => gyou('why', os, dev, { why: w, ...over });
const OLD = { run: 'f'.repeat(64) };
const YOI = [
  start('ios', 'i1'),
  start('ios', 'i2'),
  start('android', 'a1'),
  start('android', 'a2'),
  sum('ios', 'i1', 20, 19, 1),
  sum('ios', 'i2', 20, 19, 0),
  sum('android', 'a1', 20, 19, 1),
  sum('android', 'a2', 20, 19, 0),
];
const count = (rows) => B.countDevices(rows, Q);
const miru = (rows, h, over = {}) =>
  B.miruSen(count(rows), { at: AT, now: at(h), runSame: true, afure: 0, ...over });

describe('P2b-1 数え方', () => {
  it('1台の 数＝その 行の 数（大きい 方を 持つのは 倉庫）', () => {
    const c = count([start('ios', 'i1'), sum('ios', 'i1', 200, 180, 20, 1)]);
    expect(B.kazuHyou(c).ios).toEqual({
      hajimeta: 1,
      sum: 1,
      n: 200,
      town: 180,
      diff: 20,
      throw: 1,
      why: {},
    });
    expect([B.summaryOf(c).diff, B.summaryOf(c).throw]).toEqual([20, 1]);
  });
  it('2台は 足す・why は 端末ごとに 1・other も 数える', () => {
    const h = B.kazuHyou(
      count([
        sum('ios', 'i1', 60, 50, 6),
        sum('ios', 'i2', 20, 10, 3),
        why('ios', 'i1', 'sha'),
        why('ios', 'i1', 'sha'),
        why('ios', 'i2', 'sha'),
        why('other', 'p1', 'killed'),
      ])
    );
    expect([h.ios.n, h.ios.town, h.ios.diff, h.ios.sum]).toEqual([80, 60, 9, 2]);
    expect(h.ios.why).toEqual({ sha: 2 });
    expect(h.other.why).toEqual({ killed: 1 });
  });
  it('run だけ 違う 端末は 版違い・後で 始めたら 外れる', () => {
    const c = count([why('ios', 'v1', 'run', OLD), why('ios', 'v2', 'throw', OLD)]);
    expect(B.hanChigai(c)).toBe(2);
    expect([B.tomeSen(c), c.katachi]).toEqual([[], 0]);
    expect(B.hanChigai(count([why('ios', 'v1', 'run', OLD), start('ios', 'v1')]))).toBe(0);
  });
  const S1 = sum('ios', 'i1', 20, 19, 1);
  for (const [name, r] of [
    ['null', null],
    ['他の set', { ...S1, set: '0'.repeat(16) }],
    ['他の at', { ...S1, at: '2026-12-01T00:00:00.000Z' }],
    ['run 無し', { ...S1, run: null }],
    ['dev が 16桁で ない', { ...S1, dev: 'x' }],
    ['知らない os', { ...S1, os: 'win' }],
    ['知らない msg', { ...S1, msg: 'x' }],
    ['why が 空', why('ios', 'i1', '')],
    ['始めた 時刻が 読めない', start('ios', 'i1', { hajime: null })],
    ['n 0', { ...S1, n: 0, town: 0, diff: 0 }],
    ['n が 字', { ...S1, n: '20' }],
    ['town 無し', { ...S1, town: null }],
    ['diff が n より 多い', { ...S1, diff: 21 }],
    ['throw が 負', { ...S1, throw: -1 }],
  ])
    it(`形の 違う 行は 数えず 在った 事だけ 覚える：${name}`, () => {
      const c = count([r, S1]);
      expect(c.katachi).toBe(1);
      expect(B.kazuHyou(c).ios).toMatchObject({ hajimeta: 1, sum: 1, n: 20, why: {} });
    });
  it('どの 公開か：kesu の 後も 一番 後の shadow・--at で 前の 公開・無ければ 止め', () => {
    const r = (state, a, set = SET) => ({ set, state, at: a, head: 'h' });
    const ban = {
      rireki: [r('shadow', 'A', 'mae'), r('off', 'B'), r('shadow', 'C'), r('off', 'D')],
    };
    expect(B.shadowRow(ban).at).toBe('C');
    expect(B.shadowRow(ban, 'A').set).toBe('mae');
    expect(() => B.shadowRow(ban, 'B')).toThrow(B.Mon);
    expect(() => B.shadowRow({ rireki: [r('off', 'B')] })).toThrow(B.Mon);
  });
  it('引数：本番も 通す・--at は kazu だけ・時刻 無しの --at は 止め', () => {
    expect(B.parseArgs(['kazu', '--to', 'prod', '--at', AT]).at).toBe(AT);
    expect(() => B.parseArgs(['kazu'])).toThrow(B.Mon);
    expect(() => B.parseArgs(['kazu', '--to', 'test', '--at'])).toThrow(B.Mon);
    expect(() => B.parseArgs(['miru', '--to', 'test', '--at', AT])).toThrow(B.Mon);
  });
});

describe('P2b-2 止める 線', () => {
  const t = (...rows) => B.tomeSen(count([...YOI, ...rows])).length;
  it('throw は 1台で（sum でも why でも）', () => {
    expect(t()).toBe(0);
    expect(t(why('ios', 'i1', 'throw'))).toBe(1);
    expect(t(sum('ios', 'i1', 60, 50, 1, 1))).toBe(1);
  });
  for (const w of ['killed', 'sha', 'hdr', 'kaku', 'inflate'])
    it(`${w} は 2台で（同じ 端末の 2行は 1台・os を またいで 数える）`, () => {
      expect(t(why('ios', 'i1', w), why('ios', 'i1', w))).toBe(0);
      expect(t(why('ios', 'i1', w), why('android', 'a1', w))).toBe(1);
      expect(t(why('ios', 'i1', w), why('other', 'p1', w))).toBe(1);
    });
  it('pointer・range は 何台でも 止めない＝見る', () => {
    const rows = [...YOI, why('ios', 'i1', 'range'), why('ios', 'i2', 'range')];
    expect(B.tomeSen(count(rows))).toEqual([]);
    expect(miru(rows, 25)).toEqual(['ア range 2台']);
  });
});

describe('P2b-2 見る 線', () => {
  const na = (rows, h, over) => miru(rows, h, over).map((x) => x[0]);
  it('全部 線の 下＝何も 無い', () => {
    expect(na(YOI, 71)).toEqual([]);
  });
  it('ア 線の 1つ 下', () => {
    for (const w of ['killed', 'sha', 'hdr', 'kaku', 'inflate', 'pointer'])
      expect(na([...YOI, why('ios', 'i1', w)], 25)).toEqual(['ア']);
  });
  it('イ sum が 在って town 0', () => {
    expect(na([...YOI, sum('ios', 'i3', 20, 0, 0)], 25)).toEqual(['イ']);
  });
  it('ウ 始めて 72時間（行の 時刻から・時差の 字が 無ければ UTC）', () => {
    const f = (timestamp, h) => na([...YOI, start('ios', 'i3', { hajime: timestamp })], h);
    expect(f('2026-12-20T00:30:00+00:00', 71.99)).toEqual([]);
    expect(f('2026-12-20T00:30:00+00:00', 72)).toEqual(['ウ']);
    expect(f('2026-12-20T00:30:00', 71.99)).toEqual([]);
    expect(f('2026-12-20T00:30:00', 72)).toEqual(['ウ']);
  });
  it('エ 24時間 たって 片方の OS が 0台', () => {
    const rows = YOI.filter((r) => r.os === 'android');
    expect(na(rows, 23.99)).toEqual([]);
    expect(miru(rows, 24)).toEqual(['エ 24時間 たって ios が 0台']);
    expect(na([], 24)).toEqual(['エ', 'エ']);
  });
  it('オ 版違いが 始めた 台数以上', () => {
    const v = (n) => Array.from({ length: n }, (_, i) => why('ios', `v${i}`, 'run', OLD));
    expect(na([...YOI, ...v(3)], 25)).toEqual([]);
    expect(na([...YOI, ...v(4)], 25)).toEqual(['オ']);
  });
  it('カ 頭の run が 違う・キ 入り切らず 断った 数', () => {
    expect(na(YOI, 25, { runSame: false })).toEqual(['カ']);
    expect(na(YOI, 25, { afure: 1 })).toEqual(['キ']);
  });
});

// ---------- 命令を 子プロセスで 本当に 走らせる（外は 全部 偽＝jusho-kazu-nise.mjs）----------
const NISE = pathToFileURL(path.join(REPO, 'tests/fixtures/jusho-kazu-nise.mjs')).href;
function hashiru(rows, over = {}) {
  const { h = 30, args = [], off, kou, kouNashi, banHen, furui = [], ...w } = over;
  // 本当の 時計で 走る＝at を 今から h時間 前に 置き 行も 合わせる
  const a = new Date(Date.now() - h * H).toISOString();
  const ts = new Date(Date.now() - (h - 0.5) * H).toISOString();
  const row = (state, x) => ({ set: SET, state, head: 'a'.repeat(40), at: x });
  const last = off ? new Date().toISOString() : a;
  // A2c：前の 公開（h＝何時間 前・rows・kou: null＝受け付ける 公開が もう 無い・rirekiNashi＝履歴に 無い・rirekiSet＝履歴では 別の 一式）
  const F = furui.map((f) => ({
    set: SET,
    run: TAG,
    state: 'shadow',
    ...f,
    at: new Date(Date.now() - f.h * H).toISOString(),
  }));
  const mae = F.filter((f) => !f.rirekiNashi).map((f) => ({
    ...row(f.state, f.at),
    set: f.rirekiSet || f.set,
  }));
  const nise = {
    ban: (banHen || ((b) => b))({
      v: 4,
      state: off ? 'off' : 'shadow',
      set: SET,
      metaSha: 'm',
      head: 'a'.repeat(40),
      at: last,
      rireki: [...mae, row('shadow', a), ...(off ? [row('off', last)] : [])],
    }),
    sets: B.metaBytes(META).toString('utf8'),
    rows: [
      ...rows.map((r) => ({ ...r, at: a, hajime: r.hajime && ts })),
      ...F.flatMap((f) => f.rows.map((r) => ({ run: f.run, ...r, set: f.set, at: f.at }))),
    ],
    kou: [
      ...[{ set: SET, at: a, run: TAG, afure: 0, ...kou }].slice(kouNashi ? 1 : 0),
      ...F.filter((f) => f.kou !== null).map(({ set, at, run }) => ({ set, at, run, afure: 0 })),
    ],
    ...w,
  };
  const p = spawnSync(
    process.execPath,
    [
      '--import',
      NISE,
      'scripts/jusho-ban.mjs',
      'kazu',
      '--to',
      'test',
      ...args.map((x) => (x === 'KONO-AT' ? a : x)),
    ],
    { cwd: REPO, encoding: 'utf8', input: JSON.stringify(nise) }
  );
  if (p.error) throw p.error; // 子が 起きて いない
  const all = p.stdout + p.stderr;
  expect(all).not.toContain(KAGI);
  expect(all).not.toContain('naka-no-ji'); // 倉庫の 返しの 本文
  return { st: p.status, all, at: a, furui: F.map((f) => f.at) };
}
describe('P2b-2 終わりの 番号（子プロセス）', () => {
  const V = (n) => Array.from({ length: n }, (_, i) => why('ios', `v${i}`, 'run', OLD));
  const JUU = Array.from({ length: 10 }, (_, i) => {
    const os = i % 2 ? 'ios' : 'android';
    return [start(os, `d${i}`), sum(os, `d${i}`, 20, 19, 1)];
  }).flat();
  const ANDROID = YOI.filter((r) => r.os === 'android');
  const K1 = why('ios', 'i1', 'killed');
  const TH = [why('ios', '00', 'throw')]; // 並びの 先頭に 来る 番号
  const SEN = Array.from({ length: 1000 }, (_, i) => start('ios', `d${i}`));
  const SEN1 = [...SEN, start('ios', 'e')];
  const LAST = [why('ios', 'zzzz', 'throw')]; // 並びの 最後に 来る 番号
  const cases = [
    ['全部の 線の 下', YOI, {}, 0, /今は 何も 無い（始めた 4台）/],
    ['23時間・ios 0台', ANDROID, { h: 23 }, 0, /始めた 2台・24時間 まで/],
    ['25時間・ios 0台', ANDROID, { h: 25 }, 5, /エ .*ios/],
    ['良い sum の 後の throw', [...YOI, why('ios', 'i1', 'throw')], {}, 4, /止める: throw 1台/],
    ['killed 1台', [...YOI, K1], {}, 5, /ア killed 1台/],
    ['killed 2台', [...YOI, K1, why('ios', 'i2', 'killed')], {}, 4, /止める: killed 2台/],
    ['town 0', [...YOI, start('ios', 'i3'), sum('ios', 'i3', 20, 0, 0)], {}, 5, /イ /],
    ['始めた1・版違い10', [start('ios', 'i1'), ...V(10)], { h: 3 }, 5, /オ 版違い 10台/],
    ['始めた10・版違い1', [...JUU, ...V(1)], {}, 0, /版違い 1台/],
    ['頭の run が 替わる', JUU, { headKawatta: true }, 5, /カ /],
    ['断った 数 1', YOI, { kou: { afure: 1 } }, 5, /キ 入り切らず 断った 数 1/],
    ['kesu の 後も 読める（数が 残る＝5・K1c-3）', YOI, { off: true }, 5, /"ban":"off"/],
    ['倉庫 403', YOI, { kageSt: 403 }, 3, /dk_jusho_kage 403/],
    ['kou 無し', YOI, { kouNashi: true }, 3, /kou.*無い/],
    ['kou の run が 違う', YOI, { kou: OLD }, 3, /kou/],
    ['形の 違う 行', [...YOI, start('win', 'w1')], {}, 3, /形の 違う 行が 1行/],
    ['頭が 読めない', YOI, { gitDame: true }, 3, /git ga dame/],
    ['kou 無しでも 止める 線は 先', TH, { kouNashi: true }, 4, /止める/],
    ['形の 違う 行でも 止める 線は 先', [...TH, start('win', 'w1')], {}, 4, /止める/],
    ['頭が 読めなくても 止める 線は 先', TH, { gitDame: true }, 4, /止める/],
    ['1001行 目の throw', [...SEN, ...LAST], {}, 4, /止める: throw 1台/],
    ['2頁目が 500', SEN1, { kageSt: 500, kageOff: 1000 }, 3, /500/],
    [
      '2頁目が 500 でも 止める 線は 先',
      [...TH, ...SEN],
      { kageSt: 500, kageOff: 1000 },
      4,
      /止める/,
    ],
    ['壊れた sets（素の SyntaxError）', YOI, { sets: '{' }, 3, /SyntaxError/],
    ['素の TypeError', YOI, { karaHenji: true }, 3, /TypeError/],
    ['sets 無し', YOI, { sets: null }, 3, /sets/],
    [
      'sets の 中身が 別の 一式',
      YOI,
      { sets: B.metaBytes({ ...META, v: 4 }).toString('utf8') },
      3,
      /SETID/,
    ],
    ['鍵 無し', YOI, { noKey: true }, 3, /鍵の 紙が 無い/],
    ['start に 時刻 無し', [start('ios', 'i1', { hajime: null })], {}, 3, /形の 違う/],
    ['無い --at', YOI, { args: ['--at', '2026-01-01T00:00:00.000Z'] }, 3, /rireki/],
  ];
  for (const [name, rows, over, want, re] of cases)
    it(`${name}→${want}`, () => {
      const r = hashiru(rows, over);
      expect(r.all).toMatch(re);
      expect(r.st).toBe(want);
    }, 30000);
});

// ---------- K1c-2：客に 出す 件を 始める 材料の 1行（定め＝reports/daikome_shadow_k1c2_v5_2026-12-25.md）----------
const NANA = 7 * 24;
const ZAI = [
  start('ios', 'i1'),
  start('android', 'a1'),
  sum('ios', 'i1', 60, 30, 5),
  sum('android', 'a1', 60, 30, 5),
];
describe('K1c-2 材料の 判じ', () => {
  const BAN = { state: 'shadow', set: SET, at: AT };
  const z = (rows, over = {}, h = NANA) =>
    B.zairyou(count(rows), {
      ban: BAN,
      set: SET,
      at: AT,
      now: at(h),
      runSame: true,
      afure: 0,
      ...over,
    });
  const HAKO = (n) => `60回・町 30回 比べた 箱が ${n}つ（2つ 要る）`;
  it('全部 揃った＝足りない 物 0', () => {
    expect(z(ZAI)).toEqual([]);
  });
  for (const [name, ban] of [
    ['off', { ...BAN, state: 'off' }],
    ['on', { ...BAN, state: 'on' }],
    ['別の set', { ...BAN, set: '0'.repeat(16) }],
    ['別の at', { ...BAN, at: '2026-12-21T00:30:00.000Z' }],
  ])
    it(`今の 公開で ない：${name}`, () => {
      expect(z(ZAI, { ban })).toEqual(['今 出て いる 裏の 公開で ない']);
    });
  it('7日の 前後・時刻が 読めない', () => {
    expect(z(ZAI, {}, NANA - 0.001)).toEqual(['7日 たって いない']);
    expect(z(ZAI, {}, NANA + 1)).toEqual([]);
    expect(z(ZAI, { now: new Date(NaN) })).toEqual(['7日 たって いない']);
  });
  it('箱の 数：n 59・町 29・other・1つだけ・同じ 番号の 2行は 数えない', () => {
    const I1 = sum('ios', 'i1', 60, 30, 5);
    expect(z([I1, sum('ios', 'i2', 60, 30, 5)])).toEqual([]);
    for (const r of [
      sum('ios', 'i2', 59, 30, 5),
      sum('ios', 'i2', 60, 29, 5),
      sum('other', 'p1', 60, 30, 5),
      sum('android', 'i1', 60, 30, 5),
      { ...sum('ios', 'i2', 60, 30, 5), ...OLD },
      start('ios', 'i2'),
    ])
      expect(z([I1, r])).toEqual([HAKO(1)]);
    expect(z([])).toEqual([HAKO(0)]);
  });
  it('throw の 在る 箱は 数えず 異常にも 出る', () => {
    expect(z([ZAI[2], sum('android', 'a1', 60, 30, 5, 1)])).toEqual([
      HAKO(1),
      '異常の 線が 立って いる',
    ]);
  });
  it('異常・町 0（other も）・版・断った 数を 1つずつ', () => {
    expect(z([...ZAI, why('ios', 'i1', 'throw')])).toEqual(['異常の 線が 立って いる']);
    for (const os of ['ios', 'android', 'other'])
      expect(z([...ZAI, sum(os, 'x3', 20, 0, 0)])).toEqual(['町が 1回も 出ない 箱が 在る']);
    for (const runSame of [false, undefined])
      expect(z(ZAI, { runSame })).toEqual(['配って いる 版が 一式と 違う']);
    for (const afure of [1, undefined]) expect(z(ZAI, { afure })).toEqual(['断った 数が 在る']);
  });
  it('見る 線の ア・ウ・エ・オは 妨げに しない', () => {
    const v = ['v1', 'v2', 'v3'].map((d) => why('ios', d, 'run', OLD));
    const rows = [
      sum('ios', 'i1', 60, 30, 5),
      sum('ios', 'i2', 60, 30, 5),
      start('ios', 'i3'),
      why('ios', 'i1', 'killed'),
      ...v,
    ];
    expect(miru(rows, NANA).map((x) => x[0])).toEqual(['ア', 'ウ', 'エ', 'オ']);
    expect(z(rows)).toEqual([]);
  });
  it('足りない 物は 全部 並べる', () => {
    const over = { ban: { ...BAN, state: 'off' }, runSame: false, afure: 2 };
    expect(z([sum('ios', 'i1', 20, 0, 0, 1)], over, 1)).toHaveLength(7);
  });
});
describe('K1c-2 材料の 1行（子プロセス・終わりの 番号は 変わらない）', () => {
  const N7 = { h: NANA + 1 };
  const YOME = '材料 まだ：読めない';
  // 後から 出し直した 裏が 今の 公開
  const ATO = '2099-01-01T00:00:00.000Z';
  const dashi = (b) => ({
    ...b,
    at: ATO,
    rireki: [...b.rireki, { ...b.rireki[0], at: ATO }],
  });
  const cases = [
    ['揃った', ZAI, N7, 0, '材料 揃った'],
    ['揃った（見る 線 ア は 在る）', [...ZAI, why('ios', 'i1', 'killed')], N7, 5, '材料 揃った'],
    ['6日', ZAI, { h: NANA - 24 }, 0, '材料 まだ：7日 たって いない'],
    ['kesu の 後', ZAI, { ...N7, off: true }, 5, '材料 まだ：今 出て いる 裏の 公開で ない'],
    [
      '--at の 古い 公開',
      ZAI,
      { ...N7, banHen: dashi, args: ['--at', 'KONO-AT'] },
      0,
      '材料 まだ：今 出て いる 裏の 公開で ない',
    ],
    ['頭の run', ZAI, { ...N7, headKawatta: true }, 5, '材料 まだ：配って いる 版が 一式と 違う'],
    ['断った 数', ZAI, { ...N7, kou: { afure: 1 } }, 5, '材料 まだ：断った 数が 在る'],
    ['止める 線', [...ZAI, why('ios', 'i1', 'throw')], N7, 4, '材料 まだ：異常の 線が 立って いる'],
    ['行が 読めない', ZAI, { ...N7, kageSt: 403 }, 3, YOME],
    ['行の 返しが 壊れた', ZAI, { ...N7, karaHenji: true }, 3, YOME],
    ['形の 違う 行', [...ZAI, start('win', 'w1')], N7, 3, YOME],
    ['kou 無し', ZAI, { ...N7, kouNashi: true }, 3, YOME],
    ['頭が 読めない', ZAI, { ...N7, gitDame: true }, 3, YOME],
    [
      '頭が 読めない＋止める 線',
      [...ZAI, why('ios', 'i1', 'throw')],
      { ...N7, gitDame: true },
      4,
      YOME,
    ],
  ];
  for (const [name, rows, over, want, ji] of cases)
    it(`${name}→${want}`, () => {
      const r = hashiru(rows, over);
      const g = r.all.split(/\r?\n/);
      const zai = g.filter((x) => x.startsWith('材料'));
      expect(zai).toEqual([ji]);
      const han = g.findIndex((x) => x.startsWith('判定'));
      expect(han >= 0).toBe(want !== 3);
      if (han >= 0) expect(g.indexOf(ji)).toBeLessThan(han);
      expect(r.st).toBe(want);
    }, 30000);
});

// A2a N4b（2027-01-01・定め＝reports/daikome_kengai_A2a_v11_2027-01-01.md T10）
describe('20 より 少ない 数は どの 線にも 効かない・出す 合計だけに 入る', () => {
  const kekka = (rows, h) => {
    const c = count(rows);
    let mon = null;
    try {
      B.deviceGate(B.summaryOf(c));
    } catch (e) {
      mon = e.message;
    }
    const q = { ban: { state: 'shadow', set: SET, at: AT }, set: SET, at: AT, now: at(h) };
    return {
      miru: miru(rows, h),
      tome: B.tomeSen(c),
      zai: B.zairyou(c, { ...q, runSame: true, afure: 0 }),
      mon,
      summary: B.summaryOf(c),
      hajimeta: B.hajimeta(c),
      han: B.hanChigai(c),
    };
  };
  const IOS = YOI.filter((r) => r.os === 'ios');
  for (const [n, town] of [
    [5, 5],
    [19, 19],
    [1, 0],
  ])
    it(`n=${n} town=${town} → 数が 無い 時と 同じ`, () => {
      const s = sum('ios', 'i9', n, town, 0);
      for (const h of [25, 73, 24 * 8]) {
        // ウ・門（始めたのに 数が 来ない）
        const a = [...YOI, start('ios', 'i9')];
        expect(kekka([...a, s], h)).toEqual(kekka(a, h));
        // エ（android が 0台）＝小さい 数だけでは 来た 事に ならない
        const b = [...IOS, sum('android', 'a9', n, town, 0)];
        expect(kekka(b, h)).toEqual(kekka(IOS, h));
        // イ・材料
        expect(kekka([...YOI, s], h)).toEqual(kekka(YOI, h));
      }
      expect(miru([...YOI, start('ios', 'i9'), s], 73).join()).toMatch(/ウ .*1台/);
      // 出す 合計には 入る
      const k = B.kazuHyou(count([...YOI, s])).ios;
      expect([k.hajimeta, k.sum, k.n, k.town]).toEqual([2, 3, 40 + n, 38 + town]);
    });
  it('n=20 town=0 → 今まで 通り イ と 材料に 立つ', () => {
    const r = kekka([...YOI, sum('ios', 'i9', 20, 0, 0)], 25);
    expect(r.miru).toEqual(['イ 比べが 1回も 出来て いない 端末 1台']);
    expect(r.zai).toContain('町が 1回も 出ない 箱が 在る');
  });
  it('n=1 でも 投げて いれば 止める 線', () => {
    expect(kekka([...YOI, sum('ios', 'i9', 1, 0, 0, 1)], 25).tome).toEqual(['throw 1台']);
  });
});

// A2c（2027-01-01・定め＝reports/daikome_kengai_A2c_v1_2027-01-01.md K7）
describe('前の 公開に 後から 届いた 止める 線も 見る（子プロセス）', () => {
  const SET2 = '0123456789abcdef';
  const RUN2 = 'e'.repeat(64);
  // 行の run は 公開の 物（hashiru が 入れる）
  const g = (...rows) => rows.map(({ run: _, ...r }) => r);
  const KORO = g(why('ios', 'f1', 'killed'), why('android', 'f2', 'killed'));
  const NAGE = g(why('ios', 'f1', 'throw'));
  const SEN = g(...Array.from({ length: 1001 }, (_, i) => start('ios', `d${i}`)));
  const WARU = g({ ...start('ios', 'f3'), os: 'naisho-no-ji' });
  const P2 = { kageSt: 500, kageOff: 1000 }; // 2頁目だけ 500＝1000行を 越える 公開だけ 読めない
  const TOME = [...YOI, why('ios', 'i1', 'throw')];
  // want＝[終わりの 番号, 前の 公開の 字（F0＝1つ目の at…）]
  const cases = [
    ['killed 2台', YOI, { furui: [{ h: 50, rows: KORO }] }, 5, ['F0: killed 2台']],
    ['throw 1台', YOI, { furui: [{ h: 50, rows: NAGE }] }, 5, ['F0: throw 1台']],
    [
      '線 2本',
      YOI,
      { furui: [{ h: 50, rows: [...KORO, ...NAGE] }] },
      5,
      ['F0: throw 1台／killed 2台'],
    ],
    ['killed 1台＝線の 下', YOI, { furui: [{ h: 50, rows: KORO.slice(1) }] }, 0, []],
    [
      '2つの 公開で 1台ずつの killed は 足さない',
      YOI,
      { furui: [60, 50].map((h, i) => ({ h, rows: [KORO[i]] })) },
      0,
      [],
    ],
    [
      '別の 一式・別の run＝その 公開の run で 数える',
      YOI,
      { furui: [{ h: 50, rows: KORO, set: SET2, run: RUN2 }] },
      5,
      ['F0: killed 2台'],
    ],
    [
      'run の 違う 行は 数えない',
      YOI,
      { furui: [{ h: 50, rows: NAGE.map((r) => ({ ...r, run: RUN2 })) }] },
      0,
      [],
    ],
    ['今の 行も 止め＝4', TOME, { furui: [{ h: 50, rows: KORO }] }, 4, ['F0: killed 2台']],
    [
      '今の 行が 見る＝5の まま',
      [...YOI, why('ios', 'i1', 'killed')],
      { furui: [{ h: 50, rows: KORO }] },
      5,
      ['F0: killed 2台'],
    ],
    [
      '今の 行が 読めない＝3・前の 線は 出る',
      YOI,
      { kouNashi: true, furui: [{ h: 50, rows: KORO }] },
      3,
      ['F0: killed 2台'],
    ],
    [
      '前が 読めない（2頁目 500）',
      YOI,
      { ...P2, furui: [{ h: 50, rows: SEN }] },
      3,
      ['F0: 読めない'],
    ],
    ['前に 形の 違う 行', YOI, { furui: [{ h: 50, rows: WARU }] }, 3, ['F0: 読めない']],
    [
      '前の kou の run が 無い',
      YOI,
      { furui: [{ h: 50, rows: [], run: null }] },
      3,
      ['F0: 読めない'],
    ],
    [
      '前が 読めなくても 今の 行の 止めは 先',
      TOME,
      { ...P2, furui: [{ h: 50, rows: SEN }] },
      4,
      ['F0: 読めない'],
    ],
    [
      '読めた 所までの 線は 出して 3',
      YOI,
      { furui: [{ h: 50, rows: [...WARU, ...NAGE] }] },
      3,
      ['F0: throw 1台', 'F0: 読めない'],
    ],
    ['kou が もう 無い＝線 無し', YOI, { furui: [{ h: 50, rows: KORO, kou: null }] }, 0, []],
    [
      '履歴に 無い kou は 見ない',
      YOI,
      { furui: [{ h: 50, rows: KORO, rirekiNashi: true }] },
      0,
      [],
    ],
    [
      '時刻だけ 同じ 別の 一式の kou は 見ない',
      YOI,
      { furui: [{ h: 50, rows: KORO, rirekiSet: SET2 }] },
      0,
      [],
    ],
    [
      '今の 行が 履歴に 2つ＝前に 数えない',
      TOME,
      { furui: [], banHen: (b) => ({ ...b, rireki: [...b.rireki, ...b.rireki] }) },
      4,
      [],
    ],
    ['shadow で ない 行は 見ない', YOI, { furui: [{ h: 50, rows: KORO, state: 'off' }] }, 0, []],
    [
      '--at は 前を 読まない',
      YOI,
      { args: ['--at', 'KONO-AT'], furui: [{ h: 50, rows: [...WARU, ...KORO] }] },
      0,
      [],
    ],
    [
      'kesu の 後も 前の 公開を 見る',
      YOI,
      { off: true, furui: [{ h: 50, rows: KORO }] },
      5,
      ['F0: killed 2台'],
    ],
    [
      '前が 2つ＝両方 出る',
      YOI,
      {
        furui: [
          { h: 60, rows: NAGE },
          { h: 50, rows: KORO },
        ],
      },
      5,
      ['F0: throw 1台', 'F1: killed 2台'],
    ],
    [
      '前が 3つ・真ん中が 読めない＝後も 読んで 3',
      YOI,
      {
        furui: [
          { h: 70, rows: NAGE },
          { h: 60, rows: WARU },
          { h: 50, rows: KORO },
        ],
      },
      3,
      ['F0: throw 1台', 'F1: 読めない', 'F2: killed 2台'],
    ],
    [
      '20 より 少ない 数（small）だけ＝効かない',
      YOI,
      { furui: [{ h: 50, rows: g(sum('ios', 'f1', 5, 0, 0)) }] },
      0,
      [],
    ],
    [
      'small でも 投げて いれば 線',
      YOI,
      { furui: [{ h: 50, rows: g(sum('ios', 'f1', 5, 0, 0, 1)) }] },
      5,
      ['F0: throw 1台'],
    ],
  ];
  for (const [name, rows, over, want, ji] of cases)
    it(`${name}→${want}`, () => {
      const r = hashiru(rows, over);
      const mae = r.all.split(/\r?\n/).filter((x) => x.startsWith('前の 公開 '));
      expect(mae).toEqual(ji.map((x) => `前の 公開 ${x.replace(/^F(\d)/, (_, i) => r.furui[i])}`));
      expect(r.st).toBe(want);
      // 端末の 番号・行の 中身は 出さない
      expect(r.all).not.toContain('naisho-no-ji');
      for (const f of over.furui.flatMap((x) => x.rows)) expect(r.all).not.toContain(f.dev);
    }, 30000);
  it('前の 公開が 良い 時・無い 時は 同じ 字と 番号', () => {
    const kesu = (r) => r.all.replace(/20\d\d-[-\d:.TZ]+/g, 'T');
    const nashi = hashiru(YOI);
    const yoi = hashiru(YOI, { furui: [{ h: 50, rows: g(...YOI) }] });
    expect([kesu(yoi), yoi.st]).toEqual([kesu(nashi), nashi.st]);
    expect([nashi.st, nashi.all.includes('前の 公開')]).toEqual([0, false]);
  });
});
