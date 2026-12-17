      function renderFare(s, fare, extraTotal, total) {
        document.getElementById('fareTotalAmount').textContent = total.toLocaleString();
        // ★設計変更宣言 (2026-05-15・経由地点 + 住所表示機能):
        //   Business.getCurrentTrip() から経路を描画。両端 null 時は内部で非表示にする。
        try {
          renderRouteCard();
        } catch (e) {
          console.error('[RouteCard] render error:', e);
        }
        const cfg = Meter.getFareConfig();
        // ★設計変更宣言 (2026-05-16・Step2・renderFare 表示値を Tier 2 込みに統一):
        //   旧: 走行距離 = s.distance_m / 距離料金 = s.fare_yen - base_fare
        //       (= Tier 1 のみ・走行中の driveDist / driveFare との乖離発生)
        //   新: 走行距離 = (s.distance_m + s.tier2_pending_m)
        //       距離料金 = calcFare(distance_for_calc) - base_fare
        //   効果: 走行中表示と確定画面の整合性確保
        //   絶対ルール準拠:
        //     ・state.distance_m / state.fare_yen / calcFare は不変
        //     ・onSend 側の fare 引数も同じ式 (Step2 で統一済)
        //     ・「課金確定値」は state.distance_m ベースで Meter 内に保持されたまま
        // ★ Phase 3: display_distance_m (= Reconciliation 同期値) を採用
        const distance_for_calc = s.display_distance_m || s.distance_m || 0;
        const rawFareForDisplay = Meter.calcFare(distance_for_calc);
        // ★2026-07-18 司さん指示: 走行距離は合計料金の隣/下に大表示(fareDist)。内訳からは除外(重複回避)。
        const _fd = document.getElementById('fareDist');
        if (_fd) _fd.textContent = (distance_for_calc / 1000).toFixed(2);
        let html = '';
        // ★掛け先が 在れば 一番上に「請求書｜会社名」(2026-12-18 SEIKYU-CARRY R6)★
        //   選んである 事を 精算の 時に 見せる＝現金で 取る・取り忘れるを 防ぐ。選び直しは［走行に戻る］から。
        try {
          const cur =
            (window.Business && Business.getTripCustomer && Business.getTripCustomer()) || null;
          if (cur) {
            let v = String(cur.customer_name || '').replace(/[<>&]/g, '') || '会社名なし';
            const c =
              typeof _invoiceCustomers === 'function'
                ? _invoiceCustomers().filter(function (x) {
                    return x.customer_id === cur.customer_id;
                  })[0]
                : null;
            if (c && Array.isArray(c.note_groups) && c.note_groups.length) {
              const n = String(cur.customer_note || '').replace(/[<>&]/g, '');
              v += n ? ' ' + n : ' <span style="color:#ff3b30;font-weight:700;">誰？</span>';
            }
            html += row('請求書', v, 'seikyu-saki');
          }
        } catch (_) {
          /* 出せなくても 精算は 止めない */
        }
        html += row('経過時間', Math.floor(s.elapsed_sec / 60) + '分');
        html += '<hr class="breakdown-divider">';
        html += row('基本料金', '¥' + cfg.base_fare.toLocaleString());
        html += row('距離料金', '¥' + (rawFareForDisplay - cfg.base_fare).toLocaleString());
        if (surchargeOn) {
          const diff = fare - rawFareForDisplay;
          html += row('割増', '+¥' + diff.toLocaleString(), 'surcharge');
        }
        extras.forEach((e) => {
          html += row(e.name, '+¥' + e.amount.toLocaleString(), 'extra');
        });
        if (Array.isArray(discounts)) {
          discounts.forEach((d) => {
            html += row(d.name, '-¥' + (d.amount || 0).toLocaleString(), 'discount');
          });
        }
        document.getElementById('breakdown').innerHTML = html;

        // 今日の実績・履歴は1回だけ保存
        // ★設計変更宣言 (2026-05-23・履歴3個重複バグ修正・A 案 trip_key 冪等化):
        //   旧: histSaved=false が・cancelFare で reset → 「確定 → 走行に戻る → 再確定」
        //       反復で・hist.push が・N 回 走り・3 個重複・todayFareYen 水増し。
        //   新: hist entry に・trip_key (= current_trip.start_time) を付与・直前 entry の
        //       trip_key と一致なら・上書き update (= 同一 trip の・再確定 = 最新値)。
        //       todayDist / todayCount / todayFareYen も・差分 計算で・水増し防止。
        //   絶対ルール準拠:
        //     ✓ distance_m / calcFare / Meter.reset / state.trips (business.js) は・1 byte も・触らない
        //     ✓ hist (= daikou_history) の・保存 logic のみ変更
        //     ✓ trip_key 欠落 既存 entry は・「別 trip 扱い」自然 fallback (= 後方互換)
        //   既存 3 個重複 entry の・cleanup は・別 STOP (= 誤判定リスク回避・修正 1+2 先行)
        if (!histSaved) {
          // ★保存済みの 印は 書けた 時だけ 立てる★（_jouShaKirokuHozon の 返事で・先に 立てると 途中で 転んだ 時に 黙る）
          const now = new Date();
          // ★2026-07-04 日跨ぎ業務を割らない (司さん指示)★: 履歴の日付キーは「精算時刻」でなく
          //   ★業務(セッション)開始日★で統一する。=業務開始〜業務終了の全乗車が同じ日セクションに入る
          //   (旧: now.toDateString()=精算時刻の日付→深夜0時跨ぎで同一業務が前日/当日に割れていた)。
          //   業務開始時刻 = Business.getState().start_time(business.js state.start_time)。未取得は now に fallback。
          let _bizStartTs = null;
          try {
            _bizStartTs =
              typeof Business !== 'undefined' && Business.getState
                ? Business.getState().start_time
                : null;
          } catch (_) {
            _bizStartTs = null;
          }
          const _keyDate =
            typeof _bizStartTs === 'number' && _bizStartTs > 0 ? new Date(_bizStartTs) : now;
          const histKey = 'daikou_history_' + _keyDate.toDateString();
          // ★読めない 履歴（壊れた 字・配列でない）は 書けない 時と 同じに 扱う★（黙らない・転ばない）
          let hist = null;
          try {
            hist = JSON.parse(localStorage.getItem(histKey) || '[]');
          } catch (_) {
            hist = null;
          }
          if (!Array.isArray(hist)) hist = null;
          // ★設計変更宣言 (2026-05-16・履歴画面 経路表示・hist エントリに住所追加):
          //   Business.getCurrentTrip() から start_address / waypoints / end_address を取得し
          //   hist エントリに保存。null フィールドは undefined のまま保存 (_hist_render が
          //   未取得時は表示スキップ判定する)。住所取得失敗でも distance/fare は保存される
          //   (絶対ルール: 業務継続性最優先)。
          let _trip = null;
          try {
            if (typeof Business !== 'undefined' && typeof Business.getCurrentTrip === 'function') {
              _trip = Business.getCurrentTrip();
            }
          } catch (_) {
            // Business 未 load 等 → trip null fallback
          }
          const newEntry = {
            time:
              now.getHours().toString().padStart(2, '0') +
              ':' +
              now.getMinutes().toString().padStart(2, '0'),
            // ★設計変更宣言 (2026-06-20・履歴に時刻表示): 開始/経由/清算終了 の時刻を保存。
            //   start_time = 代行開始ボタン押下時刻 (onTripStart)・end_time = 清算確定時刻 (=now)。
            //   waypoints[].timestamp = 経由地点ボタン押下時刻。旧 entry に無ければ render 側で
            //   ride.time (HH:MM) に fallback (後方互換)。距離/課金は不可侵 (表示専用)。
            start_time: _trip && _trip.start_time ? _trip.start_time : null,
            end_time: now.getTime(),
            distance_m: Math.round(s.distance_m),
            fare: total,
            // ★あとから直せるように、内訳を残す (2026-08-05)★
            //   司さん「その業務押したら追加料金や値引きや請求書などちゃんと編集できな」
            //   ★meter_fare = 走った分の料金(割増を掛けたあと)★
            //   これが無いと、直す時に「合計から戻し計算」しか出来ず、
            //   値引きが入っていた古い履歴で走った分を取り違える。
            meter_fare: fare,
            surcharge: surchargeOn,
            extras: [...extras],
            discounts: Array.isArray(discounts) ? [...discounts] : [], // ★今まで残していなかった★
            // ★請求先も残す★（履歴から付け替えできるように）
            customer_id: _trip ? _trip.customer_id || null : null,
            customer_name: _trip ? _trip.customer_name || null : null,
            customer_note: _trip ? _trip.customer_note || null : null, // 誰が乗ったか
            start_address: _trip ? _trip.start_address || null : null,
            end_address: _trip ? _trip.end_address || null : null,
            waypoints:
              _trip && Array.isArray(_trip.waypoints)
                ? _trip.waypoints.map(function (w) {
                    return {
                      address: (w && w.address) || null,
                      timestamp: w && w.timestamp ? w.timestamp : null,
                    };
                  })
                : [],
            // ★ trip_key: current_trip.start_time (= 1 trip の・unique id)
            //   反復確定で・同 key → 上書き update / 別 trip → 別 key で push
            trip_key: _trip && _trip.start_time ? _trip.start_time : null,
          };
          const r = hist
            ? _historyDedupeUpsert(
                hist,
                newEntry,
                { dist: todayDist, count: todayCount, fareYen: todayFareYen },
                s.distance_m,
                total
              )
            : null;
          // ★乗車の 記録の 保存は _jouShaKirokuHozon に 任せる★（10-11・書けた 物だけ 手元の 合計に 映す）
          const st = r
            ? _jouShaKirokuHozon(localStorage, histKey, r, lastGoodTotalM)
            : { kekka: 'rireki-dame', susumeru: false, histSaved: false, kyouMiHozon: false };
          if (st.susumeru) {
            todayDist = r.today.dist;
            todayCount = r.today.count;
            todayFareYen = r.today.fareYen;
          }
          histSaved = st.histSaved;
          _kyouMiHozon = st.kyouMiHozon;
          if (st.kekka === 'ok') _histHozonShippaiShirase = false;
          else if (!_histHozonShippaiShirase) {
            _histHozonShippaiShirase = true;
            showToastLong(
              st.kekka === 'rireki-dame'
                ? 'この 乗車の 履歴が 保存できませんでした（端末の 空きが 足りない 等）。\n今日の 合計には まだ 足していません。この 画面の 間は もう一度 書きます。'
                : '今日の 合計が 保存できませんでした（端末の 空きが 足りない 等）。\n乗車の 履歴は 残っています。この 画面の 間は もう一度 書きます。'
            );
          }
        } else if (_kyouMiHozon) {
          // 履歴は 書けて 今日の 合計だけ 転んだ＝今日の 合計だけ 書き直す
          if (_kyouWoKaku(localStorage, todayDist, todayCount, todayFareYen, lastGoodTotalM))
            _kyouMiHozon = false;
        }
      }
      // 乗車の 記録の 保存に 失敗した 知らせを 1回だけ 出す 印（成功で・新しい 乗車で 戻す）
      var _histHozonShippaiShirase = false; // var＝描き直しが この行より 先に 走っても 落ちない
      var _kyouMiHozon = false; // 履歴は 書けて 今日の 合計だけ 書けていない

      // ★今日の 合計を 書く★（書けたら true）
      function _kyouWoKaku(ls, dist, count, fare, total) {
        try {
          ls.setItem(
            'daikou_today',
            JSON.stringify({
              date: new Date().toDateString(),
              dist: dist,
              count: count,
              fare: fare,
              total: total, // ★総走行距離の命綱も残す★
            })
          );
          return true;
        } catch (_) {
          return false;
        }
      }

      // ★乗車の 記録を 保存する★（10-11）
      //   前は 今日の 合計を 先に 書き・履歴を 後に 書き・受け皿が 無かった＝空きが 足りないと
      //   今日の 合計だけ 増えて 履歴の 1件が 残らず・書き直しも されず・運転手に 何も 出なかった。
      //   ①履歴を 先に 書く。転んだら 何も 変えずに histSaved を 戻す（次の 描き直しで 全部 もう一度）。
      //   ②履歴が 書けたら 手元の 合計は 進める（履歴に 在る 乗車は 合計に 入れる＝次の 描き直しは 同じ 乗車の 上書きで 差分 0）。
      //   ③今日の 合計で 転んだら kyouMiHozon を 立てて 合計だけ 書き直す。
      //   返す：{ kekka: 'ok'|'rireki-dame'|'kyou-dame', susumeru, histSaved, kyouMiHozon }
      function _jouShaKirokuHozon(ls, histKey, r, total) {
        try {
          ls.setItem(histKey, JSON.stringify(r.hist));
        } catch (_) {
          return { kekka: 'rireki-dame', susumeru: false, histSaved: false, kyouMiHozon: false };
        }
        const ok = _kyouWoKaku(ls, r.today.dist, r.today.count, r.today.fareYen, total);
        return {
          kekka: ok ? 'ok' : 'kyou-dame',
          susumeru: true,
          histSaved: true,
          kyouMiHozon: !ok,
        };
      }

      // ★設計変更宣言 (2026-05-23・履歴3個重複バグ修正・pure helper 関数):
      //   hist 保存 logic を・pure function に抽出・冪等化を集約。
      //   引数:
      //     prevHist        ・既存 localStorage hist 配列 (= 読み込み済)
      //     newEntry        ・今回確定の・新 entry (= trip_key 付き)
      //     prevTodayState  ・{dist, count, fareYen} (= 既存 todayDist 等)
      //     distanceM       ・s.distance_m (= float・差分計算用)
      //     fare            ・total (= 整数・差分計算用)
      //   戻り値:
      //     { hist: newHist, today: {dist, count, fareYen}, isReConfirm: bool, action: 'push'|'update' }
      //   挙動:
      //     ・直前 entry が・同 trip_key & trip_key != null → 上書き update (= 反復確定の最新値)
      //       todayDist += distanceM - prev.distance_m  (= 差分のみ)
      //       todayFareYen += fare - prev.fare           (= 差分のみ)
      //       todayCount は・変えない (= 同 trip = 1 回)
      //     ・違えば・新規 push (= 既存挙動・後方互換)
      //       todayDist / todayCount / todayFareYen は・全加算
      //   distance_m / calcFare / Meter / Worker B には・1 byte も触れない。
      //   window._historyDedupeUpsert として export (= vitest test 用)。
      function _historyDedupeUpsert(prevHist, newEntry, prevTodayState, distanceM, fare) {
        const tripKey = newEntry && newEntry.trip_key;
        const last = prevHist && prevHist.length > 0 ? prevHist[prevHist.length - 1] : null;
        const isReConfirm = !!(last && tripKey != null && last.trip_key === tripKey);
        const newHist = prevHist ? prevHist.slice() : [];
        let nextDist = (prevTodayState && prevTodayState.dist) || 0;
        let nextCount = (prevTodayState && prevTodayState.count) || 0;
        let nextFareYen = (prevTodayState && prevTodayState.fareYen) || 0;
        if (isReConfirm) {
          nextDist += distanceM - (last.distance_m || 0);
          nextFareYen += fare - (last.fare || 0);
          // count は不変
          newHist[newHist.length - 1] = newEntry;
        } else {
          nextDist += distanceM;
          nextCount += 1;
          nextFareYen += fare;
          newHist.push(newEntry);
        }
        return {
          hist: newHist,
          today: { dist: nextDist, count: nextCount, fareYen: nextFareYen },
          isReConfirm,
          action: isReConfirm ? 'update' : 'push',
        };
      }
