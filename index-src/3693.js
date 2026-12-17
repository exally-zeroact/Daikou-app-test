      // ★12-15 A2/A3 司さん「業務時間を 1行に」★ 字の 大きさは 変えない（コンサル止め＝字を 下げるな）。
      //   見出しと 値が 横に 収まらない 行だけ 見出しを 上・値を 下に 右寄せ 1行（.tate）。
      //   それでも 越える 時だけ 折り返す（字を 隠さない・見切れを 作らない）。越えない 行は 触らない。
      function reportGyouWoOsameru() {
        try {
          const card = document.getElementById('reportCard');
          if (!card) return;
          // 内訳は 1行に 入れば 1行・入らなければ 3行（2行の 形は 出さない）
          card.querySelectorAll('.report-uchiwake:not(.dame)').forEach(function (u) {
            u.classList.remove('san');
            // 右寄せの ままだと 左へ はみ出した 分が scrollWidth に 出ない＝測る 間だけ 左寄せ
            u.classList.add('hakaru');
            const koeru = u.scrollWidth > u.clientWidth + 1;
            u.classList.remove('hakaru');
            if (koeru) u.classList.add('san');
          });
          card.querySelectorAll('.report-row').forEach(function (row) {
            const val = row.querySelector('.val');
            if (!val) return;
            row.classList.remove('tate', 'oriru');
            if (row.scrollWidth <= row.clientWidth + 1) return;
            row.classList.add('tate');
            if (val.scrollWidth > val.clientWidth + 1 || row.scrollWidth > row.clientWidth + 1)
              row.classList.add('oriru');
          });
        } catch (_) {
          /* 報告は 止めない */
        }
      }
      // 向きを 変えた・幅が 変わった 時も 測り直す（報告の カードが 無い・出ていない 時は 何もしない）
      window.addEventListener('resize', function () {
        const c = document.getElementById('reportCard');
        if (c && c.offsetParent) reportGyouWoOsameru();
      });

      // 待機画面の5項目ダッシュボード更新は updateBusinessDashboard()（上で定義済）が担当
      // 1秒ごとに自動更新中
      // ★設計変更宣言 (2026-05-15・経由地点 + 住所表示機能・UI 関数群):
      //   onWaypointBtn      : 経由地点ボタン押下 → Business.onWaypoint → トースト + UI 更新
      //   updateWaypointCardUI: waypointCard の件数バッジ・recorded クラスを current_trip と同期
      //   renderRouteCard    : screenFare の routeCard に start→waypoints→end を 「→」 連結描画
      //   _escapeHtmlForRoute: route-body に住所文字列を入れる際の XSS 対策 (innerHTML 経路)
      //   絶対ルール準拠: 住所取得失敗 (null) でも記録自体は実行・トーストでフィードバック・
      //                  代行開始/確定/経由記録のいずれも例外で止めない (try/catch で吸収)。
      function onWaypointBtn() {
        if (typeof blockIfSensorNotGranted === 'function' && blockIfSensorNotGranted()) return;
        if (appState !== 'driving') return;
        if (typeof Business === 'undefined' || typeof Business.onWaypoint !== 'function') return;
        // ★経由の前後の記録 (2026-11-13)★: 押した前後30秒を端末に残す（写すだけ・距離は触らない）
        //   司さん 11/11「経由を押したら距離が増えた」＝再現0 → 次に起きた時の数を残す。
        try {
          if (window.KeiyuKiroku && typeof window.KeiyuKiroku.mark === 'function')
            window.KeiyuKiroku.mark();
        } catch (_) {}
        // ★止まった印 (2026-11-13)★: 押した時に GPS が途切れた穴の中なら、この穴の合成の距離を 0 にする
        //   （トンネル＝押さない穴は1つも変えない・OBD の穴は触らない）。
        try {
          if (typeof GPS !== 'undefined' && typeof GPS.stopHint === 'function') GPS.stopHint();
        } catch (_) {}
        let lat = null;
        let lng = null;
        try {
          const ms = Meter.getState();
          if (ms && ms.last_gps && typeof ms.last_gps.lat === 'number') {
            lat = ms.last_gps.lat;
            lng = ms.last_gps.lng;
          }
        } catch (_) {}
        let addr = null;
        try {
          addr = Business.onWaypoint(lat, lng, null);
        } catch (e) {
          console.error('[Business] onWaypoint error:', e);
        }
        if (typeof showToast === 'function') {
          if (addr) {
            showToast('✓ ' + addr + ' を記録しました');
          } else {
            showToast('⚠ 住所を取得できませんでした');
          }
        }
        try {
          if (navigator && typeof navigator.vibrate === 'function') navigator.vibrate(10);
        } catch (_) {}
        updateWaypointCardUI();
        // ★経由の前後の記録 (2026-11-13)★: 押した処理の長さ（ms）を付ける（js/keiyu-kiroku.js）
        try {
          if (window.KeiyuKiroku && typeof window.KeiyuKiroku.markEnd === 'function')
            window.KeiyuKiroku.markEnd();
        } catch (_) {}
      }
      function updateWaypointCardUI() {
        // ★設計変更宣言 (2026-05-16・waypointCard 表示拡張・出発地+経由地連結):
        //   wp-title を Business.getCurrentTrip() の start_address と waypoints から動的構築。
        //   ・出発地未取得: 「📍 出発地取得中...」
        //   ・経由 0 件 + 出発地あり: 「📍 ○○町 から出発」
        //   ・経由 N 件 + 出発地あり: 「📍 ○○町 → △△町 → ... 」(矢印連結)
        //   ・住所 null の項目は「⚠ 位置不明」と表示 (route-warn 風)
        //   wp-sub もカウントに応じて文言を変える (0件「タップで経由地点を登録」(2026-12-15 司さん)・N件「タップで経由地点を追加（N件）」)。
        //   startUiTimer (500ms) で毎回呼ばれるため retry で住所が遅延取得されても自動追従。
        const card = document.getElementById('waypointCard');
        const titleEl = document.getElementById('waypointTitle');
        const badge = document.getElementById('waypointBadge');
        const sub = document.getElementById('waypointSub');
        if (!card) return;
        let count = 0;
        let startAddr = null;
        let waypoints = [];
        try {
          if (typeof Business !== 'undefined' && typeof Business.getCurrentTrip === 'function') {
            const ct = Business.getCurrentTrip();
            if (ct) {
              startAddr = ct.start_address;
              if (Array.isArray(ct.waypoints)) {
                waypoints = ct.waypoints;
                count = waypoints.length;
              }
            }
          }
        } catch (_) {}

        // ★設計変更宣言 (2026-05-23・住所② 現在地ライブ表示・常時表示版・作り直し):
        //   wp-title の・末尾に・常時 「→ 📡 現在地住所(現在地)」を追記。
        //   Business.getCurrentLiveAddress() が・3 段 fallback (= snap fresh → snap stale → raw GPS)
        //   で・走行中も停止中も・町名レベルで・必ず返す。
        //   重複回避は・撤去 (= 「本町 → 本町(現在地)」 も・許容・「(現在地)」 サフィックスで自然)。
        //   出発地取得中 case は・「📍 出発地取得中... → 📡 ○○(現在地)」 と表示。
        let liveAddr = null;
        try {
          if (
            typeof Business !== 'undefined' &&
            typeof Business.getCurrentLiveAddress === 'function'
          ) {
            liveAddr = Business.getCurrentLiveAddress();
          }
        } catch (_) {
          // getCurrentLiveAddress 失敗・全 cache null 等 → null fallback (= 起動直後のみ)
        }

        // wp-title 構築
        if (titleEl) {
          const ESC = typeof _escapeHtmlForRoute === 'function' ? _escapeHtmlForRoute : String;
          const WARN = '<span class="route-warn">⚠ 位置不明</span>';
          // ★2026-12-15 F（見切れ③）: 住所は 県・市・郡・区・町・村 の後ろでだけ折る（「今治|市」「東明|神」の様な 言葉の途中の折れを作らない）。
          //   .wp-addr は keep-all（字の間で折らない）＋<wbr>（切れ目）＋overflow-wrap:anywhere（切れ目で入らない長い名だけ どこでも折る＝はみ出さない）。
          //   町田市・十日町市・野々市市 の様に 名の頭や 次が 市区町村郡都道府県 の時は 切れ目にしない。
          //   ★同日 コンサル止め②★ 地名は 1つの塊（inline-block）＝行に 入らない時は 丸ごと 次の行へ（「→ 今治市／別宮町」を作らない）。
          //   上の 切れ目は 塊が 1行にも 入らない 長い名の時だけ 効く。(現在地) の札は 塊の外（住所＋札で 1行に 入らない時は
          //   札だけ 次の行へ＝住所の中で 折らない・WebKit は 札まで 塊に 入れると 住所の中で 折った）。
          const ADDR = (a) => {
            // ★12-16 司さん「今治市いらんやろ」★ 県と 市・郡を 外して 町から（index-src/3600.js の dkMachiDake）
            const t = typeof window.dkMachiDake === 'function' ? window.dkMachiDake(a) : String(a);
            const CUT = '都道府県市郡区町村';
            let h = '';
            let len = 0;
            for (let i = 0; i < t.length; i++) {
              const c = t[i];
              h += ESC(c);
              len++;
              if (CUT.includes(c) && len > 1 && i < t.length - 1 && !CUT.includes(t[i + 1])) {
                h += '<wbr>';
                len = 0;
              }
            }
            return '<span class="wp-addr">' + h + '</span>';
          };
          const LIVE_SEP = ' <span class="route-sep">→</span> ';
          // 常時末尾表示 (= 重複回避なし)・「(現在地)」 サフィックスで自然
          // ★2026-07-18 司さん指示: 住所のアイコン(📍/📡)を除去
          const liveSuffix = liveAddr
            ? LIVE_SEP +
              '<span class="route-live">' +
              ADDR(liveAddr) +
              '<span class="route-live-tag">(現在地)</span></span>'
            : '';
          if (!startAddr && count === 0) {
            // 代行開始直後で出発地住所がまだ取得できていない (retry 待ち)
            if (liveAddr) {
              titleEl.innerHTML = '出発地取得中...' + liveSuffix;
            } else {
              titleEl.textContent = '出発地取得中...';
            }
          } else if (count === 0) {
            titleEl.innerHTML =
              ADDR(startAddr) + ' <span class="wp-nb">から出発</span>' + liveSuffix;
          } else {
            // 出発地 → 経由 1 → 経由 2 → ... を矢印連結 + 末尾 現在地
            const parts = [];
            parts.push(startAddr ? ADDR(startAddr) : WARN);
            for (const wp of waypoints) {
              const a = wp && wp.address;
              parts.push(a ? ADDR(a) : WARN);
            }
            titleEl.innerHTML = parts.join(' <span class="route-sep">→</span> ') + liveSuffix;
          }
        }

        // wp-sub / .recorded / badge
        // ★設計変更宣言 (2026-05-23・「タップ」 だけ赤文字・誘目強化):
        //   wp-sub 内の・先頭 カタカナ 「タップ」 を <span class="wp-sub-tap">…</span> で・赤強調。
        //   配色: #be123c (= rose-700・hex 直値・CSS 変数禁止ルール準拠)。
        if (count > 0) {
          card.classList.add('recorded');
          if (sub) {
            sub.classList.remove('touroku');
            sub.innerHTML =
              '<span class="wp-kw"><span class="wp-sub-tap">タップ</span>で<wbr>経由地点を<wbr>追加<wbr><span class="wp-nb">（' +
              count +
              '件）</span></span>';
          }
        } else {
          card.classList.remove('recorded');
          if (sub) {
            sub.classList.add('touroku');
            sub.innerHTML =
              '<span class="wp-kw"><span class="wp-sub-tap">タップ</span>で<wbr>経由地点を登録</span>';
          }
        }
        if (badge) badge.textContent = String(count);
      }
      function _escapeHtmlForRoute(s) {
        return String(s).replace(/[&<>"']/g, function (c) {
          return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
      }
      function renderRouteCard() {
        const card = document.getElementById('routeCard');
        const body = document.getElementById('routeCardBody');
        if (!card || !body) return;
        let trip = null;
        try {
          if (typeof Business !== 'undefined' && typeof Business.getCurrentTrip === 'function') {
            trip = Business.getCurrentTrip();
          }
        } catch (_) {}
        if (!trip) {
          card.style.display = 'none';
          return;
        }
        const startAddr = trip.start_address;
        const endAddr = trip.end_address;
        // 両端 (start/end) とも null → 経路カードを非表示 (合計料金の主役を維持)
        if (!startAddr && !endAddr) {
          card.style.display = 'none';
          return;
        }
        const parts = [];
        parts.push(
          startAddr ? _escapeHtmlForRoute(startAddr) : '<span class="route-warn">⚠ 位置不明</span>'
        );
        if (Array.isArray(trip.waypoints)) {
          trip.waypoints.forEach((wp) => {
            const a = wp && wp.address;
            parts.push(a ? _escapeHtmlForRoute(a) : '<span class="route-warn">⚠ 位置不明</span>');
          });
        }
        parts.push(
          endAddr ? _escapeHtmlForRoute(endAddr) : '<span class="route-warn">⚠ 位置不明</span>'
        );
        body.innerHTML = parts.join('<span class="route-sep">→</span>');
        card.style.display = 'flex';
      }

