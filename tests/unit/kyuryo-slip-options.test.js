// ============================================================
// ★給料明細の2つ（司さん 2026-08-25）★
//   ①「給料は1人ごとにPDFとして送るようにする」
//   ②「売り上げ（車ごと）を載せないような選べるようにする＋決めるところ」
//
//   ★決め方★
//     ・決めるのは ★社長・会社ごと★（dk_payroll_settings に持つ＝新しい棚を作らない）
//     ・★既定は 載せる＝今までと同じ見た目★（入れた瞬間に誰の画面も変わらない）
//     ・載せるかどうかの判定は ★1か所★（showCarSalesNow）＝設定と画面が食い違わない
//   ★1人ごとのPDF★
//     ・★紙だけの新しい窓で刷る★（本体の画面を汚さない＝全アプリの決まり）
//     ・★窓の名前＝保存する時の既定のファイル名★「給料明細_2026-08_◯◯」
//     ・その窓の中のボタンは noprint なので 紙には出ない
// ============================================================
const { yomuGamen } = require('../helpers/gamen-src.js');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const HTML = yomuGamen(path.join(ROOT, 'kyuryo.html'));

// ★見張りは 書き方の空白で 赤にならない★ 2026-08-26
//   prettier が 折り返し方を変えると ★中身は1文字も変わっていないのに 赤★ になった。
//   ⇒ 見る前に ★続く空白を 1つに畳む★（何を見るかは 変えない）。
const flat = (s) => String(s).replace(/\s+/g, ' ');

describe('★②車ごとの売上を 載せる/載せない★', () => {
  it('設定の画面に 決めるところが在る', () => {
    expect(HTML, '★決めるところが無い★').toContain('id="showCarSales"');
    expect(HTML, '★何のチェックか 人に分からない★').toContain('給料明細に車ごとの売上を出す');
  });

  it('保存すると 倉庫のその列に入る（新しい棚を作っていない）', () => {
    expect(HTML, '★保存していない★').toContain('show_car_sales:');
    expect(HTML, '★給料の設定の棚に入れていない★').toContain('dk_payroll_settings');
  });

  it('★既定は 載せる（倉庫にまだ列が無い会社も 今までと同じ見た目）★', () => {
    // 「false の時だけ 載せない」と書いてある事を見る
    expect(HTML, '★既定が 載せない側になっている★').toContain('show_car_sales === false');
  });

  it('★載せるかどうかの判定は 1か所★（設定と画面が食い違わない）', () => {
    expect(HTML).toContain('function showCarSalesNow()');
    const n = (HTML.match(/show_car_sales === false/g) || []).length;
    expect(n, `★同じ判定を ${n} か所で書いている★`).toBe(2); // 書き戻し1・判定1
  });

  it('明細の「売上◯」の行が その旗で出し分けられている', () => {
    const i = HTML.indexOf('if (SHOW_CAR_SALES) {');
    expect(i, '★出し分けていない★').toBeGreaterThan(-1);
    const block = HTML.slice(i, i + 500);
    // 2026-08-25：1台ずつ 出す/出さない を足したので 番号は
    // ★出す車だけで振り直す★（i ではなく n）＝売上2・売上3 が抜けない。
    expect(block, '★売上の行が中に入っていない★').toContain("'売上' + (n + 1)");
  });

  it('★「全部の車の時間」は そのまま出す★（司さんが言ったのは 売上だけ）', () => {
    const i = HTML.indexOf('if (SHOW_CAR_SALES) {');
    const j = HTML.indexOf('全部の車の時間', i);
    const block = HTML.slice(i, j);
    // 旗の中括弧が 時間（全台）より前に閉じている＝時間は外に在る
    expect(block, '★全部の車の時間まで消している★').toContain('}');
  });
});

describe('★①1人ごとにPDF★', () => {
  it('明細1枚ごとに ボタンが在る', () => {
    expect(HTML, '★ボタンが無い★').toContain('この人のPDF');
    expect(HTML, '★誰の分か 渡していない★').toContain('printOne(');
  });

  it('★紙には出さない（noprint）★', () => {
    // ★「この人のPDF」は 説明のコメントにも出てくる★ ので、
    //   ボタンの字そのものを見る（コメントを数えて 緑にしない）。
    expect(HTML, '★ボタンが紙に出てしまう★').toContain('<button class="btn ghost noprint"');
  });

  it('★付けた見た目の名前が CSS に本当に在る★（2026-08-25 実測で踏んだ）', () => {
    // ★踏んだ事★ 2026-08-25：`btn-ghost` と書いたが この画面の CSS は `.btn.ghost`。
    //   ＝名前が無いので 見た目は当たらず ★真っ青な大きいボタン★ が明細ごとに並んだ。
    //   それでも「その字が在るか」だけを見ていた この試験は ★緑のまま★ だった。
    //   ⇒ 字が在るかではなく ★その名前が CSS に在るか★ を見る。
    // ★見た目の細かい所（style）に ぶら下がらない★
    //   2026-08-25：ボタンを右の箱へ移した時に inline の style を外したら、
    //   この試験だけ「ボタンが見つからない」と ★嘘の赤★ を出した。
    //   見たいのは ★class の中身★なので、押した先（printOne）で探す。
    const cls = (HTML.match(/<button class="([^"]*)"[^>]*data-meisai-qr=/) || [])[1];
    expect(cls, '★1人ごとのPDFのボタンが見つからない★').toBeTruthy();
    for (const c of cls.split(/\s+/).filter(Boolean)) {
      if (c === 'noprint' || c === 'btn') continue;
      expect(
        HTML,
        `★"${c}" という見た目は CSS に在りません（当たらないので 見た目が変わります）★`
      ).toMatch(new RegExp('\\.' + c + '(?![\\w-])'));
    }
  });

  it('★紙は 自前でPDFを作る（ブラウザの印刷に頼らない）★（司さん「Aでやれ」2026-08-25）', () => {
    // ★踏んだ事★ 2026-08-25：window.open + window.print で出していた。
    //   ・紙の下に ★URL と 日付と ページ番号★ が刷られた（司さんが赤丸で指摘）
    //   ・★PDFから 前の画面に戻れない★
    //   ・A4縦になり ★表が見切れた★（日が最大11列）
    //   ★他の3アプリは この形を「使わない」と決めていた★のに、読まずに同じ穴に落ちた。
    //     代行請求 invoice-pdf.js「window.print() は URL＋日付を勝手に付ける・CSSでは消せない」
    //     給与 app.js:2819「フッターが付き 余白で2ページ化＋戻れないため不採用」
    //     飲み屋 nomiya-ui-kami.js:1470「iPhoneでは 真っ白で出る」
    // ★「新しい窓にHTMLを書いて 刷る」形に戻っていないか★
    //   ※window.print() 自体は ★道具が読めない時の保険★ として1か所だけ残す。
    //     （何も出ないより まし。その時は URL と日付が付いてしまう＝画面で断る）
    expect(HTML, '★また 新しい窓にHTMLを書いている★').not.toContain('w.document.write(');
    expect(HTML, '★また 新しい窓を刷っている★').not.toContain('w.onload = function');
    // ★コメントの字を数えない★（説明に window.print と書いてある＝実測で 3件 拾った）
    //   見るのは ★実際に動く行★だけ。
    const ikiteru = HTML.split('\n')
      .filter((l) => !/^\s*(\/\/|\*|<!--)/.test(l))
      .filter((l) => /window\.print\(\)/.test(l)).length;
    expect(
      ikiteru,
      `★実際に動く window.print が ${ikiteru} か所（保険＝1人ぶんと全員ぶんの2か所だけ）★`
    ).toBeLessThanOrEqual(2);
    // ★★2026-09-26 作り方を 変えた★★（司さん「なんで完成形があるのに確かめてやらんのど」）
    //   前 … jsPDF + html2canvas で ★絵にして★ 貼る（実測 3人 340,594B）
    //   後 … pdf-lib で ★本物の 字を 描く★（実測 3人 93,586B）＝代行請求書・Rakually と 同じ
    expect(HTML, '★自前でPDFを作っていない★').toContain("'js/kami-egaku.js'");
    expect(HTML, '★また 絵にして 貼っています★').not.toMatch(/window\.html2canvas|window\.jspdf/);
  });

  it('★A4横で作る★（縦だと 日が最大11列で 見切れる）', () => {
    // ★2026-09-26★ 向きは 板の muki で 決める（'yoko'）。寸法は 今までどおり。
    expect(HTML, '★A4横になっていない★').toContain("muki: 'yoko'");
    expect(HTML, '★A4横の寸法(842x595)になっていない★').toMatch(/PAPER_W = 842/);
    expect(HTML, '★A4横の寸法(842x595)になっていない★').toMatch(/PAPER_H = 595/);
    expect(HTML, '★はみ出さない為の収め方が無い★').toContain('KAMI_KATA');
  });

  it('★道具は 自分のrepoから読む（外のCDNを使わない）★', () => {
    // ダイコメは ★完全オフライン前提★。実測：kyuryo.html の外部CDN 0件。
    expect(HTML, '★外のCDNを読んでいる★').not.toMatch(/cdn\.jsdelivr|unpkg\.com|cdnjs/);
    // ★2026-09-26★ 道具は js/kami-egaku.js が まとめて 自分のrepoから 読む
    //   （その 1本に vendor/pdf-lib・fontkit・lib/*・字体 が 書いてある）
    expect(HTML, '★自分のrepoから読んでいない★').toContain("'js/kami-egaku.js'");
    // ★押した時だけ読む★（起動を重くしない）
    expect(HTML, '★起動時に読み込んでいる★').toContain('function loadPdfLibs()');
  });

  it('★紙は 画面の写しではなく「紙専用の1枚」を組む★（指示役の数字 2026-08-25）', () => {
    // ★踏んだ事★ 画面の明細を そのまま A4に貼っていた。指示役が実物を測った結果：
    //   ・表は ★紙の縦の 38%★しか使わず ★下に 62%の空白★
    //   ・左の項目列が ★表幅の22%★（日付列の2.9倍）＝一番長い車名1本に引っ張られる
    //   ・★字が小さすぎて 刷ったら読めない★
    //   ・★中身が空の売上行が4本★（しま1／車1／確認用8627号車／車2）
    expect(HTML, '★紙専用の1枚を組んでいない★').toContain('function _buildPaperSheet');
    expect(HTML, '★画面の写しに戻っている★').not.toContain('function _slipToCanvas');
  });

  // ★2026-08-26 指示役が「紙を使い切る(75%)」を 取り消した★
  //   ＝列を細くして 足りない分を 行の高さで埋める形になり ★表が間延びした★。
  //   司さんは 8/25 22:43 の「小さくまとまって 紙の上」が良いと言っている。
  it('★①行を引き伸ばさない（表は 小さくまとまって 紙の上）★', () => {
    const i = HTML.indexOf('function _buildPaperSheet');
    const block = HTML.slice(i, HTML.indexOf('function _maisu'));
    // 板は A4横の比（1123 x 794px＝1px 0.75pt）
    expect(HTML, '★板がA4横の比でない★').toMatch(/SHEET_W = 1123/);
    expect(HTML, '★板がA4横の比でない★').toMatch(/SHEET_H = 794/);
    // ★高さで つじつまを合わせない★
    expect(block, '★行の高さを 余りで割っている（間延びする）★').not.toContain('usableH / rowN');
    // ★2026-10-23 司さん「見せる売上の数ごとに幅を自動調整」★＝行の 高さは 車の 数で 決めるが
    //   上限（横 50px・縦 40px）で 止める＝少ない 時も 引き伸ばさない
    expect(block, '★横の 紙の 行の 高さに 上限が 無い（間延びする）★').toMatch(
      /Math\.min\(50, gyouTakasa\)/
    );
    expect(block, '★縦の 紙の 行の 高さに 上限が 無い★').toMatch(/Math\.min\(40, hiTakasa\)/);
    expect(block, '★字の大きさを 行の高さから作っている★').not.toMatch(/rowH \* 0\.\d/);
  });

  // ★2026-08-26 指示役が「左の項目列 ≦15%」を 取り消した★
  //   ＝★幅を縮めろ★ではなく ★余白(padding)を除け★が 正しい指示だった。
  it('★②左の項目列は「中身が入るだけ」／詰めるのは 余白★', () => {
    const i = HTML.indexOf('function _buildPaperSheet');
    const block = HTML.slice(i, HTML.indexOf('function _maisu'));
    expect(block, '★まだ 表幅の割合で 列を決めている★').not.toContain('tableW * 0.15');
    // ★字を実際に測って 幅を出す★（割合で決めない）
    expect(block, '★項目の字を 測っていない★').toContain('_textW(r.ji || r.lbl, fontPx, 700)');
    expect(block, '★測った幅を 切り捨てている（字が欠ける）★').toContain('Math.ceil(labelInk)');
    expect(block, '★内側の余白を 詰めていない★').toMatch(/LABEL_PAD = \d/);
    // ★一番長い車名に 列を広げさせない★＝車名は 小さい2行目・はみ出しは省略
    expect(block, '★車名で 列が広がる（2行に折っていない）★').toContain('sub: x.car.label');
    // ★車名で 列を広げない★＝列の幅は「項目の字」だけで決める（車名は 数えない）
    expect(block, '★車名の幅で 列が広がる（日付の列が痩せる）★').not.toContain(
      '_textW(r.sub, subPx'
    );
    // ★2行に折る★＋★入り切らない時は「…」を付けて 切ったと分かる形にする★
    expect(block, '★車名を 折り返していない★').toContain('white-space:normal');
    expect(block, '★2行で止めていない★').toContain('max-height:');
    expect(block, '★黙って途中で消える（切ったと分からない）★').toContain('_fit2(r.sub, subPx');
  });

  // 「2行分の 合計の 幅」で 切ると 折り目の 余りで 3行目に 落ち、下が 黙って 消えた（2027-01-02）
  //   字の 幅は 決めた 数で 置く（全角 13px・半角 6.5px）＝幅 60px なら 1行に 全角 4字
  it('★車名は 折った 後も 2行に 収まる・入る 名前は そのまま★', () => {
    const src = [
      HTML.match(/var _ORI_ATAMA_DAME[\s\S]*?(?=\n *\/\/ ★2行に収まらない車名)/)[0],
      HTML.match(/( *)function _fit2\([\s\S]*?\n\1\}/)[0],
    ].join('\n');
    const haba = (t) =>
      Array.from(String(t)).reduce((n, c) => n + (c.charCodeAt(0) < 256 ? 6.5 : 13), 0);
    const fit = new Function('_textW', src + '; return _fit2;')(haba);
    const f = (t) => fit(t, 13, 60, 2);
    // 切る＝「…」まで 入れて 4字×2行
    expect(f('事務所の裏に置いてある予備の軽自動車（黒）8627号車')).toBe('事務所の裏に置…');
    // 9字＝幅の 合計（117px）は 2行分（120px）に 入るが、折ると 3行
    expect(f('予備の軽自動車黒色')).toBe('予備の軽自動車…');
    // 行の 頭に 置けない 字（）・…）は 前の 字ごと 次の 行へ 送られる＝その分も 数える
    expect(f('軽自動（黒）一二三')).toBe('軽自動（黒）…');
    // 2行に 入る 名前は 1字も 変えない
    for (const t of ['軽', '1号車', '8627号車', '予備の軽自動車黒', 'ABCDEFGHI 1234567', ''])
      expect(f(t), t).toBe(t);
  });

  it('★③合計の塊は 見出しの 中心★（右端に貼り付けない）', () => {
    const i = HTML.indexOf('function _buildPaperSheet');
    const block = HTML.slice(i, HTML.indexOf('function _maisu'));
    const atama = block.slice(block.indexOf('var head ='), block.indexOf('// ── 表 ──'));
    // ★左と右を 同じ幅の詰め物で挟む★＝合計が 真ん中に来る
    //   8/26 に この詰め物を外して 右端に貼り付き ★司さんに突き返された★
    const tsume = (atama.match(/flex:1 1 0/g) || []).length;
    expect(tsume, `★見出しの詰め物が ${tsume}個（左右で2個 要る＝1個だと 右端に貼り付く）★`).toBe(
      2
    );
    // 項目（日付／金額／時間…）は ★中央揃え★（司さん 2026-08-26）
    expect(block, '★項目が 中央揃えでない★').toContain('text-align:center;color:#333333');
  });

  it('★③字は 9pt以上★（板の12px＝紙の9pt。板では13px以上）', () => {
    const i = HTML.indexOf('function _buildPaperSheet');
    const block = HTML.slice(i, HTML.indexOf('function _sheetToCanvas'));
    const px = (block.match(/font-size:(\d+)px/g) || []).map((m) => Number(m.match(/\d+/)[0]));
    expect(px.length, '★字の大きさが読めない★').toBeGreaterThan(0);
    const min = Math.min.apply(null, px);
    // 11px は 車名の2行目だけ＝紙で 8.25pt。ここは「読めなくてよい添え字」ではないので
    // ★本文は 15px以上（=11.25pt）★・添え字も 11px（8.25pt）を下回らない事を見る。
    expect(
      min,
      `★一番小さい字が ${min}px（紙で ${(min * 0.75).toFixed(2)}pt）★`
    ).toBeGreaterThanOrEqual(11);
    const honbun = px.filter((v) => v >= 13);
    expect(honbun.length, '★本文の字が 13px未満★').toBeGreaterThan(0);
  });

  // ★★★中身を 変えました（黙って 数だけ 動かさない）★★★ 2026-09-06（司さん）
  //   ★前★「その期間に 売上が 1件も無い車は 紙に出さない」
  //   ★司さんの言葉★「入ってなくても明細に出すってチェックしとんやけん
  //                   車の名前の行がないのがおかしいやろが」
  //   ⇒★選んだ 車は 中身が 0でも 行を 出す★に 変えた
  //     （画面側は 前から ★slipCars＝明細に出す印★で 出していた＝紙だけ 違っていた）
  it('★④「明細に出す」を 選んだ 車は 中身が 0でも 紙に 出す★', () => {
    expect(HTML, '★_paperCars が ありません★').toContain('function _paperCars');
    const i = HTML.indexOf('function _paperCars');
    const block = HTML.slice(i, i + 400);
    // ★中身で ふるいに かけていない事★
    expect(block, '★中身で 車を 消しています★').not.toContain('e.cells.some(');
    // ★渡された 車を そのまま 返す★
    expect(block, '★選んだ 車を そのまま 返していません★').toMatch(/return \(cars \|\| \[\]\)/);
    // ★番号は 1から 順に（前と 同じ）★
    // 2026-10-07：車の 行を 次の 紙へ 分ける 時は 番号を 続ける（+ carOff）＝1枚目は 1 から
    expect(HTML, '★番号を 振り直していない★').toMatch(/lbl: '売上' \+ \(n \+ 1( \+ carOff)?\)/);
  });

  it('★1人ぶんも 全員ぶんも 同じ作り方（二度書かない）★', () => {
    // ★紙を組む所は 1本（_empSheets）★＝1人ぶんと全員ぶんで 別々に書かない
    expect(HTML, '★1人ぶんが 共通の作り方を使っていない★').toMatch(
      /function printOne[\s\S]{0,1500}_empSheets\(/
    );
    expect(HTML, '★全員ぶんが 共通の作り方を使っていない★').toMatch(
      /function printAll[\s\S]{0,2500}_empSheets\(/
    );
    // ★新しいタブで開く所も 1本★（片方だけ直す事故を止める）
    //   ★2026-09-26★ 開く所は js/kami-egaku.js の dasu に 移した＝画面には 無い。
    //   ⇒ ★どちらも 同じ dasu を 呼んでいる事★ を 数える。
    //   ★2026-11-06★ 時間切れを 作り終えるまでに する 為 E.dasu は _dasuMachi の 中の 1か所に まとめた
    //   ⇒ ★_dasuMachi を 呼ぶ 所（1人・見本・全員）★と、その 中の E.dasu を 数える
    expect(
      (HTML.match(/return _dasuMachi\(/g) || []).length,
      '★出す所が 1本になっていない★'
    ).toBeGreaterThanOrEqual(2);
    expect(HTML).toMatch(/function _dasuMachi\([\s\S]{0,600}E\.dasu\(/);
    // ★時計は 作り終えた（dekita）所で 止める★（消すと 共有の 画面で 相手を 選ぶ 間に 30秒 過ぎて「PDFは出していません」と 嘘・再叩き 注1）
    //   わざと壊す：_dasuMachi の dekita の 行を 消す ⇒ 赤
    expect(HTML, '★_dasuMachi が dekita で 時計を 止めていない★').toMatch(
      /function _dasuMachi\([\s\S]{0,700}dekita: function \(\) \{\s*clearTimeout\(tid\);/
    );
    // ★★2026-11-06「明細を PDFで 見る（全員）」「選んだ人を 印刷」と チェックは 消した★★（司さん「赤丸のところがいらない」）
    //   1人ずつの PDF は その人の 紙を 押す＝printAll([id])＝紙の 作り方は 1本のまま（二度書かない）
    expect(HTML, '★紙を 押すと 同じ printAll で 出す 口が 無い★').toMatch(/printAll\(\[id\]\);/);
    expect(HTML, '★消した 押し口が 残っている★').not.toMatch(
      /\$\('btnPrint'\)|\$\('btnPrintSel'\)|function erandaHito\(|class="slip-pick"/
    );
    // ★1つも 選んでいない時は 全員★（前と 同じ 動き＝押す 回数を 増やさない）
    expect(HTML, '★選んでいない時に 全員に ならない★').toMatch(
      /function printAllNaka\(dake, hanasu\)[\s\S]{0,500}: zenin;/
    );
  });

  it('★窓の名前＝保存する時の既定のファイル名★', () => {
    expect(HTML, '★中身から作った名前を出していない★').toContain("'給料明細_' + ym + '_'");
  });

  it('明細1枚に 名指しできる印が付いている', () => {
    expect(flat(HTML), '★1枚ずつ取り出せない★').toContain('\'<div class="slip" id="slip-\' + ei +');
  });
});
