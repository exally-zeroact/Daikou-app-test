// ============================================================
// ★入力の 画面：請求書の 欄が 関数で 書き、使って いない 額を 知らせる★ 2027-01-02 M2b2c
//   紙 reports/daikome_kotoba_2027-01-01/sadame_m2b2c_gamen_v2.md の 決め1〜7 と「出来事」を 1行ずつ（額は 手で 書いた）
//   画面の 中の 台本を そのまま 動かし、倉庫に 残った 行を ★月次（shukei.html）と 売上表（uriage.html）の 本物の 計算★に 通す
// ============================================================
import { describe, it, expect } from 'vitest';

const U = require('../e2e/nyuryoku-ura-zairyou.js');
const M = require('../e2e/nyuryoku-seikyu-uchi-zairyou.js');
const { hiraku, matsu } = require('../helpers/nyuryoku-hiraku.js');
const { getsuji, uriage } = require('../helpers/kane-futatsu.js');
const { R1, R2 } = M;
const nama = (x) => JSON.parse(JSON.stringify(x));

async function aku(x, o) {
  const g = await hiraku(M.zairyou(x), { hi: M.HI, ...o });
  U.tsunagu(g.w);
  g.w.__T.load();
  await matsu(12);
  const d = g.document;
  const w = g.w;
  w.__yomi.length = 0;
  const ran = (r, f) =>
    Array.from(
      d.querySelectorAll('input[data-sid="' + r + '"][data-f="' + (f || 'seikyu_yen') + '"]')
    ).filter((i) => !i.closest('.ran-ue[data-matome="1"]'))[0];
  const kesu = () => d.querySelector('[data-seikyu-kesu]');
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
  return Object.assign(g, {
    ran,
    utsu,
    enter: async (i, ji) => {
      utsu(i, ji);
      i.okosu('change');
      i.okosu('keydown', { key: 'Enter' });
      await matsu(12);
    },
    yubi,
    kesu,
    tsugi: () => yubi(d.getElementById('nextD')),
    modoru: () => yubi(d.getElementById('prevD')),
    kaesu: async (n, dou) => {
      w.__q[n].kaesu(dou);
      await matsu(16);
    },
    yomu: async () => {
      w.__T.load();
      await matsu(16);
    },
    meter: (n) => (w.__F.goukei[0].goukei = n),
    betsu: (r, yen, akeru) => {
      w.window.__arg = [M.A, M.HI, r, yen, akeru];
      const kaeri = new Function('window', 'return (' + M.betsu + ')(window.__arg)')(w);
      expect(kaeri.ok).toBe(true);
    },
    err: () =>
      d.getElementById('err').style.display === 'none' ? '' : d.getElementById('err').textContent,
    shirase: () =>
      (d.querySelector('[data-seikyu-shirase="' + M.A + '"]') || { textContent: '' }).textContent,
    souko: () =>
      [R1, R2].map((r) => {
        const e = w.__F.edits.find((x) => x.shift_id === r);
        return e ? e.seikyu_yen : undefined;
      }),
    okutta: () => w.__q.map((x) => x.p.split('?')[0]),
    // 車の 上の 欄＝車日の 合計（打って あれば 字・無ければ 薄い 字）
    ue: () => {
      const i = d.querySelector('.sha[data-car="' + M.A + '"] .ran-ue input[data-f="seikyu_yen"]');
      return i.value === '' ? i.getAttribute('placeholder') : i.value;
    },
  });
}
// 月次・売上表の 請求書の 額（本物の 計算）
function tsuki(g) {
  const F = nama(g.w.__F);
  const x = {
    hi: M.HI,
    shifts: F.shifts.filter((s) => s.device_id === M.A),
    edits: F.edits,
    mado: F.goukei,
    meisai: { [M.HI]: F.goukei.reduce((a, x) => a + x.goukei, 0) },
    te: F.manualDays.filter((t) => t.device_id === M.A),
    labels: F.labels,
  };
  const a = getsuji(x);
  const b = uriage(x);
  expect(a.dame || b.dame, '月次・売上が 止まった').toBe(undefined);
  expect(b.seikyu, '売上表＝月次').toBe(a.seikyu);
  return a.seikyu;
}
// k＝{ r1, r2（欄の 字）, souko, tsuki, shirase（使って いない 額の 字）, err（在る 字）, ue（画面の 合計・既定＝月次と 同じ） }
function au(g, k) {
  expect([g.ran(R1).value, g.ran(R2).value], '欄').toEqual([k.r1, k.r2]);
  expect(g.souko(), '倉庫').toEqual(k.souko);
  expect(tsuki(g), '月次').toBe(k.tsuki);
  expect(g.ue(), '画面の 合計').toBe(String(k.ue === undefined ? k.tsuki : k.ue));
  expect(g.shirase(), '知らせ').toBe(k.shirase ? M.shirase(k.shirase) + '消す' : '');
  if (k.err) expect(g.err()).toContain(k.err);
  else expect(g.err()).toBe('');
  upsertNashi(g);
}
function upsertNashi(g) {
  g.w.__q
    .filter((x) => x.p.indexOf('dk_shift_edits') === 0)
    .forEach((x) => expect('seikyu_yen' in x.body, '★upsert で 請求書を 送った★').toBe(false));
}
const RPC = 'rpc/dk_seikyu_uchi';

describe('出来事の 表（合計 5,000 を 見て 回1に 4,000 と 打った 後）', () => {
  it('1 3,000 Enter→すぐ 3,500 Enter＝3,500', async () => {
    const g = await aku(M.UTTA);
    g.w.__tomeru = true;
    await g.enter(g.ran(R1), '3000');
    await g.enter(g.ran(R1), '3500');
    expect(g.okutta(), '2本目は 1本目の 返事の 後').toEqual([RPC]);
    await g.kaesu(0);
    expect(g.okutta()).toEqual([RPC, RPC]);
    await g.kaesu(1);
    au(g, { r1: '3500', r2: '', souko: [3500, null], tsuki: 3500 });
  });
  const KAWATTA = async () => {
    const g = await aku(M.UTTA);
    g.meter(6000);
    await g.yomu();
    return g;
  };
  it('2 合計が 6,000 に 変わる→開き直す＝回1は 空＋知らせ・月次 6,000', async () => {
    au(await KAWATTA(), { r1: '', r2: '', souko: [4000, null], tsuki: 6000, shirase: '4,000' });
  });
  it('3 その後に 回2へ 3,000＝3,000・知らせなし・回1は 倉庫も 空', async () => {
    const g = await KAWATTA();
    await g.enter(g.ran(R2), '3000');
    expect(g.w.__yomi.length, '読み直しは しない').toBe(1); // 開き直しの 1本だけ
    au(g, { r1: '', r2: '3000', souko: [null, 3000], tsuki: 3000 });
  });
  it('4 開いた まま 6,000 に 変わる→回2に 3,000＝何も 保存しない→裏の 読みの 後→打ち直すと 3,000', async () => {
    const g = await aku(M.UTTA);
    g.meter(6000);
    g.w.__tomeru = true;
    await g.enter(g.ran(R2), '3000');
    expect(g.w.__yomi.length, '返事の 前に 読まない').toBe(0);
    g.w.__T.uraTanomu();
    await matsu(12);
    expect(g.w.__yomi.length, '頼まれても 返事の 前は 読まない').toBe(0);
    await g.kaesu(0);
    expect(g.w.__yomi.length).toBe(1);
    au(g, {
      ...{ r1: '', r2: '3000', souko: [4000, null], tsuki: 6000, shirase: '4,000' },
      err: M.CHIGAU,
    });
    await g.enter(g.ran(R2), '3000');
    await g.kaesu(1);
    au(g, { r1: '', r2: '3000', souko: [null, 3000], tsuki: 3000 });
  });
  it('5 同上で 回2に 3,000→すぐ 回1に 3,500＝2つとも 字・倉庫は 前の まま', async () => {
    const g = await aku(M.UTTA);
    g.meter(6000);
    g.w.__tomeru = true;
    await g.enter(g.ran(R2), '3000');
    await g.enter(g.ran(R1), '3500');
    await g.kaesu(0);
    await g.kaesu(1);
    au(g, {
      ...{ r1: '3500', r2: '3000', souko: [4000, null], tsuki: 6000, shirase: '4,000' },
      err: M.CHIGAU,
    });
    // 2つとも「だめ」＝どちらの 欄も 打ち直せば 送る
    await g.enter(g.ran(R1), '3500');
    await g.kaesu(2);
    expect(g.souko()).toEqual([3500, null]);
    expect(g.err(), '回2の 字は 残る').toContain(M.CHIGAU);
  });
  it('6 開いた 後に 回2（3,000）が 届く→回1に 4,500＝字', async () => {
    const g = await aku({ ...M.UTTA, tweak: (F) => F.shifts.pop() });
    g.w.__F.shifts.push(M.kai2());
    g.w.__F.goukei.push({ shift_id: R2, date: M.HI, goukei: 3000, saigo: null });
    await g.enter(g.ran(R1), '4500');
    au(g, {
      ...{ r1: '4500', r2: '', souko: [4000, null], tsuki: 8000, shirase: '4,000' },
      err: M.CHIGAU,
    });
  });
  it('6 外した 回が 戻る→回1に 4,500＝字', async () => {
    const g = await aku({ ...M.UTTA, tweak: (F) => (F.shifts[1].excluded = true) });
    g.w.__F.shifts[1].excluded = false;
    await g.enter(g.ran(R1), '4500');
    // 合計も 時刻も 同じ＝回1の 4,000 は まだ 使われて いる
    au(g, { r1: '4500', r2: '', souko: [4000, null], tsuki: 4000, err: M.CHIGAU });
  });
  it('7 手の 行を 足して 消した 後、古い 画面の まま 回2に 1,000＝4,000 と 1,000', async () => {
    const g = await aku(M.UTTA);
    g.meter(6000);
    g.meter(5000);
    await g.enter(g.ran(R2), '1000');
    au(g, { r1: '4000', r2: '1000', souko: [4000, 1000], tsuki: 5000 });
  });
  it('8 A が 古い まま・B が 回2に 3,000→A が 回1に 4,500＝A は 字・B の 3,000 が 見える', async () => {
    const g = await aku(M.UTTA);
    g.betsu(R2, 3000);
    await g.enter(g.ran(R1), '4500');
    au(g, { r1: '4500', r2: '3000', souko: [4000, 3000], tsuki: 7000, err: M.CHIGAU });
  });
  it('9 控えなし 3,000＋回2 古い 1,000、合計 8,000→［消す］＝8,000・知らせなし', async () => {
    const g = await aku(M.KONZAI);
    au(g, { r1: '', r2: '', souko: [3000, 1000], tsuki: 8000, shirase: '4,000' });
    g.w.__tomeru = true;
    await g.yubi(g.kesu());
    expect(g.kesu().disabled, '返事まで 押せない').toBe(true);
    await g.yubi(g.kesu());
    expect(g.okutta()).toEqual([RPC]);
    expect(nama(g.w.__q[0].body)).toMatchObject({ p_shift: null, p_yen: null });
    expect(nama(g.w.__q[0].body.p_mita.akeru).sort()).toEqual([R1, R2].sort());
    await g.kaesu(0);
    au(g, { r1: '', r2: '', souko: [null, null], tsuki: 8000 });
  });
  for (const gyaku of [false, true])
    it('10 請求書と すぐ 高速代' + (gyaku ? '（逆の 順）' : '') + '＝両方 残る', async () => {
      const g = await aku(M.UTTA);
      g.w.__tomeru = true;
      const jun = [() => g.enter(g.ran(R1), '4500'), () => g.enter(g.ran(R1, 'toll'), '900')];
      if (gyaku) jun.reverse();
      for (const f of jun) await f();
      await g.kaesu(0);
      await g.kaesu(1);
      au(g, { r1: '4500', r2: '', souko: [4500, null], tsuki: 4500 });
      expect(g.w.__F.edits[0].toll_yen).toBe(900);
      expect(g.ran(R1, 'toll').value).toBe('900');
      await g.yomu();
      expect(g.ran(R1, 'toll').value).toBe('900');
    });
  it('11 書けたが 返事が 切れる＝読みの 後 字の 知らせが 消えて 4,000', async () => {
    const g = await aku();
    g.w.__tomeru = true;
    g.w.__yomiTome = true;
    await g.enter(g.ran(R1), '4000');
    await g.kaesu(0, 'kireta');
    expect(g.err()).toContain(M.KOROBI);
    g.w.__yomiQ[0]();
    await matsu(16);
    au(g, { r1: '4000', r2: '', souko: [4000, null], tsuki: 4000 });
  });
  it('11-2 書けたが 返事が 切れ、読む 前に メーターが 6,000 に 変わる＝字は 消え 知らせが 出る', async () => {
    const g = await aku();
    g.w.__tomeru = true;
    g.w.__yomiTome = true;
    await g.enter(g.ran(R1), '4000');
    await g.kaesu(0, 'kireta');
    g.meter(6000);
    g.w.__yomiTome = false;
    await g.yomu();
    au(g, { r1: '', r2: '', souko: [4000, null], tsuki: 6000, shirase: '4,000' });
  });
  for (const dou of ['todokazu', 'korobi', 'P0001'])
    it(
      '12 書けず 返事が 切れる（元が 古い 4,000・同じ 字・' + dou + '）＝4,000 と 字',
      async () => {
        const g = await aku({ ...M.UTTA, goukei: 6000 });
        g.w.__tomeru = true;
        await g.enter(g.ran(R1), '4000');
        await g.kaesu(0, dou);
        expect(g.w.__yomi.length, '裏の 読み 1本').toBe(1);
        au(g, {
          ...{ r1: '4000', r2: '', souko: [4000, null], tsuki: 6000, shirase: '4,000' },
          err: M.KOROBI,
        });
      }
    );
  it('12-2 控えなし 3,000 を 空に して 書けた・返事が 切れる＝字の 知らせは 消える', async () => {
    const g = await aku({ e1: { seikyu_yen: 3000 } });
    g.w.__tomeru = true;
    await g.enter(g.ran(R1), '');
    await g.kaesu(0, 'kireta');
    au(g, { r1: '', r2: '', souko: [null, null], tsuki: 5000 });
  });
  it('12-3 空に したが 書けず 切れる＝空の まま 字', async () => {
    const g = await aku({ e1: { seikyu_yen: 3000 } });
    g.w.__tomeru = true;
    await g.enter(g.ran(R1), '');
    await g.kaesu(0, 'todokazu');
    au(g, { r1: '', r2: '', souko: [3000, null], tsuki: 3000, err: M.KOROBI });
  });
  for (const mae of [false, true]) {
    const na = mae ? '（前の 保存を 待つ 間）' : '';
    it(
      '13 控えなし 3,000＋回2 古い 1,000→回2に 2,000 を 打ちかけ→ ›' + na + '＝2,000だけ',
      async () => {
        const g = await aku(M.KONZAI);
        g.w.__tomeru = true;
        if (mae) await g.enter(g.ran(R1, 'toll'), '900');
        g.utsu(g.ran(R2), '2000');
        await g.tsugi();
        expect(g.document.getElementById('hiSel').value).toBe(U.TSUGI);
        expect(g.w.__yomi.length, '返事の 前に 次の 日を 読まない').toBe(0);
        if (mae) await g.kaesu(0);
        await g.kaesu(mae ? 1 : 0);
        expect(g.souko()).toEqual([null, 2000]);
        expect(tsuki(g)).toBe(2000);
        await g.modoru();
        au(g, { r1: '', r2: '2000', souko: [null, 2000], tsuki: 2000 });
      }
    );
    it('13 同じ 所で ［消す］→ ›' + na + '＝8,000', async () => {
      const g = await aku(M.KONZAI);
      g.w.__tomeru = true;
      if (mae) await g.enter(g.ran(R1, 'toll'), '900');
      await g.yubi(g.kesu());
      await g.tsugi();
      if (mae) await g.kaesu(0);
      await g.kaesu(mae ? 1 : 0);
      expect(g.souko()).toEqual([null, null]);
      expect(tsuki(g)).toBe(8000);
      await g.modoru();
      au(g, { r1: '', r2: '', souko: [null, null], tsuki: 8000 });
    });
  }
});

describe('日を 変えた 後の 返事', () => {
  it('ほかで 変わった＝次の 日に「保存していません」・戻ると 字と 訳', async () => {
    const g = await aku(M.UTTA);
    g.w.__tomeru = true;
    g.utsu(g.ran(R2), '2000');
    await g.tsugi();
    g.meter(6000);
    await g.kaesu(0);
    expect(g.err()).toContain('8月2日 1号車 請求書「2000」は保存していません');
    await g.modoru();
    au(g, {
      ...{ r1: '', r2: '2000', souko: [4000, null], tsuki: 6000, shirase: '4,000' },
      err: M.CHIGAU,
    });
  });
  it('書けたが 返事が 切れた＝戻って 読めたら 字の 知らせは 消える', async () => {
    const g = await aku(M.UTTA);
    g.w.__tomeru = true;
    g.utsu(g.ran(R2), '2000');
    await g.tsugi();
    await g.kaesu(0, 'kireta');
    await g.modoru();
    au(g, { r1: '4000', r2: '2000', souko: [4000, 2000], tsuki: 6000 });
  });
});

describe('決め', () => {
  it('1 電子決済の 越えは 使う 額で 見る（古い 4,000 で なく メーターの 2,000）', async () => {
    const tweak = (F) => {
      F.shifts[0].fare_total_yen = 8000;
      F.shifts[1].fare_total_yen = 0;
    };
    const e1 = { ...M.UTTA.e1, denshi_uchi_yen: 5000 };
    const ji = (g) => g.sha1().textContent;
    const g = await aku({ e1, goukei: 2000, tweak });
    g.sha1 = () => g.document.querySelector('.ran-ue [data-denshi-hint]');
    expect(ji(g), '5,000＋2,000＜8,000').not.toContain('より多く');
    g.meter(3001);
    await g.yomu();
    expect(ji(g), '5,000＋3,001＞8,000').toContain('売上（8,000円）より多くなっています');
    // 回2に 合う 1,000・回1は 古い 4,000＝1,000だけ
    const e2 = { seikyu_yen: 1000, seikyu_mita: '2000@@1000@1700000000000' };
    const h = await aku({ e1, e2, goukei: 2000, tweak });
    h.sha1 = () => h.document.querySelector('.ran-ue [data-denshi-hint]');
    expect(ji(h), '5,000＋1,000＜8,000').not.toContain('より多く');
  });
  it('1 ［この回を消す］の 止めは 生の 額（使って いない 額が 在る 0円の 回は 釦を 出さない）', async () => {
    const zero = (F) =>
      Object.assign(F.shifts[1], { fare_total_yen: 0, trip_count: 0, actual_total_m: 0 });
    const e2 = { seikyu_yen: 1000, seikyu_mita: '4000@@1000@1700000000000' };
    const aru = (g) => !!g.document.querySelector('[data-hazusu-sid="' + R2 + '"]');
    expect(aru(await aku({ tweak: zero }))).toBe(true);
    expect(aru(await aku({ tweak: zero, e2 }))).toBe(false);
  });
  it('1 手入力の 請求書が 在る 車＝古い 額を 除いた 後の 順（月次と 同じ 3,000）', async () => {
    const te = { seikyu_yen: 3000, seikyu_jun: 'gaku', seikyu_ato: 0 };
    const den = { denshi_jun: 'gaku', denshi_ato: 0 };
    const g = await aku({
      ...M.UTTA,
      tweak: (F) => F.manualDays.push(U.te(M.A, M.HI, { ...te, ...den })),
    });
    expect([g.ue(), tsuki(g)]).toEqual(['4000', 4000]);
    g.meter(6000);
    await g.yomu();
    au(g, { r1: '', r2: '', souko: [4000, null], tsuki: 3000, shirase: '4,000' });
    // 後で 打った 方＝打った 額
    await g.enter(g.ran(R2), '1200');
    au(g, { r1: '', r2: '1200', souko: [null, 1200], tsuki: 1200 });
  });
  it('2 空＝null・0＝請求書 なし も 同じ 道', async () => {
    const g = await aku(M.UTTA);
    await g.enter(g.ran(R1), '0');
    au(g, { r1: '0', r2: '', souko: [0, null], tsuki: 0 });
    await g.enter(g.ran(R1), '');
    au(g, { r1: '', r2: '', souko: [null, null], tsuki: 5000 });
    expect(g.okutta()).toEqual([RPC, RPC]);
  });
  it('2 change が 来ない 離れ方・打ち直しも 同じ 道', async () => {
    const g = await aku(M.UTTA);
    g.w.__tomeru = true;
    g.utsu(g.ran(R1), '3500');
    g.ran(R1).blur();
    await matsu(12);
    await g.kaesu(0, 'korobi');
    g.utsu(g.ran(R1), '3500');
    g.ran(R1).blur();
    await matsu(12);
    await g.kaesu(1);
    expect(g.okutta()).toEqual([RPC, RPC]);
    au(g, { r1: '3500', r2: '', souko: [3500, null], tsuki: 3500 });
  });
  it('3 返りは 重ねる＝高速代・電子決済は 残り、打ちかけの 欄は 触らない', async () => {
    const g = await aku({ ...M.UTTA, e2: { denshi_uchi_yen: 1200 } });
    g.w.__tomeru = true;
    await g.enter(g.ran(R1), '4500');
    g.utsu(g.ran(R2), '77');
    await g.kaesu(0);
    expect(g.ran(R2).value).toBe('77');
    expect(g.ran(R1, 'toll').value).toBe('700');
    expect(g.ran(R2, 'denshi_uchi_yen').value).toBe('1200');
    expect(g.w.__yomi.length).toBe(0);
  });
  const YOME = {
    読めない: [{}, { yomenai: ['dk_meisai_gyoumu_goukei'] }],
    '1,000行': [
      {
        tweak: (F) => {
          for (let i = 0; i < 999; i++)
            F.goukei.push({ shift_id: 'x' + i, date: M.HI, goukei: 1, saigo: null });
        },
      },
    ],
    時刻が読めない: [{ ...M.UTTA, tweak: (F) => (F.goukei[0].saigo = 'x') }],
  };
  for (const na of Object.keys(YOME))
    it('6 メーターの 合計を 読めない（' + na + '）＝請求書の 欄だけ 打てない', async () => {
      const g = await aku(...YOME[na]);
      const hint = g.ran(R1).closest('.frow').querySelector('[data-seikyu-hint]').textContent;
      expect(hint).toBe(M.YOMENAI);
      expect([g.ran(R1).disabled, g.ran(R2).disabled]).toEqual([true, true]);
      expect(g.kesu()).toBe(null);
      expect(g.ran(R1, 'toll').disabled).toBe(false);
      expect(g.ran(R1, 'denshi_uchi_yen').disabled).toBe(false);
    });
  it('7 ［消す］が 転ぶ＝「消せませんでした」・釦は 残る→もう一度で 消える', async () => {
    const g = await aku(M.KONZAI);
    g.w.__tomeru = true;
    await g.yubi(g.kesu());
    await g.kaesu(0, 'korobi');
    expect(g.shirase()).toBe(M.shirase('4,000') + '消す' + M.KESENAI);
    expect(g.kesu().disabled).toBe(false);
    expect(g.souko()).toEqual([3000, 1000]);
    await g.yubi(g.kesu());
    await g.kaesu(1);
    au(g, { r1: '', r2: '', souko: [null, null], tsuki: 8000 });
  });
  it('7 ［消す］の 前に 別の 画面が 打って いた＝消さない・今の 姿に なる', async () => {
    const g = await aku(M.KONZAI);
    g.betsu(R2, 2500, [R1]);
    await g.yubi(g.kesu());
    au(g, { r1: '', r2: '2500', souko: [null, 2500], tsuki: 2500 });
  });
  it('7 打ちかけの まま ［消す］＝打った 額を 保存し、消す 物は もう 無い', async () => {
    const g = await aku(M.KONZAI);
    g.w.__tomeru = true;
    g.utsu(g.ran(R2), '2000');
    await g.yubi(g.kesu());
    await g.kaesu(0);
    expect(g.okutta()).toEqual([RPC]);
    au(g, { r1: '', r2: '2000', souko: [null, 2000], tsuki: 2000 });
  });
});

describe('画面が 先に 出た（倉庫に 関数が 無い＝404）', () => {
  it('何も 保存されず 打った 字と 訳が 残る・前の 額は そのまま', async () => {
    const g = await aku(M.UTTA, { uchiNai: true });
    await g.enter(g.ran(R1), '4500');
    au(g, { r1: '4500', r2: '', souko: [4000, null], tsuki: 4000, err: M.KOROBI, ue: 4000 });
  });
});
