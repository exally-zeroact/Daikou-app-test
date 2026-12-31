'use strict';
// ============================================================
// 月次集計の画面（shukei.html）配線テスト 2026-08-01
//
//   固定すること:
//     1. 読み込み順（先に要る物が先に載っているか）
//     2. $('…') で触っている入れ物が全部HTMLに在るか
//     3. 接続先の直書きが無い
//     4. ★元データ（dk_shifts / dk_trips）に書き込まない★
//     5. 計算は GetsujiAgg に任せていて、画面の中で足し算し直していない
//     6. 事務所の画面どうしが行き来できる（最後に管理画面へまとめるとき迷子にしない）
// ============================================================
const fs = require('fs');
const { yomuGamen } = require('../helpers/gamen-src.js');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const HTML = yomuGamen(path.join(ROOT, 'shukei.html'));

describe('読み込み順', () => {
  const order = [
    'js/dk-config.js',
    'js/dk-session.js',
    'js/uriage-agg.js',
    'js/daiko-payroll.js',
    'js/payroll-period.js',
    'js/payroll-daily.js',
    'js/getsuji-agg.js',
  ];

  it('必要な部品が全部載っている', () => {
    order.forEach((f) => expect(HTML).toContain('src="' + f + '"'));
  });

  it('★後の物が先に読まれていない★', () => {
    const pos = order.map((f) => HTML.indexOf('src="' + f + '"'));
    for (let i = 1; i < pos.length; i++) expect(pos[i]).toBeGreaterThan(pos[i - 1]);
  });

  it('部品のファイルが実在する', () => {
    order.forEach((f) => expect(fs.existsSync(path.join(ROOT, f))).toBe(true));
  });
});

describe('★触っている入れ物が全部HTMLに在る（打ち間違い検出）★', () => {
  it('$(...) の相手が全部ある', () => {
    const ids = new Set();
    const re = /\$\('([A-Za-z][\w-]*)'\)/g;
    let m;
    while ((m = re.exec(HTML)) !== null) ids.add(m[1]);
    expect(ids.size).toBeGreaterThan(8);
    const missing = Array.from(ids).filter((id) => HTML.indexOf('id="' + id + '"') < 0);
    expect(missing).toEqual([]);
  });
});

describe('★接続先は dk-config.js だけ★', () => {
  it('Supabase の URL を直書きしていない', () => {
    expect(/https:\/\/[a-z0-9]{15,}\.supabase\.co/.test(HTML)).toBe(false);
  });
  it('anonキー(JWT)を直書きしていない', () => {
    expect(/eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\./.test(HTML)).toBe(false);
  });
  it('通信は DKSession 経由（fetch を直に呼ばない）', () => {
    // 許すのは 1本だけ＝自分の ページに つながるかを 見る HEAD（倉庫では ない・鍵の 部品が 届いて いない 時に 使う・2027-01-01 J9e4e）
    const JIBUN = "fetch(location.href.split('#')[0], { method: 'HEAD', cache: 'no-store' })";
    expect(HTML.split(JIBUN)).toHaveLength(2);
    const hoka = HTML.replace(JIBUN, '').replace(/DKSession\.rest/g, '');
    expect(/[^.\w]fetch\s*\(/.test(hoka)).toBe(false);
  });
});

describe('★元データは書き換えない★', () => {
  const writes = [];
  const re = /DKSession\.rest\(\s*SESS,\s*([\s\S]{0,400}?)\{\s*method:\s*'(POST|PATCH|DELETE)'/g;
  let m;
  while ((m = re.exec(HTML)) !== null) writes.push({ target: m[1], method: m[2] });

  // ★★2026-09-08 … ★0本★に した★★
  //   ★司さん★「なぜ月次の電子決済は入力タブ作ったのにここで入力できるようになっとんど
  //             しかも月ごとの日ごととで違うし」
  //   ⇒ 月次集計は ★見るだけ★。打つのは ★下の 帯の「入力」1か所★。
  //   （2026-09-06 は 月ごとだけ 打てる形＝1本 残していた。それが 食い違いの もと）
  it('★月次集計は 何も 書かない（見るだけ）★', () => {
    const saki = writes.map((w) => w.target.replace(/[\s\S]*?'([^']+)'[\s\S]*/, '$1'));
    expect(writes.length, '★月次集計から 書いています★ ' + saki.join(' / ')).toBe(0);
  });

  // ★★日ごとを ここで 打てるように 戻していないか★★
  it('★打つ 欄が 1つも 無い（月ごとも 日ごとも）★', () => {
    expect(HTML.indexOf('data-denshi-hi'), '★日ごとに 打つ 欄が 在ります★').toBe(-1);
    expect(HTML.indexOf('data-denshi-tsuki'), '★月ごとに 打つ 欄が 在ります★').toBe(-1);
    // ★道順は 出す★（どこで 打つか 分からなく しない）
    expect(HTML, '★どこで 打つかが 書いてありません★').toContain('下の 帯の「入力」');
  });

  it('★dk_shifts / dk_trips / 給料の棚には書かない★', () => {
    writes.forEach((w) => {
      expect(w.target).not.toMatch(/dk_shifts|dk_trips|dk_work_hours|dk_employees/);
    });
  });

  it('消す通信は1つも無い', () => {
    expect(writes.filter((w) => w.method === 'DELETE').length).toBe(0);
  });
});

describe('★計算は GetsujiAgg に任せている（画面で足し算し直さない）★', () => {
  it('GetsujiAgg を使っている', () => {
    expect(HTML).toContain('GetsujiAgg.year');
    expect(HTML).toContain('PayrollDaily.buildCtx');
  });

  it('★画面の中に 会社に残る分 の式を書いていない★', () => {
    const script = HTML.slice(HTML.indexOf('js/getsuji-agg.js'));
    // 売上 − 給料 − 積立 を画面側で組み直していないこと
    expect(script).not.toMatch(/salesTotal\s*-\s*payTotal/);
    expect(script).not.toMatch(/\/\s*1\.1/); // 税の計算も lib 側だけ
    expect(script).not.toContain('0.05');
  });

  it('月ごとの数字は lib が返した物をそのまま出している', () => {
    [
      'm.salesTotal',
      'm.payTotal',
      'm.expense',
      'm.reserve',
      'm.unpaid',
      'm.cash',
      'm.ownerShare',
    ].forEach((k) => expect(HTML).toContain(k));
  });
});

describe('★実物の月別シートと同じ列が出る★', () => {
  // ★★2026-09-08 に 表を 3枚に 分けた★★（司さん「売上になんで給料があるんど」）
  //   ①売上 … 月／売上／経費／未収／現金
  //   ②給料 … 月／締めの 回ごと／合計
  //   ③会社に残る分 … 月／売上／− 給料／− 積立金／答え
  it('売上 / 給料 / 経費 / 積立金 / 未収 / 現金 / 会社に残る分', () => {
    ['>売上<', '>経費<', '>未収<', '>現金<', '会社に残る分'].forEach((x) =>
      expect(HTML).toContain(x)
    );
    // ★給料は 給料の 表に 在る★（売上の 表では ない）
    //   ★★2026-09-08（2回目）★★ 司さん「12ヶ月をスクロールせんでええように」
    //     ⇒ 3枚を ★札で 切り替え★に した ので、見出しは ★札の 字★に なった。
    expect(HTML, '★給料の 札が ありません★').toContain('id="segKyu"');
    expect(HTML, '★給料の 表が ありません★').toContain('id="tbl3"');
    // ★式が そのまま 読める★
    expect(HTML, '★式が 書いてありません★').toContain('売上 − 給料 − 積立金');
    expect(HTML, '★引き算の 列が ありません★').toContain('− 給料');
  });

  it('★給料の列は期ごとに出す（月3回払い）★', () => {
    expect(HTML).toContain('YR.total.periods');
    expect(HTML).toContain('esc(p.name)');
  });

  // ★★2026-09-08 … ここでは 打てません★★（司さん）
  //   メーターが 区別していない のは 同じ だが、★打つ 所は 入力タブ 1か所★。
  it('電子決済 は 見るだけ（打つのは 入力タブ）', () => {
    expect(HTML, '★月ごとを 読んでいません★').toContain('dk_month_extras');
    expect(HTML.indexOf('data-denshi-tsuki='), '★打つ 欄が 在ります★').toBe(-1);
  });

  it('印刷できる', () => {
    expect(HTML).toContain('window.print()');
    expect(HTML).toContain('@media print');
  });
});

describe('★事務所の画面どうしが行き来できる★', () => {
  // ★★2026-09-04（司さん）下の 帯に した★★
  //   「この事務所だけ 他の アプリと 違う 型式なんを 同じに しろや」
  //   「フッター 作って 各ページに 飛ぶようにしろ」「分かりにくいって 前から いやろが」
  //   ★前は 画面ごとに 手書きの リンクを 並べていた★（中身が バラバラ）
  //     uriage → 給料/月次集計/会社設定 ／ kyuryo → 売上表/月次集計/会社設定 …
  //     ★dashboard は どこへも 行けない（行き止まり）★
  //     ★料金表へ 入る 口が 1枚も 無い★
  //   ⇒ ★行き先は js/jimusho-footer.js の 1か所★に した
  //   ⇒ ここでは ★どの 画面も その 帯を 読んでいる事★を 見る
  const GAMEN = ['uriage.html', 'kyuryo.html', 'shukei.html', 'dashboard.html', 'ryokinhyou.html'];
  GAMEN.forEach((from) => {
    it(from + ' は 下の 帯を 読んでいる（＝どこへでも 行ける）', () => {
      const src = yomuGamen(path.join(ROOT, from));
      expect(src, '★下の 帯を 読んでいません★').toContain('js/jimusho-footer.js');
    });
  });

  it('★行き先は 5つ・1か所に 書いてある★', () => {
    const foot = yomuGamen(path.join(ROOT, 'js', 'jimusho-footer.js'));
    GAMEN.forEach((to) => {
      expect(foot, '★帯に ' + to + ' が ありません★').toContain(to);
    });
  });
});
