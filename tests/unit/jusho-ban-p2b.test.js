// ★P2b：裏の 比べの 数を 読む 命令 kazu と、止める 線・見る 線の 試験★ 2026-12-25
//   定め＝C:/Users/zeroa/reports/daikome_shadow_p2b1_yomu_v6_2026-12-25.md・p2b2_sen_v6
//   正解＝手で 書いた 行と 手で 数えた 答え。終わりの 番号は 子プロセスの 本当の 番号で 見る
//   わざと壊す（12-25）：jusho-ban.mjs を 1行ずつ 49通り 壊し 49通り とも 赤（線の 台数・時刻の 端・足し方・終わりの 番号 など）
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath, pathToFileURL } from 'url';
import * as B from '../../scripts/jusho-ban.mjs';
import { runOfShow } from '../../scripts/jusho-run.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const H = 3600 * 1000;
const AT = '2026-12-20T00:30:00.000Z';
const at = (h) => new Date(Date.parse(AT) + h * H);
const RUN = runOfShow((p) => fs.readFileSync(path.join(REPO, p), 'utf8').replace(/\r/g, ''));
const TAG = B.runTag(RUN);
const META = { v: 3, files: {}, run: RUN };
const SET = B.setIdOf(META);
const Q = { id: SET, at: AT, run: TAG, line: 'test' };

const gyou = (message, os, dev, over = {}) => ({
  timestamp: '2026-12-20T01:00:00+00:00',
  message,
  'jusho.set': SET,
  'jusho.at': AT,
  'jusho.run': TAG,
  'daikome.line': 'test',
  'jusho.os': os,
  'jusho.dev': dev,
  ...over,
});
const start = (os, dev, over) => gyou('jusho-prepare-start', os, dev, over);
const sum = (os, dev, n, town, diff, thr = 0) =>
  gyou('jusho-shadow-sum', os, dev, {
    'jusho.n': String(n),
    'jusho.town': String(town),
    'jusho.diff': String(diff),
    'jusho.throw': String(thr),
  });
const why = (os, dev, w, over = {}) => gyou('jusho-why', os, dev, { 'jusho.why': w, ...over });
const OLD = { 'jusho.run': 'f'.repeat(64) };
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
const g = (outcome, n) => ({ by: { outcome, reason: 'x' }, totals: { 'sum(quantity)': n } });
const count = (rows) => B.countDevices(rows, Q);
const NAI = { n: 0, wake: {} };
const miru = (rows, h, over = {}) =>
  B.miruSen(count(rows), { at: AT, now: at(h), runSame: true, suteta: NAI, ...over });

describe('P2b-1 数え方', () => {
  it('1台が 段 20・60・200 を 送る（再送の 重なりも）＝最大を 1回だけ', () => {
    const c = count([
      start('ios', 'i1'),
      sum('ios', 'i1', 20, 18, 2, 0),
      sum('ios', 'i1', 60, 55, 6, 1),
      sum('ios', 'i1', 60, 55, 6, 1),
      sum('ios', 'i1', 200, 180, 20, 1),
    ]);
    expect(B.kazuHyou(c).ios).toEqual({
      hajimeta: 1,
      sum: 1,
      n: 200,
      town: 180,
      diff: 20,
      throw: 1,
      why: {},
    });
    expect(B.summaryOf(c).diff).toBe(20);
    expect(B.summaryOf(c).throw).toBe(1);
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
  it('他の set・at・線は 版違いにも 入れない／run だけ 違う 端末は 版違い・後で 始めたら 外れる', () => {
    const c = count([
      why('ios', 'x1', 'throw', { 'jusho.set': '0'.repeat(16), ...OLD }),
      why('ios', 'x2', 'throw', { 'jusho.at': '2026-12-01T00:00:00.000Z', ...OLD }),
      why('ios', 'x3', 'throw', { 'daikome.line': 'prod', ...OLD }),
      why('ios', 'v1', 'run', OLD),
      why('ios', 'v2', 'run', OLD),
    ]);
    expect(B.hanChigai(c)).toBe(2);
    expect(B.tomeSen(c)).toEqual([]);
    expect(B.hanChigai(count([why('ios', 'v1', 'run', OLD), start('ios', 'v1')]))).toBe(0);
  });
  it('札の 欠けた why＝止め', () => {
    expect(() => count([why('ios', 'i1', null)])).toThrow(/jusho.why/);
    expect(() => count([why('ios', null, 'sha')])).toThrow(/jusho.dev/);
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
  it('問い合わせの 始め：行は at の 1時間 前・捨てた 数は at の 時の 頭と 48時間 前の 遅い方', () => {
    expect(B.rowsStart(AT)).toBe('2026-12-19T23:30:00.000Z');
    const s = (now) => {
      const q = new URL(B.statsUrl({ org: 'o' }, '45', AT, new Date(now))).searchParams;
      expect([q.getAll('groupBy').join(), q.get('field'), q.get('category')]).toEqual([
        'outcome,reason',
        'sum(quantity)',
        'error',
      ]);
      expect([q.get('project'), q.get('interval'), q.get('end')]).toEqual(['45', '1h', now]);
      return q.get('start');
    };
    expect(s('2026-12-21T23:59:59.000Z')).toBe('2026-12-20T00:00:00.000Z');
    expect(s('2026-12-22T00:00:00.000Z')).toBe('2026-12-20T00:00:00.000Z');
    expect(s('2026-12-22T00:00:01.000Z')).toBe('2026-12-20T00:00:01.000Z');
    expect(B.SENTRY_FIELDS).toContain('timestamp');
  });
  it('捨てられた 数：届いた 分と SDK の 分だけ 除く・知らない 名も 足す・形が 違えば 止め', () => {
    const n = (...groups) => B.sutetaOf({ groups }).n;
    expect(n(g('accepted', 900), g('client_discard', 300))).toBe(0);
    expect(n(g('accepted', 900), g('rate_limited', 1))).toBe(1);
    expect(n(g('shiranai', 1))).toBe(1);
    expect(n(g('filtered', 2), g('invalid', 3))).toBe(5);
    expect(n()).toBe(0);
    for (const j of [null, {}, { groups: [{}] }, { groups: [g('filtered', '3')] }])
      expect(() => B.sutetaOf(j)).toThrow(B.Mon);
  });
  it('project の 番号は 頭の index.html の DSN から', () => {
    expect(B.projectOf(fs.readFileSync(path.join(REPO, 'index.html'), 'utf8'))).toBe(
      '4511406221885440'
    );
    expect(() => B.projectOf('<meta name="sentry-dsn" content="" />')).toThrow(B.Mon);
  });
  it('引数：本番も 通す・--at は kazu だけ・時刻 無しの --at は 止め', () => {
    expect(B.parseArgs(['kazu', '--to', 'prod', '--at', AT]).at).toBe(AT);
    expect(() => B.parseArgs(['kazu'])).toThrow(B.Mon);
    expect(() => B.parseArgs(['kazu', '--to', 'test', '--at'])).toThrow(B.Mon);
    expect(() => B.parseArgs(['miru', '--to', 'test', '--at', AT])).toThrow(B.Mon);
  });
});

describe('P2b-1 要件7 本番の dasu の 前に 数の 口を 見る', () => {
  const run = async (to, st, noToken) => {
    const urls = [];
    await B.dasuKazuGate({
      to,
      id: SET,
      project: '45',
      now: at(0),
      readToken: () => {
        if (noToken) throw new Error('ENOENT');
        return '{"token":"t","org":"o"}';
      },
      fetch: async (u) => {
        const k = u.includes('/stats_v2/') ? 'stats' : 'rows';
        urls.push(k);
        const body = k === 'stats' ? '{"groups":[]}' : '{"data":[]}';
        return { status: st[k] || 200, text: async () => body, headers: { get: () => null } };
      },
    });
    return urls;
  };
  it('両方 200＝通る・片方でも 200以外／鍵 無し＝止め・テストは 見ない', async () => {
    expect(await run('prod', {})).toEqual(['rows', 'stats']);
    await expect(run('prod', { rows: 403 })).rejects.toThrow(/403/);
    await expect(run('prod', { stats: 403 })).rejects.toThrow(/403/);
    await expect(run('prod', {}, true)).rejects.toThrow(B.Mon);
    expect(await run('test', { rows: 500 }, true)).toEqual([]);
  });
  it('dasu の 中で 置き場に 触る 前に 呼ぶ', () => {
    const s = fs.readFileSync(path.join(REPO, 'scripts/jusho-ban.mjs'), 'utf8');
    const d = s.slice(
      s.indexOf('async function dasu(o)'),
      s.indexOf('export async function tsukau')
    );
    expect(d.indexOf('await dasuKazuGate(')).toBeGreaterThan(0);
    expect(d.indexOf('await dasuKazuGate(')).toBeLessThan(d.indexOf('new Store('));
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
    const f = (timestamp, h) => na([...YOI, start('ios', 'i3', { timestamp })], h);
    expect(f('2026-12-20T00:30:00+00:00', 71.99)).toEqual([]);
    expect(f('2026-12-20T00:30:00+00:00', 72)).toEqual(['ウ']);
    expect(f('2026-12-20T00:30:00', 71.99)).toEqual([]);
    expect(f('2026-12-20T00:30:00', 72)).toEqual(['ウ']);
  });
  it('エ 24時間 たって 片方の OS が 0台', () => {
    const rows = YOI.filter((r) => r['jusho.os'] === 'android');
    expect(na(rows, 23.99)).toEqual([]);
    expect(miru(rows, 24)).toEqual(['エ 24時間 たって ios が 0台']);
    expect(na([], 24)).toEqual(['エ', 'エ']);
  });
  it('オ 版違いが 始めた 台数以上', () => {
    const v = (n) => Array.from({ length: n }, (_, i) => why('ios', `v${i}`, 'run', OLD));
    expect(na([...YOI, ...v(3)], 25)).toEqual([]);
    expect(na([...YOI, ...v(4)], 25)).toEqual(['オ']);
  });
  it('カ 頭の run が 違う・キ 捨てられた 数', () => {
    expect(na(YOI, 25, { runSame: false })).toEqual(['カ']);
    expect(na(YOI, 25, { suteta: { n: 1, wake: {} } })).toEqual(['キ']);
  });
});

// ---------- 命令を 子プロセスで 本当に 走らせる（外は 全部 偽＝jusho-kazu-nise.mjs）----------
const NISE = pathToFileURL(path.join(REPO, 'tests/fixtures/jusho-kazu-nise.mjs')).href;
function hashiru(rows, over = {}) {
  const { h = 30, args = [], off, ...w } = over;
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
    rows: rows.map((r) => ({ ...r, 'jusho.at': a, timestamp: r.timestamp && ts })),
    stats: { groups: [g('accepted', 900), g('client_discard', 300)] },
    ...w,
  };
  const p = spawnSync(
    process.execPath,
    ['--import', NISE, 'scripts/jusho-ban.mjs', 'kazu', '--to', 'test', ...args],
    { cwd: REPO, encoding: 'utf8', env: { ...process.env, KAZU_NISE: JSON.stringify(nise) } }
  );
  const all = p.stdout + p.stderr;
  expect(all).not.toContain('himitsu-no-ji');
  return { st: p.status, all };
}
describe('P2b-2 終わりの 番号（子プロセス）', () => {
  const V = (n) => Array.from({ length: n }, (_, i) => why('ios', `v${i}`, 'run', OLD));
  const JUU = Array.from({ length: 10 }, (_, i) => {
    const os = i % 2 ? 'ios' : 'android';
    return [start(os, `d${i}`), sum(os, `d${i}`, 20, 19, 1)];
  }).flat();
  const ANDROID = YOI.filter((r) => r['jusho.os'] === 'android');
  const K1 = why('ios', 'i1', 'killed');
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
    ['捨て 1', YOI, { stats: { groups: [g('rate_limited', 1)] } }, 5, /キ 捨てられた 数 1/],
    ['kesu の 後も 読める', YOI, { off: true }, 0, /"ban":"off"/],
    ['stats 403', YOI, { statsSt: 403 }, 3, /403/],
    ['groups 無し', YOI, { stats: {} }, 3, /groups/],
    ['stats 403 でも 止める 線は 先', [why('ios', 'i1', 'throw')], { statsSt: 403 }, 4, /止める/],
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
    ['鍵 無し', YOI, { noToken: true }, 3, /sentry-token/],
    ['start に 時刻 無し', [start('ios', 'i1', { timestamp: null })], {}, 3, /timestamp/],
    ['無い --at', YOI, { args: ['--at', '2026-01-01T00:00:00.000Z'] }, 3, /rireki/],
  ];
  for (const [name, rows, over, want, re] of cases)
    it(`${name}→${want}`, () => {
      const r = hashiru(rows, over);
      expect(r.all).toMatch(re);
      expect(r.st).toBe(want);
    }, 30000);
});
