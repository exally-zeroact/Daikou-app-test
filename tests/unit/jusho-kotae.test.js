// ★住所の 町を 点から 決める 芯（J2）の 試験★ 2026-12-17
//   定め＝C:/Users/zeroa/reports/daikome_j2_2026-12-17.md（v2）。部品＝js/jusho-kotae.js・台本＝scripts/build-jusho-ten.js
//   (a) 町の字＝ABR の CSV（自分の 出力で ない 正解）と 今の 地図を 表で 寄せて 全部 合う
//   (b) 整数の 距離＝紙の 手計算 (c) 同点・15m の 境・80m の 外 (d) 黒田 72 か所→郷桜井（司さんの 例） (e) 台本の 門
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(__dirname, '..', '..');
const J = require(path.join(ROOT, 'js', 'jusho-kotae.js'));
const T = require(path.join(ROOT, 'scripts', 'build-jusho-ten.js'));
const TAIOU = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'jusho-machi-taiou.json'), 'utf8')
);

function polygons(pref) {
  const w = {};
  new Function(
    'window',
    fs.readFileSync(path.join(ROOT, 'data', 'town-polygons-' + pref + '.js'), 'utf8')
  )(w);
  return w['TOWN_POLYGONS_' + pref.toUpperCase()].items;
}

describe('(a) 町の字＝ABR 公式（S1 決め A）と 今の 地図を 対応表で 寄せる', () => {
  const rows = T.readCsv(
    fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'mt_town_382027.csv'), 'utf8'),
    T.H.mtTown,
    'mt_town'
  );
  const abr = new Set(rows.filter((r) => !r[34]).map((r) => J.townKey(r[9], r[12], r[15], r[18])));
  const poly = new Set(
    polygons('ehime')
      .filter((it) => it.c === '今治市')
      .map((it) => J.townKey(it.c, '', it.n, ''))
  );

  it('今治 ABR 221 町・多角形 218 町（測った 数）', () => {
    expect(abr.size).toBe(221);
    expect(poly.size).toBe(218);
  });
  it('多角形の 町は 全部 ABR か 表で 寄る・寄った 先は 全部 ABR に 在る', () => {
    for (const p of poly) expect(abr.has(TAIOU[p] || p), p).toBe(true);
  });
  it('表は 今治 4 組だけ・左は 多角形に 在り ABR に 無い', () => {
    expect(Object.keys(TAIOU).length).toBe(4);
    for (const [l, r] of Object.entries(TAIOU)) {
      expect(poly.has(l), l).toBe(true);
      expect(abr.has(l), l).toBe(false);
      expect(abr.has(r), r).toBe(true);
    }
  });
  it('ABR だけの 町は 八町・大浜・蔵敷 の 3 つ', () => {
    const yoseta = new Set([...poly].map((p) => TAIOU[p] || p));
    expect([...abr].filter((a) => !yoseta.has(a)).sort()).toEqual(
      ['今治市八町', '今治市大浜', '今治市蔵敷'].sort()
    );
  });
  it('ヶ は ヶ の まま（ケ に 寄せない）', () => {
    expect(abr.has('今治市宮ヶ崎')).toBe(true);
    expect(abr.has('今治市郷六ヶ内町')).toBe(true);
    expect(J.townKey('今治市', '', '宮ヶ崎', '')).toBe('今治市宮ヶ崎');
  });
  it('政令市は 区を 付ける・丁目は 切る', () => {
    expect(J.townKey('松山市', '', '石手', '３丁目')).toBe('松山市石手');
    expect(J.townKey('札幌市', '中央区', '大通西', '一丁目')).toBe('札幌市中央区大通西');
  });
  it('sameTown＝表で 寄せて 同じ・表が 無ければ 違う 字は 違う', () => {
    expect(J.sameTown('今治市宮ケ崎', '今治市宮ヶ崎', TAIOU)).toBe(true);
    expect(J.sameTown('今治市玉川町竜岡上', '今治市玉川町龍岡上', TAIOU)).toBe(true);
    expect(J.sameTown('今治市宮ケ崎', '今治市宮ヶ崎', {})).toBe(false);
    expect(J.sameTown('今治市玉川町竜岡上', '今治市玉川町龍岡下', TAIOU)).toBe(false);
    expect(J.sameTown(null, '今治市', TAIOU)).toBe(false);
  });
});

describe('(b) 整数の 距離（S6 手計算）', () => {
  it('kx の 表＝帯 3406 で 54290・日本の 外は null', () => {
    expect(J.kxOf(3406000)).toBe(54290);
    expect(J.kxOf(1999999)).toBe(null);
    expect(J.kxOf(4600000)).toBe(null);
    for (const k of J.KX) expect(Number.isInteger(k)).toBe(true);
  });
  it('q(3406000,13299000) p(3406050,13299060)：D2 21348073000000・d 78.48245986957137 で 80m の 内', () => {
    const kx = J.kxOf(3406000);
    const dx = (13299060 - 13299000) * kx;
    const dy = (3406050 - 3406000) * 65536;
    expect(dx).toBe(3257400);
    expect(dy).toBe(3276800);
    expect(dx * dx + dy * dy).toBe(21348073000000);
    expect((Math.sqrt(dx * dx + dy * dy) / 65536) * 1.1132).toBe(78.48245986957137);
    expect(
      J.decide({ la: 3406000, lo: 13299000 }, [{ la: 3406050, lo: 13299060, t: 'A' }])
    ).toEqual({ t: 'A', how: 'w7' });
  });
  it('1km の 点は 箱で 外れる（null）', () => {
    expect(J.decide({ la: 3406000, lo: 13299000 }, [{ la: 3406900, lo: 13299000, t: 'A' }])).toBe(
      null
    );
  });
});

describe('(c) 決め（J3b1d v1.1 要件1・H15 から 替えた）', () => {
  const q = { la: 3400000, lo: 13300000 };
  const P = (dla, t) => ({ la: q.la + dla, lo: q.lo, t });
  it('定数＝近い 7 点・65%', () => {
    expect(J.K7).toBe(7);
    expect(J.SHARE).toBe(0.65);
  });
  it('80m の 外だけ → null・整数で ない q → null', () => {
    expect(J.decide(q, [{ la: 3400073, lo: 13300000, t: 'A' }])).toBe(null); // 81.3m
    expect(J.decide({ la: 3400000.5, lo: 13300000 }, [{ la: 3400000, lo: 13300000, t: 'A' }])).toBe(
      null
    );
  });
  it('(a) 同じ 座標の 点が 1つの 町 → その 町（周りが 他の 町ばかりでも）', () => {
    const pts = [P(0, 'B'), P(1, 'A'), P(-1, 'A'), P(2, 'A'), P(-2, 'A'), P(3, 'A'), P(-3, 'A')];
    expect(J.decide(q, pts)).toEqual({ t: 'B', how: 'exact' });
    expect(J.decide(q, pts.slice().reverse())).toEqual({ t: 'B', how: 'exact' });
  });
  it('(b) 同じ 座標に 2 町 → その 2 町の どちらか・割合が 65% 未満でも null に しない', () => {
    // D2=0 に A・B（G1 の 重なり）＋近くに C が 5 点＝C は 数えない。A と B は 同じ 重み → 町名の 小さい方 A
    const pts = [P(0, 'B'), P(0, 'A'), P(1, 'C'), P(-1, 'C'), P(2, 'C'), P(-2, 'C'), P(3, 'C')];
    expect(J.decide(q, pts)).toEqual({ t: 'A', how: 'exact2' });
    expect(J.decide(q, pts.slice().reverse())).toEqual({ t: 'A', how: 'exact2' });
    // B が D2=0 に 2 点 → B の 重みが 大きい
    expect(J.decide(q, [P(0, 'A'), P(0, 'B'), P(0, 'B')])).toEqual({ t: 'B', how: 'exact2' });
  });
  it('(c) 65% の 境：すぐ 上 → 答える・すぐ 下 → null（手で 選んだ 並び・割合は 試験の 中で 数え直す）', () => {
    const lay = (a, b) =>
      [0, 1, 2, 3].map((i) => P(a + i, 'A')).concat([0, 1, 2].map((i) => P(-(b + i), 'B')));
    const share = (pts) => {
      const ds = pts
        .map((p) => ({ d: Math.abs(p.la - q.la) * 1.1132, t: p.t }))
        .sort((u, v) => u.d - v.d);
      let tot = 0;
      let wa = 0;
      for (const x of ds.slice(0, 7)) {
        tot += 1 / (x.d + 3);
        if (x.t === 'A') wa += 1 / (x.d + 3);
      }
      return wa / tot;
    };
    const hi = lay(10, 16); // A 11.1〜14.5m・B 17.8〜20.0m
    const lo = lay(13, 20);
    expect(share(hi)).toBeGreaterThan(0.65);
    expect(share(hi)).toBeLessThan(0.652);
    expect(share(lo)).toBeLessThan(0.65);
    expect(share(lo)).toBeGreaterThan(0.648);
    expect(J.decide(q, hi)).toEqual({ t: 'A', how: 'w7' });
    expect(J.decide(q, lo)).toBe(null);
  });
  it('8 点目は 数えない', () => {
    // 近い 7 点＝A 5・B 2（A 71%）→ A。8〜12 点目の B を 数えたら A は 65% 未満
    const pts = [1, 2, 3, 4, 5]
      .map((i) => P(20 + i, 'A'))
      .concat([6, 7, 8, 9, 10, 11, 12].map((i) => P(20 + i, 'B')));
    expect(J.decide(q, pts)).toEqual({ t: 'A', how: 'w7' });
  });
  it('同じ 重みの 2 町 → 町名の 小さい方…だが 50% は 65% 未満 → null（迷う＝今の 道）', () => {
    const pts = [P(5, 'B'), P(-5, 'A')];
    expect(J.decide(q, pts)).toBe(null);
    expect(J.decide(q, pts.slice().reverse())).toBe(null);
  });
  it('並びを 逆にしても 同じ 答え', () => {
    const pts = [P(10, 'A'), P(11, 'A'), P(12, 'A'), P(-20, 'B'), P(13, 'A'), P(30, 'C')];
    expect(J.decide(q, pts)).toEqual(J.decide(q, pts.slice().reverse()));
    expect(J.decide(q, pts).t).toBe('A');
  });
});

describe('(d) 黒田 72 か所 → 今治市郷桜井（司さんの 例）', () => {
  const fx = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'jusho-ten-kuroda.json'), 'utf8')
  );
  const pts = fx.pts.map((p) => ({ la: p[0], lo: p[1], t: fx.towns[p[2]] }));
  it('4/8/12m × 24 方向 = 72/72', () => {
    const [cla, clo] = fx.center;
    let n = 0;
    const got = {};
    for (const r of [4, 8, 12])
      for (let k = 0; k < 24; k++) {
        const a = (k * 15 * Math.PI) / 180;
        const q2 = {
          la: cla + Math.round((r * Math.cos(a)) / 1.1132),
          lo: clo + Math.round((r * Math.sin(a)) / 1.1132 / Math.cos((34.008427 * Math.PI) / 180)),
        };
        const x = J.decide(q2, pts);
        const t = x ? x.t : 'null';
        got[t] = (got[t] || 0) + 1;
        n++;
      }
    expect(n).toBe(72);
    expect(got).toEqual({ 今治市郷桜井: 72 });
  });
});

describe('(e) 台本 build-jusho-ten.js の 門', () => {
  const town = (id, city, ward, oaza, chome, ablt) => {
    const r = new Array(38).fill('');
    r[0] = '382027';
    r[1] = id;
    r[3] = '愛媛県';
    r[9] = city;
    r[12] = ward;
    r[15] = oaza;
    r[18] = chome;
    r[34] = ablt || '';
    return r.join(',');
  };
  const rsdtRow = (id, n, ablt) => {
    const r = new Array(22).fill('');
    [r[0], r[1], r[2], r[3], r[19]] = ['382027', id, '001', n, ablt || ''];
    return r.join(',');
  };
  const posRow = (id, n, lon, lat, srid) => {
    const r = new Array(15).fill('');
    [r[0], r[1], r[2], r[3], r[7], r[8], r[9]] = [
      '382027',
      id,
      '001',
      n,
      lon,
      lat,
      srid || 'EPSG:6668',
    ];
    return r.join(',');
  };
  const base = () => ({
    mtTown: [
      T.H.mtTown,
      town('0001', '今治市', '', '阿方', ''),
      town('0002', '今治市', '', '宮ヶ崎', ''),
      town('0003', '今治市', '', '旧町', '', '2020-01-01'),
    ].join('\n'),
    rsdt: [
      T.H.rsdt,
      rsdtRow('0001', '001'),
      rsdtRow('0002', '002'),
      rsdtRow('0001', '003', '2020-01-01'),
    ].join('\n'),
    rsdtPos: [
      T.H.rsdtPos,
      posRow('0001', '001', '133.000004', '34.000005'),
      posRow('0002', '002', '133.000004', '34.000005'),
      posRow('0001', '003', '133.1', '34.1'),
    ].join('\n'),
    parcel: T.H.parcel,
    parcelPos: T.H.parcelPos,
    mlit: null,
    polygons: [
      { c: '今治市', n: '阿方' },
      { c: '今治市', n: '宮ケ崎' },
      { c: '松山市', n: '石手' },
    ],
    taiou: { 今治市宮ケ崎: '今治市宮ヶ崎' },
  });
  const mon = (f) => {
    try {
      f();
    } catch (e) {
      return e.code === 3 ? e.message.slice(0, 2) : 'other:' + e.message;
    }
    return 'ok';
  };

  it('正しい 材料は 通る・廃止は 捨てる・同じ 座標の 2 町は 1 点（住居表示 同士は 町名の 小さい方）', () => {
    const r = T.build(base());
    expect(r.counts.mtTown).toBe(2);
    expect(r.counts.mtTownHaishi).toBe(1);
    expect(r.counts.rsdtHaishi).toBe(1);
    expect(r.counts.kasanariChigau).toBe(1);
    expect(r.pts).toEqual([[3400001, 13300000, 0]]);
    expect(r.towns).toEqual([['今治市宮ヶ崎', '今治市阿方'].sort()[0]]);
    expect(r.abrDake).toEqual([]);
  });
  it('門①：見出しが 1 つ 違う', () => {
    const s = base();
    s.rsdtPos = s.rsdtPos.replace('rep_lon', 'lon');
    expect(mon(() => T.build(s))).toBe('門①');
  });
  it('門②：座標の 系が EPSG:6668 で ない', () => {
    const s = base();
    s.rsdtPos = s.rsdtPos.replace('34.000005,EPSG:6668', '34.000005,EPSG:4612');
    expect(mon(() => T.build(s))).toBe('門②');
  });
  it('門③：多角形の 町が ABR にも 表にも 無い', () => {
    const s = base();
    s.polygons.push({ c: '今治市', n: '無い町' });
    expect(mon(() => T.build(s))).toBe('門③');
    const s2 = base();
    s2.taiou = {};
    expect(mon(() => T.build(s2))).toBe('門③');
  });
  it('門④：表の 左が 多角形に 無い・右が ABR に 無い', () => {
    const s = base();
    s.taiou['今治市竜岡上'] = '今治市宮ヶ崎';
    expect(mon(() => T.build(s))).toBe('門④');
    const s2 = base();
    s2.taiou['今治市宮ケ崎'] = '今治市龍岡上';
    expect(mon(() => T.build(s2))).toBe('門④');
  });
  // 器＝本物の 国交省 今治 CSV（Shift_JIS のまま）の 見出し＋菊間町田之尻 1 行＋阿方 2 行（同じ 座標）
  const MLIT = fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'mlit-mini-sjis.csv'));
  it('国交省：合う 町は 点に・合わない 町は 配らず「町名：行数」・同じ 座標＋同じ 町は 1 点', () => {
    const s = base();
    s.mlit = MLIT;
    const r = T.build(s);
    expect(r.counts.mlit).toBe(2);
    expect(r.counts.mlitAwanai).toBe(1);
    expect(r.awanai).toEqual({ 今治市菊間町田之尻: 1 });
    expect(r.counts.kasanariOnaji).toBe(1);
    expect(r.towns).toContain('今治市阿方');
    const ti = r.towns.indexOf('今治市阿方');
    expect(r.pts).toContainEqual([3406265, 13296199, ti]);
  });
  it('国交省：県が 一覧（愛媛・香川）の 外なら 使わず 数だけ（JGD2000）', () => {
    const s = base();
    s.mtTown = s.mtTown.replace(/愛媛県/g, '高知県');
    s.mlit = MLIT;
    const r = T.build(s);
    expect(r.counts.mlit).toBe(0);
    expect(r.counts.mlitKen).toBe(3);
  });
  it('国交省：Shift_JIS で 読めない・UTF-8 の まま → 門①', () => {
    const s = base();
    s.mlit = Buffer.from([0x82, 0xa0, 0xff, 0xff]);
    expect(mon(() => T.build(s))).toBe('門①');
    const s2 = base();
    s2.mlit = Buffer.from(new TextDecoder('shift_jis').decode(MLIT), 'utf8');
    expect(mon(() => T.build(s2))).toBe('門①');
  });
  it('decToInt：浮動を 通さず 6 桁目で 四捨五入', () => {
    expect(T.decToInt('34.076335606')).toBe(3407634);
    expect(T.decToInt('34.000004')).toBe(3400000);
    expect(T.decToInt('34.000005')).toBe(3400001);
    expect(T.decToInt('133')).toBe(13300000);
    expect(T.decToInt('133.1')).toBe(13310000);
    expect(T.decToInt('-1')).toBe(null);
    expect(T.decToInt('1e5')).toBe(null);
  });
  it('--out が data/ の 中なら exit 2（J2 は 配らない）', () => {
    const r = spawnSync(
      process.execPath,
      [
        path.join(ROOT, 'scripts', 'build-jusho-ten.js'),
        '--mt-town',
        'x',
        '--abr-rsdt',
        'x',
        '--abr-rsdt-pos',
        'x',
        '--abr-parcel',
        'x',
        '--abr-parcel-pos',
        'x',
        '--pref',
        'ehime',
        '--taiou',
        'x',
        '--out',
        path.join(ROOT, 'data', 'x.json'),
      ],
      { encoding: 'utf8' }
    );
    expect(r.status).toBe(2);
  });
  // J4c v2 要件4（2026-12-21）：J2 の「読まない」は 終わり。index.html・sw.js が 読む（順は jusho-tsunagu-j4c.test.js）
  it('部品は J4c から index.html・sw.js が 読む', () => {
    for (const f of ['index.html', 'sw.js'])
      expect(fs.readFileSync(path.join(ROOT, f), 'utf8').includes('jusho-kotae')).toBe(true);
  });
});
