// ★住所の 点に 国土地理院「住居表示住所」の CSV を 戻さない 門★ 2026-12-17 J1
//   住所の 点は デジタル庁 ABR 住居表示（PDL1.0）から 作る（定め＝C:/Users/zeroa/reports/daikome_j1_2026-12-17.md）。
//   ★限り★ ABR の 位置は 地理院の 点と 座標が 同じ＝中身では 見分けられない。ここは 名と 字で 見る門：
//     (a) 2ファイルが 旧 GSI 版の blob に 戻っていない (b) data の 頭の 出典に 地理院・住居表示住所が 無い
//     (c) 作る 台本（scripts/build-address-points.js だけ）に --gsi が 無い (d) 号の 点が 59,000 以上（空の 作り直しを 止める）
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { blobId } from '../kinshi-ji.test.mjs';

const ROOT = path.resolve(__dirname, '..', '..');
const DATA = 'data/address-points-ehime.js';
const FIXTURE = 'tests/fixtures/address-points-imabari-gou.json';
const SCRIPT = 'scripts/build-address-points.js';
// 旧 GSI 版（59491f52b の blob の 頭16字）
const OLD = { [DATA]: '055fbbf767ea410d', [FIXTURE]: 'b5e933e58d046e56' };

function loadPoints(rel) {
  const w = {};
  new Function('window', fs.readFileSync(path.join(ROOT, rel), 'utf8'))(w);
  return Object.values(w)[0];
}

describe('住所の 点に 地理院の 住居表示住所を 戻さない', () => {
  it('(a) 旧 GSI 版の 中身に 戻っていない', () => {
    for (const [rel, old] of Object.entries(OLD)) expect(blobId(ROOT, rel), rel).not.toBe(old);
  });

  it('(b) data/address-points-* の 頭の 出典に 地理院・住居表示住所が 無い', () => {
    const files = fs
      .readdirSync(path.join(ROOT, 'data'))
      .filter((f) => f.startsWith('address-points-'));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const atama = fs
        .readFileSync(path.join(ROOT, 'data', f), 'utf8')
        .split('\n')
        .slice(0, 3)
        .join('\n');
      expect(atama, f).toMatch(/アドレス・ベース・レジストリ/);
      expect(atama, f).not.toMatch(/国土地理院|住居表示住所/);
    }
  });

  it('(c) 作る 台本に --gsi が 無い', () => {
    const s = fs.readFileSync(path.join(ROOT, SCRIPT), 'utf8');
    expect(s).not.toMatch(/--gsi\b|args\.gsi|args\['gsi'\]/);
    expect(s).toMatch(/abr-rsdt-pos/);
  });

  it('(d) 号の 点が 59,000 以上・町が 200 以上', () => {
    const p = loadPoints(DATA);
    expect(p.g.length / 3).toBeGreaterThanOrEqual(59000);
    expect(p.towns.length).toBeGreaterThanOrEqual(200);
  });
});
