'use strict';
// ============================================================
// ★事務所の 料金表の 画面の 字と 出し入れ（WORDS-4 組C）★ 2027-01-02
//   ryokinhyou.html の 本物の script を 丸ごと 動かす（倉庫と ログインだけ 偽物・料金の 計算は 本物）。
//   ①段の「まで」が 空＝「ずっと」だけ ②割増が 無い 時だけ 決め方の 2つの 欄を 出さない（保存の 値は 同じ）
//   ③「保存しました」は 次に 直した 時に 消える ④今の 料金表は 3列
//   ★わざと壊して 赤（2027-01-02 実測）★ madeDashi を 呼ばない・hidden を いつも false・showDone('') を 外す／いつも 呼ぶ・
//     知らせを 前の 字に・表を 4列に 戻す ⇒ 7通り 全部 赤
// ============================================================
const fs = require('fs');
const path = require('path');
const HONMONO = require('../../js/fare-config-store.js');
const FareCalc = require('../../js/fare-calc.js');
const HTML = fs.readFileSync(path.join(__dirname, '../../ryokinhyou.html'), 'utf8');
const SCRIPT = HTML.match(/<script>([\s\S]*?)<\/script>/)[1];
const utsusu = (o) => JSON.parse(JSON.stringify(o));
const matsu = () => new Promise((r) => setTimeout(r, 0));

// 画面の 物 1つ（この 画面の script が 使う 分だけ）
function mono(tag) {
  let naka = '';
  const kiku = {};
  const e = {
    tag,
    ko: [],
    style: {},
    value: '',
    checked: false,
    disabled: false,
    hidden: false,
    textContent: '',
    classList: { add() {} },
    setAttribute() {},
    removeAttribute() {},
    remove: () => e.oya.ko.splice(e.oya.ko.indexOf(e), 1),
    appendChild: (x) => {
      x.oya = e;
      e.ko.push(x);
    },
    addEventListener: (na, f) => (kiku[na] = kiku[na] || []).push(f),
    utsu(v) {
      if (typeof v === 'boolean') e.checked = v;
      else e.value = v;
      if (e.oninput) e.oninput();
      (kiku.input || []).forEach((f) => f());
    },
  };
  Object.defineProperty(e, 'innerHTML', {
    get: () => naka,
    set: (v) => {
      naka = v;
      e.ko = [];
    },
  });
  return e;
}

async function hiraku(config) {
  const ids = {};
  for (const m of HTML.matchAll(/<(\w+)[^>]*?\sid="([^"]+)"/g)) ids[m[2]] = mono(m[1]);
  // 本物の 画面と 同じ 並び＝上から（箱の 中の 欄も）
  const naka = (e) => [e, ...e.ko.flatMap(naka)];
  ids.honbun.querySelectorAll = (t) =>
    Object.values(ids)
      .flatMap(naka)
      .filter((e) => e.tag === t);
  const g = { souko: utsusu(config), mae: null, okutta: [] };
  const document = {
    body: mono('body'),
    getElementById: (id) => ids[id] || null,
    createElement: mono,
    querySelectorAll: () => [],
  };
  const co = { company_id: 'c1', name: '見張り用' };
  const window = {
    addEventListener() {},
    confirm: () => true,
    DKSession: {
      ensure: async () => ({ access_token: 't' }),
      myCompanies: async () => ({ json: async () => [co] }),
      rememberedCompanyId: () => 'c1',
      pickCompany: () => ({ mode: 'one', company: co }),
    },
    FareConfigStore: {
      danTsunagu: HONMONO.danTsunagu,
      danKatachi: HONMONO.danKatachi,
      yomu: async () => ({ config: utsusu(g.souko), moto: 'souko' }),
      kaku: async (_s, _c, x) => {
        g.okutta.push(x);
        g.souko = utsusu(x);
      },
      modosu: async () => {
        if (g.mae) g.souko = utsusu(g.mae);
        return g.mae;
      },
    },
  };
  window.self = window.top = window;
  new Function('window', 'document', 'location', 'FareCalc', SCRIPT)(
    window,
    document,
    { search: '?henshu=1' },
    FareCalc
  );
  for (let i = 0; i < 5; i++) await matsu();
  g.$ = (id) => ids[id];
  g.osu = async (id) => {
    ids[id].onclick();
    for (let i = 0; i < 5; i++) await matsu();
  };
  // 段 i の［まで の 欄・その 後ろの 字が 見えるか・消す］
  g.dan = (i) => {
    const k = ids.tiersList.ko[i].ko;
    expect([k[2].placeholder, k[3].textContent]).toEqual(['ずっと', 'mまで']);
    return { made: k[2], mieru: k[3].style.visibility !== 'hidden', kesu: k[8] };
  };
  g.kime = () => !ids.wariKimeCard.hidden;
  return g;
}

const SU = {
  base_fare: 1300,
  base_distance_m: 2000,
  add_fare: 100,
  add_distance_m: 500,
  rounding: 10,
  tiersEnabled: true,
  tiers: [
    { from_m: 2000, to_m: 5000, add_distance_m: 500, add_fare: 100 },
    { from_m: 5000, to_m: null, add_distance_m: 400, add_fare: 100 },
  ],
  surcharges: [],
  autoSurcharges: {
    night: { enabled: false, from: 22, to: 5, rate: 1.2 },
    weekend: { enabled: false, rate: 1.1 },
    winter: { enabled: false, from: '12-15', to: '03-15', rate: 1.1 },
  },
};

describe('段の「まで」', () => {
  it('空なら「ずっと」だけ・打つと「mまで」が 出る・消すと 引っ込む', async () => {
    const g = await hiraku(SU);
    expect([g.dan(0).mieru, g.dan(1).mieru]).toEqual([true, false]);
    g.dan(1).made.utsu('9');
    expect(g.dan(1).mieru).toBe(true);
    g.dan(1).made.utsu('');
    expect(g.dan(1).mieru).toBe(false);
    g.dan(1).made.utsu('9000');
    await g.osu('btnTierAdd');
    expect([0, 1, 2].map((i) => g.dan(i).mieru)).toEqual([true, true, false]);
    g.dan(0).kesu.onclick();
    expect([0, 1].map((i) => g.dan(i).mieru)).toEqual([true, false]);
    await g.osu('btnSave');
    expect([0, 1].map((i) => g.dan(i).mieru)).toEqual([true, false]);
    expect(g.okutta[0].tiers.map((t) => t.to_m)).toEqual([9000, null]);
  });
});

describe('割増の 決め方の 2つの 欄', () => {
  it('割増が 1つも 無い 時だけ 出さない・保存の 値は そのまま', async () => {
    const c = utsusu(SU);
    c.autoSurcharges.hiNoKijun = 'hashitta';
    c.autoSurcharges.kasanari = 'tasu';
    const g = await hiraku(c);
    expect(g.kime()).toBe(false);
    g.$('fBase').utsu('1500');
    expect(g.kime()).toBe(false);
    await g.osu('btnSave');
    expect(g.kime()).toBe(false);
    expect(g.okutta.length).toBe(1);
    const { hiNoKijun, kasanari } = g.okutta[0].autoSurcharges;
    expect([hiNoKijun, kasanari]).toEqual(['hashitta', 'tasu']);
  });
  it.each(['fNightOn', 'fWeekOn', 'fWinOn'])('%s を 入＝すぐ 出る・切＝引っ込む', async (id) => {
    const g = await hiraku(SU);
    g.$(id).utsu(true);
    expect(g.kime()).toBe(true);
    await g.osu('btnSave');
    expect(g.kime()).toBe(true);
    g.$(id).utsu(false);
    expect(g.kime()).toBe(false);
  });
  it.each([
    ['btnSurAdd', 'surList'],
    ['btnKikanAdd', 'kikanList'],
  ])('%s で 足す＝すぐ 出る・消す＝引っ込む', async (id, list) => {
    const g = await hiraku(SU);
    await g.osu(id);
    expect(g.kime()).toBe(true);
    g.$(list)
      .ko[0].ko.find((x) => x.textContent === '消す')
      .onclick();
    expect(g.kime()).toBe(false);
  });
});

describe('知らせ', () => {
  it('「保存しました」は 読み直しても 残り、次に 直した 時に 消える', async () => {
    const g = await hiraku(SU);
    expect(g.$('btnSave').disabled).toBe(true);
    g.$('fBase').utsu('1500');
    expect(g.$('btnSave').disabled).toBe(false);
    await g.osu('btnSave');
    expect([g.$('done').textContent, g.$('btnSave').disabled]).toEqual(['保存しました', true]);
    await g.osu('btnTierAdd');
    expect([g.$('done').textContent, g.$('done').style.display]).toEqual(['', 'none']);
  });
  it('「前の料金に戻しました」も 同じ・無い 時は「前の料金がありません」', async () => {
    const g = await hiraku(SU);
    await g.osu('btnUndo');
    expect([g.$('err').textContent, g.$('done').textContent]).toEqual(['前の料金がありません', '']);
    g.mae = { ...SU, base_fare: 1200 };
    await g.osu('btnUndo');
    expect(g.$('fBase').value).toBe(1200);
    expect([g.$('err').textContent, g.$('done').textContent]).toEqual(['', '前の料金に戻しました']);
    g.$('fBase').utsu('1250');
    expect(g.$('done').textContent).toBe('');
  });
  it('「変えた所はありません」は 画面に 無い', () => {
    expect(HTML).not.toContain('変えた所はありません');
  });
});

it('今の 料金表＝3列（範囲と それ以降を 1列に）', async () => {
  const c = utsusu(SU);
  const a = c.autoSurcharges;
  a.night.enabled = a.weekend.enabled = a.winter.enabled = true;
  const g = await hiraku(c);
  expect(
    g
      .$('imaHead')
      .innerHTML.match(/<th>[^<]*/g)
      .map((x) => x.slice(4))
  ).toEqual(['料金', 'いくら', '範囲']);
  const gyou = g
    .$('imaBody')
    .innerHTML.split('</tr>')
    .slice(0, -1)
    .map((x) => x.replace(/<\/td><td>/g, '|').replace(/<[^>]+>/g, ''));
  expect(gyou).toEqual([
    '基本料金|1,300円|2kmまで',
    '上がる料金|100円|2km〜5km 500mごと',
    '上がる料金|100円|5km〜 400mごと',
    '料金の単位（四捨五入）|10円|—',
    '深夜割増|20%増|22時〜5時',
    '土日割増|10%増|土・日',
    '冬の割増|10%増|12/15〜3/15',
    '割増の日の決め方|仕事を始めた日|—',
    '割増が重なった時|全部かける|—',
  ]);
});
