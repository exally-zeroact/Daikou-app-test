// DENSHI1c 集計（電子決済の 打った 額・車×日）2026-12-19 紙 reports/daikome_denshi1c_v6.md
//   空＝メーター／打てば その 車日の メーター分を 置き換える／0＝なし／古い denshi_yen は 今の まま 足す
//   期待値は 手で 書いた（式から 作らない）
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const ROOT = path.resolve(__dirname, '..', '..');
const yomu = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const sk = yomu('shukei.html');
// 2026-12-20 U2a＝お金の 日ごとは js/kane-hi.js（本体は 元の まま 切り出した）
const K = require(path.join(ROOT, 'js', 'kane-hi.js'));
const kuruma = K.denshiKurumaHi;
const meterHi = K.meterHiTsukuru;
const pays = K.denshiPaysTsukuru;
const { jippiJi } = require('../helpers/jippi-wake.js');
const dateOf = (t) => String(t).slice(0, 10);
const zen = () => true;
const na = (dev) => ({ A: '1号車', B: '2号車' })[dev] || '車';

// 固定3日：メーター 3000（2回で 2000＋1000）・古い denshi_yen 500
const gyo = (id, hi, dev, meter, ex) => ({
  shift_id: id,
  device_id: dev,
  started_at: hi + 'T20:00:00+09:00',
  fare_total_yen: 20000,
  denshi_meter_yen: meter,
  excluded: ex || false,
});
const ed = (id, uchi, kieta, denshi) => ({
  shift_id: id,
  denshi_yen: denshi || 0,
  denshi_uchi_yen: uchi === undefined ? null : uchi,
  denshi_uchi_kieta: kieta === undefined ? null : kieta,
});
const SH = [gyo('a1', '2026-03-01', 'A', 2000), gyo('a2', '2026-03-01', 'A', 1000)];
function hakaru(edits, o) {
  o = o || {};
  return kuruma({
    shifts: o.shifts || SH,
    edits: edits,
    sen: o.sen || 'aru',
    ochi: o.ochi || [],
    dateOf,
    ireru: o.ireru || zen,
    na,
  });
}
// 集計の 電子決済の 行（メーター分は 打った 車日を 飛ばす）
function denshiGyou(edits, o) {
  const D = hakaru(edits, o);
  const M = meterHi(
    (o && o.shifts) || SH,
    dateOf,
    zen,
    (s, d) => !!(D.utta[d] && D.utta[d][s.device_id])
  );
  const kurumaNoHi = {};
  edits.forEach((e) => {
    if (e.denshi_yen) kurumaNoHi['2026-03-01'] = (kurumaNoHi['2026-03-01'] || 0) + e.denshi_yen;
  });
  return pays({
    kuruma: kurumaNoHi,
    hiDe: (o && o.hiDe) || {},
    pp: (o && o.pp) || {},
    meter: M.hi,
    uchi: D.uchi,
    tsukiNoHi: zen,
    tsukiKagi: (d) => d.slice(0, 7),
    kikanStart: (km) => '2026-' + String(km).padStart(2, '0') + '-01',
    year: 2026,
  });
}
const goukei = (ps) => ps.reduce((g, p) => g + p.denshi_yen, 0);

describe('denshiKurumaHi（打った 額・車×日）', () => {
  it('打たない＝今の 数（メーター 3000＋古い 500）', () => {
    const ps = denshiGyou([ed('a1', null, null, 500)]);
    expect(goukei(ps)).toBe(3500);
    expect(ps.filter((p) => p.meter).map((p) => p.denshi_yen)).toEqual([3000]);
  });
  it('2000 を 打つ ⇒ 2000＋古い 500・メーター分は 数えない・表は 手の 列（meter の 印なし）', () => {
    const ps = denshiGyou([ed('a1', 2000, null, 500)]);
    expect(goukei(ps)).toBe(2500);
    expect(ps.filter((p) => p.meter)).toEqual([]);
    expect(ps).toContainEqual({ pay_date: '2026-03-01', invoice_yen: 0, denshi_yen: 2000 });
  });
  it('2回の 片方だけ 打つ ⇒ 打った 額だけ（空の 回は 0）', () => {
    expect(goukei(denshiGyou([ed('a1', 1200), ed('a2', null)]))).toBe(1200);
  });
  it('0 を 打つ ⇒ 0・行なし', () => {
    const ps = denshiGyou([ed('a1', 0)]);
    expect(ps).toEqual([]);
    expect(hakaru([ed('a1', 0)]).utta).toEqual({ '2026-03-01': { A: true } });
  });
  it('除いた 回の 打った 額は 数えない', () => {
    const sh = [gyo('a1', '2026-03-01', 'A', 2000), gyo('a3', '2026-03-01', 'A', 0, true)];
    expect(goukei(denshiGyou([ed('a3', 9000)], { shifts: sh }))).toBe(2000);
  });
  it('打った 車日の メーターが 読めなくても 止めない', () => {
    const sh = [gyo('a1', '2026-03-01', 'A', -5)];
    const D = hakaru([ed('a1', 700)], { shifts: sh });
    expect(D.dame).toBe('');
    const M = meterHi(sh, dateOf, zen, (s, d) => !!(D.utta[d] && D.utta[d][s.device_id]));
    expect(M).toEqual({ hi: {}, dame: '' });
  });
  it('日ごと（DENSHI_HI）・月ごと（PP）の 月も メーター 3000 の 所が 2000 に 変わるだけ', () => {
    const hiDe = { '2026-03-02': 800 };
    expect(goukei(denshiGyou([ed('a1', null)], { hiDe }))).toBe(3800);
    expect(goukei(denshiGyou([ed('a1', 2000)], { hiDe }))).toBe(2800);
    const pp = { '2026-03': 400 };
    expect(goukei(denshiGyou([ed('a1', null)], { pp }))).toBe(3400);
    expect(goukei(denshiGyou([ed('a1', 2000)], { pp }))).toBe(2400);
  });
  it('別の 車は 別に 数える（B は メーターの まま）', () => {
    const sh = SH.concat([gyo('b1', '2026-03-01', 'B', 1500)]);
    expect(goukei(denshiGyou([ed('a1', 2000)], { shifts: sh }))).toBe(3500);
  });
  it('打った 値が 読めない ⇒ 止める（日と 車を 書く）', () => {
    for (const v of [-1, 1.5, '500']) {
      expect(hakaru([ed('a1', v)]).dame).toBe('電子決済の 打った 額を 読めません（3月1日 1号車）');
    }
  });
  it('空に 戻せなかった 印（ochi）＋打った 額 ⇒ 止める・空に したら 止まない', () => {
    const msg =
      'メーターの 電子決済が 変わった 時に、打った 額を 空に 戻せませんでした（3月1日 1号車）。入力で この 車の 電子決済を 空に するか 打ち直して ください';
    expect(hakaru([ed('a2', 900)], { ochi: [{ shift_id: 'a1' }] }).dame).toBe(msg);
    expect(hakaru([ed('a2', null)], { ochi: [{ shift_id: 'a1' }] }).dame).toBe('');
  });
  it('線：無い＝今の 数／読めない・印を 読めない・在る 線で 鍵が 無い ⇒ 止める', () => {
    const Y = '電子決済の 打った 額を 読めません（通信）。もう一度 読んでください';
    expect(hakaru([{ shift_id: 'a1', denshi_yen: 0 }], { sen: 'nai' })).toEqual({
      uchi: {},
      utta: {},
      sha: {},
      kieta: [],
      dame: '',
    });
    expect(hakaru([], { sen: 'yomenai' }).dame).toBe(Y);
    expect(hakaru([], { ochi: 'yomenai' }).dame).toBe(Y);
    expect(hakaru([{ shift_id: 'a1', denshi_uchi_yen: null }]).dame).toBe(Y);
  });
  it('空に 戻した 知らせ（kieta）は 除いた 回も 車日で まとめる', () => {
    const sh = SH.concat([gyo('a3', '2026-03-01', 'A', 0, true)]);
    const D = hakaru([ed('a1', null, 1500), ed('a3', null, 300)], { shifts: sh });
    expect(D.kieta).toEqual([{ hi: '2026-03-01', dev: 'A', n: 1800 }]);
    expect(D.sha['2026-03-01'].A.meter).toBe(3000);
    expect(D.dame).toBe('');
  });
  it('その 年の 期間で ない 日は 見ない', () => {
    const D = hakaru([ed('a1', -1)], { ireru: () => false });
    expect(D.dame).toBe('');
    expect(D.uchi).toEqual({});
  });
});

describe('shukei.html の 繋ぎ', () => {
  it('列の 測りは 400 かつ 42703 だけ 無い・印を 読む・止めと 知らせの 字', () => {
    expect(sk).toContain('dk_shift_edits?select=denshi_uchi_yen&limit=1');
    expect(sk).toContain("j && j.code === '42703' ? 'nai' : 'yomenai'");
    expect(sk).toContain('denshi_uchi_ochi_at=not.is.null');
    expect(sk).toContain('!!DENSHI.dame;');
    expect(sk).toContain('uchi: DENSHI.uchi,');
    expect(sk).toContain('電子決済と 請求書の 合計が 売上を 越えています（');
    expect(sk).toContain('売上を 読めないので 電子決済の 打った 額と 比べられません（');
    expect(sk).toContain('メーターの 電子決済が 変わったので 打った 額を 空に 戻しました（');
  });
  // 関数を 動かして 返る 字で 見る（2027-01-01 J9e4c・前は 源の 字を 縛って いた）
  it('打った 値が 読めない・空に 戻せなかった ⇒ その 訳（読み直しても 直らない＝「もう一度読む」と 書かない）', () => {
    const e1 = [ed('a1', -1)];
    expect(jippiJi({ edits: e1, denshi: hakaru(e1).dame })).toEqual({
      err: '電子決済の 打った 額を 読めません（3月1日 1号車）。それまで 月次の 売上・給料・紙は 出しません。',
      kami: '電子決済の 打った 額を 読めません（3月1日 1号車）。紙は 出せません',
      hyou: '電子決済の 打った 額を 読めません（3月1日 1号車）',
    });
    const e2 = [ed('a2', 900)];
    const ochi = [{ shift_id: 'a1' }];
    expect(jippiJi({ edits: e2, ochi, denshi: hakaru(e2, { ochi }).dame })).toEqual({
      err: 'メーターの 電子決済が 変わった 時に、打った 額を 空に 戻せませんでした（3月1日 1号車）。入力で この 車の 電子決済を 空に するか 打ち直して ください。それまで 月次の 売上・給料・紙は 出しません。',
      kami: 'メーターの 電子決済が 変わった 時に、打った 額を 空に 戻せませんでした（3月1日 1号車）。入力で この 車の 電子決済を 空に するか 打ち直して ください。紙は 出せません',
      hyou: 'メーターの 電子決済が 変わった 時に、打った 額を 空に 戻せませんでした（3月1日 1号車）。入力で この 車の 電子決済を 空に するか 打ち直して ください',
    });
  });
  it('線・印・行の 鍵を 読めない ⇒ 通信の 訳だけ・「もう一度読む」', () => {
    const kagi = [{ shift_id: 'a1', denshi_uchi_yen: null }];
    for (const st of [
      { sen: 'yomenai', denshi: hakaru([], { sen: 'yomenai' }).dame },
      { ochi: 'yomenai', denshi: hakaru([], { ochi: 'yomenai' }).dame },
      { edits: kagi, denshi: hakaru(kagi).dame },
    ])
      expect(jippiJi(st), JSON.stringify(st)).toEqual({
        err: '電子決済の 打った 額を 読めません（通信）。それまで 月次の 売上・給料・紙は 出しません。「もう一度読む」を 押してください。',
        kami: '電子決済の 打った 額を 読めません（通信）。紙は 出せません（「もう一度読む」を 押してください）',
        hyou: '電子決済の 打った 額を 読めません（通信）',
      });
  });
});
