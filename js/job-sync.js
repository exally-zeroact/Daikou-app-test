// ============================================================
// js/job-sync.js
// ★メーターの実績(勤務・代行)をクラウドへ上げる層 (2026-07-31)★
//
//   事務所機能(売上 / 請求 / 給料 / 集計)の土台。これが無いと何も始まらない。
//
//   ▼設計の要点：メーター本体には一切触らない
//     業務の履歴は既に localStorage(`daikou_business_history`)に30日ぶん貯まっている。
//     このモジュールは★その貯まった物を後から読んで送るだけ★。
//     business.js も、業務の流れも、距離の計算も、1バイトも変えない。
//     → だから「送信のせいで業務が止まる」ことが原理的に起こらない。
//
//   ▼絶対に守ること
//     ・throw しない。何が起きても呼び出し元に例外を返さない。
//     ・距離と料金はメーターが確定した値をそのまま運ぶ。丸めない・補正しない・作らない。
//     ・同じ勤務を二度送らない(送れた start_time を記録)。
//     ・会社URLで活性化していない端末(自社運用・ゲートOFF)は何も送らない。
//
//   ▼限界(正直に)
//     履歴は30日で消えるので、30日以上ずっと圏外だった端末の古い勤務は上がらない。
//     (ライセンス同期が2ヶ月なので、実運用でここに当たる端末はまず無い)
// ============================================================
(function (global) {
  'use strict';

  const HISTORY_KEY = 'daikou_business_history'; // business.js が書く履歴(読むだけ)
  const K_SYNCED = 'dk_synced_shifts'; // 送信済みの勤務(start_time)の記録
  const K_COMPANY = 'dk_license_company'; // license-activate が持つ会社url_token
  // ★前回どの会社として送っていたか (2026-08-03 追加)★
  //   これが無いと「会社が変わった」ことに気づけない。下の sealForCompanySwitch を見ること。
  const K_SYNC_COMPANY = 'dk_sync_company';
  const DEVICE_ID_KEY = 'DAIKOME_DEVICE_ID';
  // ★「別の会社の物だから 絶対に 送らない」印 (2026-09-26 追加)★
  //   それまで dk_synced_shifts には ★意味の違う 2つ★ が 混ざっていた:
  //     ①サーバが 受け取った（＝中身が 変わったら 送り直してよい）
  //     ②会社が 変わったので 切り離した（＝★送ったら 別の会社の 売上に なる★）
  //   下の resendOnce は ①だけを 外す。混ざったままだと ②まで 送ってしまう。
  const K_SEAL_OTHER_CO = 'dk_seal_other_co';
  // ★取り戻しを 1回だけ 走らせる 印 (2026-09-26)★
  const K_RESEND_ONCE = 'dk_resend_once_v1';
  // ★取り消した 代行（2026-12-18 TORIKESHI 件3）★ 名簿と「事務所が 受け取った 取消」の 印（どちらも 読む・印だけ 書く）
  //   決め（当てる・突き合わせ）は js/trip-edit.js、席（seq）は Edge と 同じ meisai-row.js の torikeshiZaseki。
  const K_TORIKESHI = 'daikou_torikeshi';
  const K_TORIKESHI_OKUTTA = 'daikou_torikeshi_okutta';

  const MAX_BATCH = 20; // 1回に送る勤務の上限
  const MAX_WAYPOINTS = 50; // 代行1件あたりの経由地の上限
  const MAX_SYNCED_KEYS = 200; // 送信済み記録の保持数(これを超えたら古い順に間引く)
  const DRAIN_MAX = 5; // 取り戻しで溜まった分を吐き出す回数の上限(20件×5=100件)

  // ─── 小道具 ────────────────────────────────────────────
  function _isNum(v) {
    return typeof v === 'number' && isFinite(v);
  }
  function _str(v) {
    return typeof v === 'string' ? v : '';
  }
  function _arr(v) {
    return Array.isArray(v) ? v : [];
  }

  function _cfg() {
    try {
      if (global && global.DKConfig) return global.DKConfig;
    } catch (_) {
      /* ignore */
    }
    try {
      if (typeof require === 'function') {
        // eslint-disable-next-line no-undef, global-require
        return require('./dk-config.js');
      }
    } catch (_) {
      /* ignore */
    }
    return null;
  }

  // 取消の 決め（js/trip-edit.js）。画面では window.TripEdit、試験では require
  function _te() {
    try {
      if (global && global.TripEdit && typeof global.TripEdit.ateru === 'function')
        return global.TripEdit;
    } catch (_) {
      /* ignore */
    }
    try {
      if (typeof require === 'function') {
        // eslint-disable-next-line no-undef, global-require
        return require('./trip-edit.js');
      }
    } catch (_) {
      /* ignore */
    }
    return null;
  }
  // ★席（seq）の 決めは Edge と 同じ 1本★ supabase/functions/dk-sync-jobs/meisai-row.js の torikeshiZaseki
  //   画面は index.html の <script type="module"> が window.DKMeisaiRow に 置く（写しを 作らない）。
  //   まだ 無い 時は 生きた 代行だけの 番号で 送る（取消が 在る 勤務の 席は Edge が 同じ 関数で 決め直す）。
  function _mr() {
    try {
      if (global && global.DKMeisaiRow && typeof global.DKMeisaiRow.torikeshiZaseki === 'function')
        return global.DKMeisaiRow;
    } catch (_) {
      /* ignore */
    }
    try {
      if (typeof require === 'function') {
        // eslint-disable-next-line no-undef, global-require
        return require('../supabase/functions/dk-sync-jobs/meisai-row.js');
      }
    } catch (_) {
      /* ignore */
    }
    return null;
  }
  function _torikeshiList() {
    const T = _te();
    if (!T) return [];
    try {
      return T.torikeshiParse(_get(K_TORIKESHI)).list; // 読めない＝[]（退けるのは business.js）
    } catch (_) {
      return [];
    }
  }

  function _ls() {
    try {
      return typeof localStorage !== 'undefined' ? localStorage : global && global.localStorage;
    } catch (_) {
      return null;
    }
  }
  function _get(k) {
    try {
      const ls = _ls();
      return ls ? ls.getItem(k) : null;
    } catch (_) {
      return null;
    }
  }
  function _set(k, v) {
    try {
      const ls = _ls();
      if (ls) ls.setItem(k, v);
    } catch (_) {
      /* ignore */
    }
  }
  function _getJson(k, fallback) {
    try {
      const raw = _get(k);
      if (!raw) return fallback;
      const v = JSON.parse(raw);
      return v == null ? fallback : v;
    } catch (_) {
      return fallback;
    }
  }

  // ─── 純ロジック(テスト対象) ────────────────────────────

  // 勤務を識別する鍵 = 開始時刻。端末ごとの localStorage なので端末内で一意。
  function shiftKey(shift) {
    try {
      if (!shift || !_isNum(shift.start_time) || shift.start_time <= 0) return null;
      return String(shift.start_time);
    } catch (_) {
      return null;
    }
  }

  // まだ送っていない勤務を、古い順に、上限まで選ぶ。壊れた行は黙って捨てる。
  //
  // ★★2026-09-28 追加＝okuranai（別の会社の物は ここで 弾く）★★
  //   ★対立役に 叩かれて 見つかった 穴（私が 開けた）★
  //     `dk_seal_other_co`（＝前の会社の物だから 絶対に 送らない 印）を
  //     ★読んでいたのは resendOnce の 中 だけ★だった。
  //     ところが ★送信済みの印を 外す 道は 3本★ 在る:
  //       ①business.js resume()（[続ける]）②trip-edit.js（履歴の直し）③resendOnce
  //     ①②は `dk_synced_shifts` からしか 外さない ので、会社を 移した 端末で
  //     [続ける] を 押すだけで ★前の会社の 勤務が 新しい会社へ 上がる★。
  //     実測（本物の関数で 再現）: 切り離し直後 0件 → [続ける] の後 ★1件★。
  //     ＝2026-08-03 に 塞いだ 事故の 再発。
  //   ★直し方の 選び方★ 外す 側を 3本とも 直すのでは なく ★送る 直前で 弾く★。
  //     外す 道は これからも 増えるので、★最後の 門を 1か所★ に した方が 落ちない。
  //
  // ★★2026-12-18 TORIKESHI 件3★★ okuranai の 門の ★後で★、送信済みでも 名簿に まだ 事務所へ 届いていない
  //   取消（shift_start:trip_key が okutta に 無い）が 在り、その 代行が 勤務の 中に 在る 時は 送る。
  function selectUnsynced(history, syncedKeys, okuranai, torikeshi, okutta) {
    try {
      const done = {};
      _arr(syncedKeys).forEach(function (k) {
        done[String(k)] = true;
      });
      const dame = {};
      _arr(okuranai).forEach(function (k) {
        dame[String(k)] = true;
      });
      const todoita = {};
      _arr(okutta).forEach(function (k) {
        todoita[String(k)] = true;
      });
      const mada = function (s, key) {
        return _arr(torikeshi).some(function (e) {
          if (!e || String(e.shift_start) !== key) return false;
          const tk = e.trip_key;
          if (todoita[key + ':' + String(tk)]) return false;
          // ★勤務の 中に その 代行が 在る 時だけ★（無い 鍵で 送り続けない）
          return _arr(s.trips)
            .concat(_arr(s.torikeshi_trips))
            .some(function (t) {
              return t && _isNum(t.start_time) && t.start_time === tk;
            });
        });
      };
      const out = [];
      _arr(history).forEach(function (s) {
        const key = shiftKey(s);
        if (!key) return; // 識別できない = 送れない
        if (dame[key]) return; // ★前の会社の物＝絶対に 送らない★
        if (done[key] && !mada(s, key)) return; // 送信済み（届いていない 取消が 無い）
        out.push(s);
      });
      out.sort(function (a, b) {
        return a.start_time - b.start_time;
      });
      return out.slice(0, MAX_BATCH);
    } catch (_) {
      return [];
    }
  }

  // ★会社が変わったら、前の会社の勤務を切り離す (2026-08-03)★
  //
  //   ★何が起きるところだったか（司さんの報告から見つかった）★
  //     従業員の予備スマホをテストで使い、そのまま本番用に登録しようとしていた。
  //     その端末にはテスト時の勤務が daikou_business_history に30日ぶん残っている。
  //     ところが上の selectUnsynced は「まだ送っていないか」しか見ておらず、
  //     ★どの会社の物かを見ていなかった★。本番の勤務は0件＝テスト分は全部「未送信」。
  //     → 本番のQRを読んだ瞬間、★テストで走った分が本番の会社の売上に上がる★。
  //        売上表には普通の1件として出るので、見ただけでは気づけない。
  //
  //   ★決まり（ここを間違えると逆の事故になる）★
  //     ・会社が「無い → ある」(はじめての活性化) … ★切り離さない★
  //       従業員は活性化する前から本番のメーターで実際に働いている。
  //       その働きはその会社の物なので捨ててはいけない(30日で消える前に拾うのが目的)。
  //     ・会社が「A → B」に変わった … ★切り離す★
  //       Aのために走った分をBに請求してはいけない。
  //
  //   やり方: 履歴は1バイトも書き換えず、★今ある勤務を「送信済み」に印だけ付ける★。
  //           これから走る分は今まで通り送れる。
  function sealForCompanySwitch(store, companyToken) {
    const out = { changed: false, sealed: 0 };
    try {
      const st = store || _ls();
      if (!st) return out;
      const now = _str(companyToken);
      if (!now) return out;

      let prev = '';
      try {
        prev = _str(st.getItem(K_SYNC_COMPANY));
      } catch (_) {
        prev = '';
      }
      if (prev === now) return out; // 同じ会社のまま = 何もしない
      out.changed = true;

      // ★はじめての活性化は切り離さない★（活性化前の働きもその会社の物）
      if (prev) {
        let history = [];
        let synced = [];
        try {
          history = _arr(JSON.parse(st.getItem(HISTORY_KEY) || '[]'));
        } catch (_) {
          history = [];
        }
        try {
          synced = _arr(JSON.parse(st.getItem(K_SYNCED) || '[]'));
        } catch (_) {
          synced = [];
        }
        const keys = [];
        history.forEach(function (s) {
          const k = shiftKey(s);
          if (k) keys.push(k);
        });
        if (keys.length) {
          try {
            st.setItem(K_SYNCED, JSON.stringify(mergeSynced(synced, keys)));
            out.sealed = keys.length;
          } catch (_) {
            /* 保存できなくても業務は止めない */
          }
          // ★同じ物を「別の会社の物」としても控える (2026-09-26)★
          //   dk_synced_shifts だけだと「送れた物」と見分けが付かず、
          //   ★取り戻し(resendOnce)が 前の会社の勤務まで 送ってしまう★。
          try {
            let other = [];
            try {
              other = _arr(JSON.parse(st.getItem(K_SEAL_OTHER_CO) || '[]'));
            } catch (_) {
              other = [];
            }
            st.setItem(K_SEAL_OTHER_CO, JSON.stringify(mergeSynced(other, keys)));
          } catch (_) {
            /* ignore */
          }
        }
      }

      try {
        st.setItem(K_SYNC_COMPANY, now);
      } catch (_) {
        /* ignore */
      }
      return out;
    } catch (_) {
      return out; // ★絶対に throw しない★
    }
  }

  // ★既に動いている端末のための引き継ぎ (2026-08-03)★
  //
  //   ★穴★ dk_sync_company は今日足した新しい記録なので、
  //   ★今動いている端末には全部「無い」★。すると sealForCompanySwitch から見て
  //   どれも「はじめての活性化」に見え、★切り離しが効かない★。
  //   ＝テストで使った端末が本番のQRを読んでも、古い勤務がそのまま上がってしまう。
  //
  //   ★塞ぎ方★ 起動時に一度だけ、今の会社(dk_license_company)を dk_sync_company に写す。
  //     ・テストで活性化済みの端末 … 前の会社が入る → 本番へ切り替わった時に切り離される ✓
  //     ・一度も活性化していない端末 … 空のまま → はじめての活性化として扱われる ✓
  //       （従業員が活性化前から働いている分は、今までどおり拾う）
  function adoptCurrentCompanyOnce(store) {
    try {
      const st = store || _ls();
      if (!st) return false;
      let already = '';
      try {
        already = _str(st.getItem(K_SYNC_COMPANY));
      } catch (_) {
        already = '';
      }
      if (already) return false; // もう写してある
      let cur = '';
      try {
        cur = _str(st.getItem(K_COMPANY));
      } catch (_) {
        cur = '';
      }
      if (!cur) return false; // 一度も活性化していない = 何もしない
      st.setItem(K_SYNC_COMPANY, cur);
      return true;
    } catch (_) {
      return false; // ★絶対に throw しない★
    }
  }

  // 送信する形に整える。★値は作らない・変えない★。派生値(比率/平均)は載せない。
  //   ★2026-12-18 TORIKESHI 件3★ 名簿（torikeshi・省くと 倉庫から 読む）を 当ててから 作る:
  //   trips[]＝生きている 代行だけ・取消は 別の 欄 torikeshi_trips（Edge 件2 §2）。取消が 無い 勤務は 今までと 同じ 形。
  function toPayload(shift, torikeshi) {
    try {
      if (!shift || !_isNum(shift.start_time)) return null;
      const T = _te();
      const tkList = torikeshi === undefined ? _torikeshiList() : _arr(torikeshi);
      if (T && tkList.length) shift = T.ateru(shift, tkList);

      const trips = _arr(shift.trips)
        .filter(function (t) {
          return t && _isNum(t.distance_m) && _isNum(t.fare_yen);
        })
        .slice()
        .sort(function (a, b) {
          const at = _isNum(a.start_time) ? a.start_time : 0;
          const bt = _isNum(b.start_time) ? b.start_time : 0;
          return at - bt;
        })
        .map(function (t, i) {
          // 掛け先(請求書払い)。会社が選ばれていなければ現金。
          // 変な支払区分が来たら現金に倒す(倉庫に変な値を入れない)。
          // ★PayPay（denshi）は 相手無しの 時だけ 運ぶ★ 2026-12-15 B6（［PayPayで精算］→事務所の 電子決済）
          const custId = typeof t.customer_id === 'string' && t.customer_id ? t.customer_id : null;
          const payType =
            custId && t.payment_type === 'invoice'
              ? 'invoice'
              : !custId && t.payment_type === 'denshi'
                ? 'denshi'
                : 'cash';
          return {
            seq: i + 1, // 何件目か = 請求書の明細順を毎回同じにする
            distance_m: t.distance_m, // ★メーター確定値をそのまま★
            fare_yen: t.fare_yen, // ★メーター確定値をそのまま★
            customer_id: custId,
            customer_name: custId ? _str(t.customer_name) : '',
            // ★誰が乗ったか(会長/社長/専務など) 2026-08-05★
            //   請求書の備考に入り、そこで小計が分かれる会社がある(標様建設)。
            //   運ばないと★その会社の行だけ仕分けから外れる★。
            customer_note: custId ? _str(t.customer_note) : '',
            payment_type: payType,
            start_time: _isNum(t.start_time) ? t.start_time : null,
            end_time: _isNum(t.end_time) ? t.end_time : null,
            start_address: _str(t.start_address),
            end_address: _str(t.end_address),
            waypoints: _arr(t.waypoints)
              .slice(0, MAX_WAYPOINTS)
              .map(function (w) {
                return {
                  address: _str(w && w.address),
                  timestamp: _isNum(w && w.timestamp) ? w.timestamp : null,
                };
              }),
          };
        });

      // ★取り消した 代行（件3 §3）★ 鍵（始めの 時刻）が 無い 物は 送れない（Edge も 落とす）
      const kesu = _arr(shift.torikeshi_trips)
        .filter(function (t) {
          return t && _isNum(t.start_time);
        })
        .slice()
        .sort(function (a, b) {
          return a.start_time - b.start_time;
        })
        .map(function (t) {
          const custId = typeof t.customer_id === 'string' && t.customer_id ? t.customer_id : null;
          return {
            trip_start_ms: t.start_time,
            distance_m: _isNum(t.distance_m) ? t.distance_m : null,
            fare_yen: _isNum(t.fare_yen) ? t.fare_yen : null,
            customer_name: custId ? _str(t.customer_name) : '',
            payment_type:
              custId && t.payment_type === 'invoice'
                ? 'invoice'
                : !custId && t.payment_type === 'denshi'
                  ? 'denshi'
                  : 'cash',
            torikeshi_at: _isNum(t.torikeshi_at) ? t.torikeshi_at : null,
          };
        });
      if (kesu.length) {
        // 席＝Edge と 同じ 関数（MERGE RULE）。生きた 代行と 取消を 鍵の 順に 並べ seq を 振る
        const MR = _mr();
        if (MR) {
          MR.torikeshiZaseki({ trips: trips, torikeshi: kesu }).forEach(function (z) {
            z.item.seq = z.seq;
          });
        }
      }

      const out = {
        start_time: shift.start_time,
        end_time: _isNum(shift.end_time) ? shift.end_time : null,
        elapsed_sec: _isNum(shift.elapsed_sec) ? shift.elapsed_sec : null,
        total_distance_m: _isNum(shift.total_distance_m) ? shift.total_distance_m : null,
        actual_total_m: _isNum(shift.actual_total_m) ? shift.actual_total_m : null,
        empty_distance_m: _isNum(shift.empty_distance_m) ? shift.empty_distance_m : null,
        fare_total_yen: _isNum(shift.fare_total_yen) ? shift.fare_total_yen : null,
        trip_count: _isNum(shift.trip_count) ? shift.trip_count : trips.length,
        // ★★見えなかった分（後から「本当に 走ったか」を 確かめる為）★★ 2026-09-01
        //   ★数える 仕組みは もう 本番に 在ります★（pipeline-distance.mienakattaBun）。
        //   ですが ★その値は 課金の Worker の 中★に あり、まだ ここまで 来ていません。
        //   ⇒ ここは ★来たら そのまま 上げる★形に しておきます（来なければ null）。
        //   ★料金・距離には 一切 効きません★（記録するだけ）。
        //   ・mienai_kaisuu … 点が 途切れて 捨てた 回数
        //   ・mienai_byou  … 捨てた 秒数の 合計
        //   ・mienai_m     … 穴を 埋められず 捨てた 距離（★3つの 合計では ない★）
        mienai_kaisuu: _isNum(shift.mienai_kaisuu) ? shift.mienai_kaisuu : null,
        mienai_byou: _isNum(shift.mienai_byou) ? shift.mienai_byou : null,
        mienai_m: _isNum(shift.mienai_m) ? shift.mienai_m : null,
        trips: trips,
      };
      if (kesu.length) out.torikeshi_trips = kesu;
      return out;
    } catch (_) {
      return null;
    }
  }

  // ★どれを「送信済み」にしてよいか (2026-08-04)★
  //
  //   ★直した穴★ 旧:
  //     const acceptedKeys = _arr(j.accepted).length
  //       ? _arr(j.accepted)
  //       : shifts.map(s => s.start_time);   ← ★ここ★
  //   サーバが accepted を返さない／空の時、★送った全部を「送信済み」にしていた★。
  //   サーバが弾いていても端末は「送った」と記録し、★二度と送らない＝黙って消える★。
  //
  //   ★新しい決まり★ サーバが「受け取った」と言った物だけを送信済みにする。
  //   分からない時は送信済みにしない ＝ 次回また送る（★二重はサーバ側の dk_ref が弾く★）。
  //   ※実物のサーバ(dk-sync-jobs/index.ts:167)は accepted を必ず返している（確認済み）。
  function acceptedKeysOf(res, shifts) {
    try {
      if (!res || typeof res !== 'object') return [];
      const acc = _arr(res.accepted);
      if (!acc.length) return []; // ★分からない＝送信済みにしない★
      // 送った物の中に在る物だけ（サーバが余計な物を返しても拾わない）
      const sent = {};
      _arr(shifts).forEach(function (s) {
        if (s && _isNum(s.start_time)) sent[String(s.start_time)] = true;
      });
      return acc.filter(function (k) {
        return sent[String(k)];
      });
    } catch (_) {
      return [];
    }
  }

  // ★★取り戻し＝既に消えている分を もう一度 上げさせる (2026-09-26)★★
  //
  //   ★なぜ要るか★ [終了]→(Wi-Fiで送信)→[続ける]→もう何件か→[終了] の時、
  //     business.js が ★印を外していなかった★ので「続きを足した版」が
  //     ★二度と上がらなかった★。事務所には途中までの件数・距離・売上・勤務時間しか無い。
  //     直し(business.js:resume)はこれから起きる分にしか効かない。
  //     ⇒ ★もう消えている分★は、端末にまだ残っている履歴から送り直す。
  //
  //   ★やること★ 「手元の履歴に在る」かつ「送信済みの印が付いている」勤務の印を外す。
  //     次の sync で送り直され、サーバが ★upsert + dk_trips 入れ直し★ で置き換える。
  //     中身が既に合っている勤務は ★同じ物で上書きされるだけ＝害が無い★
  //     （請求書も extra.dk_ref で二重にならない）。
  //
  //   ★送ってはいけない物を外さない★
  //     dk_seal_other_co に入っている勤務は ★前の会社の物★なので絶対に外さない。
  //
  //   ★限界(正直に)★ dk_seal_other_co は今日足した記録なので、
  //     ★今日より前に会社を移った端末★では空になる。
  //     本番で数えた(2026-09-26): 会社1社・端末3台・★2社にまたがる端末 0台★
  //     ＝今の本番には当てはまる端末が居ない。テスト線も 0台。
  //     ★これは「今 居ない」であって「構造上 起きない」ではない★。
  //     これから会社を移る端末は上の記録で守られる。
  //
  //   ★1回だけ★ dk_resend_once_v1 で止める(毎回走らせると通信を無駄に増やす)。
  function resendOnce(store) {
    const out = { ran: false, unsealed: 0 };
    try {
      const st = store || _ls();
      if (!st) return out;
      let done = '';
      try {
        done = _str(st.getItem(K_RESEND_ONCE));
      } catch (_) {
        done = '';
      }
      if (done) return out; // もう走らせた
      out.ran = true;

      let history = [];
      let synced = [];
      let other = [];
      try {
        history = _arr(JSON.parse(st.getItem(HISTORY_KEY) || '[]'));
      } catch (_) {
        history = [];
      }
      try {
        synced = _arr(JSON.parse(st.getItem(K_SYNCED) || '[]'));
      } catch (_) {
        synced = [];
      }
      try {
        other = _arr(JSON.parse(st.getItem(K_SEAL_OTHER_CO) || '[]'));
      } catch (_) {
        other = [];
      }

      const inHistory = {};
      history.forEach(function (s) {
        const k = shiftKey(s);
        if (k) inHistory[k] = true;
      });
      const noSend = {};
      other.forEach(function (k) {
        noSend[String(k)] = true;
      });

      const next = synced.filter(function (k) {
        const key = String(k);
        if (!inHistory[key]) return true; // 手元に無い＝送り直せない。印はそのまま
        if (noSend[key]) return true; // ★前の会社の物＝絶対に外さない★
        return false; // 外す＝次の sync で送り直す
      });
      // ★★2026-09-29 直し＝「1回だけ」の 印を ★先に★ 書く★★
      //   ★対立役に 叩かれて 見つかった（私の 片手落ち）★
      //     前は「印を 外す → 1回だけの 印を 付ける」の 順で、後者を try で 握り潰していた。
      //     倉庫が 満杯の 端末は ★新しい鍵だけ 作れない★ので
      //       ・印は 外せる（既に 在る鍵・短くなる＝通る）
      //       ・`dk_resend_once_v1` は 付かない
      //     ⇒ ★起動の たびに 全件 送り直す★（実測: 5起動 5回とも 走った）
      //     ⇒ 事務所が 手で 直した 金額が ★毎晩 メーターの値に 戻る★。
      //   ★同じ形を business.js:end で 09-28 に 塞いだのに ここは 塞いでいなかった★
      //     ＝[[feedback_mihon_no_michi_ga_futatsu_aru_toki_katahou_dake_naosu_na]]
      //   ★直し★ 先に 印を 書き、書けなかったら ★1件も 外さずに 帰る★。
      //     （取り戻しを 1回 やり損ねる方が、毎晩 上書きするより ずっと 安い）
      try {
        st.setItem(K_RESEND_ONCE, String(Date.now()));
      } catch (_) {
        return out; // ★1回だけの 印が 付けられない＝取り戻しを やらない★
      }
      out.unsealed = synced.length - next.length;
      if (out.unsealed > 0) {
        try {
          st.setItem(K_SYNCED, JSON.stringify(next));
        } catch (_) {
          return out; // 書けなかった＝印は付いたまま。次の起動でまた試す
        }
      }
      return out;
    } catch (_) {
      return out; // ★絶対に throw しない★
    }
  }

  // 送信済み記録に足す(重複なし・増えすぎたら古い順に間引く)
  function mergeSynced(existing, added) {
    try {
      const seen = {};
      const all = [];
      _arr(existing)
        .concat(_arr(added))
        .forEach(function (k) {
          const s = String(k);
          if (seen[s]) return;
          seen[s] = true;
          all.push(s);
        });
      if (all.length <= MAX_SYNCED_KEYS) return all;
      // 新しい方(start_time が大きい方)を残す
      all.sort(function (a, b) {
        return Number(a) - Number(b);
      });
      return all.slice(all.length - MAX_SYNCED_KEYS);
    } catch (_) {
      return [];
    }
  }

  // ─── 実行部(薄い) ──────────────────────────────────────

  function _deviceId() {
    return _get(DEVICE_ID_KEY) || '';
  }

  function _online() {
    try {
      return typeof navigator === 'undefined' || navigator.onLine !== false;
    } catch (_) {
      return true;
    }
  }

  // 送る。返り値は必ずオブジェクト(throw しない)。
  // ★★2026-09-29 直し＝錠を sync() 自身に 移した★★
  //   ★対立役の 2人目に 叩かれて 見つかった（私の 直しが 不完全だった）★
  //     9/28 に 足した 錠は ★init() の 中の 閉じ込め変数★で、
  //     init の ドレイン鎖 しか 守っていなかった。
  //     ところが sync() は ★外から 直に 2本 呼ばれている★:
  //       index.html:10630（[業務終了]の 直後）／index.html:13593（履歴の 直しの 反映）
  //     ⇒ 錠を 通らずに 重なる ⇒ K_SYNCED を 始めに 読み 終わりに 書き戻すので
  //       ★印が 消し合い 同じ勤務が 何度も 飛ぶ★（＝dk_trips の 入れ直しも 何度も 走る）。
  //   ★直し★ 錠を ★モジュールの 高さ★ に 置き、sync() の 入口で 掛ける。
  //     ★走っている物を 返す（coalesce）★＝呼んだ側は ちゃんと 結果を 受け取れる
  //     （「busy」で 帰すと [業務終了]の トーストが 嘘に なる）。
  let _ugoiteru = null;
  // ★走っている 間に 呼ばれたら、終わった 後に もう 1回 回す★（2026-10-12・taiketsu の 指摘）
  //   前は 重ねた 呼びを 捨てていた＝送っている 間に 直した 勤務・終えた 勤務は 次に アプリを
  //   開くまで 送られず、画面の「事務所へ送り直します」「事務所に送りました（n件）」が 嘘に なった。
  //   送っている 間に 中身が 変わった 勤務（_sync が 送信済みに しなかった 物）も 同じく 回し直す。
  let _mataYobareta = false;
  const MATA_MAX = 3; // 回し直しの 上限（直しが 続いても 止まる）
  const MATA_ATO_MS = 1500; // 上限で 止まった 時に もう 1回 送るまでの 間
  async function sync() {
    if (_ugoiteru) {
      _mataYobareta = true;
      return _ugoiteru; // ★重ねない・走っている物の 結果を 返す（回し直しの 分も 含む）★
    }
    _ugoiteru = (async function () {
      let r = await _sync();
      for (let i = 0; i < MATA_MAX && _mataYobareta; i++) {
        _mataYobareta = false;
        const r2 = await _sync();
        if (r2.ok && r2.sent > 0) {
          // 同じ 勤務を 2回 送った 時は 1件と 数える（「◯件 送りました」を 盛らない）
          const keys = mergeSynced(r.ok ? r.keys : [], r2.keys);
          r = { ok: true, sent: keys.length, reason: '', keys: keys };
        } else if (!r2.ok) {
          r = r2; // 送れなかった＝今の 本当の 様子（圏外 等）を 返す
        }
      }
      return r;
    })().finally(function () {
      // ★上限で 止まった 時も 直しを 捨てない★（taiketsu の 指摘：1回の 送りの 間に 4回 直すと
      //   最後の 額が 次に アプリを 開くまで 出なかった）＝少し 置いて もう 1回 送る
      const nokori = _mataYobareta;
      _mataYobareta = false;
      _ugoiteru = null;
      if (nokori) {
        try {
          setTimeout(function () {
            sync();
          }, MATA_ATO_MS);
        } catch (_) {
          /* 置けなくても 印は 外れた まま＝次の 送りで 届く */
        }
      }
    });
    // ★RSLOG-B★ 業務の 送りが 返った 後に、錠の 外で 待たずに 止まった 側の 印を 送る（結果は 変えない）
    _ugoiteru.then(
      function (r) {
        if (r && r.ok === true) _ssKick();
      },
      function () {}
    );
    return _ugoiteru;
  }

  // ─── 止まった 側の 数え（RSLOG-B・2026-12-17）────────────────
  //   定め reports/daikome_rslog_B_2026-12-17.md。数えるのは 会社URLで 活性化した 端末だけ（同意の 値に 関わらない）。
  //   控え dk_stopside_q＝[{i,b}]（i＝端末の 中だけの 印・b＝送る 物 {v,press,kind,off,diff,ver}）。最大200・壊れた控え＝空。
  //   送りは 頭50件・{ok:true}＝覚えた i だけ 消す・{off:true}＝空＋24時間 数えない・{done:true}＝空＋この版では もう 数えない。
  //   too_many・invalid_url・unknown_device（何度 送っても 通らない）＝空＋24時間 数えない（送り続けない）。
  //   それ以外の 失敗・投げた・固まった＝消さない・黙る。★一度きりの 測り★＝決めが 済んだら RSLOG-X で 外す。
  const K_SS_Q = 'dk_stopside_q';
  const K_SS_OFF = 'dk_stopside_off_until';
  const K_SS_DONE = 'dk_stopside_done';
  const SS_MAX = 200;
  const SS_BATCH = 50;
  const SS_TIMEOUT_MS = 10000;
  const SS_OFF_MS = 24 * 60 * 60 * 1000;
  const SS_GIVEUP = ['too_many', 'invalid_url', 'unknown_device'];
  const SS_VER_RE = /^[\w.-]{1,40}$/;
  let _ssVerVal = null;
  let _ssVerP = null;
  let _ssBusy = false;
  let _ssSeq = 0;

  // 版名＝配っている sw.js の CACHE_NAME（版が 上がれば 変わる）。取れない＝'unknown'（次に また 取りに 行く）
  function _ssVer() {
    if (_ssVerVal) return Promise.resolve(_ssVerVal);
    if (_ssVerP) return _ssVerP;
    _ssVerP = new Promise(function (resolve) {
      let fin = false;
      const done = function (v) {
        if (fin) return;
        fin = true;
        const ok = typeof v === 'string' && SS_VER_RE.test(v);
        if (ok) _ssVerVal = v;
        _ssVerP = null;
        resolve(ok ? v : 'unknown');
      };
      try {
        if (global && typeof global.DK_SW_CACHE === 'string') return done(global.DK_SW_CACHE);
        const sw = typeof navigator !== 'undefined' && navigator.serviceWorker;
        if (!sw || !sw.controller || typeof MessageChannel === 'undefined') return done(null);
        const ch = new MessageChannel();
        ch.port1.onmessage = function (ev) {
          done(ev && ev.data && ev.data.type === 'CACHE_NAME' ? ev.data.value : null);
        };
        sw.controller.postMessage({ type: 'GET_CACHE_NAME' }, [ch.port2]);
        setTimeout(function () {
          done(null);
        }, 2000);
      } catch (_) {
        done(null);
      }
    });
    return _ssVerP;
  }

  function _ssQ() {
    try {
      const v = JSON.parse(_get(K_SS_Q) || '[]');
      if (!Array.isArray(v)) return [];
      return v.filter(function (x) {
        return x && typeof x.i === 'string' && x.b && typeof x.b === 'object';
      });
    } catch (_) {
      return [];
    }
  }
  function _ssSave(q) {
    _set(K_SS_Q, JSON.stringify(q));
  }
  function _ssStop(ms) {
    _ssSave([]);
    _set(K_SS_OFF, String(Date.now() + ms));
  }

  // 数えて よいか（同期・business.js が 計算の 前に 聞く）
  function stopSideOn() {
    try {
      if (!_get(K_COMPANY) || !_deviceId()) return false;
      const until = Number(_get(K_SS_OFF));
      if (isFinite(until) && until > Date.now()) return false;
      if (_ssVerVal && _get(K_SS_DONE) === _ssVerVal) return false;
      return true;
    } catch (_) {
      return false;
    }
  }

  // 1件 控えに 足す（f＝{v,press,kind,off,diff}・ver は ここで 付ける）。投げない。
  async function stopSideAdd(f) {
    try {
      if (!f || !stopSideOn()) return false;
      const ver = await _ssVer();
      if (!stopSideOn() || _get(K_SS_DONE) === ver) return false;
      const b = { v: 1, press: f.press, kind: f.kind, off: f.off, diff: f.diff === true, ver: ver };
      const q = _ssQ();
      _ssSeq = (_ssSeq + 1) % 1000000;
      q.push({ i: Date.now().toString(36) + '.' + _ssSeq.toString(36), b: b });
      if (q.length > SS_MAX) q.splice(0, q.length - SS_MAX);
      _ssSave(q);
      return true;
    } catch (_) {
      return false;
    }
  }

  function _ssKick() {
    try {
      const p = stopSideSend();
      if (p && typeof p.catch === 'function') p.catch(function () {});
    } catch (_) {
      /* 黙る */
    }
  }

  // 送る（同時に 1本・10秒で 切る・投げない）。返り値は 試験の ための 様子の 字。
  async function stopSideSend() {
    if (_ssBusy) return 'busy';
    _ssBusy = true;
    let timer = null;
    try {
      if (!stopSideOn()) return 'off';
      if (!_online()) return 'offline';
      const cfg = _cfg();
      if (!cfg) return 'no_config';
      const head = _ssQ().slice(0, SS_BATCH);
      if (!head.length) return 'empty';
      const ids = {};
      head.forEach(function (x) {
        ids[x.i] = true;
      });
      const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const res = await Promise.race([
        fetch(cfg.fn('dk-stop-side'), {
          method: 'POST',
          headers: cfg.headers(),
          body: JSON.stringify({
            url_token: _get(K_COMPANY),
            device_id: _deviceId(),
            items: head.map(function (x) {
              return x.b;
            }),
          }),
          signal: ac ? ac.signal : undefined,
        }),
        new Promise(function (_, reject) {
          timer = setTimeout(function () {
            try {
              if (ac) ac.abort();
            } catch (_) {
              /* ignore */
            }
            reject(new Error('timeout'));
          }, SS_TIMEOUT_MS);
        }),
      ]);
      const j = await res.json();
      if (j && j.ok === true && j.done === true) {
        const ver = await _ssVer();
        _ssSave([]);
        _set(K_SS_DONE, ver);
        return 'done';
      }
      if (j && j.ok === true && j.off === true) {
        _ssStop(SS_OFF_MS);
        return 'off24';
      }
      if (j && j.ok === true) {
        _ssSave(
          _ssQ().filter(function (x) {
            return !ids[x.i];
          })
        );
        return 'sent';
      }
      if (j && SS_GIVEUP.indexOf(j.reason) >= 0) {
        _ssStop(SS_OFF_MS);
        return 'giveup';
      }
      return 'kept';
    } catch (_) {
      return 'kept';
    } finally {
      if (timer) clearTimeout(timer);
      _ssBusy = false;
    }
  }

  async function _sync() {
    try {
      const companyToken = _get(K_COMPANY);
      const deviceId = _deviceId();
      // 会社URLで活性化していない端末(自社運用/ゲートOFF)は送らない = 送り先の会社が無い
      if (!companyToken || !deviceId) return { ok: false, sent: 0, reason: 'not_activated' };

      // ★会社が変わっていたら、前の会社の勤務をここで切り離す (2026-08-03)★
      //   ネットの前に必ず通す。圏外でも切り離しは効かせる（次に繋がった時に上がってしまうため）。
      sealForCompanySwitch(null, companyToken);

      if (!_online()) return { ok: false, sent: 0, reason: 'offline' };

      const cfg = _cfg();
      if (!cfg) return { ok: false, sent: 0, reason: 'no_config' };

      const history = _getJson(HISTORY_KEY, []);
      const synced = _getJson(K_SYNCED, []);
      // ★最後の門★ 前の会社の物は 何が あっても 送らない（上の selectUnsynced の 注記を 見る）
      const okuranai = _getJson(K_SEAL_OTHER_CO, []);
      const tkList = _torikeshiList();
      const targets = selectUnsynced(
        history,
        synced,
        okuranai,
        tkList,
        _getJson(K_TORIKESHI_OKUTTA, [])
      );
      if (!targets.length) return { ok: true, sent: 0, reason: 'nothing_to_send' };

      const shifts = targets
        .map(function (s) {
          return toPayload(s, tkList);
        })
        .filter(Boolean);
      if (!shifts.length) return { ok: true, sent: 0, reason: 'nothing_valid' };

      let res, j;
      try {
        res = await fetch(cfg.fn('dk-sync-jobs'), {
          method: 'POST',
          headers: cfg.headers(),
          body: JSON.stringify({
            url_token: companyToken,
            device_id: deviceId,
            shifts: shifts,
          }),
        });
        j = await res.json();
      } catch (_) {
        return { ok: false, sent: 0, reason: 'offline' }; // 通信できなかった = 次回また送る
      }

      if (!j || !j.ok) return { ok: false, sent: 0, reason: (j && j.reason) || 'error' };

      // ★サーバが「受け取った」と言った物だけを送信済みにする (2026-08-04)★
      //   旧: accepted が空/無い時は「送った全部」を送信済みにしていた
      //       → サーバが弾いていても端末は送ったことにして★二度と送らない＝黙って消える★
      const acceptedKeys = acceptedKeysOf(j, shifts);
      // ★送っている 間の 直しを 消さない★（2026-10-12・指示役の 候補を 試験で 赤に して 直した）
      //   前は 送る 前に 読んだ 印に 足して 書き戻していた。
      //   A：送っている 間に trip-edit が 外した 印（別の 送信済みの 勤務）が 書き戻しで 戻る。
      //   B：送っている その 勤務が 直されても、事務所が 受け取ったのは 直す 前の 額＝送信済みに すると
      //      直した 額が 二度と 送られない。
      //   ⇒ 印は 書く 直前に 読み直し、中身が 送った 時と 同じ 勤務だけ 送信済みに する。
      const imaNoRireki = {};
      const tkIma = _torikeshiList();
      _arr(_getJson(HISTORY_KEY, [])).forEach(function (s) {
        const p = toPayload(s, tkIma);
        if (p) imaNoRireki[String(p.start_time)] = JSON.stringify(p);
      });
      const okutta = {};
      shifts.forEach(function (p) {
        okutta[String(p.start_time)] = JSON.stringify(p);
      });
      const kawaranai = acceptedKeys.filter(function (k) {
        return imaNoRireki[String(k)] === okutta[String(k)];
      });
      if (kawaranai.length) {
        _set(K_SYNCED, JSON.stringify(mergeSynced(_getJson(K_SYNCED, []), kawaranai)));
        // ★届いた 取消の 印（件3 §3）★ 受け取られた 中身に 在った 取消の 鍵だけ（読めない 印は [] から）
        const uketa = {};
        kawaranai.forEach(function (k) {
          uketa[String(k)] = true;
        });
        const mae = _arr(_getJson(K_TORIKESHI_OKUTTA, [])).map(String);
        const aru = {};
        mae.forEach(function (k) {
          aru[k] = true;
        });
        const tasu = [];
        shifts.forEach(function (p) {
          if (!uketa[String(p.start_time)]) return;
          _arr(p.torikeshi_trips).forEach(function (t) {
            const k = String(p.start_time) + ':' + String(t.trip_start_ms);
            if (!aru[k]) {
              aru[k] = true;
              tasu.push(k);
            }
          });
        });
        if (tasu.length) _set(K_TORIKESHI_OKUTTA, JSON.stringify(mae.concat(tasu)));
      }
      if (kawaranai.length < acceptedKeys.length) _mataYobareta = true; // 直った 中身を すぐ 送る
      return {
        ok: true,
        sent: acceptedKeys.length,
        keys: acceptedKeys.map(String),
        // 送ったのに1件も受け取られなかった＝次回また送る（黙って消さない）
        reason: acceptedKeys.length ? '' : 'not_accepted',
      };
    } catch (_) {
      return { ok: false, sent: 0, reason: 'error' }; // ★絶対に throw しない★
    }
  }

  // 起動時 + オンライン復帰時に自動で送る。業務の邪魔は一切しない(裏で走るだけ)。
  function init() {
    try {
      // ★一番はじめに、今の会社を控える (2026-08-03)★
      //   これをやらないと、既に動いている端末では切り離しが効かない
      //   （dk_sync_company が無く「はじめての活性化」に見えるため）。
      //   ★QRを読む前に通る★ので、テスト会社→本番会社の切り替わりを捕まえられる。
      adoptCurrentCompanyOnce(null);

      // ★取り戻し (2026-09-26)★ 消えている分の印を外す。1回だけ。
      //   ★adoptCurrentCompanyOnce の後★に置くこと
      //   （先に会社の控えを済ませないと、切り離しの判定が狂う）。
      resendOnce(null);

      // ★溜まった分を吐き出す (2026-09-26)★
      //   1回の sync は MAX_BATCH 件までしか送らない。取り戻しで一度に
      //   20件を超えて印が外れると、★昔は次にアプリを開くまで残りが上がらなかった★。
      //   満杯で返ってきた間だけ続けて回す(上限 DRAIN_MAX = 空回りしない)。
      // ★★2026-09-28 直し＝上限が 上限に なっていなかった★★
      //   ★対立役に 叩かれて 見つかった（私が 開けた 穴）★
      //     kai は ★run() 1本ごとの 数★ だった。`online` は 車庫や トンネルの 出口で
      //     ★連発する★ので、鳴るたび kai=0 の 新しい 連鎖が 始まり 上限が 効かない。
      //     しかも sync() は 送信済みの印を ★始めに 1回 読んで★ 終わりに 書き戻すので、
      //     同時に 走った 別の 連鎖が 付けた 印を ★消し合う★。
      //     実測（対立役・本物の init/sync）: POST 27回／のべ 405件（溜まりは 45件）。
      //     ⇒ 事務所への POST・dk_trips の 入れ直し・請求明細の 書き込みが 何倍にも なる。
      //   ★直し★ ①★走っている間は 次を 始めない（1本だけ）★ ②数を モジュールで 持つ
      //     ＝online が 何回 鳴っても 走るのは 1本・上限は 全体で DRAIN_MAX。
      let _hashitteru = false;
      let _kai = 0;
      const run = function () {
        try {
          if (_hashitteru) return; // ★もう 1本 走っている＝重ねない★
          _hashitteru = true;
          _kai = 0;
          const owari = function () {
            _hashitteru = false;
          };
          const tsugi = function () {
            _kai++;
            let p;
            try {
              p = sync();
            } catch (_) {
              owari();
              return;
            }
            if (!p || typeof p.then !== 'function') {
              owari();
              return;
            }
            p.then(function (r) {
              if (!r || !r.ok || !r.sent) return owari(); // 送れていない＝繰り返さない
              if (r.sent < MAX_BATCH) return owari(); // 満杯でない＝もう残っていない
              if (_kai >= DRAIN_MAX) return owari();
              tsugi();
            }).catch(owari);
          };
          tsugi();
        } catch (_) {
          _hashitteru = false;
        }
      };
      run();
      if (global && typeof global.addEventListener === 'function') {
        global.addEventListener('online', run);
      }
    } catch (_) {
      /* ignore */
    }
  }

  const api = {
    // 純ロジック(テスト対象)
    shiftKey: shiftKey,
    selectUnsynced: selectUnsynced,
    toPayload: toPayload,
    mergeSynced: mergeSynced,
    acceptedKeysOf: acceptedKeysOf,
    sealForCompanySwitch: sealForCompanySwitch,
    adoptCurrentCompanyOnce: adoptCurrentCompanyOnce,
    resendOnce: resendOnce,
    // 実行
    sync: sync,
    init: init,
    // 止まった 側の 数え（RSLOG-B）
    stopSideOn: stopSideOn,
    stopSideAdd: stopSideAdd,
    stopSideSend: stopSideSend,
    K_SS_Q: K_SS_Q,
    K_SS_OFF: K_SS_OFF,
    K_SS_DONE: K_SS_DONE,
    // 定数
    MAX_BATCH: MAX_BATCH,
    MAX_WAYPOINTS: MAX_WAYPOINTS,
    MAX_SYNCED_KEYS: MAX_SYNCED_KEYS,
    DRAIN_MAX: DRAIN_MAX,
    K_SYNCED: K_SYNCED,
    K_SEAL_OTHER_CO: K_SEAL_OTHER_CO,
    K_RESEND_ONCE: K_RESEND_ONCE,
    K_TORIKESHI: K_TORIKESHI,
    K_TORIKESHI_OKUTTA: K_TORIKESHI_OKUTTA,
  };

  if (global) global.JobSync = api;
  /* eslint-disable no-undef */
  if (typeof module !== 'undefined' && typeof module.exports !== 'undefined') {
    module.exports = api;
  }
  /* eslint-enable no-undef */
})(typeof window !== 'undefined' ? window : globalThis);
