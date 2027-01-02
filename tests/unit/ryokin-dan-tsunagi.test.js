// ============================================================
// 段（距離で変わる料金）の 重なり＝二重請求を 生ませない（TSUNAGI・2027-01-02）
//   額は 手で 計算した 数（基本 2000m 1,300円・段は どれも 100円）。計算は 本物の js/fare-calc.js
//   倉庫の 門には 同じ 例（helpers/fare-dan-rei.js）を テスト版の 倉庫で 通して 突き合わせた（CI に 倉庫の 鍵は 無い）
// ============================================================
const fs = require('fs');
const path = require('path');
const S = require('../../js/fare-config-store.js');
const FareCalc = require('../../js/fare-calc.js');
const { kou, REI } = require('../helpers/fare-dan-rei.js');
const HI = new Date('2026-06-10T12:00:00+09:00'); // 平日の 昼
const gaku = (c, m) => FareCalc.madeNoGaku(m, c, null, new Set(), 0, HI);
const JI = '距離の段がつながっていません';

describe('段の 形', () => {
  it.each(REI)('%s', (na, ji, yoi) => {
    expect(S.danKatachi(JSON.parse(ji))).toBe(yoi ? '' : JI);
  });
  it.each([
    ['から', (c, v) => (c.tiers[1].from_m = v)],
    ['まで', (c, v) => (c.tiers[2].to_m = v)],
    ['ごと', (c, v) => (c.tiers[2].add_distance_m = v)],
    ['円', (c, v) => (c.tiers[2].add_fare = v)],
  ])('%s が NaN・無限＝断る（JSON に すると null に 化ける）', (na, f) => {
    for (const v of [NaN, Infinity]) expect(S.danKatachi(kou((c) => f(c, v)))).toBe(JI);
  });
  it('空・null の 料金表で 落ちない', () => {
    expect([S.danKatachi(null), S.danKatachi({})]).toEqual(['', '']);
  });
});

describe('「から」を 引き直す＝額（手計算）', () => {
  const kesu = (i) => S.danTsunagu(kou((c) => c.tiers.splice(i, 1)));
  it('元の 35km＝1300＋(16＋23＋38)×100＝9,000', () => {
    expect(gaku(kou(), 35000)).toBe(9000);
  });
  it('途中を 消す＝1300＋(16＋63)×100＝9,200', () => {
    const c = kesu(1);
    expect(S.danKatachi(c)).toBe('');
    expect(gaku(c, 35000)).toBe(9200);
  });
  it('先頭を 消す＝1300＋(40＋38)×100＝9,100', () => {
    const c = kesu(0);
    expect(S.danKatachi(c)).toBe('');
    expect(gaku(c, 35000)).toBe(9100);
  });
  it('最後を 消す＝20km から 先は 5,200 の まま', () => {
    const c = kesu(2);
    expect(S.danKatachi(c)).toBe('');
    expect([gaku(c, 20000), gaku(c, 35000), gaku(c, 90000)]).toEqual([5200, 5200, 5200]);
  });
  it('基本を 3000 に＝1300＋(14＋23＋38)×100＝8,800', () => {
    const c = S.danTsunagu(kou((x) => (x.base_distance_m = 3000)));
    expect(S.danKatachi(c)).toBe('');
    expect(gaku(c, 35000)).toBe(8800);
  });
  it('正しい 物は 1字も 変わらない・渡した 物を 書き換えない', () => {
    for (const [, ji, yoi] of REI) {
      const c = JSON.parse(ji);
      const ato = S.danTsunagu(c);
      expect(JSON.stringify(c)).toBe(ji);
      if (yoi && c.tiersEnabled !== false) expect(JSON.stringify(ato)).toBe(ji);
    }
  });
});

describe('書く 口', () => {
  const moto = { fetch: global.fetch, DKConfig: global.DKConfig, ls: global.localStorage };
  afterEach(() => {
    global.fetch = moto.fetch;
    global.DKConfig = moto.DKConfig;
    global.localStorage = moto.ls;
  });
  // 倉庫の 返事。post＝書いた 時の 返事
  function souko(post) {
    const okutta = [];
    global.DKConfig = {
      url: '',
      rest: (p) => '/rest/' + p,
      fn: (p) => '/fn/' + p,
      headers: () => ({}),
    };
    global.fetch = async (u, o) => {
      const m = (o && o.method) || 'GET';
      if (m === 'GET') return { ok: true, status: 200, json: async () => [] };
      okutta.push(JSON.parse(o.body));
      return post || { ok: true, status: 201, json: async () => null };
    };
    return okutta;
  }
  const S_ = { access_token: 'x' };
  const kuzure = () => kou((c) => (c.tiers[1].from_m = 8000));

  it('kaku＝つながらない 段は 送らない', async () => {
    const o = souko();
    await expect(S.kaku(S_, 'k', kuzure(), 'x')).rejects.toThrow(JI);
    await expect(
      S.kaku(
        S_,
        'k',
        kou((c) => (c.tiers[2].to_m = NaN)),
        'x'
      )
    ).rejects.toThrow(JI);
    expect(o).toEqual([]);
    await S.kaku(S_, 'k', kou(), 'x');
    expect(o[0].config.tiers).toEqual(kou().tiers);
  });

  it('倉庫の 門が 断った（DKF01）＝段の 字。ほかの 断りは 今までの 字', async () => {
    const dame = (code) => ({ ok: false, status: 400, json: async () => ({ code }) });
    souko(dame('DKF01'));
    await expect(S.kaku(S_, 'k', kou(), 'x')).rejects.toThrow(JI);
    souko(dame('42501'));
    await expect(S.kaku(S_, 'k', kou(), 'x')).rejects.toThrow('もう一度押してください');
    souko({ ok: false, status: 502, json: async () => JSON.parse('<') });
    await expect(S.kaku(S_, 'k', kou(), 'x')).rejects.toThrow('もう一度押してください');
  });

  it('「前の料金に戻す」＝崩れた 前の 料金は 書かない', async () => {
    const o = souko();
    const f = global.fetch;
    global.fetch = async (u, x) =>
      /history/.test(u) && !(x && x.method === 'POST')
        ? { ok: true, status: 200, json: async () => [{ before_config: kuzure() }] }
        : f(u, x);
    await expect(S.modosu(S_, 'k', 'x')).rejects.toThrow(JI);
    expect(o).toEqual([]);
  });

  it('kakuMeter＝端末にも 焼かず 送らない', async () => {
    const o = souko();
    const m = {};
    global.localStorage = {
      getItem: (k) => (k in m ? m[k] : null),
      setItem: (k, v) => (m[k] = String(v)),
      removeItem: (k) => delete m[k],
    };
    const x = { urlToken: 'u', deviceId: 'd' };
    expect(await S.kakuMeter(kuzure(), x)).toMatchObject({ ok: false, reason: 'dan' });
    expect([o, m]).toEqual([[], {}]);
    await S.kakuMeter(kou(), x);
    expect(JSON.parse(m[S.K_CACHE]).config.tiers).toEqual(kou().tiers);
    expect(o).toHaveLength(1);
  });
});

describe('倉庫の 門を 当てる 道具', () => {
  const ROOT = path.join(__dirname, '../..');
  const sql = fs.readFileSync(path.join(ROOT, 'supabase/apply-fare-dan-mon.sql'), 'utf8');
  const yomu = () => import('../../scripts/apply-fare-dan-mon.mjs');
  it('1つの 取引で、表を 止める → 今の 行を 数える → 引き金', async () => {
    const k = (await yomu()).kumitate(sql);
    const jun = ['begin;', 'lock table', 'dk_fare_dan_yoi(c', 'TOORANAI_GYOU', 'create trigger'];
    const i = jun.map((x) => k.okuru.indexOf(x));
    expect(i).toEqual([...i].sort((a, b) => a - b));
    expect(i[0]).toBe(0);
    expect(k.okuru.endsWith('commit;')).toBe(true);
    expect(k.modosu).not.toMatch(/delete|truncate|drop table|update /i);
  });
  it('倉庫の 今を 紙と 比べる（無い・紙の 通り・違う）', async () => {
    const { kumitate, jotai } = await yomu();
    const k = kumitate(sql);
    const y = () => ({
      kansuu: [
        { na: 'dk_fare_dan_mon', src: k.mon, definer: false },
        { na: 'dk_fare_dan_yoi', src: k.yoi, definer: false },
      ],
      hikigane: [
        {
          hyou: 'dk_fare_config',
          iki: 'O',
          ji: 'CREATE TRIGGER dk_fare_dan_mon BEFORE INSERT OR UPDATE ON daikome.dk_fare_config FOR EACH ROW EXECUTE FUNCTION daikome.dk_fare_dan_mon()',
        },
      ],
    });
    expect(jotai({ kansuu: null, hikigane: null }, k)).toBe('nai');
    expect(jotai(y(), k)).toBe('aru');
    for (const f of [
      (a) => (a.hikigane = null),
      (a) => (a.hikigane[0].iki = 'D'),
      (a) => (a.hikigane[0].hyou = 'dk_fare_config_history'),
      (a) => (a.kansuu[1].src += ' '),
      (a) => (a.kansuu[0].definer = true),
      (a) => a.kansuu.pop(),
    ]) {
      const a = y();
      f(a);
      expect(jotai(a, k)).toBe('chigau');
    }
  });
  it('紙に ほかの 関数・definer が 入ったら 投げる', async () => {
    const { kumitate } = await yomu();
    expect(() => kumitate(sql.replace('immutable', 'security definer'))).toThrow();
    expect(() => kumitate(sql + '\ncreate or replace function daikome.x() returns int')).toThrow();
  });
});
