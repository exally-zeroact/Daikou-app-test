// tests/unit/verup-sw.test.js
// ★VERUP 2026-12-19★ sw.js の install の 最後の 判断（定め reports/daikome_verup_sadame_v2 §1・§3）
//   ・見ている 画面が 1つでも DK_BAND に yes → skipWaiting しない（画面が 帯／自分で 入れ替える）
//   ・0件・答え無し → 今まで通り skipWaiting（答えない 古い画面は 今の 形に 倒れる）
//   ・matchAll に includeUncontrolled:true を 渡す（無いと 0件＝帯が 永久に 出ない・v1 止め1）
//   ・SKIP_WAITING で 着る・DK_STATE で install 済みかを 返す
//   本物の SW での 数は tests/e2e/verup-ban.spec.js（install 中の matchAll の 数 > 0）。
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SRC = fs.readFileSync(path.join(__dirname, '..', '..', 'sw.js'), 'utf8');

// clients＝[{kotae:'yes'|'no'|'damari'}]
function tateru(clients, hajime = false) {
  const h = {};
  const out = { skip: 0, matchArg: null, kiita: 0 };
  class MessageChannel {
    constructor() {
      const p1 = { onmessage: null };
      const p2 = {
        postMessage: function (d) {
          if (p1.onmessage) p1.onmessage({ data: d });
        },
      };
      this.port1 = p1;
      this.port2 = p2;
    }
  }
  const cache = {
    add: () => Promise.resolve(),
    addAll: () => Promise.resolve(),
  };
  const self = {
    addEventListener: (na, fn) => {
      h[na] = fn;
    },
    skipWaiting: () => {
      out.skip++;
      return Promise.resolve();
    },
    clients: {
      matchAll: (arg) => {
        out.matchArg = arg;
        return Promise.resolve(
          clients.map((c) => ({
            postMessage: (m, ports) => {
              out.kiita++;
              if (m.type !== 'DK_BAND') return;
              if (c.kotae === 'yes') ports[0].postMessage({ type: 'DK_BAND', yes: true });
              if (c.kotae === 'no') ports[0].postMessage({ type: 'DK_BAND', yes: false });
            },
          }))
        );
      },
      claim: () => Promise.resolve(),
    },
    registration: hajime ? { active: null } : { active: {} },
    location: { origin: 'http://x' },
  };
  const ctx = {
    self,
    caches: { open: () => Promise.resolve(cache), keys: () => Promise.resolve([]) },
    Request: function (u) {
      this.url = u;
    },
    MessageChannel,
    setTimeout,
    clearTimeout,
    console,
    URL,
    Response: function () {},
    fetch: () => Promise.reject(new Error('no')),
  };
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  return { h, out };
}

async function install(t) {
  let p = null;
  t.h.install({
    waitUntil: (x) => {
      p = x;
    },
  });
  await p;
}

describe('VERUP sw.js install の 判断', () => {
  it('yes が 1つ → skipWaiting しない（帯で 待つ）', async () => {
    const t = tateru([{ kotae: 'damari' }, { kotae: 'yes' }]);
    await install(t);
    expect(t.out.skip).toBe(0);
    expect(t.out.kiita).toBe(2);
  });
  it('初めての install（前の版が 無い）→ 訊かずに すぐ skipWaiting（1秒 待たない）', async () => {
    const t = tateru([{ kotae: 'yes' }], true);
    await install(t);
    expect(t.out.skip).toBe(1);
    expect(t.out.kiita).toBe(0);
  });
  it('0件 → 今まで通り skipWaiting', async () => {
    const t = tateru([]);
    await install(t);
    expect(t.out.skip).toBe(1);
  });
  it('答え無し（古い画面・凍った画面）→ 1秒で 打ち切り skipWaiting', async () => {
    const t = tateru([{ kotae: 'damari' }, { kotae: 'damari' }]);
    const t0 = Date.now();
    await install(t);
    expect(t.out.skip).toBe(1);
    // ★同時に 訊く★（1つずつ だと 2秒）
    expect(Date.now() - t0).toBeLessThan(1900);
  });
  it('no だけ → skipWaiting', async () => {
    const t = tateru([{ kotae: 'no' }]);
    await install(t);
    expect(t.out.skip).toBe(1);
  });
  it('matchAll に includeUncontrolled:true と type:window を 渡す', async () => {
    const t = tateru([]);
    await install(t);
    expect(t.out.matchArg).toEqual({ type: 'window', includeUncontrolled: true });
  });
  it('SKIP_WAITING で 着る・DK_STATE は install 済みと 版を 返す', async () => {
    const t = tateru([{ kotae: 'yes' }]);
    let st = null;
    const port = {
      postMessage: (d) => {
        st = d;
      },
    };
    t.h.message({ data: { type: 'DK_STATE' }, ports: [port] });
    expect(st.done).toBe(false);
    await install(t);
    t.h.message({ data: { type: 'DK_STATE' }, ports: [port] });
    expect(st.done).toBe(true);
    expect(st.ver).toMatch(/^daikome-/);
    expect(st.kiita).toBe(1);
    expect(t.out.skip).toBe(0);
    t.h.message({ data: { type: 'SKIP_WAITING' } });
    expect(t.out.skip).toBe(1);
  });
});
