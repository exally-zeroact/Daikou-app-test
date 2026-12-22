// ★端末と node の 答え合わせ（parity・J3c-b1 v11b 要件6・2026-12-20）★
//   定め＝C:/Users/zeroa/reports/daikome_j3c_b1_v11b_2026-12-20.md 要件6
//   (a) 頁の RUNHASH（J4a RUN6：business・registry・kotae・tile・sochi・io の 字の sha256）＝runOf(押した 木＝HEAD)
//   (b) 頁は 配った jusho-io.js（DecompressionStream・crypto.subtle）＋sochi で 3県を 端末の 道（prepGi・prepHdr・addLeaf）で 揃え、300 点を answer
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
  // J4b1 要件5：端末と 同じ 道（scripts/jusho-michi.js）
  const MICHI = require(path.join(ROOT, 'scripts', 'jusho-michi.js'));
  const ks = FX.kakuBinSha;
  const bin = fs.readFileSync(path.join(ROOT, 'parity-dl', 'kaku.bin'));
  expect(sha(bin), 'kaku.bin の sha').toBe(ks);
  const tl = {};
  for (const p of PREFS3) tl[p] = new Uint8Array(buf[`tile-${p}.dkjt`]);
  const ld = await MICHI.loadAll(
    S,
    TL,
    io,
    { set: ks.slice(0, 16), gen: 1 },
    new Uint8Array(bin),
    ks,
    tl
  );
  expect(ld.ok, `node loadAll ${ld.p || ''} ${ld.why || ''}`).toBe(true);
  return PTS.pts.map((q) => {
    const r = S.answer({ lat: q.la / 1e5, lng: q.lo / 1e5 }, ld.ready);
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
    async ({ pts, prefs, ks }) => {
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
      // J4b1 要件5：端末の 道（scripts/jusho-michi.js と 同じ 手順を ここに）
      const S = JushoSochi;
      const TL = JushoTile;
      const tag = { set: ks.slice(0, 16), gen: 1 };
      const ready = S.newReady(tag.set, tag.gen);
      const why = {};
      const g = await S.prepGi(await get('kaku.bin'), ks, JushoIo, tag);
      why.kaku = g.ok && S.accept(ready, g) ? 'ok' : g.why || 'accept';
      // 1県を 揃える。読めない＝その 訳（'ok' 以外は 下の expect で 赤）
      const one = async (p) => {
        const buf = await get('tile-' + p + '.dkjt');
        const len = TL.hdrEnd(buf.subarray(0, 12));
        if (len == null) return 'hdr';
        const head = buf.subarray(0, len);
        const want = { sha: await JushoIo.sha256(head), len: len };
        const pr = await S.prepHdr(p, head, want, JushoIo, tag);
        if (!pr.ok || !S.accept(ready, pr)) return pr.why || 'accept';
        for (let li = 0; li < pr.h.leaves.length; li++) {
          const rg = TL.leafRange(pr.h, li);
          const r = await S.addLeaf(pr, li, buf.subarray(rg[0], rg[0] + rg[1]), JushoIo);
          if (!r.ok || !S.accept(ready, r)) return (r.why || 'accept') + ':' + li;
        }
        return 'ok';
      };
      for (const p of prefs) why[p] = await one(p);
      const ans = pts.map((q) => {
        const r = S.answer({ lat: q.la / 1e5, lng: q.lo / 1e5 }, ready);
        return { ok: r.ok, why: r.why || null, town: r.ok ? r.town : null };
      });
      return { run, why, ans };
    },
    { pts: PTS.pts, prefs: PREFS3, ks: FX.kakuBinSha }
  );

  expect(got.run, 'RUNHASH＝runOf(HEAD)').toEqual(want);
  expect(got.why.kaku, '端末 prepGi').toBe('ok');
  for (const p of PREFS3) expect(got.why[p], `端末 prepHdr／addLeaf ${p}`).toBe('ok');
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
