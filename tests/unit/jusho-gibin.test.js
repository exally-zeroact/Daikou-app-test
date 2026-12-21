// ★S1b v5A：詰めた 在り表 kaku.bin（DKK1）＝作る packKaku と 読む giBin の 試験★ 2026-12-22
//   定め＝C:/Users/zeroa/reports/daikome_s1b_v5A_app_2026-12-22.md（## Tests T1・T2・T4）。期待の バイトは 紙の 形から 手で 書いた
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(__dirname, '..', '..');
const TL = require(path.join(ROOT, 'js', 'jusho-tile.js'));
const KJS = path.join(ROOT, 'scripts', 'build-jusho-kaku.js');
const { packKaku } = require(KJS);

// 手で 組む（packKaku を 使わない）：頭は 渡した 字の まま・K は int32・I は uint16
function raw(headStr, ks, is, o = {}) {
  let h = Buffer.from(headStr, 'utf8');
  while (h.length % 4 !== (o.odd || 0)) h = Buffer.concat([h, Buffer.from(' ')]);
  const b = Buffer.alloc(12 + h.length + ks.length * 4 + is.length * 2);
  b.write(o.magic || 'DKK1', 0, 'latin1');
  b.writeUInt32LE(h.length, 4);
  b.writeUInt32LE(o.n == null ? ks.length : o.n, 8);
  h.copy(b, 12);
  ks.forEach((k, i) => b.writeInt32LE(k, 12 + h.length + i * 4));
  is.forEach((k, i) => b.writeUInt16LE(k, 12 + h.length + ks.length * 4 + i * 2));
  return new Uint8Array(b);
}
const HEAD = JSON.stringify({ srcs: { 13: 'aa' }, combos: [['13'], ['13', '14']] });
const KS = [65535, 65536, 65536 * 32767 + 65535]; // (0,65535) (1,0) (32767,65535)
const IS = [0, 1, 0];

describe('T1 giBin', () => {
  it('良い：始め・終わり・隣り合う (0,65535)→(1,0)・無い 枡', () => {
    const g = TL.giBin(raw(HEAD, KS, IS));
    expect(g).not.toBe(null);
    expect([g.size, g.combos, g.bytes]).toEqual([3, 2, 18]);
    expect(g.srcs).toEqual({ 13: 'aa' });
    expect(g.m.get('0,65535')).toEqual(['13']);
    expect(g.m.get('1,0')).toEqual(['13', '14']);
    expect(g.m.get('32767,65535')).toEqual(['13']);
    for (const k of ['0,0', '0,65536', '1,1', '32768,0', '-1,0', '1,-1', 'x', ''])
      expect(g.m.get(k), k).toBeUndefined();
  });
  it('枡 0本 → size 0', () => {
    const g = TL.giBin(raw('{"srcs":{},"combos":[]}', [], []));
    expect([g.size, g.combos, g.bytes]).toEqual([0, 0, 0]);
    expect(g.m.get('1,2')).toBeUndefined();
  });
  it('4の 倍数で ない 所から 始まる → 写して 同じ 答え・元は 変えない', () => {
    const a = raw(HEAD, KS, IS);
    for (const off of [1, 2, 3]) {
      const big = new Uint8Array(a.length + 8);
      big.set(a, off);
      const keep = big.slice();
      const g = TL.giBin(big.subarray(off, off + a.length));
      expect(g.m.get('1,0'), off).toEqual(['13', '14']);
      expect(big).toEqual(keep);
    }
  });
  it('ArrayBuffer でも 読める', () => {
    expect(TL.giBin(raw(HEAD, KS, IS).buffer).size).toBe(3);
  });
  const HD = (o) => JSON.stringify({ srcs: { 13: 'aa' }, combos: [['13'], ['14']], ...o });
  const NG = {
    '魔法の 字 違い': () => raw(HEAD, KS, IS, { magic: 'DKK2' }),
    '1バイト 多い': () => new Uint8Array([...raw(HEAD, KS, IS), 0]),
    '1バイト 少ない': () => raw(HEAD, KS, IS).slice(0, -1),
    '12 未満': () => raw(HEAD, KS, IS).slice(0, 11),
    空: () => new Uint8Array(0),
    '数 n が 嘘': () => raw(HEAD, KS, IS, { n: 4 }),
    '頭の 長さが 4の 倍数で ない': () => raw(HEAD, KS, IS, { odd: 1 }),
    '頭が JSON で ない': () => raw('{"srcs":', KS, IS),
    '頭が null': () => raw('null', KS, IS),
    'srcs 無し': () => raw(HD({ srcs: undefined }), KS, IS),
    'srcs が 配列': () => raw(HD({ srcs: ['aa'] }), KS, IS),
    'srcs の 値が 数': () => raw(HD({ srcs: { 13: 5 } }), KS, IS),
    'combos 無し': () => raw(HD({ combos: undefined }), KS, IS),
    '組が 空': () => raw(HD({ combos: [['13'], []] }), KS, IS),
    '組が 字': () => raw(HD({ combos: [['13'], '14'] }), KS, IS),
    '県が 1桁': () => raw(HD({ combos: [['13'], ['1']] }), KS, IS),
    '県が 数': () => raw(HD({ combos: [['13'], [14]] }), KS, IS),
    'I が 組の 数と 同じ': () => raw(HEAD, KS, [0, 2, 0]),
    'K が 負': () => raw(HEAD, [-1, 5, 6], IS),
    '同じ 枡 2回': () => raw(HEAD, [5, 5, 6], IS),
    '順で ない': () => raw(HEAD, [5, 7, 6], IS),
    '前の 形（kaku.json の バイト）': () =>
      new Uint8Array(Buffer.from('{"v":1,"srcs":{"13":"aa"},"cells":[[1,2,["13"]]]}')),
  };
  for (const [k, f] of Object.entries(NG))
    it(`${k} → null`, () => expect(TL.giBin(f())).toBe(null));
  it('変な 物でも 投げない', () => {
    for (const x of [null, undefined, 5, 'x', {}]) expect(TL.giBin(x)).toBe(null);
  });
});

describe('T2 packKaku', () => {
  const G = (cells, o = {}) => ({ v: 1, srcs: { 13: 'aa' }, cells, ...o });
  it('3枡の バイトが 手で 書いた 物と 同じ', () => {
    const g = G([
      [0, 65535, ['13']],
      [1, 0, ['13', '14']],
      [32767, 65535, ['13']],
    ]);
    const head = '{"srcs":{"13":"aa"},"combos":[["13"],["13","14"]]}'; // 50字 → 空白 2つ
    const want = Buffer.concat([
      Buffer.from('DKK1'),
      Buffer.from([52, 0, 0, 0, 3, 0, 0, 0]),
      Buffer.from(head + '  '),
      Buffer.from([0xff, 0xff, 0, 0, 0, 0, 1, 0, 0xff, 0xff, 0xff, 0x7f]),
      Buffer.from([0, 0, 1, 0, 0, 0]),
    ]);
    expect(head.length).toBe(50);
    expect(packKaku(g).toString('hex')).toBe(want.toString('hex'));
    expect(TL.giBin(new Uint8Array(packKaku(g))).m.get('1,0')).toEqual(['13', '14']);
  });
  it('枡 0本 → giBin で size 0', () => {
    expect(TL.giBin(new Uint8Array(packKaku(G([])))).size).toBe(0);
  });
  const NG = {
    負: [[-1, 0, ['13']]],
    '整数で ない': [[1.5, 0, ['13']]],
    'a 32768': [[32768, 0, ['13']]],
    'o 65536': [[0, 65536, ['13']]],
    '順で ない': [
      [1, 1, ['13']],
      [1, 0, ['13']],
    ],
    '2回': [
      [1, 1, ['13']],
      [1, 1, ['14']],
    ],
    '県が 1桁': [[1, 1, ['3']]],
    '県が 数': [[1, 1, [13]]],
    '県が 空': [[1, 1, []]],
    '枡が 配列で ない': [null],
  };
  for (const [k, c] of Object.entries(NG))
    it(`${k} → 投げる`, () => expect(() => packKaku(G(c))).toThrow(/kaku/));
  it('v 違い・srcs の 値が 数 → 投げる', () => {
    expect(() => packKaku(G([], { v: 2 }))).toThrow(/形/);
    expect(() => packKaku(G([], { srcs: { 13: 1 } }))).toThrow(/srcs/);
  });
  it('組 65536 → 通る／65537 → 投げる', () => {
    const P = (i) => String(i).padStart(2, '0');
    const mk = (n) =>
      G(
        Array.from({ length: n }, (_, i) => [
          Math.floor(i / 60000),
          i % 60000,
          [P(i % 100), P(Math.floor(i / 100) % 100), P(Math.floor(i / 10000))],
        ])
      );
    const g = TL.giBin(new Uint8Array(packKaku(mk(65536))));
    expect(g.combos).toBe(65536);
    expect(g.m.get('1,5535')).toEqual(['35', '55', '06']);
    expect(() => packKaku(mk(65537))).toThrow(/65536/);
  });
});

describe('CLI --pack', () => {
  let d;
  beforeAll(() => (d = fs.mkdtempSync(path.join(os.tmpdir(), 'kaku-bin-'))));
  afterAll(() => fs.rmSync(d, { recursive: true, force: true }));
  it('作る・2回目は OUT が 在るので exit 3', () => {
    const g = { v: 1, srcs: {}, cells: [[1, 2, ['13']]] };
    const f = path.join(d, 'k.json');
    const o = path.join(d, 'k.bin');
    fs.writeFileSync(f, JSON.stringify(g));
    const go = () => spawnSync(process.execPath, [KJS, '--pack', f, '--out', o]).status;
    expect(go()).toBe(0);
    expect(fs.readFileSync(o).equals(packKaku(g))).toBe(true);
    expect(go()).toBe(3);
  });
});

// T4：読む 側の 守りを 1つずつ 外した 写しは、外した 守りの 悪い 物を 通す＝上の 試験が 本当に 赤に なる 事
describe('T4 守りを 外すと 赤', () => {
  const SRC = fs
    .readFileSync(path.join(ROOT, 'js', 'jusho-tile.js'), 'utf8')
    .replace(/\r\n/g, '\n');
  const J = require(path.join(ROOT, 'js', 'jusho-kotae.js'));
  const load = (s) => {
    const m = { exports: {} };
    new Function('module', 'require', s)(m, () => J);
    return m.exports;
  };
  const cases = [
    ['順', 'K[i] <= prev || ', '', () => raw(HEAD, [5, 7, 6], IS)],
    ['I の 上', ' || I[i] >= nc', '', () => raw(HEAD, KS, [0, 2, 0])],
    [
      '長さ',
      ' || 12 + hl + n * 6 !== b.length',
      '',
      () => new Uint8Array([...raw(HEAD, KS, IS), 0]),
    ],
  ];
  for (const [k, a, b, f] of cases)
    it(k, () => {
      expect(SRC.split(a).length).toBe(2);
      expect(load(SRC).giBin(f())).toBe(null);
      expect(load(SRC.replace(a, b)).giBin(f())).not.toBe(null);
    });
});
