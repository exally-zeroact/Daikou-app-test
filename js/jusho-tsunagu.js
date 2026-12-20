// ============================================================
// 住所の 置き場の 繋ぎ（J4b2 v4・2026-12-21）＝バイトを 運ぶ だけ（確かめと 選びは 全部 jusho-sochi.js）
//   定め＝C:/Users/zeroa/reports/daikome_j4b2_v4_2026-12-21.md（要件2〜5）
//
// create(env) → {setMeta(set, meta), off(), tick(), onTrip(), hidden(), answer(sp), start(), stop(), _st}
//   env＝{fetch, caches, ls, now, setTimeout, clearTimeout, base, io, report(msg, tags), visible(), pos(), trip()}
//     pos()＝{lat, lng, at(ms)}（生の 位置・at が 60秒より 古い → 寄せ直さない）／trip()＝今の 便（無い＝null）
//   2 CACHE：箱 'jusho-f' 1つ。鍵＝https://jusho.cache/<fileSha>/<始め>-<長さ>（kaku＝<sha>/0-all）
//     値＝確かめ済みの バイトの new Response（206 は 入れない）。読み戻し → sochi で 確かめ直し → 悪い → 消して 取り直す
//     上限 40MB：超えたら 一番 前に 使った 葉の 鍵から 消す（使った 時は localStorage 'jusho-f-lru'）
//     一式が 変わる → 今の meta に 無い sha の 鍵を 消す（kaku は sha が 同じなら 残る）
//   3 FETCH：Range GET。206 で 本体の 長さ＝頼んだ 長さ の 時だけ（超えたら 読むのを やめる）。他 → why 'range'
//     同時に 4本まで。落ちた 所 → 30・60・120・300秒 待って もう一度（300秒が 上限）
//   4 SCHEDULE：見えている 間 5秒ごと。生の 位置が 60秒 以内 の 時だけ 中心に する。
//     中心から 500m 動いた・窓（±1.5km）に 無い 葉が 在る → 取り直す。kaku（5.1MB）は 便が 無い 時だけ 取って 読む。
//     kaku の 途中で 便が 始まる → やめる（AbortController＋世代）・便が 終わったら もう一度。隠れた → GET を 全部 やめる
//   5 SENTRY：'jusho-prepare-start'（その 一式で 最初の prepGi の 前）・'jusho-why'（why×一式×日 に 1回・ls）
//   ★送る 物 自体（Sentry へ）は J4c が report に 入れる★ ここは 呼ぶ だけ
// ============================================================
/* global module, require */
(function (root, factory) {
  'use strict';
  let api;
  if (typeof module !== 'undefined' && module.exports) {
    api = factory(require('./jusho-sochi.js'), require('./jusho-tile.js'));
    module.exports = api;
  } else {
    api = factory(root.JushoSochi, root.JushoTile);
    root.JushoTsunagu = api;
  }
  api.__src = factory.toString();
})(typeof self !== 'undefined' ? self : this, function (S, TL) {
  'use strict';

  if (!S || typeof S.prepHdr !== 'function')
    throw new Error('jusho-tsunagu: jusho-sochi.js が 無い');
  if (!TL || typeof TL.leafRange !== 'function')
    throw new Error('jusho-tsunagu: jusho-tile.js が 無い');

  const CACHE = 'jusho-f';
  const KEY_HOST = 'https://jusho.cache/';
  const LRU_LS = 'jusho-f-lru';
  const WHY_LS = 'jusho-why-sent';
  const CAP_F = 40 * 1024 * 1024;
  const TICK = 5000;
  const FRESH = 60000;
  const MOVE = 500;
  const WIN_LA = 1348; // 1.5km ÷ 111.32km × 1e5（切り上げ）
  const RETRY = [30000, 60000, 120000, 300000];
  const MAXF = 4;
  const KAKU_MAX = 32 * 1024 * 1024;
  const WHYS = ['pointer', 'run', 'code', 'hdr', 'sha', 'kaku', 'range', 'killed', 'inflate'];

  function dist(a, b) {
    const R = 6371000;
    const r = Math.PI / 180;
    const dla = (b.lat - a.lat) * r;
    const dlo = (b.lng - a.lng) * r;
    const s =
      Math.sin(dla / 2) * Math.sin(dla / 2) +
      Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dlo / 2) * Math.sin(dlo / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
  }

  // 窓（±1.5km）の 箱（1e-5 度の 整数）
  function winBox(q) {
    const c = Math.cos(((q.la / 1e5) * Math.PI) / 180);
    const d = Math.ceil(WIN_LA / Math.max(c, 0.1));
    return [q.la - WIN_LA, q.la + WIN_LA, q.lo - d, q.lo + d];
  }

  function ckey(sha, start, len) {
    return KEY_HOST + sha + '/' + start + '-' + len;
  }
  function keyParts(k) {
    const m = /^https:\/\/jusho\.cache\/([0-9a-f]{64})\/(\d+)-(\d+|all)$/.exec(String(k));
    if (!m) return null;
    return { sha: m[1], start: +m[2], len: m[3] === 'all' ? null : +m[3] };
  }
  function abortErr() {
    const e = new Error('aborted');
    e.name = 'AbortError';
    return e;
  }
  function dayOf(ms) {
    const d = new Date(ms);
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }

  function create(env) {
    const io = env.io;
    const st = {
      set: null,
      meta: null,
      gen: 0,
      ready: null,
      ctl: null,
      kakuCtl: null,
      center: null,
      complete: false,
      busy: false,
      fail: {},
      started: {},
      timer: null,
      lru: null,
    };
    const AC =
      env.AbortController || (typeof AbortController !== 'undefined' ? AbortController : null);
    const newCtl = function () {
      return AC
        ? new AC()
        : {
            signal: { aborted: false },
            abort: function () {
              this.signal.aborted = true;
            },
          };
    };
    st.ctl = newCtl();

    // ---------- 送り（5）----------
    function report(msg, tags) {
      try {
        if (typeof env.report === 'function') env.report(msg, tags || {});
      } catch (e) {
        /* 送りが 落ちても 動きは 止めない */
      }
    }
    function lsGet(k) {
      try {
        return env.ls ? JSON.parse(env.ls.getItem(k) || 'null') : null;
      } catch (e) {
        return null;
      }
    }
    function lsSet(k, v) {
      try {
        if (env.ls) env.ls.setItem(k, JSON.stringify(v));
      } catch (e) {
        /* 一杯 → 黙る */
      }
    }
    function whyOnce(why) {
      if (WHYS.indexOf(why) < 0 || !st.set) return;
      const day = dayOf(env.now());
      const k = why + '|' + st.set + '|' + day;
      const m = lsGet(WHY_LS) || {};
      if (m[k]) return;
      const keep = {};
      for (const x of Object.keys(m)) if (x.slice(-day.length - 1) === '|' + day) keep[x] = 1;
      keep[k] = 1;
      lsSet(WHY_LS, keep);
      report('jusho-why', { 'jusho.why': why, 'jusho.set': st.set });
    }

    // ---------- 箱（2）----------
    function lru() {
      if (!st.lru) {
        const m = lsGet(LRU_LS);
        st.lru = m && typeof m === 'object' ? m : {};
      }
      return st.lru;
    }
    function lruSave() {
      lsSet(LRU_LS, lru());
    }
    function touch(k, n) {
      const m = lru();
      m[k] = [env.now(), n != null ? n : m[k] ? m[k][1] : 0];
    }
    async function cOpen() {
      try {
        return env.caches ? await env.caches.open(CACHE) : null;
      } catch (e) {
        return null;
      }
    }
    async function cGet(k) {
      try {
        const c = await cOpen();
        if (!c) return null;
        const r = await c.match(k);
        if (!r) return null;
        const b = new Uint8Array(await r.arrayBuffer());
        touch(k, b.length);
        return b;
      } catch (e) {
        return null;
      }
    }
    async function cDel(k) {
      delete lru()[k];
      try {
        const c = await cOpen();
        if (c) await c.delete(k);
      } catch (e) {
        /* 消えなくても 次の 読み戻しで 確かめ直す */
      }
    }
    async function cPut(k, b) {
      try {
        const c = await cOpen();
        if (!c) return;
        await c.put(k, new Response(b, { status: 200 }));
        touch(k, b.length);
        await trim();
      } catch (e) {
        /* 入らなくても 答えは 出る（次も 網から） */
      }
    }
    // 40MB を 超えたら 一番 前に 使った 葉（始め>0）から 消す
    async function trim() {
      const m = lru();
      let n = 0;
      const leaves = [];
      for (const k of Object.keys(m)) {
        n += m[k][1] || 0;
        const p = keyParts(k);
        if (p && p.start > 0) leaves.push(k);
      }
      if (n > CAP_F) {
        leaves.sort(function (a, b) {
          return m[a][0] - m[b][0] || (a < b ? -1 : 1);
        });
        for (let i = 0; i < leaves.length && n > CAP_F; i++) {
          n -= m[leaves[i]][1] || 0;
          await cDel(leaves[i]);
        }
      }
      lruSave();
    }
    // 一式が 変わった：今の meta に 無い sha の 鍵を 消す
    async function cleanup(meta) {
      try {
        const keep = {};
        for (const nm of Object.keys(meta.files || {})) keep[meta.files[nm]] = 1;
        const c = await cOpen();
        const m = lru();
        if (c) {
          const ks = await c.keys();
          for (const r of ks) {
            const u = typeof r === 'string' ? r : r.url;
            const p = keyParts(u);
            if (!p || !keep[p.sha]) await cDel(u);
            else if (!m[u]) m[u] = [0, p.len || 0];
          }
        }
        for (const k of Object.keys(m)) {
          const p = keyParts(k);
          if (!p || !keep[p.sha]) delete m[k];
        }
        lruSave();
      } catch (e) {
        /* 消せなくても 鍵は sha で 分かれている */
      }
    }

    // ---------- 網（3）----------
    let inFlight = 0;
    const waitQ = [];
    function slot() {
      if (inFlight < MAXF) {
        inFlight++;
        return Promise.resolve();
      }
      return new Promise(function (r) {
        waitQ.push(r);
      });
    }
    function free() {
      const nx = waitQ.shift();
      if (nx) nx();
      else inFlight--;
    }
    async function readBody(res, max, signal) {
      if (!res.body || typeof res.body.getReader !== 'function') {
        const b = new Uint8Array(await res.arrayBuffer());
        return b.length > max ? null : b;
      }
      const rd = res.body.getReader();
      const parts = [];
      let n = 0;
      for (;;) {
        if (signal && signal.aborted) {
          try {
            rd.cancel();
          } catch (e) {
            /* */
          }
          throw abortErr();
        }
        const x = await rd.read();
        if (x.done) break;
        if (n + x.value.length > max) {
          try {
            rd.cancel();
          } catch (e) {
            /* */
          }
          return null;
        }
        parts.push(x.value);
        n += x.value.length;
      }
      const out = new Uint8Array(n);
      let o = 0;
      for (const p of parts) {
        out.set(p, o);
        o += p.length;
      }
      return out;
    }
    function cancelBody(res) {
      try {
        if (res && res.body && typeof res.body.cancel === 'function') res.body.cancel();
      } catch (e) {
        /* */
      }
    }
    // len＝null → 丸ごと（kaku・200）／len → Range（206 と 長さ だけ）
    async function get(url, start, len, signal) {
      await slot();
      try {
        if (signal.aborted) throw abortErr();
        const opt = { signal: signal, cache: 'no-store' };
        if (len != null) opt.headers = { Range: 'bytes=' + start + '-' + (start + len - 1) };
        const res = await env.fetch(url, opt);
        if (len != null) {
          if (res.status !== 206) {
            cancelBody(res);
            return { ok: false, why: 'range' };
          }
          const b = await readBody(res, len, signal);
          if (!b || b.length !== len) return { ok: false, why: 'range' };
          return { ok: true, bytes: b };
        }
        if (res.status !== 200) {
          cancelBody(res);
          return { ok: false, why: null };
        }
        const b = await readBody(res, KAKU_MAX, signal);
        if (!b) return { ok: false, why: 'kaku' };
        return { ok: true, bytes: b };
      } finally {
        free();
      }
    }
    function waiting(fk) {
      const f = st.fail[fk];
      return !!f && env.now() < f.at;
    }
    function markFail(fk) {
      const f = st.fail[fk] || { n: 0 };
      st.fail[fk] = { n: f.n + 1, at: env.now() + RETRY[Math.min(f.n, RETRY.length - 1)] };
    }

    // 箱 → 確かめ（悪い → 消して 網）→ 網 → 確かめ → 箱へ。返り＝sochi の r か {ok:false, why|aborted|wait}
    async function obtain(sha, start, len, signal, check) {
      const k = ckey(sha, start, len == null ? 'all' : len);
      const cb = await cGet(k);
      if (cb) {
        const r = await check(cb);
        if (r && r.ok) return r;
        await cDel(k);
      }
      if (signal.aborted) return { ok: false, aborted: true };
      const url = env.base + sha;
      const fk = url + '#' + start;
      if (waiting(fk)) return { ok: false, wait: true };
      let g;
      try {
        g = await get(url, start, len, signal);
      } catch (e) {
        if (signal.aborted || (e && e.name === 'AbortError')) return { ok: false, aborted: true };
        markFail(fk);
        return { ok: false };
      }
      if (!g.ok) {
        markFail(fk);
        if (g.why) whyOnce(g.why);
        return g;
      }
      const r = await check(g.bytes);
      if (!r || !r.ok) {
        markFail(fk);
        if (r && r.why) whyOnce(r.why);
        return r || { ok: false };
      }
      delete st.fail[fk];
      await cPut(k, g.bytes);
      return r;
    }

    // ---------- 読む（4）----------
    async function loadKaku() {
      const gen = st.gen;
      const ready = st.ready;
      const sha = st.meta.files['kaku.json'];
      if (!sha) {
        whyOnce('kaku');
        return;
      }
      if (!st.started[st.set]) {
        st.started[st.set] = 1;
        report('jusho-prepare-start', { 'jusho.set': st.set });
      }
      const kc = newCtl();
      st.kakuCtl = kc;
      // fetch には 本物の signal（どちらで 止めても 切る）
      const real = newCtl();
      const link = function () {
        try {
          real.abort();
        } catch (e) {
          /* */
        }
      };
      if (kc.signal.addEventListener) kc.signal.addEventListener('abort', link);
      if (st.ctl.signal.addEventListener) st.ctl.signal.addEventListener('abort', link);
      const signal = real.signal;
      try {
        const r = await obtain(sha, 0, null, signal, function (b) {
          return S.prepGi(b, sha, io, { set: ready.set, gen: ready.gen });
        });
        if (signal.aborted || gen !== st.gen) return;
        if (r && r.ok) S.accept(ready, r);
      } finally {
        if (st.kakuCtl === kc) st.kakuCtl = null;
      }
    }

    async function fill(q, gen, signal) {
      const ready = st.ready;
      const meta = st.meta;
      const B = winBox(q);
      const ps = TL.needBox(ready.gi.gi, B);
      const keep = new Set();
      let missing = false;
      for (let k = 0; k < ps.length; k++) {
        const p = ps[k];
        const nm = 'tile-' + p + '.dkjt';
        const sha = meta.files[nm];
        const want = meta.hdr && meta.hdr[nm];
        if (!sha || !want) {
          whyOnce('hdr');
          missing = true;
          continue;
        }
        let pr = ready.prep[p];
        if (pr) touch(ckey(sha, 0, want.len));
        else {
          const r = await obtain(sha, 0, want.len, signal, function (b) {
            return S.prepHdr(p, b, want, io, { set: ready.set, gen: ready.gen });
          });
          if (gen !== st.gen) return false;
          if (!r || !r.ok || !S.accept(ready, r)) {
            missing = true;
            continue;
          }
          pr = r;
        }
        const lis = TL.leavesBox(pr.h, B);
        await Promise.all(
          lis.map(async function (li) {
            keep.add(p + ':' + li);
            const rg = TL.leafRange(pr.h, li);
            if (!rg) {
              missing = true;
              return;
            }
            if (pr.leaf.has(li)) {
              touch(ckey(sha, rg[0], rg[1]));
              return;
            }
            const r = await obtain(sha, rg[0], rg[1], signal, function (b) {
              return S.addLeaf(pr, li, b, io);
            });
            if (gen !== st.gen) return;
            if (!r || !r.ok || !S.accept(ready, r)) missing = true;
          })
        );
        if (gen !== st.gen) return false;
      }
      S.fit(ready, q, S.CAP, keep);
      lruSave();
      return !missing;
    }

    function abortAll() {
      try {
        st.ctl.abort();
      } catch (e) {
        /* */
      }
      st.ctl = newCtl();
    }
    function abortKaku() {
      if (st.kakuCtl) {
        try {
          st.kakuCtl.abort();
        } catch (e) {
          /* */
        }
        st.kakuCtl = null;
      }
    }

    async function tick() {
      if (!st.meta || !st.ready) return;
      if (!env.visible()) {
        hidden();
        return;
      }
      if (env.trip()) abortKaku();
      if (st.busy) return;
      st.busy = true;
      const gen = st.gen;
      try {
        if (!st.ready.gi) {
          if (env.trip()) return;
          await loadKaku();
          if (gen !== st.gen || !st.ready || !st.ready.gi) return;
        }
        const pos = env.pos();
        if (!pos || !Number.isFinite(pos.at) || env.now() - pos.at > FRESH) return;
        const q = S.qOf(pos);
        if (!q) return;
        const moved = !st.center || dist(st.center, pos) > MOVE;
        if (!moved && st.complete) return;
        const ok = await fill(q, gen, st.ctl.signal);
        if (gen !== st.gen) return;
        st.center = { lat: pos.lat, lng: pos.lng };
        st.complete = ok;
      } catch (e) {
        /* 読めない＝not-ready＝今日の 住所（今の 本番の 道） */
      } finally {
        st.busy = false;
      }
    }

    function hidden() {
      abortKaku();
      abortAll();
    }
    function onTrip() {
      if (env.trip()) abortKaku();
    }

    function setMeta(set, meta) {
      if (!meta || meta.v !== 3 || typeof set !== 'string' || set === '' || !meta.files) {
        off();
        return false;
      }
      if (set === st.set && st.ready) return true;
      abortKaku();
      abortAll();
      st.gen++;
      st.set = set;
      st.meta = meta;
      st.ready = S.newReady(set, st.gen);
      st.center = null;
      st.complete = false;
      st.fail = {};
      st.cleaning = cleanup(meta);
      return true;
    }
    function off() {
      abortKaku();
      abortAll();
      st.gen++;
      st.set = null;
      st.meta = null;
      st.ready = null;
      st.center = null;
      st.complete = false;
    }

    function answer(sp) {
      if (!st.ready) return { ok: false, why: 'not-ready' };
      return S.answer(sp, st.ready);
    }

    function loop() {
      if (st.stopped) return;
      st.timer = env.setTimeout(function () {
        tick().then(loop, loop);
      }, TICK);
    }
    function start() {
      st.stopped = false;
      if (!st.timer) loop();
    }
    function stop() {
      st.stopped = true;
      if (st.timer && env.clearTimeout) env.clearTimeout(st.timer);
      st.timer = null;
      hidden();
    }

    return {
      setMeta: setMeta,
      off: off,
      tick: tick,
      onTrip: onTrip,
      hidden: hidden,
      answer: answer,
      start: start,
      stop: stop,
      _st: st,
    };
  }

  return {
    v: 1,
    CACHE: CACHE,
    KEY_HOST: KEY_HOST,
    CAP_F: CAP_F,
    TICK: TICK,
    RETRY: RETRY,
    MAXF: MAXF,
    WHYS: WHYS,
    ckey: ckey,
    winBox: winBox,
    dist: dist,
    create: create,
  };
});
