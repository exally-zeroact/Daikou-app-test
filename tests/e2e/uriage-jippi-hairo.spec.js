// ============================================================
// ★★高速代・橋代を「入れる 所」が 見つかるか★★ 2026-09-06（司さん）
//
//   ★司さんの言葉★「橋代や高速代など入力するタブは？」
//
//   ★実測（言われて 調べた）★
//     ★入れる 所は 前から 在りました★（uriage.html の 車の札 →「日ごと ▾」の 中）。
//     ・売上表の 上には「売上から 引くもの ☑高速代 ☑橋代」の ★チェックだけ★ 在る
//     ・でも ★入れる 欄は 札を 開かないと 出て こない★
//     ⇒ ★在るのに 見つからない＝無いのと 同じ★。司さんは 2週間 気づけませんでした。
//
//   ★直し★（★中身は 1つも 変えていません★／★どこに 在るかを 書いただけ★）
//     ①札の 名前 …「日ごと ▾」→「★日ごと ▾（高速代・橋代を 入れる）★」
//     ②紙の 表の すぐ下に ★道順の 1行★ を 出す
//
//   ★★わざと壊して 赤に なる事を 見た（2026-09-06 実測）★★
//     ①札の 名前を「日ごと ▾」に 戻す … ★赤★
//     ②道順の 1行を 消す ……………… ★赤★
// ============================================================
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const SRC = fs.readFileSync(path.join(__dirname, '..', '..', 'uriage.html'), 'utf8');

test('★★① 札の 名前に「高速代・橋代を 入れる」と 書いてある★★', async () => {
  // ★振る舞いで 見る★＝画面に 出る 字（openText）そのもの
  //   ★入れる 欄に 繋がる 方（shiftLine の 札）だけ★ を 見る
  //   ★★2026-09-07★★ 入力は フッターへ 出したが、
  //     ★車の札を 開いて 打つ 道は 前から 在るので 残しています★。
  const re = /openText:\s*'([^']*)'[\s\S]{0,120}?detail:\s*[^\n]*?(\w+)\)\.join/g;
  const fuda = {};
  let m;
  while ((m = re.exec(SRC))) fuda[m[2]] = m[1];
  // eslint-disable-next-line no-console
  console.log('★札の 名前★ ' + JSON.stringify(fuda));
  const ji = fuda.shiftLine || '';
  expect(ji, '★入れる欄に 繋がる 札が 読めません（形が 変わりました）★').toBeTruthy();
  // ★2026-10-20★ 名前は 会社設定で 変わる（司さん「経費に設定しとんのに」）＝札は「実費を 入れる」
  expect(ji, '★開かないと 何が 在るか 分かりません★').toContain('実費');
  expect(ji, '★開かないと 何が 在るか 分かりません★').toContain('入れる');
});

// ★画面を 開かずに 実物の 中身で 見る★
//   （事務所の 画面は ログインが 無いと login.html へ 飛ぶので、
//     ★見たいのは 置き場所と 字★＝実物の HTML を そのまま 読む方が 確か）
// ★★10-06★★ 昔の 罫線の 表（kamiTbl）は 消した
//   司さん 写真「これが新しくPDFの紙に変わって綺麗になるならええけど」（¥119,880 が マスから はみ出していた）
//   中身は 上の 紙に 在る ⇒ ★昔の 表が 戻っていない★／★実費の 道順と 欄は 残っている★ を 見る
// ★2026-12-27 J8b（案1・12-26 司さんが 選んだ）★ 道順と「メーターが 確定した 数字」の 説明の 字は 出さない。
//   入れる 所は ①の 釦の 字（実費を 入れる）と 下の 帯の「入力」で 分かる
test('★★② 昔の 表も 説明の 字も 無く、一覧の 箱は 在る★★', async () => {
  expect(SRC.indexOf('<table class="kami"'), '★昔の 罫線の 表が 戻っています（はみ出す）★').toBe(
    -1
  );
  const n = SRC.indexOf('<details id="motoHyou"');
  expect(n, '★一覧の 箱が ありません★').toBeGreaterThan(0);
  const hako = SRC.slice(n, SRC.indexOf('</details>', n)).replace(/<!--[\s\S]*?-->/g, '');
  expect(hako).toContain('id="list"');
  expect(hako).toContain('実費を 直す');
  expect(hako, '★説明の 字が 戻っています★').not.toMatch(
    /class="note"|jippiNote|jippiNa|denshiNote|メーターが確定した数字/
  );
});

test('★★③ 入れる 欄そのものは 前から 在る（消していない）★★', async () => {
  // ★直しで 中身を 消していない事★
  //   ★2026-10-20 定義を 変えた★ 欄は 会社設定の 実費の 一覧から 作る（uteruKinds）＝固定の 3つの 字は もう 無い。
  //   一覧が 読めない 時は 今までの 3つ（js/jippi-hozon.js mieruKinds）。振る舞いは jippi-na-hanei.spec.js ③⑦
  const hozon = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'jippi-hozon.js'), 'utf8');
  expect(SRC, '★入れる 欄を 作っていません★').toContain('uteruKinds()');
  expect(hozon, '★読めない 時の 3つが 消えています★').toContain(
    "FURUI_NA = { toll: '高速代', bridge: '橋代', other: 'その他' }"
  );
});

// ★★入力は フッターの「入力」へ 出しました★★ 2026-09-07
//   ★司さん★「フッターに作れってこやろがぼけ」
//   ⇒ ★打つ 所は nyuryoku.html 1枚★。
//     ここで 見ていた ④⑤（入力タブ）は ★tests/e2e/nyuryoku-nakami.spec.js へ 引っ越し★
//     ＝★消したのでは なく 移した★（見る 中身は 同じ）。
//   ★①②③（どこに 在るかを 書く）は ここに 残す★＝売上表から 道順が 消えていない事。
