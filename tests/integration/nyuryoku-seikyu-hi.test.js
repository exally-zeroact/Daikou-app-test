// ============================================================
// ★入力の 画面：請求書の 欄＝車×日に 1つ★ 2027-01-02 B9
//   紙 reports/daikome_kotoba_2027-01-01/sadame_b9_v10.md の「出来上がり」の 全行と 決め5 の 答え 6つ（額は 紙の 表＝手計算）
//   画面の 中の 台本を そのまま 動かし、倉庫に 残った 行を ★月次（shukei.html）と 売上表（uriage.html）の 本物の 計算★に 通す
// ============================================================
import { describe, it, expect } from 'vitest';

const vm = require('node:vm');
const U = require('../e2e/nyuryoku-ura-zairyou.js');
const M = require('../e2e/nyuryoku-seikyu-hi-zairyou.js');
const { hiraku, matsu } = require('../helpers/nyuryoku-hiraku.js');
const { getsuji, uriage, te: teGyou } = require('../helpers/kane-futatsu.js');
const nama = (x) => JSON.parse(JSON.stringify(x));
const RPC = 'rpc/dk_seikyu_hi';
const FUN = 60000;

async function aku(x, o) {
  const g = await hiraku(M.zairyou(x), { hi: M.HI, ...o });
  U.tsunagu(g.w);
  g.w.__T.load();
  await matsu(12);
  const d = g.document;
  const w = g.w;
  w.__yomi.length = 0;
  const hajime = Date.now();
  // 端末の 時計（開いてから n分）
  const tokei = (n) => vm.runInContext('Date.now = () => ' + (hajime + n * FUN), w);
  const soto = (f, arg) => {
    w.__arg = arg;
    return vm.runInContext('(' + f + ')(__arg)', w);
  };
  const sha = (dev) => d.querySelector('#shaList .sha[data-car="' + (dev || M.A) + '"]');
  const rans = (dev) => Array.from(sha(dev).querySelectorAll('input[data-f="seikyu_hi_yen"]'));
  const ran = (dev) => rans(dev)[0];
  const yubi = async (b) => {
    b.okosu('pointerdown');
    if (d.activeElement) d.activeElement.blur();
    b.okosu('pointerup');
    b.click();
    await matsu(12);
  };
  const utsu = (i, ji) => {
    if (i.disabled) throw new Error('打てない 欄');
    i.focus();
    i.value = ji;
    i.okosu('input');
  };
  const deru = async (i) => {
    i.okosu('change');
    i.blur();
    await matsu(16);
  };
  return Object.assign(g, {
    ran,
    rans,
    sha,
    utsu,
    deru,
    tokei,
    utte: async (ji, dev) => {
      const i = ran(dev);
      utsu(i, ji);
      await deru(i);
    },
    yubi,
    kesu: () => d.querySelector('[data-seikyu-kesu]'),
    kaesu: async (n, dou) => {
      w.__q[n].kaesu(dou);
      await matsu(16);
    },
    yomu: async () => {
      w.__T.load();
      await matsu(16);
    },
    atoShigoto: (yen) => soto(M.atoShigoto, [M.kai(M.R3, '08', { fare_total_yen: 0 }), M.HI, yen]),
    naosu: (yen) => soto(M.naosu, [M.A, M.HI, M.R1, yen]),
    betsu: (yen, mita) => nama(soto(M.betsu, [M.A, M.HI, yen, mita])),
    err: () =>
      d.getElementById('err').style.display === 'none' ? '' : d.getElementById('err').textContent,
    hint: (dev) => {
      const h = ran(dev).closest('.frow').querySelector('[data-seikyu-hint]');
      return h ? h.textContent : '';
    },
    shirase: () =>
      (d.querySelector('[data-seikyu-shirase="' + M.A + '"]') || { textContent: '' }).textContent,
    gyou: (dev) =>
      w.__F.manualDays.filter((m) => m.device_id === (dev || M.A) && m.work_date === M.HI)[0],
    okutta: () => w.__q.filter((x) => x.p === RPC).map((x) => nama(x.body)),
    michi: () => w.__q.map((x) => x.p.split('?')[0]),
  });
}
// 月次・売上表の 請求書の 額（本物の 計算）。止まる 時は 字
function tsuki(g, dev) {
  const F = nama(g.w.__F);
  const d = dev || M.A;
  const shifts = F.shifts.filter((s) => s.device_id === d);
  const goukei = F.goukei.filter((x) => shifts.some((s) => s.shift_id === x.shift_id));
  const x = {
    hi: M.HI,
    shifts,
    edits: F.edits,
    mado: goukei,
    meisai: { [M.HI]: goukei.reduce((a, y) => a + y.goukei, 0) },
    te: F.manualDays.filter((t) => t.device_id === d && t.work_date === M.HI).map(teGyou),
    labels: F.labels,
  };
  const a = getsuji(x);
  const b = uriage(x);
  expect(b.seikyu, '売上表＝月次').toBe(a.seikyu);
  expect(!!b.dame, '止まり方も 同じ').toBe(!!a.dame);
  return a.dame ? 'tomaru' : a.seikyu;
}
// k＝{ ji（欄の 字）, ph（薄い 字）, hint（下の 字）, tsuki（月次・売上表）, err }
function au(g, k, dev) {
  const i = g.ran(dev);
  expect([i.value, i.getAttribute('placeholder'), g.hint(dev)], '欄・薄い字・下').toEqual([
    k.ji,
    k.ph || '',
    k.hint,
  ]);
  expect(tsuki(g, dev), '月次').toBe(k.tsuki);
  if (k.err) expect(g.err()).toContain(k.err);
  else expect(g.err()).toBe('');
  // ★古い 道で 送って いない★
  g.w.__q.forEach((x) => expect(Object.keys(x.body || {}), x.p).not.toContain('seikyu_yen'));
}
const M8 = 'メーター 8,000円';

describe('B9「出来上がり」の 表（r1=5,000 r2=3,000）', () => {
  it('B9-1 回が 2つの 車に 7,500＝欄は 1つ・7,500・下に メーター 8,000円', async () => {
    const g = await aku();
    expect(g.rans().length, '欄は 1つ').toBe(1);
    au(g, { ji: '', ph: '8000', hint: '', tsuki: 8000 });
    await g.utte('7500');
    expect(g.rans().length).toBe(1);
    au(g, { ji: '7500', hint: M8, tsuki: 7500 });
    expect(g.michi()).toEqual([RPC]);
    expect(g.okutta()[0]).toMatchObject({
      ...{ p_date: M.HI, p_device: M.A, p_yen: 7500, p_mita: null },
    });
    expect(Object.keys(g.okutta()[0]).sort()).toEqual(
      ['p_date', 'p_device', 'p_mita', 'p_uchi', 'p_yen'].sort()
    );
    // 回の 行＝メーターの 額を 字で 出すだけ
    expect(
      Array.from(g.sha().querySelectorAll('[data-seikyu-kai]')).map((e) => e.textContent)
    ).toEqual(['メーター 5,000円', 'メーター 3,000円']);
    await g.yomu();
    au(g, { ji: '7500', hint: M8, tsuki: 7500 });
  });
  it('B9-2 その後の 仕事 1,000＝8,500', async () => {
    const g = await aku();
    await g.utte('7500');
    g.atoShigoto(1000);
    await g.yomu();
    au(g, { ji: '8500', hint: 'メーター 9,000円', tsuki: 8500 });
  });
  it('B9-3 0 を 打つ＝0（売上表・月次も 0）', async () => {
    const g = await aku();
    await g.utte('0');
    au(g, { ji: '0', hint: M8, tsuki: 0 });
    await g.yomu();
    au(g, { ji: '0', hint: M8, tsuki: 0 });
  });
  it('B9-4 0 の 後に 空に する＝空・メーター 8,000円で 数える', async () => {
    const g = await aku();
    await g.utte('0');
    const ban = g.gyou().seikyu_ban;
    await g.utte('');
    expect(g.okutta()[1]).toMatchObject({ p_yen: null, p_mita: ban });
    au(g, { ji: '', ph: '8000', hint: '', tsuki: 8000 });
  });
  it('B9-5 A が 開いた まま B が 6,000（10:00）→A が 7,500（10:05 に 欄を 出た）＝7,500', async () => {
    const g = await aku();
    g.tokei(0);
    expect(g.betsu(6000).ok).toBe(true);
    g.tokei(5);
    await g.utte('7500');
    expect(g.okutta()[0].p_mita, '見えて いた 番号').toBe(null);
    au(g, { ji: '7500', hint: M8, tsuki: 7500 });
  });
  // A が 7,500（10:00 に 欄を 出た・電波で 遅れる）→B が 6,000（10:05）が 先に 着く
  const OKURETA = async () => {
    const g = await aku();
    g.w.__tomeru = true;
    g.tokei(0);
    await g.utte('7500');
    g.tokei(5);
    expect(g.betsu(6000).ok).toBe(true);
    await g.kaesu(0);
    return g;
  };
  it('B9-6 A の 送りが 遅れ B の 6,000 が 先＝ato・A の 字 7,500 が 残り、下に 6,000', async () => {
    const g = await OKURETA();
    au(g, { ji: '7500', hint: '6,000円。' + M8, tsuki: 6000, err: M.ATO });
    await g.yomu();
    au(g, { ji: '7500', hint: '6,000円。' + M8, tsuki: 6000, err: M.ATO });
  });
  it('B9-7 続けて A が もう1度 7,500（10:10）＝7,500', async () => {
    const g = await OKURETA();
    const ban = g.gyou().seikyu_ban;
    g.w.__tomeru = false;
    g.tokei(10);
    await g.utte('7500'); // 同じ 字
    const o = g.okutta();
    expect(o[1].p_mita, '返りの 番号に 替えた').toBe(ban);
    expect(Date.parse(o[1].p_uchi) - Date.parse(o[0].p_uchi), '新しい 打った 時刻').toBe(10 * FUN);
    au(g, { ji: '7500', hint: M8, tsuki: 7500 });
  });
  it('B9-8 電波切れで 7,500→もう一度 打つ＝7,500', async () => {
    const g = await aku();
    g.w.__tomeru = true;
    g.tokei(0);
    await g.utte('7500');
    await g.kaesu(0, 'todokazu');
    au(g, { ji: '7500', hint: '', ph: '8000', tsuki: 8000, err: M.KOROBI });
    expect(g.okutta().length, '勝手に 送り直さない').toBe(1);
    g.w.__tomeru = false;
    g.tokei(3);
    await g.utte('7500');
    const o = g.okutta();
    expect(Date.parse(o[1].p_uchi) - Date.parse(o[0].p_uchi)).toBe(3 * FUN);
    au(g, { ji: '7500', hint: M8, tsuki: 7500 });
  });
  it('B9-9 返事の 前に 7,500→5,700＝5,700（送りは 1つずつ・番号は 前の 答え）', async () => {
    const g = await aku();
    g.w.__tomeru = true;
    await g.utte('7500');
    await g.utte('5700');
    expect(g.okutta().length, '2本目は 1本目の 返事の 後').toBe(1);
    await g.kaesu(0);
    expect(g.okutta().length).toBe(2);
    expect(g.okutta()[1]).toMatchObject({ p_yen: 5700, p_mita: g.gyou().seikyu_ban });
    await g.kaesu(1);
    au(g, { ji: '5700', hint: M8, tsuki: 5700 });
  });
  it('B9-10 欄を 触らず 出る＝何も 送らない（額の 在る 欄も・元から 空で 空の まま も）', async () => {
    for (const te of [undefined, M.gaku(7500)]) {
      const g = await aku({ te });
      g.ran().focus();
      g.ran().blur();
      await matsu(12);
      expect(g.michi()).toEqual([]);
      if (te) continue;
      g.utsu(g.ran(), '5');
      await g.utte(''); // 打って 消した
      expect(g.michi(), '元から 空で 空の まま').toEqual([]);
      expect(g.err()).toBe('');
    }
  });
  it('B9-11 勤務の 無い 車に 3,500＝3,500', async () => {
    const g = await aku();
    au(g, { ji: '', hint: '', tsuki: 0 }, M.B);
    await g.utte('3500', M.B);
    expect(g.okutta()[0]).toMatchObject({ p_device: M.B, p_yen: 3500, p_mita: null });
    au(g, { ji: '3500', hint: '', tsuki: 3500 }, M.B);
    await g.yomu();
    au(g, { ji: '3500', hint: '', tsuki: 3500 }, M.B);
    expect(g.gyou(M.B).sales_yen, '売上は そのまま').toBe(3000);
  });
  it('B9-12 送りが 1日 遅れて 着く＝書かない・日が 変わった 字・打った 字は 残る', async () => {
    const g = await aku();
    g.w.__tomeru = true;
    g.tokei(0);
    await g.utte('7500');
    g.tokei(24 * 60 + 1);
    await g.kaesu(0);
    expect(g.gyou()).toBe(undefined);
    au(g, { ji: '7500', ph: '8000', hint: '', tsuki: 8000, err: M.HI_KAWATTA });
  });
});

describe('決め5＝答え 6つ', () => {
  it('ok＝字が 消え 返りの 番号を 持つ（続けて 打つと その 番号で 送る）', async () => {
    const g = await aku();
    await g.utte('7500');
    const ban = g.gyou().seikyu_ban;
    expect(g.ran().getAttribute('data-ban')).toBe(String(ban));
    await g.utte('7500');
    expect(g.okutta().length, '同じ 額でも 触って いれば 送る').toBe(2);
    expect(g.okutta()[1].p_mita).toBe(ban);
    au(g, { ji: '7500', hint: M8, tsuki: 7500 });
  });
  it('ok でも 手の 行の 読み直しが 転んだ＝返りの 額の まま（読めない に しない）', async () => {
    const g = await aku(undefined, { teDame: true });
    await g.utte('7500');
    au(g, { ji: '7500', hint: M8, tsuki: 7500 });
  });
  it('ato（消す：見て いない 額が 在る）＝空の まま・下に 今の 額・倉庫は そのまま', async () => {
    const g = await aku({ te: M.gaku(7000) });
    g.betsu(6000, 7);
    await g.utte('');
    au(g, { ji: '', hint: '6,000円。' + M8, tsuki: 6000, err: M.ATO });
    // もう一度 空の まま 欄を 出る＝今の 番号で 消す
    await g.utte('');
    au(g, { ji: '', ph: '8000', hint: '', tsuki: 8000 });
  });
  it('ato（メーターの 直しが 後・額なし）＝下は メーターだけ', async () => {
    const g = await aku();
    g.w.__tomeru = true;
    g.tokei(0);
    await g.utte('7500');
    g.tokei(5);
    g.naosu(6000);
    await g.kaesu(0);
    await g.yomu();
    au(g, { ji: '7500', ph: '9000', hint: 'メーター 9,000円', tsuki: 9000, err: M.ATO });
  });
  it('送って いる 間に 打ち直し・前の 答えが ato＝後の 字は 送らず ato（決め6）', async () => {
    const g = await aku();
    g.w.__tomeru = true;
    g.tokei(0);
    await g.utte('7500');
    g.tokei(1);
    await g.utte('5700');
    g.tokei(5);
    g.betsu(6000);
    await g.kaesu(0);
    expect(g.okutta().length).toBe(1);
    au(g, { ji: '5700', hint: '6,000円。' + M8, tsuki: 6000, err: M.ATO });
  });
  it('送って いる 間に 打ち直し・前が 届かない＝後の 字は 初めの 番号で 送る', async () => {
    const g = await aku({ te: M.gaku(7000) });
    g.w.__tomeru = true;
    g.tokei(0);
    await g.utte('7500');
    g.tokei(1);
    await g.utte('5700');
    g.tokei(5);
    await g.kaesu(0, 'todokazu');
    const o = g.okutta();
    expect(o[1]).toMatchObject({ p_yen: 5700, p_mita: 7 });
    expect(Date.parse(o[1].p_uchi) - Date.parse(o[0].p_uchi), '送った 時で なく 欄を 出た 時').toBe(
      FUN
    );
    await g.kaesu(1);
    au(g, { ji: '5700', hint: M8, tsuki: 5700 });
  });
  for (const ji of ['-1', '1.5', 'abc', '100000000'])
    it('dame（数で ない・上限）「' + ji + '」＝送る 前に 止まる・字は 残る', async () => {
      const g = await aku();
      await g.utte(ji);
      expect(g.michi()).toEqual([]);
      au(g, { ji, ph: '8000', hint: '', tsuki: 8000, err: M.KATACHI });
    });
  it('上限 99,999,999 は 通る', async () => {
    const g = await aku({ tweak: (F) => (F.shifts[0].fare_total_yen = 200000000) });
    await g.utte('99999999');
    expect(g.gyou().seikyu_hi_yen).toBe(99999999);
    expect(g.err()).toBe('');
  });
  it('dame（ほか：倉庫の 時計より 5分 超 先）＝保存できませんでした', async () => {
    const g = await aku();
    g.w.__tomeru = true;
    g.tokei(0);
    await g.utte('7500');
    g.tokei(-10); // 倉庫の 時計だけ 10分 前
    await g.kaesu(0);
    au(g, { ji: '7500', ph: '8000', hint: '', tsuki: 8000, err: M.KOROBI });
  });
  it('dame（ほか：居ない 車）＝保存できませんでした', async () => {
    const g = await aku();
    g.w.__F.labels = [];
    g.w.__F.shifts = [];
    await g.utte('7500');
    // 読み直すと 車ごと 無い＝どの 字が 保存して いないかを 言う
    expect(g.err()).toContain('8月2日 1号車 請求書「7500」は保存していません');
    expect(g.gyou()).toBe(undefined);
  });
  for (const [na, o, dou] of [
    ['倉庫の 誤り（500）', {}, 'korobi'],
    ['届かない', {}, 'todokazu'],
    ['形の 誤り（22003）', {}, '22003'],
    ['関数が 無い（404）', { kuchi: 'nai' }],
    ['口が 閉じて いる（42501・B10 の ④〜⑤）', { kuchi: 'toji' }],
  ])
    it('届かない・誤り：' + na + '＝「保存できませんでした」だけ・字は 残る', async () => {
      const g = await aku({ te: M.gaku(7000) }, o);
      g.w.__tomeru = !!dou;
      await g.utte('7500');
      if (dou) await g.kaesu(0, dou);
      expect(g.okutta().length).toBe(1);
      au(g, { ji: '7500', hint: M8, tsuki: 7000, err: M.KOROBI });
      expect(g.err(), '会社名の せいに しない').not.toContain('には保存できません');
    });
  it('書けたが 返事が 切れた＝読み直した 行が 自分の 物なら 字の 知らせは 消える', async () => {
    const g = await aku();
    g.w.__tomeru = true;
    await g.utte('7500');
    await g.kaesu(0, 'kireta');
    au(g, { ji: '7500', hint: M8, tsuki: 7500 });
  });
  it('書けず 返事が 切れ、別の 人が 同じ 額＝自分の 物で ない＝字は 残る', async () => {
    const g = await aku();
    g.w.__tomeru = true;
    g.tokei(0);
    await g.utte('7500');
    g.tokei(2);
    g.betsu(7500);
    await g.kaesu(0, 'todokazu');
    await g.yomu();
    au(g, { ji: '7500', hint: M8, tsuki: 7500, err: M.KOROBI });
  });
});

describe('決め5＝20秒 返事なし', () => {
  // 試験だけ 1秒に 縮める（画面の matsuMs）
  const byou = (ms) => new Promise((ok) => setTimeout(ok, ms));
  it('書けて いた（返事だけ 来ない）＝「分かりません」→読み直し、自分の 物なら ok', async () => {
    const g = await aku();
    g.w.__DK_HOZON_MATSU_MS = 1000;
    g.w.__tomeru = true;
    await g.utte('7500');
    const b = g.okutta()[0];
    g.w.__hi(b); // 倉庫には 入った
    await byou(1100);
    await matsu(16);
    au(g, { ji: '7500', hint: M8, tsuki: 7500 });
    expect(g.ran().getAttribute('data-ban')).toBe(String(g.gyou().seikyu_ban));
  });
  it('書けて いない＝「分かりません」が 出て 字は 残る→後から 着いた 答えで 消える', async () => {
    const g = await aku();
    g.w.__DK_HOZON_MATSU_MS = 1000;
    g.w.__tomeru = true;
    await g.utte('7500');
    await byou(1100);
    await matsu(16);
    au(g, { ji: '7500', ph: '8000', hint: '', tsuki: 8000, err: M.WAKARAN });
    await g.kaesu(0);
    au(g, { ji: '7500', hint: M8, tsuki: 7500 });
  });
  it('消すも 同じ（最後が keshi・空）', async () => {
    const g = await aku({ te: M.gaku(7000) });
    g.w.__DK_HOZON_MATSU_MS = 1000;
    g.w.__tomeru = true;
    await g.utte('');
    g.w.__hi(g.okutta()[0]);
    await byou(1100);
    await matsu(16);
    au(g, { ji: '', ph: '8000', hint: '', tsuki: 8000 });
  });
});

describe('決め4＝打った 時刻は 倉庫の 時計', () => {
  it('端末の 時計が 3時間 遅れて いても 倉庫の 時刻で 送る・経過を 足す', async () => {
    const F0 = await aku();
    const ZURE = 3 * 3600000;
    F0.w.__zure = ZURE;
    F0.tokei(0);
    F0.document.visibilityState = 'visible';
    F0.document.kiku.visibilitychange.forEach((x) => x[0]({})); // 画面に 戻った＝取り直す
    await matsu(8);
    F0.tokei(7);
    await F0.utte('7500');
    const uchi = Date.parse(F0.okutta()[0].p_uchi);
    const ima = vm.runInContext('Date.now()', F0.w) + ZURE;
    expect(Math.abs(uchi - ima)).toBeLessThan(5);
    expect(F0.err()).toBe('');
  });
  it('時計が 取れて いない＝次の 送りで もう一度 訊く→取れなければ 送らず「保存できませんでした」', async () => {
    const g = await aku(undefined, { imaDame: true });
    await matsu(8);
    const mae = g.w.__imaKazu;
    await g.utte('7500');
    expect(g.w.__imaKazu).toBe(mae + 1);
    expect(g.okutta()).toEqual([]);
    au(g, { ji: '7500', ph: '8000', hint: '', tsuki: 8000, err: M.KOROBI });
  });
});

describe('決め2・3・7', () => {
  it('答えが「止める」の 日＝空・「読めません」・打てる→打つと 直る', async () => {
    for (const te of [
      { seikyu_hi_yen: 7500, seikyu_jun: 'ochi' },
      { seikyu_hi_yen: 7500, seikyu_jun: null, seikyu_ban: null },
      { ...M.gaku(7500), seikyu_ato: null },
      { ...M.gaku(0), seikyu_ato: null },
      { ...M.gaku(7500), seikyu_ban: 'x' },
    ]) {
      const g = await aku({ te });
      au(g, { ji: '', hint: M.DAME, tsuki: 'tomaru' });
      if (te.seikyu_ban === 'x') continue;
      await g.utte('7000');
      au(g, { ji: '7000', hint: M8, tsuki: 7000 });
    }
  });
  it('前からの 0（事なし）＝空・メーター', async () => {
    const te = { seikyu_hi_yen: 0, seikyu_jun: null, seikyu_ban: null };
    au(await aku({ te }), { ji: '', ph: '8000', hint: '', tsuki: 8000 });
  });
  it('回の 古い 額（引っ越しの 前）＝その 額→打つと 車日の 額だけに なる', async () => {
    const g = await aku({ e1: { seikyu_yen: 2000 }, e2: { seikyu_yen: 500 } });
    au(g, { ji: '2500', hint: M8, tsuki: 2500 });
    await g.utte('7500');
    au(g, { ji: '7500', hint: M8, tsuki: 7500 });
    expect(g.w.__F.edits.map((e) => [e.seikyu_yen, e.toll_yen])).toEqual([
      [null, 700],
      [null, 0],
    ]);
  });
  it('使って いない 額の 知らせ→［消す］＝null を 送り 知らせが 消える', async () => {
    const g = await aku({ te: { seikyu_hi_yen: 7500, seikyu_jun: 'make' } });
    au(g, { ji: '', ph: '8000', hint: '', tsuki: 8000 });
    expect(g.shirase()).toBe(M.shirase('7,500') + '消す');
    g.w.__tomeru = true;
    await g.yubi(g.kesu());
    expect(g.kesu().disabled, '返事まで 押せない').toBe(true);
    expect(g.okutta()).toMatchObject([{ p_yen: null, p_mita: 7 }]);
    await g.kaesu(0, 'korobi');
    expect(g.shirase()).toBe(M.shirase('7,500') + '消す' + M.KESENAI);
    await g.yubi(g.kesu());
    await g.kaesu(1);
    expect(g.shirase()).toBe('');
    au(g, { ji: '', ph: '8000', hint: '', tsuki: 8000 });
  });
  it('［消す］の 前に 別の 画面が 打って いた＝消さない・今の 姿に なる', async () => {
    const g = await aku({ te: { seikyu_hi_yen: 7500, seikyu_jun: 'make' } });
    g.betsu(6000, 7);
    await g.yubi(g.kesu());
    au(g, { ji: '6000', hint: M8, tsuki: 6000 });
    expect(g.shirase()).toBe('');
  });
  it('打ちかけの まま ［消す］＝打った 額を 保存し 消さない', async () => {
    const g = await aku({ te: { seikyu_hi_yen: 7500, seikyu_jun: 'make' } });
    g.w.__tomeru = true;
    g.utsu(g.ran(), '2000');
    await g.yubi(g.kesu());
    await g.kaesu(0);
    expect(g.okutta().map((b) => b.p_yen)).toEqual([2000]);
    au(g, { ji: '2000', hint: M8, tsuki: 2000 });
  });
  it('打った 額が 使われて いる 日は 知らせも ［消す］も 無い', async () => {
    const g = await aku({ te: M.gaku(7500) });
    expect([g.shirase(), g.kesu()]).toEqual(['', null]);
  });
  const YOME = {
    読めない: [{}, { yomenai: ['dk_meisai_gyoumu_goukei'] }],
    '1,000行': [
      {
        tweak: (F) => {
          for (let i = 0; i < 999; i++) F.goukei.push({ shift_id: 'x' + i, date: M.HI, goukei: 1 });
        },
      },
    ],
  };
  for (const na of Object.keys(YOME))
    it('メーターの 合計を 読めない（' + na + '）＝請求書の 欄だけ 打てない', async () => {
      const g = await aku(...YOME[na]);
      expect([g.ran().disabled, g.hint()]).toEqual([true, M.YOMENAI]);
      expect(g.sha().querySelector('.kai input[data-f="toll"]').disabled).toBe(false);
    });
  it('窓に 列が 無い（古い 倉庫）＝欄を 出さない', async () => {
    const g = await aku(undefined, { hiNai: true });
    expect(g.rans().length).toBe(0);
  });
  it('手の 行の 他の 欄の 保存・メーターの 車の 高速代＝請求書を 送らない・額は そのまま', async () => {
    const g = await aku({ te: M.gaku(7500) });
    g.utsu(g.sha(M.B).querySelector('input[data-f="toll"]'), '400');
    await g.deru(g.sha(M.B).querySelector('input[data-f="toll"]'));
    const t = g.sha().querySelector('.kai input[data-f="toll"]');
    g.utsu(t, '900');
    await g.deru(t);
    expect(g.okutta()).toEqual([]);
    expect(g.michi().length).toBeGreaterThan(1);
    au(g, { ji: '7500', hint: M8, tsuki: 7500 });
  });
  it('日を 変えた 後の 返事＝次の 日に「保存していません」・戻ると 字と 訳', async () => {
    const g = await aku();
    g.w.__tomeru = true;
    g.tokei(0);
    g.utsu(g.ran(), '7500');
    await g.yubi(g.document.getElementById('nextD'));
    g.tokei(5);
    g.betsu(6000);
    await g.kaesu(0);
    expect(g.err()).toContain('8月2日 1号車 請求書「7500」は保存していません');
    await g.yubi(g.document.getElementById('prevD'));
    au(g, { ji: '7500', hint: '6,000円。' + M8, tsuki: 6000, err: M.ATO });
  });
});
