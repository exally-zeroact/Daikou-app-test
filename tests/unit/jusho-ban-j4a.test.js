// ★J4a（RUN6・meta v3・本番の 口・鍵）の 試験★ 2026-12-21
//   定め＝C:/Users/zeroa/reports/daikome_j4a_v2_2026-12-21.md（## Tests）・hdrEnd は daikome_j4b1_v4 要件1
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { createRequire } from 'module';
import * as B from '../../scripts/jusho-ban.mjs';
import * as R from '../../scripts/jusho-run.mjs';

const require = createRequire(import.meta.url);
const TL = require('../../js/jusho-tile.js');
const ROOT = path.resolve(__dirname, '..', '..');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const srcs = Object.fromEntries(Object.entries(R.RUN_PATHS).map(([k, p]) => [k, read(p)]));

function head12(hl, magic = 'DKJT', v = 1) {
  const b = Buffer.alloc(12);
  b.write(magic, 0, 'latin1');
  b.writeUInt32LE(v, 4);
  b.writeUInt32LE(hl, 8);
  return b;
}

describe('要件1 RUN6', () => {
  it('RUN は 6部品・business の 本体を 1バイト 変える → business だけ 違う', () => {
    expect(R.RUN_PARTS).toEqual(['business', 'registry', 'kotae', 'tile', 'sochi', 'io']);
    const a = R.runOfSrcs(srcs);
    expect(Object.keys(a).sort()).toEqual(['business', 'io', 'kotae', 'registry', 'sochi', 'tile']);
    const i = srcs.business.indexOf('_pickLiveAddrPos: _pickLiveAddrPos');
    expect(i).toBeGreaterThan(0);
    const b = R.runOfSrcs({
      ...srcs,
      business: srcs.business.replace(
        '_pickLiveAddrPos: _pickLiveAddrPos',
        '_pickLiveAddrPos:  _pickLiveAddrPos'
      ),
    });
    expect(b.business).not.toBe(a.business);
    for (const k of ['registry', 'tile', 'sochi', 'io']) expect(b[k]).toBe(a[k]);
    const c = R.runOfSrcs({
      ...srcs,
      registry: srcs.registry.replace("'use strict';", "'use strict'; "),
    });
    expect(c.registry).not.toBe(a.registry);
    expect(c.business).toBe(a.business);
  });
  it('__src は node の require でも 在る（端末と 同じ 包みの 字）', () => {
    const Bz = require('../../js/business.js');
    expect(typeof Bz.__src).toBe('string');
    expect(Bz.__src.startsWith('function () {')).toBe(true);
    const m = R.loadRun(srcs);
    expect(m.business.__src).toBe(Bz.__src);
    expect(typeof m.registry.__src).toBe('string');
    expect(m.registry.__src.startsWith('function RegistryF(global)')).toBe(true);
  });
  it('__src が 無い business（今の 本番の 形）＝RUN は 止める', () => {
    const old = srcs.business.replace('Business.__src = BusinessF.toString();', '');
    expect(() => R.runOfSrcs({ ...srcs, business: old })).toThrow(/__src.*business/);
  });
});

describe('TL.hdrEnd（J4b1 v4 要件1）', () => {
  it('12＋hl・hl は 1..1MB・形が 違えば null', () => {
    expect(TL.hdrEnd(head12(100))).toBe(112);
    expect(TL.hdrEnd(head12(1048576))).toBe(12 + 1048576);
    expect(TL.hdrEnd(head12(1048577))).toBe(null);
    expect(TL.hdrEnd(head12(0))).toBe(null);
    expect(TL.hdrEnd(head12(100, 'XKJT'))).toBe(null);
    expect(TL.hdrEnd(head12(100, 'DKJT', 2))).toBe(null);
    expect(TL.hdrEnd(head12(100).subarray(0, 11))).toBe(null);
  });
  it('parseHeader の base と 同じ 位置', () => {
    const h = Buffer.from(JSON.stringify({ v: 1, towns: ['x'], leaves: [] }));
    const buf = Buffer.concat([head12(h.length), h, Buffer.from('zz')]);
    expect(TL.hdrEnd(buf.subarray(0, 12))).toBe(TL.parseHeader(buf).base);
  });
});

describe('要件1・2 meta v3 の hdr', () => {
  it('hdr＝タイルごと {sha: 頭の バイト [0,len) の sha256, len}', () => {
    const bufs = {};
    for (const n of B.NAMES.filter((x) => x.endsWith('.dkjt'))) {
      const h = Buffer.from(JSON.stringify({ v: 1, towns: [n], leaves: [] }));
      bufs[n] = Buffer.concat([head12(h.length), h, Buffer.from('leaf-' + n)]);
    }
    const hdr = B.hdrOf(bufs);
    expect(Object.keys(hdr).length).toBe(47);
    const n0 = 'tile-01.dkjt' in hdr ? 'tile-01.dkjt' : Object.keys(hdr)[0];
    const len = TL.hdrEnd(bufs[n0].subarray(0, 12));
    expect(hdr[n0]).toEqual({ sha: sha(bufs[n0].subarray(0, len)), len });
    // 塊だけ 変える → hdr は 同じ／頭を 変える → 違う
    const b2 = { ...bufs, [n0]: Buffer.concat([bufs[n0].subarray(0, len), Buffer.from('other')]) };
    expect(B.hdrOf(b2)[n0]).toEqual(hdr[n0]);
    const bad = { ...bufs, [n0]: Buffer.from('not a tile') };
    expect(() => B.hdrOf(bad)).toThrow(/hdrEnd/);
  });
  it('v1／v2 の meta＝古い（tsukau・miru・modosu は 通さない）', () => {
    const run = { business: 'a', registry: 'b', kotae: 'c', tile: 'd', sochi: 'e', io: 'f' };
    for (const v of [1, 2]) expect(() => B.checkMetaRun({ v, run }, run)).toThrow(/古い/);
  });
});

describe('要件3 junbi の probe（客の 鍵で 書けたら exit3）', () => {
  const fake = (status, text) => async () => ({ status, text: async () => text });
  it('客の 鍵で 書けた（200）＝止め', async () => {
    await expect(B.probe('https://x', 'anon', fake(200, '{"Key":"jusho/probe"}'))).rejects.toThrow(
      /書けて しまう/
    );
  });
  it('RLS で 断られた（403）＝通る・置き場 無し（404）＝止め', async () => {
    await expect(
      B.probe(
        'https://x',
        'anon',
        fake(
          400,
          '{"statusCode":"403","error":"Unauthorized","message":"new row violates row-level security policy"}'
        )
      )
    ).resolves.toBe(400);
    await expect(
      B.probe('https://x', 'anon', fake(404, '{"message":"Bucket not found"}'))
    ).rejects.toThrow(/無い/);
  });
  it('Mon の code は 3', async () => {
    const e = await B.probe('https://x', 'anon', fake(200, 'ok')).catch((x) => x);
    expect(e.code).toBe(3);
  });
});

describe('要件4 本番の 鍵', () => {
  it('紙が 無い＝道を 書いて 止める・空＝止める', () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'dk-key-'));
    try {
      expect(() => B.keyOf('prod', d)).toThrow(new RegExp(`.dk-storage-prod`));
      fs.writeFileSync(path.join(d, '.dk-storage-prod'), '  \n');
      expect(() => B.keyOf('prod', d)).toThrow(/空/);
      fs.writeFileSync(path.join(d, '.dk-storage-prod'), 'k1\n');
      expect(B.keyOf('prod', d)).toBe('k1');
    } finally {
      fs.rmSync(d, { recursive: true, force: true });
    }
  });
});
