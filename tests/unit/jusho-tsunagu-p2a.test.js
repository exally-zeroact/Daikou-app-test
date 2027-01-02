// ★P2a 裏の 比べ（shadow）が 端末で 自分から 止まる・止まりの 知らせ・数の 段★ 2026-12-25
//   定め＝C:/Users/zeroa/reports/daikome_shadow_p2a1_tomaru_v6_2026-12-25.md・p2a2_shirase_v6（網 i）。期待は 紙から 手で 書いた
//   端末＝箱（localStorage・caches）が 頁を 越えて 残る 物。落ちる＝hidden も pagehide も 呼ばずに 次の 頁を 開く
//   わざと壊す（12-25）：js を 1行ずつ 30通り 壊し 30通り とも 赤（止まりを 見ない・前の 印を 見ない・PC でも 裏・段の 送り など）
import { describe, it, expect } from 'vitest';
import path from 'path';
import zlib from 'zlib';
import crypto from 'crypto';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(__dirname, '..', '..');
const TL = require(path.join(ROOT, 'js', 'jusho-tile.js'));
const T = require(path.join(ROOT, 'js', 'jusho-tsunagu.js'));
const { makeTile } = require(path.join(ROOT, 'tests', 'fixtures', 'jusho-ita.js'));
const { packKaku } = require(path.join(ROOT, 'scripts', 'build-jusho-kaku.js'));

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
// 指紋（sha）は 別の 糸で 走る＝走って いる 本数を 数え、mawasu が 0 に なるまで 待つ
let shaHashiru = 0;
const subtle = {
  digest: (...a) => {
    shaHashiru++;
    return crypto.webcrypto.subtle.digest(...a).finally(() => void shaHashiru--);
  },
};
const mawasu = async (n = 30) => {
  for (let i = 0; i < n; i++) {
    await new Promise((d) => setImmediate(d));
    if (shaHashiru > 0) i = -1; // 回数だけで 待つと 混んだ 時に 先へ 進む
  }
};
const LA = 3568000;
const LO = 13976000;
const T13 = 'a'.repeat(64);
const TILE = makeTile(
  '13',
  ['千代田区丸の内', 'M:千代田区大手町'],
  [
    [
      { la: LA, lo: LO, ti: 0 },
      { la: LA + 5, lo: LO + 5, ti: 0 },
    ],
    [
      { la: LA + 500, lo: LO + 500, ti: 1 },
      { la: LA + 502, lo: LO + 502, ti: 1 },
    ],
  ],
  T13
);
const KAKU = new Uint8Array(
  packKaku({
    v: 1,
    srcs: { 13: T13 },
    cells: [[Math.floor(LA / 1000), Math.floor(LO / 1000), ['13']]],
  })
);
const HLEN = TL.hdrEnd(TILE.subarray(0, 12));
const F = { [sha(KAKU)]: KAKU, [sha(TILE)]: TILE };
const RUN = Object.fromEntries(
  ['business', 'registry', 'kotae', 'tile', 'sochi', 'io'].map((k, i) => [k, String(i).repeat(64)])
);
const HOST = 'https://st.example/storage/v1/object/public/jusho/';
const SET_A = '0123456789abcdef';
const SET_B = 'fedcba9876543210';
const AT1 = '2026-12-25T03:00:00.000Z';
const AT2 = '2026-12-25T09:00:00.000Z';
const metaOf = (o = {}) =>
  Buffer.from(
    JSON.stringify({
      v: 3,
      files: { 'kaku.bin': sha(KAKU), 'tile-13.dkjt': sha(TILE) },
      hdr: { 'tile-13.dkjt': { sha: sha(TILE.subarray(0, HLEN)), len: HLEN } },
      run: RUN,
      ...o,
    })
  );
const META = { [SET_A]: metaOf(), [SET_B]: metaOf({ memo: 'b' }) };
const banOf = (state, set = SET_A, at = AT1, o = {}) => ({
  v: 4,
  state,
  set,
  metaSha: sha(META[set]),
  head: 'x',
  at,
  rireki: [],
  ...o,
});
const SP = { lat: LA / 1e5, lng: LO / 1e5, n: 3 };
const MACHI = '千代田区丸の内';

// 1台の 端末。o.kakenai＝localStorage が 書けない
function tanmatsu(o = {}) {
  const box = {};
  const caches = new Map();
  const d = {
    box,
    clock: { t: new Date(2026, 11, 25, 12, 0, 0).getTime() },
    ban: banOf('shadow'),
    down: false,
    gets: [], // ban.json を 除いた 網
    banGets: 0,
    opens: 0, // caches を 開いた 数
    pages: 0, // 開いた 頁の 数（印の 名）
    onKeys: null,
    onSets: null,
    os: 'ios',
    uke: true, // 送りが 受かるか
    sent: [],
    ...o,
  };
  d.ls = {
    getItem: (k) => (k in box ? box[k] : null),
    setItem: (k, v) => {
      if (d.kakenai) throw new Error('QuotaExceededError');
      box[k] = String(v);
    },
    removeItem: (k) => {
      delete box[k];
    },
  };
  d.caches = {
    open: async () => {
      d.opens++;
      return {
        match: async (k) => (caches.has(k) ? new Response(caches.get(k).slice()) : undefined),
        put: async (k, r) => void caches.set(k, new Uint8Array(await r.arrayBuffer())),
        delete: async (k) => caches.delete(k),
        keys: async () => {
          if (d.onKeys) await d.onKeys();
          return [...caches.keys()].map((url) => ({ url }));
        },
      };
    },
  };
  d.whys = () => d.sent.filter((s) => s[0] === 'jusho-why').map((s) => s[1]['jusho.why']);
  d.sums = () => d.sent.filter((s) => s[0] === 'jusho-shadow-sum').map((s) => s[1]);
  d.iki = () => (box['jusho-iki'] ? JSON.parse(box['jusho-iki']).k : null);
  d.tomari = () => (box['jusho-stop'] ? JSON.parse(box['jusho-stop']) : null);
  // 押した 事の 在る 一番 新しい 公開の 数（A2a：公開ごとの 記録 jusho-kazu）
  d.kazu = () => {
    const l = JSON.parse(box['jusho-kazu'] || '[]').filter((r) => r.sum.n > 0);
    return l.length ? { k: l[l.length - 1].k, ...l[l.length - 1].sum } : null;
  };
  // 頁を 開く（start と 同じ：RUN → 読む）。前の 頁は 触らない＝落ちた 形
  d.hiraku = async (po = {}) => {
    const pg = { vis: true, zero: [], today: MACHI, pos: () => ({ ...SP, t: d.clock.t }), ...po };
    const env = {
      fetch: async (url, opt) => {
        const k = url.slice(HOST.length).split('?')[0];
        if (k === 'ban.json') d.banGets++;
        else d.gets.push(k);
        if (d.down) throw new TypeError('net');
        if (k === 'ban.json')
          return new Response(d.ban ? JSON.stringify(d.ban) : 'x', { status: d.ban ? 200 : 404 });
        const s = /^sets\/(.+)\.json$/.exec(k);
        if (s) {
          if (d.onSets) await d.onSets(pg);
          return new Response(META[s[1]]);
        }
        const b = F[k.slice(2)];
        const m = /bytes=(\d+)-(\d+)/.exec((opt && opt.headers && opt.headers.Range) || '');
        return m
          ? new Response(b.slice(+m[1], +m[2] + 1), { status: 206 })
          : new Response(b.slice(), { status: 200 });
      },
      caches: d.caches,
      ls: d.nashi ? null : d.ls,
      now: () => d.clock.t,
      setTimeout: (f, ms) => {
        if (ms === 0) pg.zero.push(f);
        return 1;
      },
      clearTimeout: () => {},
      subtle,
      host: HOST,
      visible: () => pg.vis,
      idle: () => ({
        active: false,
        trip: false,
        get raw() {
          return pg.pos();
        },
      }),
      today: () => pg.today,
      send: async (m, t, b) => {
        d.sent.push([m, t, b]);
        return d.uke;
      },
      dev: T.sender({ root: {}, ls: d.ls, now: () => 0, rnd16: () => 'd'.repeat(16) })._dev,
      rnd16: () => String(++d.pages).padStart(16, '0'),
      os: d.os,
      io: pg.io || {
        inflate: async (u) => new Uint8Array(zlib.inflateRawSync(u)),
        sha256: async (u) => sha(u),
      },
    };
    pg.p = T.page(env);
    await pg.p.setRun(RUN);
    pg.owari = pg.p.start();
    if (!po.matanai) {
      await pg.owari;
      await mawasu();
    }
    pg.state = () => pg.p._ps.state;
    // 60秒 後の 見張り（ban の 読み直し）
    pg.yomu = async () => {
      d.clock.t += 60000;
      pg.p.tick();
      await pg.p._ps.reading;
      await mawasu();
    };
    pg.junbi = async () => {
      await pg.p._inner.tick();
      await mawasu();
    };
    pg.nagasu = () => {
      while (pg.zero.length) pg.zero.shift()();
    };
    pg.osu = async (n = 1) => {
      for (let i = 0; i < n; i++) {
        expect(pg.p.pick(SP)).toBeNull();
        pg.nagasu();
        await mawasu(2);
      }
    };
    pg.kakusu = () => {
      pg.vis = false;
      pg.p.onVisible(false);
    };
    pg.miseru = () => {
      pg.vis = true;
      pg.p.onVisible(true);
    };
    return pg;
  };
  return d;
}

describe('P2a-1 落ちた 公開は この端末で もう しない', () => {
  it('土台：裏が 動く（一式を 取り・葉が 揃い・押すと 数える・印を 持つ）', async () => {
    const d = tanmatsu();
    const a = await d.hiraku();
    expect(a.state()).toBe('shadow');
    expect(d.iki()).toBe(`${SET_A}|${AT1}`);
    await a.junbi();
    await a.osu();
    expect(d.kazu()).toMatchObject({ n: 1, town: 1, diff: 0, throw: 0 });
    expect(d.tomari()).toBeNull();
  });
  it('葉が 揃う → 隠れる → 見える → 動かず 押さず → 落ちる → 次の 起動は 地図を 取らない・killed 1通', async () => {
    const d = tanmatsu();
    const a = await d.hiraku();
    await a.junbi();
    a.kakusu();
    expect(d.iki()).toBeNull();
    a.miseru();
    expect(d.iki()).toBe(`${SET_A}|${AT1}`); // 同期で 持つ
    await a.junbi(); // 仕事0
    d.gets = [];
    d.opens = 0;
    const b = await d.hiraku();
    await b.junbi();
    expect(b.state()).toBe('off');
    // A1 S5（2027-01-01）落ちた 後も 札と 一式の 字は 1回 取って 残す（箱は その 1つだけ）。地図は 取らない
    expect(d.gets).toEqual([`sets/${SET_A}.json`]);
    expect(d.opens).toBe(1);
    expect(d.tomari()).toEqual({ k: `${SET_A}|${AT1}`, why: 'killed' });
    expect(d.whys()).toEqual(['killed']);
    await b.osu();
    expect(d.kazu()).toBeNull();
  });
  it('箱の 掃除の 途中で 落ちる → 次は 掃除も 地図も しない', async () => {
    const d = tanmatsu();
    let ikiNoToki = null;
    d.onKeys = () => {
      ikiNoToki = d.iki();
      return new Promise(() => {}); // 途中で 終わる
    };
    await d.hiraku();
    expect(ikiNoToki).toBe(`${SET_A}|${AT1}`);
    d.onKeys = null;
    d.gets = [];
    d.opens = 0;
    await d.hiraku();
    expect([d.gets, d.opens, d.tomari().why]).toEqual([[`sets/${SET_A}.json`], 1, 'killed']);
  });
  // A2b K1（2027-01-01）わざと 変えた：比べて いない 間は 印を 持たない＝ここで 閉じても 落ちた に しない
  it('一式を 取って いる 途中で 落ちる → 落ちた に しない・次は 比べる', async () => {
    const d = tanmatsu();
    d.onSets = () => new Promise(() => {});
    await d.hiraku({ matanai: true });
    await mawasu();
    expect(d.gets).toEqual([`sets/${SET_A}.json`]);
    d.onSets = null;
    d.gets = [];
    const b = await d.hiraku();
    expect([b.state(), d.tomari(), d.whys()]).toEqual(['shadow', null, []]);
  });
  // A2b K2（2027-01-01）わざと 変えた：圏外の 起動でも その場で 止めて 記録に 残す
  it('落ちる → 圏外で 起動（その場で 止まる・印は 消える）→ つながった 起動で 1通', async () => {
    const d = tanmatsu();
    await d.hiraku();
    d.down = true;
    const b = await d.hiraku();
    expect(b.state()).toBe('off');
    expect([d.iki(), d.tomari()]).toEqual([null, { k: `${SET_A}|${AT1}`, why: 'killed' }]);
    b.kakusu();
    expect(d.whys()).toEqual([]);
    d.down = false;
    d.gets = [];
    await d.hiraku();
    expect([d.gets, d.whys()]).toEqual([[`sets/${SET_A}.json`], ['killed']]);
  });
  it('隠れる・閉じる（pagehide だけ）だけでは 止まらない', async () => {
    const d = tanmatsu();
    for (const f of ['kakusu', 'pagehide', 'stop']) {
      const a = await d.hiraku();
      await a.junbi();
      if (f === 'kakusu') a.kakusu();
      else if (f === 'pagehide') a.p.onPagehide();
      else a.p.stop();
      expect([f, d.iki()]).toEqual([f, null]);
      a.p._inner.tick();
      await mawasu();
      if (f !== 'stop') expect([f, d.iki()]).toEqual([f, null]); // 去った 後の 見張りが 取り直さない
      a.p.stop();
    }
    const z = await d.hiraku();
    expect([z.state(), d.tomari(), d.whys()]).toEqual(['shadow', null, []]);
  });
  it('pagehide の 後に 戻る（bfcache）→ 印を 持ち直す', async () => {
    const d = tanmatsu();
    const a = await d.hiraku();
    a.p.onPagehide();
    a.p.tick();
    expect(d.iki()).toBeNull();
    a.p.onPageshow();
    expect(d.iki()).toBe(`${SET_A}|${AT1}`);
  });
  it('隠れた 後の 後始末と 積んだ 数え → 印なし・数え0・箱を 消さない', async () => {
    const d = tanmatsu();
    const a = await d.hiraku();
    await a.junbi();
    a.p.pick(SP);
    a.kakusu();
    a.nagasu();
    await mawasu();
    expect([d.iki(), d.kazu()]).toEqual([null, null]);
  });
  it('一式を 待って いる 間に 隠れる → 始めない。見えたら 次の 読みで 始まる', async () => {
    const d = tanmatsu();
    d.onSets = (pg) => {
      pg.kakusu();
    };
    // matanai＝pg.kakusu が 出来てから 一式が 返る（前は 無い 関数を 呼んで 網の 失敗に なって いた）
    const a = await d.hiraku({ matanai: true });
    await a.owari;
    await mawasu();
    expect([a.state(), d.iki(), d.opens]).toEqual(['off', null, 1]); // 1＝札を 残した 分
    d.onSets = null;
    a.miseru();
    await a.yomu();
    expect(a.state()).toBe('shadow');
  });
  it('一式を 待って いる 間に 止まりが 書かれる → 復活しない', async () => {
    const d = tanmatsu();
    d.onSets = () => {
      d.box['jusho-stop'] = JSON.stringify({ k: `${SET_A}|${AT1}`, why: 'throw' });
    };
    const a = await d.hiraku();
    expect([a.state(), d.iki(), d.opens, d.whys()]).toEqual(['off', null, 1, ['throw']]);
    await a.yomu();
    expect(a.state()).toBe('off');
  });
  it('PC・箱に 書けない・箱が 無い → 取り0・送り0・印なし', async () => {
    for (const o of [{ os: 'other' }, { kakenai: true }, { nashi: true }]) {
      const d = tanmatsu(o);
      const a = await d.hiraku();
      await a.junbi();
      await a.osu();
      expect([o, a.state(), d.gets, d.sent, d.iki()]).toEqual([o, 'off', [], [], null]);
    }
  });
});

describe('P2a-1 投げた → その場で 止める', () => {
  it('答え・答えの why・見張りの 中', async () => {
    const naka = {
      答えが投げる: async (a) => {
        a.p._inner.answer = () => {
          throw new Error('x');
        };
        await a.osu();
      },
      答えのwhy: async (a) => {
        a.p._inner.answer = () => ({ ok: false, why: 'throw' });
        await a.osu();
      },
      見張り: async (a) => {
        a.pos = () => {
          throw new Error('x');
        };
        await a.junbi();
      },
    };
    for (const [na, f] of Object.entries(naka)) {
      const d = tanmatsu();
      const a = await d.hiraku();
      await f(a);
      expect([na, a.state(), d.tomari(), d.iki()]).toEqual([
        na,
        'off',
        { k: `${SET_A}|${AT1}`, why: 'throw' },
        null,
      ]);
      await a.yomu();
      expect([na, d.whys()]).toEqual([na, ['throw']]);
    }
  });
  it('葉の 確かめの 中', async () => {
    const d = tanmatsu();
    const a = await d.hiraku({
      io: {
        inflate: async (u) => new Uint8Array(zlib.inflateRawSync(u)),
        sha256: async (u) => {
          if (u.length !== KAKU.length && u.length !== HLEN) throw new Error('x'); // 葉の 時だけ
          return sha(u);
        },
      },
    });
    await a.junbi();
    const why = d.tomari() && d.tomari().why;
    expect([a.state(), why, a.p._inner._st.ready]).toEqual(['off', 'throw', null]);
  });
  it('やめた（AbortError）は 数えない', async () => {
    const d = tanmatsu();
    const a = await d.hiraku();
    a.pos = () => {
      const e = new Error('aborted');
      e.name = 'AbortError';
      throw e;
    };
    await a.junbi();
    expect([a.state(), d.tomari()]).toEqual(['shadow', null]);
  });
});

describe('P2a-1 公開の 替わり目', () => {
  it('止まった 端末が 見えっぱなしで 次の ban（出し直し・on・off）に 従う', async () => {
    const d = tanmatsu();
    await d.hiraku();
    const b = await d.hiraku(); // killed
    expect(b.state()).toBe('off');
    d.ban = banOf('shadow', SET_A, AT2);
    await b.yomu();
    expect([b.state(), d.iki()]).toEqual(['shadow', `${SET_A}|${AT2}`]);
    d.ban = banOf('off', SET_A, AT2);
    await b.yomu();
    expect([b.state(), d.iki()]).toEqual(['off', null]);
    d.ban = banOf('on', SET_A, '2026-12-25T10:00:00.000Z');
    await b.yomu();
    await b.junbi();
    expect([b.state(), b.p.pick(SP), d.iki()]).toEqual(['on', MACHI, null]);
  });
  it('箱に 書けない 端末も 見えっぱなしで on に 従う', async () => {
    const d = tanmatsu({ kakenai: true });
    const a = await d.hiraku();
    d.ban = banOf('shadow', SET_B, AT2);
    await a.yomu();
    expect([a.state(), d.gets]).toEqual(['off', []]);
    d.ban = banOf('on', SET_B, AT2);
    await a.yomu();
    await a.junbi();
    expect([a.state(), a.p.pick(SP)]).toEqual(['on', MACHI]);
  });
  it('A → B の 間の 1押しは A にも B にも 0（積んだ 物も・読んで いる 間の 物も）', async () => {
    const d = tanmatsu();
    const a = await d.hiraku();
    await a.junbi();
    a.p.pick(SP); // A の 時に 積む
    let aida = null;
    d.onSets = (pg) => {
      aida = [pg.p._ps.state, pg.p.pick(SP), pg.zero.length];
    };
    d.ban = banOf('shadow', SET_B, AT2);
    await a.yomu();
    expect(aida).toEqual(['off', null, 1]); // 間の 1押しは 積まれない
    a.nagasu();
    expect(d.kazu()).toBeNull();
    expect(d.iki()).toBe(`${SET_B}|${AT2}`);
    await a.junbi();
    await a.osu();
    expect(d.kazu()).toMatchObject({ k: `${SET_B}|${AT2}`, n: 1 });
  });
  it('同じ 一式の 出し直し（at だけ）→ 裏は 作り直す・箱は 使い回す（タイルの 網0）', async () => {
    const d = tanmatsu();
    const a = await d.hiraku();
    await a.junbi();
    const mae = a.p._inner._st.ready;
    d.gets = [];
    d.ban = banOf('shadow', SET_A, AT2);
    await a.yomu();
    expect(a.p._inner._st.ready).not.toBe(mae);
    await a.junbi();
    await a.osu();
    expect(d.gets).toEqual([`sets/${SET_A}.json`]);
    expect(d.kazu()).toMatchObject({ k: `${SET_A}|${AT2}`, n: 1, town: 1 });
    const start = d.sent.filter((s) => s[0] === 'jusho-prepare-start').map((s) => s[2].at);
    expect(start).toEqual([AT1, AT2]);
  });
});

describe('P2a-1 on → 裏', () => {
  it('同じ 一式の 出し直し → 準備を 作り直す（on の 時の 物で 数えない）・印を 持つ', async () => {
    const d = tanmatsu({ ban: banOf('on') });
    const a = await d.hiraku();
    await a.junbi();
    const mae = a.p._inner._st.ready;
    d.ban = banOf('shadow', SET_A, AT2);
    await a.yomu();
    expect([a.state(), a.p._inner._st.ready === mae, d.iki()]).toEqual([
      'shadow',
      false,
      `${SET_A}|${AT2}`,
    ]);
  });
});

// ★on の 道は 直す 前と 同じ★：下の 期待は 直す 前の js（322494a35・ban の 版だけ 3）でも 緑（12-25 に 両方で 走らせた）
describe('on の 道は 何も 変わらない', () => {
  const onDe = (o) => tanmatsu({ ban: banOf('on'), ...o });
  it('PC・箱が 書けない・箱が 無い → 今まで 通り 答える', async () => {
    for (const o of [{ os: 'other' }, { kakenai: true }, { nashi: true }]) {
      const d = onDe(o);
      const a = await d.hiraku();
      await a.junbi();
      expect([o, a.state(), a.p.pick(SP), d.iki()]).toEqual([o, 'on', MACHI, null]);
    }
  });
  it('出し直し（at だけ）→ 準備を 作り直さない・待つ 間も 答える', async () => {
    const d = onDe();
    const a = await d.hiraku();
    await a.junbi();
    const mae = a.p._inner._st.ready;
    let aida = null;
    d.onSets = (pg) => {
      aida = pg.p.pick(SP);
    };
    d.ban = banOf('on', SET_A, AT2);
    await a.yomu();
    expect([a.p._inner._st.ready === mae, aida, a.p.pick(SP)]).toEqual([true, MACHI, MACHI]);
  });
  it('見張りの 中で 投げる・答えが 投げる → 止まらない・次は 答える', async () => {
    const d = onDe();
    const a = await d.hiraku();
    const moto = a.pos;
    a.pos = () => {
      throw new Error('x');
    };
    await a.junbi();
    a.pos = moto;
    await a.junbi();
    const ans = a.p._inner.answer;
    a.p._inner.answer = () => {
      throw new Error('x');
    };
    expect(a.p.pick(SP)).toBeNull();
    a.p._inner.answer = ans;
    expect([a.state(), a.p.pick(SP), d.tomari(), d.whys()]).toEqual(['on', MACHI, null, []]);
  });
  it('受かって いない 準備の 知らせは 出し直しの 後も 続けて 送る', async () => {
    const d = onDe({ uke: false });
    const a = await d.hiraku();
    await a.junbi();
    d.ban = banOf('on', SET_A, AT2);
    d.uke = true;
    await a.yomu();
    await a.junbi();
    await a.junbi();
    const start = d.sent.filter((x) => x[0] === 'jusho-prepare-start').map((x) => x[2].at);
    expect(start).toEqual([AT1, AT2]);
  });
  it('裏 → on（同じ 一式）→ 準備を 作り直さず すぐ 答える', async () => {
    const d = tanmatsu();
    const a = await d.hiraku();
    await a.junbi();
    const mae = a.p._inner._st.ready;
    d.ban = banOf('on', SET_A, AT2);
    await a.yomu();
    expect([a.state(), a.p._inner._st.ready === mae, a.p.pick(SP), d.iki()]).toEqual([
      'on',
      true,
      MACHI,
      null,
    ]);
  });
});

describe('P2a-2 止まりの 知らせ・数の 段', () => {
  it('killed は 1日 1通（開き直しても・開いたままでも）・次の 日は また・出し直しで 落ちれば 同じ 日でも また', async () => {
    const d = tanmatsu();
    await d.hiraku();
    const b = await d.hiraku();
    await b.yomu();
    await d.hiraku();
    expect(d.whys()).toEqual(['killed']);
    d.ban = banOf('shadow', SET_A, AT2);
    await d.hiraku();
    const e = await d.hiraku();
    expect(d.whys()).toEqual(['killed', 'killed']);
    expect(d.sent.filter((s) => s[0] === 'jusho-why').map((s) => s[2].at)).toEqual([AT1, AT2]);
    d.clock.t += 24 * 3600 * 1000;
    await e.yomu();
    expect(d.whys().length).toBe(3);
  });
  it('知らせが 受からない → 日を 書かない・次の 読みで また', async () => {
    const d = tanmatsu();
    await d.hiraku();
    d.uke = false;
    const b = await d.hiraku();
    await b.yomu();
    d.uke = true;
    await b.yomu();
    await b.yomu();
    expect(d.whys().length).toBe(3);
  });
  it('数は 段で なく 30分ごと・増えた 時だけ 1通・値は 累計（A2a）', async () => {
    const d = tanmatsu();
    const a = await d.hiraku();
    await a.junbi();
    a.p._inner.answer = () => ({ ok: true, town: MACHI });
    const han = async () => {
      d.clock.t += 29 * 60000;
      await a.yomu();
    };
    await a.osu(19);
    await a.yomu();
    expect(d.sums()).toEqual([]);
    await han();
    await han();
    await a.osu(230);
    await han();
    expect(d.sums().map((s) => [s['jusho.n'], s['jusho.town']])).toEqual([
      [19, 19],
      [249, 249],
    ]);
  });
  it('受からなかった 数は 後で 出る・開き直しても 受かった 数を 覚えて いる（A2a）', async () => {
    const d = tanmatsu();
    const a = await d.hiraku();
    d.uke = false;
    await a.osu(21);
    d.clock.t += 29 * 60000;
    await a.yomu();
    d.uke = true;
    await a.osu(2);
    d.clock.t += 29 * 60000;
    await a.yomu();
    expect(d.sums().map((s) => s['jusho.n'])).toEqual([21, 23]);
    a.kakusu();
    const b = await d.hiraku();
    expect(d.sums().length).toBe(2);
    await b.osu(3);
    d.clock.t += 29 * 60000;
    await b.yomu();
    expect(d.sums().map((s) => s['jusho.n'])).toEqual([21, 23, 26]);
  });
  it('今の 道の 字が 無い → town も diff も 増えない・違う 字 → 両方 増える', async () => {
    const d = tanmatsu();
    const a = await d.hiraku();
    await a.junbi();
    a.today = null;
    await a.osu();
    a.today = '';
    await a.osu();
    expect(d.kazu()).toMatchObject({ n: 2, town: 0, diff: 0 });
    a.today = '別の町';
    await a.osu();
    expect(d.kazu()).toMatchObject({ n: 3, town: 1, diff: 1 });
  });
  it('ban は v4 だけ（v2・v3・v5 の shadow と on → off・網にも 触らない）・知らせの 字に throw と killed が 在り code が 無い', async () => {
    for (const v of [2, 3, 5])
      for (const st of ['shadow', 'on']) {
        const d = tanmatsu({ ban: banOf(st, SET_A, AT1, { v }) });
        const a = await d.hiraku();
        expect([v, st, a.state(), d.gets]).toEqual([v, st, 'off', []]);
      }
    expect([T.WHYS.includes('throw'), T.WHYS.includes('killed'), T.WHYS.includes('code')]).toEqual([
      true,
      true,
      false,
    ]);
  });
});
