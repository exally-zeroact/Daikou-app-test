'use strict';
// ============================================================
// K7 2026-12-04 司さん「請求先は 最後に 押した 順・リアルタイムで（端末を またいで）」
//   ・並び＝最後に 使った 時が 新しい 順・未使用は 後ろに 元の 並び（名前順）
//   ・読み直しで 手元の 押した 時より 古い サーバーの 値に 戻さない
//   ・押したら 手元で すぐ 先頭
// ============================================================
const CM = require('../../js/customer-master.js');

const A = { customer_id: 'a', name: 'あ', active: true };
const B = { customer_id: 'b', name: 'い', active: true };
const C = { customer_id: 'c', name: 'う', active: true };

function lsMock(init) {
  const m = Object.assign({}, init || {});
  globalThis.localStorage = {
    getItem: (k) => (k in m ? m[k] : null),
    setItem: (k, v) => {
      m[k] = String(v);
    },
    removeItem: (k) => delete m[k],
  };
  return m;
}

describe('K7 並び', () => {
  it('新しく 使った 順・未使用は 元の 並びの まま 後ろ', () => {
    const l = [
      A,
      Object.assign({}, B, { last_used: 100 }),
      C,
      Object.assign({}, A, { customer_id: 'd', last_used: 300 }),
    ];
    expect(CM.order(l).map((x) => x.customer_id)).toEqual(['d', 'b', 'a', 'c']);
  });
  it('全部 未使用なら 今までと 同じ 並び', () => {
    expect(CM.order([A, B, C]).map((x) => x.customer_id)).toEqual(['a', 'b', 'c']);
  });
  it('throw しない', () => {
    expect(CM.order(null)).toEqual([]);
    expect(() => CM.order([null, A])).not.toThrow();
  });
  it('normalize が サーバーの last_used を 持つ（壊れた 値は 捨てる）', () => {
    const n = CM.normalize([
      { id: 'a', name: 'あ', last_used: 1700000000000 },
      { id: 'b', name: 'い', last_used: 'x' },
      { id: 'c', name: 'う', last_used: -1 },
    ]);
    expect(n[0].last_used).toBe(1700000000000);
    expect('last_used' in n[1]).toBe(false);
    expect('last_used' in n[2]).toBe(false);
  });
});

describe('K7 読み直し（mergeCache）', () => {
  it('サーバーの 並びで 入れ替わる（他の 端末で 押した 会社が 上へ）', () => {
    const cur = [A, B, C];
    const next = [A, B, Object.assign({}, C, { last_used: 500 })];
    expect(CM.mergeCache(cur, next).map((x) => x.customer_id)).toEqual(['c', 'a', 'b']);
  });
  it('手元で 押した 時が 新しければ 手元を 残す（送る 前の 読み直しで 落ちない）', () => {
    const cur = [Object.assign({}, B, { last_used: 900 }), A, C];
    const next = [
      A,
      Object.assign({}, B, { last_used: 100 }),
      Object.assign({}, C, { last_used: 500 }),
    ];
    const r = CM.mergeCache(cur, next);
    expect(r.map((x) => x.customer_id)).toEqual(['b', 'c', 'a']);
    expect(r[0].last_used).toBe(900);
  });
  it('サーバーの 方が 新しければ サーバー', () => {
    const cur = [Object.assign({}, B, { last_used: 100 }), A];
    const next = [A, Object.assign({}, B, { last_used: 700 })];
    expect(CM.mergeCache(cur, next)[0].last_used).toBe(700);
  });
  it('消された 会社は 手元に 押した 時が あっても 戻さない', () => {
    const cur = [Object.assign({}, B, { last_used: 900 }), A];
    expect(CM.mergeCache(cur, [A]).map((x) => x.customer_id)).toEqual(['a']);
  });
  it('空の 応答では 控えを 守る（今まで 通り）', () => {
    const cur = [A, B];
    expect(CM.mergeCache(cur, [])).toEqual(cur);
  });
});

describe('K7 窓が 開いて いる 間は 描き直さない（本番前 taiketsu 止2）', () => {
  const fs = require('fs');
  const path = require('path');
  const html = fs.readFileSync(path.join(__dirname, '../../index.html'), 'utf8');
  const a = html.indexOf('function openInvoiceModal()');
  const b = html.indexOf('function _renderInvoiceModal()');
  const body = html.slice(a, b);
  it('openInvoiceModal の 中で 描くのは 開く 前の 1回だけ', () => {
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    expect(body.split('_renderInvoiceModal(').length - 1).toBe(1);
    expect(body.indexOf('_renderInvoiceModal()')).toBeLessThan(body.indexOf('CustomerMaster.sync'));
  });
  it('窓の 行は 番号で なく id で 選ぶ', () => {
    expect(html).toMatch(/onclick="pickInvoiceCustomer\(\$\{JSON\.stringify\(String\(c\.customer_id\)\)/);
  });
});

describe('K7 押したら 先頭（touch）', () => {
  it('押した 会社が 先頭・時刻が 付く', () => {
    const m = lsMock({
      dk_customers_cache: JSON.stringify([A, Object.assign({}, B, { last_used: 100 }), C]),
    });
    expect(CM.touch('c', 1000)).toBe(true);
    const l = JSON.parse(m.dk_customers_cache);
    expect(l.map((x) => x.customer_id)).toEqual(['c', 'b', 'a']);
    expect(l[0].last_used).toBe(1000);
  });
  it('無い 会社・空の id・控え 無しは 何もしない（throw しない）', () => {
    const m = lsMock({ dk_customers_cache: JSON.stringify([A, B]) });
    expect(CM.touch('zz', 1)).toBe(false);
    expect(CM.touch('', 1)).toBe(false);
    expect(JSON.parse(m.dk_customers_cache).map((x) => x.customer_id)).toEqual(['a', 'b']);
    lsMock({});
    expect(CM.touch('a', 1)).toBe(false);
  });
});
