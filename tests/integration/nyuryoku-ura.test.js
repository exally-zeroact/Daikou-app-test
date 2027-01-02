// ============================================================
// ★入力の 画面＝打っている 途中に 描き直さない（裏で 読む）★ 2027-01-02 Y2
//   紙 reports/daikome_kotoba_2027-01-01/sadame_y2_ura_v8.md の 決め1〜9 と「出来事」を 1行ずつ（期待値は 手で 書いた）
//   画面の 中の 台本を そのまま 動かす。本物の 焦点・選び・click の 順は e2e（nyuryoku-ura.spec.js）
// ============================================================
import { describe, it, expect } from 'vitest';

const K = require('../e2e/nyuryoku-souko.js');
const U = require('../e2e/nyuryoku-ura-zairyou.js');
const Z = require('../e2e/nyuryoku-te-jun-zairyou.js');
const { hiraku, matsu } = require('../helpers/nyuryoku-hiraku.js');
const { A, B, C } = U;

async function aku(tweak, o) {
  const g = await hiraku(U.zairyou(tweak), { hi: U.HI, ...o });
  U.tsunagu(g.w);
  g.w.__T.load(); // 繋いだ 倉庫（明細の 行）で 読み直して から 数える
  await matsu(12);
  g.w.__yomi.length = 0;
  const d = g.document;
  const w = g.w;
  const hitotsu = (s) => d.querySelector(s);
  const utsu = (i, ji) => {
    if (i.disabled) return false; // 閉じた 欄には 打てない
    i.focus();
    i.value = ji;
    i.okosu('input');
    return true;
  };
  return Object.assign(g, {
    hitotsu,
    utsu, // 打つ（離れない）
    tab: async (i, ji) => {
      if (ji !== undefined) utsu(i, ji);
      i.blur();
      await matsu(12);
    },
    enter: async (i, ji) => {
      utsu(i, ji);
      i.okosu('keydown', { key: 'Enter' });
      await matsu(12);
    },
    // 指で 押す：焦点が 離れる → 途中で suru → 離して click。noBlur＝釦で 焦点が 動かない 端末
    osu: async (b, suru, noBlur) => {
      b.okosu('pointerdown');
      if (d.activeElement && !noBlur) d.activeElement.blur();
      if (suru) await suru();
      b.okosu('pointerup');
      b.click();
      await matsu(12);
    },
    kaesu: async (n, dou) => {
      w.__q[n].kaesu(dou);
      await matsu(12);
    },
    yomiKaesu: async (n) => {
      w.__yomiQ[n]();
      await matsu(12);
    },
    uri: () => g.ran('sales_yen', B),
    mei: () => hitotsu('input[data-meisai-id="m1"]'),
    jou: () => hitotsu('input[data-jouha-sid]'),
    sha: (dev) => hitotsu('.sha[data-car="' + dev + '"]'),
    err: () =>
      d.getElementById('err').style.display === 'none' ? '' : hitotsu('#err').textContent,
    gray: () => !!d.getElementById('tomeJi'),
    okutta: () => w.__q.map((x) => [x.p.split('?')[0], x.m]),
    uriOkuri: () =>
      w.__q
        .filter((x) => x.p.indexOf('dk_manual_days') === 0 && x.body)
        .map((x) => x.body.sales_yen),
    teRow: (dev, hi) =>
      w.__F.manualDays.find((x) => x.device_id === dev && x.work_date === (hi || U.HI)),
    chip: (emp, dev) => hitotsu('[data-chip-emp="' + emp + '"][data-chip-dev="' + dev + '"]'),
  });
}
const aiteru = (g, dev) =>
  Array.from(
    g.sha(dev).querySelectorAll('.sha-naka input, .sha-naka button:not([data-tojiru])')
  ).filter((x) => !x.disabled).length;

describe('出来事の 表', () => {
  const NAOSU = {
    明細を直す: { f: (g) => g.enter(g.mei(), '2500'), ji: '直しました' + U.MATSU },
    乗車を直す: { f: (g) => g.enter(g.jou(), '2500'), ji: '直しました' + U.MATSU },
    回を外す: {
      zai: (F) => U.zeroKai(F),
      f: (g) => g.osu(g.hitotsu('[data-hazusu-sid]')),
      ji: U.MATSU,
    },
  };
  for (const na of Object.keys(NAOSU))
    it('1 車A の ' + na + '→車B へ 4100 を 打ちかけ→返事→Tab＝4,100 を 1回・読み1本', async () => {
      const g = await aku(NAOSU[na].zai);
      g.w.__tomeru = true;
      await NAOSU[na].f(g);
      expect(aiteru(g, A), '押した 時から 閉じる').toBe(0);
      g.utsu(g.uri(), '4100');
      await g.kaesu(0);
      expect(g.gray(), '灰色に しない').toBe(false);
      expect(g.uri().disabled).toBe(false);
      expect(g.uri().value).toBe('4100');
      expect(g.w.__yomi.length, '打っている 間は 読まない').toBe(0);
      expect(aiteru(g, A), '塗りまで 打てない').toBe(0);
      const ji = Array.from(g.sha(A).querySelectorAll('[data-toji]'));
      expect(ji.map((x) => x.textContent).join('')).toBe(NAOSU[na].ji);
      await g.tab(g.uri());
      await g.kaesu(1);
      await matsu(12);
      expect(g.uriOkuri()).toEqual([4100]);
      expect(g.w.__yomi.length).toBe(1);
      expect(g.uri().value).toBe('4100');
      expect(aiteru(g, A), '塗ったら 開く').toBeGreaterThan(0);
      expect(g.sha(A).querySelectorAll('[data-toji]').length).toBe(0);
      if (na === '回を外す') expect(g.hitotsu('[data-modosu-sid]')).toBeTruthy();
    });
  it('1 ［戻す］の 車も 押した 時から 塗りまで 閉じる', async () => {
    const g = await aku((F) => U.zeroKai(F, true));
    g.w.__tomeru = true;
    await g.osu(g.hitotsu('[data-modosu-sid]'));
    expect(aiteru(g, A)).toBe(0);
    g.utsu(g.uri(), '4100');
    await g.kaesu(0);
    expect(aiteru(g, A)).toBe(0);
    expect(g.sha(A).textContent).toContain(U.MATSU);
    await g.tab(g.uri());
    await g.kaesu(1);
    await matsu(12);
    expect(aiteru(g, A)).toBeGreaterThan(0);
    expect(g.hitotsu('[data-hazusu-sid]')).toBeTruthy();
  });

  it('2 読みの 途中に 打つ＝読みを 捨て 字は 残る→Tab で 保存→読み1本', async () => {
    const g = await aku();
    g.w.__yomiTome = true;
    g.w.__T.uraTanomu();
    await matsu(12);
    expect(g.w.__yomi.length).toBe(1);
    g.utsu(g.uri(), '4100');
    await g.yomiKaesu(0);
    expect(g.uri().value).toBe('4100');
    expect(g.uriOkuri()).toEqual([]);
    await g.tab(g.uri());
    expect(g.uriOkuri()).toEqual([4100]);
    expect(g.w.__yomi.length, '後で 1本だけ').toBe(2);
    await g.yomiKaesu(1);
    expect(g.uri().value).toBe('4100');
    expect(g.w.__yomi.length).toBe(2);
  });
  it('2 頼みが 3本＝読みは 1本', async () => {
    const g = await aku();
    g.utsu(g.uri(), '4100');
    for (let i = 0; i < 3; i++) g.w.__T.uraTanomu();
    await matsu(12);
    expect(g.w.__yomi.length).toBe(0);
    await g.tab(g.uri());
    expect(g.w.__yomi.length).toBe(1);
    expect(g.uriOkuri()).toEqual([4100]);
  });

  for (const saki of [true, false])
    it(
      '3 8/2 の 裏の 読みの 間に ›→8/3 を 塗る ' + (saki ? '前' : '後') + ' に 返る＝捨てる',
      async () => {
        const g = await aku();
        g.w.__yomiTome = true;
        await g.enter(g.mei(), '2500');
        expect(g.w.__yomi.length).toBe(1);
        g.hitotsu('#nextD').click();
        await matsu(12);
        expect(g.w.__yomi.length).toBe(2);
        for (const n of saki ? [0, 1] : [1, 0]) await g.yomiKaesu(n);
        expect(g.gray()).toBe(false);
        expect(g.uri().value).toBe('5000');
        await g.osu(g.chip(K.TARO, B));
        await g.tab(g.ran('hours', B), '4');
        const o = g.w.__q.slice(1).map((x) => x.body);
        expect(o.map((b) => b.work_date)).toEqual([U.TSUGI, U.TSUGI]);
        // 2027-01-02 T1：送るのは 打った 時間だけ。売上・高速代は 倉庫の 行に 残る
        expect([o[1].sales_yen, o[1].toll_yen, o[1].hours]).toEqual([undefined, undefined, 4]);
        const r = g.F.manualDays.filter((x) => x.work_date === U.TSUGI && x.device_id === B)[0];
        expect([r.sales_yen, r.toll_yen, r.hours]).toEqual([5000, 700, 4]);
      }
    );

  it('4 明細の 返事の 前に ›＝8/3 の 読みだけ', async () => {
    const g = await aku();
    g.w.__tomeru = true;
    await g.enter(g.mei(), '2500');
    g.hitotsu('#nextD').click();
    await matsu(12);
    expect(g.w.__yomi.length).toBe(0);
    await g.kaesu(0);
    await matsu(12);
    expect(g.w.__yomi.length).toBe(1);
    expect(g.w.__yomi[0]).toContain(encodeURIComponent('2026-08-02T15:00:00'));
    expect(g.uri().value).toBe('5000');
  });

  it('5 車A の 明細の 返事待ち→車C を ［消す］→A の 返事が 先→C に 時間 4＝売上は 戻らない', async () => {
    const g = await aku();
    g.w.__tomeru = true;
    await g.enter(g.mei(), '2500');
    await g.osu(g.hitotsu('[data-man-del="' + C + '"]'));
    await g.kaesu(0);
    expect(g.w.__yomi.length, '消す 前の 行を 読まない').toBe(0);
    await g.kaesu(1);
    await matsu(12);
    expect(g.w.__yomi.length).toBe(1);
    expect(g.ran('sales_yen', C).value).toBe('');
    await g.tab(g.ran('hours', C), '4');
    await g.kaesu(2);
    expect([g.teRow(C).sales_yen, g.teRow(C).hours]).toEqual([0, 4]);
  });

  for (const na of ['mei', 'jou'])
    it(
      '6 ' + (na === 'mei' ? '明細' : '乗車') + ' に 5000 Enter→すぐ 6000＝閉じて 打てない・5,000',
      async () => {
        const g = await aku();
        g.w.__tomeru = true;
        await g.enter(g[na](), '5000');
        expect(g.utsu(g[na](), '6000')).toBe(false);
        await g.kaesu(0);
        await matsu(12);
        expect(g.okutta().length).toBe(1);
        expect(g[na]().value).toBe('5000');
        expect(g[na]().disabled).toBe(false);
      }
    );

  for (const [na, erabu, ato] of [
    ['全部', [0, 4], [0, 4]],
    ['末尾', [4, 4], [4, 4]],
    ['途中', [1, 2], [1, 2]],
  ])
    it('7 焦点と 選び（' + na + '）が 塗った 後も 同じ', async () => {
      const g = await aku();
      g.w.__tomeru = true;
      await g.enter(g.mei(), '2500');
      const mae = g.uri();
      mae.focus();
      mae.setSelectionRange(...erabu);
      await g.kaesu(0);
      await matsu(12);
      const i = g.uri();
      expect(i, '塗った').not.toBe(mae);
      expect(g.document.activeElement).toBe(i);
      expect([i.selectionStart, i.selectionEnd]).toEqual(ato);
    });

  it('8 車B で 打ちかけ→Tab→次の 欄へ すぐ 77＝77 が 入る・車B も 保存', async () => {
    const g = await aku();
    g.w.__tomeru = true;
    await g.enter(g.mei(), '2500');
    await g.tab(g.uri(), '4100');
    g.utsu(g.ran('toll', B), '77');
    await g.kaesu(0);
    await g.kaesu(1);
    expect(g.ran('toll', B).value).toBe('77');
    expect(g.w.__yomi.length).toBe(0);
    await g.tab(g.ran('toll', B));
    await g.kaesu(2);
    await matsu(12);
    expect([g.teRow(B).sales_yen, g.teRow(B).toll_yen]).toEqual([4100, 77]);
    expect(g.w.__yomi.length).toBe(1);
  });

  const nori = (F) =>
    F.workHours.push({
      company_id: K.CO,
      work_date: U.HI,
      employee_id: K.JIRO,
      device_id: C,
      hours: 3,
    });
  const OSU = {
    札: [(g) => g.chip(K.TARO, C), ['dk_work_hours', 'POST']],
    '✕': [(g) => g.hitotsu('[data-del-emp="' + K.JIRO + '"]'), ['dk_work_hours', 'DELETE']],
    消す: [(g) => g.hitotsu('[data-man-del="' + C + '"]'), ['dk_manual_days', 'DELETE']],
  };
  for (const na of Object.keys(OSU))
    for (const noBlur of [false, true])
      it(
        '9 車B で 打ちかけ→' +
          na +
          ' を 押す' +
          (noBlur ? '（焦点が 動かない 端末）' : '') +
          '＝車B を 保存・押した事も 1回',
        async () => {
          const g = await aku(nori);
          g.utsu(g.uri(), '4100');
          const b = OSU[na][0](g);
          // 押している 間に 車B の 返事が 来ても、押した 釦は 消えない
          await g.osu(b, () => matsu(12).then(() => expect(b.isConnected).toBe(true)), noBlur);
          const o = g.okutta();
          expect(o.length).toBe(2);
          expect(o).toContainEqual(OSU[na][1]);
          expect(g.uriOkuri()).toEqual([4100]);
        }
      );

  it('10 ［手入力を 消す］→返事の 前に 4100→返事→Tab＝4,100 を 1回', async () => {
    const g = await aku();
    g.w.__tomeru = true;
    await g.osu(g.hitotsu('[data-man-del="' + B + '"]'));
    g.utsu(g.uri(), '4100');
    await g.kaesu(0);
    expect(g.uri().value).toBe('4100');
    await g.tab(g.uri());
    await g.kaesu(1);
    await matsu(12);
    expect(g.uriOkuri()).toEqual([4100]);
    expect(g.uri().value).toBe('4100');
    expect(g.teRow(B).sales_yen).toBe(4100);
  });

  for (const itsu of ['前', '途中', '後'])
    it('11 手入力の 電子決済→時間 4.5→DK001 の 返事（時間の ' + itsu + '）', async () => {
      const g = await aku((F) => {
        F.manualDays[0].sales_yen = 0;
      });
      g.w.__tomeru = true;
      await g.tab(g.ran('denshi_yen', B), '5000');
      g.F.shifts.push(U.kai(U.SB, B, U.HI)); // メーターが 届いた
      const jikan = () => g.ran('hours', B);
      if (itsu === '前') g.w.__q[0].kaesu('DK001');
      g.utsu(jikan(), itsu === '途中' ? '4' : '4.5');
      if (itsu === '途中') {
        await g.kaesu(0, 'DK001');
        expect(jikan().disabled, '★返事の 時に 閉じる★').toBe(false);
        g.utsu(jikan(), '4.5');
      }
      await g.tab(jikan());
      if (itsu === '後') await g.kaesu(0, 'DK001');
      await g.kaesu(1);
      await matsu(12);
      expect(g.okutta().length).toBe(2);
      expect(g.w.__q[1].body.hours).toBe(4.5);
      expect(g.err()).toBe(
        '8月2日 2号車 電子決済 5,000円は保存していません。メーターの欄に打ち直してください✕'
      );
      expect(
        Array.from(g.sha(B).querySelectorAll('[data-tebiki-nokori]')).map((x) => x.textContent)
      ).toEqual(['手入力の時間 4.5は使っていません']);
      expect(g.w.__yomi.length).toBe(1);
    });
});

describe('決め', () => {
  it('1 裏の 読みは 欄を 灰色に しない・塗るまで 手元も 駐車場代も 変えない', async () => {
    const g = await aku();
    g.w.__yomiTome = true;
    g.F.manualDays[0].sales_yen = 9999; // 他の 端末
    g.w.__T.uraTanomu();
    await matsu(12);
    expect(g.gray()).toBe(false);
    expect(g.uri().value).toBe('3000');
    expect(g.uri().disabled).toBe(false);
    await g.yomiKaesu(0);
    expect(g.uri().value).toBe('9999');
  });
  it('2 灰色の 読みが 始まったら 裏の 頼みは 捨てる（読みは 1本）', async () => {
    const g = await aku();
    g.w.__yomiTome = true;
    g.w.__T.uraTanomu();
    g.w.__T.load();
    g.w.__T.uraTanomu();
    await matsu(12);
    expect(g.w.__yomi.length).toBe(1);
    await g.yomiKaesu(0);
    expect(g.gray()).toBe(false);
    expect(g.w.__yomi.length).toBe(1);
  });
  it('3 押している 間は 塗らない・離して click が 済んでから 塗る', async () => {
    const g = await aku();
    const b = g.chip(K.TARO, B);
    b.okosu('pointerdown');
    g.w.__T.uraTanomu();
    await matsu(12);
    expect(b.isConnected).toBe(true);
    b.okosu('pointerup');
    await matsu(12);
    expect(b.isConnected, '指は 離してから click が 来る').toBe(true);
    b.click();
    await matsu(20);
    expect(b.isConnected).toBe(false);
    expect(g.w.__F.workHours.map((x) => x.device_id)).toEqual([B]);
  });
  // 前からの 覚え書き：返事の 後・塗る 前に 古い 札（もう 足した 人）が 押せると、同じ 人が 黙って 別の 車へ 移る
  it('4 札の 返事の 後 塗る 前は 札も ✕ も 押せない・塗ったら 押せる', async () => {
    const g = await aku();
    g.w.__tomeru = true;
    await g.osu(g.chip(K.TARO, B));
    g.utsu(g.uri(), '4100');
    await g.kaesu(0);
    const furui = g.chip(K.TARO, C);
    expect(furui, '塗る 前＝古い 札').toBeTruthy();
    expect(furui.disabled).toBe(true);
    furui.click();
    await matsu();
    expect(g.okutta().length).toBe(1);
    await g.tab(g.uri());
    await g.kaesu(1);
    expect(g.chip(K.TARO, C)).toBe(null);
    expect(g.chip(K.JIRO, C).disabled).toBe(false);
    expect(g.hitotsu('[data-del-emp="' + K.TARO + '"]').disabled).toBe(false);
  });
  it('4 ✕ の 返事の 後 塗る 前は 外した 人の 欄に 打てない', async () => {
    const g = await aku((F) =>
      F.workHours.push({
        company_id: K.CO,
        work_date: U.HI,
        employee_id: K.JIRO,
        device_id: C,
        hours: 3,
      })
    );
    g.w.__tomeru = true;
    await g.osu(g.hitotsu('[data-del-emp="' + K.JIRO + '"]'));
    g.utsu(g.uri(), '4100');
    await g.kaesu(0);
    expect(g.hitotsu('[data-wh-emp="' + K.JIRO + '"]').disabled).toBe(true);
  });
  it('4 読み直しが 待っていれば 読みだけ（乗った人・車だけの 塗りを 別に しない）', async () => {
    const g = await aku();
    g.w.__tomeru = true;
    await g.enter(g.mei(), '2500');
    await g.osu(g.chip(K.TARO, B));
    g.w.__yomiTome = true;
    await g.kaesu(0);
    await g.kaesu(1);
    expect(g.w.__yomi.length).toBe(1);
    expect(g.chip(K.TARO, B).disabled, '読みの 間も 古い 札は 押せない').toBe(true);
    await g.yomiKaesu(0);
    expect(g.hitotsu('[data-del-emp="' + K.TARO + '"]').disabled).toBe(false);
  });
  for (const [na, suru] of [
    ['‹', (g) => g.hitotsu('#prevD').click()],
    ['日の 欄', (g) => g.hi('2026-08-04')],
    ['［もう一度 読む］', (g) => g.w.__mou()],
  ])
    it('6 焦点が 残った まま ' + na + '＝前の 日として 1回 送って から 読む', async () => {
      const g = await aku();
      g.w.DKSession.showUnknownBar = (_, f) => {
        g.w.__mou = f;
      };
      g.w.__T.load();
      await matsu(12);
      g.w.__tomeru = true;
      g.utsu(g.uri(), '4100');
      const mae = g.w.__yomi.length;
      suru(g);
      await matsu(12);
      expect(g.w.__q.map((x) => [x.body.work_date, x.body.sales_yen])).toEqual([[U.HI, 4100]]);
      expect(g.gray()).toBe(true);
      expect(g.w.__yomi.length).toBe(mae);
      await g.kaesu(0);
      await matsu(12);
      expect(g.w.__yomi.length).toBe(mae + 1);
      expect(g.gray()).toBe(false);
    });
  it('7 前の 売上・回数の 保存の 返事が 来ても 閉じた 車は 開かない', async () => {
    const g = await aku((F) => (F.edits = []), {});
    const uri = g.hitotsu('input[data-uri-sid="' + U.SA + '"]');
    const kazu = g.hitotsu('input[data-kazu-sid="' + U.SA + '"]');
    g.w.__tomeru = true;
    await g.tab(uri, '9000');
    await g.tab(kazu, '5');
    await g.enter(g.mei(), '2500');
    await g.kaesu(0);
    await g.kaesu(1);
    expect(uri.isConnected).toBe(true);
    expect([uri.disabled, kazu.disabled]).toEqual([true, true]);
    expect(aiteru(g, A)).toBe(0);
  });
  it('9 裏の 読みが 転ぶ＝読めませんの 止め', async () => {
    const g = await aku();
    g.w.__yomiDame = true;
    await g.enter(g.mei(), '2500');
    expect(g.hitotsu('#tomeJi').textContent).toContain('この日の記録を読めないので');
    expect(g.uri().disabled).toBe(true);
  });
  it('9 返事が 来ない まま 20秒＝転んだ のと 同じ（閉じた 車を 黙って 閉じ 続けない）・遅れた 返事は 塗らない', async () => {
    const moto = globalThis.setTimeout;
    globalThis.setTimeout = (f, ms) => moto(f, ms === 20000 ? 800 : ms);
    try {
      const g = await aku();
      g.w.__yomiTome = true;
      await g.enter(g.mei(), '2500');
      expect(g.gray()).toBe(false);
      await new Promise((ok) => moto(ok, 1000));
      expect(g.hitotsu('#tomeJi').textContent).toContain('この日の記録を読めないので');
      await g.yomiKaesu(0);
      expect(g.hitotsu('#tomeJi').textContent).toContain('この日の記録を読めないので');
      expect(g.uri().disabled).toBe(true);
    } finally {
      globalThis.setTimeout = moto;
    }
  });
  it('9 転んだ 時に 忙しければ 捨てて 後で 読む', async () => {
    const g = await aku();
    g.w.__yomiDame = true;
    g.w.__T.uraTanomu();
    await Promise.resolve();
    g.utsu(g.uri(), '4100');
    await matsu(12);
    expect(g.gray()).toBe(false);
    g.w.__yomiDame = false;
    await g.tab(g.uri());
    expect(g.gray()).toBe(false);
    expect(g.uri().value).toBe('4100');
    expect(g.w.__yomi.length).toBeGreaterThan(0);
  });
});

// ★保存の 口の 全部★＝返事の 前は 裏の 読みを 始めない（1つでも 数えないと ★忙しい★の 判じに 穴が 出る）
describe('保存の 口は 全部 数える（HOZON_KAZU）', () => {
  const sid = (f) => (g) => g.hitotsu('input[data-sid="' + U.SA + '"][data-f="' + f + '"]');
  const jiro = (F) =>
    F.workHours.push({
      company_id: K.CO,
      work_date: U.HI,
      employee_id: K.JIRO,
      device_id: C,
      hours: 3,
    });
  const KUCHI = [
    ['手入力の 欄', (g) => g.tab(g.uri(), '4100')],
    ['メーターの 実費', (g) => g.tab(sid('toll')(g), '300')],
    [
      '請求書（車×日）',
      (g) => g.tab(g.hitotsu('input[data-hi-dev="' + A + '"][data-f="seikyu_hi_yen"]'), '300'),
    ],
    ['メーターの 電子決済（2本）', (g) => g.tab(sid('denshi_uchi_yen')(g), '300'), 2],
    ['メーターの 売上', (g) => g.tab(g.hitotsu('input[data-uri-sid]'), '9000')],
    ['メーターの 時間', (g) => g.tab(g.hitotsu('input[data-hours-sid]'), '3')],
    ['メーターの 回数', (g) => g.tab(g.hitotsu('input[data-kazu-sid]'), '5')],
    ['乗った人の 時間', (g) => g.tab(g.hitotsu('input[data-wh-emp]'), '5'), 1, jiro],
    ['乗った人の 札', (g) => g.osu(g.chip(K.TARO, B))],
    ['乗った人の ✕', (g) => g.osu(g.hitotsu('[data-del-emp]')), 1, jiro],
    ['手入力を 消す', (g) => g.osu(g.hitotsu('[data-man-del="' + C + '"]'))],
    ['回を 消す', (g) => g.osu(g.hitotsu('[data-hazusu-sid]')), 1, (F) => U.zeroKai(F)],
    ['回を 戻す', (g) => g.osu(g.hitotsu('[data-modosu-sid]')), 1, (F) => U.zeroKai(F, true)],
    ['明細の 行', (g) => g.enter(g.mei(), '2500')],
    ['乗車の 額', (g) => g.enter(g.jou(), '2500')],
    ['新しい 車', (g) => g.osu(g.hitotsu('#btnNewCar'))],
  ];
  for (const [na, suru, hon, tweak] of KUCHI)
    it(na, async () => {
      const g = await aku(tweak);
      g.w.__tomeru = true;
      await suru(g);
      expect(g.w.__q.length, '送った').toBe(1);
      g.w.__T.uraTanomu();
      for (let n = 0; n < (hon || 1); n++) {
        await matsu(12);
        expect(g.w.__q.length).toBe(n + 1);
        expect(g.w.__yomi.length, n + 1 + '本目の 返事の 前に 読んだ').toBe(0);
        await g.kaesu(n);
      }
      await matsu(12);
      expect(g.w.__yomi.length).toBe(1);
    });
});

describe('手の 行だけの 読み直し（teYominaosu）と 裏の 読み', () => {
  const oku = (F) => {
    F.shifts.push(U.kai(U.SB, B, U.HI));
    F.manualDays[0] = U.te(B, U.HI, { denshi_yen: 3000, ...Z.GAKU });
  };
  const nokori = (g) =>
    Array.from(g.sha(B).querySelectorAll('[data-tebiki-nokori]')).map((x) => x.textContent);
  it('先に 出した 手の 行の 返事が 塗った 後に 来る＝古い 写しで 上書きしない', async () => {
    const g = await aku(oku, { teTome: true });
    g.w.__T.teYominaosu(B); // 3,000 の 頃の 写し
    g.F.manualDays[0].denshi_yen = 2222;
    g.w.__T.uraTanomu();
    await matsu(12);
    expect(nokori(g)).toEqual(['手入力の電子決済 2,222円']);
    g.w.__te[0]();
    await matsu(12);
    expect(nokori(g)).toEqual(['手入力の電子決済 2,222円']);
  });
  it('裏の 読みの 途中に 手の 行の 新しい 返事＝裏の 古い 写しを 塗らず 読み直す', async () => {
    const g = await aku(oku, { teTome: true });
    g.w.__yomiTome = true;
    g.w.__T.uraTanomu(); // 3,000 の 頃の 写し
    await matsu(12);
    g.F.manualDays[0].denshi_yen = 2222;
    g.w.__T.teYominaosu(B);
    g.w.__te[0]();
    await matsu(12);
    await g.yomiKaesu(0);
    expect(nokori(g)).toEqual(['手入力の電子決済 2,222円']);
    await g.yomiKaesu(1);
    expect(nokori(g)).toEqual(['手入力の電子決済 2,222円']);
  });
});
