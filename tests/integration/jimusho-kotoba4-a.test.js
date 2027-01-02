// ============================================================
// ★★入力と ログインの 字・並び★★ 2027-01-02 WORDS-4 組A（画面の 本物の 台本を 動かす）
//   車の 欄＝売上→請求書→電子決済→経費（他の 画面の 現金→請求書→電子決済 と 同じ）。期待値は 手で 書いた
// ============================================================
import { describe, it, expect } from 'vitest';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const K = require('../e2e/nyuryoku-souko.js');
const U = require('../e2e/nyuryoku-ura-zairyou.js');
const Z = require('../e2e/nyuryoku-te-jun-zairyou.js');
const { hiraku, matsu } = require('../helpers/nyuryoku-hiraku.js');
const { bunsho } = require('../helpers/chiisai-dom.js');
const yomu = (f) => fs.readFileSync(path.resolve(__dirname, '..', '..', f), 'utf8');

const aku = (x, o, tweak) => {
  const F = Z.zai(x);
  F.kinds = [
    { company_id: K.CO, kind_id: 'toll', label: '高速代', sort_order: 10, active: true },
  ].map((k) => Object.assign(k, { deleted_at: null }));
  if (tweak) tweak(F);
  return hiraku(F, o);
};
const na = (box) => box.querySelectorAll('.frow .flabel').map((e) => e.textContent.trim());
// 打つ 欄の 順（Tab で 進む 順＝DOM の 順）
const ran = (box) => box.querySelectorAll('input').map((i) => i.getAttribute('data-f'));
const ue = (g) => g.document.querySelector('#shaList .sha[data-car="' + Z.A + '"] .ran-ue');

describe('車の 欄の 並び', () => {
  it('メーターの 車', async () => {
    const g = await aku({});
    expect(na(ue(g))).toEqual(['売上', '請求書', '電子決済', '高速代']);
    expect(ran(ue(g)).slice(1)).toEqual(['seikyu_hi_yen', 'denshi_uchi_yen', 'toll']);
  });
  it('2回 走った 日＝上の 合計も 回ごとも', async () => {
    const g = await aku({
      kai: [Z.kai(Z.R1, '01'), Z.kai(Z.R2, '05')],
      ed: { [Z.R1]: { denshi_uchi_yen: 1000 }, [Z.R2]: { denshi_uchi_yen: 500 } },
    });
    expect(na(ue(g))).toEqual(['売上', '請求書', '電子決済', '高速代']);
    const kai = g.document.querySelectorAll('#shaList .kai').map((x) => na(x).slice(0, 4));
    expect(kai).toEqual([
      ['売上（1回目）', '請求書', '電子決済', '高速代'],
      ['売上（2回目）', '請求書', '電子決済', '高速代'],
    ]);
  });
  it('列が 無い 線の メーターの 車＝額の 違う 2つが 並ぶ 時だけ（メーター）（メーター以外）', async () => {
    const g = await aku({}, { denshiSen: 'nai' });
    expect(na(ue(g))).toEqual([
      '売上',
      '請求書',
      '電子決済（メーター）',
      '電子決済（メーター以外）',
      '高速代',
    ]);
  });
  for (const [mei, te] of [
    ['手入力の 車', [Z.te({ sales_yen: 9000, denshi_yen: 3000 })]],
    ['記録なしの 車', []],
  ])
    it(mei, async () => {
      const g = await aku({ te }, undefined, (F) => {
        F.shifts = [];
        F.edits = [];
      });
      expect(na(ue(g)).filter((x) => !/^(回数|実車距離|総走行距離)$/.test(x))).toEqual([
        '売上',
        '請求書',
        '電子決済',
        '高速代',
      ]);
      expect(ran(ue(g)).slice(-3)).toEqual(['seikyu_hi_yen', 'denshi_yen', 'toll']);
    });
});

describe('日付の 頭の 0', () => {
  it('まだ 働き始めて いない 人＝同じ 年は 12/5・別の 年は 2027/1/5', async () => {
    const g = await aku({}, undefined, (F) => {
      F.workHours = [];
      F.emps = [
        ['e1', '前の人', '2026-01-10T03:00:00+00:00'],
        ['e2', '師走', '2026-12-05T03:00:00+00:00'],
        ['e3', '睦月', '2027-01-05T03:00:00+00:00'],
      ].map(([employee_id, name, created_at]) =>
        Object.assign({}, F.emps[0], { employee_id, name, created_at, active: true })
      );
    });
    const ji = g.document
      .querySelectorAll('#shaList .sha[data-car="' + Z.A + '"] details.mada .chip')
      .map((e) => e.textContent);
    expect(ji).toEqual(['師走（12/5〜）', '睦月（2027/1/5〜）']);
  });
  it('請求書の 明細の 日', async () => {
    const g = await hiraku(U.zairyou(), { hi: U.HI });
    U.tsunagu(g.w);
    g.w.__T.load();
    await matsu(12);
    const ji = g.document.querySelectorAll('.meisai-gyou .flabel small').map((e) => e.textContent);
    expect(U.HI).toBe('2026-08-02');
    expect(ji.length).toBeGreaterThan(0);
    ji.forEach((x) => expect(x).toBe('8/2'));
  });
});

describe('ログイン：メールを 送った 後に 戻れる', () => {
  const html = yomu('login.html').replace(/\r\n/g, '\n');
  const akuLogin = () => {
    const w = {
      document: bunsho(html),
      location: { hash: '', search: '', pathname: '/login.html', origin: 'https://example.com' },
      localStorage: { getItem: () => null, setItem() {} },
      DKConfig: { SB_URL: '', ANON_KEY: '' },
      DKSession: {},
      okutta: [],
    };
    w.fetch = (u) => {
      w.okutta.push(u);
      return Promise.resolve({ ok: true });
    };
    w.window = w;
    const js = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    vm.runInNewContext(
      js.find((x) => x.includes("$('sendBtn')")),
      w
    );
    return Object.assign(w, { $: (id) => w.document.getElementById(id) });
  };
  const mieru = (w) =>
    ['form-view', 'send-view', 'sent-view', 'setpw-view'].filter(
      (v) => w.$(v).style.display === 'block'
    );
  it('送る →「送りました」だけ → ログインに戻る', async () => {
    const w = akuLogin();
    w.$('toSetPw').click();
    expect(mieru(w)).toEqual(['send-view']);
    w.$('email2').value = 'a@example.com';
    w.$('sendBtn').click();
    await matsu(6);
    expect(mieru(w)).toEqual(['sent-view']);
    expect(w.$('sent-view').querySelector('p').textContent.replace(/\s+/g, '')).toBe(
      'a@example.comにメールを送りました'
    );
    const a = w.$('sent-view').querySelector('.foot a');
    expect(a && a.textContent).toBe('ログインに戻る');
    a.click();
    expect(mieru(w)).toEqual(['form-view']);
    expect(w.okutta.length, '戻るだけで 送り直した').toBe(1);
  });
  it('送る 前の「ログインに戻る」', () => {
    const w = akuLogin();
    w.$('toSetPw').click();
    expect(w.$('toLogin').textContent).toBe('ログインに戻る');
    w.$('toLogin').click();
    expect(mieru(w)).toEqual(['form-view']);
  });
});

it('会社の 登録の 欄の 名＝車の台数（2つの 画面で 同じ）', () => {
  for (const f of ['dashboard.html', 'daikome-admin.html'])
    expect(yomu(f), f).toMatch(/車の台数\s*<(span|input)/);
});
