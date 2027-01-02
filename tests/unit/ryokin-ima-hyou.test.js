// ★★「今の料金表」の 行だけを 読んで 出した 額が、計算（FareCalc.keisan）と 1円も 違わない★★ 2027-01-02（HYOU）
//   前は 段・待ち時間・一番安い・単位・手の割増 が 表に 出ず、掛からない 期間が 出ていた。
//   掛ける 順は 表に 書かない（説明の 字を 増やさない）ので ここで 決める：
//     距離 → 自動の 割増 × 手の 割増 → 待ち時間を 足す → 一番安い・高い → 料金の単位で 四捨五入
const fs = require('fs');
const path = require('path');
const Store = require('../../js/fare-config-store.js');
const FareCalc = require('../../js/fare-calc.js');
const HTML = fs
  .readFileSync(path.join(__dirname, '../../ryokinhyou.html'), 'utf8')
  .replace(/\r\n/g, '\n');

// 画面の 台本から 関数を 1つずつ 抜く（写しを 作らない）
function nuku(na) {
  const a = HTML.indexOf('\n        function ' + na + '(');
  if (a < 0) throw new Error('画面に ' + na + ' が 無い');
  const b = HTML.indexOf('\n        }', a);
  return HTML.slice(a, b + 10);
}
const SRC = ['yen', 'km', 'gotoJi', 'hiJi', 'esc', 'imaGyou'].map(nuku).join('\n');
const tsukuru = (F, S) =>
  new Function('FareCalc', 'window', SRC + '\nreturn imaGyou;')(F, { FareConfigStore: S });
const imaGyou = tsukuru(FareCalc, Store);
const ji = (rows) => rows.map((g) => g.map((x) => x.replace(/<\/?(wbr|span)>/g, '')).join('|'));
const hyou = (c, f) => ji((f || imaGyou)(c));

const MOTO = {
  base_fare: 1300,
  base_distance_m: 2000,
  add_fare: 100,
  add_distance_m: 500,
  rounding: 1,
  tiers: [],
  tiersEnabled: false,
  minFare: null,
  maxFare: null,
  wait: { enabled: false, freeMins: 10, ratePerMin: 45 },
  surcharges: [],
  autoSurcharges: {},
};
const mono = (o) => JSON.parse(JSON.stringify({ ...MOTO, ...o }));
const DAN2 = [
  { from_m: 2000, to_m: 10000, add_distance_m: 500, add_fare: 100 },
  { from_m: 10000, to_m: null, add_distance_m: 700, add_fare: 200 },
];
const DAN_TOCHUU = [{ from_m: 2000, to_m: 3100, add_distance_m: 500, add_fare: 100 }];

// ── 表の 字だけを 読む 人 ─────────────────────────
const en = (s) => Number(s.replace(/[,円]/g, ''));
const bai = (s) =>
  s.endsWith('%引き') ? 1 - Number(s.slice(0, -3)) / 100 : 1 + Number(s.slice(0, -2)) / 100;
const metoru = (s) => Number(s.replace('km', '')) * 1000;
function yomu(rows) {
  const r = { agaru: [], auto: [], te: [] };
  for (const g of rows) {
    const [na, a, h] = g.split('|');
    if (na === '基本料金') Object.assign(r, { ki: en(a), made: metoru(h.replace('まで', '')) });
    else if (na === '上がる料金') {
      const m = /^(?:([\d.]+km)〜([\d.]+km)? )?([\d,]+)mごと$/.exec(h);
      r.agaru.push({
        kara: m[1] ? metoru(m[1]) : null,
        made: m[2] ? metoru(m[2]) : Infinity,
        goto: en(m[3]),
        en: en(a),
      });
    } else if (na === '待ち時間の料金') {
      const m = /^(?:([\d.]+)分を過ぎて)?1分あたり$/.exec(h);
      r.machi = { muryo: Number(m[1] || 0), en: en(a) };
    } else if (na === '一番安い料金') r.min = en(a);
    else if (na === '一番高い料金') r.max = en(a);
    else if (na === '料金の単位（四捨五入）') r.tani = en(a);
    else if (na === '割増の日の決め方') r.hi = a;
    else if (na === '割増が重なった時') r.kasane = a;
    else if (/運転手が押した時|最初から付く/.test(h)) r.te.push(bai(a));
    else r.auto.push({ h, bai: bai(a) });
  }
  return r;
}
const nihon = (d) => new Date(d.getTime() + 9 * 3600e3);
const futa = (s) =>
  s
    .split('/')
    .map((v) => v.padStart(2, '0'))
    .join('-');
function ataru(h, ima, hajime, r) {
  const hi = nihon(r.hi === '走った時の日' ? ima : hajime);
  if (h === '土・日') return [0, 6].includes(hi.getUTCDay());
  const j = /^(\d+)時〜(\d+)時$/.exec(h);
  if (j) {
    const t = nihon(ima).getUTCHours();
    const [f, o] = [Number(j[1]), Number(j[2])];
    return f <= o ? t >= f && t < o : t >= f || t < o;
  }
  const iso = hi.toISOString().slice(0, 10);
  const [f, o] = h.split('〜').map(futa);
  const d = f.length > 5 ? iso : iso.slice(5);
  return f <= o ? d >= f && d <= o : d >= f || d <= o;
}
function gaku(r, m, sec, te, ima, hajime) {
  let f = r.ki;
  for (const t of r.agaru) {
    const kara = t.kara == null ? r.made : t.kara;
    const e = Math.min(m, t.made);
    if (e > kara) f += Math.ceil((e - kara) / t.goto) * t.en;
  }
  const li = r.auto.filter((x) => ataru(x.h, ima, hajime, r)).map((x) => x.bai);
  let k = 1;
  if (li.length) {
    if (r.kasane === '一番高い割増だけ') k = Math.max(...li);
    else if (r.kasane === '増えた分を足す') k = li.reduce((s, x) => s + (x - 1), 1);
    else k = li.reduce((s, x) => s * x, 1);
  }
  f *= k;
  if (te) r.te.forEach((x) => (f *= x));
  if (r.machi) f += Math.max(0, sec / 60 - r.machi.muryo) * r.machi.en;
  if (r.min && f < r.min) f = r.min;
  if (r.max && f > r.max) f = r.max;
  const u = r.tani || 1;
  return Math.round(f / u) * u;
}

const AUTO = [
  {},
  { winter: 1.1 },
  { night: 1.2, winter: 1.1 },
  { night: 1.2, weekend: 1.1, winter: 1.25 },
  { weekend: 0.9, night: 1 },
  { weekend: 1.0825 },
  { kikan: [1.2, '08-01', '08-31'] },
  { kikan: [1.2, '8/1', '8/31'] },
  { kikan: [0.5, '08-01', '08-31'] },
  { night: 1.2, kikan: [1.3, '2027-08-01', '2027-08-31'] },
];
function autoS(x, kasanari, hiNoKijun) {
  const a = { kasanari, hiNoKijun };
  if (x.night) a.night = { enabled: true, from: 22, to: 5, rate: x.night };
  if (x.weekend) a.weekend = { enabled: true, rate: x.weekend };
  if (x.winter) a.winter = { enabled: true, from: '12-15', to: '03-15', rate: x.winter };
  if (x.kikan) a.kikan = [{ name: 'GW', rate: x.kikan[0], from: x.kikan[1], to: x.kikan[2] }];
  return a;
}
// [仕事の 始め, 走った 時]（2027-01-08 は 金曜）
const TOKI = [
  ['2027-01-09T20:00:00', '2027-01-09T23:00:00'],
  ['2027-01-08T20:00:00', '2027-01-09T01:00:00'],
  ['2027-07-31T20:00:00', '2027-08-01T01:00:00'],
  ['2027-08-10T11:00:00', '2027-08-10T12:00:00'],
].map((x) => x.map((s) => new Date(s + '+09:00')));
const TE = [
  [],
  [
    { id: 'a', name: '急ぎ', rate: 1.2 },
    { id: 'a', name: '2つ目', rate: 3 },
    { id: 'b', name: '字', rate: '1.5' },
    { id: 'c', name: '負', rate: -0.5 },
    { name: '番号なし', rate: 2 },
  ],
];

it('総当たり＝表の 行だけで 出した 額が 計算と 全部 同じ', () => {
  let n = 0;
  const chigau = [];
  for (const tiers of [[], DAN2, DAN_TOCHUU])
    for (const rounding of [1, 10, 100, 500])
      for (const [minFare, maxFare] of [
        [null, null],
        [1340, null],
        [null, 5555],
        [1340, 5555],
      ])
        for (const machi of [false, true])
          for (const x of AUTO)
            for (const kasanari of [undefined, 'ookii', 'tasu'])
              for (const hi of [undefined, 'hashitta'])
                for (const surcharges of TE) {
                  const c = mono({
                    tiers,
                    tiersEnabled: tiers.length > 0,
                    rounding,
                    minFare,
                    maxFare,
                    wait: { enabled: machi, freeMins: 10, ratePerMin: 45 },
                    surcharges,
                    autoSurcharges: autoS(x, kasanari, hi),
                  });
                  const r = yomu(hyou(c));
                  const ids = new Set(surcharges.map((s) => s.id).filter(Boolean));
                  for (const [hajime, ima] of TOKI)
                    for (const [m, sec] of [
                      [1000, 720],
                      [2001, 15],
                      [3101, 0],
                      [10001, 90],
                      [25000, 750],
                    ]) {
                      n++;
                      const a = gaku(r, m, sec, ids.size > 0, ima, hajime);
                      const b = FareCalc.keisan(m, c, null, ids, sec, ima, hajime);
                      if (a !== b && chigau.length < 5) chigau.push([a, b, m, sec, ima, c]);
                    }
                }
  expect(chigau).toEqual([]);
  expect(n).toBe(3 * 4 * 4 * 2 * 10 * 3 * 2 * 2 * 4 * 5);
});

describe('行', () => {
  it('全部 入り（上から この 順）・保存の 中身は 1字も 変わらない', () => {
    const c = mono({
      tiers: DAN2,
      tiersEnabled: true,
      rounding: 10,
      minFare: 1500,
      maxFare: 20000,
      wait: { enabled: true, freeMins: 10, ratePerMin: 50 },
      surcharges: [
        { id: 'a', name: '<b>急ぎ</b>', rate: 1.2 },
        { id: 'b', name: '', rate: 0.9, active_default: true },
      ],
      autoSurcharges: {
        ...autoS({ night: 1, weekend: 1.0825, winter: 0.9 }, 'ookii', 'hashitta'),
        kikan: [{ name: 'GW<i>', rate: 1.5, from: '2027-04-29', to: '2027-05-05' }],
      },
    });
    const mae = JSON.stringify(c);
    expect(hyou(c)).toEqual([
      '基本料金|1,300円|2kmまで',
      '上がる料金|100円|2km〜10km 500mごと',
      '上がる料金|200円|10km〜 700mごと',
      '待ち時間の料金|50円|10分を過ぎて1分あたり',
      '一番安い料金|1,500円|—',
      '一番高い料金|20,000円|—',
      '料金の単位（四捨五入）|10円|—',
      '深夜割増|0%増|22時〜5時',
      '土日割増|8.25%増|土・日',
      '冬の割増|10%引き|12/15〜3/15',
      'GW&lt;i&gt;の割増|50%増|2027/4/29〜2027/5/5',
      '割増の日の決め方|走った時の日|—',
      '割増が重なった時|一番高い割増だけ|—',
      '&lt;b&gt;急ぎ&lt;/b&gt;|20%増|運転手が押した時（さらにかける）',
      '割増|10%引き|最初から付く（さらにかける）',
    ]);
    expect(JSON.stringify(c)).toBe(mae);
  });
  it('全部 切＝2行だけ（切った 段・0円の 下限も 出ない）', () => {
    const c = mono({ tiers: DAN2, minFare: 0, maxFare: 0 });
    c.autoSurcharges = {
      night: { enabled: false, rate: 1.2 },
      weekend: { enabled: true, rate: 0 },
    };
    expect(hyou(c)).toEqual(['基本料金|1,300円|2kmまで', '上がる料金|100円|500mごと']);
  });
  it('無料 0分は「1分あたり」だけ', () => {
    expect(hyou(mono({ wait: { enabled: true, freeMins: 0, ratePerMin: 50 } }))[2]).toBe(
      '待ち時間の料金|50円|1分あたり'
    );
  });
  it('段が 崩れた 前の 記録は 額を 出さない 1行', () => {
    const c = mono({ tiers: [DAN2[1], DAN2[0]], tiersEnabled: true });
    expect(Store.danKatachi(c)).not.toBe('');
    expect(hyou(c).slice(1)).toEqual(['上がる料金|—|距離の段がつながっていません']);
  });
});

describe('日付', () => {
  const kikan = (from, to, rate = 1.2) =>
    hyou(mono({ autoSurcharges: { kikan: [{ name: 'x', from, to, rate }] } })).filter((g) =>
      g.startsWith('x')
    );
  it.each([
    ['02-29', '02-29', '2/29〜2/29'],
    ['12-20', '01-10', '12/20〜1/10'],
    ['04-31', '05-05', '4/31〜5/5'],
    ['02-30', '03-10', '2/30〜3/10'],
    ['2027-02-29', '2027-03-05', '2027/2/29〜2027/3/5'],
    ['2027-02-30', '2027-03-01', '2027/2/30〜2027/3/1'],
  ])('掛かる 期間 %s〜%s は 出る', (f, t, h) => {
    expect(kikan(f, t)).toEqual(['xの割増|20%増|' + h]);
  });
  it.each([
    ['8/1', '8/31', 1.2],
    ['08-01', '', 1.2],
    ['', '', 1.2],
    ['08-01', '08-31', 0.5],
    ['08-01', '08-31', '1.2'],
    ['2027-08-31', '2027-08-01', 1.2],
  ])('掛からない 期間 %s〜%s（%s倍）は 出ない', (f, t, r) => {
    expect(kikan(f, t, r)).toEqual([]);
  });
  it.each([
    ['12/15', '03-15'],
    ['12/15', '3/15'],
    ['12-15', '3/15'],
    ['', '03-15'],
  ])('崩れた 冬 %s〜%s は「日付を直してください」', (from, to) => {
    const c = mono({ autoSurcharges: { winter: { enabled: true, from, to, rate: 1.1 } } });
    expect(hyou(c)[2]).toBe('冬の割増|10%増|日付を直してください');
  });
});

it('古い 部品（口が 無い）でも 落ちない＝期間は 全部・段は 行で 出す', () => {
  const c = mono({
    tiers: DAN2,
    tiersEnabled: true,
    autoSurcharges: {
      winter: { enabled: true, from: '12/15', to: '3/15', rate: 1.1 },
      kikan: [{ name: 'x', from: '8/1', to: '8/31', rate: 1.2 }],
    },
  });
  expect(hyou(c, tsukuru({}, undefined)).filter((g) => /上がる|冬|x/.test(g))).toEqual([
    '上がる料金|100円|2km〜10km 500mごと',
    '上がる料金|200円|10km〜 700mごと',
    '冬の割増|10%増|12/15〜3/15',
    'xの割増|20%増|8/1〜8/31',
  ]);
});
