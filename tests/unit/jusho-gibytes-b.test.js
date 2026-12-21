// ★紙B giBytes（枡ごとに 字・配列を 作らない 読み）の 試験★ 2026-12-22
//   定め＝C:/Users/zeroa/reports/daikome_s1b_paperB_kaku_2026-12-22.md（## Tests T2）。期待は 紙から 手で 書いた
import { describe, it, expect } from 'vitest';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(__dirname, '..', '..');
const TL = require(path.join(ROOT, 'js', 'jusho-tile.js'));

const enc = (s) => new Uint8Array(Buffer.from(s));
const gi = (grid, h) => TL.giBytes(enc(JSON.stringify(grid)), h);
const G = (cells) => ({ v: 1, srcs: {}, cells });

describe('紙B T2 giBytes', () => {
  it('枡 0 本 → 読める・size 0', () => {
    const g = gi(G([]));
    expect(g).not.toBe(null);
    expect(g.size).toBe(0);
    expect(g.combos).toBe(0);
    expect(g.m.get('1,2')).toBeUndefined();
  });
  it('同じ 枡 2回 → null（並びが 離れていても）', () => {
    expect(
      gi(
        G([
          [5, 6, ['13']],
          [1, 2, ['13']],
          [5, 6, ['14']],
        ])
      )
    ).toBe(null);
  });
  it('組 65536 → 読める／65537 → null', () => {
    const mk = (k) => {
      const c = [];
      for (let i = 0; i < k; i++) c.push([Math.floor(i / 60000), i % 60000, ['p' + i]]);
      return G(c);
    };
    const g = gi(mk(65536));
    expect(g).not.toBe(null);
    expect(g.combos).toBe(65536);
    expect(g.m.get('1,5535')).toEqual(['p65535']);
    expect(gi(mk(65537))).toBe(null);
  });
  it('a=32768・o=65536・負 → null／端 32767,65535 は 読める', () => {
    expect(gi(G([[32768, 0, ['13']]]))).toBe(null);
    expect(gi(G([[0, 65536, ['13']]]))).toBe(null);
    expect(gi(G([[-1, 0, ['13']]]))).toBe(null);
    const g = gi(G([[32767, 65535, ['47']]]));
    expect(g.m.get('32767,65535')).toEqual(['47']);
  });
  it('後ろに 1 バイト → null', () => {
    expect(TL.giBytes(enc(JSON.stringify(G([[1, 2, ['13']]])) + '\n'))).toBe(null);
  });
  it('県の 字に "]]" が 在る（多く 数える 側）→ 読める・答え 同じ', () => {
    const g = gi(
      G([
        [1, 2, [']]', '13']],
        [1, 3, ['13']],
      ])
    );
    expect(g.size).toBe(2);
    expect(g.m.get('1,2')).toEqual([']]', '13']);
    expect(g.m.get('1,3')).toEqual(['13']);
  });
  it('hash が 全部 ぶつかる（hashFn=()=>0）→ 組は バイトで 分かれる', () => {
    const cells = [
      [1, 1, ['13']],
      [1, 2, ['14']],
      [1, 3, ['13', '14']],
      [1, 4, ['14']],
    ];
    const g = gi(G(cells), () => 0);
    expect(g.combos).toBe(3);
    for (const c of cells) expect(g.m.get(c[0] + ',' + c[1])).toEqual(c[2]);
  });
  it('join で 同じに なる 3組 → 別の 組（紙B の 決めた 違い）', () => {
    const cells = [
      [1, 1, ['a,b']],
      [1, 2, ['a', 'b']],
      [1, 3, []],
      [1, 4, ['']],
      [1, 5, ['', '']],
      [1, 6, [',']],
    ];
    const g = gi(G(cells));
    expect(g.combos).toBe(6);
    for (const c of cells) expect(g.m.get(c[0] + ',' + c[1])).toEqual(c[2]);
  });
  it('並べ替え：入れた 順に 関わらず 引ける・bytes＝枡×6', () => {
    const cells = [];
    for (let i = 0; i < 500; i++)
      cells.push([(i * 7919) % 30000, (i * 104729) % 65000, [String(i % 47)]]);
    const g = gi(G(cells));
    expect(g.size).toBe(500);
    expect(g.bytes).toBe(500 * 6);
    for (const c of cells) expect(g.m.get(c[0] + ',' + c[1])).toEqual(c[2]);
  });
});
