'use strict';
// ============================================================
// 自分の車の率 J2（率を入れる箱）2027-01-02
//   本物の字（js/kyuryo.js）から 箱・止め（matsu）・読み直し・計算し直し・見本の控え・「保存する」を切り出し、
//   偽の倉庫（同じ日は unique で 409）と小さい偽の画面で押す。計算の部品は本物。期待値は全部手で計算した数。
//   見えるか・見切れ・タブの行き来は tests/e2e/jibun-ritsu-hako.spec.js
//   わざと壊して赤を見た（2027-01-02）：matsu・読みの番号・見本の控えの消し・箱だけの描き直し・空の率の断り・赤い字を消す・
//     読めない時の断り ほか 33個を1つずつ外す ⇒ 全部赤
// ============================================================
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const acorn = require('acorn');

const ROOT = path.resolve(__dirname, '..', '..');
const yomu = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const KY = yomu('js/kyuryo.js');
const BODY = acorn.parse(KY, { ecmaVersion: 'latest' }).body[0].expression.callee.body.body;
const KIRU = [
  ...['esc', 'num', 'showErr', 'saveErr', 'KEISAN_NG_JI', 'KEISAN_NG', 'kaishaDake'],
  ...['JIBUN_NO', 'JIBUN_YOMI', 'jibunRitsuYomu', 'jibunFuruiTome', 'recalc', 'uriageDameBun'],
  ...['kyuDameBunHoka', 'kyuDameBun', 'TPL_ZAIRYO', 'tplZairyo', 'rirekiKaku', 'yakuRirekiAtai'],
  ...['EMP_MATSU', 'EMP_MATSU_MS', 'EMP_OSOI_ATAMA', 'EMP_HOZONCHU', 'empTomeBun', 'empTomeNoJi'],
  ...['empMeisaiNuriNaoshi', 'matsu', 'empMatsuHajime', 'renderJibun', 'KARA_KAKUNIN'],
];
// 箱の節は丸ごと（var・関数・欄の onchange）
function kiridashi() {
  const nodes = [];
  const na = (s) =>
    s.type === 'FunctionDeclaration'
      ? s.id.name
      : s.type === 'VariableDeclaration'
        ? s.declarations[0].id.name
        : '';
  KIRU.forEach((n) => {
    const s = BODY.find((x) => na(x) === n);
    if (!s) throw new Error('js/kyuryo.js に ' + n + ' が無い');
    nodes.push(s);
  });
  BODY.forEach((s) => {
    if (/^(jibun|JIBUN_)/.test(na(s)) && !nodes.includes(s)) nodes.push(s);
    if (/^\$\('(poolMode|ownerDev|btnSaveSet)'\)\.on/.test(KY.slice(s.start, s.end))) nodes.push(s);
  });
  return nodes
    .sort((a, b) => a.start - b.start)
    .map((s) => KY.slice(s.start, s.end))
    .join('\n');
}
const KODO = kiridashi();

const CO = 'c1';
const OWN = 'own';
const HI = '2026-10-03';
const T = 'dk_jibun_ritsu_rireki';
const J_RITSU = '自分の車で走った日の率が入っていません。給料の設定で入れてください';
const J_HANI = '率を 0〜100 で入れてください';
const J_YOMENAI = '読めませんでした。開き直してください';
const J_ONAJI = '同じ日の率が在ります';
const J_KAWARU = 'この日から後の給料が全部変わります';
const gyou = (rireki_id, from_date, value) => ({ rireki_id, company_id: CO, from_date, value });
const R50 = () => gyou('a', '2000-01-01', 0.5);

// 偽の倉庫。kaki＝書きの控え／matte＝次の返事を待たせる関数／dame＝次の書きの返事の形
function souko(rows) {
  const K = { rows: rows || [], kaki: [], yomiDame: false, kakiDame: null, yomiMatte: [], n: 0 };
  const res = (status, b) => ({
    ok: status < 400,
    status,
    json: async () => JSON.parse(JSON.stringify(b)),
    text: async () => JSON.stringify(b),
  });
  K.yomi = async () => {
    const ima = JSON.parse(JSON.stringify(K.rows)); // 読んだ時の中身
    const m = K.yomiMatte.shift();
    if (m) await m;
    return K.yomiDame ? null : ima;
  };
  K.rest = async (_s, p, o) => {
    if (p.startsWith('dk_payroll_settings')) return res(200, o && o.method ? [{}] : []);
    const how = (o && o.method) || 'GET';
    K.kaki.push(how + ' ' + p + (o.body ? ' ' + o.body : ''));
    const d = K.kakiDame;
    if (d === 'net') throw new Error('net');
    if (d === '500') return res(500, { message: 'boom' });
    if (d && d.then) await d;
    const id = (/rireki_id=eq\.(\w+)/.exec(p) || [])[1];
    if (how === 'POST') {
      const b = JSON.parse(o.body);
      if (K.rows.some((x) => x.from_date === b.from_date)) return res(409, { code: '23505' });
      const g = { rireki_id: 'n' + ++K.n, ...b };
      K.rows.push(g);
      if (d === 'kaitaato') throw new Error('net'); // 書けた後に返事が切れた
      return res(201, [g]);
    }
    const hit = K.rows.filter((x) => x.rireki_id === id);
    if (how === 'PATCH') hit.forEach((x) => Object.assign(x, JSON.parse(o.body)));
    if (how === 'DELETE') K.rows = K.rows.filter((x) => x.rireki_id !== id);
    return res(200, hit);
  };
  return K;
}

// 偽の画面：箱の innerHTML から input と button だけ拾う
function hako() {
  const b = { style: {}, html: '', l: [], kai: 0 };
  Object.defineProperty(b, 'innerHTML', {
    get: () => b.html,
    set(h) {
      b.html = h;
      b.kai++;
      b.l = [...h.matchAll(/<(input|button)\b([^>]*)>/g)].map((m) => {
        const at = {};
        [...m[2].matchAll(/([\w-]+)(?:="([^"]*)")?/g)].forEach((a) => (at[a[1]] = a[2] || ''));
        return {
          at,
          tag: m[1],
          value: at.value || '',
          disabled: 'disabled' in at,
          getAttribute: (k) => (k in at ? at[k] : null),
        };
      });
    },
  });
  b.querySelectorAll = (sel) => b.l.filter((e) => sel.slice(1, -1) in e.at);
  return b;
}

// 1つの画面。K＝倉庫（2つの画面で同じ物を使える）
async function gamen(K, o) {
  const x = o || {};
  const el = {
    err: { textContent: '', style: {} },
    jibunHako: hako(),
    poolMode: { value: 'per_car' },
    ownerDev: { value: OWN },
    resPool: { value: '10' },
    resOwner: { value: '5' },
    resFirst: { checked: false },
    showCarSales: { checked: true },
    btnSaveSet: {},
  };
  const c = vm.createContext({
    console: { warn() {}, log() {}, error() {} },
    setTimeout,
    clearTimeout,
    Promise,
    KAKUNIN: [],
    KAZU: { renderSet: 0, upsert: [], loadPeriod: 0, flash: [] },
  });
  ['js/car-name.js', 'js/uriage-agg.js', 'js/daiko-payroll.js', 'js/payroll-period.js'].forEach(
    (f) => vm.runInContext(yomu(f), c)
  );
  vm.runInContext(yomu('js/payroll-daily.js'), c);
  const st = {
    company_id: CO,
    pool_mode: 'per_car',
    owner_device_id: OWN,
    deduct_reserve_before_rate: false,
    reserve_pool_rate: 0.1,
    reserve_owner_rate: 0.05,
    roles: { '2種': { rate: 0.35, floor: 0 } },
    pay_extra: null,
    ...x.st,
  };
  c.DOC = el;
  c.ST = st;
  c.HITO = [{ employee_id: 'e1', name: '甲', role: '2種', pay_rate: null, pay_floor: null }];
  c.HITO[0].pay_rate = x.honninRitsu === undefined ? null : x.honninRitsu;
  // 売上 30,000円・5時間・乗ったのは甲だけ ⇒ 率 50% なら 15,000円
  c.TE = [{ work_date: HI, device_id: OWN, sales_yen: 30000, hours: 5 }];
  c.NORI = [{ work_date: HI, device_id: OWN, employee_id: 'e1', hours: 5 }];
  c.DKSession = {
    newLoadState: () => ({ tried: 0, failed: 0 }),
    loadFailed: (s) => s.failed > 0,
    rest: K.rest,
    softList(_s, p, s) {
      s.tried++;
      const t = p.split('?')[0];
      if (t === 'dk_manual_days') return Promise.resolve(c.TE);
      if (t === 'dk_work_hours') return Promise.resolve(c.NORI);
      if (t !== T) return Promise.resolve([]);
      return K.yomi().then((r) => {
        if (r) return r;
        s.failed++;
        return [];
      });
    },
  };
  vm.runInContext(
    `var window = { confirm(t) { KAKUNIN.push(t); return window.hai; }, hai: true, DaikoPayroll, __EMP_MATSU_MS: 40 };
     var $ = (id) => DOC[id];
     var SESS = {}, COMPANY = { company_id: '${CO}' }, HONNIN = false, TAB = 'set', YM = {}, LP_NO = 1;
     var SET = ST, CTX, REP, _CAR_NAMES, PERIOD = { dates: ['${HI}'] }, YAKU_MOTO = {}, YAKU_YOMI = [], SHIME_SAWATTA = false;
     var RAW = { shifts: [], edits: [], labels: [], employees: HITO, workHours: NORI, manualDays: TE, adjustments: [],
       payrollSettings: ST, rireki: [], yakuRireki: [], shimeRireki: [], jibunRitsu: null };
     var YOMENAI = false;
     function yakuRirekiNoIma() { return RAW.yakuRireki; } function yakuKimariYomenai() { return YOMENAI; }
     function render() {} function renderSet() { KAZU.renderSet++; }
     function tplHani() { return { kara: '2026-10-01', made: '2026-10-31' }; } function tplYmd() { return ''; }
     function hiHiGawariTomeru() { return false; } function shimeHi() { return ''; }
     function shimeKataYomu() { return { kata: null }; } function karaOnaji() { return true; }
     function hokaYomu() { return null; } function yakuMap() { return {}; } function tokiMs() { return 0; }
     function shimeAkiMon() { return Promise.resolve(''); } function loadPeriod() { KAZU.loadPeriod++; }
     function flash(id, t) { KAZU.flash.push(t); }
     function upsert(t, k, b) { KAZU.upsert.push(b); return Promise.resolve({ ok: true }); }
     ` + KODO,
    c
  );
  await c.jibunRitsuYomu();
  c.recalc();
  c.renderJibun();
  c.el = el;
  c.hako = el.jibunHako;
  // 画面に出ている行（［直す］で開いた行は 率の字が欄になる）
  c.gyouJi = () =>
    [...c.hako.html.matchAll(/<div class="rireki-r"><span>([^<]*)<\/span>/g)].map((m) => m[1]);
  c.utsu = (sel, v) => {
    const i = c.hako.querySelectorAll(sel)[0];
    i.value = v;
    i.oninput();
  };
  c.osu = (sel) => {
    const b = c.hako.querySelectorAll(sel)[0];
    return b && !b.disabled ? b.onclick() : undefined;
  };
  c.gaku = () => c.REP.employees[0].totalPay;
  c.tasu = (ritsu, hi) => {
    c.utsu('[data-jr-ritsu]', ritsu);
    if (hi !== undefined) c.utsu('[data-jr-hi]', hi);
    return c.osu('[data-jr-tasu]');
  };
  c.naosu = (id, ritsu) => {
    c.osu('[data-jr-naosu]');
    const b = c.hako.querySelectorAll('[data-jr-kaku]')[0];
    if (!b || b.getAttribute('data-jr-kaku') !== id) throw new Error('開いた行が違う');
    c.utsu('[data-jr-v]', ritsu);
    return c.osu('[data-jr-kaku]');
  };
  return c;
}
const matsuOki = () => {
  let ok;
  const p = new Promise((r) => (ok = r));
  return { p, ok };
};
const sukoshi = (ms) => new Promise((r) => setTimeout(r, ms || 5));
const err = (g) => g.el.err.textContent;

describe('足す', () => {
  it('0行：日を出さず 2000-01-01 で足す・止めの赤い字が消えて額が出る', async () => {
    const K = souko();
    const g = await gamen(K);
    expect(err(g)).toBe(J_RITSU);
    expect(g.hako.querySelectorAll('[data-jr-hi]').length).toBe(0);
    await g.tasu('50');
    expect(K.kaki).toEqual([
      'POST ' + T + ' {"company_id":"c1","from_date":"2000-01-01","value":0.5}',
    ]);
    expect([err(g), g.gaku(), g.gyouJi()]).toEqual(['', 15000, ['最初から 50％']]);
    expect(g.kyuDameBun(g.CTX)).toBe('');
    expect(g.hako.querySelectorAll('[data-jr-hi]').length).toBe(1);
    expect(g.hako.querySelectorAll('[data-jr-ritsu]')[0].value).toBe('');
  });
  it('2行目は日付から・日付順に並ぶ・変わる日の当日から新しい率', async () => {
    const K = souko([gyou('b', '2026-12-01', 0.7), R50()]);
    const g = await gamen(K);
    await g.tasu('60', HI);
    expect(g.gyouJi()).toEqual(['最初から 50％', '2026-10-03 から 60％', '2026-12-01 から 70％']);
    expect(g.gaku()).toBe(18000);
  });
  it('33.33 → 0.3333・0 → 0・100 → 1・28.5 → 0.285・8.29 → 0.0829', async () => {
    for (const [uchi, v, na, yen] of [
      ['33.33', 0.3333, '33.33', 9999],
      ['0', 0, '0', 0],
      ['100', 1, '100', 30000],
      ['28.5', 0.285, '28.5', 8550],
      ['8.29', 0.0829, '8.29', 2487],
    ]) {
      const K = souko();
      const g = await gamen(K);
      await g.tasu(uchi);
      expect(K.rows.map((x) => x.value)).toEqual([v]);
      expect([err(g), g.gyouJi()]).toEqual(['', ['最初から ' + na + '％']]);
      expect(g.gaku()).toBeCloseTo(yen, 6);
    }
  });
  it('空・空白・字・0〜100の外・小数3桁以上 ⇒ 足すも直すも 書く呼び0回・行は前のまま', async () => {
    for (const v of ['', ' ', 'abc', '５０', '101', '100.01', '-1', '33.333', '5e1', '0x10']) {
      const K = souko([R50()]);
      const g = await gamen(K);
      await g.tasu(v, '2026-11-01');
      expect(err(g), v).toBe(J_HANI);
      g.showErr('');
      await g.naosu('a', v);
      expect([err(g), K.kaki, K.rows, g.KAKUNIN], v).toEqual([J_HANI, [], [R50()], []]);
      const z = await gamen(souko());
      await z.tasu(v);
      expect(err(z), v).toBe(J_HANI);
    }
  });
  it('日が空・2000-01-01 以前 ⇒ 断る', async () => {
    const K = souko([R50()]);
    const g = await gamen(K);
    for (const [hi, ji] of [
      ['', '日付を入れてください'],
      ['2000-01-01', '2000-01-01 より後の日付を入れてください'],
      ['1999-12-31', '2000-01-01 より後の日付を入れてください'],
    ]) {
      await g.tasu('60', hi);
      expect([err(g), K.kaki]).toEqual([ji, []]);
    }
    await g.tasu('60', '2000-01-02');
    expect(K.rows.length).toBe(2);
  });
  it('2画面で最初を足す・同じ日を足す ⇒ 1行だけ・前の率は不変・読み直して訳が残る', async () => {
    const K = souko();
    const a = await gamen(K);
    const b = await gamen(K);
    await a.tasu('50');
    await b.tasu('60');
    expect(K.rows.map((x) => [x.from_date, x.value])).toEqual([['2000-01-01', 0.5]]);
    expect([err(b), b.gyouJi(), b.gaku()]).toEqual([J_ONAJI, ['最初から 50％'], 15000]);
    await a.tasu('70', '2026-11-01');
    await b.tasu('80', '2026-11-01');
    expect(K.rows.map((x) => x.value)).toEqual([0.5, 0.7]);
    expect([err(b), b.gyouJi()]).toEqual([J_ONAJI, ['最初から 50％', '2026-11-01 から 70％']]);
  });
});

describe('直す・消す', () => {
  it('29% を［直す］⇒ 欄は 29・確かめてから・そのまま確定できる（率だけ送る）', async () => {
    const K = souko([gyou('a', '2000-01-01', 0.29)]);
    const g = await gamen(K);
    g.osu('[data-jr-naosu]');
    expect(g.hako.querySelectorAll('[data-jr-v]')[0].value).toBe('29');
    g.window.hai = false;
    await g.osu('[data-jr-kaku]');
    expect([g.KAKUNIN, K.kaki]).toEqual([[J_KAWARU], []]);
    g.window.hai = true;
    await g.osu('[data-jr-kaku]');
    expect(K.kaki).toEqual(['PATCH ' + T + '?rireki_id=eq.a {"value":0.29}']);
    expect(g.gyouJi()).toEqual(['最初から 29％']);
    expect(g.gaku()).toBeCloseTo(8700, 6);
  });
  it('直した率で計算し直す・もう1度［直す］を押すと閉じる', async () => {
    const g = await gamen(souko([R50()]));
    await g.naosu('a', '40');
    expect([g.gaku(), g.gyouJi()]).toEqual([12000, ['最初から 40％']]);
    g.osu('[data-jr-naosu]');
    g.osu('[data-jr-naosu]');
    expect(g.gyouJi()).toEqual(['最初から 40％']);
  });
  it('最初の行は消せない・ほかは確かめてから消す', async () => {
    const K = souko([R50(), gyou('b', '2026-10-01', 0.6)]);
    const g = await gamen(K);
    expect(g.hako.querySelectorAll('[data-jr-kesu]').map((b) => b.at['data-jr-kesu'])).toEqual([
      'b',
    ]);
    await g.jibunKesu('a');
    g.window.hai = false;
    await g.osu('[data-jr-kesu]');
    expect(K.kaki).toEqual([]);
    g.window.hai = true;
    await g.osu('[data-jr-kesu]');
    expect(g.KAKUNIN[0]).toBe('2026-10-01 から 60％ を消します。' + J_KAWARU);
    expect(K.kaki).toEqual(['DELETE ' + T + '?rireki_id=eq.b']);
    expect([g.gaku(), g.gyouJi()]).toEqual([15000, ['最初から 50％']]);
  });
  it('ほかの画面が先に消した行 ⇒ 書けた行が無い訳が残り、行も消える', async () => {
    const K = souko([R50(), gyou('b', '2026-10-01', 0.6)]);
    const g = await gamen(K);
    K.rows.pop();
    await g.osu('[data-jr-kesu]');
    expect([err(g), g.gyouJi()]).toEqual([
      '率を消せませんでした。（書けた行がありません。開き直してください）',
      ['最初から 50％'],
    ]);
  });
});

describe('読めない・失敗・返事が来ない', () => {
  it('読めない（失敗・壊れた行）⇒ 足す・直す・消すを全部断る・0件と扱わない', async () => {
    const K = souko([R50(), gyou('b', '2026-10-01', 0.6)]);
    const g = await gamen(K);
    for (const dame of [
      null,
      undefined,
      [{ rireki_id: 'a', from_date: '2000-01-01', value: '' }],
    ]) {
      g.RAW.jibunRitsu = [R50(), gyou('b', '2026-10-01', 0.6)];
      g.renderJibun();
      g.showErr('');
      g.RAW.jibunRitsu = dame; // 釦が出ている時に読めなくなった
      for (const f of [
        () => g.tasu('60', '2026-11-01'),
        () => g.jibunNaosu('a'),
        () => g.osu('[data-jr-naosu]'),
        () => g.osu('[data-jr-kesu]'),
      ]) {
        g.showErr('');
        await f();
        expect([err(g), K.kaki, g.KAKUNIN]).toEqual([J_YOMENAI, [], []]);
      }
      g.renderJibun();
      expect(g.hako.html).toContain('<div class="rolewarn">' + J_YOMENAI + '</div>');
      expect(g.hako.querySelectorAll('[data-jr-hi]').length).toBe(1);
    }
    K.yomiDame = true;
    await g.jibunRitsuYomu();
    expect(g.RAW.jibunRitsu).toBe(null);
  });
  it('給料の設定が読めない ⇒ 書かない', async () => {
    const K = souko([R50()]);
    const g = await gamen(K);
    g.YOMENAI = true;
    await g.tasu('60', '2026-11-01');
    expect([err(g), K.kaki]).toEqual([
      '給料の 設定を 読めませんでした（開き直してください）。',
      [],
    ]);
  });
  it('足すのに失敗（500）⇒ 止めの字より後に失敗の字が残る・打った率も残る', async () => {
    const K = souko();
    const g = await gamen(K);
    K.kakiDame = '500';
    await g.tasu('50');
    await sukoshi();
    expect(err(g)).toBe('率を入れられませんでした。 [500] boom');
    expect(g.kyuDameBun(g.CTX)).toBe(J_RITSU);
    expect(g.hako.querySelectorAll('[data-jr-ritsu]')[0].value).toBe('50');
  });
  it('書けた後に通信が切れた ⇒ 読み直しで正しい行と額・訳が残る', async () => {
    const K = souko();
    const g = await gamen(K);
    K.kakiDame = 'kaitaato';
    await g.tasu('50');
    expect([err(g), g.gyouJi(), g.gaku()]).toEqual([
      '保存できたか分かりません。自分の車の率を確かめてください',
      ['最初から 50％'],
      15000,
    ]);
  });
  it('送れずに通信が切れた（率は0行のまま）⇒ 止めの字に上書きされず 不明の訳が残る', async () => {
    const K = souko();
    const g = await gamen(K);
    K.kakiDame = 'net';
    await g.tasu('50');
    expect([err(g), K.rows, g.kyuDameBun(g.CTX)]).toEqual([
      '保存できたか分かりません。自分の車の率を確かめてください',
      [],
      J_RITSU,
    ]);
  });
  it('返事が来ない ⇒ 明細・紙は止まったまま・箱の釦は全部押せない・2度押しは1回', async () => {
    const K = souko([R50(), gyou('b', '2026-12-01', 0.6)]);
    const g = await gamen(K);
    const m = matsuOki();
    K.kakiDame = m.p;
    const p = g.tasu('70', '2026-11-01');
    g.jibunTasu();
    const tomari = () => [
      g.kyuDameBun(g.CTX) !== '',
      g.hako.l.length > 0 && g.hako.l.every((e) => e.disabled),
    ];
    expect(g.kyuDameBun(g.CTX)).toBe('保存しています。終わるまで給料の明細・紙は止めています。');
    expect(tomari()).toEqual([true, true]);
    await sukoshi(80);
    expect(tomari()).toEqual([true, true]);
    expect(err(g)).toMatch(/^保存の返事が来ません/);
    expect(K.kaki.length).toBe(1);
    // 書けた後、率の読み直しが返るまでも止まったまま
    const y = matsuOki();
    K.yomiMatte.push(y.p);
    m.ok();
    await sukoshi();
    expect([K.rows.length, ...tomari()]).toEqual([3, true, true]);
    y.ok();
    await p;
    expect([g.kyuDameBun(g.CTX), err(g)]).toEqual(['', '']);
    expect(g.hako.l.some((e) => e.disabled)).toBe(false);
  });
});

describe('読み直しの番号・見本の控え・箱だけの描き直し', () => {
  it('2つの読み直しの返事が逆順 ⇒ 新しい率のまま（古い読みも新しい率を返す）', async () => {
    const K = souko([R50()]);
    const g = await gamen(K);
    const m = matsuOki();
    K.yomiMatte.push(m.p);
    const furui = g.jibunRitsuYomu(); // 50% を読んで まだ返らない（全体の読み直しも同じ口）
    await g.naosu('a', '40');
    m.ok();
    expect((await furui).map((x) => x.value)).toEqual([0.4]);
    expect(g.RAW.jibunRitsu.map((x) => x.value)).toEqual([0.4]);
  });
  it('書いた後の読みを 全体の読み直しが追い越した ⇒ 新しい読みが返るまで止めたまま', async () => {
    const K = souko([R50()]);
    const g = await gamen(K);
    const m1 = matsuOki();
    const m2 = matsuOki();
    K.yomiMatte.push(m1.p, m2.p);
    const p = g.naosu('a', '40');
    await sukoshi();
    const zentai = g.jibunRitsuYomu();
    m1.ok();
    await sukoshi();
    expect(g.kyuDameBun(g.CTX)).not.toBe('');
    m2.ok();
    await Promise.all([p, zentai]);
    expect([g.kyuDameBun(g.CTX), g.gaku()]).toEqual(['', 12000]);
  });
  it('全体の読み（loadMasters）は 率を後から入れ直さない', () => {
    expect(KY.match(/RAW\.jibunRitsu = /g).length).toBe(2); // jibunRitsuYomu と 本人の口
    expect(KY).toMatch(/jibunRitsuYomu\(\), \/\/ res\[9\]/);
  });
  const mihon = async (g) =>
    g.PayrollDaily.report([HI], (await g.tplZairyo()).ctx).employees[0].totalPay;
  it('見本を1度開く → 率を直す・足す ⇒ 見本がすぐ新しい額（古い率の止めも残らない）', async () => {
    const g = await gamen(souko([R50()]));
    expect(await mihon(g)).toBe(15000);
    await g.naosu('a', '40');
    expect(await mihon(g)).toBe(12000);
    await g.tasu('60', HI);
    expect(await mihon(g)).toBe(18000);
    const z = await gamen(souko());
    expect(z.kyuDameBunHoka((await z.tplZairyo()).ctx)).toBe(J_RITSU);
    await z.tasu('50');
    expect(z.kyuDameBunHoka((await z.tplZairyo()).ctx)).toBe('');
  });
  it('見本を読んでいる途中に率を直す ⇒ 途中の返事は控えに戻らない', async () => {
    const g = await gamen(souko([R50()]));
    const m = matsuOki();
    const moto = g.DKSession.softList;
    g.DKSession.softList = (s, p, st) =>
      p.startsWith('dk_shifts') ? m.p.then(() => []) : moto(s, p, st);
    const tochuu = g.tplZairyo();
    await g.naosu('a', '40');
    g.DKSession.softList = moto;
    expect(g.TPL_ZAIRYO).toBe(null);
    m.ok();
    await tochuu;
    expect(g.TPL_ZAIRYO).toBe(null);
    expect(await mihon(g)).toBe(12000);
  });
  it('書いた後も renderSet を呼ばない・打ちかけの欄はそのまま', async () => {
    const g = await gamen(souko([R50()]), {
      st: { pool_mode: 'others_total', owner_device_id: '' },
    });
    g.el.resPool.value = '7.5';
    await g.tasu('60', '2026-11-01');
    await g.naosu('a', '40');
    await g.osu('[data-jr-kesu]');
    expect(g.KAZU.renderSet).toBe(0);
    expect([g.el.poolMode.value, g.el.ownerDev.value, g.el.resPool.value]).toEqual([
      'per_car',
      OWN,
      '7.5',
    ]);
    expect(g.gyouJi()).toEqual(['最初から 40％']);
  });
  it('計算が転んだ ⇒ 止めの印を立て、釦は戻る', async () => {
    const g = await gamen(souko([R50()]));
    vm.runInContext('recalc = function () { throw new Error("x"); }', g);
    await g.naosu('a', '40');
    expect([g.KEISAN_NG, err(g)]).toEqual([
      true,
      '画面の計算で問題が出ました。画面を読み込み直してください。',
    ]);
    expect(g.hako.l.some((e) => e.disabled)).toBe(false);
  });
});

describe('出す時・保存する', () => {
  it('選んでいる母数が「乗った車ごと」で 自分の車が選ばれている時だけ出す', async () => {
    const g = await gamen(souko([R50()]), { st: { pool_mode: 'others_total' } });
    for (const [pool, dev, deru] of [
      ['per_car', OWN, true],
      ['per_car', '', false],
      ['others_total', OWN, false],
      ['all_total', OWN, false],
    ]) {
      g.el.poolMode.value = pool;
      g.el.ownerDev.value = dev;
      (deru ? g.el.ownerDev : g.el.poolMode).onchange();
      expect([g.hako.style.display === '', g.hako.html !== ''], pool + dev).toEqual([deru, deru]);
    }
  });
  const hozon = async (g) => {
    g.el.btnSaveSet.onclick();
    await sukoshi(20);
    return g.KAZU.upsert;
  };
  it('率が0行 ⇒ 断る（全員に本人の率が在っても）／読めない ⇒ 読めない字・どちらも1つも送らない', async () => {
    for (const honninRitsu of [null, 0.4]) {
      const g = await gamen(souko(), { honninRitsu });
      expect(await hozon(g)).toEqual([]);
      expect(err(g)).toBe('先に自分の車の率を入れてください');
      g.RAW.jibunRitsu = null;
      expect(await hozon(g)).toEqual([]);
      expect(err(g)).toBe(J_YOMENAI);
    }
  });
  it('率が在る・自分の車が無い・ほかの母数 ⇒ 今のまま保存・中身は打った値だけ', async () => {
    for (const [rows, pool, dev] of [
      [[R50()], 'per_car', OWN],
      [[], 'per_car', ''],
      [[], 'others_total', OWN],
      [[], 'all_total', OWN],
    ]) {
      const g = await gamen(souko(rows));
      g.el.poolMode.value = pool;
      g.el.ownerDev.value = dev;
      g.el.resPool.value = '7.5';
      const b = JSON.parse(JSON.stringify((await hozon(g))[0]));
      expect(typeof b.updated_at).toBe('string');
      delete b.updated_at;
      expect(b).toEqual({
        company_id: 'c1',
        pool_mode: pool,
        deduct_reserve_before_rate: false,
        reserve_pool_rate: 0.075,
        reserve_owner_rate: 0.05,
        period_start_day: 21,
        period_end_mode: 'thirds',
        period_days: 11,
        period_shime: null,
        owner_device_id: dev,
        show_car_sales: true,
        roles: { '2種': { rate: 0.35, floor: 0 } },
        pay_extra: null,
      });
    }
  });
});
