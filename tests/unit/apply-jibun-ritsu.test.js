// 自分の車の率の 引き金と 本人の関数を 当てる道具（scripts/apply-jibun-ritsu.mjs）2027-01-02
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import {
  kumitate,
  maeChigai,
  atoChigai,
  FILE_GET,
  FILE_ON,
  HYOU,
} from '../../scripts/apply-jibun-ritsu.mjs';

const G = fs.readFileSync(FILE_GET, 'utf8').replace(/\r\n/g, '\n');
const O = fs.readFileSync(FILE_ON, 'utf8').replace(/\r\n/g, '\n');
const k = kumitate(G, O);
const kura = (o) => ({
  hyou: 1,
  kimari: 4,
  mado: 1,
  get: [{ src: k.mae, acl: 'a', definer: true, cfg: 'c' }],
  on_src: [k.onSrc],
  hikigane: ['dk_trips', 'dk_yaku_rireki'],
  ...o,
});
const get = (src, o) => [{ src, acl: 'a', definer: true, cfg: 'c', ...o }];

describe('紙の 組み立て', () => {
  it('前の 関数＝一番新しい 紙（k3k5）の 関数と 同じ 字', () => {
    const s = fs.readFileSync('supabase/apply-k3k5-kuruma-kesu.sql', 'utf8').replace(/\r\n/g, '\n');
    expect(s.includes(k.mae)).toBe(true);
    expect(k.atarashii.length).toBeGreaterThan(k.mae.length);
    expect(k.modosu.includes('jibunRitsu')).toBe(false);
  });
  it('送る 字＝関数 1つと この表の 引き金だけ（ほかの 表に 触らない）', () => {
    const soto = k.okuru.replace(/\$function\$[\s\S]*?\$function\$/, '');
    expect(soto.match(/ on daikome\.\w+/g)).toEqual([` on daikome.${HYOU}`, ` on daikome.${HYOU}`]);
    expect(soto.split(';').filter((x) => x.trim()).length).toBe(3);
  });
  it('紙に ほかの 文・塊の 外の jibun・一覧の 抜けが 在れば 投げる', () => {
    expect(() => kumitate(G + '\ndrop table daikome.dk_trips;', O)).toThrow();
    expect(() => kumitate(G.replace("'jibunRitsu', (", "'betsu', ("), O)).toThrow();
    expect(() => kumitate(G.replace('v_miss int;', 'v_miss int; v_jibun int;'), O)).toThrow();
    expect(() => kumitate(G, O.replace(`'${HYOU}'`, "'dk_x'"))).toThrow();
  });
});
describe('当てる 前の 止め', () => {
  it('前の 物・もう 当てた 物は 通す', () => {
    expect(maeChigai(kura(), k)).toEqual([]);
    expect(maeChigai(kura({ get: get(k.atarashii) }), k)).toEqual([]);
  });
  it.each([
    ['表が 無い', { hyou: 0 }],
    ['決まりが 足りない', { kimari: 3 }],
    ['窓が 無い', { mado: 0 }],
    ['倉庫だけで 直した 関数', { get: get(k.mae + ' ') }],
    ['関数が 無い', { get: null }],
    ['引き金の 関数が 違う', { on_src: ['x'] }],
    ['引き金の 関数が 無い', { on_src: null }],
  ])('%s → 止める', (_, o) => {
    expect(maeChigai(kura(o), k).length).toBe(1);
  });
});
describe('当てた 後の 確かめ', () => {
  const ok = {
    get: get(k.atarashii),
    hikigane: ['dk_jibun_ritsu_rireki', 'dk_trips', 'dk_yaku_rireki'],
  };
  it('OK と、戻した 後の OK', () => {
    expect(atoChigai(kura(), kura(ok), k, false)).toEqual([]);
    expect(atoChigai(kura(ok), kura({ ...ok, get: get(k.mae) }), k, true)).toEqual([]);
  });
  it.each([
    ['関数が 前の まま', { ...ok, get: get(k.mae) }],
    ['呼べる 人が 変わった', { ...ok, get: get(k.atarashii, { acl: 'b' }) }],
    ['引き金が 付いて いない', { ...ok, hikigane: ['dk_trips', 'dk_yaku_rireki'] }],
    ['ほかの 表の 引き金が 消えた', { ...ok, hikigane: [HYOU, 'dk_trips'] }],
  ])('%s → NG', (_, o) => {
    expect(atoChigai(kura(), kura(o), k, false).length).toBe(1);
  });
});
