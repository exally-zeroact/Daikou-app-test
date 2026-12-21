// J3c-b1 v11b 要件6：parity の 点と 置き場の 4つの 形（中身の 答え合わせは CI の job parity）
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(__dirname, '..', '..');
const FX = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'parity', 'fixture.json'), 'utf8'));
const PT = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'parity', 'points.json'), 'utf8'));

describe('parity の 点', () => {
  it('fixture＝一式 B の 3県＋kaku・sha は 64桁・置き場は テスト', () => {
    expect(Object.keys(FX.files).sort()).toEqual([
      'kaku.json',
      'tile-18.dkjt',
      'tile-26.dkjt',
      'tile-29.dkjt',
    ]);
    for (const v of Object.values(FX.files)) expect(v).toMatch(/^[0-9a-f]{64}$/);
    expect(FX.kakuBinSha).toMatch(/^[0-9a-f]{64}$/); // S1b v5A：4つとは 別の 欄（parity-fetch が 作って 比べる）
    expect(FX.base).toBe(
      'https://khawdrnvssdenumbiwfg.supabase.co/storage/v1/object/public/jusho/f/'
    );
  });
  it('点は 300＝edge 100・border 100・g3 100（整数・同じ fixture で 作った）', () => {
    expect(PT.n).toBe(300);
    expect(PT.pts.length).toBe(300);
    expect(PT.fixture).toEqual(FX.files);
    const c = {};
    for (const q of PT.pts) {
      c[q.g] = (c[q.g] || 0) + 1;
      expect(Number.isInteger(q.la) && Number.isInteger(q.lo)).toBe(true);
    }
    expect(c).toEqual({ edge: 100, border: 100, g3: 100 });
    for (const p of ['18', '26', '29']) expect(PT.tenSha[p]).toMatch(/^[0-9a-f]{64}$/);
  });
});
