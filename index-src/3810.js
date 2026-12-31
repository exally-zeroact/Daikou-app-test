      // ★★CAND3b-B2（12-19 司さん「落ちて 戻した 便は 終わった 時刻を 訊く」）★
      //   紙 reports/daikome_cand3b_B2_v17.md。鍵 daikou_ochi（窓の 中身）・daikou_ashiato（1分ごとの 足跡）。
      //   距離の 取り方は 触らない（足跡は Meter.getState を 読むだけ）。
      const OCHI_KEY = 'daikou_ochi';
      const ASHIATO_KEY = 'daikou_ashiato';
      const _OCHI_JST = 9 * 60 * 60 * 1000;
      const _OCHI_HI = 24 * 60 * 60 * 1000;
      let _ochiTe = null; // 鍵が 書けない 時の 手元
      let _ochiMataDashi = false; // ［走行に戻る］から 出した 窓
      let _ashiatoMae = 0;

      function _ochiBinStart() {
        try {
          const t = Business.getCurrentTrip && Business.getCurrentTrip();
          return t && typeof t.start_time === 'number' ? t.start_time : null;
        } catch (_) {
          return null;
        }
      }
      function _ochiYomu(key) {
        try {
          const raw = localStorage.getItem(key);
          return raw ? JSON.parse(raw) : null;
        } catch (_) {
          return null;
        }
      }
      function _ochiKagi() {
        const ts = _ochiBinStart();
        if (ts == null) return null;
        const k = _ochiYomu(OCHI_KEY) || _ochiTe;
        return k && k.trip_start === ts ? k : null;
      }
      function _ochiKaku(k) {
        _ochiTe = k;
        try {
          localStorage.setItem(OCHI_KEY, JSON.stringify(k));
        } catch (_) {
          /* 書けない 時は 手元だけ */
        }
      }
      function _ochiKagiWoKesu(ashiatoMo) {
        _ochiTe = null;
        try {
          localStorage.removeItem(OCHI_KEY);
          if (ashiatoMo) localStorage.removeItem(ASHIATO_KEY);
        } catch (_) {
          /* noop */
        }
      }
      // 走行中 60秒に 1回 足跡を 足す（便が 変われば 作り直す・1440 超で 1つおきに 間引く）
      function _ashiatoWoNokosu() {
        try {
          if (appState !== 'driving') return;
          const now = Date.now();
          if (now - _ashiatoMae < 60 * 1000) return;
          const ms = Meter.getState();
          if (ms.billing_frozen) return;
          const ts = _ochiBinStart();
          if (ts == null) return;
          _ashiatoMae = now;
          let a = _ochiYomu(ASHIATO_KEY);
          if (!a || a.trip_start !== ts || !Array.isArray(a.a)) a = { trip_start: ts, a: [] };
          a.a.push([now, Number(ms.distance_m) || 0, Number(ms.wait_sec) || 0]);
          if (a.a.length > 1440) a.a = a.a.filter((_, i) => i % 2 === 0);
          localStorage.setItem(ASHIATO_KEY, JSON.stringify(a));
        } catch (_) {
          /* 書けない 時は 飛ばす */
        }
      }
      function _ochiYomeru(ms, L, now) {
        return (
          typeof ms === 'number' && isFinite(ms) && ms > 0 && (L == null || ms >= L) && ms <= now
        );
      }
      // 起動で 窓に なるか（driving・凍っていない・便が 在る）
      function _ochiMadoNiNaru() {
        try {
          if (appState !== 'driving') return false;
          if (Meter.getState().billing_frozen) return false;
          return _ochiBinStart() != null;
        } catch (_) {
          return false;
        }
      }
      // 日本時間の 時分 → 日時（L〜今の 中で ref に 一番 近い 日・12時間で 並べば 早い 方・L と 同じ 分なら L）
      function _ochiJikanWoHiNi(hhmm, L, now, ref) {
        const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
        if (!m) return null;
        const h = Number(m[1]);
        const mi = Number(m[2]);
        if (h > 23 || mi > 59) return null;
        const off = (h * 60 + mi) * 60 * 1000;
        const hiNoHajime = (t) => Math.floor((t + _OCHI_JST) / _OCHI_HI) * _OCHI_HI - _OCHI_JST;
        const lo = L != null ? Math.floor(L / 60000) * 60000 : -Infinity;
        const kara = L != null ? hiNoHajime(L) : hiNoHajime(Math.min(ref, now)) - _OCHI_HI;
        let best = null;
        for (let d = kara; d <= hiNoHajime(now); d += _OCHI_HI) {
          let t = d + off;
          if (t < lo || t > now) continue;
          if (L != null && t < L) t = L;
          if (best === null || Math.abs(t - ref) < Math.abs(best - ref)) best = t;
        }
        return best;
      }
      function _ochiHiNoJi(t) {
        const d = new Date(t + _OCHI_JST);
        const p = (n) => String(n).padStart(2, '0');
        return (
          d.getUTCMonth() +
          1 +
          '/' +
          d.getUTCDate() +
          ' ' +
          p(d.getUTCHours()) +
          ':' +
          p(d.getUTCMinutes())
        );
      }
      function _ochiJifun(t) {
        const d = new Date(t + _OCHI_JST);
        const p = (n) => String(n).padStart(2, '0');
        return p(d.getUTCHours()) + ':' + p(d.getUTCMinutes());
      }
      // T の 距離・待機（T≧落ちた 時刻＝d0/w0・前＝足跡の T 以前で 一番 新しい 点・大きく しない）
      function _ochiTNoKazu(k, T) {
        let d = k.d0;
        let w = k.w0;
        if (T < k.ochita_at) {
          const a = _ochiYomu(ASHIATO_KEY);
          if (a && a.trip_start === k.trip_start && Array.isArray(a.a)) {
            let p = null;
            for (const x of a.a) if (Array.isArray(x) && x[0] <= T) p = x;
            if (p) {
              d = Math.min(Number(p[1]) || 0, k.d0);
              w = Math.min(Number(p[2]) || 0, k.w0);
            }
          }
        }
        return { d, w };
      }
      function _ochiMadoNoT() {
        const k = _ochiKagi();
        if (!k) return null;
        const now = Date.now();
        return _ochiJikanWoHiNi(
          document.getElementById('ochiMadoJikan').value,
          _ochiBinStart(),
          now,
          k.ochita_at
        );
      }
      function _ochiMadoWoKaku() {
        const k = _ochiKagi();
        const ay = document.getElementById('ochiMadoAyamari');
        const T = _ochiMadoNoT();
        const btn = document.getElementById('ochiMadoKakutei');
        if (!k || T == null) {
          document.getElementById('ochiMadoHi').textContent = '';
          document.getElementById('ochiMadoKazu').textContent = '';
          ay.textContent = document.getElementById('ochiMadoJikan').value
            ? '乗った 時刻より 後・今より 前で 入れて下さい'
            : '';
          btn.disabled = true;
          return;
        }
        ay.textContent = '';
        btn.disabled = false;
        const z = _ochiTNoKazu(k, T);
        document.getElementById('ochiMadoHi').textContent = _ochiHiNoJi(T);
        document.getElementById('ochiMadoKazu').textContent =
          (z.d / 1000).toFixed(2) + ' km・待機 ' + Math.floor(z.w / 60) + '分 まで 数えています';
      }
      function _ochiMadoWoDasu(T0) {
        const inp = document.getElementById('ochiMadoJikan');
        inp.value = _ochiJifun(T0);
        inp.oninput = _ochiMadoWoKaku;
        inp.onchange = _ochiMadoWoKaku;
        _ochiMadoWoKaku();
        document.getElementById('ochiMado').classList.add('show');
      }
      function _ochiMadoWoTojiru() {
        document.getElementById('ochiMado').classList.remove('show');
      }
      // 起動で 1回（_restoreMeterSnapshot の 直後・r.restored を 見ない）
      function _ochitaBinWoKiku() {
        try {
          _ochiMataDashi = false;
          if (!_ochiMadoNiNaru()) return;
          const ts = _ochiBinStart();
          let k = _ochiKagi();
          if (!k) {
            const now = Date.now();
            const c = [window._ochiDsSavedAt, window._ochiSnapSavedAt].filter((x) =>
              _ochiYomeru(x, ts, now)
            );
            const s = Meter.getState();
            k = {
              trip_start: ts,
              ochita_at: c.length ? Math.max.apply(null, c) : now,
              d0: Number(s.distance_m) || 0,
              w0: Number(s.wait_sec) || 0,
              T: null,
              d1: null,
              w1: null,
            };
            _ochiKaku(k);
          }
          _ochiMadoWoDasu(typeof k.T === 'number' ? k.T : k.ochita_at);
        } catch (_) {
          /* 出せなくても 業務は 止めない */
        }
      }
      // ［走行に戻る］：時刻を 入れて 確定した 便なら 窓を もう一度 出す
      function _ochiMadoWoMataDasu() {
        try {
          const k = _ochiKagi();
          if (!k || typeof k.T !== 'number') return false;
          _ochiMataDashi = true;
          _ochiMadoWoDasu(k.T);
          return true;
        } catch (_) {
          return false;
        }
      }
      // ［この時刻で確定］
      function _ochiMadoKakutei() {
        const k = _ochiKagi();
        const T = _ochiMadoNoT();
        if (!k || T == null) return _ochiMadoWoKaku();
        if (typeof Meter.setWaitSecSageru !== 'function') {
          document.getElementById('ochiMadoAyamari').textContent = 'アプリを 更新して下さい';
          return;
        }
        const s = Meter.getState();
        if (k.d1 == null) {
          k.d1 = Number(s.distance_m) || 0;
          k.w1 = Number(s.wait_sec) || 0;
        }
        k.T = T;
        _ochiKaku(k);
        const z = _ochiTNoKazu(k, T);
        Meter.setWaitSecSageru(z.w);
        Meter.setDistance(z.d);
        Meter.freezeBilling(T);
        _ochiMadoWoTojiru();
        _ochiMataDashi = false;
        appState = 'driving';
        onSend({ mado: true });
      }
