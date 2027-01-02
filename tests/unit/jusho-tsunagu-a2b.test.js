// ============================================================
// ★KURABE-KENGAI A2b（2027-01-01）落ちた・投げた を 正しい 公開で 必ず 1回 送る★
//   定め＝C:/Users/zeroa/reports/daikome_kengai_A2b_v12_2027-01-01.md（K1・K2・K4・K5・K6）＋ v12_tsukuru_memo.md
//   端末＝tests/lib/jusho-tanmatsu.js（本物の page と sender）。落ちる＝何も 呼ばずに 次の 頁を 開く
//   わざと壊す（01-01）：js を 47通り 壊し 40通り 赤。赤に ならない 7つは 同じ 守りが 別の 行にも 在る（LEFT・sute・見えた 時と 見張り）
//   台数は 本当の 記録の 行を scripts/jusho-ban.mjs の countDevices・tomeSen に 通して 見る
// ============================================================
import { describe, it, expect } from 'vitest';
import { createHash } from 'crypto';
import { createRequire } from 'module';
import * as BAN from '../../scripts/jusho-ban.mjs';

const require = createRequire(import.meta.url);
const { tanmatsu, koukai, mawasu, tagOf, RUN1, RUN2, T } = require('../lib/jusho-tanmatsu.js');

const MIN = 60000;
const HI = 24 * 60 * MIN;
const A = koukai('a', RUN1);
const B = koukai('b', RUN2);
const B1 = koukai('b', RUN1); // 版は 同じで 公開だけ 新しい
const C = koukai('c', RUN1);
const kOf = (x) => `${x.set}|${x.at}`;
const IKI = 'jusho-iki';
const STOP = 'jusho-stop';
const KAZU = 'jusho-kazu';
const DEV = 'jusho-dev';
const hako = (d, k, v) => void (d.box[k] = JSON.stringify(v));
const yomi = (d, k) => (d.box[k] ? JSON.parse(d.box[k]) : null);
const iki = (d) => (yomi(d, IKI) || {}).k || null;
const kiroku = (d, x) => (d.kiroku() || []).find((r) => r.k === kOf(x)) || null;
// 倉庫に 在る 落ちた／投げた の 行［公開, 版, 訳］
const PEND = ['killed', 'throw'];
const rows = (d) => d.aru('why').filter((r) => PEND.includes(r.p_why));
const aru = (d) => rows(d).map((r) => [r.p_set[0], r.p_run === tagOf(RUN1) ? 'R1' : 'R2', r.p_why]);
const okutta = (d, w) => d.posts.filter((p) => p.p_why === w);
const gyou = (d) =>
  [...d.rows.values()].map((r) => ({
    set: r.p_set,
    at: r.p_at,
    run: r.p_run,
    dev: r.p_dev,
    msg: r.p_msg,
    why: r.p_why,
    os: r.p_os,
    n: r.p_n,
    throw: r.p_throw,
    diff: r.p_diff,
    town: r.p_town,
    hajime: '2027-01-01T01:00:00+00:00',
  }));
const kazoe = (x, ...ds) =>
  BAN.countDevices(ds.flatMap(gyou), { id: x.set, at: x.at, run: tagOf(x.run) });
const dai = (c, w) => (c.android.whys.get(w) || new Set()).size;
const sen = (x, ...ds) => BAN.tomeSen(kazoe(x, ...ds));
const nageru = (pg) => {
  pg.p._inner.answer = () => {
    throw new Error('x');
  };
};
// 2台目（端末番号が 1台目と 重ならない）
const betsu = (o) => tanmatsu({ c: 500, ...o });

describe('K2 前の 頁の 印を 見つける', () => {
  it('隠れて 開いた・一式が 在る → 見えた → 落ちた 0・比べて いる', async () => {
    const d = tanmatsu({ kou: A });
    const a = await d.hiraku({ vis: false });
    expect([a.jotai(), iki(d), d.kiroku().length]).toEqual(['off', null, 1]);
    await a.miseru();
    await a.junbi();
    a.osu(1);
    expect([a.jotai(), iki(d), aru(d)]).toEqual(['shadow', kOf(A), []]);
    expect(kiroku(d, A).sum.n).toBe(1);
  });
  it('落ちた 印が 在る・隠れて 開く → 見えた → 前の 公開で 1通・新しい 公開は 比べる', async () => {
    const d = tanmatsu({ kou: A });
    await d.hiraku();
    d.kou = B1;
    const b = await d.hiraku({ vis: false });
    await b.yomu();
    expect([iki(d), aru(d), yomi(d, STOP)]).toEqual([kOf(A), [], null]); // 隠れて いる 間は 触らない
    await b.miseru();
    expect([b.jotai(), iki(d), (yomi(d, STOP) || {}).k]).toEqual(['shadow', kOf(B1), kOf(A)]); // 次の 読みを 待たない
    await b.yomu();
    expect(aru(d)).toEqual([['a', 'R1', 'killed']]);
    expect(okutta(d, 'killed').length).toBe(1);
    expect([b.jotai(), iki(d), yomi(d, STOP)]).toEqual([
      'shadow',
      kOf(B1),
      { k: kOf(A), why: 'killed' },
    ]);
  });
  it('STOP が 今の 公開の 物 → 残す・印は 消す・前の 公開で 1通（覚え2）', async () => {
    const d = tanmatsu({ kou: A });
    await d.hiraku();
    d.kou = B1;
    const b = await d.hiraku({ vis: false });
    hako(d, STOP, { k: kOf(B1), why: 'throw' });
    await b.miseru();
    await b.yomu();
    expect([b.jotai(), iki(d), yomi(d, STOP).k]).toEqual(['off', null, kOf(B1)]);
    expect(aru(d)).toContainEqual(['a', 'R1', 'killed']);
  });
  it('A が 落ちた・前から 開いて いた B が 見える → 印は そのまま・B は しない → 次の 起動で 1通', async () => {
    const d = tanmatsu({ kou: A });
    const b = await d.hiraku();
    b.kakusu();
    await d.hiraku(); // A（落ちる）
    const mae = d.box[IKI];
    d.clock.t += 5 * MIN;
    await b.miseru();
    await b.yomu();
    expect([b.jotai(), d.box[IKI] === mae, aru(d)]).toEqual(['off', true, []]);
    await d.hiraku();
    expect(aru(d)).toEqual([['a', 'R1', 'killed']]);
    expect(okutta(d, 'killed').length).toBe(1);
    expect(iki(d)).toBeNull();
  });
  it('形の 違う 印 → 無い のと 同じ（ずっと 止まらない）', async () => {
    for (const x of ['5', '{"k":5}', '{"k":"x"}', '{']) {
      const d = tanmatsu({ kou: A });
      d.box[IKI] = x;
      const a = await d.hiraku();
      expect([x, a.jotai(), iki(d), aru(d), yomi(d, STOP)]).toEqual([
        x,
        'shadow',
        kOf(A),
        [],
        null,
      ]);
    }
  });
});

describe('窓が 2つ（覚え1・3）', () => {
  // B を 先に 開いて 隠す → A を 開く → B を 見せる
  const futatsu = async () => {
    const d = tanmatsu({ kou: A });
    const b = await d.hiraku();
    b.kakusu();
    const a = await d.hiraku();
    await b.miseru();
    return { d, a, b, pa: a.p._ps.p, pb: b.p._ps.p };
  };
  it('A の 印の 間 B は しない・B を 閉じても A の 印は 残る', async () => {
    const { d, a, b, pa, pb } = await futatsu();
    expect([pa === pb, yomi(d, IKI).p === pa]).toEqual([false, true]);
    expect([a.jotai(), b.jotai()]).toEqual(['shadow', 'off']);
    b.tojiru();
    expect(yomi(d, IKI).p).toBe(pa);
    await a.yomu();
    a.osu(1);
    expect([a.jotai(), kiroku(d, A).sum.n, aru(d)]).toEqual(['shadow', 1, []]);
  });
  it('A が 隠れる → B が 次の 読みで 持つ → A を 閉じても B の 印は 残る', async () => {
    const { d, a, b, pb } = await futatsu();
    a.kakusu();
    await b.yomu();
    expect([b.jotai(), yomi(d, IKI).p]).toEqual(['shadow', pb]);
    a.tojiru();
    expect(yomi(d, IKI).p).toBe(pb);
    b.tojiru();
    await d.hiraku();
    expect([aru(d), yomi(d, STOP)]).toEqual([[], null]);
  });
  it('A が 動いて いる 横で B を 見えて 開く → 落ちた 1台（今日と 同じ）', async () => {
    const d = tanmatsu({ kou: A });
    const a = await d.hiraku();
    const b = await d.hiraku();
    await a.yomu();
    await b.yomu();
    expect([a.jotai(), b.jotai()]).toEqual(['off', 'off']);
    expect([dai(kazoe(A, d), 'killed'), sen(A, d)]).toEqual([1, []]);
  });
  it('印に p が 無い（古い 版の 窓の 印）→ 自分の 物に しない・消さない', async () => {
    const d = tanmatsu({ kou: A });
    const a = await d.hiraku();
    hako(d, IKI, { k: kOf(A) });
    a.osu(1);
    await a.yomu();
    expect(a.jotai()).toBe('off');
    a.tojiru();
    expect(yomi(d, IKI)).toEqual({ k: kOf(A) });
  });
});

describe('K1 印は 比べて いる 間だけ', () => {
  it('新しい 端末 → 一式を 読む・比べる・印は 4つ', async () => {
    const d = tanmatsu({ kou: A });
    const a = await d.hiraku();
    expect(a.jotai()).toBe('shadow');
    expect(yomi(d, IKI)).toEqual({ k: kOf(A), run: tagOf(RUN1), t: d.clock.t, p: a.p._ps.p });
    expect(Object.keys(d.box).sort()).toEqual(
      ['jusho-dev', 'jusho-f-lru', 'jusho-iki', 'jusho-kazu', 'jusho-sent'].sort()
    );
  });
  it('一式を 待つ 間は 印なし → そこで 落ちても 次は 比べる', async () => {
    const d = tanmatsu({ kou: A });
    d.onSets = () => new Promise(() => {});
    d.hiraku();
    await mawasu(60);
    expect(iki(d)).toBeNull();
    d.onSets = null;
    const b = await d.hiraku();
    expect([b.jotai(), aru(d)]).toEqual(['shadow', []]);
  });
  it('圏外で 開き直す → 印を 持つ・押すと 数える', async () => {
    const d = tanmatsu({ kou: A });
    (await d.hiraku()).tojiru();
    d.down = true;
    const b = await d.hiraku();
    b.osu(1);
    expect([b.jotai(), iki(d), kiroku(d, A).sum.n]).toEqual(['shadow', kOf(A), 1]);
  });
  it('73時間 良い 読みが 無い → 中の 見張りで 印が 消える・閉じても 落ちた に ならない', async () => {
    const d = tanmatsu({ kou: A });
    const a = await d.hiraku();
    d.down = true;
    d.clock.t += 73 * 60 * MIN;
    expect(iki(d)).toBe(kOf(A));
    await a.p._inner.tick();
    expect(iki(d)).toBeNull();
    d.down = false;
    await d.hiraku(); // 閉じる 事を 呼ばずに 開き直す
    expect([aru(d), yomi(d, STOP)]).toEqual([[], null]);
  });
  it('版の 違う 画面 → 見張りでも・戻っても 印なし', async () => {
    const d = tanmatsu({ kou: A });
    const a = await d.hiraku({ run: RUN2 });
    expect([a.jotai(), iki(d)]).toEqual(['off', null]);
    a.p.tick();
    expect(iki(d)).toBeNull();
    a.kakusu();
    await a.miseru();
    expect(iki(d)).toBeNull();
    a.p.onPagehide();
    a.p.onPageshow();
    expect(iki(d)).toBeNull();
  });
  it('時計が 11分 戻る → 印が 消える・直る → 持ち直す', async () => {
    const d = tanmatsu({ kou: A });
    const a = await d.hiraku();
    d.down = true;
    await a.yomu(-11 * MIN);
    expect([a.jotai(), iki(d)]).toEqual(['off', null]);
    await a.yomu(11 * MIN);
    expect([a.jotai(), iki(d)]).toEqual(['shadow', kOf(A)]);
  });
  it('印だけ 書けない（投げる・黙って 残らない）・頁の 名が 無い → 比べない・印も 止まりも 残らない', async () => {
    for (const [o, po] of [
      [{ kakenai: (k) => k === IKI }, {}],
      [{ kakenai: (k) => k === IKI && 'damaru' }, {}],
      [{}, { naNashi: true }],
    ]) {
      const d = tanmatsu({ kou: A, ...o });
      const a = await d.hiraku(po);
      await a.yomu();
      a.osu(1);
      expect([a.jotai(), iki(d), yomi(d, STOP), aru(d)]).toEqual(['off', null, null, []]);
      expect(kiroku(d, A).sum.n).toBe(0);
    }
  });
  it('新しい 公開の 一式が 読めない 間 → 印なし', async () => {
    const d = tanmatsu({ kou: A });
    const a = await d.hiraku();
    d.kou = B1;
    d.onSets = () => new Promise(() => {});
    d.clock.t += MIN;
    a.p.tick();
    await mawasu();
    a.p.tick();
    expect(iki(d)).toBeNull();
  });
});

describe('落ちた → 公開も 版も 替わって つながる', () => {
  for (const n of [0, 5])
    for (const kengaiDeHiraku of [false, true])
      for (const off of [false, true])
        it(`n=${n}・圏外で ${kengaiDeHiraku ? '開き直した' : '開き直さない'}・${off ? 'kesu（off）' : '新しい 公開'} → 前の 公開と 版で 1通`, async () => {
          const d = tanmatsu({ kou: A });
          const a = await d.hiraku();
          d.down = true;
          a.osu(n); // 落ちる
          if (kengaiDeHiraku) (await d.hiraku()).tojiru();
          d.down = false;
          d.kou = B;
          if (off) d.state = 'off';
          const b = await d.hiraku({ run: RUN2 });
          await b.yomu();
          expect(aru(d)).toEqual([['a', 'R1', 'killed']]);
          expect([rows(d)[0].p_at, okutta(d, 'killed').length]).toEqual([A.at, 1]);
          expect(okutta(d, 'killed')[0].p_dev).toBe(d.posts[0].p_dev);
          expect(b.jotai()).toBe(off ? 'off' : 'shadow');
        });
});

describe('新しい 版の 画面 R2 が 古い 公開 R1 の まま（countDevices で 見る）', () => {
  const okoru = {
    killed: async () => {},
    throw: async (a) => {
      nageru(a);
      a.osu(1);
      a.tojiru();
    },
  };
  const katachi = {
    そのまま: {},
    'start が まだ': { mae: (d) => void (d.souko = 'down'), ato: (d) => void (d.souko = 'ok') },
    '古い 記録が 先に 在る': {
      ato: (d) => {
        const l = d.kiroku();
        const s = { n: 5, throw: 0, diff: 0, town: 5, acked: 0 };
        const r = { k: kOf(C), run: tagOf(RUN1), dev: 'c'.repeat(16), start: 'need', pend: {} };
        hako(d, KAZU, [{ ...r, seen: null, no: 0, sum: s }, ...l]);
      },
    },
    '最初の 1通が 届かない': {
      ato: (d) => {
        let n = 0;
        d.dame = (b) => PEND.includes(b.p_why) && !n++;
      },
    },
    '次の 日も': { tsugi: true },
  };
  for (const w of PEND)
    for (const [na, f] of Object.entries(katachi))
      it(`${w}・${na}`, async () => {
        const iku = async (d) => {
          if (f.mae) f.mae(d);
          const a = await d.hiraku();
          if (w === 'throw') d.down = true;
          await okoru[w](a);
          d.down = false;
          if (f.ato) f.ato(d);
          const b = await d.hiraku({ run: RUN2 });
          await b.yomu();
          await b.yomu();
          if (f.tsugi) await b.yomu(HI);
          expect(b.jotai()).toBe('off');
          const kai = (na.startsWith('最初') ? 1 : 0) + (f.tsugi ? 1 : 0) + 1;
          expect(okutta(d, w).length).toBe(kai);
          // 落ちた・投げた の 行は 1つも 版違いに 落ちない（版違いの 知らせ run は 今まで 通り 版違い）
          expect(rows(d).every((r) => r.p_run === tagOf(RUN1))).toBe(true);
          return d;
        };
        const x = await iku(tanmatsu({ kou: A }));
        expect(dai(kazoe(A, x), w)).toBe(1);
        expect(sen(A, x)).toEqual(w === 'throw' ? ['throw 1台'] : []);
        const y = await iku(betsu({ kou: A }));
        expect(sen(A, x, y)).toEqual([`${w} 2台`]);
      });
});

describe('K2 途中で また 落ちる・書けない', () => {
  // 落ちた 後の 箱（STOP だけ／記録だけ／両方／両方で 送り済み）に 印が 残って いる
  const nokori = async (f) => {
    const d = tanmatsu({ kou: A });
    await d.hiraku();
    const t = yomi(d, IKI).t;
    f(d, (pend) => {
      const l = d.kiroku();
      Object.assign(l[0], { seen: t, pend });
      hako(d, KAZU, l);
    });
    const b = await d.hiraku();
    await b.yomu();
    await b.yomu();
    return { d, b };
  };
  const stop = (d) => hako(d, STOP, { k: kOf(A), why: 'killed' });
  for (const [na, f] of Object.entries({
    'STOP だけ': (d) => stop(d),
    記録だけ: (d, r) => r({ killed: true }),
    両方: (d, r) => (stop(d), r({ killed: true })),
    '両方・もう 送った': (d, r) => (stop(d), r({})),
  }))
    it(`${na} → 1通・この 公開は しない・印は 消える`, async () => {
      const { d, b } = await nokori(f);
      expect([aru(d), okutta(d, 'killed').length]).toEqual([[['a', 'R1', 'killed']], 1]);
      expect([b.jotai(), iki(d), yomi(d, STOP).k]).toEqual(['off', null, kOf(A)]);
    });
  for (const [na, f] of Object.entries({
    記録が: (k) => k === KAZU,
    'STOP が': (k) => k === STOP,
    全部: () => true,
  }))
    for (const tsugi of [A, B1])
      it(`${na} 書けない・${tsugi === A ? '同じ' : '新しい'} 公開 → 印は 残る・比べない・次の 起動で 1台`, async () => {
        const d = tanmatsu({ kou: A });
        await d.hiraku();
        const mae = d.box[IKI];
        d.kakenai = f;
        d.kou = tsugi;
        const b = await d.hiraku();
        await b.yomu();
        b.osu(1);
        expect([b.jotai(), d.box[IKI]]).toEqual(['off', mae]);
        expect(aru(d)).toEqual([['a', 'R1', 'killed']]); // memory から 送る
        d.kakenai = null;
        const c = await d.hiraku();
        await c.yomu();
        expect([aru(d), c.jotai()]).toEqual([
          [['a', 'R1', 'killed']],
          tsugi === A ? 'off' : 'shadow',
        ]);
        expect([iki(d), yomi(d, STOP).k]).toEqual([tsugi === A ? null : kOf(B1), kOf(A)]);
        expect(dai(kazoe(A, d), 'killed')).toBe(1);
        // 記録が 書けて いれば 同じ 印を 2度 数えない
        if (na.startsWith('STOP')) expect(okutta(d, 'killed').length).toBe(1);
      });
  it('書けなかった 頁は 他の 窓が 片付けた 後も 比べない', async () => {
    const d = tanmatsu({ kou: A });
    await d.hiraku();
    d.kakenai = (k) => k === STOP;
    d.kou = B1;
    const b = await d.hiraku();
    d.kakenai = null;
    (await d.hiraku()).kakusu();
    expect(iki(d)).toBeNull();
    await b.yomu();
    expect([b.jotai(), iki(d)]).toEqual(['off', null]);
  });
  it('記録が 無い・公開が 替わった → 印から 作って 前の 公開と 版で 1通', async () => {
    const d = tanmatsu({ kou: A });
    await d.hiraku();
    delete d.box[KAZU];
    d.kou = B;
    const b = await d.hiraku({ run: RUN2 });
    await b.yomu();
    expect([aru(d), okutta(d, 'killed').length]).toEqual([[['a', 'R1', 'killed']], 1]);
    expect(b.jotai()).toBe('shadow');
  });
  it('記録が 無い・端末番号は 別の 公開の 物 → 作った 記録の 番号 1つで 送り続ける', async () => {
    const d = tanmatsu({ kou: A });
    await d.hiraku();
    delete d.box[KAZU];
    hako(d, DEV, { k: kOf(C), d: 'c'.repeat(16) });
    const b = await d.hiraku();
    expect(kiroku(d, A)).toMatchObject({ run: tagOf(RUN1), sum: { n: 0 } });
    hako(d, DEV, { k: kOf(C), d: 'c'.repeat(16) });
    await b.yomu(HI);
    await b.yomu(HI);
    const devs = new Set(okutta(d, 'killed').map((p) => p.p_dev));
    expect([okutta(d, 'killed').length, devs.size, devs.has('c'.repeat(16))]).toEqual([
      3,
      1,
      false,
    ]);
  });
});

describe('K4 投げた', () => {
  it('圏外の 確かめの 中で 投げる → 新しい 公開と 版で つながる → 前の 公開で 1通', async () => {
    const d = tanmatsu({ kou: A });
    (await d.hiraku()).tojiru();
    d.down = true;
    let kai = 0; // 1＝在り表・2＝タイルの 頭・3＝葉
    const io = {
      sha256: async (u) => {
        if (++kai > 2) throw new Error('x');
        return createHash('sha256').update(u).digest('hex');
      },
    };
    const a = await d.hiraku({ io });
    expect([a.jotai(), yomi(d, STOP), iki(d)]).toEqual(['off', { k: kOf(A), why: 'throw' }, null]);
    expect(kiroku(d, A).pend).toEqual({ throw: true });
    a.tojiru();
    d.down = false;
    d.kou = B;
    const b = await d.hiraku({ run: RUN2 });
    await b.yomu();
    expect([aru(d), okutta(d, 'throw').length]).toEqual([[['a', 'R1', 'throw']], 1]);
    expect([b.jotai(), sen(A, d)]).toEqual(['shadow', ['throw 1台']]);
  });
  it('start の 後で 投げる → 次の 60秒の 読みで 1通・その日は もう 出ない', async () => {
    const d = tanmatsu({ kou: A });
    const a = await d.hiraku();
    expect(d.aru('start').length).toBe(1);
    nageru(a);
    a.osu(1);
    expect(okutta(d, 'throw').length).toBe(0);
    await a.yomu();
    expect(okutta(d, 'throw').length).toBe(1);
    await a.yomu();
    await a.yomu();
    expect([okutta(d, 'throw').length, kiroku(d, A).pend]).toEqual([1, {}]);
  });
  it('その 1通が 届かない → 次の 60秒で また・同じ 端末番号', async () => {
    const d = tanmatsu({ kou: A });
    const a = await d.hiraku();
    nageru(a);
    a.osu(1);
    d.souko = 500;
    await a.yomu();
    expect([okutta(d, 'throw').length, kiroku(d, A).pend]).toEqual([1, { throw: true }]);
    d.souko = 'ok';
    await a.yomu();
    await a.yomu();
    const p = okutta(d, 'throw').map((x) => x.p_dev);
    expect([p.length, p[0] === p[1], kiroku(d, A).pend]).toEqual([2, true, {}]);
  });
});

describe('K6 前の 形の 印 {k}', () => {
  it('記録なし・同じ 公開 → 1台は 線なし・2台で 線・次の 日も しない・新しい 公開は 比べる', async () => {
    const iku = async (d) => {
      hako(d, IKI, { k: kOf(A) });
      hako(d, DEV, { k: kOf(A), d: (d.c ? 'e' : 'f').repeat(16) });
      const a = await d.hiraku();
      expect([a.jotai(), iki(d), yomi(d, STOP)]).toEqual([
        'off',
        null,
        { k: kOf(A), why: 'killed' },
      ]);
      await a.yomu();
      expect(okutta(d, 'killed').length).toBe(1);
      await a.yomu(HI);
      expect([a.jotai(), okutta(d, 'killed').length]).toEqual(['off', 2]);
      return [d, a];
    };
    const [x, a] = await iku(tanmatsu({ kou: A }));
    expect([dai(kazoe(A, x), 'killed'), sen(A, x)]).toEqual([1, []]);
    const [y] = await iku(betsu({ kou: A }));
    expect(sen(A, x, y)).toEqual(['killed 2台']);
    x.kou = B1;
    await a.yomu();
    expect([a.jotai(), iki(x)]).toEqual(['shadow', kOf(B1)]);
  });
  it('記録が 在る → 記録から 1通（新しい 版・新しい 公開でも）', async () => {
    const d = tanmatsu({ kou: A });
    await d.hiraku();
    hako(d, IKI, { k: kOf(A) });
    d.kou = B;
    const b = await d.hiraku({ run: RUN2 });
    await b.yomu();
    expect([aru(d), okutta(d, 'killed').length]).toEqual([[['a', 'R1', 'killed']], 1]);
    expect([kiroku(d, A).seen, b.jotai()]).toEqual([0, 'shadow']);
  });
  it('記録なし・公開が 替わった → 送らない（今日と 同じ）・新しい 公開は 比べる', async () => {
    const d = tanmatsu({ kou: B1 });
    hako(d, IKI, { k: kOf(A) });
    const b = await d.hiraku();
    await b.yomu();
    expect([aru(d), b.jotai(), yomi(d, STOP).k]).toEqual([[], 'shadow', kOf(A)]);
  });
});

describe('本物の 始まり（boot）', () => {
  it('頁ごとに 別の 印の 名が 渡る（覚え1）', () => {
    const g = {
      Business: { jushoIdle: () => ({}), getState: () => ({}) },
      DKConfig: { SB_URL: 'https://souko.example' },
      crypto: globalThis.crypto,
      JushoIo: {},
      caches: {},
      fetch: async () => new Response('x', { status: 404 }),
      navigator: { userAgent: 'Android' },
      localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      setTimeout: () => 1,
      clearTimeout: () => {},
    };
    const na = [0, 1].map(() => {
      T._reset();
      return T.boot(g)._ps.p;
    });
    T._reset();
    expect(na[0]).toMatch(/^[0-9a-f]{16}$/);
    expect(na[1]).toMatch(/^[0-9a-f]{16}$/);
    expect(na[0]).not.toBe(na[1]);
  });
});
