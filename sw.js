// ===========================================
// sw.js（ServiceWorker・ダイコメPWA対応）
// 2026/04/30 更新：SWR（Stale-While-Revalidate）戦略に変更
//
// 戦略：
//   外部API（Firebase等）：ネットワークのみ
//   静的アセット（icon・manifest）：キャッシュ優先
//   道路データ・HTML・JS・CSS：SWR（キャッシュ即返し＋裏で更新）
//
// SWR の挙動：
//   1. キャッシュから即時返す（速い・オフラインOK）
//   2. 同時にネット取得（バックグラウンド）
//   3. 取得成功したらキャッシュ更新
//   4. 次回起動時に新版が反映される
//
// 効果：
//   ✅ 起動が瞬時（1ms・キャッシュから）
//   ✅ オフラインで完全動作
//   ✅ ネットつながったら自動更新（翌起動反映）
//   ✅ 業務中に急にバージョン変わらない（安全）
//
// ★★2026-09-28 追記＝「翌起動反映」は ★タスクキルの 事では ない★★★
//   司さん「タスクキルせな バージョンが 更新されないのを どうにかしろ」
//   ここ（服）は 前から 正しかった：install の 最後で skipWaiting・activate で clients.claim
//   ＝新しい 服は すぐ 着る。★止めていたのは 画面の 側★（index.html）。
//     読み直しを 止める 判定が「business の start_time が 在るか」だった。
//     start_time は [業務終了] を 押しても 消えない（消えるのは [終了] か 次の 業務開始）
//     ⇒ ★仕事と 仕事の 間 ずっと 業務中 扱い＝読み直しが 永久に 止まる★
//   ⇒ 直し … 止めるのは ★業務が 動いている間(active)だけ★ に した。
//     見張り = tests/e2e/gyoumu-chuu-yomi-naosanai.spec.js（limbo の 段を 足した）
//              tests/e2e/ban-jidou-kirikae.spec.js（4通り）
//   ★端末が どの版かは shindan.html の 一番上で 見る★（見立ての 1行）
// ===========================================

const CACHE_NAME = 'daikome-e44b722';
// J4b2 v4 要件1：住所の 置き場の 箱（js/jusho-tsunagu.js の CACHE と 同じ 字）。activate で 消さない
const JUSHO_CACHE = 'jusho-f';
// ★設計変更宣言 (2026-05-13): 47県データを固定名 cache に分離
//   旧: アプリコード CACHE_NAME が hash で毎デプロイ更新 → 旧 cache 全削除 →
//       47県データ (/data/roads-*.js) も全削除 → 全欠落・204MB 再 DL
//   新: /data/roads-*.js は CACHE_NAME_ROADS (固定名) に保存
//       アプリコード CACHE_NAME 更新は roads cache に影響しない
//       スキーマ変更時のみ v1→v2 にバンプ (cache-buster)
const CACHE_NAME_ROADS = 'daikome-roads-v1';

// アイコン・manifest・start_url（"/"）をキャッシュ
// "/"のキャッシュは Chrome の installability 要件で必須
// （オフラインでも start_url が 200 を返せる必要がある）
// ★設計変更宣言 (2026-05-14・MA-7): /history.html / /settings.html を precache から除外。
//   MA-3/4/5 で各コンテンツは index.html の overlay に移植済・MA-6 で bottom-nav も
//   showOverlay() に切替済。旧 html は redirect stub (= index.html へ即遷移) のみとなり
//   precache する意義がなくなった (オフラインで起動すれば必ず index.html が動く)。
//   /help.html は元から precache に含まれていなかったため変更なし。
// ★事務所(社長用)の画面 (2026-08-02)★
//   これらは別ホスト daikome-jimusho{,-test} に居る。メーター側では ★預からない★。
//   理由: メーター側の同名URLは 308 で事務所へ送るが、SW がキャッシュから返すと 308 が届かず、
//         「事務所を開いたのに古い画面が出る／直したのに変わらない」になる。
//   ドライバーの圏外運用には無関係(メーター本体は今まで通りキャッシュから出る)。
// ★★事務所の 画面（メーターの SW が 預からない）★★
//   ★2026-09-07 に 2つ 足りていなかった★
//     ・ryokinhyou.html … 2026-08-31 に 事務所へ 移した時の 足し忘れ
//     ・nyuryoku.html …… 今日 足した 画面（司さん「フッターに作れ」）
//   ★足りないと どうなるか★ 電波が 揺れた 時に
//   ★事務所の URL なのに メーターが 身代わりに 出る★（README の 一番こわい間違い）
//   ⇒ 見張り（tests/unit/dk-config-app-base-host.test.js）は
//     ★scripts/office-allow.mjs の 名簿から 数える★ように 直した＝もう 置いていかれない。
const OFFICE_PATHS = /^\/(dashboard|kyuryo|uriage|shukei|ryokinhyou|nyuryoku)\.html$/;

const PRECACHE_FILES = [
  '/',
  '/icon-192.png',
  '/icon-512.png',
  '/manifest.json',
  // ★ オフラインファースト必須バンドル（13種・全国共通データ）
  '/data/coarse-jp.js',
  '/data/pref-borders-jp.js',
  '/data/shelters-jp.js',
  '/data/emergency-medical-jp.js',
  '/data/highways-jp.js',
  '/data/stations-jp.js',
  // ★設計変更宣言 (2026-05-13): waterways/peaks/hiking-trails/misc は
  //   ダイコメ機能上絶対使わないため precache 対象から除外 (~32MB 削減)
  //   data/ フォルダにファイル自体は残置・他プロジェクトで利用可
  '/data/faults-jp.js',
  '/data/night-clinics-jp.js',
  '/data/airports-jp.js',
  '/data/michinoeki-jp.js',
  '/data/coastline-jp.js',
  '/data/ports-jp.js',
  '/data/railways-jp.js',
  '/data/hazard-cliff-jp.js',
  // ★設計変更宣言 (2026-05-13): DEM (標高) データを precache に追加
  //   全国 0.05° grid (~5.5km/cell) 333k cells Int16 → base64 ~870KB
  //   用途: GPS 高度照合で誤マッチ判定 / 道路区間 Δh 加味で 3D 距離補正
  //   従来 404 で globalFailed に積まれてた dem-jp.js を実データで提供
  '/data/dem-jp.js',
  // ★設計変更宣言 (2026-05-15・住所データ 47 県分割対応・選択肢 Y 実装):
  //   旧: coarse + fine-jp (全国一括 24.6 MB) を precache → 初回 install で重い
  //   新: coarse (220 KB・市区町村レベル) のみ precache 維持
  //       fine は addresses-fine-{pref}.js (47 県分割・1 県 0.4 MB 平均) に切り替え、
  //       perPref 動的ロード (data-registry.js) で現在地の県のみ load する設計に変更。
  //   fine-jp.js (全国版・24.6 MB) はファイル自体は残置 (後方互換) だが PRECACHE 対象外。
  '/data/addresses-coarse-jp.js',
  // ★設計変更宣言 (2026-05-16・road-graph-backbone-jp.js を PRECACHE に追加):
  //   map-matcher.js L2576 loadBackbone msgType ハンドラで実装済の機能が参照しているが
  //   PRECACHE 未登録だったため、初回起動時に 32 MB のネット fetch が走り起動遅延の原因に
  //   なっていた (addresses-fine-jp.js 24.6 MB と同等の症状)。data-registry global に
  //   optional 登録済 (worker target・loadBackbone msgType) なので、PRECACHE で先取得して
  //   起動時に確実にキャッシュ取得・2 回目以降は SWR で瞬時返却する。
  '/data/road-graph-backbone-jp.js',
];

// ★2026-07-03 Fix A: コアJS(worker/距離コア)を install 時に個別 add で先取りキャッシュ★
//   背景: アプリJSは PRECACHE 対象外で staleWhileRevalidate 配信だった → インストール済みPWAが
//   古いビルド(較正K未適用版)のコードを掴んだまま走り、生OBD∫vで過小になる実機事故が発生。
//   さらに worker の importScripts('k-calib.js'等) がオフラインで404失敗すると autoCalibK が無効化。
//   → デプロイ毎(CACHE_NAME更新)に最新コードへ確実更新 + オフラインでも importScripts 成功させる。
//   ★addAll(原子的)には入れない=1個404で全install死を防ぐため、install側で個別 add(...).catch する★。
const CORE_CODE_FILES = [
  // worker本体 + importScripts で読む依存(オフラインで importScripts 失敗を防ぐ最重要群)
  '/js/map-matcher.js',
  '/js/roads-decoder.js',
  '/js/k-calib.js',
  '/js/pipeline-distance.js',
  '/js/gps-worker.js',
  // 距離/課金コア
  '/js/meter.js',
  '/js/gps.js',
  '/js/business.js',
  // J4c：住所の 置き場（index.html と 同じ 5本）
  '/js/jusho-kotae.js',
  '/js/jusho-tile.js',
  '/js/jusho-io.js',
  '/js/jusho-sochi.js',
  '/js/jusho-tsunagu.js',
  '/js/uriage-uchiwake.js',
  '/js/kyori-nen.js',
  '/js/veh-registry.js',
  '/js/veh-backup.js',
  '/js/kami-pdf.js',
  '/js/kami-kumu.js',
  '/js/kami-hyou.js',
  '/js/kami-shukei.js',
  '/js/kane-hi.js', // お金の 日ごと（集計の 画面・2026-12-20 U2a）
  '/js/kami-egaku.js',
  '/js/pdf-okuru.js',
  '/lib/font-slim.js',
  '/lib/pdf-slim.js',
  '/js/obd-client.js',
  '/js/mm-data-pipeline.js',
  '/js/obd-wheelspeed-identify.js',
  '/js/obd-wheelspeed-map.js',
  // 起動/データロードに必要な主要
  '/js/data-loader.js',
  '/js/data-registry.js',
  '/js/region-helper.js',
  '/js/page-lifecycle.js',
  '/js/keiyu-kiroku.js', // 経由の前後の記録 (2026-11-13)
  '/js/debug-config.js',
  '/js/firebase-config.js',
  '/js/firebase.js',
  '/js/dk-config.js',
  '/js/license.js',
  '/js/tweetnacl.min.js',
  '/js/license-v2.js',
  '/js/license-activate.js',
  '/js/job-sync.js',
  // ★取消の 席の 決め（Edge と 同じ 1本・index.html の module が 読む）2026-12-18 TORIKESHI 件3
  '/supabase/functions/dk-sync-jobs/meisai-row.js',
  '/js/customer-master.js',
  '/js/trace-outbox.js',
  // ★2026-08-05 入れ忘れていた3本を追加★
  //   ダイコメは★完全オフライン前提★。ここに無いと、圏外で入れ直した端末で
  //   「距離を覚える」「前の日の業務に気づく」「履歴から直す」が丸ごと動かない。
  //   (meter-persist / carryover は作った時に入れ忘れていた)
  '/js/meter-persist.js',
  '/js/carryover.js',
  '/js/trip-edit.js',
  // ★★2026-09-08 入れ忘れていた 5本★★（司さん「距離は増えるけど金額が増えない」）
  //   ★fare-calc.js が 無いと どうなるか（実測）★
  //     オフラインで 読めない ⇒ FareCalc が 無い
  //     ⇒ Meter.calcFare が 例外を 投げる
  //     ⇒ 画面を 書く 所は ★距離を 先に 書いて★ その後 落ちる
  //       ＝★距離だけ 増えて 料金は 0 の まま★
  //     ⇒ 確定（onSend）も 同じ 関数を 呼ぶ ので ★押しても 効かない★
  //   ★2026-09-06 に meter から 切り出した 時に ここへ 足し忘れました★
  //   （オンラインの 間は 走りながら 取れて いたので 気づけなかった。
  //     CACHE_NAME が 変わって 古い 控えが 消えた 日に 表に 出た）
  '/js/fare-calc.js',
  '/js/fare-config-store.js',
  '/js/dl-plan.js',
  '/js/training-collector.js',
  '/js/dk-env-badge.js',
];

// ★VERUP★ install 済みか（WebKit の 止まった installing を 画面が 見分ける為・DK_STATE）
let _dkInstallSumi = false;
// ★VERUP★ install 中に 訊いた 画面の 数（e2e が 本物の SW で 数える）
let _dkKiitaKazu = 0;
self.addEventListener('install', function (e) {
  e.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(function (cache) {
        // "/"は明示的に reload で取得（古いキャッシュを使わない）
        return Promise.all([
          cache.add(new Request('/', { cache: 'reload' })),
          cache.addAll(
            PRECACHE_FILES.filter(function (p) {
              return p !== '/';
            })
          ),
          // ★2026-07-03 Fix A: コアJSを個別 add(...).catch で耐障害先取り。
          //   cache:'reload' で HTTP キャッシュの古いコードを掴まず最新取得。
          //   個別 catch なので 1個404でも他のコア更新と全体 install を壊さない(addAll原子性を回避)。
          Promise.all(
            CORE_CODE_FILES.map(function (f) {
              return cache.add(new Request(f, { cache: 'reload' })).catch(function () {
                /* 個別失敗許容(将来ファイル改名等でinstall全死させない) */
              });
            })
          ),
        ]);
      })
      .then(function () {
        _dkInstallSumi = true;
        // ★VERUP 12-19★ 見ている画面が 1つでも「帯で 待つ」と 答えたら skipWaiting しない
        //   ＝画面が［入れ替える］帯を 出す・業務外で 戻った時は 画面が 自分で 入れ替える。
        //   0件・答え無し（古い画面・凍った画面）→ 今まで通り すぐ 着る（今より 悪くしない）。
        // 初めての install（前の 版が 無い）は 守る 画面が 無い＝訊かずに すぐ 着る
        //   （訊くと 答えない 画面の 1秒だけ 着るのが 遅れ、開いてすぐの オフラインで 読めない・12-19 CI 赤）
        if (!self.registration || !self.registration.active) return self.skipWaiting();
        return _dkBandKiku().then(function (matsu) {
          if (!matsu) return self.skipWaiting();
        });
      })
  );
});

// 全部の 画面に 同時に 訊く（1つずつ だと 答えない 画面の 数だけ install が 延びる）・1秒で 打ち切り
function _dkBandKiku() {
  return Promise.resolve()
    .then(function () {
      return self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    })
    .then(function (list) {
      list = list || [];
      _dkKiitaKazu = list.length;
      return Promise.all(
        list.map(function (c) {
          return new Promise(function (res) {
            let owari = false;
            const t = setTimeout(function () {
              owari = true;
              res(false);
            }, 1000);
            try {
              const ch = new MessageChannel();
              ch.port1.onmessage = function (ev) {
                if (owari) return;
                owari = true;
                clearTimeout(t);
                res(!!(ev && ev.data && ev.data.yes === true));
              };
              c.postMessage({ type: 'DK_BAND' }, [ch.port2]);
            } catch (_) {
              clearTimeout(t);
              res(false);
            }
          });
        })
      );
    })
    .then(function (kotae) {
      return kotae.indexOf(true) !== -1;
    })
    .catch(function () {
      return false; // 訊けない＝今まで通り すぐ 着る
    });
}

// ★設計変更宣言 (2026-05-13): activate handler を migration 対応に変更
//   旧: CACHE_NAME 以外を全削除 → 47県データも消滅
//   新: 旧 daikome-{hash} cache 内の /data/roads-*.js を CACHE_NAME_ROADS へ
//       1 件ずつ try/catch で migrate してから旧 cache 削除
//       CACHE_NAME / CACHE_NAME_ROADS は保護対象 (削除しない)
self.addEventListener('activate', function (e) {
  e.waitUntil(
    (async function () {
      try {
        const keys = await caches.keys();
        const newRoadsCache = await caches.open(CACHE_NAME_ROADS);
        // 旧 daikome-{hash} cache から /data/roads-*.js を migrate
        for (const oldName of keys) {
          // 保護対象: 新 CACHE_NAME と CACHE_NAME_ROADS は触らない
          if (oldName === CACHE_NAME) continue;
          if (oldName === CACHE_NAME_ROADS) continue;
          // J4b2（12-21）：住所の 置き場の 箱は 版を 跨いで 残す（中身は file の sha で 分かれる・確かめは 読み戻しの 度）
          if (oldName === JUSHO_CACHE) continue;
          // 旧 daikome-* prefix のみ migrate 対象 (他オリジン無関係 cache は触らない)
          if (oldName.indexOf('daikome-') !== 0) continue;
          try {
            const oldCache = await caches.open(oldName);
            const reqs = await oldCache.keys();
            for (const req of reqs) {
              if (req.url.indexOf('/data/roads-') === -1) continue;
              // 1 件失敗で全体止めないよう個別 try/catch
              try {
                const res = await oldCache.match(req);
                if (res) await newRoadsCache.put(req, res);
              } catch (_) {
                /* ignore */
              }
            }
          } catch (_) {
            /* ignore */
          }
        }
        // migrate 後に旧 cache (CACHE_NAME / CACHE_NAME_ROADS 以外) を削除
        await Promise.all(
          keys
            .filter((k) => k !== CACHE_NAME && k !== CACHE_NAME_ROADS && k !== JUSHO_CACHE)
            .map((k) => caches.delete(k).catch(function () {}))
        );
      } catch (_) {
        /* ignore */
      }
      await self.clients.claim();
    })()
  );
});

// SWR（Stale-While-Revalidate）共通関数
// キャッシュから即時返しつつ、裏でネット取得＆キャッシュ更新
// ★必ず Response を返す（undefined を返すと "null FetchEvent" エラーになる）
// ★設計変更宣言 (2026-05-13): 第2引数 cacheName 受入 (省略時は CACHE_NAME)
//   /data/roads-*.js は CACHE_NAME_ROADS を渡して固定名 cache に保存・読込
// ★設計変更宣言 (2026-05-13): CACHE_NAME_ROADS への put/match は URL の search
//   params を除去した正規化 URL を cache キーとして使う
//   旧: ?_v={timestamp} 等のクエリ付き URL がそのまま別エントリとして cache に
//       残り、no-query 版と二重化していた (10 県の ?_v= 付き残存問題)
//   新: cacheKey = normalizedRequest (query 除去) で put/match → 1 県 1 エントリに統一
function staleWhileRevalidate(request, cacheName) {
  cacheName = cacheName || CACHE_NAME;
  let cacheKey = request;
  if (cacheName === CACHE_NAME_ROADS) {
    try {
      const normalizedUrl = new URL(request.url);
      normalizedUrl.search = '';
      cacheKey = new Request(normalizedUrl.toString(), { headers: request.headers });
    } catch (_) {
      /* ignore */
    }
  }
  return caches.open(cacheName).then(function (cache) {
    return cache.match(cacheKey).then(function (cached) {
      const fetchPromise = fetch(request)
        .then(function (response) {
          if (response && response.ok && request.method === 'GET') {
            // 同一オリジンの正常レスポンスのみキャッシュ（opaque は除外）
            if (response.type === 'basic' || response.type === 'default') {
              // ★設計変更宣言 (2026-05-13): cache.put 失敗を main thread に通知
              //   旧: .catch(()=>{}) で黙って握りつぶし → IndexedDB prefStatus と
              //       Cache の整合性破れ (47/47 完了マーク済なのに 1 県だけ cache 欠落)
              //   新: cache.put 失敗時に postMessage({type:'cachePutFailed', url})
              //       main thread 側 (index.html) で受信し prefStatus を未完了に戻す
              cache.put(cacheKey, response.clone()).catch(function (_err) {
                return self.clients
                  .matchAll({ type: 'window' })
                  .then(function (clients) {
                    for (let i = 0; i < clients.length; i++) {
                      try {
                        clients[i].postMessage({ type: 'cachePutFailed', url: request.url });
                      } catch (_) {
                        /* ignore */
                      }
                    }
                  })
                  .catch(function () {});
              });
            }
          }
          return response;
        })
        .catch(function () {
          // ★修正 (2026-08-01)★ ネット失敗時に caches.match('/') を返していた。
          //   ここは JS/データ用のハンドラなので、HTML(メーター)を返すと
          //   「スクリプトのはずが HTML」になって構文エラーで静かに壊れる。
          //   自分のキャッシュが無ければ、素直に失敗を返す。
          return cached || Response.error();
        });
      return cached || fetchPromise;
    });
  });
}

// ナビゲーション専用ハンドラ：querystring 無視で precache を確実にヒット
// ?_v=xxx のようなパラメータ付き URL でもキャッシュキーをマッチさせる
//
// ★修正 (2026-08-01)★ 司さん「どのURLもここにしかいかんけど」の真因はここだった。
//   旧: ネットに失敗すると caches.match('/') を返していた
//       → /dashboard.html を開いても ★メーター(/)が出る★。電波が一瞬揺れるだけで起きる。
//       しかもアドレスバーは /dashboard.html のままなので「URLが効いていない」ように見える。
//   新: ★別のページを身代わりに出さない★。
//       その URL のキャッシュがあればそれ、無ければ「つながらない」と正直に出す。
//       (メーター本体 '/' は今まで通り自分のキャッシュから出るので、オフライン運用は変わらない)
function offlinePage() {
  return new Response(
    '<!doctype html><html lang="ja"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>つながりません</title><style>' +
      'body{font-family:system-ui,sans-serif;background:#f2f7ff;color:#14243d;' +
      'display:flex;align-items:center;justify-content:center;height:100vh;margin:0;padding:24px;text-align:center}' +
      '.b{background:#fff;border:1px solid #dbe7f7;border-radius:14px;padding:28px 22px;max-width:420px}' +
      'h1{font-size:19px;margin:0 0 10px}p{font-size:14px;color:#5a6b82;margin:0 0 18px;line-height:1.7}' +
      'button{background:#007aff;color:#fff;border:0;border-radius:10px;padding:12px 22px;' +
      'font-size:15px;font-weight:700;font-family:inherit}' +
      '</style></head><body><div class="b">' +
      '<h1>いまつながりません</h1>' +
      '<p>電波が届いていないみたいです。<br>つながってからもう一度お試しください。</p>' +
      '<button onclick="location.reload()">もう一度ひらく</button>' +
      '</div></body></html>',
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
  );
}

function navigationHandler(request) {
  return caches.open(CACHE_NAME).then(function (cache) {
    return cache.match(request, { ignoreSearch: true }).then(function (cached) {
      const fetchPromise = fetch(request)
        .then(function (response) {
          if (response && response.ok) {
            cache.put(request, response.clone()).catch(function () {});
          }
          return response;
        })
        .catch(function () {
          // ★身代わりに別のページを出さない★（出すと「どのURLも同じ画面」になる）
          if (cached) return cached;
          return offlinePage();
        });
      return cached || fetchPromise;
    });
  });
}

// /api/* 専用：ネットワーク優先・失敗時に HTML を返さず JSON エラーを返す
// （/api/* 呼び出しが HTML 化けして JSON.parse 失敗する事故を防ぐ）
function networkOnlyJson(request) {
  return fetch(request).catch(function () {
    return new Response(JSON.stringify({ error: 'offline', source: 'sw' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
  });
}

self.addEventListener('fetch', function (e) {
  const req = e.request;

  // [修正1] 非 GET (POST/PUT/DELETE/OPTIONS) は SW 介入しない
  //   → cache.match できず undefined を respondWith → "null FetchEvent" の主因
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // [修正2] http(s) 以外（chrome-extension://, data:, blob:, devtools://）は SW 介入しない
  //   → cache.put が "scheme not supported" 例外で reject → respondWith が undefined になる
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // [修正3] クロスオリジン（firebase / googleapis / gstatic / fonts.g 含む）は SW 介入しない
  //   → ブラウザが直接処理。SW を経由しないことで opaque キャッシュ汚染も回避
  if (url.origin !== self.location.origin) return;

  // ★設計変更宣言 (2026-05-15・SW 自動更新確実化):
  //   sw.js 自身の fetch は browser の SW 更新フローのため絶対に intercept してはいけない。
  //   仕様上 browser はトップレベル SW script を network 直送するが、iOS Safari 等で
  //   稀にこのパスが SW を経由する報告があり、その場合 staleWhileRevalidate fallback で
  //   旧 sw.js を返してしまうと更新検知が永久に止まる。defense-in-depth として明示 skip。
  if (url.pathname === '/sw.js') return;

  // ★★事務所の画面はメーター側で一切預からない (2026-08-02)★★
  //   事務所(社長用)は別ホスト daikome-jimusho{,-test} に居る。メーター側の同じ名前のURLは
  //   vercel.json で 308 で事務所へ送っている。
  //   ところが SW が横取りしてキャッシュから返すと ★308 が永久に届かない★。
  //   しかも navigationHandler は cache-first なので、一度でも掴んだら電波があっても古い方が出る。
  //   → ここで network-only にして、キャッシュに残っている分も消す。
  //   ※ここに来るのは「メーターのホストで事務所のURLを開いた」時だけ。
  //     ドライバーの通常操作(メーター本体・圏外運用)には一切かからない。
  if (OFFICE_PATHS.test(url.pathname)) {
    e.respondWith(
      fetch(req).catch(function () {
        return offlinePage();
      })
    );
    caches.open(CACHE_NAME).then(function (c) {
      c.delete(req, { ignoreSearch: true }).catch(function () {});
    });
    return;
  }

  // [修正4] /api/* は network-only。失敗時も HTML フォールバックせず JSON エラー返却
  //   → 旧コードでは fetch 失敗時 caches.match('/') が HTML を返し、呼び出し側 JSON.parse が落ちていた
  if (url.pathname.startsWith('/api/')) {
    e.respondWith(networkOnlyJson(req));
    return;
  }

  // [修正5] ナビゲーションリクエスト（HTML ページ取得）は querystring 無視で precache マッチ
  //   → URL に ?foo=bar 等が付与されていても本体パスのキャッシュにヒット

  if (req.mode === 'navigate') {
    e.respondWith(navigationHandler(req));
    return;
  }

  // ★設計変更宣言 (2026-05-13): /data/roads-*.js は CACHE_NAME_ROADS (固定名) に分離
  //   アプリコード CACHE_NAME が hash 更新されても 47 県キャッシュは保持される
  if (req.url.includes('/data/roads-')) {
    e.respondWith(staleWhileRevalidate(req, CACHE_NAME_ROADS));
    return;
  }

  // 道路データ・地図関連：SWR（最重要・オフライン必須）
  if (
    req.url.includes('/roads/') ||
    req.url.includes('/road-data/') ||
    req.url.includes('/data/roads-') ||
    req.url.includes('/data/bridges') ||
    req.url.includes('/data/tunnels') ||
    req.url.includes('/data/poi-') ||
    req.url.includes('/data/hazard-') ||
    req.url.includes('/data/road-attrs-') ||
    req.url.includes('/data/meta.json') ||
    // 全国共通バンドル（13種・初回 install で全 precache 済）
    req.url.includes('/data/coarse-jp.js') ||
    req.url.includes('/data/pref-borders-jp.js') ||
    req.url.includes('/data/shelters-jp.js') ||
    req.url.includes('/data/emergency-medical-jp.js') ||
    req.url.includes('/data/highways-jp.js') ||
    req.url.includes('/data/stations-jp.js') ||
    req.url.includes('/data/misc-jp.js') ||
    req.url.includes('/data/faults-jp.js') ||
    req.url.includes('/data/night-clinics-jp.js') ||
    req.url.includes('/data/airports-jp.js') ||
    req.url.includes('/data/michinoeki-jp.js') ||
    req.url.includes('/data/coastline-jp.js') ||
    req.url.includes('/data/ports-jp.js') ||
    req.url.includes('/data/peaks-jp.js') ||
    req.url.includes('/data/hiking-trails-jp.js') ||
    req.url.includes('/data/railways-jp.js') ||
    req.url.includes('/data/waterways-jp.js') ||
    req.url.includes('/data/hazard-cliff-jp.js') ||
    // ★設計変更宣言 (2026-05-15・住所データ 47 県分割対応):
    //   coarse は全国一括 (220 KB・PRECACHE 維持) → 明示 SWR 登録。
    //   fine-{pref} は 47 県分割で perPref 動的ロード経路だが、SW 経由 fetch を SWR で
    //   キャッシュ化するため /data/addresses-fine- 接頭辞分岐を追加。
    //   旧 fine-jp.js (全国版・24.6 MB) も SWR キャッシュ対象に残置 (後方互換)。
    req.url.includes('/data/addresses-coarse-jp.js') ||
    req.url.includes('/data/addresses-fine-jp.js') ||
    req.url.includes('/data/addresses-fine-') ||
    // ★住所の 点（2026-12-17・町名の 精度 v4）
    req.url.includes('/data/address-points-') ||
    // ★設計変更宣言 (2026-05-16・road-graph-backbone-jp.js を SWR 明示登録):
    //   PRECACHE 追加と対で全国共通バンドル分岐に明示登録。デフォルト「その他 JS・CSS」
    //   分岐でも SWR は効くが、明示登録で意図を明確化し他全国共通バンドルと並列の扱いに。
    req.url.includes('/data/road-graph-backbone-jp.js')
  ) {
    e.respondWith(staleWhileRevalidate(req));
    return;
  }

  // ★倉庫の住所(js/dk-config.js)だけは 溜め込んだ物を先に出さない★ 2026-08-21
  //   ▼これが要る理由（実測 2026-08-21）
  //     テスト線の dk-config は ★2026-08-05 23:27 まで「本番の倉庫」を指していた★
  //     （a1a02770「テスト環境が本番の倉庫を見ていたのを直す」）。
  //     ところが dk-config.js は他のJSと同じ ★staleWhileRevalidate＝まず古い物を返す★ で
  //     配っていたので、★スマホの中では その古い住所が生き続けた★。
  //     結果、本番の倉庫のログに
  //       referer=https://daikou-app-test.vercel.app → POST /rpc/dk_check_device_license
  //     が実際に残っている（8/21 14:40:33 / 14:42:33 / 14:48:15・Android）。
  //     ＝ ★テスト版のメーターが本番の倉庫を触っていた★。直したはずの物が端末で効いていない。
  //   ▼直し方
  //     ネットが在る時は ★必ず新しい住所を取る（network-first・no-store）★。
  //     取れた物は cache に入れ直す。★圏外の時だけ 最後に取れた物を使う★
  //     （ダイコメは完全オフライン前提なので、取れない＝止める にはしない）。
  if (req.url.indexOf('/js/dk-config.js') >= 0) {
    e.respondWith(
      fetch(req, { cache: 'no-store' })
        .then(function (res) {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then(function (c) {
              c.put(req, copy);
            });
          }
          return res;
        })
        .catch(function () {
          return caches.match(req).then(function (cached) {
            return cached || Response.error();
          });
        })
    );
    return;
  }

  // 静的アセット（icon・manifest）：cache-first
  if (req.url.includes('/icon-') || req.url.includes('/manifest.json')) {
    e.respondWith(
      caches.match(req).then(function (cached) {
        return (
          cached ||
          fetch(req).catch(function () {
            return Response.error();
          })
        );
      })
    );
    return;
  }

  // その他（JS・CSS）：SWR
  e.respondWith(staleWhileRevalidate(req));
});

// Background Sync（Phase 2.B 訓練データ upload trigger）
//   M2 (2026-05-10): 旧 'firebase-sync' tag handler は dead code のため削除
//   現在使用中の tag は 'training-upload' のみ
self.addEventListener('sync', function (e) {
  if (e.tag === 'training-upload') {
    e.waitUntil(_notifyClientsTrainingUpload());
  }
});

function _notifyClientsTrainingUpload() {
  return self.clients.matchAll({ type: 'window' }).then(function (clients) {
    for (const c of clients) {
      try {
        c.postMessage({ type: 'TRAINING_UPLOAD_TRIGGER' });
      } catch (_) {
        /* ignore */
      }
    }
  });
}

// ★設計変更宣言 (2026-05-29 PM rev3・CACHE_NAME 表示 API):
//   司さん指示「CACHE_NAME どこ？」 で設定画面表示 UI が未実装と判明・即追加。
//   client から { type: 'GET_CACHE_NAME' } を受信 → CACHE_NAME と CACHE_NAME_ROADS を返答。
//   MessageChannel (= e.ports[0]) と broadcast (= e.source.postMessage) の両対応。
self.addEventListener('message', function (e) {
  // ★VERUP★［入れ替える］を 押した 画面から（押した 時だけ 着る）
  if (e && e.data && e.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  if (e && e.data && e.data.type === 'DK_STATE') {
    try {
      if (e.ports && e.ports[0])
        e.ports[0].postMessage({
          type: 'DK_STATE',
          done: _dkInstallSumi,
          ver: CACHE_NAME,
          kiita: _dkKiitaKazu,
        });
    } catch (_) {
      /* ignore */
    }
    return;
  }
  if (!e || !e.data || e.data.type !== 'GET_CACHE_NAME') return;
  const payload = {
    type: 'CACHE_NAME',
    value: CACHE_NAME,
    roads: CACHE_NAME_ROADS,
  };
  try {
    if (e.ports && e.ports[0]) {
      e.ports[0].postMessage(payload);
      return;
    }
  } catch (_) {
    /* ignore */
  }
  try {
    if (e.source && typeof e.source.postMessage === 'function') {
      e.source.postMessage(payload);
    }
  } catch (_) {
    /* ignore */
  }
});
