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
  const { h = 30, args = [], off, kou, kouNashi, ...w } = over;
  // 本当の 時計で 走る＝at を 今から h時間 前に 置き 行も 合わせる
  const a = new Date(Date.now() - h * H).toISOString();
  const ts = new Date(Date.now() - (h - 0.5) * H).toISOString();
  const row = (state, x) => ({ set: SET, state, head: 'a'.repeat(40), at: x });
  const last = off ? new Date().toISOString() : a;
  const nise = {
    ban: {
      v: 3,
      state: off ? 'off' : 'shadow',
      set: SET,
      metaSha: 'm',
      head: 'a'.repeat(40),
      at: last,
      rireki: off ? [row('shadow', a), row('off', last)] : [row('shadow', a)],
    },
    sets: B.metaBytes(META).toString('utf8'),
    rows: rows.map((r) => ({ ...r, at: a, hajime: r.hajime && ts })),
    kou: [{ set: SET, at: a, run: TAG, afure: 0, ...kou }].slice(kouNashi ? 1 : 0),
    ...w,
  };
  const p = spawnSync(
    process.execPath,
    ['--import', NISE, 'scripts/jusho-ban.mjs', 'kazu', '--to', 'test', ...args],
    { cwd: REPO, encoding: 'utf8', input: JSON.stringify(nise) }
  );
  if (p.error) throw p.error; // 子が 起きて いない
  const all = p.stdout + p.stderr;
  expect(all).not.toContain(KAGI);
  expect(all).not.toContain('naka-no-ji'); // 倉庫の 返しの 本文
  return { st: p.status, all };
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
    ['kesu の 後も 読める', YOI, { off: true }, 0, /"ban":"off"/],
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
