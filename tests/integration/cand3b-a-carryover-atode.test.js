'use strict';
/* global vi */
// ============================================================
// ★CAND3b-A（2026-12-19）持ち越しの 確認は 走行中・精算中に 出さず、空車に 戻ってから 訊く／
//   30日の 掃除は 今の 業務（終えて 再開できる 物も）を 始めた 日の 鍵を 消さない★
//   紙＝C:/Users/zeroa/reports/daikome_cand3b_A_v5.md
//   本物の index.html から 関数を 抜いて 動かす（字の 有る無しでなく 呼ばれた 回数・残った 鍵で 見る）
// ============================================================
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CO = require(path.join(ROOT, 'js', 'carryover.js'));

function extractFn(name) {
  const start = HTML.indexOf('function ' + name + '(');
  if (start < 0) throw new Error(name + ' 未検出');
  const braceStart = HTML.indexOf('{', start);
  let depth = 0;
  for (let i = braceStart; i < HTML.length; i++) {
    const c = HTML[i];
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return HTML.slice(start, i + 1);
    }
  }
  throw new Error(name + ' の閉じ括弧未検出');
}

function makeLS() {
  const store = Object.create(null);
  return {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => {
      store[k] = String(v);
    },
    removeItem: (k) => {
      delete store[k];
    },
    key: (i) => Object.keys(store)[i] || null,
    get length() {
      return Object.keys(store).length;
    },
  };
}

const H = 60 * 60 * 1000;
const DAY = 24 * H;

// 持ち越しの 3つの 関数を 1つの 場で 動かす（appState は 外から 変えられる）
function makeCarry(startTime) {
  const calls = { confirm: 0, end: 0, sync: 0 };
  const timers = [];
  const env = {
    appState: 'idle',
    window: {
      confirm: () => {
        calls.confirm++;
        return true;
      },
    },
    Business: {
      getState: () => ({ active: true, ended: false, start_time: startTime }),
      end: () => {
        calls.end++;
      },
    },
  };
  const src =
    extractFn('_carryOverMatsu') +
    '\n' +
    extractFn('_carryOverAtodeKiku') +
    '\n' +
    extractFn('_askCarryOver') +
    '\nreturn { ask: _askCarryOver, atode: _carryOverAtodeKiku };';
  const fn = new Function(
    'env',
    'window',
    'Business',
    'CarryOver',
    'setTimeout',
    '_syncAfterEnd',
    'showScreen',
    'dlog',
    'with (env) {' + src + '}'
  );
  const api = fn(
    env,
    env.window,
    env.Business,
    CO,
    (f) => timers.push(f),
    () => calls.sync++,
    () => {},
    () => {}
  );
  return {
    env,
    calls,
    ask: api.ask,
    atode: api.atode,
    runTimers() {
      while (timers.length) timers.shift()();
    },
  };
}

describe('★走行中・精算中は 持ち越しの 確認を 出さない（S2）★', () => {
  // ★時計を 日本の 昼12時に 止める★（12-19 夜21時過ぎに 落ちた＝今から 21時間前が 同じ日に なり 持ち越しに ならない）
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 19, 3, 0, 0))); // 日本の 昼12時（CI は UTC）
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  it('走行中＋業務開始から21時間で 起動 → confirm 0回・Business.end 0回', () => {
    const c = makeCarry(Date.now() - 21 * H);
    c.env.appState = 'driving';
    c.ask();
    c.runTimers();
    expect(c.calls.confirm).toBe(0);
    expect(c.calls.end).toBe(0);
  });

  it('精算中（fare）でも 出さない', () => {
    const c = makeCarry(Date.now() - 30 * H);
    c.env.appState = 'fare';
    c.ask();
    c.runTimers();
    expect(c.calls.confirm).toBe(0);
  });

  it('★空車に 戻ったら 1回 訊く★（OK → Business.end 1回）', () => {
    const c = makeCarry(Date.now() - 21 * H);
    c.env.appState = 'driving';
    c.ask();
    c.runTimers();
    c.env.appState = 'idle';
    c.atode();
    c.runTimers();
    expect(c.calls.confirm).toBe(1);
    expect(c.calls.end).toBe(1);
    // 2度目の 空車では もう 訊かない（旗は 1回で 下りる）
    c.atode();
    c.runTimers();
    expect(c.calls.confirm).toBe(1);
  });

  it('1.5秒 待つ 間に 代行を 始めた → 出さず、空車に 戻ってから 1回', () => {
    const c = makeCarry(Date.now() - 25 * H);
    c.env.appState = 'idle';
    c.ask();
    c.env.appState = 'driving';
    c.runTimers();
    expect(c.calls.confirm).toBe(0);
    c.env.appState = 'idle';
    c.atode();
    c.runTimers();
    expect(c.calls.confirm).toBe(1);
  });

  it('20時間 未満なら 走行中に 起動しても 精算後も 0回', () => {
    const c = makeCarry(Date.now() - 10 * H);
    c.env.appState = 'driving';
    c.ask();
    c.runTimers();
    c.env.appState = 'idle';
    c.atode();
    c.runTimers();
    expect(c.calls.confirm).toBe(0);
  });

  it('空車で 起動（走行 無し）→ 今まで 通り 起動時に 1回', () => {
    const c = makeCarry(Date.now() - 25 * H);
    c.ask();
    c.runTimers();
    expect(c.calls.confirm).toBe(1);
  });

  it('★精算（onIdle）と 取消（onCancelTrip）は 空車に した 後で 訊く★', () => {
    for (const name of ['onIdle', 'onCancelTrip']) {
      const body = extractFn(name);
      const idle = body.indexOf("appState = 'idle'");
      const kiku = body.indexOf('_carryOverAtodeKiku()');
      expect(idle, name).toBeGreaterThan(-1);
      expect(kiku, name + ' が 後に 回した 確認を 訊いていない').toBeGreaterThan(idle);
    }
  });
});

describe('★30日の 掃除は 今の 業務を 始めた 日の 鍵を 消さない（S4）★', () => {
  const dayKey = (ms) => 'daikou_history_' + new Date(ms).toDateString();
  const run = (ls) =>
    new Function(
      'localStorage',
      'dlog',
      extractFn('cleanOldHistoryKeys') + '\nreturn cleanOldHistoryKeys;'
    )(ls, () => {})();

  it('業務 中（active）・31日前に 始めた → その 日の 鍵が 残る', () => {
    const st = Date.now() - 31 * DAY;
    const ls = makeLS();
    ls.setItem('daikou_business_state', JSON.stringify({ active: true, start_time: st }));
    ls.setItem(dayKey(st), JSON.stringify([{ distance_m: 3000, fare: 2100 }]));
    run(ls);
    expect(ls.getItem(dayKey(st))).not.toBeNull();
  });

  it('★終えた（ended・start_time 有り＝再開できる）31日前の 業務でも 残る★', () => {
    const st = Date.now() - 31 * DAY;
    const ls = makeLS();
    ls.setItem(
      'daikou_business_state',
      JSON.stringify({ active: false, ended: true, start_time: st })
    );
    ls.setItem(dayKey(st), JSON.stringify([{ distance_m: 3000, fare: 2100 }]));
    run(ls);
    expect(ls.getItem(dayKey(st))).not.toBeNull();
  });

  it('他の 31日前の 鍵は 今まで 通り 消える', () => {
    const st = Date.now() - 31 * DAY;
    const other = Date.now() - 40 * DAY;
    const ls = makeLS();
    ls.setItem('daikou_business_state', JSON.stringify({ active: true, start_time: st }));
    ls.setItem(dayKey(other), '[]');
    run(ls);
    expect(ls.getItem(dayKey(other))).toBeNull();
  });

  it('start_time が null・業務の 控えが 壊れた 字 → 31日前の 鍵は 消える（今と 同じ）', () => {
    const st = Date.now() - 31 * DAY;
    for (const bs of [JSON.stringify({ active: false, start_time: null }), '{壊れた', null]) {
      const ls = makeLS();
      if (bs != null) ls.setItem('daikou_business_state', bs);
      ls.setItem(dayKey(st), '[]');
      run(ls);
      expect(ls.getItem(dayKey(st))).toBeNull();
    }
  });

  it('呼ぶ 順は 今の まま（掃除は 業務の 読み込みより 前＝自分で 読む 訳）', () => {
    expect(HTML.indexOf('cleanOldHistoryKeys();')).toBeGreaterThan(-1);
    expect(HTML.indexOf('cleanOldHistoryKeys();')).toBeLessThan(HTML.indexOf('Business.load();'));
  });
});
