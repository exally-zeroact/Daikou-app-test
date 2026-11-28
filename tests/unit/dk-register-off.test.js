'use strict';
// ★登録しただけの人に ただで使える 会社を 作らせない★ 2026-11-29（v16-2・麻雀の本番の前提）
//   dk-register-company は getUser だけで status 'on'・席 1〜50 の会社を作っていた →
//   dk-issue-license が その会社に 券を出していた（autoconfirm=true＝登録しただけで通る）。
//   直し＝新しい会社は off 固定・匿名は 403／off の会社には 新しい端末を 入れず 署名しない。
//   ★Deno の関数は ここで 走らせられない★＝中身を 字で 読み、値と 順番を 確かめる。
//   本物の確かめ＝khaw の 捨てアカウントで 配った後に（紙 dk-register-sadame.md）。
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const REG = fs.readFileSync(
  path.join(ROOT, 'supabase', 'functions', 'dk-register-company', 'index.ts'),
  'utf8'
);
const ISS = fs.readFileSync(
  path.join(ROOT, 'supabase', 'functions', 'dk-issue-license', 'index.ts'),
  'utf8'
);
// 注の行を 外した 中身（注の字に 騙されない）
const code = (s) =>
  s
    .split('\n')
    .filter((l) => !/^\s*\/\//.test(l))
    .join('\n');

describe('dk-register-company＝新しい会社は off', () => {
  const c = code(REG);
  it('insert に渡す status は NEW_STATUS で、その値は off', () => {
    const ins = c.match(/\.insert\(\{([^}]*)\}\)/);
    expect(ins).not.toBeNull();
    expect(ins[1]).toMatch(/status:\s*NEW_STATUS\b/);
    const v = c.match(/const NEW_STATUS\s*=\s*'([^']*)'/);
    expect(v && v[1]).toBe('off');
    // 入力（input.*）から status を 受け取らない
    expect(c).not.toMatch(/input\.status/);
  });
  it('匿名は 作る前に 403（getUser の 後・insert の 前）', () => {
    const iUser = c.indexOf('auth.getUser()');
    const iAnon = c.indexOf("reason: 'anonymous'");
    const iIns = c.indexOf('.insert(');
    expect(iUser).toBeGreaterThan(-1);
    expect(iAnon).toBeGreaterThan(iUser);
    expect(iAnon).toBeLessThan(iIns);
    expect(c).toMatch(/user\.is_anonymous === true/);
    expect(c).toMatch(/!user\.email/);
  });
  it('既に在る 会社は status を 触らずに 返す（司さんの会社は on のまま）', () => {
    expect(c).toMatch(/existed: true/);
    expect(c).not.toMatch(/\.update\(/);
  });
});

describe('dk-issue-license＝off の会社に 新しい端末を 入れない', () => {
  const c = code(ISS);
  it('未登録の端末＋on でない会社は upsert の 前に off で 断る', () => {
    const iOff = c.indexOf(
      "if (!dev && co.status !== 'on') return json({ ok: false, reason: 'off' })"
    );
    const iUp = c.lastIndexOf('.upsert('); // 端末を 記録する 1か所（頭の 注にも 字が在る）
    const iSign = c.indexOf('await signEd25519(payload');
    expect(iOff).toBeGreaterThan(-1);
    expect(iOff).toBeLessThan(iUp);
    expect(iOff).toBeLessThan(iSign);
  });
  it('台数の表が 読めない時（catch）も off は 断る＝開く側に 倒さない', () => {
    const i = c.lastIndexOf('} catch {'); // 台数の 表の try（最後の catch）
    const m = i < 0 ? null : c.slice(i).match(/\} catch \{([\s\S]*?)\n\s*\}\n/);
    expect(m).not.toBeNull();
    expect(m[1]).toMatch(/co\.status !== 'on'\) return json\(\{ ok: false, reason: 'off' \}\)/);
  });
});
