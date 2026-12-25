          // ★★押しの 口は 1つ（_obdOsu）★★ 2026-11-08（OBD の 繋ぎの 作り直し）
          //   ★前★ チップ・帯・業務画面ボタン・設定の 接続が ばらばらに connect を 呼び、
          //     人の 繋ぎの 途中に 押すと 2本目が 走って 潰し合った。
          //     手で 切ると _obdWasConnected と 覚えた 印まで 消し、業務開始で ずっと 繋ぎに 行かなかった。
          //   ★今★ 口 × 今の 形 で する事を 決める（設計 v2 §4 の 表）。★手で 切っても 記憶は 消さない★。
          function _obdKiru() {
            _obdLastGoodT = null; // 手動切断 = 警告対象外 (ユーザー意図のOFF)
            // ★手で 切ったら この 業務の 印は 消す★ 2026-09-10（帯を 出さない）
            _konoGyoumuHozon(false);
            O.disconnect();
          }
          window._obdOsu = function (kuchi) {
            if (!O || typeof O.isSupported !== 'function' || !O.isSupported()) return;
            if (kuchi === 'kiru') return _obdKiru();
            var st = O.getStatus ? O.getStatus() : '';
            var dare = O.getDare ? O.getDare() : null;
            if (st === 'connected') {
              // ★車が 黙った（段 kuruma_machi）＝「もう一度 押してください」と 出している★ 2026-11-09
              //   ★前★ 言われた 通り チップ・業務ボタンを 押すと 切れるだけ／設定の 接続は 何も 起きなかった
              //   ★今★ この 3つの 口は 人で 繋ぐ（connect が 古い 線を 降ろしてから 新しい 線＝同時 1本）。
              //   切るのは 設定の 切断（kiru）で 今まで 通り。帯（obi）・他の 段は 今の まま
              if (
                O.getDan &&
                O.getDan() === 'kuruma_machi' &&
                (kuchi === 'chip' || kuchi === 'gyoumu' || kuchi === 'settei')
              ) {
                doConnect();
                return;
              }
              if (kuchi === 'chip' || kuchi === 'gyoumu') _obdKiru();
              return; // 帯・設定の 接続は 切る 口に しない
            }
            if (dare === 'hito') return; // 人の 繋ぎの 途中＝2本目を 走らせない
            doConnect(); // 自動・繋ぎ直し・線なし ＝ 人で 繋ぐ
          };
          if (btnC) {
            btnC.addEventListener('click', function () {
              window._obdOsu('settei');
            });
          }
          if (btnD) {
            btnD.addEventListener('click', function () {
              window._obdOsu('kiru');
            });
          }
          // ★青バーチップ: タップで接続 / 接続中タップで切断 (トグル)。Web Bluetooth は
          //   user gesture 起点必須 → チップ click から requestDevice が走る。
          if (obdChip && O.isSupported()) {
            obdChip.addEventListener('click', function () {
              window._obdOsu('chip');
            });
          }
          // ★★業務開始の 時に 繋ぎに 行く★★ 2026-09-08（司さん「めんどくさいことやらすな」）
          //   ★押す 回数は 増やさない★＝もともと 押す ボタンに ぶら下げるだけ
          window._obdGyoumuKaishiDeTsunagu = function () {
            if (!O || typeof O.isSupported !== 'function' || !O.isSupported()) return;
            if (O.isConnected && O.isConnected()) return; // もう 繋がっている
            if (O.getStatus && O.getStatus() === 'connecting') return; // 繋ぎに 行っている
            // ★線が 在る（自動・繋ぎ直し・人が 選んでいる）＝2本目を 走らせない★ 2026-11-08
            if (O.getDare && O.getDare()) return;
            // ★前に OBD を 使った 端末だけ★（使っていない 人に 一覧を 出さない）
            if (!_obdWasConnected) return;
            // ★人が 押した この 瞬間に 呼ぶ★（後ろで 待つと 選べなく なる）
            try {
              O.connect().catch(function () {
                /* 選ぶのを やめても 業務は 始まる */
              });
            } catch (_) {
              /* 業務は 止めない */
            }
          };
          // ★起動時 自動接続 (2026-06-18・司さん要望「1回繋いだら自動で繋がる」)★:
          //   前回ペアリング済みデバイスへ navigator.bluetooth.getDevices() で選択ダイアログ無しに自動接続。
          //   切れても自動再接続(obd-client内 _scheduleReconnect)。Android Chromeのみ・失敗は静かにidle(手動connect可)。
          if (O.isSupported() && typeof O.tryAutoConnect === 'function') {
            O.tryAutoConnect()
              .then(function (ok) {
                // ★★黙って 諦めない★★ 2026-09-08
                //   前は 失敗を 握りつぶしていた ので
                //   ★繋がっていない 事に 気づけなかった★
                // ★★起動した だけで 帯を 出すのを やめました★★ 2026-09-09
                //   ★司さん★「この警告だして 設定とか ホームの位置変えるなや」
                //   ★前★ 開いた だけで 赤帯「OBDは 業務開始の 時に つなぎます」
                //   ★今★ ★何も 出さない★（業務開始で 繋ぐ のは そのまま）
                void ok;
              })
              .catch(function () {
                /* 自動接続不可は 業務開始の 時に 繋ぐ */
              });
          }
          // 速度表示 + 距離源インジケータを 500ms 毎に更新 (鮮度切れは GPS 扱い)
          setInterval(function () {
            var sp = O.getSpeed();
            if (speedEl) speedEl.textContent = sp.valid ? sp.kmh + ' km/h' : '— km/h';
            // 実際に距離を駆動しているのは「flag ON かつ OBD鮮度OK」の時だけ(=gps.jsの判定と一致)
            var obdDriving = window.OBD_DRIVE_DISTANCE === true && sp.valid;
            if (sourceEl) {
              sourceEl.textContent = obdDriving ? '🟢 OBD (車輪速度)' : '📡 GPS';
              sourceEl.style.color = obdDriving ? '#2e7d54' : '#0a5fd0';
            }
            // ★青バーチップ: 接続状態は #obdDot の色だけで示す (緑=接続済 / 半透明白=未接続)★
            //   ラベルは常に「OBD」固定 (速度はメーター本体に表示・ここでは重複させない)。
            // ★★緑は 車と 話せてから★★ 2026-11-08（前は 機械に 繋いだ 瞬間＝車と 話す 25〜50秒も 緑だった）
            //   チップ・チップの 点・業務開始の ボタンの 3つとも 同じ _obdDan で 決める（本番前 taiketsu 止め1）
            var _obdDan = O.getDan ? O.getDan() : _obdConnected ? 'tsunagatta' : '';
            var obdDot = document.getElementById('obdDot');
            if (obdDot) obdDot.className = _obdDan === 'tsunagatta' ? 'gps-dot ok' : 'gps-dot';
            if (statusEl && _obdConnected) statusEl.textContent = _obdStatusJi('connected');
            // ★司さん2026-06-27: 接続中はチップ自体を緑ベタ塗り(connectedクラス)で示す。
            //   緑で一目で分かるのでレ点(✓)は不要・ラベルは常に「OBD」。
            var obdChipEl = document.getElementById('obdChip');
            if (obdChipEl) obdChipEl.classList.toggle('connected', _obdDan === 'tsunagatta');
            // ★OBD切断 再接続バー(全画面・司さん2026-06-30「全部の画面に途切れたら出して」)★
            //   一度繋いだ後(_obdWasConnected)に切断したら、猶予4s(自動再接続の余地)後に
            //   全画面の赤バー+赤チップ「OBD 再接続」で再接続を促す。手動切断/未接続/非対応では出さない。
            if (_obdConnected && !_obdWasConnected) {
              _obdWasConnected = true;
              _obdTsunaidaHozon(true); // ★読み直しても 覚えている★
            }
            // ★★この 業務で 一度でも 繋がったら 立てる★★ 2026-09-10
            if (_obdConnected) _konoGyoumuHozon(true);
            var _obdSupported = typeof O.isSupported === 'function' && O.isSupported();
            // ★★帯は 業務が 始まってから★★ 2026-09-09（実測）
            //   ★司さん★「この警告だして 設定とか ホームの位置 変えるなや」
            //   ★前★ 条件は「いつか 一度でも 使った」だけだった
            //     ⇒ ★開いた だけで 4秒後に 「OBDが切れました」★（何も 切れて いない）
            //   ★今★ ★業務中★の 時だけ 出す。
            //   ★訳★ 2026-06-30 の 指示は「★途切れたら★ 出して」。
            //     まだ 繋いで いないのは 途切れて いない。
            //     守るのは ★走っている 途中に 切れて 距離が 黙って 減る★ 事。
            //     始まる 前は 距離を 測って いないので 守る 物が 無い。
            var _gyoumuChuDaKa = false;
            try {
              var _bs =
                typeof Business !== 'undefined' && typeof Business.getState === 'function'
                  ? Business.getState()
                  : null;
              // ★★start_time だけでは 足りない★★ 2026-09-10（実測）
              //   ★業務終了しても start_time は ★残ります★
              //     （Business.end() は active=false / ended=true に するだけ。
              //      「業務再開」ボタンを 出す 為 わざと 残している。index.html:9120）
              //   ★実測★ 終わった 状態（active:false, ended:true）で
              //     ★帯が 出た★ ⇒ 仕事が 終わった 後に
              //     「OBDが切れました」と 言い続ける。
              //   ⇒ ★active も 見る★（今 本当に 走っているか）
              _gyoumuChuDaKa = !!(_bs && _bs.start_time && _bs.active && !_bs.ended);
            } catch (_) {
              /* 分からない 時は 出さない */
            }
            // ★★この 業務で 繋いだ のに 今 切れている★★ の時だけ 出す
            //   2026-09-10（指示役の 監査①・実測で 再現）
            //   ★前★ _obdWasConnected＝「いつか 一度でも 使った」だけ
            //     ⇒ ★今日 挿さない だけで 「切れました」★
            //   ★今★ ★この 業務で 繋いだ★ 事を 要る
            var _obdDropped =
              _obdSupported &&
              !_obdConnected &&
              _obdWasConnected &&
              _gyoumuChuDaKa &&
              _konoGyoumuDeTsunaidaKa();
            if (_obdDropped) {
              if (_obdDropSince == null) _obdDropSince = Date.now();
            } else {
              _obdDropSince = null;
            }
            var _showRecon =
              _obdDropped && _obdDropSince != null && Date.now() - _obdDropSince > 4000;
            // ★★繋いでいる 途中は 帯に 進み具合を 出す★★ 2026-09-08
            // ★★繋いでいる 途中＝段で 決める★★ 2026-11-08（車と 話している 間も 途中）
            var _tsunagichu =
              _obdSupported &&
              ((O.getStatus && O.getStatus() === 'connecting') ||
                ['erabu', 'gatt', 'kata', 'okosu'].indexOf(_obdDan) >= 0 ||
                // ★車と 話している 間（status は connected）は 業務中だけ★ 2026-11-08（叩きの 止め1）
                //   業務の 外で 帯を 出すと ホームや 設定の 上に 浮く（09-09 司さん「位置変えるなや」）＝前の 版も 業務の 外は 出ていない
                (_gyoumuChuDaKa && _obdDan === 'hanasu'));
            var reconBar = document.getElementById('obdReconnectBar');
            if (reconBar) {
              reconBar.style.display = _showRecon || _tsunagichu ? 'flex' : 'none';
              // ★★帯の 字の 順★★ 2026-11-09（進みの 字が 届く ように した 時の 直し・設計 sekkei_obd_susumi v1）
              //   ①繋いでいる 途中＝進みの 字 ②つなぎ直し＝つなぎ直しの 字（前は 古い 字に 負けた＝注4）
              //   ③訳の 字（ayamari）＝その 字 ④それ 以外＝切れました（「つながりました」等の 進みの 字を 切れた 帯に 出さない）
              if (_tsunagichu) {
                var _ji = window._obdSusumiJi || 'つないでいます';
                var _ato = window._obdSusumiMade
                  ? Math.max(0, Math.round((window._obdSusumiMade - Date.now()) / 1000))
                  : 0;
                reconBar.textContent =
                  '⏳ OBD ' + _ji + (_ato > 0 ? '（あと 約' + _ato + '秒）' : '');
              } else if (_obdDan === 'tsunagi_naoshi') {
                reconBar.textContent = '⏳ OBD つなぎ直しています（タップで選び直し）';
              } else if (window._obdSusumiKara === 'ayamari' && window._obdSusumiJi) {
                reconBar.textContent = window._obdSusumiJi;
              } else {
                reconBar.textContent = '⚠ OBDが切れました — タップで再接続';
              }
              // ★★青バーの すぐ下に ★必ず★ 浮かせる★★ 2026-09-09
              //   ★司さん★「設定とか ホームの 位置 変えるなや」
              //   ★前★ 切れた 時だけ top を 入れていたので、
              //     進み具合を 出す 時は top:auto ＝★置き場所が 成り行き任せ★だった。
              //   ★今★ ★いつでも 同じ 所★（青バーの 真下に 重ねる）
              var _ab = document.getElementById('appbar');
              var _shita = _ab ? Math.round(_ab.getBoundingClientRect().bottom) : 0;
              reconBar.style.top = (_shita > 0 ? _shita : 0) + 'px';
              // 代行中・精算では日時と料金に被るので、すぐ後に決まった席へ置く（METER-AN1 P5a）
              if (window._obiOku) window._obiOku();
            }
            // ★帯を すぐ 書き直せる ように 外へ 出す★ 2026-09-08
            window._obdBarKakinaosu = window._obdBarKakinaosu || function () {};
            if (obdChipEl) obdChipEl.classList.toggle('reconnect', _showRecon || _tsunagichu);
            var obdChipLabelEl = document.getElementById('obdChipLabel');
            // ★V7★ 機械には 繋がったが 車と まだ 話せていない＝「OBD 待ち」（押すと 切れる＝今と 同じ）
            if (obdChipLabelEl)
              obdChipLabelEl.textContent = _showRecon
                ? 'OBD 再接続'
                : _obdConnected && (_obdDan === 'hanasu' || _obdDan === 'kuruma_machi')
                  ? 'OBD 待ち'
                  : 'OBD';
            // ★業務開始画面のOBD接続ボタン: 接続済=緑/未接続=青枠で状態を反映(司さん2026-06-27)
            //   ★2026-11-08★ 緑は 車と 話せてから（tsunagatta）。機械に 繋いで 車と 話す 間・車が 黙る 間は
            //   チップと 同じ「OBD 待ち」（青枠の まま）＝前は ここだけ 緑で 運転手が 繋がったと 思って 走り出した
            var bizObd = document.getElementById('bizObdConnect');
            if (bizObd) {
              if (_obdDan === 'tsunagatta') {
                bizObd.textContent = '✅ OBD接続済';
                bizObd.style.background = '#15803d';
                bizObd.style.borderColor = '#15803d';
                bizObd.style.color = '#fff';
              } else {
                bizObd.textContent =
                  _obdConnected && (_obdDan === 'hanasu' || _obdDan === 'kuruma_machi')
                    ? '⏳ OBD 待ち'
                    : '🔌 OBDを接続';
                bizObd.style.background = '#fff';
                bizObd.style.borderColor = '#c9d6e6';
                bizObd.style.color = '#0a5fd0';
              }
            }

            // ── ★OBD切断警告 判定 (3ティアの ティアC と同じ境界)★ ──
            var drivingScreen = (function () {
              var s = document.getElementById('screenDriving');
              return !!(s && s.style.display !== 'none');
            })();
            if (!drivingScreen) {
              // 業務(走行画面)外 = 警告も「直近健全」記録もリセット (トリップ跨ぎで持ち越さない)。
              _obdLastGoodT = null;
              _obdWarnOn = false;
              _obdClearSince = null;
            } else {
              if (obdDriving) _obdLastGoodT = Date.now(); // OBDで正常駆動中=直近健全時刻を更新
              var linkUp =
                typeof O.isConnected === 'function' ? O.isConnected() === true : sp.valid;
              // OBDが「メインで走っていた(=_obdLastGoodT有り)」のに今駆動できていない:
              //   本当の切断(リンク断)は1.5s猶予(GATTイベント遅延吸収)、応答途絶(リンク生存)は6s猶予。
              var lostMs = _obdLastGoodT != null ? Date.now() - _obdLastGoodT : -1;
              var obdLost =
                _obdLastGoodT != null &&
                ((!linkUp && lostMs > 1500) || (linkUp && sp.ageMs > OBD_HOLD_MS_UI));
              if (obdLost) {
                if (!_obdWarnOn) {
                  _obdWarnOn = true; // 立ち上がりで1回だけバイブ(オフライン動作・復帰では鳴らさない)
                  try {
                    if (navigator.vibrate) navigator.vibrate(200);
                  } catch (_) {}
                }
                _obdClearSince = null;
              } else if (_obdWarnOn) {
                // 健全に戻った → 2s 連続安定でのみ解除(再接続チカチカ防止)。
                if (sp.valid && linkUp) {
                  if (_obdClearSince == null) _obdClearSince = Date.now();
                  if (Date.now() - _obdClearSince >= 2000) {
                    _obdWarnOn = false;
                    _obdClearSince = null;
                  }
                } else {
                  _obdClearSince = null; // まだ不安定 → 解除タイマーリセット
                }
              }
            }

            // ★走行中バッジ: 計測源を一目で。警告中は赤で最優先表示★
            if (driveBadge) {
              if (_obdWarnOn) {
                driveBadge.textContent = '⚠️ OBD切断→GPS(再接続中…)';
                driveBadge.style.color = '#e11d48';
              } else {
                driveBadge.textContent = obdDriving ? '🟢 OBD(車輪速度)' : '📡 GPS';
                driveBadge.style.color = obdDriving ? '#34c759' : '#007aff';
              }
            }
            // ★初回オンボーディング誘導: OBD接続/未接続を500ms毎に反映(idleで未完了時のみ表示)★
            if (typeof window._updateSetupGuide === 'function') window._updateSetupGuide();
          }, 500);
        }
        if (document.readyState === 'loading') {
          document.addEventListener('DOMContentLoaded', bindObdUI);
        } else {
          bindObdUI();
        }
      })();
