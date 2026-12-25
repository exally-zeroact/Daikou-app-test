// ★J3c-b0 向き先の 表＋版に 縛られない kesu の 試験★ 2026-12-20
//   定め＝C:/Users/zeroa/reports/daikome_j3c_b0_v13_2026-12-20.md（## Tests）。期待は 紙から 手で 書いた
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import * as B from '../../scripts/jusho-ban.mjs';

const SET = '0123456789abcdef';
const banOf = (over = {}) => ({
  v: 1,
  state: 'on',
  set: SET,
  metaSha: 'm'.repeat(64),
  head: 'a'.repeat(40),
  at: '2026-12-20T00:00:00.000Z',
  rireki: [{ set: SET, state: 'on', head: 'a'.repeat(40), at: '2026-12-20T00:00:00.000Z' }],
  ...over,
});
// 偽の 倉庫：PUT の 前は gets を 順に 返す・PUT の 後は afterPut(書いた物) の 並びを 順に（尽きたら 最後）
function fakeStore({ gets, put = 200, afterPut }) {
  const s = { puts: [], gets: 0 };
  let after = null;
  s.getFresh = async () => {
    s.gets++;
    if (after) return after.length > 1 ? after.shift() : after[0];
    const g = gets.shift();
    if (g instanceof Error) throw g;
    return g;
  };
  s.put = async (name, buf) => {
    s.puts.push({ name, buf });
    if (afterPut) after = afterPut(buf);
    return { st: put, buf: Buffer.from('') };
  };
  return s;
}
const ok = (o) => ({ st: 200, buf: Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)) });
const run = (store, sleeps = []) =>
  B.kesu(
    { cmd: 'kesu', to: 'test' },
    { store, sleep: async (ms) => sleeps.push(ms), log: () => {}, waitPub: async () => 0 }
  );
const SRC = fs.readFileSync(path.resolve(__dirname, '../../scripts/jusho-ban.mjs'), 'utf8');

describe('J3c-b0 要件4 kesu（版に 縛られない）', () => {
  it('404＝書かない・exit0', async () => {
    const s = fakeStore({ gets: [{ st: 404, buf: Buffer.from('') }] });
    await run(s);
    expect(s.puts.length).toBe(0);
  });
  for (const v of [1, 2])
    it(`もう off（v${v}）＝書かない`, async () => {
      const s = fakeStore({ gets: [ok(banOf({ v, state: 'off' }))] });
      await run(s);
      expect(s.puts.length).toBe(0);
    });
  for (const v of [1, 2, 9])
    it(`on（v${v}）＝1回 書く・off・v と set を 保つ・すぐと 15秒後に 読み戻す`, async () => {
      const sleeps = [];
      const s = fakeStore({ gets: [ok(banOf({ v }))], afterPut: (buf) => [{ st: 200, buf }] });
      await run(s, sleeps);
      expect(s.puts.length).toBe(1);
      const w = JSON.parse(s.puts[0].buf.toString('utf8'));
      expect(w).toMatchObject({ v, state: 'off', set: SET, head: 'nogit' });
      expect(w.rireki[w.rireki.length - 1]).toMatchObject({
        set: SET,
        state: 'off',
        head: 'nogit',
      });
      expect(sleeps).toContain(B.KESU_RECHECK_MS);
      expect(B.KESU_RECHECK_MS).toBe(15000);
      expect(s.gets).toBe(3);
    });
  it('shadow など 知らない 状態も off に 書く', async () => {
    const s = fakeStore({
      gets: [ok(banOf({ v: 2, state: 'shadow' }))],
      afterPut: (buf) => [{ st: 200, buf }],
    });
    await run(s);
    expect(JSON.parse(s.puts[0].buf.toString('utf8')).state).toBe('off');
  });
  it('履歴 60 行＝書くのは 最後の 50', async () => {
    const rireki = Array.from({ length: 60 }, () => ({
      set: SET,
      state: 'on',
      head: 'x',
      at: 'y',
    }));
    const s = fakeStore({ gets: [ok(banOf({ rireki }))], afterPut: (buf) => [{ st: 200, buf }] });
    await run(s);
    expect(JSON.parse(s.puts[0].buf.toString('utf8')).rireki.length).toBe(50);
  });
  const broken = [
    ['JSON で ない', ok('{oops')],
    ['set が 無い', ok(banOf({ set: undefined }))],
    ['set が null', ok(banOf({ set: null }))],
    ['set が 16桁で ない', ok(banOf({ set: 'zz' }))],
    ['rireki が 配列で ない', ok(banOf({ rireki: {} }))],
    ['配列の JSON', ok('[]')],
  ];
  for (const [name, g] of broken)
    it(`壊れた ban（${name}）＝OFF NOT DONE・書かない`, async () => {
      const s = fakeStore({ gets: [g] });
      await expect(run(s)).rejects.toThrow(/OFF NOT DONE/);
      expect(s.puts.length).toBe(0);
    });
  it('読めない（5xx が 続く）＝OFF NOT DONE・書かない', async () => {
    const s = fakeStore({ gets: [new B.Mon('ban.json の 今の 中身が 読めない')] });
    await expect(run(s)).rejects.toThrow(/OFF NOT DONE/);
    expect(s.puts.length).toBe(0);
  });
  it('書けない（PUT 500）＝OFF NOT DONE', async () => {
    const s = fakeStore({ gets: [ok(banOf())], put: 500 });
    await expect(run(s)).rejects.toThrow(/OFF NOT DONE/);
  });
  it('競り：すぐは kesu の 中身・15秒後は on＝OFF NOT DONE', async () => {
    const s = fakeStore({
      gets: [ok(banOf())],
      afterPut: (buf) => [{ st: 200, buf }, ok(banOf({ set: 'fedcba9876543210' }))],
    });
    await expect(run(s)).rejects.toThrow(/OFF NOT DONE.*on/);
  });
  it('すぐの 読み戻しが 違う＝OFF NOT DONE', async () => {
    const s = fakeStore({ gets: [ok(banOf())], afterPut: () => [ok(banOf())] });
    await expect(run(s)).rejects.toThrow(/OFF NOT DONE/);
  });
  it('S1b v5A：kaku.bin の 無い 古い 一式の shadow でも 引っ込む（一式は 読まない）', async () => {
    const s = fakeStore({
      gets: [ok(banOf({ state: 'shadow', set: '9685038defe68c52' }))],
      afterPut: (buf) => [{ st: 200, buf }],
    });
    s.get = async (n) => {
      throw new Error('読んだ: ' + n);
    };
    await run(s);
    expect(s.puts.length).toBe(1);
  });
  it('git が PATH に 無くても 動く（偽の 倉庫・PATH 空）', async () => {
    const old = process.env.PATH;
    process.env.PATH = '';
    try {
      const s = fakeStore({ gets: [ok(banOf())], afterPut: (buf) => [{ st: 200, buf }] });
      await run(s);
      expect(s.puts.length).toBe(1);
    } finally {
      process.env.PATH = old;
    }
  });
  it('kesu の 中に git・headOf・parseBan・targetOf・readBan を 呼ぶ 字が 無い', () => {
    const i = SRC.indexOf('export function kesuPlan');
    const j = SRC.indexOf('async function loadSet(');
    expect(i).toBeGreaterThan(-1);
    const body = SRC.slice(i, j);
    for (const w of ['git(', 'headOf(', 'parseBan(', 'targetOf(', 'readBan('])
      expect(body.includes(w), w).toBe(false);
  });
});

describe('J3c-b0 要件2 向き先の 表', () => {
  it('表と 同じ（末の / は 無視）＝通る・違う＝止め', () => {
    expect(() => B.checkHost('test', B.HOSTS.test.url + '/')).not.toThrow();
    expect(() => B.checkHost('test', B.HOSTS.prod.url)).toThrow(/向き先が 表と 違う/);
    expect(() => B.checkHost('prod', B.HOSTS.test.url)).toThrow(/向き先が 表と 違う/);
    expect(() => B.checkHost('x', B.HOSTS.test.url)).toThrow(/向き先が 表と 違う/);
  });
  it('この 木の dk-config の SB_URL は 表の どれか 1つ', () => {
    const cfg = fs.readFileSync(path.resolve(__dirname, '../../js/dk-config.js'), 'utf8');
    const url = /const SB_URL = '([^']+)'/.exec(cfg)[1];
    const line = Object.keys(B.HOSTS).filter((k) => B.trimUrl(B.HOSTS[k].url) === B.trimUrl(url));
    expect(line.length).toBe(1);
  });
  it('テスト線（dk-config＝表の test）では js/ に 本番の 倉庫の 名が 無い', () => {
    const root = path.resolve(__dirname, '../..');
    const cfg = fs.readFileSync(path.join(root, 'js/dk-config.js'), 'utf8');
    const url = /const SB_URL = '([^']+)'/.exec(cfg)[1];
    const isTest = B.trimUrl(url) === B.trimUrl(B.HOSTS.test.url);
    // 表の 外の 向き先は 赤（本番線で 飛ばす 時も「本番の 表と 同じ」を 確かめてから）
    expect(isTest || B.trimUrl(url) === B.trimUrl(B.HOSTS.prod.url)).toBe(true);
    if (!isTest) return; // 本番線＝同じ 比べで 飛ばす（枝の 名で 見ない）
    const host = new URL(B.HOSTS.prod.url).host;
    const hits = [];
    const walk = (d) => {
      for (const n of fs.readdirSync(d)) {
        const f = path.join(d, n);
        if (fs.statSync(f).isDirectory()) walk(f);
        else if (/\.(js|mjs|cjs|html)$/.test(n) && fs.readFileSync(f, 'utf8').includes(host))
          hits.push(f);
      }
    };
    walk(path.join(root, 'js'));
    expect(hits).toEqual([]);
  });
});

describe('J3c-b0 要件5b secondPub', () => {
  it('set が null の 行は 数えない・別の set は 止め（今まで 通り）', () => {
    expect(() => B.secondPub({ rireki: [{ set: null }] }, SET, false, 'test')).not.toThrow();
    expect(() =>
      B.secondPub({ rireki: [{ set: 'fedcba9876543210' }] }, SET, false, 'test')
    ).toThrow();
  });
});

describe('J3c-b0 要件5 writeBan の 順', () => {
  it('headOf→kou→読み直し→PUT・読み直しと PUT の 間に git も 数の 倉庫も 無い', () => {
    const i = SRC.indexOf('async function writeBan(');
    const body = SRC.slice(i, SRC.indexOf('\n}\n', i));
    const h = body.search(/head(Of|Fn)\(/); // J3c-b2a：tsukau の 試験の 為に 頭の 読みを 渡せる（既定＝headOf）
    const k = body.indexOf('kouIreru(');
    const r = body.indexOf('readBan(');
    const p = body.indexOf("store.put('ban.json'");
    expect(h).toBeGreaterThan(-1);
    expect(k).toBeGreaterThan(h);
    expect(r).toBeGreaterThan(k);
    expect(p).toBeGreaterThan(r);
    const mid = body.slice(r, p);
    expect(mid.includes('git(') || /head(Of|Fn)\(|kura|kou/.test(mid)).toBe(false);
  });
});
