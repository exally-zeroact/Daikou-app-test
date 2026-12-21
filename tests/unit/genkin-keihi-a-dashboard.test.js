// ============================================================
// ★★GENKIN-KEIHI A 会社設定の 経費の 種類ごとの 払い方の 釦（dashboard.html の 実費）★★ 2026-12-21
//   紙＝reports/daikome_genkin_keihi_v11A.md「確かめ」の 単体。
//   dashboard.html の 実費の 部分（var JIPPI 〜 wireJippi）を そのまま 切り出し、
//   小さい 倉庫の 模し（会社で 絞る・merge／ignore-duplicates・PGRST102）と 小さい DOM の 模しで 動かす。
//   並びの 差0 は 読み手（shukei＝js/jippi-hozon.js mieruKinds・uriage＝active!==false・nyuryoku＝active!==false かつ !deleted_at）
//   で 作る 前後を 比べる。期待値は 手で 書いた。
//   ★わざと壊して 赤に なるのを 見た（2026-12-21 実測・7通り 全部 赤）★
//     ①行0で 押した 1行だけ 作る ②読みの company_id の 絞りを 外す ③古い 読みの 番号の 守りを 外す
//     ④後払いでも 作る ⑤消した 形の 並びの 土台を 外す ⑥電波の 失敗で 読み直さない
//     ⑦読めない 払い方の 行でも 送る（③⑥は 初めは 緑だった＝遅れた 読み・電波の 試しを 足して 壊し直し 赤）
// ============================================================
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

globalThis.window = globalThis;
require('../../js/jippi-hozon.js');
const J = globalThis.JippiHozon;

const ROOT = path.resolve(__dirname, '..', '..');
const yomu = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const DASH = yomu('dashboard.html');
const NY = yomu('nyuryoku.html');
const URI = yomu('uriage.html');

// ---- dashboard の 実費の 部分を 切り出す ----
const A = DASH.indexOf('        var JIPPI = [];');
const W = DASH.indexOf('        (function wireJippi() {');
const B = DASH.indexOf('\n        })();\n', W) + '\n        })();\n'.length;
const BLOCK = DASH.slice(A, B);

function modosu(s) {
  return String(s)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');
}
function kumu(html) {
  const out = [];
  const re = /<(button|input)\b([^>]*)>/g;
  let m;
  while ((m = re.exec(html))) {
    const attrs = {};
    m[2].replace(/([\w-]+)(?:="([^"]*)")?/g, (_, k, v) => {
      attrs[k] = v === undefined ? '' : modosu(v);
      return '';
    });
    out.push({
      tag: m[1],
      attrs,
      disabled: 'disabled' in attrs,
      checked: 'checked' in attrs,
      value: attrs.value,
      getAttribute: (k) => (k in attrs ? attrs[k] : null),
    });
  }
  return out;
}
function yoso(id) {
  const el = { id, style: {}, textContent: '', value: '', nodes: [], _h: '' };
  Object.defineProperty(el, 'innerHTML', {
    get() {
      return this._h;
    },
    set(v) {
      this._h = v;
      this.nodes = kumu(v);
    },
  });
  el.querySelectorAll = (sel) => {
    const m = /^\[([\w-]+)\]$/.exec(sel);
    return el.nodes.filter((n) => m && m[1] in n.attrs);
  };
  return el;
}

// ---- 倉庫の 模し ----
function kura(rows) {
  const db = {
    rows: rows.map((r) => ({ ...r })),
    log: [],
    getFail: 0,
    postFail: 0,
    holdNext: 0,
    holdGetNext: 0,
    rejectNext: 0,
    held: [],
    heldGet: [],
    leak: null,
    beforePost: null,
  };
  db.posts = () => db.log.filter((x) => x.m === 'POST');
  db.api = (p, opts) => {
    opts = opts || {};
    if (!opts.method || opts.method === 'GET') {
      db.log.push({ m: 'GET', p });
      if (db.getFail > 0) {
        db.getFail--;
        return Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve([]) });
      }
      const mm = /company_id=eq\.([^&]+)/.exec(p);
      let r = db.rows.slice();
      if (mm) r = r.filter((x) => x.company_id === decodeURIComponent(mm[1]));
      if (db.leak) r = r.concat(db.leak);
      r.sort((a, b) => a.sort_order - b.sort_order);
      const kae = r.map((x) => ({ ...x }));
      const kotae = { ok: true, status: 200, json: () => Promise.resolve(kae) };
      if (db.holdGetNext > 0) {
        // 読んだ 時の 中身の まま 返事だけ 遅らせる（古い 読み）
        db.holdGetNext--;
        return new Promise((res) => db.heldGet.push(() => res(kotae)));
      }
      return Promise.resolve(kotae);
    }
    const body = JSON.parse(opts.body);
    const prefer = (opts.headers && opts.headers.Prefer) || '';
    db.log.push({ m: 'POST', p, prefer, body });
    if (db.rejectNext > 0) {
      db.rejectNext--;
      return Promise.reject(new Error('denpa'));
    }
    const doit = () => {
      if (db.beforePost) {
        const f = db.beforePost;
        db.beforePost = null;
        f(db);
      }
      if (db.postFail > 0) {
        db.postFail--;
        return { ok: false, status: 400, text: () => Promise.resolve('bad') };
      }
      const arr = Array.isArray(body) ? body : [body];
      const keys = JSON.stringify(Object.keys(arr[0]).sort());
      if (arr.some((x) => JSON.stringify(Object.keys(x).sort()) !== keys))
        return { ok: false, status: 400, text: () => Promise.resolve('PGRST102') };
      const ignore = /ignore-duplicates/.test(prefer);
      const upsert = /on_conflict=/.test(p);
      for (const x of arr) {
        const i = db.rows.findIndex(
          (r) => r.company_id === x.company_id && r.kind_id === x.kind_id
        );
        if (i >= 0) {
          if (!upsert) return { ok: false, status: 409, text: () => Promise.resolve('dup') };
          if (!ignore) Object.assign(db.rows[i], x);
        } else db.rows.push({ pay_how: 'atobarai', deleted_at: null, ...x });
      }
      return { ok: true, status: 201, text: () => Promise.resolve('') };
    };
    if (db.holdNext > 0) {
      db.holdNext--;
      return new Promise((res) => db.held.push(() => res(doit())));
    }
    return Promise.resolve(doit());
  };
  return db;
}

// ---- 画面の 模し（切り出した 中身を 動かす）----
function gamen(db, co) {
  const els = {};
  ['jippiBody', 'jippiKeshiBody', 'jippiKeshi', 'jippiMsg', 'jippiNew', 'jippiAdd'].forEach(
    (id) => (els[id] = yoso(id))
  );
  let n = 0;
  class D extends Date {
    static now() {
      return 1700000000000 + ++n;
    }
  }
  const make = new Function(
    '$',
    'api',
    'Date',
    'var SESS = { access_token: "t" }; var COMPANY = { company_id: ' +
      JSON.stringify(co || 'c1') +
      ' };\n' +
      BLOCK +
      '\nreturn { jippiRead: jippiRead, jippiSave: jippiSave, jippiTsukuru: jippiTsukuru,' +
      ' st: function () { return { JIPPI: JIPPI, JIPPI_KESHI: JIPPI_KESHI, YOMETA: JIPPI_YOMETA, TSUKURU: JIPPI_TSUKURU }; } };'
  );
  const g = make((id) => els[id] || null, db.api, D);
  g.els = els;
  g.how = (kind, v) => {
    const all = els.jippiBody.nodes.concat(els.jippiKeshiBody.nodes);
    return all.find((x) => x.attrs['data-how'] === v && x.attrs['data-how-k'] === kind);
  };
  g.hows = () =>
    els.jippiBody.nodes.concat(els.jippiKeshiBody.nodes).filter((x) => 'data-how' in x.attrs);
  g.msg = () => els.jippiMsg.textContent;
  return g;
}
async function nagasu() {
  for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r));
}
async function hiraku(db, co) {
  const g = gamen(db, co);
  g.jippiRead();
  await nagasu();
  return g;
}
async function osu(g, kind, v) {
  const b = g.how(kind, v);
  expect(b, '釦が 無い ' + kind + ' ' + v).toBeTruthy();
  expect(b.disabled, '釦が 止まっている ' + kind + ' ' + v).toBe(false);
  b.onclick();
  await nagasu();
}

// ---- 読み手の 並び（作る 前後で 比べる）----
const DEF = [
  { kind_id: 'toll', label: '高速代', sort_order: 10 },
  { kind_id: 'bridge', label: '橋代', sort_order: 20 },
  { kind_id: 'other', label: 'その他', sort_order: 30 },
];
function narabi(db, gaku, co) {
  const s = db.rows
    .filter((r) => r.company_id === (co || 'c1'))
    .sort((a, b) => a.sort_order - b.sort_order);
  const g = (k) => gaku[k] || 0;
  // shukei の 画面・月次の 紙（kami-shukei）＝mieruKinds（全行）
  const shukei = J.mieruKinds(s, g).map((x) => x.label);
  // uriage（RAW.kinds＝active!==false・空なら 3つ）＝紙の kinds（kamiK）も 同じ
  let u = s.filter((k) => k && k.active !== false);
  if (!u.length) u = DEF;
  // nyuryoku（active!==false かつ !deleted_at・空なら 3つ）
  let ny = s.filter((k) => k && k.active !== false && !k.deleted_at);
  if (!ny.length) ny = DEF;
  return { shukei, uriage: u.map((x) => x.label), nyuryoku: ny.map((x) => x.label) };
}
const GAKU = { toll: 500, bridge: 300, other: 200, k1: 100 };
const R = (kind_id, label, sort_order, x) => ({
  company_id: 'c1',
  kind_id,
  label,
  sort_order,
  active: true,
  deleted_at: null,
  pay_how: 'atobarai',
  updated_at: 't0',
  ...(x || {}),
});

describe('読み手の 前提（字の 見張り）', () => {
  it('uriage は active!==false で 絞る／nyuryoku は active と deleted_at で 絞る（模しの 前提）', () => {
    expect(/k\.active\s*!==\s*false/.test(URI)).toBe(true);
    expect(/return k && k\.active !== false && !k\.deleted_at;/.test(NY)).toBe(true);
  });
  it('nyuryoku の dk_expense_kinds の 読みは company_id で 絞る（別の 会社の 行を 読まない）', () => {
    const l = NY.split('\n').filter((x) => /dk_expense_kinds\?select=/.test(x));
    expect(l.length).toBe(1);
    expect(l[0]).toMatch(/dk_expense_kinds\?select=\*&company_id=eq\.' \+ co \+ '&/);
    expect(NY).toMatch(/var co = encodeURIComponent\(COMPANY\.company_id\);/);
  });
});

describe('読む', () => {
  it('company_id で 絞って 読む・別の 会社の 行が 来ても 出さない', async () => {
    const db = kura([R('toll', '高速代', 10)]);
    db.leak = [R('bridge', '他社の橋', 20, { company_id: 'c2' })];
    const g = await hiraku(db);
    expect(db.log[0].p).toMatch(/company_id=eq\.c1&/);
    expect(g.st().JIPPI.map((k) => k.kind_id)).toEqual(['toll']);
    expect(g.els.jippiBody.innerHTML).not.toContain('他社の橋');
  });
  it('読めない 時は 既定の 行を 出さず 送らない（字で 止める）', async () => {
    const db = kura([]);
    db.getFail = 1;
    const g = await hiraku(db);
    expect(g.els.jippiBody.innerHTML).toBe('');
    expect(g.els.jippiKeshiBody.innerHTML).toBe('');
    expect(g.hows().length).toBe(0);
    expect(g.msg()).toBe('実費の 名前を 読めませんでした。');
    expect(db.posts().length).toBe(0);
  });
  it('pay_how が null の 行＝「払い方を 読めません」・釦が 止まり 送らない', async () => {
    const db = kura([R('toll', '高速代', 10, { pay_how: null }), R('k1', '駐車', 20)]);
    const g = await hiraku(db);
    expect(g.els.jippiBody.innerHTML).toContain('払い方を 読めません');
    expect(g.how('toll', 'genkin').disabled).toBe(true);
    expect(g.how('toll', 'atobarai').disabled).toBe(true);
    expect(g.how('k1', 'genkin').disabled).toBe(false);
    await g.jippiSave('toll', 'pay_how', 'genkin');
    await nagasu();
    expect(db.posts().length).toBe(0);
  });
});

describe('行0の 会社（仮の 3行）', () => {
  it('仮の 3行に 名前・▲▼・使う・消す の 釦が 無い（払い方の 釦だけ）', async () => {
    const g = await hiraku(kura([]));
    const b = g.els.jippiBody;
    expect(b.querySelectorAll('[data-f]').length).toBe(0);
    expect(b.querySelectorAll('[data-ue]').length).toBe(0);
    expect(b.querySelectorAll('[data-shita]').length).toBe(0);
    expect(b.querySelectorAll('[data-keshi]').length).toBe(0);
    expect(b.querySelectorAll('[data-how]').map((x) => x.attrs['data-how-k'])).toEqual([
      'toll',
      'toll',
      'bridge',
      'bridge',
      'other',
      'other',
    ]);
    // 初め＝後払い
    expect(g.how('toll', 'atobarai').attrs['aria-pressed']).toBe('true');
    expect(g.els.jippiKeshi.style.display).toBe('none');
  });
  it('1つ（橋代 現金）押す＝3行を 1回の upsert（同じ 列・並び 10/20/30・押した 行だけ genkin）', async () => {
    const db = kura([]);
    const mae = narabi(db, GAKU);
    const g = await hiraku(db);
    await osu(g, 'bridge', 'genkin');
    const p = db.posts();
    expect(p.length).toBe(1);
    expect(p[0].p).toBe('/dk_expense_kinds?on_conflict=company_id,kind_id');
    expect(p[0].prefer).toMatch(/resolution=ignore-duplicates/);
    expect(Array.isArray(p[0].body)).toBe(true);
    expect(p[0].body.length).toBe(3);
    const k0 = JSON.stringify(Object.keys(p[0].body[0]).sort());
    p[0].body.forEach((x) => expect(JSON.stringify(Object.keys(x).sort())).toBe(k0));
    expect(p[0].body.map((x) => [x.kind_id, x.label, x.sort_order, x.active, x.pay_how])).toEqual([
      ['toll', '高速代', 10, true, 'atobarai'],
      ['bridge', '橋代', 20, true, 'genkin'],
      ['other', 'その他', 30, true, 'atobarai'],
    ]);
    expect(p[0].body.every((x) => x.deleted_at === null)).toBe(true);
    expect(narabi(db, GAKU)).toEqual(mae);
    expect(g.how('bridge', 'genkin').attrs['aria-pressed']).toBe('true');
    expect(g.msg()).toBe('保存しました');
  });
  it('仮の 行で 後払いを 押す＝何も 送らない（読みも しない）', async () => {
    const db = kura([]);
    const g = await hiraku(db);
    const n = db.log.length;
    await osu(g, 'toll', 'atobarai');
    expect(db.log.length).toBe(n);
  });
  it('読み直しで 1行でも 在れば 送らない（描き直す）', async () => {
    const db = kura([]);
    const g = await hiraku(db);
    db.rows.push(R('k1', '駐車', 10));
    await osu(g, 'toll', 'genkin');
    expect(db.posts().length).toBe(0);
    expect(g.st().JIPPI.map((k) => k.kind_id)).toEqual(['k1']);
  });
  it('読み直し失敗（!ok）＝送らない・「読めませんでした」・釦は 戻る', async () => {
    const db = kura([]);
    const g = await hiraku(db);
    db.getFail = 1;
    await osu(g, 'toll', 'genkin');
    expect(db.posts().length).toBe(0);
    expect(g.msg()).toBe('実費の 名前を 読めませんでした。');
    expect(g.how('toll', 'genkin').disabled).toBe(false);
  });
  it('作る 間は 払い方の 釦を 全部 止める', async () => {
    const db = kura([]);
    const g = await hiraku(db);
    db.holdNext = 1;
    g.how('toll', 'genkin').onclick();
    await nagasu();
    expect(g.hows().length).toBeGreaterThan(0);
    expect(g.hows().every((b) => b.disabled)).toBe(true);
    db.held.shift()();
    await nagasu();
    expect(g.hows().every((b) => !b.disabled)).toBe(true);
  });
  it('作った 後に 読み直した 値が 違えば（他の 端末が 先に 作った）jippiSave で 送り直す', async () => {
    const db = kura([]);
    const g = await hiraku(db);
    db.beforePost = (d) => DEF.forEach((x) => d.rows.push(R(x.kind_id, x.label, x.sort_order)));
    await osu(g, 'toll', 'genkin');
    const p = db.posts();
    expect(p.length).toBe(2);
    expect(p[1].prefer).toMatch(/merge-duplicates/);
    expect(p[1].body.pay_how).toBe('genkin');
    expect(db.rows.find((r) => r.kind_id === 'toll').pay_how).toBe('genkin');
  });
  it('作った 後の 読み直しが 転んだ＝釦を 戻し「読めませんでした」', async () => {
    const db = kura([]);
    const g = await hiraku(db);
    db.beforePost = (d) => {
      d.getFail = 1;
    };
    await osu(g, 'toll', 'genkin');
    expect(g.msg()).toBe('実費の 名前を 読めませんでした。');
    expect(g.hows().every((b) => !b.disabled)).toBe(true);
  });
  it('作るのが 400＝今の 知らせ＋倉庫を 読み直して 描き直し 釦を 戻す', async () => {
    const db = kura([]);
    const g = await hiraku(db);
    db.postFail = 1;
    await osu(g, 'toll', 'genkin');
    expect(g.msg()).toMatch(/^保存できませんでした。\[400\]/);
    expect(g.how('toll', 'atobarai').attrs['aria-pressed']).toBe('true');
    expect(g.hows().every((b) => !b.disabled)).toBe(true);
  });
});

describe('行ありの 会社で 行の 無い 高速代・橋代・その他（消した 形で 作る）', () => {
  async function tamesu(rows, kind, tsukuru) {
    const db = kura(rows);
    const mae = narabi(db, GAKU);
    const g = await hiraku(db);
    expect(g.els.jippiKeshi.style.display).toBe('');
    await osu(g, kind, 'genkin');
    const p = db.posts();
    expect(p.length).toBe(1);
    expect(p[0].prefer).toMatch(/resolution=ignore-duplicates/);
    expect(p[0].body.map((x) => x.kind_id)).toEqual(tsukuru);
    p[0].body.forEach((x) => {
      expect(x.active).toBe(false);
      expect(x.deleted_at).toBeTruthy();
      expect(x.pay_how).toBe(x.kind_id === kind ? 'genkin' : 'atobarai');
      const i = ['toll', 'bridge', 'other'].indexOf(x.kind_id);
      expect(x.sort_order).toBe(2000000000 + (i + 1) * 10);
    });
    expect(narabi(db, GAKU), '作る 前後で 読み手の 並びが 変わった').toEqual(mae);
    // 額が 無い 月も 同じ
    expect(narabi(db, {})).toEqual(narabi(kura(rows), {}));
    return { db, g };
  }
  it('toll・bridge とも 行無しで bridge を 押す＝無い 物 全部（toll・bridge）を 作る', async () => {
    await tamesu([R('other', 'その他', 10), R('k1', '駐車', 20)], 'bridge', ['toll', 'bridge']);
  });
  it('toll 無し bridge 在りで toll を 押す＝toll・other を 作る', async () => {
    await tamesu([R('bridge', '橋代', 10), R('k1', '駐車', 20)], 'toll', ['toll', 'other']);
  });
  it('other だけ 無くて other を 押す＝1行', async () => {
    await tamesu([R('toll', '高速代', 10), R('bridge', '橋代', 20), R('k1', '駐車', 30)], 'other', [
      'other',
    ]);
  });
  it('無い toll を 押す＝active=false・deleted_at 付き 1行・uriage の kinds・mieruKinds・nyuryoku が 前後で 同じ', async () => {
    const { db } = await tamesu(
      [R('k1', '駐車', 10), R('bridge', '橋代', 20), R('other', 'その他', 30)],
      'toll',
      ['toll']
    );
    expect(db.rows.filter((r) => r.kind_id === 'toll').length).toBe(1);
  });
  it('押した 物が もう 在った（読み直し）＝送らず 描き直す', async () => {
    const db = kura([R('k1', '駐車', 10)]);
    const g = await hiraku(db);
    db.rows.push(R('toll', '高速代', 20));
    await osu(g, 'toll', 'genkin');
    expect(db.posts().length).toBe(0);
  });
  it('作った 後に 足す 2回＋▲▼ ⇒ shukei・uriage・nyuryoku の 並びが 作らなかった 時と 同じ', async () => {
    const rows = [R('other', 'その他', 10), R('k1', '駐車', 20)];
    async function ugoki(db, tsukuru) {
      const g = await hiraku(db);
      if (tsukuru) await osu(g, 'bridge', 'genkin');
      for (const na of ['足しA', '足しB']) {
        g.els.jippiNew.value = na;
        g.els.jippiAdd.onclick();
        await nagasu();
      }
      const ue = g.els.jippiBody.querySelectorAll('[data-ue]');
      ue[ue.length - 1].onclick();
      await nagasu();
      return db;
    }
    const a = await ugoki(kura(rows), true);
    const b = await ugoki(kura(rows), false);
    const gaku = { ...GAKU };
    expect(narabi(a, gaku)).toEqual(narabi(b, gaku));
    expect(narabi(a, {})).toEqual(narabi(b, {}));
    // 足した 物は 消した 形の 行（土台）より 前
    expect(narabi(a, gaku).shukei).toEqual(['その他', '駐車', '足しB', '足しA', '高速代', '橋代']);
  });
});

describe('在る 行の 払い方（jippiSave）', () => {
  const ROWS = [R('toll', '高速代', 10), R('bridge', '橋代', 20), R('other', 'その他', 30)];
  it('pay_how は 払い方の 釦だけ 送る（名前・使う・▲▼・消す では 送らない）', async () => {
    const db = kura(ROWS);
    const g = await hiraku(db);
    const lab = g.els.jippiBody
      .querySelectorAll('[data-f]')
      .find((x) => x.attrs['data-f'] === 'label');
    lab.value = '高速';
    lab.onchange();
    await nagasu();
    const ak = g.els.jippiBody
      .querySelectorAll('[data-f]')
      .find((x) => x.attrs['data-f'] === 'active');
    ak.checked = false;
    ak.onchange();
    await nagasu();
    g.els.jippiBody.querySelectorAll('[data-shita]')[0].onclick();
    await nagasu();
    g.els.jippiBody.querySelectorAll('[data-keshi]')[2].onclick();
    await nagasu();
    const p1 = db.posts();
    expect(p1.length).toBeGreaterThan(3);
    p1.forEach((x) => expect('pay_how' in x.body).toBe(false));
    await osu(g, 'bridge', 'genkin');
    const p2 = db.posts().slice(p1.length);
    expect(p2.length).toBe(1);
    expect(p2[0].body.pay_how).toBe('genkin');
    expect(p2[0].prefer).toMatch(/merge-duplicates/);
  });
  it('toll 現金 → すぐ bridge を 押す（toll の 返事を 遅らせた）⇒ toll は genkin の まま', async () => {
    const db = kura(ROWS);
    const g = await hiraku(db);
    db.holdNext = 1;
    g.how('toll', 'genkin').onclick();
    await nagasu();
    // 送る 間は その 行の 釦を 止める
    expect(g.how('toll', 'genkin').disabled).toBe(true);
    expect(g.how('toll', 'atobarai').disabled).toBe(true);
    await osu(g, 'bridge', 'genkin');
    expect(g.how('toll', 'genkin').disabled).toBe(true);
    db.held.shift()();
    await nagasu();
    expect(db.rows.find((r) => r.kind_id === 'toll').pay_how).toBe('genkin');
    expect(db.rows.find((r) => r.kind_id === 'bridge').pay_how).toBe('genkin');
    expect(g.how('toll', 'genkin').attrs['aria-pressed']).toBe('true');
    expect(g.how('bridge', 'genkin').attrs['aria-pressed']).toBe('true');
    // bridge の 送りに toll は 入らない
    expect(db.posts().map((x) => x.body.kind_id)).toEqual(['toll', 'bridge']);
  });
  it('遅れて 返った 古い 読みで 上書きしない（後から 始めた 読みだけ 描く）', async () => {
    const db = kura(ROWS);
    const g = await hiraku(db);
    db.holdNext = 1;
    g.how('toll', 'genkin').onclick();
    await nagasu();
    db.holdGetNext = 1; // bridge の 後の 読み（toll は まだ atobarai の 時の 中身）を 遅らせる
    await osu(g, 'bridge', 'genkin');
    db.held.shift()();
    await nagasu();
    expect(g.how('toll', 'genkin').attrs['aria-pressed']).toBe('true');
    db.heldGet.shift()();
    await nagasu();
    expect(
      g.how('toll', 'genkin').attrs['aria-pressed'],
      '古い 読みで toll が 後払いに 戻った'
    ).toBe('true');
  });
  it('電波で 転んだ（catch）＝「保存できませんでした」・倉庫を 読み直して 釦を 戻す', async () => {
    const db = kura(ROWS);
    const g = await hiraku(db);
    db.rejectNext = 1;
    const n = db.log.length;
    await osu(g, 'toll', 'genkin');
    expect(g.msg()).toBe('保存できませんでした。');
    expect(db.log.slice(n).map((x) => x.m)).toEqual(['POST', 'GET']);
    expect(g.how('toll', 'genkin').disabled).toBe(false);
    expect(g.how('toll', 'atobarai').attrs['aria-pressed']).toBe('true');
  });
  it('保存 400＝釦が 戻り 倉庫の 値で 描き直す', async () => {
    const db = kura(ROWS);
    const g = await hiraku(db);
    db.postFail = 1;
    await osu(g, 'toll', 'genkin');
    expect(g.msg()).toMatch(/^保存できませんでした。\[400\] bad/);
    expect(g.how('toll', 'atobarai').attrs['aria-pressed']).toBe('true');
    expect(g.how('toll', 'genkin').attrs['aria-pressed']).toBe('false');
    expect(g.how('toll', 'genkin').disabled).toBe(false);
  });
  it('保存 400 で 読み直しも 転んだ＝釦は 戻し「読めませんでした」', async () => {
    const db = kura(ROWS);
    const g = await hiraku(db);
    db.postFail = 1;
    db.getFail = 1;
    await osu(g, 'toll', 'genkin');
    expect(g.msg()).toMatch(/保存できませんでした。\[400\] bad 実費の 名前を 読めませんでした。$/);
    expect(g.how('toll', 'genkin').disabled).toBe(false);
    expect(g.how('toll', 'atobarai').attrs['aria-pressed']).toBe('true');
  });
  it('消した 種類の 払い方の 保存で deleted_at を 持ち越す', async () => {
    const db = kura([
      R('k1', '駐車', 10),
      R('toll', '高速代', 20, { deleted_at: '2026-09-18T00:00:00Z', pay_how: 'genkin' }),
    ]);
    const g = await hiraku(db);
    expect(g.els.jippiKeshiBody.innerHTML).toContain('高速代');
    expect(g.els.jippiBody.innerHTML).not.toContain('高速代');
    await osu(g, 'toll', 'atobarai');
    const p = db.posts();
    expect(p.length).toBe(1);
    expect(p[0].body.deleted_at).toBe('2026-09-18T00:00:00Z');
    expect(p[0].body.pay_how).toBe('atobarai');
  });
});
