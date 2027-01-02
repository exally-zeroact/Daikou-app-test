// ============================================================
// ★★GENKIN-KEIHI A 会社設定の 経費の 種類ごとの 払い方の 釦（dashboard.html の 実費）★★ 2026-12-21
//   紙＝reports/daikome_genkin_keihi_v11A.md「確かめ」の 単体。
//   dashboard.html の 実費の 部分（var JIPPI 〜 足す の 釦）を そのまま 切り出し、
//   小さい 倉庫の 模し（会社で 絞る・merge／ignore-duplicates・PGRST102）と 小さい DOM の 模しで 動かす。
//   並びの 差0 は 読み手（shukei＝js/jippi-hozon.js mieruKinds・uriage＝active!==false・nyuryoku＝active!==false かつ !deleted_at）
//   で 作る 前後を 比べる。期待値は 手で 書いた。
//   ★わざと壊して 赤に なるのを 見た（2026-12-21 実測）★
//     ①行0で 押した 1行だけ 作る ②読みの company_id の 絞りを 外す ③古い 読みの 番号の 守りを 外す
//     ④後払いでも 作る ⑥電波の 失敗で 読み直さない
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
const OWARI = "        if ($('jippiAdd')) $('jippiAdd').onclick = jippiTasu;\n";
const B = DASH.indexOf(OWARI) + OWARI.length;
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
    'confirm',
    'console',
    'var SESS = { access_token: "t" }; var COMPANY = { company_id: ' +
      JSON.stringify(co || 'c1') +
      ' };\n' +
      BLOCK +
      '\nreturn { jippiRead: jippiRead, jippiSave: jippiSave, jippiTsukuru: jippiTsukuru,' +
      ' st: function () { return { JIPPI: JIPPI, JIPPI_KESHI: JIPPI_KESHI, YOMETA: JIPPI_YOMETA, TSUKURU: JIPPI_TSUKURU }; } };'
  );
  const kakunin = []; // 出した 確かめの 字
  const kotae = { hai: true };
  const g = make(
    (id) => els[id] || null,
    db.api,
    D,
    (t) => {
      kakunin.push(t);
      return kotae.hai;
    },
    { error() {} }
  );
  g.els = els;
  g.kakunin = kakunin;
  g.kotae = kotae;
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
    expect(g.msg()).toBe('経費の名前を読めませんでした。開き直してください');
    expect(db.posts().length).toBe(0);
  });
  it('pay_how が null の 行＝「払い方を読めません」・釦が 止まり 送らない', async () => {
    const db = kura([R('toll', '高速代', 10, { pay_how: null }), R('k1', '駐車', 20)]);
    const g = await hiraku(db);
    expect(g.els.jippiBody.innerHTML).toContain('払い方を読めません');
    expect(g.how('toll', 'genkin').disabled).toBe(true);
    expect(g.how('toll', 'atobarai').disabled).toBe(true);
    expect(g.how('k1', 'genkin').disabled).toBe(false);
    await g.jippiSave('toll', 'pay_how', 'genkin');
    await nagasu();
    expect(db.posts().length).toBe(0);
  });
});

describe('行0の 会社（仮の 3行）', () => {
  it('仮の 3行に 名前・▲▼・消す の 釦が 無い（払い方の 釦だけ）', async () => {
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
    expect(g.msg()).toBe('経費の名前を読めませんでした。開き直してください');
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
    expect(g.msg()).toBe('経費の名前を読めませんでした。開き直してください');
    expect(g.hows().every((b) => !b.disabled)).toBe(true);
  });
  it('作るのが 400＝今の 知らせ＋倉庫を 読み直して 描き直し 釦を 戻す', async () => {
    const db = kura([]);
    const g = await hiraku(db);
    db.postFail = 1;
    await osu(g, 'toll', 'genkin');
    expect(g.msg()).toBe('保存できませんでした。もう一度押してください');
    expect(g.how('toll', 'atobarai').attrs['aria-pressed']).toBe('true');
    expect(g.hows().every((b) => !b.disabled)).toBe(true);
  });
});

describe('行ありの 会社で 行の 無い 高速代・橋代・その他', () => {
  it('後払い 扱い＝「消した経費」の 箱に 出さない・払い方の 釦も 無い', async () => {
    const g = await hiraku(kura([R('k1', 'ガソリン代', 10)]));
    expect(g.els.jippiKeshi.style.display).toBe('none');
    expect(g.els.jippiKeshiBody.innerHTML).toBe('');
    expect(g.hows().map((x) => x.attrs['data-how-k'])).toEqual(['k1', 'k1']);
  });
});

describe('在る 行の 払い方（jippiSave）', () => {
  const ROWS = [R('toll', '高速代', 10), R('bridge', '橋代', 20), R('other', 'その他', 30)];
  it('pay_how は 払い方の 釦だけ 送る（名前・▲▼・消す では 送らない）', async () => {
    const db = kura(ROWS);
    const g = await hiraku(db);
    const lab = g.els.jippiBody
      .querySelectorAll('[data-f]')
      .find((x) => x.attrs['data-f'] === 'label');
    lab.value = '高速';
    lab.onchange();
    await nagasu();
    g.els.jippiBody.querySelectorAll('[data-shita]')[0].onclick();
    await nagasu();
    g.els.jippiBody.querySelectorAll('[data-keshi]')[2].onclick();
    await nagasu();
    const p1 = db.posts();
    expect(p1.length).toBe(5); // 名前1・▲▼3・消す1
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
  it('電波で 転んだ（catch）＝保存できない 知らせ・倉庫を 読み直して 釦を 戻す', async () => {
    const db = kura(ROWS);
    const g = await hiraku(db);
    db.rejectNext = 1;
    const n = db.log.length;
    await osu(g, 'toll', 'genkin');
    expect(g.msg()).toBe('保存できませんでした。もう一度押してください');
    expect(db.log.slice(n).map((x) => x.m)).toEqual(['POST', 'GET']);
    expect(g.how('toll', 'genkin').disabled).toBe(false);
    expect(g.how('toll', 'atobarai').attrs['aria-pressed']).toBe('true');
  });
  it('保存 400＝釦が 戻り 倉庫の 値で 描き直す', async () => {
    const db = kura(ROWS);
    const g = await hiraku(db);
    db.postFail = 1;
    await osu(g, 'toll', 'genkin');
    expect(g.msg()).toBe('保存できませんでした。もう一度押してください');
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
    expect(g.msg()).toBe('保存できませんでした。開き直してください');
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

// ============================================================
// ★★K1 会社設定の 経費★★ 2027-01-01（司さん「使うってなんど いらんかったら消すんやけん」
//   「クレジット払いとかその場で現金払いとかの方が分かりやすかろが」「毎回説明うざい」）。期待値は 手で 書いた。
// ============================================================
const U = require('../../js/uriage-agg.js');
const GENKIN_JI = '前の月の現金も変わります。変えますか？';
const PARKING = '駐車場代は請求書で入れてください';
const TASENAI = '足せませんでした。もう一度押してください';
const HIKU = { deduct_toll: true, deduct_bridge: true, deduct_other: true };

async function tasu(g, na) {
  g.els.jippiNew.value = na;
  g.els.jippiAdd.onclick();
  await nagasu();
}
async function kesu(g, kind) {
  g.els.jippiBody
    .querySelectorAll('[data-keshi]')
    .find((x) => x.attrs['data-keshi'] === kind)
    .onclick();
  await nagasu();
}
// 入力の 画面の 欄（active!==false かつ 消していない 物・空なら 3つ）＋その 日に 入っている 額
function ran(db, e) {
  let l = db.rows.filter((k) => k.active !== false && !k.deleted_at);
  if (!l.length) l = DEF;
  return l
    .slice()
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((k) => [k.label, J.ima(e, k.kind_id)]);
}
const ikiteru = (g) => g.st().JIPPI.map((k) => k.label);

describe('K1-1「使う」は 無い・オフの 行も 普通に 出す', () => {
  const ROWS = [
    R('toll', '高速代', 10),
    R('k1', '洗車代', 20, { active: false }),
    R('bridge', '橋代', 30),
  ];
  it('チェックも「使う」の 字も 無い・オフの 行にも 消す が 在る', async () => {
    const g = await hiraku(kura(ROWS));
    const h = g.els.jippiBody.innerHTML;
    expect(h).not.toContain('使う');
    expect(h).not.toContain('checkbox');
    expect(ikiteru(g)).toEqual(['高速代', '洗車代', '橋代']);
    expect(g.els.jippiBody.querySelectorAll('[data-keshi]').length).toBe(3);
    expect(DASH).not.toMatch(/>使う</);
  });
  it('オフを 挟む ▼＝高速代は 洗車代の 下（10/20/30）・オフは オフの まま', async () => {
    const db = kura(ROWS);
    const g = await hiraku(db);
    g.els.jippiBody.querySelectorAll('[data-shita]')[0].onclick();
    await nagasu();
    expect(ikiteru(g)).toEqual(['洗車代', '高速代', '橋代']);
    expect(db.rows.map((r) => [r.kind_id, r.sort_order, r.active])).toEqual([
      ['toll', 20, true],
      ['k1', 10, false],
      ['bridge', 30, true],
    ]);
  });
  it('名前だけ 保存＝active と pay_how は 前の まま', async () => {
    const db = kura([R('k1', '洗車代', 10, { active: false, pay_how: 'genkin' })]);
    const g = await hiraku(db);
    const i = g.els.jippiBody.querySelectorAll('[data-f]')[0];
    i.value = '洗い代';
    i.onchange();
    await nagasu();
    expect(db.rows[0]).toMatchObject({ label: '洗い代', active: false, pay_how: 'genkin' });
    expect('pay_how' in db.posts()[0].body).toBe(false);
  });
});

describe('K1-2 足す（同じ 名前は 増やさない・元の 行を 戻す）', () => {
  it('消す→同名を 足す→1,000円の 日＝欄に 1,000・引くのは 1,000 だけ', async () => {
    const db = kura([R('toll', '高速代', 10), R('k1', 'ガソリン代', 20, { pay_how: 'genkin' })]);
    const e = { expenses: { k1: 1000 } };
    const g = await hiraku(db);
    await kesu(g, 'k1');
    expect(ran(db, e)).toEqual([['高速代', 0]]);
    await tasu(g, 'ガソリン代');
    expect(g.msg()).toBe('足しました');
    expect(g.els.jippiNew.value).toBe('');
    expect(db.rows.length).toBe(2);
    expect(ran(db, e)).toEqual([
      ['高速代', 0],
      ['ガソリン代', 1000],
    ]);
    // もう一度 1,000 と 打っても 引くのは 1,000
    const k = db.rows.find((r) => r.label === 'ガソリン代').kind_id;
    // （1つの 欄の 保存は その 欄だけを 送る＝倉庫の 1行は 前の 行に 重ねた 形 2027-01-02 T1）
    expect(U.deductOf({ expenses: { ...e.expenses, [k]: J.seisuu('1,000') } }, HIKU)).toBe(1000);
    const b = db.posts().pop().body;
    expect([b.kind_id, b.deleted_at, b.active, b.sort_order]).toEqual(['k1', null, true, 20]);
    expect('pay_how' in b).toBe(false);
    expect(db.rows[1].pay_how).toBe('genkin');
  });
  it('消した 同名が 何本も＝最後に 消した 物を 戻す・番号は 生きた 行の 末尾', async () => {
    const db = kura([
      R('k0', '洗車代', 50),
      R('k1', 'ガソリン代', 10, { deleted_at: '2026-10-01T00:00:00+00:00' }),
      R('k2', 'ガソリン代', 20, { deleted_at: '2026-12-01T00:00:00+00:00', active: false }),
      R('k3', 'ガソリン代', 2000000010, { deleted_at: '2026-11-01T00:00:00+00:00' }),
    ]);
    const g = await hiraku(db);
    await tasu(g, 'ガソリン代');
    expect(ikiteru(g)).toEqual(['洗車代', 'ガソリン代']);
    expect(db.rows[2]).toMatchObject({ deleted_at: null, active: true, sort_order: 60 });
    expect(db.rows[1].deleted_at).toBeTruthy();
    expect(db.rows[3].deleted_at).toBeTruthy();
  });
  it('生きた 行に 在る（前後の 空白・全角半角の 違い）＝足さず「もう在ります」', async () => {
    const db = kura([R('k1', 'ガソリン代A', 10)]);
    const g = await hiraku(db);
    for (const na of ['ガソリン代A', '　ガソリン代Ａ ', 'ｶﾞｿﾘﾝ代A']) {
      await tasu(g, na);
      expect(g.msg()).toBe('もう在ります');
    }
    expect(db.posts().length).toBe(0);
  });
  it('生きた 行が オフ＝active=true に 直して「入力に出しました」', async () => {
    const db = kura([R('toll', '高速代', 10), R('k1', '洗車代', 20, { active: false })]);
    const g = await hiraku(db);
    await tasu(g, '洗車代');
    expect(g.msg()).toBe('入力に出しました');
    expect(db.rows.length).toBe(2);
    expect(db.rows[1]).toMatchObject({ active: true, sort_order: 20, pay_how: 'atobarai' });
    expect(ran(db, {}).map((x) => x[0])).toEqual(['高速代', '洗車代']);
  });
  it('行の 無い 高速代を 足す＝決まった kind_id（前の 額と 繋がる）', async () => {
    const db = kura([R('k1', '洗車代', 10)]);
    const g = await hiraku(db);
    await tasu(g, '高速代');
    expect(db.posts().length).toBe(1);
    expect(db.posts()[0].prefer).toMatch(/resolution=ignore-duplicates/);
    expect(db.rows.map((r) => [r.kind_id, r.label, r.sort_order, r.pay_how])).toEqual([
      ['k1', '洗車代', 10, 'atobarai'],
      ['toll', '高速代', 20, 'atobarai'],
    ]);
    expect(ran(db, { toll_yen: 700 })).toEqual([
      ['洗車代', 0],
      ['高速代', 700],
    ]);
  });
  it('toll の 行が 別の 名前で 在る 時の「高速代」＝新しい kind_id（在る 行は 触らない）', async () => {
    const db = kura([R('toll', '高速料金', 10)]);
    const g = await hiraku(db);
    await tasu(g, '高速代');
    expect(ikiteru(g)).toEqual(['高速料金', '高速代']);
    expect(db.rows[1].kind_id).toMatch(/^k/);
  });
  it('押した 時に 読み直した 一覧で 判じる（他の 画面が 先に 足した）', async () => {
    const db = kura([R('toll', '高速代', 10)]);
    const g = await hiraku(db);
    db.rows.push(R('k9', '洗車代', 20));
    await tasu(g, '洗車代');
    expect(g.msg()).toBe('もう在ります');
    expect(ikiteru(g)).toEqual(['高速代', '洗車代']);
    expect(db.posts().length).toBe(0);
  });
  it('読めない＝足さず 知らせる・打った 字は 残る・釦は 戻る', async () => {
    const db = kura([R('toll', '高速代', 10)]);
    const g = await hiraku(db);
    db.getFail = 1;
    await tasu(g, '洗車代');
    expect(db.posts().length).toBe(0);
    expect(g.msg()).toBe('経費の名前を読めませんでした。開き直してください');
    expect(g.els.jippiNew.value).toBe('洗車代');
    expect(g.els.jippiAdd.disabled).toBe(false);
    expect(ikiteru(g)).toEqual(['高速代']);
  });
  it('足すの 2度押し＝1行（送る 間は 次を 受けない）', async () => {
    const db = kura([R('toll', '高速代', 10)]);
    const g = await hiraku(db);
    db.holdNext = 1;
    g.els.jippiNew.value = '洗車代';
    g.els.jippiAdd.onclick();
    g.els.jippiAdd.onclick();
    await nagasu();
    expect(g.els.jippiAdd.disabled).toBe(true);
    g.els.jippiAdd.onclick();
    await nagasu();
    db.held.shift()();
    await nagasu();
    expect(db.posts().length).toBe(1);
    expect(ikiteru(g)).toEqual(['高速代', '洗車代']);
    expect(g.els.jippiAdd.disabled).toBe(false);
  });
  it('同名を 2台 同時＝2行に なり得る。次に 読んだ 時 2行とも 見えて 消せる', async () => {
    const db = kura([R('toll', '高速代', 10)]);
    const g = await hiraku(db);
    db.beforePost = (d) => d.rows.push(R('kz', '洗車代', 20));
    await tasu(g, '洗車代');
    expect(ikiteru(g)).toEqual(['高速代', '洗車代', '洗車代']);
    await kesu(g, 'kz');
    expect(ikiteru(g)).toEqual(['高速代', '洗車代']);
  });
  it('決まった kind_id を 2台 同時＝別の 端末の 行を 上書きしない', async () => {
    const db = kura([R('k1', '洗車代', 10)]);
    const g = await hiraku(db);
    db.beforePost = (d) => d.rows.push(R('toll', '高速代', 20, { pay_how: 'genkin' }));
    await tasu(g, '高速代');
    expect(db.rows.length).toBe(2);
    expect(db.rows[1].pay_how).toBe('genkin');
    expect(g.msg()).toBe('足しました');
  });
  it('決まった kind_id が 他の 画面で 別の 名前に なっていた＝「足しました」と 言わない', async () => {
    const db = kura([R('k1', '洗車代', 10)]);
    const g = await hiraku(db);
    db.beforePost = (d) => d.rows.push(R('toll', '高速料金', 20));
    await tasu(g, '高速代');
    expect(g.msg()).toBe(TASENAI);
    expect(ikiteru(g)).toEqual(['洗車代', '高速料金']);
  });
  it.each(['postFail', 'rejectNext'])(
    '断られた・電波で 切れた（%s）＝足せない 知らせ・読み直す・釦は 戻る',
    async (k) => {
      const db = kura([R('toll', '高速代', 10)]);
      const g = await hiraku(db);
      db[k] = 1;
      const n = db.log.length;
      await tasu(g, '洗車代');
      expect(g.msg()).toBe(TASENAI);
      expect(db.log.slice(n).map((x) => x.m)).toEqual(['GET', 'POST', 'GET']);
      expect(g.els.jippiNew.value).toBe('洗車代');
      expect(g.els.jippiAdd.disabled).toBe(false);
    }
  );
  it('名前が 空＝送らない・読まない', async () => {
    const db = kura([]);
    const g = await hiraku(db);
    const n = db.log.length;
    await tasu(g, '　 ');
    expect(g.msg()).toBe('名前を入れてください');
    expect(db.log.length).toBe(n);
  });
});

describe('K1-3 行0の 会社で 足す＝高速代・橋代・その他が 消えない', () => {
  const RETSU = [
    'active',
    'company_id',
    'deleted_at',
    'kind_id',
    'label',
    'pay_how',
    'sort_order',
    'updated_at',
  ];
  it('「ガソリン代」＝入力に 4つ・1回の POST・全行 同じ 列・クレジット払い', async () => {
    const db = kura([]);
    const g = await hiraku(db);
    await tasu(g, 'ガソリン代');
    const p = db.posts();
    expect(p.length).toBe(1);
    expect(p[0].p).toBe('/dk_expense_kinds?on_conflict=company_id,kind_id');
    expect(p[0].prefer).toMatch(/resolution=ignore-duplicates/);
    expect(p[0].body.length).toBe(4);
    p[0].body.forEach((x) => expect(Object.keys(x).sort()).toEqual(RETSU));
    expect(p[0].body.map((x) => [x.label, x.sort_order, x.active, x.pay_how])).toEqual([
      ['高速代', 10, true, 'atobarai'],
      ['橋代', 20, true, 'atobarai'],
      ['その他', 30, true, 'atobarai'],
      ['ガソリン代', 40, true, 'atobarai'],
    ]);
    expect(p[0].body.slice(0, 3).map((x) => x.kind_id)).toEqual(['toll', 'bridge', 'other']);
    expect(ran(db, {}).map((x) => x[0])).toEqual(['高速代', '橋代', 'その他', 'ガソリン代']);
    expect(g.msg()).toBe('足しました');
  });
  it('「高速代」＝3つだけ', async () => {
    const db = kura([]);
    const g = await hiraku(db);
    await tasu(g, '高速代');
    expect(db.posts().length).toBe(1);
    expect(db.rows.map((r) => r.kind_id)).toEqual(['toll', 'bridge', 'other']);
    expect(ran(db, {}).map((x) => x[0])).toEqual(['高速代', '橋代', 'その他']);
  });
});

describe('K1-4 消す前に 確かめる', () => {
  it('やめる＝通信 0本・行は 残る／消す＝1本', async () => {
    const db = kura([R('k1', '洗車代', 10)]);
    const g = await hiraku(db);
    const n = db.log.length;
    g.kotae.hai = false;
    await kesu(g, 'k1');
    expect(g.kakunin).toEqual(['洗車代を消しますか？今までの金額は残り、売上から引かれたままです']);
    expect(db.log.length).toBe(n);
    expect(ikiteru(g)).toEqual(['洗車代']);
    g.kotae.hai = true;
    await kesu(g, 'k1');
    expect(db.posts().length).toBe(1);
    expect(ikiteru(g)).toEqual([]);
  });
});

describe('K1-5 駐車場代は 経費に 足せない', () => {
  it.each(['駐車場代', '駐車料金', 'パーキング代', 'ﾊﾟｰｷﾝｸﾞ', '月極駐車'])(
    '%s＝足せない・通信 0本',
    async (na) => {
      const db = kura([R('toll', '高速代', 10)]);
      const g = await hiraku(db);
      const n = db.log.length;
      await tasu(g, na);
      expect(g.msg()).toBe(PARKING);
      expect(db.log.length).toBe(n);
    }
  );
  it('名前の 変更でも 出来ない＝通信 0本・欄は 元の 名前に 戻る', async () => {
    const db = kura([R('toll', '高速代', 10)]);
    const g = await hiraku(db);
    const n = db.log.length;
    const i = g.els.jippiBody.querySelectorAll('[data-f]')[0];
    i.value = '駐車場代';
    i.onchange();
    await nagasu();
    expect(g.msg()).toBe(PARKING);
    expect(db.log.length).toBe(n);
    expect(g.els.jippiBody.querySelectorAll('[data-f]')[0]).not.toBe(i);
    expect(g.els.jippiBody.querySelectorAll('[data-f]')[0].attrs.value).toBe('高速代');
  });
  it('既に 在る 行は 今の まま 出す・▲▼も 消す も 動く', async () => {
    const db = kura([R('toll', '高速代', 10), R('k1', '駐車場代', 20)]);
    const g = await hiraku(db);
    expect(ikiteru(g)).toEqual(['高速代', '駐車場代']);
    g.els.jippiBody.querySelectorAll('[data-ue]')[1].onclick();
    await nagasu();
    expect(ikiteru(g)).toEqual(['駐車場代', '高速代']);
    await kesu(g, 'k1');
    expect(ikiteru(g)).toEqual(['高速代']);
  });
});

describe('K1-6 払い方の 釦', () => {
  it('字は「その場で現金払い」「クレジット払い」・値は genkin／atobarai', async () => {
    const g = await hiraku(kura([R('toll', '高速代', 10)]));
    const h = g.els.jippiBody.innerHTML;
    expect(h).toMatch(/data-how="genkin"[^>]*>その場で現金払い<\/button>/);
    expect(h).toMatch(/data-how="atobarai"[^>]*>クレジット払い<\/button>/);
    expect(h).not.toContain('後払い');
  });
  it('違う 値＝確かめる・やめる＝通信 0本／同じ 値＝何も しない（確かめも 無し）', async () => {
    const db = kura([R('toll', '高速代', 10)]);
    const g = await hiraku(db);
    const n = db.log.length;
    await osu(g, 'toll', 'atobarai');
    expect(g.kakunin).toEqual([]);
    g.kotae.hai = false;
    await osu(g, 'toll', 'genkin');
    expect(g.kakunin).toEqual([GENKIN_JI]);
    expect(db.log.length).toBe(n);
    expect(g.how('toll', 'atobarai').attrs['aria-pressed']).toBe('true');
    g.kotae.hai = true;
    await osu(g, 'toll', 'genkin');
    expect(db.posts().length).toBe(1);
    expect(db.rows[0].pay_how).toBe('genkin');
  });
  it('行0の 会社の 仮の 行でも 確かめる・やめる＝通信 0本', async () => {
    const db = kura([]);
    const g = await hiraku(db);
    const n = db.log.length;
    g.kotae.hai = false;
    await osu(g, 'bridge', 'genkin');
    expect(g.kakunin).toEqual([GENKIN_JI]);
    expect(db.log.length).toBe(n);
  });
});

describe('K1-7「消した経費」の 箱', () => {
  const KESHI = { deleted_at: '2026-12-01T00:00:00+00:00' };
  it('クレジット払いの 消した 行だけ＝箱を 出さない', async () => {
    const g = await hiraku(kura([R('k1', '洗車代', 10), R('toll', '高速代', 20, KESHI)]));
    expect(g.els.jippiKeshi.style.display).toBe('none');
    expect(g.els.jippiKeshiBody.innerHTML).toBe('');
  });
  it('消した genkin の 行＝箱に 出る（その 行だけ）', async () => {
    const g = await hiraku(
      kura([
        R('toll', '高速代', 20, KESHI),
        R('bridge', '橋代', 30, { ...KESHI, pay_how: 'genkin' }),
      ])
    );
    const h = g.els.jippiKeshiBody.innerHTML;
    expect(g.els.jippiKeshi.style.display).toBe('');
    expect(h).toContain('橋代');
    expect(h).not.toContain('高速代');
    expect(h).not.toContain('その他');
  });
  it('払い方 null の 消した 行＝箱に 出る・「払い方を読めません」', async () => {
    const g = await hiraku(kura([R('toll', '高速代', 20, { ...KESHI, pay_how: null })]));
    const h = g.els.jippiKeshiBody.innerHTML;
    expect(g.els.jippiKeshi.style.display).toBe('');
    expect(h).toContain('高速代');
    expect(h).toContain('払い方を読めません');
  });
  const modosu = (g) => g.els.jippiKeshiBody.nodes.filter((x) => 'data-modosu' in x.attrs);
  it('［戻す］＝元の 行が 一番 下に 戻る（「足す」で 同じ 名前を 入れた 時と 同じ 物を 送る・払い方は 送らない）', async () => {
    const db = kura([
      R('k1', '洗車代', 40),
      R('k2', '代車代', 20, { ...KESHI, pay_how: 'genkin' }),
    ]);
    const g = await hiraku(db);
    expect(modosu(g).map((x) => x.attrs['data-modosu'])).toEqual(['k2']);
    modosu(g)[0].onclick();
    await nagasu();
    expect(db.posts().length).toBe(1);
    expect(db.posts()[0].body).toMatchObject({
      kind_id: 'k2',
      label: '代車代',
      deleted_at: null,
      active: true,
      sort_order: 50,
    });
    expect(db.posts()[0].body).not.toHaveProperty('pay_how');
    expect(db.rows.find((x) => x.kind_id === 'k2').pay_how).toBe('genkin');
    expect(g.st().JIPPI.map((k) => k.kind_id)).toEqual(['k1', 'k2']);
    expect(g.els.jippiKeshi.style.display).toBe('none');
    expect(g.msg()).toBe('戻しました');
    expect(g.st().TSUKURU).toBe(false);
  });
  it('［戻す］同じ 名前が もう 在る・読めない・書けない ⇒ 戻さず 字で 言う／駐車場代には 釦が 無い', async () => {
    const K2 = R('k2', '洗車代', 20, { ...KESHI, pay_how: 'genkin' });
    const db = kura([R('k1', '洗車代', 10), K2]);
    const g = await hiraku(db);
    modosu(g)[0].onclick();
    await nagasu();
    expect(g.msg()).toBe('同じ名前の経費が在ります');
    expect(db.posts().length).toBe(0);
    const db2 = kura([{ ...K2 }]);
    const g2 = await hiraku(db2);
    db2.getFail = 1;
    modosu(g2)[0].onclick();
    await nagasu();
    expect(g2.msg()).toBe('経費の名前を読めませんでした。開き直してください');
    expect(db2.posts().length).toBe(0);
    db2.postFail = 1;
    modosu(g2)[0].onclick();
    await nagasu();
    expect(g2.msg()).toContain('保存できませんでした');
    expect(g2.st().JIPPI).toEqual([]);
    const g3 = await hiraku(kura([R('k9', '駐車場代', 10, { ...KESHI, pay_how: 'genkin' })]));
    expect(g3.els.jippiKeshiBody.innerHTML).toContain('駐車場代');
    expect(modosu(g3).length).toBe(0);
  });
});

describe('K1-8 会社を 選ぶ 画面', () => {
  require('../../js/dk-session.js');
  const S = globalThis.DKSession;
  const C1 = { company_id: 'c1', name: '甲' };
  const C2 = { company_id: 'c2', name: '乙' };
  it('0社＝登録・1社（登録直後）＝そのまま・2社で 覚え 無し＝選ぶ（1社目を 黙って 出さない）', () => {
    expect(S.pickCompany([], null).mode).toBe('none');
    expect(S.pickCompany([C1], null)).toMatchObject({ mode: 'one', company: C1 });
    expect(S.pickCompany([C1, C2], null)).toMatchObject({ mode: 'choose', company: null });
  });
  it('2社＝「会社を選ぶ」と 会社の 名前の 釦・押した 会社を 出す', () => {
    const i = DASH.indexOf('        function renderCompanyChooser(list) {');
    const src = DASH.slice(i, DASH.indexOf('\n        }\n', i) + 11);
    const el = { ko: [], appendChild: (x) => el.ko.push(x) };
    const rec = [];
    const f = new Function(
      '$',
      'show',
      'document',
      'DKSession',
      'renderDashboard',
      'var COMPANY = null;' +
        src +
        '\nreturn { f: renderCompanyChooser, co: function () { return COMPANY; } };'
    )(
      () => el,
      () => {},
      { createElement: (t) => ({ tag: t }) },
      { rememberCompany: (id) => rec.push(id) },
      () => rec.push('draw')
    );
    f.f([C1, C2]);
    expect(el.ko.map((x) => [x.tag, x.textContent])).toEqual([
      ['div', '会社を選ぶ'],
      ['button', '甲'],
      ['button', '乙'],
    ]);
    expect(f.co()).toBe(null);
    el.ko[2].onclick();
    expect(rec).toEqual(['c2', 'draw']);
  });
});

describe('K1-10 説明の 字を 消した・言葉を 直した', () => {
  // 覚書（コメント）は 見ない
  const MIRU = DASH.replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
  it.each([
    'この市名は落として',
    'この日で 締めます',
    '車ごとの URL／QR を',
    '払い方を 変えると',
    '売上から 引く 物の 名前',
    '戻す 道は 無い',
    'どの会社を出しますか',
    '地元の市',
    '使用台数',
    '<h2>端末',
    '末日（既定）',
    '実費',
    '会社が後払い',
    '消した種類',
    'ご利用が停止',
    '書けた 行が',
  ])('「%s」が 画面の 字に 無い', (ji) => {
    expect(MIRU).not.toContain(ji);
  });
  it.each([
    '<h2>会社のある市</h2>',
    '車の台数',
    '<h2>車のスマホ</h2>',
    '<h2>経費</h2>',
    '消した経費',
    '今は使えません。ダイコメにご連絡ください',
    'まだ車のスマホはありません',
    '消した車（「車」の画面で戻せます）',
    'を外しますか？この車のスマホから記録が届かなくなります（今までの記録は残ります）',
    '会社の締め日を読めませんでした。開き直してください',
    '保存できていません。直してから、もう一度押してください',
    '他の画面で消されています。開き直してください',
    '他の画面で名前が変わりました。もう一度押してください',
    '名前を空にはできません',
  ])('「%s」が 在る', (ji) => {
    expect(MIRU).toContain(ji);
  });
  it('新しい車のURL の 欄と 行き先違いの 赤い 知らせは 残る（次の 件）', () => {
    expect(MIRU).toContain('<h2>新しい車のURL</h2>');
    expect(MIRU).toContain('QRを出せません');
  });
});
