// ★端末と node の 答え合わせ（parity・J3c-b1 v11b 要件6・2026-12-20）★
//   定め＝C:/Users/zeroa/reports/daikome_j3c_b1_v11b_2026-12-20.md 要件6
//   (a) 頁の RUNHASH（J4a RUN6：business・registry・kotae・tile・sochi・io の 字の sha256）＝runOf(押した 木＝HEAD)
//   (b) 頁は 配った jusho-io.js（DecompressionStream・crypto.subtle）＋sochi で 3県を prepare し、300 点を answer
//       各点の {ok, why, town} が node（同じ sochi・zlib・crypto）と 同じ。1つでも 違えば 赤
//   置き場の 4つは scripts/parity-fetch.mjs が sha を 見て parity-dl/ に 置いた 物（無ければ 赤＝飛ばさない）
/* global Business, DataRegistry, JushoKotae, JushoTile, JushoSochi, JushoIo */
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { pathToFileURL } = require('url');

const ROOT = path.join(__dirname, '..', '..');
const FX = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixture.json'), 'utf8'));
const PTS = JSON.parse(fs.readFileSync(path.join(__dirname, 'points.json'), 'utf8'));
const PREFS3 = ['18', '26', '29'];
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

async function nodeAnswers() {
  const S = require(path.join(ROOT, 'js', 'jusho-sochi.js'));
  const TL = require(path.join(ROOT, 'js', 'jusho-tile.js'));
  const io = {
    inflate: async (u) => new Uint8Array(zlib.inflateRawSync(u)),
    sha256: async (u) => sha(u),
  };
  const buf = {};
  for (const [n, want] of Object.entries(FX.files)) {
    const b = fs.readFileSync(path.join(ROOT, 'parity-dl', n));
    expect(sha(b), `${n} の sha`).toBe(want);
    buf[n] = b;
  }
  const gi = TL.gridIndex(JSON.parse(buf['kaku.json'].toString('utf8')));
  const prep = {};
  for (const p of PREFS3) {
    prep[p] = await S.prepare(p, new Uint8Array(buf[`tile-${p}.dkjt`]), io);
    expect(prep[p].ok, `node prepare ${p}`).toBe(true);
  }
  return PTS.pts.map((q) => {
    const r = S.answer({ lat: q.la / 1e5, lng: q.lo / 1e5 }, { gi, prep });
    return { ok: r.ok, why: r.why || null, town: r.ok ? r.town : null };
  });
}

test('parity：端末の io と node の io で 300 点の 答えが 同じ・RUNHASH＝押した 木', async ({
  page,
}) => {
  expect(PTS.n).toBe(300);
  expect(PTS.pts.length).toBe(300);
  expect(PTS.fixture).toEqual(FX.files);
  const RUN = await import(pathToFileURL(path.join(ROOT, 'scripts', 'jusho-run.mjs')).href);
  const want = RUN.runOf('HEAD');

  await page.goto('/tests/parity/parity.html');
  const got = await page.evaluate(
    async ({ pts, prefs }) => {
      const hex = async (s) => {
        const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
        return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
      };
      const run = {
        business: await hex(Business.__src),
        registry: await hex(DataRegistry.__src),
        kotae: await hex(JushoKotae.__src + '\0' + JushoKotae.__cutSrc),
        tile: await hex(JushoTile.__src),
        sochi: await hex(JushoSochi.__src),
        io: await hex(JushoIo.__src),
      };
      const get = async (n) => {
        const r = await fetch('/parity-dl/' + n, { cache: 'no-store' });
        if (r.status !== 200) throw new Error(n + ' ' + r.status);
        return new Uint8Array(await r.arrayBuffer());
      };
      const kaku = JSON.parse(new TextDecoder().decode(await get('kaku.json')));
      const gi = JushoTile.gridIndex(kaku);
      const prep = {};
      const why = {};
      for (const p of prefs) {
        prep[p] = await JushoSochi.prepare(p, await get('tile-' + p + '.dkjt'), JushoIo);
        why[p] = prep[p].ok ? 'ok' : prep[p].why;
      }
      const ans = pts.map((q) => {
        const r = JushoSochi.answer({ lat: q.la / 1e5, lng: q.lo / 1e5 }, { gi, prep });
        return { ok: r.ok, why: r.why || null, town: r.ok ? r.town : null };
      });
      return { run, why, ans };
    },
    { pts: PTS.pts, prefs: PREFS3 }
  );

  expect(got.run, 'RUNHASH＝runOf(HEAD)').toEqual(want);
  for (const p of PREFS3) expect(got.why[p], `端末 prepare ${p}`).toBe('ok');
  const node = await nodeAnswers();
  const diff = [];
  for (let i = 0; i < node.length; i++)
    if (JSON.stringify(node[i]) !== JSON.stringify(got.ans[i]))
      diff.push({ i, q: PTS.pts[i], node: node[i], dev: got.ans[i] });
  expect(diff, `違う 点 ${diff.length}`).toEqual([]);
  // 答えの 形が 偏って いない（町・null の 両方が 在る）
  expect(node.filter((r) => r.ok && r.town).length).toBeGreaterThan(50);
  expect(node.filter((r) => r.ok && r.town === null).length).toBeGreaterThan(20);
});
