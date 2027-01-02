// Playwright の WebKit（iPhone の Safari の 中身）だけで 回す 小さい 組 2026-10-17
//   CI は chromium だけで、客の 多い iPhone の 中身を 1回も 測っていなかった（指示役 10-16）。
//   運転手が iPhone で 一番 触る 道（業務の 始め〜走る〜終わり・送り・保存・お金・許可・料金表）と、本人の 明細だけを iPhone の 形で 開く。
//   ★本体の playwright.config.js は 変えない★（既定の 組に webkit を 足すと chromium の job でも 走り、入っていない webkit で 落ちる）
//   ★名前は .js★（.mjs から 本体の .js を import すると、package.json に type が 無いので 読めず 1本も 走らなかった・対立役 10-17）
//   ★本物の 倉庫へ 行かせない★ chromium の host-resolver-rules は webkit に 無いので、localhost 以外を 届かない 代理に 向ける
//   （page.route で 偽の 返事を 用意した 所は 今まで通り 横取りされる。外の CDN は 届かず 1つ 2秒ほど 待つ）。
//   ★その 代理を souko-ni-ikanai が 見張る★（外されたら 赤）
//   ★わざと壊して 赤に なった 記録（対立役 10-17）★ index.html の onBusinessEnd の 頭で iPhone の 時だけ 返す
//     ⇒ この 組は 2 failed（driving-1km・flow-standard）／同じ 壊し方で chromium の 組は 緑＝iPhone だけの 崩れを ここだけが 捕まえる
//
//   ★業務終了の 送り（shuryo-tsuzukeru-okuru）★ 初めて WebKit で 回すと 時々 赤（「1回目の POST が 出ない」）。
//     訳＝POST は 出ているが、WebKit では service worker が 握る 画面の 要求に page.route が 効かない 事が ある（試験の 道具の 癖）。
//     iPhone の UA の 道では ない（job-sync.js に UA の 分かれ 0件・chromium＋iPhone の UA で 緑）。
//     ⇒ その 試験は service worker を 止めて 中身を 数え、okuru-sw-keiyu が「握っていても 出る」を 縛る。
//   ★まだ 入れていない 物★ install-offline-reopen-flow・offline-ryokin-deru（setOffline の 後の page.reload で WebKit が internal error）
//     Playwright の WebKit の 限界か 本物の iPhone の 崩れかは 分けていない＝★圏外で 開き直す 道は WebKit で 測れていない★
//   ★設定が 読めない・webServer・代理の 赤は「前から 在る 崩れ」に 数えない★（道具の 赤）
import base from './playwright.config.js';
import { defineConfig, devices } from '@playwright/test';

export const WEBKIT_KUMI = [
  // 本物の 倉庫へ 行かせない 代理の 見張り
  'souko-ni-ikanai.spec.js',
  // 業務の 道
  'flow-standard.spec.js',
  'driving-1km.spec.js',
  'driving-uitimer-no-crash.spec.js',
  // 走行画面が どの大きさでも 切れない・経由地の札の字が 言葉の途中で 折れない（2026-12-12・コンサル赤は iPhone の 絵）
  'driving-mikire-nai.spec.js',
  'driving-wp-oreme.spec.js',
  // 精算の 画面が どの大きさでも 切れない・全部 押せる（2026-12-18 FARE-FIT）
  'fare-mikire-nai.spec.js',
  'gyoumu-chuu-yomi-naosanai.spec.js',
  // 版の 帯（見ている→帯・押す→1回 読み直し／業務中は 黙る／答えない 画面が 在っても 待つ・12-19 VERUP）
  'verup-ban.spec.js',
  'shuryo-tsuzukeru-okuru.spec.js',
  'okuru-sw-keiyu.spec.js',
  // 新しい 版の SW が activate しても 住所の 置き場の 箱 jusho-f は 残る（12-21 J4b2）
  'jusho-f-sw-nokoru.spec.js',
  // 事務所アプリは 入ったら 入力から（ホーム画面の アプリ・Safari の タブ 両方・12-22 司さん）
  'jimusho-kidou-nyuryoku.spec.js',
  // 入力の 乗車の 履歴は 基本 畳む・車の 一番下の ▲ で 畳む（details・summary の Safari の 動き・12-22 司さん）
  'nyuryoku-jouha-tatamu.spec.js',
  // 入力で 打った 字は 保存が 通るまで 消えない（change・blur・Enter・焦点の 出方が Safari で 違う・2027-01-02 Y1）
  'nyuryoku-mada-no-ji.spec.js',
  // 入力で 打っている 途中に 描き直さない（焦点・選び・click の 順が Safari で 違う・2027-01-02 Y2）
  'nyuryoku-ura.spec.js',
  // 請求書の 欄＝車×日に 1つ（2027-01-02 B9）
  'nyuryoku-seikyu-hi.spec.js',
  // 住所の 置き場を 画面に 繋ぐ（webdriver は 送らない・送りの 形・shadow の 住所＝off・12-21 J4c）
  'jusho-tsunagu-j4c.spec.js',
  // 不具合の 知らせに 人・会社を たどれる物が 載らない（誤りと 記録の 形が Safari で 違う・12-25 SENTRY-HERASU）
  'sentry-herasu.spec.js',
  'soukou-hozon-ippai.spec.js',
  'zenkai-tsuzuki-shirase.spec.js',
  // CAND3b-B1 24時間を 過ぎても 業務中・同じ 便なら 続きから（12-19）
  'cand3b-b1-24h.spec.js',
  // CAND3b-B2 落ちて 戻した 便は 終わった 時刻を 訊く（12-19）
  'cand3b-b2-ochi.spec.js',
  'history-times.spec.js',
  // 請求先が 履歴の 行に 出る（実車中に 選ぶ 道・履歴から 直す 道・N1 司さん 12-06 iPhone）
  'rireki-seikyusaki-kaku.spec.js',
  'rireki-naoshi-seikyusaki-hyouji.spec.js',
  // 請求先の 印が 次の 代行に 残らない・読み直しで 消えない・精算の 画面に 出る（12-18 SEIKYU-CARRY）
  'seikyu-tsugi.spec.js',
  'haguruma-sheet-kakusu.spec.js',
  'appbar-single-row.spec.js',
  // ボタン・入力枠の 高さ＝字×2.75（select は WebKit だけ 高さが 違う・2026-12-13 司さん 11-19）
  'botan-takasa-jimusho.spec.js',
  // 入力の 日付の 欄が 狭い 端末で 切れない（2026-12-14 コンサル 6b の 本物の 絵 280 幅「202(」）
  'nyuryoku-hidate-mikire.spec.js',
  // 入力の 1週間の 帯（週の 数え・日を 押すと その日を 読む・2026-12-26 J3）
  'nyuryoku-shuu-obi.spec.js',
  // ホームの 赤い 但し書きが 業務開始の 白い 縁に 塗られない（2026-12-14 司さん Android の 絵「画面みきれとる」）
  'home-mikire-nai.spec.js',
  // 業務中の 釦：塗り＋白字・字は 大きく・箱は 前と 同じ・字の 途中で 折れない（2026-12-15）
  'gyoumuchu-btn.spec.js',
  // 業務中の 数字は 電波が 無くても 太い・札から はみ出さない（2026-12-24 司さん「細すぎる」）
  'home-suji-futosa.spec.js',
  // 本日売上は 基本 隠れ、押したら 出る・離れたら 隠れる（2026-12-24 司さん）
  'uriage-kakusu.spec.js',
  // お金
  'fare-billing-freeze.spec.js',
  'stationary-no-increase.spec.js',
  'kakutei-go-kill.spec.js',
  // 確定した 後に 読み直されても 履歴の 到着が 確定の 場所の まま（12-29 KAKUTEI-JUSHO）
  'kakutei-jusho.spec.js',
  // 確定した 後に 読み直されても 履歴の 終わりの 時刻が 押した 時の まま（12-29 KAKUTEI-JIKOKU）
  'kakutei-jikoku.spec.js',
  'modosenai-shirase.spec.js',
  'daikou-kakeru-kakujitsu.spec.js',
  // 入力の 請求書＝メーターの 額・読めない 字は 送らない（2026-10-30・Safari の 数の 欄で「1-2」が 12 に なった 件）
  'nyuryoku-seikyu-meter.spec.js',
  // 入力の 電子決済（請求書と 同じ 形・変な 字は 送らない）DENSHI1 2026-12-19
  'nyuryoku-denshi-uchi.spec.js',
  // 手入力の 額と メーターの 字（280〜440 の 見切れ・保存の 後の 読み直し）2027-01-02 M1c-c
  'nyuryoku-te-jun.spec.js',
  'fare-hozon-shippai-uwagaki.spec.js',
  'meter-ryokin-miru-dake.spec.js',
  'ryokin-ima-hyou.spec.js', // 今の料金表（4/31 の 日付は ブラウザごとに 読み方が 違う・見切れ・HYOU）
  'ryokin-kara-tome.spec.js', // 料金の 欄が 空・読めない 字（badInput は ブラウザごとに 違う・KARA）
  'ryokin-gyoumu.spec.js', // 業務の 間は 同じ 料金（A3a）
  'ryokin-torinaosu.spec.js', // 開いた ままの 端末の 取り直し（A3b）
  // 距離（iPhone の 位置の 取り方で 請求の 距離が 変わる 道・対立役 10-17）
  'stationary-real-pipeline.spec.js',
  'gap-fill.spec.js',
  'sensor-edge-cases.spec.js',
  // 運転手の 履歴の 直しは その日の 営業だけ（iPhone の 中身で 押せる 行・2026-10-22）
  'rireki-naoseru-sono-hi.spec.js',
  // 売上を 直接 打つ・古い trip-edit.js が 控えに 残った 時（2026-12-21 taiketsu S1・iPhone の SW）
  'uriage-chokusetsu-furui-ban.spec.js',
  // 許可・端末
  'license-gate-flow.spec.js',
  'platform-ios.spec.js',
  // 本人の 明細
  'kyuryo-sumaho.spec.js',
  'kyuryo-honnin.spec.js',
  'kyuryo-honnin-shashin.spec.js',
  // 従業員が 自分で PDF に する（iPhone の 中身で 共有の 画面へ 渡す 道・2026-10-21）
  'kyuryo-honnin-pdf.spec.js',
  // LINE の 中の ブラウザ＝配る URL の 印（openExternalBrowser=1）で 鍵が 崩れない・古い リンクは 印を 足して 開き直す（iPhone の 中身の location.replace・sessionStorage・2026-11-02）
  //   ★わざと壊して 赤（WebKit 手元 実測）★ hnGaibuWatasu の 頭で return false ⇒ furui-link 3本 赤／鍵の 読みを split('t=') に ⇒ gaibu 1本 赤
  'kyuryo-honnin-line-gaibu.spec.js',
  'kyuryo-honnin-line-furui-link.spec.js',
  // 24時間 パスワード 無しで 見る 札（iPhone の 中身の localStorage・2026-10-21）
  'kyuryo-honnin-fuda.spec.js',
  'kyuryo-honnin-mise.spec.js', // 本人の 明細の 絵（pdf.js）＝iPhone の WebKit でも 描けるか（2026-10-31）
  // 従業員の 明細の 期間の ボタン（iPhone の 中身でも 1行に 入るか・対立役 M1 2026-10-20）
  'kyuryo-honnin-kikan.spec.js',
  // 従業員の 明細の 紙が 幅ぴったり（iPhone の 中身でも 右が 切れないか・本番前の 対立役 N1 2026-10-20）
  //   makibou は chromium の 巻き棒を 隠す 前提なので 入れない
  'kyuryo-honnin-haba.spec.js',
  // 従業員の 明細＝勤め始める 前の 期を ¥0 の 紙で 出さない（登録日の 字の 読みが Safari で 違えば iPhone だけ 戻る・N4 対立役 2026-10-21）
  'kyuryo-honnin-hajime.spec.js',
  // 従業員の 明細＝辞めた 人の 記録の 無い 期は ¥0・札が 切れた 後の 入れる 画面に 月の 欄を 出さない（本番前の 対立役 止1・止2 2026-10-30）
  'kyuryo-honnin-yameta.spec.js',
  'kyuryo-meisai-miseru.spec.js',
  // 給料の 画面の 上の「その 期に 渡す 給料の 合計」（司さんが iPhone で 見る・2026-11-06）
  'kyuryo-harai-goukei.spec.js',
  'kyuryo-yomenai-kaisha.spec.js', // 読めない 時に 会社に残る分を 出さない（2026-12-27 J100）
  'kyuryo-pdf-betsu-no-hito.spec.js', // 作っている 間に 人を 替えたら 前の 人の PDF を 開かない（2026-12-27 J10p）
  'kyuryo-teate-nijuu.spec.js', // 手当・控除の「足す」＝2度押し・返事が 切れた 後の 押し直しでも 1行（電波の 切れやすい iPhone・2027-01-01 J10t）
  // 1人を 選んだ 明細の 画面＝狭い 幅で 切れない・1日 1行の 形（@container）・［PDF］の 2度押し（司さんが iPhone で 見る・2027-01-01 J10a）
  'kyuryo-hitori-gamen.spec.js',
  // 給料の 設定が 読めない 時に 正しい 記録や 設定を 消せる・上書き できる 穴（2026-12-27 K1）
  'kyuryo-settei-yomenai.spec.js',
  // 自分の車の率を入れる箱（iPhone の日付の欄・280〜440px で見切れない・返事待ちで釦が止まる・2027-01-02 J2）
  'jibun-ritsu-hako.spec.js',
  // 別の 画面が 足した 役割の 正しい 記録を 残り物と 取り違えて 消す 穴（2026-12-27 K1-S）
  'kyuryo-nokori-kesu.spec.js',
  // 車の「載せる」の 後の 保存が 別の 画面の 決まりを 古い 物で 上書き する 穴（2026-12-27 KURUMA）
  'kyuryo-kuruma-noseru.spec.js',
  // 計算の 部品が 1つ 届かない 時に 違う 給料を 出す 穴（電波の 切れやすい iPhone・本人の 明細も・2026-12-27 BUHIN）
  'buhin-tomeru.spec.js',
  // 月次集計が 止まる 時の 本当の 訳（通信で 設定が 読めない iPhone・2026-12-27 9aw）
  'tome-riyuu.spec.js',
  // 幅の 変わらない resize（iPhone の 帯の 伸び縮み・板の 開け閉め）で 紙を 作り直さず 巻いた 位置が 飛ばない（2026-10-23）
  'kami-maki-zurenai.spec.js',
  // 売上表の 紙（日ごと・A4縦）の 見切れ 2026-12-20 U2b2
  'uriage-kami-tate.spec.js',
  'uriage-an1.spec.js',
  // 売上表の 経費：打った 字は 保存が 通るまで 消さない・順に 送る・出口（2027-01-02 T3）
  'uriage-mada.spec.js',
  // 下の 帯の 巻き直しが 欄から 欄への 巻きを 止めない（2026-10-23）
  'shita-obi-makinaoshi.spec.js',
  // 月次集計の 紙の 種類の 札が iPhone の 幅で 1行・内わけの 字の 濃さ（2026-10-23）
  'shukei-kirikae-1gyou.spec.js',
  // 月次集計の 日ごとの 表の 左の 見出しが 折れない・日の 升目が はみ出さない（2026-10-23）
  'shukei-hi-midashi.spec.js',
  // 月次集計＝会社が 読めない・無い・選んでいない 時の 訳が 残る（2026-12-27 J9a00）
  'shukei-kaisha-yomenai.spec.js',
  'shukei-yominaoshi.spec.js',
  // 始めの 部品（js）が 届いて いない 時（2027-01-01 J9e4e）
  'shukei-buhin-nashi.spec.js',
  // 月次集計の 細かい 表＝数字が 隣の 升目に 重ならない（2027-01-01 J9d）
  'shukei-hosoi-hyou.spec.js',
  // 月次集計＝止めた 訳の 字と 直る 手順が 合う・狭い 幅で 切れない（2027-01-01 J9e4c）
  'shukei-tome-kotoba.spec.js',
  // 月次集計＝会社の 締め日／読めない 時の 表の 訳が 狭い 幅で 切れない（2026-12-31 J9e0）
  'shukei-kaisha-shime.spec.js',
  // 月次集計＝読み込み中・止まった・転んだ 時に 前の 年の 額や 字を 残さない（2026-12-27 J9a0）
  'shukei-joutai.spec.js',
  // 月次集計の 数字の 画面（案1）＝紙と 同じ 額・狭い 幅で はみ出さない（2026-12-27 J9b）
  'shukei-an1.spec.js',
  // 運営画面の 再設定の リンクで 変わるのは 本人の パスワードだけ（リンクは iPhone の メールから 開く・2026-12-26 検算で WebKit 0本と 分かった）
  'admin-pwreset.spec.js',
  // メーターの 警告の 帯の 席＝日時・料金・釦に 被らない（字の 幅が WebKit で 変わる・2026-12-26 検算で WebKit 0本と 分かった）
  'obi-seki.spec.js',
  // 短い知らせの 席＝料金・釦に 被らない／隠れた［✕］に 本物の 指が 届かない（iPhone の 字の 幅と 押しで 確かめる）
  'toast-seki.spec.js',
  // 横の 割増の釦＝格子の 置き場所と 高さの 計算が iPhone でも 同じで、本物の 指で 押せる
  'yoko-warimashi.spec.js',
  // 「戻せませんでした」の 知らせの 席＝float の 回り込みと 格子の 段の 高さが iPhone でも 同じ
  'modosenai-seki.spec.js',
];

export default defineConfig({
  ...base,
  testMatch: WEBKIT_KUMI,
  projects: [
    {
      name: 'webkit',
      use: {
        ...devices['iPhone 13'],
        timezoneId: 'Asia/Tokyo',
        proxy: { server: 'http://127.0.0.1:9', bypass: 'localhost,127.0.0.1' },
      },
    },
  ],
});
