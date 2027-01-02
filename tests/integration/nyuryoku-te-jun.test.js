// ============================================================
// ★入力の 画面＝手入力の 額と メーターの どちらを 使うか★ 2027-01-02 M1c-c
//   紙 reports/daikome_kotoba_2027-01-01/sadame_m1c_c_v8.md。材料と 期待値＝tests/e2e/nyuryoku-te-jun-zairyou.js（手で 書いた）
//   ★画面の 中の 台本を そのまま 動かす★（作り物の 倉庫は e2e と 同じ・DOM だけ 小さい 自前）。見切れ・本物の 押し心地は e2e
// ============================================================
import { describe, it, expect } from 'vitest';

const K = require('../e2e/nyuryoku-souko.js');
const Z = require('../e2e/nyuryoku-te-jun-zairyou.js');
const { hiraku, matsu } = require('../helpers/nyuryoku-hiraku.js');

const SAISHO = { ue: { denshi: Z.TE8, seikyu: Z.META0 }, kai: [], nokori: [Z.D3] };
const TSUKATTA = {
  ue: { denshi: ['', '空にすると 0円'], seikyu: Z.META0 },
  kai: [],
  nokori: [Z.D3X],
};
const UKETE = { ok() {}, ng() {} }; // 返事の 受け手（画面では kotaeOf）
const todoita = (o) => Z.zai({ te: [Z.te({ denshi_yen: 3000, ...Z.GAKU, ...o })] });

describe('出来事の 表（開いた 時の 姿）', () => {
  for (const s of Z.SUGATA)
    it(s.na, async () => {
      const g = await hiraku(Z.zai(s.x));
      expect(g.sugata()).toEqual({ ue: s.ue, kai: s.kai || [], nokori: s.nokori });
    });
});

describe('倉庫に 入った 物で 決める（決め1）', () => {
  it('打ちかけ・打って 消した・保存が 転んだ＝前の 字の まま', async () => {
    const g = await hiraku(todoita(), { dame: ['dk_shift_edits'] });
    const i = g.ran('denshi_uchi_yen');
    i.value = '1000';
    i.okosu('input');
    expect(g.sugata()).toEqual(SAISHO);
    i.value = '';
    i.okosu('input');
    expect(g.sugata()).toEqual(SAISHO);
    g.utsu(i, '1000');
    await matsu();
    expect(g.document.getElementById('err').textContent).toContain('保存できませんでした');
    expect(g.sugata()).toEqual(SAISHO);
  });
  it('1,000 の 保存が 通った＝手の 行を 読み直した 後に 替える→空にして 保存＝メーター', async () => {
    const g = await hiraku(todoita(), { teTome: true });
    g.utsu(g.ran('denshi_uchi_yen'), '1000');
    await matsu();
    expect(g.okuri('dk_shift_edits').length).toBe(1);
    expect(g.sugata(), '返事待ちの 間は 前の 字').toEqual(SAISHO);
    expect(g.w.__teYomi).toEqual([
      'dk_manual_days?select=*&company_id=eq.' +
        K.CO +
        '&work_date=eq.2026-08-01&device_id=eq.' +
        Z.A +
        '&limit=1',
    ]);
    g.w.__te[0]();
    await matsu();
    expect(g.sugata()).toEqual(TSUKATTA);
    g.utsu(g.ran('denshi_uchi_yen'), '');
    await matsu();
    g.w.__te[1]();
    await matsu();
    expect(g.sugata()).toEqual({
      ue: { denshi: Z.META0, seikyu: Z.META0 },
      kai: [],
      nokori: [Z.D3X],
    });
  });
  it('ochi の 日も 打てる→3,000 を 保存→順2', async () => {
    const g = await hiraku(todoita(Z.OCHI));
    g.utsu(g.ran('denshi_uchi_yen'), '3000');
    await matsu();
    expect(g.sugata()).toEqual(TSUKATTA);
  });
  it('請求書の 欄の 保存でも 読み直して 替える（電子と 請求が 両方 手）', async () => {
    const g = await hiraku(todoita({ seikyu_hi_yen: 2000 }), { teTome: true });
    expect(g.sugata().ue.seikyu).toEqual(Z.UTTA);
    g.utsu(g.ran('seikyu_hi_yen'), '500');
    await matsu();
    await matsu();
    expect(g.w.__te.length).toBe(1);
    g.w.__te[0]();
    await matsu();
    expect(g.F.manualDays[0].seikyu_hi_yen).toBe(500);
    expect(g.ran('seikyu_hi_yen').value).toBe('500');
    expect(g.sugata()).toEqual({
      ue: { denshi: Z.TE8, seikyu: Z.UTTA },
      kai: [],
      nokori: [Z.D3],
    });
  });
  it('手の 額が 無い 車は 読み直さず すぐ 今の 字', async () => {
    const g = await hiraku(Z.zai({}));
    g.utsu(g.ran('denshi_uchi_yen'), '1000');
    await matsu();
    expect(g.w.__teYomi).toBeUndefined();
    expect(g.sugata().ue.denshi).toEqual(['', 'メーター 0円']);
  });
  it('読み直しが 転んだ＝手の 額の 在る 項目だけ 読めません', async () => {
    const g = await hiraku(todoita(), { teDame: true });
    g.utsu(g.ran('denshi_uchi_yen'), '1000');
    await matsu();
    expect(g.sugata()).toEqual({
      ue: { denshi: Z.DAME, seikyu: Z.META0 },
      kai: [],
      nokori: ['手入力の電子決済は読めません'],
    });
    expect(g.ran('denshi_uchi_yen').value).toBe('1000');
  });
  it('計算の 部品が 無い＝読めません（画面は 開き 打てる）', async () => {
    const g = await hiraku(todoita(), { nashi: ['js/kane-hi.js'] });
    expect(g.sugata().ue).toEqual({
      denshi: Z.DAME,
      seikyu: ['', 'メーターの請求書を読めません。開き直してください'],
    });
    expect(g.ran('denshi_uchi_yen').disabled).toBe(false);
    expect(g.ran('seikyu_hi_yen').disabled, '請求書だけ 打てない').toBe(true);
  });
});

describe('読み直しの 返事の 競り合い（決め5）＝次の 保存で 送る 中身まで', () => {
  const B = K.CAR1;
  const hitomatome = (b) => [b.work_date, b.device_id, b.denshi_yen, b.sales_yen, b.hours];
  // ★送るのは 打った 欄だけ★（T1 2027-01-02）＝打っていない 欄は undefined。額が 残る 事は 倉庫の 行で 見る
  const NAI = undefined;
  const souko = (g, hi, dev) =>
    g.F.manualDays.filter((x) => x.work_date === hi && x.device_id === dev).map(hitomatome);

  it('返る 前に 日を 変える＝返事は 捨てる・次の 保存に 前の 日の 額なし', async () => {
    const F = todoita();
    F.manualDays.push(Z.te({ work_date: '2026-08-02', denshi_yen: 700, seikyu_hi_yen: 40 }));
    const g = await hiraku(F, { teTome: true });
    g.utsu(g.ran('denshi_uchi_yen'), '1000');
    await matsu();
    g.hi('2026-08-02');
    await matsu();
    g.w.__te[0]();
    await matsu();
    g.utsu(g.ran('hours'), '5');
    await matsu();
    const b = g.okuri('dk_manual_days');
    expect(b.map(hitomatome)).toEqual([['2026-08-02', Z.A, NAI, NAI, 5]]);
    expect([b[0].seikyu_yen, b[0].seikyu_hi_yen]).toEqual([NAI, NAI]);
    // 倉庫：8/2 の 額は 残り、8/1 の 3,000 は 8/2 へ 来ない・8/1 は 動かない
    expect(souko(g, '2026-08-02', Z.A)).toEqual([['2026-08-02', Z.A, 700, 0, 5]]);
    expect(g.F.manualDays.find((x) => x.work_date === '2026-08-02').seikyu_hi_yen).toBe(40);
    expect(souko(g, '2026-08-01', Z.A)).toEqual([['2026-08-01', Z.A, 3000, 0, 0]]);
    // 画面の 手元の 行も 8/2 の 額
    expect(hitomatome(g.w.__T.kiroku().te[Z.A])).toEqual(['2026-08-02', Z.A, 700, 0, 5]);
  });
  it('返る 前に 手の 行が 無い 日へ＝次の 保存は 0円', async () => {
    const g = await hiraku(todoita(), { teTome: true });
    g.utsu(g.ran('denshi_uchi_yen'), '1000');
    await matsu();
    g.hi('2026-08-02');
    await matsu();
    g.w.__te[0]();
    await matsu();
    g.utsu(g.ran('hours'), '5');
    await matsu();
    expect(g.okuri('dk_manual_days').map(hitomatome)).toEqual([['2026-08-02', Z.A, NAI, NAI, 5]]);
    // 倉庫の 新しい 行に 電子決済の 額は 無い（前の 日の 3,000 が 来ない）・手元の 行も 空（null＝0円）
    expect(souko(g, '2026-08-02', Z.A)).toEqual([['2026-08-02', Z.A, NAI, 0, 5]]);
    expect(souko(g, '2026-08-01', Z.A)).toEqual([['2026-08-01', Z.A, 3000, 0, 0]]);
    expect(hitomatome(g.w.__T.kiroku().te[Z.A])).toEqual(['2026-08-02', Z.A, null, 0, 5]);
  });
  it('日を 行って 戻る（load が 2回）＝前の 返事は 捨てる', async () => {
    const g = await hiraku(todoita(), { teTome: true });
    g.utsu(g.ran('denshi_uchi_yen'), '1000');
    await matsu();
    g.F.manualDays[0].denshi_yen = 2222; // 後で 倉庫が 変わった
    g.hi('2026-08-02');
    await matsu();
    g.hi('2026-08-01');
    await matsu();
    g.w.__te[0](); // 3,000 の 頃の 返事
    await matsu();
    expect(g.sugata().nokori).toEqual(['手入力の電子決済 2,222円は使っていません']);
  });
  it('車A の 読み直し中に 車B の 売上を 保存＝B は 変わらない・次の 保存に 古い 売上なし', async () => {
    const F = todoita();
    F.manualDays.push(Z.te({ device_id: B, sales_yen: 1111, denshi_yen: 50, ...Z.GAKU }));
    const g = await hiraku(F, { teTome: true });
    g.utsu(g.ran('denshi_uchi_yen'), '1000');
    await matsu();
    g.utsu(g.ran('sales_yen', B), '9000');
    await matsu();
    g.w.__te[0]();
    await matsu();
    g.utsu(g.ran('hours', B), '4');
    await matsu();
    expect(g.okuri('dk_manual_days').map(hitomatome)).toEqual([
      ['2026-08-01', B, NAI, 9000, NAI],
      ['2026-08-01', B, NAI, NAI, 4],
    ]);
    // 倉庫も 画面も：B の 売上は 打った 9,000（前の 1,111 に 戻らない）・電子決済 50 は 残る・A は 3,000 の まま
    expect(souko(g, '2026-08-01', B)).toEqual([['2026-08-01', B, 50, 9000, 4]]);
    expect(souko(g, '2026-08-01', Z.A)).toEqual([['2026-08-01', Z.A, 3000, 0, 0]]);
    expect(hitomatome(g.w.__T.kiroku().te[B])).toEqual(['2026-08-01', B, 50, 9000, 4]);
    expect(g.ran('sales_yen', B).value).toBe('9000');
    expect(g.sugata()).toEqual(TSUKATTA);
  });
  // Y1×M1c-c：手の 行の 順番（teJunban）で 前の 保存が 転んでも、後の 字を 送り、どの 字も「返事待ち」の まま 残さない
  it('手の 行の 保存が 続けて 転ぶ＝どちらも 送る・知らせが 残る・同じ 字の 打ち直しも 送る', async () => {
    const F = todoita();
    F.manualDays.push(Z.te({ device_id: B, sales_yen: 1111, ...Z.GAKU }));
    const g = await hiraku(F, { dame: ['dk_manual_days'] });
    g.utsu(g.ran('sales_yen', B), '9000');
    g.utsu(g.ran('hours', B), '4');
    await matsu();
    const okutta = () => g.okuri('dk_manual_days').map((b) => [b.sales_yen, b.hours]);
    expect(okutta()).toEqual([
      [9000, NAI],
      [NAI, 4],
    ]);
    // 転んだ 額は 倉庫に 入らず（1,111・時間 0 の まま）、打った 字は 欄に 残る
    expect(souko(g, '2026-08-01', B)).toEqual([['2026-08-01', B, 0, 1111, 0]]);
    expect([g.ran('sales_yen', B).value, g.ran('hours', B).value]).toEqual(['9000', '4']);
    const err = () => g.document.getElementById('err').textContent;
    expect(err()).toContain('保存できませんでした');
    g.utsu(g.ran('sales_yen', B), '9000');
    await matsu();
    expect(okutta().length, '返事待ちの まま＝打ち直しを 送らない').toBe(3);
    g.hi('2026-08-02');
    await matsu();
    expect(err()).toContain('「9000」は保存していません');
    expect(err()).toContain('「4」は保存していません');
  });
  it('続けて 2回 保存し 1本目の 返事が 後に 来る＝2本目の 姿', async () => {
    const g = await hiraku(todoita({ seikyu_hi_yen: 2000 }), { teTome: true });
    g.F.manualDays[0].seikyu_jun = 'ochi'; // 1本目が 読む 姿＝請求は 読めない
    g.utsu(g.ran('denshi_uchi_yen'), '1000');
    await matsu();
    g.F.manualDays[0].seikyu_jun = 'gaku';
    g.utsu(g.ran('denshi_uchi_yen'), '1500');
    await matsu();
    expect(g.w.__te.length).toBe(2);
    const NIHON = {
      ue: { denshi: ['', '空にすると 0円'], seikyu: Z.UTTA },
      kai: [],
      nokori: [Z.D3X],
    };
    g.w.__te[1]();
    await matsu();
    expect(g.sugata()).toEqual(NIHON);
    g.w.__te[0]();
    await matsu();
    expect(g.sugata()).toEqual(NIHON);
  });
  it('その 車の 手の 行を 保存中＝返事は 捨て、終わったら 読み直す（保存した 時間を 戻さない）', async () => {
    const g = await hiraku(todoita(), { teTome: true });
    const a = g.w.__T.teYominaosu(Z.A); // 保存 前の 写し（時間 0）
    g.w.__T.saveTebiki(Z.A, 'hours', '6', UKETE);
    g.w.__te[0](); // 保存の 途中で 返る
    await a;
    await matsu();
    expect(g.w.__te.length, '終わったら もう 1回 読む').toBe(2);
    g.w.__te[1]();
    await matsu();
    g.w.__T.saveTebiki(Z.A, 'sales_yen', '100', UKETE);
    await matsu();
    expect(g.okuri('dk_manual_days').map(hitomatome)).toEqual([
      ['2026-08-01', Z.A, NAI, NAI, 6],
      ['2026-08-01', Z.A, NAI, 100, NAI],
    ]);
    // 倉庫も 手元の 行も：保存した 時間 6 が 0 に 戻らない・電子決済 3,000 は 残る
    expect(souko(g, '2026-08-01', Z.A)).toEqual([['2026-08-01', Z.A, 3000, 100, 6]]);
    expect(hitomatome(g.w.__T.kiroku().te[Z.A])).toEqual(['2026-08-01', Z.A, 3000, 100, 6]);
    expect(g.sugata()).toEqual({
      ...SAISHO,
      nokori: [Z.D3, '手入力の時間 6は使っていません'], // 2027-01-02 Y2 決め8
    });
  });
});
