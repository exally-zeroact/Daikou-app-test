// ★B10 の ④⑤ を 当てる 道具（scripts/apply-seikyu-hi.mjs）★ 2027-01-02
//   倉庫の 動きは 倉庫の 試し（seikyu-hi-hikkoshi.rollback.sql）。ここは：送る 字・止まる 訳・当てた 後の 見分け
//   本番の 止めは tests/unit/honban-tome-kodomo.test.js が 子で 走らせて 数える
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  HIKIGANE_HI,
  KAMI,
  YOBERU_HI,
  chigaiHikkoshi,
  chigaiJun,
  chigaiMado,
  chigaiMadoModosu,
  kumitateHi,
  kuraberu,
  tarinaiHi,
  tomaruHi,
  torihiki,
} from '../../scripts/apply-seikyu-hi.mjs';
import {
  FILE,
  FILE_KUCHI,
  HIKIGANE,
  RETSU_ATO,
  YOBERU,
  kansuuNaka,
  kumitate,
} from '../../scripts/apply-te-jun.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const yomu = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const KUMI = kumitateHi(yomu);
const { kansuu: JUN } = kumitate(yomu(FILE), yomu(FILE_KUCHI));
const retsu = (o) => Object.entries(o).map(([na, def]) => ({ na, def, on: 'O' }));
const kansuu = (o, yobu) =>
  Object.entries(o).map(([na, src]) => ({
    na,
    src,
    definer: na !== 'public.dk_ima',
    cfg: 'search_path=""',
    yoberu: yobu[na] || '',
  }));
// dan＝どこまで 当たって いるか（1＝①・4＝④・5＝⑤）
const kura = (dan) => {
  const hi = {
    ...kansuuNaka(KUMI.mado),
    ...(dan === 5 ? kansuuNaka(KUMI.hikkoshi) : {}),
  };
  if (dan === 1) {
    delete hi['daikome.dk_tebiki_mon'];
    hi['daikome.dk_te_gyou_shift'] = '前の 字 md.seikyu_yen';
  }
  const y = {
    jun: {
      hyou: 2,
      kansuu: kansuu(JUN, YOBERU),
      hikigane: retsu(HIKIGANE),
      retsu: RETSU_ATO,
      invoker: 'security_invoker=true',
    },
    hi: {
      kansuu: kansuu(hi, YOBERU_HI),
      hikigane: retsu(HIKIGANE_HI).slice(0, { 1: 0, 4: 1, 5: 2 }[dan]),
      furui_na: dan === 1 ? 'YES' : 'NO',
      hikkoshi: dan === 5,
      furui: dan === 5 ? 0 : 17,
    },
  };
  if (dan === 5) y.jun.kansuu.find((k) => k.na === 'public.dk_seikyu_hi').yoberu = 'authenticated';
  return y;
};
const M0 = {
  furui_no_hi: 17,
  trips_nashi_no_hi: 0,
  hazushita_kai_no_hi: 0,
  soukou_chu_no_hi: 0,
  hani_gai_no_hi: 0,
  hi_ichiran: null,
};
const tarinai = (s, y, m = M0) => tarinaiHi(s, y, KUMI, JUN, m);

describe('送る 字', () => {
  it('1文字でも 違う 紙は 送らない・CRLF の 手元でも 同じ 字', () => {
    for (const [f] of Object.values(KAMI))
      expect(() => kumitateHi((g) => yomu(g) + (g === f ? ' ' : ''))).toThrow(
        '1文字も 当てていない'
      );
    expect(kumitateHi((f) => yomu(f).replace(/\r?\n/g, '\r\n'))).toEqual(KUMI);
  });
  it('1つの 取引：begin → 前の 段 → 前の 額 → 紙 → 後の 額 → 締める', () => {
    const q = torihiki(['DAN1'], 'KAMI', 'rollback');
    const jun = ['begin;', 'DAN1', "set_config('dk.hantei_mae'", 'KAMI', ' as ato;', 'rollback;'];
    const i = jun.map((x) => q.indexOf(x));
    expect(i[0]).toBe(0);
    expect([...i].sort((a, b) => a - b)).toEqual(i);
    expect(q.endsWith('rollback;')).toBe(true);
    expect(q).not.toMatch(/\bcommit\b/);
    expect(torihiki([], 'KAMI', 'commit').match(/^(begin|commit|rollback);$/gm)).toEqual([
      'begin;',
      'commit;',
    ]);
  });
});

describe('★⑤ の 前の 数え★', () => {
  it('4つの どれか 1日でも 在れば 止まる・読めない 数も 止まる', () => {
    expect(tomaruHi(M0)).toEqual([]);
    for (const k of Object.keys(M0).filter((x) => /_no_hi$/.test(x) && x !== 'furui_no_hi')) {
      expect(tomaruHi({ ...M0, [k]: 1, hi_ichiran: '2026-11-07' }), k).toHaveLength(2);
      for (const v of [null, undefined, NaN, '0'])
        expect(tomaruHi({ ...M0, [k]: v })[0], k).toContain('読めない');
      expect(tarinai('hikkoshi', kura(4), { ...M0, [k]: 2 })[0], k).toContain('2日');
    }
    for (const m of [null, undefined, {}]) expect(tomaruHi(m)).toHaveLength(1);
  });
});

describe('順の 止め', () => {
  it('④＝① が 要る・⑤ の 後は 流さない', () => {
    expect(tarinai('mado', kura(1))).toEqual([]);
    const y = kura(1);
    y.jun.hikigane.pop();
    expect(tarinai('mado', y)[0]).toContain('① が 紙と 違う');
    expect(tarinai('mado', kura(5))[0]).toContain('⑤ の 後');
  });
  it('⑤＝④ が 要る・1度だけ（閉じた 口を また 開けない）', () => {
    expect(tarinai('hikkoshi', kura(4))).toEqual([]);
    expect(tarinai('hikkoshi', kura(1)).join()).toContain('④ が 紙と 違う');
    expect(tarinai('hikkoshi', kura(5))[0]).toContain('口が また 開く');
  });
  it('④ の 戻し＝手の行の 結びを 先に・⑤ の 後は 戻さない／口を 閉じるのは ⑤ の 後だけ', () => {
    expect(tarinai('madoModosu', kura(4))[0]).toContain('--musubu-modosu');
    const y = kura(4);
    y.hi.kansuu.find((k) => k.na === 'daikome.dk_te_gyou_shift').src = 'md.seikyu_yen';
    expect(tarinai('madoModosu', y)).toEqual([]);
    expect(tarinai('madoModosu', kura(5))[0]).toContain('戻さない');
    expect(tarinai('tojiru', kura(4))).toHaveLength(1);
    expect(tarinai('tojiru', kura(5))).toEqual([]);
  });
});

describe('当てた 後の 見分け', () => {
  it('紙の 通り＝違い なし（⑤ で 開いた 口は ① の 違いに しない）', () => {
    for (const dan of [1, 4, 5]) expect(chigaiJun(kura(dan), JUN), dan).toEqual([]);
    for (const dan of [4, 5]) expect(chigaiMado(kura(dan), KUMI), dan).toEqual([]);
    expect(chigaiHikkoshi(kura(5), KUMI)).toEqual([]);
    expect(chigaiMadoModosu(kura(1))).toEqual([]);
    expect(chigaiMadoModosu(kura(4))).toHaveLength(3);
  });
  it('欠けた 物は 名前で 出す', () => {
    const hen = (f) => {
      const y = kura(5);
      f(y);
      return [...chigaiMado(y, KUMI), ...chigaiHikkoshi(y, KUMI)].join('・');
    };
    const k = (y, na) => y.hi.kansuu.find((x) => x.na === 'daikome.' + na);
    expect(hen((y) => (k(y, 'dk_tebiki_mon').src += ' '))).toContain('dk_tebiki_mon の 中身');
    expect(hen((y) => (k(y, 'dk_seikyu_kai_mon').yoberu = 'PUBLIC'))).toContain('呼べる 人');
    expect(hen((y) => (k(y, 'dk_seikyu_hikkosu').definer = false))).toContain('権限の 向き');
    expect(hen((y) => (y.hi.hikigane[1].on = 'D'))).toBe('引き金 dk_seikyu_kai_mon の 形');
    expect(hen((y) => (y.hi.furui_na = 'YES'))).toContain('生の まま');
    expect(hen((y) => (y.hi.furui = 1))).toContain('1件 残って いる');
    expect(hen((y) => (y.jun.kansuu.find((x) => x.na === 'public.dk_seikyu_hi').yoberu = ''))).toBe(
      '書く 口を 呼べる 人（無し）'
    );
  });
  it('額の 比べ＝1円・増えた 日・消えた 日・分からない（null）も 違い', () => {
    const a = { 'd1/x': [7500, 0, 500], 'd2/x': [0, 0, 0] };
    expect(kuraberu(a, { ...a })).toEqual([]);
    expect(kuraberu(a, { ...a, 'd1/x': [7501, 0, 499] })).toHaveLength(1);
    expect(kuraberu(a, { ...a, 'd2/x': [null, 0, null] })).toHaveLength(1);
    expect(kuraberu(a, { 'd1/x': a['d1/x'], 'd3/x': [1, 0, 0] })).toHaveLength(2);
  });
});
