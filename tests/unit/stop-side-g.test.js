// ★RSLOG-B 試験 g（止め7）★ 押した 時の 町名は RSLOG-B の 前と 1字も 同じ。
//   正解 tests/fixtures/stop-side-addr-20.json は 6c2662280 の js/business.js で 固めた（STOPSIDE_GEN=1 で 作り直す＝入れる 前の 木で だけ）。
const fs = require('fs');
const path = require('path');
const { S, run } = require('./stop-side-scenarios.cjs');

const ROOT = path.join(__dirname, '..', '..');
const FIX = path.join(ROOT, 'tests/fixtures/stop-side-addr-20.json');
const POLY = fs.readFileSync(path.join(ROOT, 'data/town-polygons-ehime.js'), 'utf8');
function setup() {
  global.window = {};
  new Function('window', POLY)(global.window);
  const p = path.join(ROOT, 'js', 'business.js');
  delete require.cache[require.resolve(p)];
  return require(p);
}

describe('★押した 時の 町名は 1字も 変わらない（20本）★', () => {
  afterEach(() => {
    delete global.window;
    vi.useRealTimers();
  });
  const got = [];
  it.each(S.map((s, i) => [i, s.name]))('%i %s', (i) => {
    vi.useFakeTimers();
    const B = setup();
    const a = run(B, vi, S[i]);
    got[i] = { name: S[i].name, press: S[i].press, addr: a == null ? null : a };
    if (!process.env.STOPSIDE_GEN) {
      const want = JSON.parse(fs.readFileSync(FIX, 'utf8'));
      expect(want.length).toBe(20);
      expect(got[i]).toEqual(want[i]);
    }
  });
  it('20本・町名の 違いが 在る（空回りで ない）', () => {
    if (process.env.STOPSIDE_GEN) fs.writeFileSync(FIX, JSON.stringify(got, null, 1) + '\n');
    const want = JSON.parse(fs.readFileSync(FIX, 'utf8'));
    expect(S.length).toBe(20);
    expect(new Set(want.map((w) => w.addr)).size).toBeGreaterThanOrEqual(2);
  });
});
