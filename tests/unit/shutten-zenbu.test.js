// ★出典の 頁（shutten.html）が 配る データの 出どころを 全部 載せているか★ 2026-12-17
//   コンサル・司さん「売る時に違法にあたるものはないか」。PDL1.0／ODbL／国交省の 規約は 出典と 加工した 事の 表示が 要る。
//   data/ の 各種類の 頭の 出典の 行（出典: / Source: / ©）から 出どころを 読み、頁に その名が 在るかを 数える。
//   データを 足した・出どころを 変えた 時に 頁を 直し忘れたら ここが 赤に なる。
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '..', '..');
// 頁の 字は 改行・空白を 1つに 縮めて 見る（整形で 折り返しても 画面の 字は 同じ）
const PAGE = fs.readFileSync(path.join(ROOT, 'shutten.html'), 'utf8').replace(/[ \t\r\n]+/g, ' ');
const TERMS = fs.readFileSync(path.join(ROOT, 'terms.html'), 'utf8');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

// 頭の 字 → 頁に 要る 名
const KAZOKU = [
  [/OpenStreetMap|\bOSM\b|osm\.pbf|Geofabrik/, 'OpenStreetMap'],
  [/国土数値情報/, '国土数値情報'],
  [/位置参照情報/, '街区レベル位置参照情報　国土交通省'],
  [/国土地理院/, '国土地理院'],
  [/アドレス・ベース・レジストリ/, 'アドレス・ベース・レジストリ'],
  [/Geoshape|国勢調査町丁/, 'Geoshape'],
  [/産総研|産業技術総合研究所/, '産業技術総合研究所'],
  [/EMIS/, 'EMIS'],
  [/警察庁/, '警察庁'],
];
// 頭に 出典の 行が 無い 種類（作る 台本で 確かめた 出どころ）
const ATAMA_NASHI = {
  poi: ['OpenStreetMap'],
  tunnels: ['OpenStreetMap'],
  bridges: ['OpenStreetMap'],
  'road-attrs': ['国土数値情報', 'OpenStreetMap'],
  'road-graph-backbone': ['OpenStreetMap'],
};

function shurui() {
  const m = new Map();
  for (const f of fs.readdirSync(path.join(ROOT, 'data'))) {
    if (!f.endsWith('.js')) continue;
    const k = f.replace(/-[a-z]+\.js$/, '').replace(/\.js$/, '');
    if (!m.has(k)) m.set(k, f);
  }
  return m;
}

describe('出典の 頁', () => {
  it('配る データの 種類ごとに 出どころの 名が 頁に 在る', () => {
    const nai = [];
    let kazu = 0;
    for (const [k, f] of shurui()) {
      const atama = fs.readFileSync(path.join(ROOT, 'data', f), 'utf8').slice(0, 3000);
      const kakare = atama
        .split('\n')
        .filter((l) => /出典|Source|source|©/.test(l))
        .join('\n');
      const iru = KAZOKU.filter(([re]) => re.test(kakare)).map(([, n]) => n);
      for (const n of ATAMA_NASHI[k] || []) iru.push(n);
      if (iru.length) kazu++;
      for (const n of iru) if (!PAGE.includes(n)) nai.push(`${k}: ${n}`);
    }
    expect(nai, '頁に 無い 出どころ').toEqual([]);
    expect(kazu).toBeGreaterThan(20); // 種類を 読めて いない（頭の 形が 変わった）を 見逃さない
  });

  it('住所の 点の 出どころ（加工した 事・PDL1.0・法務省）', () => {
    expect(PAGE).toContain('公共データ利用規約 第1.0版');
    expect(PAGE).toContain('「登記所備付地図データ 今治市」（法務省）');
    expect(PAGE).toContain('© OpenStreetMap contributors');
    expect(PAGE).toContain('https://www.openstreetmap.org/copyright');
    expect(PAGE.match(/加工して作成/g).length).toBeGreaterThanOrEqual(10);
  });

  it('利用規約は ABR を CC BY 4.0 と 書かず 出典の 頁へ つなぐ', () => {
    expect(TERMS).not.toMatch(/アドレス・ベース・レジストリ」（CC/);
    expect(TERMS).toContain('href="shutten.html"');
  });

  it('設定の 下から 出典の 頁へ 行ける', () => {
    expect(INDEX).toMatch(/href="shutten\.html"[^>]*>出典<\/a/);
  });
});
