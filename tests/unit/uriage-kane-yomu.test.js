'use strict';
// ============================================================
// ★★売上表の お金の 元の 読み（KaneHi.uriageYomu）を 本物の DKSession.softList で 動かす★★ 2026-12-20 U2b1
//   紙 reports/daikome_uriage_a4_u2b1_v4.1 R4（v4 叩き S-b：e2e は softList を 作り物に 替える＝順番の 決まりを 数えられない）
//   ①読んだ URL は 0 より 多い ②業務の 請求書（1000行 超）は order=shift_id.asc,date.asc で 1000行 ずつ 全部
//   ③1000行 ずつ 読む 物は 全部 order 付き ④2社＝明細の 日は 読まない（[]）⑤明細の 日 1000行＝読めない に 数える
//   わざと壊す：kane-hi.js の 業務の 請求書の order を 外す ⇒ ②③ が 赤（紙の 末に 記録）
// ============================================================
globalThis.window = globalThis;
const DK = require('../../js/dk-session.js');
const K = require('../../js/kane-hi.js');

function fakeSess() {
  const payload = Buffer.from(JSON.stringify({ sub: 'u1' }), 'utf8').toString('base64url');
  return { access_token: 'x.' + payload + '.y' };
}

// 本物の 倉庫と 同じく 1回 1000行で 切る 作り物。表ごとの 行の 数を 渡す
function kura(kazu) {
  const kiita = [];
  const fetch = (url) => {
    const u = new URL(url);
    const na = u.pathname.split('/').pop();
    kiita.push(na + u.search);
    const n = kazu[na] || 0;
    const rows = Array.from({ length: n }, (_, i) => ({
      shift_id: 's' + String(i).padStart(5, '0'),
      date: '2026-12-01',
      goukei: 1,
    }));
    const lim = Math.min(Number(u.searchParams.get('limit') || 1000), 1000);
    const off = Number(u.searchParams.get('offset') || 0);
    return Promise.resolve({
      ok: true,
      status: 200,
      json: () => Promise.resolve(rows.slice(off, off + lim)),
    });
  };
  return { fetch, kiita };
}

async function yomu(kazu, kaishaKazu) {
  const k = kura(kazu);
  const orig = globalThis.fetch;
  globalThis.fetch = k.fetch;
  try {
    const st = { tried: 0, failed: 0 };
    const res = await K.uriageYomu({
      DK,
      sess: fakeSess(),
      kara: '2026-11-01',
      made: '2027-01-01',
      from: '2026-10-31T15:00:00.000Z',
      to: '2026-12-31T15:00:00.000Z',
      kaishaDake: (p) => (/^dk_/.test(p) ? p + '&company_id=eq.c1' : p),
      kaishaKazu,
      st,
    });
    return { res, st, kiita: k.kiita.map(decodeURIComponent) };
  } finally {
    globalThis.fetch = orig;
  }
}

describe('売上表の お金の 元の 読み（本物の softList）', () => {
  it('①② 業務の 請求書は 鍵の 順で 1000行 ずつ 全部', async () => {
    const { res, st, kiita } = await yomu({ dk_meisai_gyoumu_goukei: 2500 }, 1);
    expect(kiita.length).toBeGreaterThan(0);
    const g = kiita.filter((u) => u.startsWith('dk_meisai_gyoumu_goukei?'));
    expect(g.length).toBe(3);
    g.forEach((u) => expect(u).toContain('order=shift_id.asc,date.asc'));
    expect(res[1].length).toBe(2500);
    expect(new Set(res[1].map((r) => r.shift_id)).size).toBe(2500);
    expect(st.failed).toBe(0);
  });
  it('③ 1000行 ずつ 読む 物（offset 付き）は 全部 order 付き', async () => {
    const { kiita } = await yomu({ dk_meisai_gyoumu_goukei: 1500, dk_day_extras: 1200 }, 1);
    const pa = kiita.filter((u) => /[?&]offset=/.test(u));
    expect(pa.length).toBeGreaterThan(3);
    pa.forEach((u) => expect(u, u).toMatch(/[?&]order=/));
  });
  it('窓（会社で 絞らない）・dk_ の 表は 会社で 絞る・日の 幅', async () => {
    const { kiita } = await yomu({}, 1);
    const m = kiita.find((u) => u.startsWith('dk_meisai_hi_goukei?'));
    expect(m).toContain('date=gte.2026-11-01&date=lt.2027-01-01');
    expect(m).not.toContain('company_id');
    expect(kiita.find((u) => u.startsWith('dk_meisai_gyoumu_goukei?'))).not.toContain('company_id');
    expect(kiita.find((u) => u.startsWith('dk_month_extras?'))).toContain('company_id=eq.c1');
    expect(kiita.find((u) => u.startsWith('dk_day_extras?'))).toContain(
      'pay_date=gte.2026-11-01&pay_date=lt.2027-01-01'
    );
  });
  it('④ 2社＝明細の 日は 読まない・[]（shukei meisaiZenbu と 同じ）', async () => {
    const { res, kiita } = await yomu({ dk_meisai_hi_goukei: 5 }, 2);
    expect(kiita.some((u) => u.startsWith('dk_meisai_hi_goukei?'))).toBe(false);
    expect(res[0]).toEqual([]);
  });
  it('⑤ 明細の 日 1000行＝読めない に 数える（0円に 倒さない）', async () => {
    const { st } = await yomu({ dk_meisai_hi_goukei: 1000 }, 1);
    expect(st.failed).toBeGreaterThan(0);
  });
  it('列の 線・空に 戻せなかった 印 の 形', async () => {
    const { res } = await yomu({ dk_shifts: 2 }, 1);
    expect(res[4]).toBe('aru');
    expect(Array.isArray(res[5]) && res[5].length).toBe(2);
    expect(res.length, '打った 請求書の 控えの 列は もう 測らない（2027-01-02 B5）').toBe(6);
  });
});
