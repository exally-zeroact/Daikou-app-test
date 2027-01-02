// ============================================================
// ★売上表＝打った 経費は 保存が 通るまで 消さない・同じ 欄は 順に 送る★ 2027-01-02 T3
//   紙 reports/daikome_kotoba_2027-01-01/sadame_tebiki_1ran_v8_T3a.md・T3b.md。額は 手で 書いた
//   ★画面の 中の 台本を そのまま 動かす★（倉庫は e2e と 同じ 作り物・着いた 順に 送った 物だけ 書く）。
//   本物の キー・窓・見切れは tests/e2e/uriage-mada.spec.js
// ============================================================
import { describe, it, expect } from 'vitest';

const { hiraku } = require('../helpers/uriage-hiraku.js');

const DAME = '保存できませんでした。通信を確認してください。';
const YOMENAI = '保存していません。1円単位で入れてください（マイナスは不可）';
const KIRE = '保存できたか分かりません。画面を読み込み直して、入っているか確かめてください';
const PDF = '保存できていない経費があります';
const MUKASHI =
  '保存できなかった 物が あるので、画面を 移りませんでした。下の 知らせを 見て 直してから もう一度 押してください。';
// 何も 打っていない 一覧（1号車 10,000＋8,000・2号車 9,000−高速300）
const MOTO = [
  ['18,000 円', '', 'width:100%'],
  ['8,700 円', '経費 −300 円', 'width:48%'],
  ['26,700 円', '経費 −300 円', ''],
];
const keihi = (g) => g.suuji().map((x) => x[1]);
// PDF を 作ったか（本物は 作らない）
const pdf = (g) => {
  g.w.__dashita = [];
  g.w.KamiPdf.dasu = (mai) => {
    g.w.__dashita.push([].concat(mai).length);
    return Promise.resolve({ mai: 1, missing: [] });
  };
  g.$('#kamiPdf').click();
  return g.w.__dashita.length;
};

describe('一覧を 描き直さない・数字だけ 差し替える', () => {
  it('洗車 500 失敗→高速 800 成功＝500 と 赤い 枠と 訳が 残る・打ち直して 通れば 経費 1,300', async () => {
    const g = await hiraku({ jidou: '' });
    await g.ireru('s1', 'kwash', '500');
    await g.kaesu(0, 'ng');
    expect(g.hako()).toEqual(['12/3 1号車 洗車：' + DAME]);
    await g.ireru('s1', 'toll', '800');
    await g.kaesu(1);
    expect(g.ran('s1', 'kwash').value).toBe('500');
    expect(g.akai()).toEqual(['s1 kwash']);
    expect(g.hako()).toEqual(['12/3 1号車 洗車：' + DAME]);
    expect(g.$('#err').textContent).toBe('');
    expect(keihi(g)).toEqual(['経費 −800 円', '経費 −300 円', '経費 −1,100 円']);
    await g.ireru('s1', 'kwash', '500'); // 同じ 額の 打ち直しも 送る
    expect(g.okuri()).toEqual([
      ['s1', 'kwash', 500],
      ['s1', 'toll', 800],
      ['s1', 'kwash', 500],
    ]);
    await g.kaesu(2);
    expect([g.hako(), g.akai()]).toEqual([[], []]);
    expect(g.suuji()).toEqual([
      ['16,700 円', '経費 −1,300 円', 'width:100%'],
      ['8,700 円', '経費 −300 円', 'width:52%'],
      ['25,400 円', '経費 −1,600 円', ''],
    ]);
    expect([g.souko('s1').toll_yen, g.souko('s1').expenses]).toEqual([800, { kwash: 500 }]);
  });

  it('返事が 来ても 欄・焦点・車の 名前の 打ちかけは そのまま', async () => {
    const g = await hiraku({ jidou: '' });
    await g.ireru('s1', 'kwash', '500');
    const i = g.ran('s1', 'toll');
    i.focus(); // 次の 欄に 入って 1字も 打たない
    await g.kaesu(0);
    expect(g.ran('s1', 'toll') === i && g.document.activeElement === i).toBe(true);
    await g.ireru('s1', 'toll', '800');
    const na = g.$('#list .carname[data-dev="d2"]');
    na.focus();
    na.value = '新2号';
    const tojiru = g.$('#list .rmore[data-key="d1"]');
    await g.kaesu(1);
    expect(g.$('#list .carname[data-dev="d2"]').value).toBe('新2号');
    expect(g.$('#list .rmore[data-key="d1"]') === tojiru).toBe(true);
    expect(keihi(g)[0]).toBe('経費 −1,300 円');
  });

  it('差し替えた 数字＝開け閉めで 描き直した 数字（0→正→0）・欄の 字は 控えの 額に 揃う', async () => {
    const g = await hiraku();
    for (const [sid, f, v, k] of [
      ['s2', 'toll', '１,２００', ['経費 −1,200 円', '経費 −300 円', '経費 −1,500 円']],
      ['s2', 'toll', '', ['', '経費 −300 円', '経費 −300 円']],
    ]) {
      await g.ireru(sid, f, v);
      const a = g.suuji();
      expect(a.map((x) => x[1])).toEqual(k);
      // 開いた 日ごとの 札も 同じ 時に 替わる（経費 1,200 の 札は 1枚だけ・消したら 0枚）
      const fuda = g.fuda();
      expect(fuda.length).toBeGreaterThan(0);
      expect(fuda.filter((x) => x[1].includes('経費 −1,200 円')).length).toBe(v ? 1 : 0);
      expect(g.ran(sid, f).value).toBe(v ? '1200' : '0');
      g.akeru('d1');
      g.akeru('d1');
      expect(g.suuji()).toEqual(a);
      expect(g.fuda()).toEqual(fuda);
    }
    expect(g.suuji()).toEqual(MOTO);
  });

  it('日ごとの 表示で 返事が 来たら 今まで 通り 描き直す', async () => {
    const g = await hiraku({ jidou: '' });
    await g.ireru('s1', 'toll', '800');
    g.$('#segDay').click();
    expect(g.suuji()[0].slice(0, 2)).toEqual(['10,000 円', '']);
    await g.kaesu(0);
    expect(g.suuji()[0].slice(0, 2)).toEqual(['9,200 円', '経費 −800 円']);
  });
});

describe('同じ 欄は 前の 返事の 後に 送る', () => {
  it('800→900＝2本目は 1本目の 返事の 後・倉庫も 欄も 900', async () => {
    const g = await hiraku({ jidou: '' });
    await g.ireru('s1', 'toll', '800');
    await g.ireru('s1', 'toll', '900');
    expect(g.okuri()).toEqual([['s1', 'toll', 800]]);
    await g.ireru('s1', 'bridge', '50'); // 別の 欄は 待たない
    expect(g.okuri()).toEqual([
      ['s1', 'toll', 800],
      ['s1', 'bridge', 50],
    ]);
    await g.kaesu(0);
    expect(g.ran('s1', 'toll').value).toBe('900');
    expect(g.okuri()[2]).toEqual(['s1', 'toll', 900]);
    await g.kaesu(1);
    await g.kaesu(2);
    expect([g.souko('s1').toll_yen, g.souko('s1').bridge_yen]).toEqual([900, 50]);
    expect([g.ran('s1', 'toll').value, keihi(g)[0]]).toEqual(['900', '経費 −950 円']);
  });
  it('別の 欄の 返事が 逆順でも 両方 残る', async () => {
    const g = await hiraku({ jidou: '' });
    await g.ireru('s1', 'toll', '800');
    await g.ireru('s1', 'kwash', '500');
    await g.kaesu(1);
    await g.kaesu(0);
    expect(keihi(g)[0]).toBe('経費 −1,300 円');
    expect([g.souko('s1').toll_yen, g.souko('s1').expenses]).toEqual([800, { kwash: 500 }]);
  });
  it('800 の 後 900 が 失敗→800＝送られて 800', async () => {
    const g = await hiraku({ jidou: '' });
    await g.ireru('s1', 'toll', '800');
    await g.kaesu(0);
    await g.ireru('s1', 'toll', '900');
    await g.kaesu(1, 'ng');
    await g.ireru('s1', 'toll', '800');
    expect(g.okuri().map((x) => x[2])).toEqual([800, 900, 800]);
    await g.kaesu(2);
    expect([g.souko('s1').toll_yen, g.hako()]).toEqual([800, []]);
  });
  it('800→900→800（返事の 前）＝3本とも 送られて 800', async () => {
    const g = await hiraku({ jidou: '' });
    for (const v of ['800', '900', '800']) await g.ireru('s1', 'toll', v);
    for (const n of [0, 1, 2]) await g.kaesu(n);
    expect(g.okuri().map((x) => x[2])).toEqual([800, 900, 800]);
    expect([g.souko('s1').toll_yen, g.ran('s1', 'toll').value]).toEqual([800, '800']);
  });
});

describe('読み直しは 返事を 待つ', () => {
  it('打ちかけで 月を 替える＝前の 月の 分として 送り、返事の 後に 読む・戻ると 500', async () => {
    const g = await hiraku({ jidou: '' });
    const yomi = g.w.__yomi;
    g.utsu('s1', 'kwash', '500');
    g.$('#prevM').click();
    await g.matsu();
    expect(g.okuri()).toEqual([['s1', 'kwash', 500]]);
    expect([g.w.__yomi - yomi, g.$('#msg').textContent]).toEqual([0, '読み込み中…']);
    g.$('#prevM').click(); // 待つ 間に もう 1つ 前へ
    g.$('#nextM').click();
    await g.kaesu(0);
    expect(g.w.__yomi - yomi, '★最後の 月だけ 読む★').toBe(1);
    expect(g.suuji()[0].slice(0, 2)).toEqual(['5,000 円', '']);
    g.$('#nextM').click();
    await g.matsu();
    expect([g.ran('s1', 'kwash').value, keihi(g)[0]]).toEqual(['500', '経費 −500 円']);
  });
  it('失敗の 字と 行は 月を 替えても 読み直しても 残る', async () => {
    const g = await hiraku({ jidou: 'ng' });
    await g.ireru('s1', 'kwash', '500');
    g.$('#prevM').click();
    await g.matsu();
    expect(g.hako()).toEqual(['12/3 1号車 洗車：' + DAME]);
    g.$('#nextM').click();
    await g.matsu();
    expect([g.ran('s1', 'kwash').value, g.akai()]).toEqual(['500', ['s1 kwash']]);
  });
  it('返事が 20秒 来ない＝字と 釦・押すと 頁を 読み込み直す（確かめなし）・遅れて 来れば 消えて 読む', async () => {
    const g = await hiraku({ jidou: '' });
    const yomi = g.w.__yomi;
    await g.ireru('s1', 'kwash', '500');
    g.$('#prevM').click();
    await g.susumu(19000);
    expect(g.hako()).toEqual([]);
    await g.susumu(1000);
    expect(g.hako()).toEqual([KIRE]);
    expect(g.kakunin()).toBe(true);
    const b = g.$('#madaErr .mada-kire button');
    expect(b.textContent).toBe('画面を読み込み直す');
    b.click();
    expect([g.yomikomi.length, g.kakunin()]).toEqual([1, false]);
    g.okosu('pageshow'); // 戻るで 画面ごと 戻った＝確かめは また 出る
    expect(g.kakunin()).toBe(true);
    expect(g.w.__yomi - yomi).toBe(0);
    await g.kaesu(0);
    expect([g.hako(), g.w.__yomi - yomi]).toEqual([[], 1]);
    expect(g.suuji()[0][0]).toBe('5,000 円');
  });
  it('別の 欄の 失敗も 在る 時は 1回目で 件数・続けて 押しても 効かない・2回目で 読み込み直す', async () => {
    const g = await hiraku({ jidou: '' });
    await g.ireru('s1', 'kwash', '500');
    await g.ireru('s1', 'toll', '800');
    await g.kaesu(1, 'ng');
    await g.susumu(20000);
    expect(g.hako()).toEqual([KIRE, '12/3 1号車 高速：' + DAME]);
    const b = g.$('#madaErr .mada-kire button');
    b.click();
    b.click();
    expect([g.yomikomi.length, g.hako()[0]]).toEqual([0, 'ほかの保存していない1件も消えます']);
    await g.susumu(600);
    // 件数が 変わったら 1回目から
    await g.ireru('s2', 'toll', '1-2');
    expect(g.hako()[0]).toBe(KIRE);
    b.click();
    expect([g.yomikomi.length, g.hako()[0]]).toEqual([0, 'ほかの保存していない2件も消えます']);
    await g.susumu(600);
    b.click();
    expect(g.yomikomi.length).toBe(1);
  });
});

describe('✕ と 知らせの 箱', () => {
  it('✕＝元の 額・行と 枠が 消える・送らない・PDF が 作れる・帯で 移れる', async () => {
    const g = await hiraku({ jidou: 'ng' });
    await g.ireru('s1', 'toll', '900');
    expect(pdf(g)).toBe(0);
    g.batsu(0).click();
    await g.matsu();
    expect([g.ran('s1', 'toll').value, g.hako(), g.akai(), g.okuri().length]).toEqual([
      '0',
      [],
      [],
      1,
    ]);
    expect(g.suuji()).toEqual(MOTO);
    expect(pdf(g)).toBe(1);
    expect(await g.w.DKUtsuruMae()).toEqual({ ok: true });
    expect(g.kakunin()).toBe(false);
  });
  it('倉庫には 届いて 返事だけ 失敗→✕＝欄は 倉庫の 額 500', async () => {
    const g = await hiraku({ jidou: 'todoita' });
    await g.ireru('s1', 'kwash', '500');
    expect(g.hako().length).toBe(1);
    g.batsu(0).click();
    await g.matsu();
    expect([g.ran('s1', 'kwash').value, g.hako(), keihi(g)[0]]).toEqual([
      '500',
      [],
      '経費 −500 円',
    ]);
  });
  // ✕ を 押しても 焦点が 動かない 端末（WebKit）＝打ち直した 別の 欄が 黙って 消えない
  it('打ちかけの 欄を 残して 別の 欄の ✕＝打ちかけは 送られて 残る', async () => {
    const g = await hiraku({ jidou: 'todoita' });
    await g.ireru('s1', 'kwash', '500');
    await g.ireru('s1', 'toll', '800');
    const mae = g.okuri().length;
    g.utsu('s1', 'kwash', '0');
    g.batsu(g.hako().findIndex((x) => x.includes('高速'))).click();
    await g.matsu();
    expect(g.okuri().length).toBe(mae + 1);
    expect(g.ran('s1', 'kwash').value).toBe('0');
  });
  it('失敗 4つ＝3行と「ほか1件」・1つ ✕ で 4つ目が 出る・他の 字は 残る', async () => {
    const g = await hiraku({ jidou: 'ng' });
    for (const [f, v] of [
      ['toll', '100'],
      ['bridge', '200'],
      ['kwash', '300'],
      ['kpark', '400'],
    ])
      await g.ireru('s1', f, v);
    const gyo = (na) => '12/3 1号車 ' + na + '：' + DAME;
    expect(g.hako()).toEqual([gyo('高速'), gyo('橋'), gyo('洗車'), 'ほか1件']);
    g.batsu(0).click();
    await g.matsu();
    expect(g.hako()).toEqual([gyo('橋'), gyo('洗車'), gyo('駐車')]);
    expect(['toll', 'bridge', 'kwash', 'kpark'].map((f) => g.ran('s1', f).value)).toEqual([
      '0',
      '200',
      '300',
      '400',
    ]);
  });
  it('読めない 字＝送らず 行と 枠・同じ 欄の 返事待ちの 間は ✕ が 無い', async () => {
    const g = await hiraku({ jidou: '' });
    await g.ireru('s1', 'toll', '800');
    await g.ireru('s1', 'toll', '1-2');
    expect([g.okuri().length, g.hako(), g.akai()]).toEqual([
      1,
      ['12/3 1号車 高速：' + YOMENAI],
      ['s1 toll'],
    ]);
    expect(g.batsu(0)).toBeUndefined();
    await g.kaesu(0);
    expect(g.ran('s1', 'toll').value).toBe('1-2');
    g.batsu(0).click();
    await g.matsu();
    expect([g.ran('s1', 'toll').value, g.hako()]).toEqual(['800', []]);
  });
  it('押しかけの ✕ は 欄を 離れた 時の 塗り直しで 作り直さない', async () => {
    const g = await hiraku({ jidou: 'ng' });
    await g.ireru('s1', 'toll', '100');
    await g.ireru('s1', 'bridge', '200');
    const b = g.batsu(1);
    expect(b.textContent).toBe('✕');
    g.utsu('s1', 'kwash', '300');
    await g.hanareru();
    expect(g.batsu(1) === b).toBe(true);
  });
  it('箱は 畳む 所の 外（すぐ 後ろ）・失敗しても 勝手に 開かない', async () => {
    const g = await hiraku({ jidou: 'ng' });
    await g.ireru('s1', 'toll', '100');
    const d = g.$('#motoHyou');
    const kyoudai = d.parentNode.children;
    expect(kyoudai[kyoudai.indexOf(d) + 1].id).toBe('madaErr');
    expect(d.hasAttribute('open')).toBe(false);
  });
});

describe('［PDF］', () => {
  it('打ちかけで 押す＝送って 作らず 訳・返事が 来たら 訳が 消え 押し直せば 作る', async () => {
    const g = await hiraku({ jidou: '' });
    g.utsu('s1', 'kwash', '500');
    expect(pdf(g)).toBe(0);
    await g.matsu();
    expect([g.okuri(), g.kamiMsg()]).toEqual([[['s1', 'kwash', 500]], PDF]);
    await g.kaesu(0);
    expect(g.kamiMsg()).toBe('');
    expect(pdf(g)).toBe(1);
    expect(g.w.__uriageKane.hi[3].keihi).toBe(500);
  });
  it('失敗が 残る 間は 他の 欄が 通っても 訳が 残る', async () => {
    const g = await hiraku({ jidou: 'ng' });
    await g.ireru('s1', 'kwash', '500');
    expect(pdf(g)).toBe(0);
    g.w.__jidou = 'ok';
    await g.ireru('s1', 'toll', '800');
    expect([g.kamiMsg(), pdf(g)]).toEqual([PDF, 0]);
  });
});

describe('移る 前の 門（DKUtsuruMae）', () => {
  // 門の 答え（まだなら undefined）
  const mon = (g) => {
    const x = {};
    g.w.DKUtsuruMae().then((r) => (x.r = r));
    return x;
  };
  it('離れて すぐ 移る＝返事を 待って 移る', async () => {
    const g = await hiraku({ jidou: '' });
    g.utsu('s1', 'kwash', '500');
    const m = mon(g);
    await g.matsu();
    expect(m.r).toBeUndefined();
    await g.kaesu(0);
    expect(m.r).toEqual({ ok: true });
    expect(g.souko('s1').expenses).toEqual({ kwash: 500 });
  });
  it('待つ 間に 別の 欄へ 打った 字が 在れば 移らず 字が 残る', async () => {
    const g = await hiraku({ jidou: '' });
    await g.ireru('s1', 'kwash', '500');
    const m = mon(g);
    g.utsu('s1', 'toll', '800');
    await g.kaesu(0);
    expect(m.r).toEqual({ ok: false, suteru: true, ji: MUKASHI });
    expect([g.ran('s1', 'toll').value, g.document.activeElement === g.ran('s1', 'toll')]).toEqual([
      '800',
      true,
    ]);
  });
  it('待つ 間に 失敗＝移らず 行が 出る', async () => {
    const g = await hiraku({ jidou: '' });
    await g.ireru('s1', 'kwash', '500');
    const m = mon(g);
    await g.kaesu(0, 'ng');
    expect(m.r).toEqual({ ok: false, suteru: true, ji: MUKASHI });
    expect(g.hako()).toEqual(['12/3 1号車 洗車：' + DAME]);
  });
  it('返事が 来ない＝8秒で 自分で 返す', async () => {
    const g = await hiraku({ jidou: '' });
    await g.ireru('s1', 'kwash', '500');
    const m = mon(g);
    await g.susumu(7999);
    expect(m.r).toBeUndefined();
    await g.susumu(1);
    expect(m.r).toEqual({ ok: false, suteru: true, ji: KIRE });
  });
  it('「保存せずに移る」を 押したら 閉じる 前の 確かめを 出さない', async () => {
    const g = await hiraku({ jidou: 'ng' });
    await g.ireru('s1', 'kwash', '500');
    expect(g.kakunin()).toBe(true);
    const b = g.document.createElement('button');
    b.className = 'dk-suteru';
    g.document.body.appendChild(b);
    b.click();
    expect(g.kakunin()).toBe(false);
  });
});

describe('戻って 来た 時の 自動の 読み直し（DKMadaAru・js/jimusho-footer.js）', () => {
  const modoru = async (g) => {
    g.w.__han = 'b'; // 新しい 版
    g.document.kiku.visibilitychange.forEach(([f]) => f());
    await g.matsu();
    return g.yomikomi.length;
  };
  it('失敗が 残る 間は 読み直さない→送って 通った 後に 戻る＝読み直す', async () => {
    const g = await hiraku({ jidou: 'ng', footer: true });
    await g.ireru('s1', 'kwash', '500');
    expect(await modoru(g)).toBe(0);
    expect([g.ran('s1', 'kwash').value, g.hako().length]).toEqual(['500', 1]);
    g.w.__jidou = 'ok';
    await g.ireru('s1', 'kwash', '500');
    expect(await modoru(g)).toBe(1);
  });
  it('口の 無い 画面＝今まで 通り 読み直す', async () => {
    const g = await hiraku({ jidou: 'ng', footer: true });
    await g.ireru('s1', 'kwash', '500');
    g.w.DKMadaAru = undefined;
    expect(await modoru(g)).toBe(1);
  });
});

describe('古い js（まだの字の 表か kasaneru が 無い）＝今までの 道', () => {
  for (const [na, naosu] of [
    ['MadaNoJi 無し', (w) => (w.MadaNoJi = undefined)],
    ['kasaneru 無し', (w) => delete w.JippiHozon.kasaneru],
  ])
    it(na + '＝打った 経費は 保存でき 一覧に 出る・DKMadaAru は false・門は 無い', async () => {
      const g = await hiraku({ naosu });
      const i = g.utsu('s1', 'toll', '800');
      i.blur();
      await g.matsu();
      expect([g.okuri().map((x) => x[0]), keihi(g)[0]]).toEqual([['s1'], '経費 −800 円']);
      expect([g.w.DKMadaAru(), g.w.DKUtsuruMae, g.hako()]).toEqual([false, undefined, []]);
      g.w.__jidou = 'ng';
      g.utsu('s1', 'bridge', '100').blur();
      await g.matsu();
      expect(g.$('#err').textContent).toBe(DAME);
    });
});
