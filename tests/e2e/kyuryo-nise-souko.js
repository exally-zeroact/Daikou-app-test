// ============================================================
// 給料の 画面（事務所）を ★通信の 層の 偽の 倉庫★で 開く 道具 2026-12-27（K1）
//   kyuryo-harness.js は DKSession を 丸ごと 差し替える＝「500・通信断・HTML・{ok:false}」の 違いが 画面に 届かない。
//   ここは js/dk-session.js も 本物の まま、返事だけを 作る。localhost の 外へは 1つも 出さない。
//   S.kaki＝送った 書き／S.okuri＝その 中身／S.yomi＝読んだ 表の 名（順）
//   S.dame＝表ごとの 読めない 形（配列＝その まま 返す 行）／S.matte＝表ごとの 待ち
// ============================================================
const fs = require('fs');
const path = require('path');
const { zurasu, tsukiZurasu } = require('./kyuryo-harness.js');

const FIX = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'kyuryo-real.json'), 'utf8')
);
const CO = '00000000-0000-4000-8000-000000000001';
const utsusu = (o) => JSON.parse(JSON.stringify(o));
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const FUDA = b64({ alg: 'none' }) + '.' + b64({ sub: 'u-1', role: 'authenticated' }) + '.x';
const YAKU_KIROKU = [
  {
    rireki_id: 'k-kou-1',
    company_id: CO,
    yaku: '甲',
    key: 'floor',
    from_date: '2026-01-15',
    value: 1300,
  },
  {
    rireki_id: 'k-otsu-1',
    company_id: CO,
    yaku: '乙',
    key: 'rate',
    from_date: '2026-02-01',
    value: 0.28,
  },
];
const HEAD = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};
const kaesu = (r, status, body) =>
  r.fulfill({
    status,
    headers: HEAD,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });

// 書き（POST / PATCH / DELETE）を 控えて、偽の 表に 当てる
async function kaku(r, S, t, u, co) {
  const q = r.request();
  const how = q.method();
  const moji = q.postData() || '';
  S.kaki.push(
    how +
      ' ' +
      t +
      decodeURIComponent(u.search) +
      (how === 'DELETE' ? '' : ' ' + moji.slice(0, 120))
  );
  // S.kakiMatte＝表ごとの 書きの 待ち／S.kakiDame＝表ごとの 書けない 形（'net'・番号）
  if (S.kakiMatte[t]) await S.kakiMatte[t];
  if (S.kakiDame[t] === 'net') return r.abort('internetdisconnected');
  if (S.kakiDame[t]) return kaesu(r, S.kakiDame[t], { message: 'nise ' + S.kakiDame[t] });
  const id = (u.searchParams.get('rireki_id') || '').replace('eq.', '');
  const L = S.DB[t] || (S.DB[t] = []);
  if (how === 'DELETE') {
    // 本物と 同じく、url に 書いた 条件（rireki_id・yaku）が 全部 合う 行だけ 消す
    const yaku = u.searchParams.get('yaku');
    const hit = L.filter((x) => x.rireki_id === id && (yaku === null || yaku === 'eq.' + x.yaku));
    S.DB[t] = L.filter((x) => !hit.includes(x));
    return kaesu(r, 200, hit);
  }
  const b = JSON.parse(moji || '{}');
  S.okuri.push(b);
  if (t.startsWith('rpc/')) return kaesu(r, 200, { ok: true });
  if (t === 'dk_payroll_settings') {
    // 会社ごとに 1行＝本物の upsert / PATCH と 同じく 重ねる
    // 本物と 同じく、url に updated_at の 条件が 在れば 合う 行だけ 直す（無ければ 0行）
    const toki = u.searchParams.get('updated_at');
    const g = L.find(
      (x) =>
        x.company_id === (co || b.company_id) &&
        (toki === null || toki === (x.updated_at ? 'eq.' + x.updated_at : 'is.null'))
    );
    if (g) return kaesu(r, 200, [Object.assign(g, b)]);
    if (how === 'PATCH') return kaesu(r, 200, []);
  }
  if (how === 'PATCH') {
    const hito = (u.searchParams.get('employee_id') || '').replace('eq.', '');
    const hit = L.filter((x) => (id ? x.rireki_id === id : x.employee_id === hito));
    hit.forEach((x) => Object.assign(x, b));
    return kaesu(r, 200, hit);
  }
  // 自分の車の率は 会社＋日で 1行（本物の unique と 同じ）
  if (t === 'dk_jibun_ritsu_rireki' && L.some((x) => x.from_date === b.from_date))
    return kaesu(r, 409, { code: '23505' });
  const n = Object.assign({ rireki_id: 'n' + Date.now(), employee_id: 'neo' }, b);
  L.push(n);
  return kaesu(r, 201, [n]);
}

// o: { ura, settings, yaku, shime, hito, ritsu, dame:{表:形}, block:[読めない 部品] }
async function hirakuSouko(page, o) {
  const F = zurasu(utsusu(FIX), tsukiZurasu(new Date()));
  const S = {
    DB: {
      dk_employees: F.emps,
      dk_device_labels: F.labels,
      dk_payroll_settings: o.settings || F.settings,
      dk_shifts: F.shifts,
      dk_shift_edits: F.edits,
      dk_work_hours: F.workHours,
      dk_manual_days: F.manualDays,
      dk_hito_rireki: o.hito || [],
      dk_yaku_rireki: utsusu(o.yaku || YAKU_KIROKU),
      dk_shime_rireki: o.shime || [],
      dk_jibun_ritsu_rireki: o.ritsu || [],
      dk_companies: [{ company_id: CO, name: '見張り用', created_at: '2026-01-01' }],
    },
    kaki: [],
    okuri: [],
    yomi: [],
    dame: Object.assign({}, o.dame),
    block: (o.block || []).slice(),
    matte: {},
    kakiMatte: {},
    kakiDame: {},
  };
  page.on('dialog', (d) => d.accept());
  await page.route('**/*', async (r) => {
    const q = r.request();
    const u = new URL(q.url());
    if (u.hostname === 'localhost')
      return S.block.includes(u.pathname.slice(1)) ? r.abort('failed') : r.continue();
    if (!/\.supabase\.co$/.test(u.hostname)) return r.abort('failed');
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: HEAD });
    const t = u.pathname.replace('/rest/v1/', '');
    const co = (u.searchParams.get('company_id') || '').replace('eq.', '');
    if (q.method() !== 'GET') return kaku(r, S, t, u, co);
    S.yomi.push(t);
    if (S.matte[t]) await S.matte[t];
    const d = S.dame[t];
    if (Array.isArray(d)) return kaesu(r, 200, d);
    if (d === 'net') return r.abort('internetdisconnected');
    if (d === 'okfalse') return kaesu(r, 200, { ok: false });
    if (d === 'kara') return kaesu(r, 200, []);
    if (d === 'html')
      return r.fulfill({
        status: 200,
        headers: HEAD,
        contentType: 'text/html',
        body: '<html>login</html>',
      });
    if (d) return kaesu(r, d, { message: 'nise ' + d });
    const l = S.DB[t] || [];
    return kaesu(
      r,
      200,
      co && t !== 'dk_companies' && t !== 'dk_manual_days'
        ? l.filter((x) => !x.company_id || x.company_id === co)
        : l
    );
  });
  await page.addInitScript((t) => {
    localStorage.setItem(
      'dk_dash_sess',
      JSON.stringify({
        access_token: t,
        refresh_token: 'r',
        expires_at: Math.floor(Date.now() / 1000) + 36000,
      })
    );
  }, FUDA);
  await page.goto('/kyuryo.html' + (o.ura || ''));
  await page.waitForLoadState('networkidle');
  return S;
}

module.exports = { hirakuSouko, CO };
