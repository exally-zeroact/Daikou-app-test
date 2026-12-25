// ★K1d：期限の 消し（倉庫の 定時）の 様子を 読む 所と kazu の 知らせ★ 2026-12-25
//   定め＝C:/Users/zeroa/reports/daikome_shadow_k1d_jidou_kesu_v2_2026-12-25.md の 5の 表。倉庫は 偽・期待は 手で 書いた
//   書く 前の 門＝dasu は jusho-ban-k1c（字の 順）と 下の kageMon・modosu は jusho-ban-k1c・tsukau は jusho-ban-b2a
//   当てる 道具と SQL＝apply-jusho-kage。わざと壊す＝C:/Users/zeroa/reports/daikome_k1d_kowasu.mjs
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath, pathToFileURL } from 'url';
import * as B from '../../scripts/jusho-ban.mjs';
import { runOfShow } from '../../scripts/jusho-run.mjs';
import { KAGI, MIHARI, MIHARI_DAME, kuraNise, kuraOf, res } from '../lib/kura-nise.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const H = 3600 * 1000;
const NOW = new Date('2026-12-25T00:00:00.000Z');
const mae = (h, now = NOW) => new Date(now.getTime() - h * H).toISOString();
const nichi = (n) => mae(n * 24);
const RUN = runOfShow((p) => fs.readFileSync(path.join(REPO, p), 'utf8').replace(/\r/g, ''));
const META = { v: 3, files: {}, run: RUN };
const SET = B.setIdOf(META);
const MIHARI_T = 'rpc/dk_jusho_kage_mihari';
const UGOKANAI = '★期限の 消しが 動いて いない★';
const YOMENAI = '期限の 消し 読めない';
const yomeru = { furui: nichi(2), seikou: '2026-12-24T18:23:00.5+00:00' };

describe('kigenJi（5の 表）', () => {
  const f = (x) => B.kigenJi({ ...MIHARI, ...x }, NOW);
  const dame = { ji: [UGOKANAI], kiku: true };
  it('合う＝最後の 成功を 1行・番号は 変えない', () => {
    expect(f(yomeru)).toEqual({
      ji: ['期限の 消し 最後の 成功 2026-12-24T18:23:00.500Z'],
      kiku: false,
    });
    expect(f({ furui: nichi(2) })).toEqual({
      ji: ['期限の 消し 最後の 成功 まだ 無い'],
      kiku: false,
    });
  });
  it('公開が 0 で 定時が 合う＝出さない（成功が 古くても・0でも）', () => {
    for (const seikou of [null, nichi(40)]) expect(f({ seikou })).toEqual({ ji: [], kiku: false });
  });
  for (const [name, m] of MIHARI_DAME)
    it(`${name}＝動いて いない（公開が 0でも）`, () => {
      expect(f(m)).toEqual(dame);
      expect(f({ ...yomeru, ...m })).toEqual(dame);
    });
  it('一番 古い 公開：79日・丁度 81日は 良い・越えたら・82日', () => {
    const g = (h) => f({ furui: mae(h), seikou: mae(1) }).kiku;
    expect([79 * 24, 81 * 24, 81 * 24 + 0.001, 82 * 24].map(g)).toEqual([false, false, true, true]);
  });
  it('成功 0：公開が 3日を 越えたら', () => {
    const g = (h) => f({ furui: mae(h), seikou: null }).kiku;
    expect([72, 72.001].map(g)).toEqual([false, true]);
  });
  it('最後の 成功：3日を 越えたら（公開も 3日を 越えた 時だけ）', () => {
    const g = (s, k) => f({ furui: mae(k), seikou: mae(s) }).kiku;
    expect([g(72, 240), g(72.001, 240), g(96, 240)]).toEqual([false, true, true]);
    expect([g(96, 72), g(96, 72.001)]).toEqual([false, true]);
  });
  it('最後の 失敗だけでは 言わない（翌日 また 消す）', () => {
    expect(f({ ...yomeru, shippai: mae(1) }).kiku).toBe(false);
  });
});

describe('kigenYomu・kageMon', () => {
  it('席の 鍵で GET 1通・そのまま 返す', async () => {
    const w = kuraNise({ mihari: yomeru });
    expect(await B.kigenYomu(kuraOf(w))).toEqual({ ...MIHARI, ...yomeru });
    expect(w.yobi.map((y) => `${y.method} ${y.table}`)).toEqual([`GET ${MIHARI_T}`]);
  });
  const { furui: _f, ...furuiNashi } = MIHARI;
  const DAME = [
    ['403', () => res(403, 'naka-no-ji')],
    ['関数が 無い（404）', () => res(404, '')],
    ['JSON で ない', () => res(200, '<html>')],
    ['null', () => res(200, 'null')],
    ['本数が 字', () => res(200, { ...MIHARI, hon: '1' })],
    ['時刻が 読めない', () => res(200, { ...MIHARI, seikou: 'x' })],
    ['一番 古い 公開が 無い', () => res(200, furuiNashi)],
    [
      '届かない',
      () => {
        throw new Error('net');
      },
    ],
  ];
  for (const [name, r] of DAME)
    it(`${name}＝読めない・門も 断る・送り口まで 行かない`, async () => {
      const w = kuraNise({ hen: (k) => (k.table === MIHARI_T ? r() : undefined) });
      const e = await B.kigenYomu(kuraOf(w)).catch((x) => x);
      expect(e).toBeInstanceOf(B.Mon);
      expect(e.message).not.toMatch(/naka/);
      await expect(B.kageMon(kuraOf(w), NOW)).rejects.toThrow(B.Mon);
      expect(w.yobi.every((y) => y.method === 'GET')).toBe(true);
    });
  for (const [name, mihari] of MIHARI_DAME)
    it(`門：${name}＝断る`, async () => {
      const w = kuraNise({ mihari });
      await expect(B.kageMon(kuraOf(w), NOW)).rejects.toThrow(/期限の 消しが 動いて いない/);
    });
  it('門が 見るのは 定時の 形だけ（成功 0・82日・成功 4日前は kazu が 言う）', async () => {
    for (const mihari of [
      { furui: nichi(10) },
      { furui: nichi(82), seikou: mae(1) },
      { furui: nichi(10), seikou: nichi(4) },
    ])
      await B.kageMon(kuraOf(kuraNise({ mihari })), NOW);
  });
});

// ---------- kazu（同じ プロセス・外は 偽）----------
const A48 = mae(48);
const gyou = (over) => ({ set: SET, at: A48, run: B.runTag(RUN), why: '', ...over });
const YOI = ['ios', 'android'].map((os, i) =>
  gyou({ dev: String(i + 1).padStart(16, '0'), msg: 'start', os, hajime: mae(1) })
);
const TH = [gyou({ dev: '0'.repeat(16), msg: 'why', why: 'throw', os: 'ios' })];
const BAN = {
  v: 4,
  state: 'shadow',
  set: SET,
  metaSha: 'm',
  head: 'a'.repeat(40),
  at: A48,
  rireki: [{ set: SET, state: 'shadow', head: 'a'.repeat(40), at: A48 }],
};
async function kazu({ rows = YOI, banSt = 200, ...kuraIn } = {}) {
  const w = kuraNise({
    rows,
    kou: [{ set: SET, at: A48, run: B.runTag(RUN), afure: 0 }],
    mihari: yomeru,
    ...kuraIn,
  });
  const log = [];
  const deps = {
    fetch: async (url, init = {}) => {
      const u = String(url);
      if (u.includes('/rest/v1/')) return w.fetch(u, init);
      if (u.includes('/ban.json')) return res(banSt, banSt === 200 ? BAN : '{}');
      return res(200, B.metaBytes(META).toString('utf8'));
    },
    keyOf: () => KAGI,
    headOf: () => 'b'.repeat(40),
    runAt: () => RUN,
    now: () => NOW,
    log: (x) => log.push(x),
  };
  let v, e;
  try {
    v = await B.kazu({ cmd: 'kazu', to: 'test' }, deps);
  } catch (x) {
    e = x;
  }
  expect(w.yobi.every((y) => y.method === 'GET')).toBe(true);
  return { v, e, log, kigen: log.filter((x) => x.includes('期限の')) };
}
const kowareta = (k) => (k.table === MIHARI_T ? res(403, '') : undefined);

describe('kazu の 字と 番号', () => {
  it('合う＝0の まま・1行・判定より 前', async () => {
    const r = await kazu();
    expect([r.v, r.kigen]).toEqual([0, ['期限の 消し 最後の 成功 2026-12-24T18:23:00.500Z']]);
    expect(r.log[0]).toBe(r.kigen[0]);
  });
  it('合う でも 前の 知らせ（30日 たった）の 5は 消えない', async () => {
    const furui = { set: '2'.repeat(16), at: nichi(30), run: 'x', afure: 0 };
    const r = await kazu({ kou: [{ set: SET, at: A48, run: B.runTag(RUN), afure: 0 }, furui] });
    expect([r.v, r.kigen.length]).toEqual([5, 1]);
    expect(r.log[0]).toMatch(/30日 たった/);
  });
  it('公開 0＝字も 番号も 変えない', async () => {
    const r = await kazu({ mihari: {} });
    expect([r.v, r.kigen]).toEqual([0, []]);
  });
  for (const [name, m] of [
    ...MIHARI_DAME,
    ['一番 古い 公開が 82日', { furui: nichi(82), seikou: mae(1) }],
    ['成功 0', { furui: nichi(4), seikou: null }],
    ['最後の 成功が 4日 前', { furui: nichi(10), seikou: nichi(4) }],
  ])
    it(`${name}＝0は 5・4は 4・ban が 読めなくても 先に 出る`, async () => {
      const mihari = { ...yomeru, ...m };
      const a = await kazu({ mihari });
      expect([a.v, a.kigen]).toEqual([5, [UGOKANAI]]);
      const b = await kazu({ mihari, rows: TH });
      expect([b.v, b.kigen]).toEqual([4, [UGOKANAI]]);
      const c = await kazu({ mihari, banSt: 500 });
      expect(c.kigen).toEqual([UGOKANAI]);
      expect(c.e).toBeInstanceOf(B.Mon);
    });
  it('読めない＝4が 無ければ 3・4は 4・ban が 読めなくても 先に 出る', async () => {
    const a = await kazu({ hen: kowareta });
    expect(a.kigen).toEqual([YOMENAI]);
    expect(a.e).toBeInstanceOf(B.Mon);
    expect(a.e.message).toMatch(/期限の 消しの 様子が 読めない（403）/);
    expect(a.log.at(-1)).toMatch(/判定/); // 中身は 最後まで 出す
    const b = await kazu({ hen: kowareta, rows: TH });
    expect([b.v, b.kigen]).toEqual([4, [YOMENAI]]);
    const c = await kazu({ hen: kowareta, banSt: 500 });
    expect(c.kigen).toEqual([YOMENAI]);
    expect(c.e.message).toMatch(/ban\.json/);
  });
  it('公開が 読めなくても 期限の 消しは 見る', async () => {
    const hen = (k) => (k.table === 'dk_jusho_kage_kou' ? res(500, '') : undefined);
    const r = await kazu({ hen, mihari: { active: false } });
    expect(r.log.slice(0, 2)).toEqual(['知らせ 読めない', UGOKANAI]);
    expect(r.e.message).toMatch(/dk_jusho_kage_kou 500/);
    // 知らせの 1回だけ 公開が 読めず 期限も 読めない＝両方の 字・投げるのは 先の 誤り
    const b = await kazu({ hen: (k) => (k.n === 0 && hen(k)) || kowareta(k) });
    expect(b.log.slice(0, 2)).toEqual(['知らせ 読めない', YOMENAI]);
    expect(b.e.message).toMatch(/dk_jusho_kage_kou 500/);
  });
});

// ---------- 命令を 子プロセスで（終わりの 番号）----------
const NISE = pathToFileURL(path.join(REPO, 'tests/fixtures/jusho-kazu-nise.mjs')).href;
describe('kazu の 終わりの 番号（子プロセス）', () => {
  const ima = new Date();
  const at = mae(48, ima);
  const awase = (r) => r.map((x) => ({ ...x, at, hajime: x.hajime && mae(1, ima) }));
  const hashiru = (over) => {
    const W = {
      ban: { ...BAN, at, rireki: [{ ...BAN.rireki[0], at }] },
      sets: B.metaBytes(META).toString('utf8'),
      rows: awase(YOI),
      kou: [{ set: SET, at, run: B.runTag(RUN), afure: 0 }],
      mihari: { furui: at, seikou: mae(5, ima) },
      ...over,
    };
    const p = spawnSync(
      process.execPath,
      ['--import', NISE, 'scripts/jusho-ban.mjs', 'kazu', '--to', 'test'],
      { cwd: REPO, encoding: 'utf8', env: { ...process.env, KAZU_NISE: JSON.stringify(W) } }
    );
    expect(p.stdout + p.stderr).not.toMatch(new RegExp(`${KAGI}|naka-no-ji`));
    return { st: p.status, out: p.stdout };
  };
  for (const [name, over, want, ji] of [
    ['合う', {}, 0, '期限の 消し 最後の 成功 '],
    ['停止', { mihari: { active: false } }, 5, UGOKANAI],
    ['停止＋止める 線', { mihari: { active: false }, rows: awase(TH) }, 4, UGOKANAI],
    ['読めない', { mihariSt: 403 }, 3, YOMENAI],
    ['読めない＋止める 線', { mihariSt: 403, rows: awase(TH) }, 4, YOMENAI],
  ])
    it(`${name}→${want}`, () => {
      const r = hashiru(over);
      expect(r.out).toContain(ji);
      expect(r.st).toBe(want);
    }, 30000);
});
