// ============================================================
// ★KURABE-KENGAI A2a（2027-01-01）圏外で 数えた 数を 後で 必ず 送る（公開ごとの 記録）★
//   定め＝C:/Users/zeroa/reports/daikome_kengai_A2a_v11_2027-01-01.md（N1〜N5・T3〜T9）。期待は 紙から 手で 書いた
//   端末＝tests/lib/jusho-tanmatsu.js（本物の page と sender・作り物の 倉庫）。見るのは 倉庫に 残った 行
//   T1 の 本物の 画面＝tests/e2e/jusho-tsunagu-j4c.spec.js ④・T2 の 本物の SQL＝tests/db-tameshi/jusho-a2a-kazu.mjs
// ============================================================
'use strict';
const {
  tanmatsu,
  koukai,
  suji22,
  mawasu,
  tagOf,
  RUN1,
  RUN2,
  T,
} = require('../lib/jusho-tanmatsu.js');

const MIN = 60000;
const A = koukai('a', RUN1);
const B = koukai('b', RUN2);
const C = koukai('c', RUN1);
const D = koukai('d', RUN1);
const E = koukai('e', RUN1);
const kOf = (x) => `${x.set}|${x.at}`;
const KAZU = 'jusho-kazu';
const hako = (d, k, v) => void (d.box[k] = JSON.stringify(v));
const yomi = (d, k) => (d.box[k] ? JSON.parse(d.box[k]) : null);
// 1件の 記録（手書き）
const kiroku = (x, o = {}) => ({
  k: kOf(x),
  run: tagOf(x.run),
  dev: x.set[0].repeat(16),
  start: 'sent',
  pend: {},
  seen: null,
  no: 0,
  sum: { n: 5, throw: 0, diff: 1, town: 4, acked: 0 },
  ...o,
});
const naka = (d) => (d.kiroku() || []).map((r) => r.k[0]);

describe('T1 の 筋（作り物の 倉庫）', () => {
  it('圏外で 20押し → 開き直して 2押し → つながる → n=22 town=22・端末 1台・start 1行', async () => {
    const d = tanmatsu();
    await suji22(d);
    expect(d.sums()).toEqual([['a', 22, 22]]);
    expect(d.aru('start').length).toBe(1);
    expect(new Set(d.posts.map((b) => b.p_dev)).size).toBe(1);
    expect(d.posts.every((b) => Object.keys(b).length === 11)).toBe(true);
  });
  it('1押しだけでも 届く（段は 無い）', async () => {
    const d = tanmatsu({ kou: A });
    const a = await d.hiraku();
    a.osu(1);
    await a.yomu(30 * MIN);
    expect(d.sums()).toEqual([['a', 1, 1]]);
  });
});

describe('T3 公開が 替わる', () => {
  it('送れて いない 30 と 新しい 公開の 30 が 両方・自分の run と 端末で 届く', async () => {
    const d = tanmatsu({ kou: A, souko: 'down' });
    const a = await d.hiraku();
    a.osu(30);
    a.tojiru();
    d.kou = B;
    const b = await d.hiraku({ run: RUN2 });
    b.osu(30);
    d.souko = 'ok';
    await b.online();
    expect(d.sums()).toEqual([
      ['a', 30, 30],
      ['b', 30, 30],
    ]);
    const [x, y] = d.aru('sum');
    expect([x.p_run, y.p_run, x.p_at, y.p_at]).toEqual([tagOf(RUN1), tagOf(RUN2), A.at, B.at]);
    expect(x.p_dev).not.toBe(y.p_dev);
    // N2：記録の 在る 古い 公開の 端末番号は 作り直さない
    expect(b.devs).not.toContain(kOf(A));
  });
});

describe('T4 送れて いない 30 → つながった 時に 終わって いる', () => {
  for (const [na, f] of Object.entries({
    off: (d) => void (d.state = 'off'),
    '止めた（killed で 休む）': (d) => hako(d, 'jusho-stop', { k: kOf(A), why: 'killed' }),
    '別の 公開の kesu': (d) => {
      d.kou = C;
      d.state = 'off';
    },
  }))
    it(na, async () => {
      const d = tanmatsu({ kou: A, souko: 'down' });
      const a = await d.hiraku();
      a.osu(30);
      a.tojiru();
      f(d);
      d.souko = 'ok';
      const b = await d.hiraku();
      expect(b.jotai()).toBe('off');
      expect(d.sums()).toEqual([['a', 30, 30]]);
    });
  it('新しい 版の 画面が 古い 公開の まま', async () => {
    const d = tanmatsu({ kou: A, souko: 'down' });
    const a = await d.hiraku();
    a.osu(30);
    a.tojiru();
    d.souko = 'ok';
    const b = await d.hiraku({ run: RUN2 });
    expect(b.jotai()).toBe('off');
    expect(d.sums()).toEqual([['a', 30, 30]]);
    expect(d.aru('sum')[0].p_run).toBe(tagOf(RUN1));
  });
});

describe('T5 版の 違う 画面が 間に 入る', () => {
  it('P2 は 0・端末は 1台', async () => {
    const d = tanmatsu({ kou: A });
    const a = await d.hiraku();
    a.osu(5);
    a.tojiru();
    const b = await d.hiraku({ run: RUN2 });
    b.osu(10);
    b.tojiru();
    const c = await d.hiraku();
    c.osu(3);
    await c.yomu(30 * MIN);
    expect(d.sums()).toEqual([['a', 8, 8]]);
    expect(d.aru('why').map((r) => r.p_why)).toEqual(['run']);
    expect(new Set(d.posts.map((x) => x.p_dev)).size).toBe(1);
  });
});

describe('T6 返事が 消える・待つ 間の 押し', () => {
  it('入ったが 返事が 無い → また 送る → 22 の まま', async () => {
    const d = tanmatsu({ kou: A });
    const a = await d.hiraku();
    d.down = true;
    a.osu(20);
    a.tojiru();
    const b = await d.hiraku();
    b.osu(2);
    d.souko = 'lost'; // start は 開いた 時に 受かって いる
    await b.online();
    d.souko = 'ok';
    await b.yomu(30 * MIN);
    expect(d.sums()).toEqual([['a', 22, 22]]);
    expect(d.posts.filter((x) => x.p_msg === 'sum').length).toBe(2);
    expect(d.kiroku()[0].sum).toMatchObject({ n: 22, acked: 22 });
  });
  it('待つ 間の 1押しは 残る・受かった 数は 送った 時の 数', async () => {
    const d = tanmatsu({ kou: A });
    const a = await d.hiraku();
    a.osu(21);
    d.souko = 'hang';
    await a.yomu(30 * MIN);
    a.osu(1);
    d.matte.shift()();
    await mawasu();
    expect(d.kiroku()[0].sum).toMatchObject({ n: 22, acked: 21 });
    d.souko = 'ok';
    await a.yomu(30 * MIN);
    expect(d.sums()).toEqual([['a', 22, 22]]);
  });
  it('待つ 間に 記録が 消えた → 何も 書かない', async () => {
    const d = tanmatsu({ kou: A });
    const a = await d.hiraku();
    a.osu(3);
    d.souko = 'hang';
    await a.yomu(30 * MIN);
    delete d.box[KAZU];
    d.matte.shift()();
    await mawasu();
    expect(d.box[KAZU]).toBeUndefined();
  });
});

describe('T7 断り と 後で', () => {
  it('後で（届かない・500・429・読めない）50回 → 何も 捨てない', async () => {
    for (const s of ['down', 500, 429]) {
      const d = tanmatsu({ kou: A, souko: s });
      hako(d, KAZU, [kiroku(E), kiroku(D)]);
      const a = await d.hiraku();
      a.osu(1);
      for (let i = 0; i < 50; i++) await a.yomu(30 * MIN);
      expect([s, naka(d)]).toEqual([s, ['e', 'd', 'a']]);
      d.souko = 'ok';
      await a.yomu(30 * MIN);
      expect(d.sums().map((x) => x[0])).toEqual(['e', 'd', 'a']);
    }
  });
  it('断り 3回 → 古い 物は 捨てる・今の 物は 捨てない・一番 古い 断りが 後ろを 止めない', async () => {
    const d = tanmatsu({ kou: A, kotowaru: new Set([E.set, A.set]) });
    hako(d, KAZU, [kiroku(E), kiroku(D)]);
    const a = await d.hiraku();
    expect(d.sums()).toEqual([['d', 5, 4]]);
    a.osu(1);
    await a.yomu(30 * MIN);
    expect(naka(d)).toEqual(['e', 'd', 'a']);
    await a.yomu(30 * MIN);
    expect(naka(d)).toEqual(['d', 'a']);
    for (let i = 0; i < 5; i++) await a.yomu(30 * MIN);
    expect(naka(d)).toEqual(['d', 'a']);
    d.kotowaru.clear();
    await a.yomu(30 * MIN);
    expect(d.sums()).toEqual([
      ['d', 5, 4],
      ['a', 1, 1],
    ]);
  });
  it('送りが 返らない 間に off → すぐ off', async () => {
    const d = tanmatsu({ kou: A });
    const a = await d.hiraku();
    a.osu(3);
    d.souko = 'hang';
    d.state = 'off';
    await a.yomu(30 * MIN);
    expect([a.jotai(), d.matte.length]).toEqual(['off', 1]);
  });
  it('つながった まま 開く → 最初の 読みで 送る。その後は 30分・時計が 戻れば すぐ', async () => {
    const d = tanmatsu({ kou: A });
    const a = await d.hiraku();
    a.osu(3);
    a.tojiru();
    const b = await d.hiraku();
    expect(d.sums()).toEqual([['a', 3, 3]]);
    b.osu(1);
    for (let i = 0; i < 29; i++) await b.yomu();
    expect(d.sums()).toEqual([['a', 3, 3]]);
    await b.yomu();
    expect(d.sums()).toEqual([['a', 4, 4]]);
    b.osu(1);
    await b.yomu(-5 * MIN);
    expect(d.sums()).toEqual([['a', 5, 5]]);
  });
  it('1度に 1本・走って いる 間に 頼まれたら 後で もう 1回', async () => {
    const d = tanmatsu({ kou: A });
    const a = await d.hiraku();
    a.osu(3);
    d.souko = 'hang';
    await a.yomu(30 * MIN);
    a.osu(1);
    await a.online();
    await a.online();
    const s = () => d.posts.filter((x) => x.p_msg === 'sum').map((x) => x.p_n);
    expect(s()).toEqual([3]);
    d.souko = 'ok';
    d.matte.shift()();
    await mawasu();
    expect(s()).toEqual([3, 4]);
  });
  it('pend は 良い 読みの 度に・自分の 前の 試しから 60秒・受かった 物だけ 消える', async () => {
    const d = tanmatsu({ kou: A, souko: 'down' });
    hako(d, KAZU, [kiroku(B, { pend: { killed: true, throw: true } })]);
    const a = await d.hiraku();
    const w = () => d.posts.filter((x) => x.p_msg === 'why').map((x) => x.p_why);
    expect(w()).toEqual(['killed']);
    d.souko = 'ok';
    await a.p.read();
    await mawasu();
    expect(w()).toEqual(['killed', 'throw']); // killed は まだ 60秒 たって いない
    await a.yomu();
    expect(w()).toEqual(['killed', 'throw', 'killed']);
    expect(d.kiroku()[0].pend).toEqual({});
    const r = d.aru('why')[0];
    expect([r.p_set, r.p_at, r.p_run, r.p_dev]).toEqual([B.set, B.at, tagOf(RUN2), 'b'.repeat(16)]);
  });
});

describe('N2 今の 物＋古い 3つ', () => {
  it('5つ目で 一番 古い 物が 出る・pend の 在る 物は 最後', async () => {
    const d = tanmatsu({ kou: A, down: false, souko: 'down' });
    hako(d, KAZU, [kiroku(E, { pend: { throw: true } }), kiroku(D), kiroku(C), kiroku(B)]);
    await d.hiraku();
    expect(naka(d)).toEqual(['e', 'c', 'b', 'a']);
  });
});

describe('T8 前の 形（cnt・dan）からの 引き継ぎ', () => {
  const CNT = 'jusho-shadow-cnt';
  const DAN = 'jusho-shadow-dan';
  const DEV = 'jusho-dev';
  const SENT = 'jusho-sent';
  const DEV_X = 'f'.repeat(16);
  const cnt = (x, n) => ({ k: kOf(x), n, throw: 0, diff: 1, town: n - 1 });
  const aru = (f, o) => {
    const d = tanmatsu({ kou: A, ...o });
    f(d);
    return d;
  };
  const kazu = (d) => d.kiroku()[0].sum;
  it('同じ 公開・同じ 端末 → 数が 移る（段が 出て いても）・前の 鍵は 消える', async () => {
    const d = aru((x) => {
      hako(x, CNT, cnt(A, 25));
      hako(x, DAN, { k: kOf(A), d: 20 });
      hako(x, DEV, { k: kOf(A), d: DEV_X });
      hako(x, SENT, { [`jusho-prepare-start|${kOf(A)}`]: 1 });
    });
    const a = await d.hiraku();
    expect(d.kiroku()[0]).toMatchObject({
      k: kOf(A),
      run: tagOf(RUN1),
      dev: DEV_X,
      start: 'sent',
      sum: { n: 25, throw: 0, diff: 1, town: 24, acked: 0 },
    });
    expect([d.box[CNT], d.box[DAN]]).toEqual([undefined, undefined]);
    a.osu(1);
    await a.yomu(30 * MIN);
    expect(d.sums()).toEqual([['a', 26, 25]]);
    expect(d.aru('start')).toEqual([]);
  });
  it('段が 出て いない → 端末番号が 無くても 移る', async () => {
    const d = aru((x) => hako(x, CNT, cnt(A, 9)));
    await d.hiraku();
    expect(kazu(d).n).toBe(9);
  });
  it('段が 出て いて 端末番号が 別 → 0 から（2重に 数えない）', async () => {
    const d = aru((x) => {
      hako(x, CNT, cnt(A, 25));
      hako(x, DAN, { k: kOf(A), d: 20 });
      hako(x, DEV, { k: kOf(B), d: DEV_X });
    });
    await d.hiraku();
    expect(kazu(d).n).toBe(0);
    expect(d.kiroku()[0].dev).not.toBe(DEV_X);
  });
  it('別の 公開の 数 → 捨てる', async () => {
    const d = aru((x) => {
      hako(x, CNT, cnt(B, 15));
      hako(x, DAN, { k: kOf(B), d: 0 });
    });
    await d.hiraku();
    expect([naka(d), kazu(d).n]).toEqual([['a'], 0]);
    expect([d.box[CNT], d.box[DAN]]).toEqual([undefined, undefined]);
  });
  it('書けない → 前の 鍵は 残る・頁の 中で 数えて 送る', async () => {
    const d = aru((x) => hako(x, CNT, cnt(A, 9)), { kakenai: (k) => k === KAZU });
    const a = await d.hiraku();
    a.osu(2);
    await a.yomu(30 * MIN);
    expect(d.sums()).toEqual([['a', 11, 10]]);
    expect([yomi(d, CNT).n, d.box[KAZU]]).toEqual([9, undefined]);
    // 後で 書けた → 1度だけ 移る
    d.kakenai = null;
    a.osu(1);
    expect([kazu(d).n, d.box[CNT]]).toEqual([12, undefined]);
  });
  it('投げずに 残らない 箱 → 読み戻して 気づく・前の 鍵は 残る', async () => {
    const d = aru((x) => hako(x, CNT, cnt(A, 9)), { kakenai: (k) => k === KAZU && 'damaru' });
    const a = await d.hiraku();
    a.osu(2);
    await a.yomu(30 * MIN);
    expect([d.sums(), yomi(d, CNT).n]).toEqual([[['a', 11, 10]], 9]);
  });
  it('端末番号は 在るが start を 送って いない → start が 出る', async () => {
    const d = aru((x) => {
      hako(x, CNT, cnt(A, 3));
      hako(x, DEV, { k: kOf(A), d: DEV_X });
    });
    await d.hiraku();
    expect(d.aru('start').map((r) => r.p_dev)).toEqual([DEV_X]);
    expect(d.kiroku()[0].start).toBe('sent');
  });
  it('地図の 用意を 始めて いない → start は 出ない・始めて 届かない → 後で 出る', async () => {
    const d = tanmatsu({ kou: A, souko: 'down' });
    const a = await d.hiraku({ trip: true });
    expect([d.posts, d.kiroku()[0].start]).toEqual([[], 'none']);
    a.trip = false;
    await a.yomu();
    await a.junbi();
    expect([d.aru('start').length, d.kiroku()[0].start]).toEqual([0, 'need']);
    a.tojiru();
    // 次は 公開が 替わって いる＝古い 公開の start も 記録から 出る
    d.souko = 'ok';
    d.kou = B;
    await d.hiraku({ run: RUN2, trip: true });
    expect(d.aru('start').map((r) => [r.p_set, r.p_run])).toEqual([[A.set, tagOf(RUN1)]]);
  });
});

describe('T9 箱が 消える・壊れる', () => {
  it('全部 消えた → 新しい 端末番号で 0 から', async () => {
    const d = tanmatsu({ kou: A });
    const a = await d.hiraku();
    a.osu(3);
    a.tojiru();
    d.fuku();
    const b = await d.hiraku();
    b.osu(2);
    await b.yomu(30 * MIN);
    const r = d.aru('sum');
    expect(r.map((x) => x.p_n)).toEqual([2]);
    expect(r[0].p_dev).not.toBe(a.devs.length ? d.posts[0].p_dev : '');
  });
  it('数が 壊れて いる → 数だけ 0 から・start と pend は 残る', async () => {
    const d = tanmatsu({ kou: A, souko: 'down' });
    hako(d, KAZU, [
      kiroku(A, {
        start: 'need',
        pend: { throw: true },
        sum: { n: 'x', throw: 0, diff: 0, town: 0 },
      }),
    ]);
    const a = await d.hiraku({ trip: true });
    a.osu(2);
    expect(d.kiroku()[0]).toMatchObject({
      start: 'need',
      pend: { throw: true },
      sum: { n: 2, acked: 0 },
    });
  });
  it('記録の 字が 壊れて いる → 投げない・数え直す', async () => {
    for (const x of ['{', '5', '[null,{"k":1}]', '{"k":1}']) {
      const d = tanmatsu({ kou: A });
      d.box[KAZU] = x;
      const a = await d.hiraku();
      a.osu(1);
      expect([x, a.jotai(), d.kiroku()[0].sum.n]).toEqual([x, 'shadow', 1]);
    }
  });
});

describe('N4 送りの 返し（sender.okuru）', () => {
  const sRig = (res, o = {}) => {
    const g = {
      DKConfig: o.DK === undefined ? { SB_URL: 'https://souko.example', ANON_KEY: 'ANON' } : o.DK,
      navigator: { userAgent: 'Android', webdriver: !!o.wd },
      setTimeout: () => 1,
      clearTimeout: () => {},
      fetch: o.fetch || (async () => res),
    };
    const posts = [];
    const f = g.fetch;
    g.fetch = (u, opt) => {
      posts.push(JSON.parse(opt.body));
      return f(u, opt);
    };
    const box = {};
    const ls = { getItem: (k) => box[k] || null, setItem: (k, v) => void (box[k] = v) };
    const snd = T.sender({ root: g, ls, now: () => 1e12, rnd16: () => '1'.repeat(16) });
    return { snd, posts, box };
  };
  const js = (v, status = 200) => ({ status, headers: { get: () => null }, json: async () => v });
  const BASE = { set: A.set, at: A.at, run: tagOf(RUN1), dev: 'e'.repeat(16) };
  const W = { 'jusho.why': 'sha' };
  it('200 の true＝true・200 の false＝false・他は 全部 どちらでも ない。send は true か false', async () => {
    const ng = async () => {
      throw new TypeError('net');
    };
    for (const [res, o, kitai] of [
      [js(true), {}, 'OK'],
      [js(false), {}, 'NO'],
      [js(null), {}, 'LATER'],
      [js('false'), {}, 'LATER'],
      [js(true, 500), {}, 'LATER'],
      [js(true, 429), {}, 'LATER'],
      [null, { fetch: ng }, 'LATER'],
      [js(false), { wd: true }, 'LATER'],
      [js(false), { DK: null }, 'LATER'],
    ]) {
      const r = await sRig(res, o).snd.okuru('jusho-why', W, BASE);
      expect(r === true ? 'OK' : r === false ? 'NO' : 'LATER').toBe(kitai);
      expect(await sRig(res, o).snd.send('jusho-why', W, BASE)).toBe(kitai === 'OK');
    }
  });
  it('渡した 端末番号が p_dev に なる・DEV_LS を 書き換えない', async () => {
    const r = sRig(js(true));
    await r.snd.okuru('jusho-why', W, BASE);
    expect([r.posts[0].p_dev, r.box['jusho-dev']]).toEqual(['e'.repeat(16), undefined]);
  });
});
