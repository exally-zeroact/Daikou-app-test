  // ★★1人ぶんの 明細の 画面★★ 2027-01-01 J10a（事務所だけ・紙と PDF は 変えない）
  //   額・赤・手当の 字は 紙と 同じ 読み口（SLIP_F・payByFloor・adjGyou）から 出す
  function msGyou(na, atai, cls) {
    return (
      '<div class="ms-gyou' + (cls || '') + '"><span>' + na + '</span><b>' + atai + '</b></div>'
    );
  }
  function msHi(cls, hi, c4, cars) {
    return (
      '<div class="ms-hi' +
      cls +
      '"><span class="ms-date">' +
      hi +
      '</span>' +
      '<span class="ms-pay">' +
      (c4[0] || '—') +
      '</span><span>' +
      (c4[1] || '—') +
      '</span>' +
      '<span class="ms-pool">' +
      (c4[2] || '—') +
      '</span>' +
      cars.join('') +
      '</div>'
    );
  }
  // ★夜の割増が付かない日★ 計算（js/daiko-payroll.js の yRatio）と同じ材料をそのまま読む：
  //   夜の割増を決めていて、乗った車のその日の時刻（span）が無い＝割合 0。額には触らない
  function yoruNashi(c) {
    if (!c.worked) return false;
    var st = PayrollDaily.settingsOn(CTX, c.date);
    if (!st || !st.extra || !st.extra.yakan) return false;
    var y = PayrollDaily.dayInput(c.date, CTX).yakanByCar[String(c.car)];
    return !(y && y.span > 0);
  }
  function msHako(e, ei, carsAll) {
    var F = SLIP_F;
    var cars = showCarSalesNow() ? carsAll : [];
    var id = String(e.employee_id);
    var adj = e.adj || [];
    var gyou = '';
    if (adj.length) {
      gyou += msGyou('働いた分', yen(e.kasegi) + ' 円');
      ['teate', 'koujo'].forEach(function (kind) {
        adj.forEach(function (a) {
          if (a.kind !== kind) return;
          var hiku = kind === 'koujo';
          gyou += msGyou(
            esc(a.label || (hiku ? '控除' : '手当')),
            (hiku ? '− ' : '＋ ') + yen(a.yen) + ' 円'
          );
        });
      });
    }
    gyou += msGyou('差引支給額', yen(PayrollDaily.haraiGaku(e.totalPay)) + ' 円', ' ms-tot');
    gyou += msGyou('時間', hrs(e.totalHours) + ' 時間');
    // 車の 1ます（中身が 無い ますは 細い 画面では 出さない＝.ms-kara）
    var carMasu = function (x, atai) {
      return (
        '<span class="ms-car' +
        (atai === '' ? ' ms-kara' : '') +
        '"><i>' +
        esc(x.car.label) +
        '</i><b>' +
        (atai || '—') +
        '</b></span>'
      );
    };
    // ★見えている ますだけを 足す★ 1つも 無ければ 空（0 と 書かない）
    var tasu = function (get) {
      var goukei = null;
      e.cells.forEach(function (c) {
        var v = get(c);
        if (v !== null && v !== undefined) goukei = (goukei || 0) + v;
      });
      return goukei;
    };
    var hi = msHi(
      ' ms-mida',
      '日付',
      ['金額', '時間', '全部の車<wbr>の時間'],
      cars.map(function (x) {
        return '<span class="ms-car"><b>' + esc(x.car.label) + '</b></span>';
      })
    );
    e.cells.forEach(function (c) {
      var p = String(c.date).split('-');
      var nichi = new Date(+p[0], +p[1] - 1, +p[2]).getDay() === 0;
      hi += msHi(
        (nichi ? ' ms-sun' : '') + (payByFloor(c) ? ' ms-floor' : ''),
        mdw(c.date),
        [F.pay(c), F.hours(c), F.pool(c)],
        cars.map(function (x) {
          return carMasu(x, F.car(c, x.i));
        })
      );
      if (yoruNashi(c)) hi += '<div class="ms-yoru">夜の割増なし（時刻がない）</div>';
    });
    hi += msHi(
      ' ms-tot',
      '合計',
      [
        yen(e.kasegi),
        hrs(e.totalHours),
        hrs(
          tasu(function (c) {
            return c.poolHours;
          })
        ),
      ],
      cars.map(function (x) {
        return carMasu(
          x,
          yen(
            tasu(function (c) {
              return c.carSales[x.i];
            })
          )
        );
      })
    );
    return (
      '<div class="ms noprint"><div class="ms-hami" data-ei="' +
      ei +
      '" hidden></div>' +
      '<div class="ms-ue"><span>' +
      esc(PERIOD.rangeLabel) +
      '</span>' +
      '<button type="button" class="btn ghost" data-ms-pdf="' +
      esc(id) +
      '"' +
      (PDF_OSHI[id] ? ' disabled' : '') +
      '>PDF</button></div>' +
      '<div class="ms-naka"><div class="ms-uchi">' +
      gyou +
      adjGyou(e, true) +
      '</div>' +
      '<div class="ms-hibako"><div class="ms-hyou' +
      (cars.length < 8 ? ' k' + cars.length : '') +
      '">' +
      hi +
      '</div></div></div></div>'
    );
  }
  // ★手当・控除が 紙に 入らない 人の 知らせ★ 字体が 入った 後も ここだけ 塗り直す（打ちかけの 手当を 消さない）
  function hamiNuru() {
    Array.prototype.forEach.call(document.querySelectorAll('#slips .ms-hami'), function (el) {
      var ji = '';
      try {
        if (window.__paper.maisu(Number(el.getAttribute('data-ei'))).hamidasu)
          ji = '手当・控除が多すぎて明細に入りません。まとめてください';
      } catch (_) {
        ji = '明細の大きさを確かめられませんでした。読み込み直してください';
      }
      el.textContent = ji;
      el.hidden = !ji;
    });
  }
  // ★[PDF] の 作っている 印★ 画面の 外（人ごと・押した 番号）＝描き直しても 残り、後の 押しを 前の 終わりで 外さない
  var PDF_OSHI = {};
  var PDF_OSHI_NO = 0;
  function pdfOshiNuru() {
    Array.prototype.forEach.call(document.querySelectorAll('#slips [data-ms-pdf]'), function (b) {
      b.disabled = !!PDF_OSHI[b.getAttribute('data-ms-pdf')];
    });
  }
  function msPdf(id) {
    if (PDF_OSHI[id]) return;
    var no = ++PDF_OSHI_NO;
    PDF_OSHI[id] = no;
    pdfOshiNuru();
    printAll([id], function () {
      if (PDF_OSHI[id] !== no) return;
      delete PDF_OSHI[id];
      pdfOshiNuru();
    });
  }
  function renderSlips() {
    haraiNuru();
    if (KEISAN_NG) {
      $('slips').innerHTML = '';
      showErr(KEISAN_NG_JI);
      return;
    }
    var SHOW_CAR_SALES = showCarSalesNow();
    var box = $('slips');
    // ★名前の 選ぶ欄を 今の 人で 作り直す★（いなくなった人を 選んだままに しない・0人の 時も）
    hitoErabiTsukuru();
    // ★期が 無い（締めを 変えて 空いた 月 等）＝REP は 前の 月の まま＝描かない★ 2026-12-27 J100（訳は 上の 赤い 字）
    if (!HONNIN && !PERIOD) {
      box.innerHTML = '';
      return;
    }
    if (!REP || !REP.employees.length) {
      // ★名簿が 読めない 0人に「登録して」と 言わない★ 2026-12-27 J100（人を 二重に 登録する）
      if (!HONNIN && yomeTome()) {
        box.innerHTML = '<div class="card"><div class="msg">' + esc(yomeTome()) + '</div></div>';
        return;
      }
      // 本人の 画面で 0人＝その 月に 働いた 日も 手当・控除も 無い（辞めた 人など）＝「登録して」は 嘘に なる
      // 事務所で 人は 居るのに 0人＝全員 この 期間より 後に 勤め始めた（「登録して」は 嘘・D の 本番前の 叩き N1）2026-10-20
      box.innerHTML = HONNIN
        ? '<div class="card"><div class="msg">この月は働いた日がありません</div></div>'
        : CTX && CTX.employees.length
          ? '<div class="card"><div class="msg">この期間の従業員はいません</div></div>'
          : '<div class="card"><div class="msg">先に「従業員」で人を登録してください</div></div>';
      return;
    }
    var ubDame = kyuDameBun(CTX);
    if (ubDame) {
      box.innerHTML =
        noriMoreObi() + '<div class="card"><div class="msg">' + esc(ubDame) + '</div></div>';
      return;
    }
    // ★1人の 額・マイナスの 人・会社に残る分は 上の 合計と 同じ 門★ 2026-12-27（読めない・読み込み中は 控除の 抜けた 額や 前の 期の 額に なる＝出さない）
    var gakuDasu = !!$('haraiCard') && !$('haraiCard').hidden;
    var html = noriMoreObi() + (gakuDasu || HONNIN ? adjChui() : '');
    // ★描き直した＝前の 紙の 帯を 消す（送らない）★（チェックと「選んだ人を 印刷」は 2026-11-06 に 消した・帯を 消す 所は 残す）
    setTimeout(nurikae, 0);
    REP.employees.forEach(function (e, ei) {
      // ★名前で 選んでいれば その人だけ★ 2026-10-03
      if (HITO && String(e.employee_id) !== HITO) return;
      // ★出す車は 人ごとに決まる★（その人の指定が無ければ 会社の決まりどおり）
      var cars = slipCars(REP.cars, e.employee_id);
      // ★★事務所の 画面＝紙の 上は 1行だけ★★ 2026-10-05（司さん「くどくど 見せとんど」）
      //   名前・期間・合計は ★紙の 中に 書いてある★＝重ねて 出さない。名前と 渡し方だけ。
      if (!HONNIN) {
        html +=
          '<div class="slip" id="slip-' +
          ei +
          '"><div class="kami-ue noprint">' +
          // ★印刷する 人の チェックは 消した★ 2026-11-06（「選んだ人を 印刷」を 消した＝押しても 何も 起きない 欄に なる）
          '<div class="kami-ue-gyou"><div class="kami-ue-hito">' +
          '<span class="kami-ue-na" data-emp="' +
          esc(String(e.employee_id)) +
          '">' +
          esc(e.name) +
          '</span>' +
          (gakuDasu
            ? '<span class="kami-ue-ji">' +
              hrs(e.totalHours) +
              ' 時間</span></div><span class="kami-ue-gaku">' +
              yen(PayrollDaily.haraiGaku(e.totalPay)) +
              ' 円</span></div>'
            : '</div></div>') +
          '<div class="kami-ue-btn">' +
          '<button class="btn ghost" data-meisai-qr="' +
          esc(e.employee_id || '') +
          '">QR</button>' +
          '<button class="btn ghost" data-meisai-okuru="' +
          esc(e.employee_id || '') +
          '">送る</button>' +
          // ★手当・控除★ 2026-10-06（司さん「ア」）
          '<button class="btn ghost" data-meisai-adj="' +
          esc(e.employee_id || '') +
          '">手当・控除</button>' +
          '</div></div>' +
          '<div class="adj-panel noprint" data-adj-panel="' +
          esc(e.employee_id || '') +
          '" style="display:none"></div>';
      } else {
        html +=
          '<div class="slip" id="slip-' +
          ei +
          '"><div class="shead">' +
          // ★左のかたまり★（題＋期間＋名前）
          //   ★名前は「給料明細」のすぐ右★ 2026-08-25（司さん「赤丸の所に名前もってきて」）
          '<div class="sh-l">' +
          '<div><div class="title">給料明細</div>' +
          '<div>' +
          esc(PERIOD.label) +
          '　' +
          esc(PERIOD.rangeLabel) +
          '</div></div>' +
          '<div class="who">' +
          esc(e.name) +
          '　殿</div>' +
          '</div>' +
          // ★合計は 行の 真ん中★ 2026-08-25（司さん「金額は赤丸の中心ぐらいに」）
          //   左のかたまりと 右のかたまりを ★同じ幅★にして 合計を真ん中に置く。
          //   （余った所の真ん中では ★右に寄って見える★＝1度 それで直っていなかった）
          '<div class="sums">合計<span class="big">¥' +
          yen(e.totalPay) +
          '</span><span class="mid">' +
          hrs(e.totalHours) +
          ' 時間</span></div>' +
          // ★右のかたまり★（幅合わせ＋その人の QR）
          //   ★紙でもボタンが消えるだけで この箱は残す★＝紙でも真ん中がずれない
          '<div class="sh-r">' +
          // ★★「この人のPDF」を やめました★★ 2026-09-04（司さん）
          //   「明細の この人のPDFを 消して QRコードか URLを 配るボタン 作って」
          //   ⇒ ★紙を 作って 送るのでは なく、その場で QR を 見せる★
          //   ★本人の 画面（?t=）には 出しません★＝配るのは 事務所の 仕事
          // ★★明細にも「送る」を 出します★★ 2026-09-04（司さん「ないやないか」）
          //   ★渡し方の 2つ（見せる／送る）は 同じ 場所に 並べる★
          //   ★ボタンは 箱に 入れる★（裸で 並べると 折り返しで くっつく）
          (HONNIN
            ? ''
            : '<div class="noprint" style="display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end">' +
              '<button class="btn ghost noprint" data-meisai-qr="' +
              esc(e.employee_id || '') +
              '">QRを見せる</button>' +
              '<button class="btn ghost noprint" data-meisai-okuru="' +
              esc(e.employee_id || '') +
              '">送る</button>' +
              '</div>') +
          '</div>' +
          '</div>';
      }

      // ★字の作り方は ここ1本★（横＝紙 と 縦＝スマホ画面 で 二度書かない）
      //   2026-08-25：司さん「なんで2日分しか載せてないんど」
      //   実物は 1期＝10〜11日ぶん。横に並べると スマホでは ★2日ぶんしか見えない★。
      var F = SLIP_F;

      // ★★事務所の 画面は ★PDF と 同じ 紙★を そのまま 見せる★★ 2026-10-05
      //   司さん「PDFつくっとんやけんそれを見せろや」「何をくどくど訳わからんこと見せとんど」
      //   ★前★ 紙とは 別に 画面用の 横の表・縦の一覧を 組んでいた（＝PDF と 違う 物）。
      //   ⇒ 紙（__paper.build＝印刷・PDF と 同じ _buildPaperSheet）を 入れる 枠だけ 置き、
      //     描いた 後に kamiMadoNuru() が 埋める。本人の 画面（HONNIN）は 今まで 通り。
      if (!HONNIN) {
        // ★額を 出せない 間は 紙も 出さない★ 2027-01-01 J10g（読み込み中＝前の 期の 紙・読めない＝抜けた 額の 紙が 出た）
        // ★1人を 選んだ 時は 紙では なく 行で 見せる★ 2027-01-01 J10a（司さん 12-26 の 絵）。全員は 今まで 通り 紙
        if (gakuDasu)
          html += HITO ? msHako(e, ei, cars) : '<div class="kami-mado" data-ei="' + ei + '"></div>';
      } else {
        // ───────── 横（今まで通り・★紙はこれ★）─────────
        html += '<div class="yoko scroller"><table><tbody>';

        // eslint-disable-next-line no-inner-declarations -- 2026-11-07 html から 出した 前からの 行（中身は 変えない・件2 で 直す）
        function row(label, get, aka) {
          var s = '<tr><th>' + esc(label) + '</th>';
          e.cells.forEach(function (c) {
            // ★赤にするかは payByFloor 1か所で決める★（画面と紙で 食い違わない）
            s += '<td' + (aka && payByFloor(c) ? ' class="floor"' : '') + '>' + get(c) + '</td>';
          });
          return s + '</tr>';
        }

        // 日付
        html += '<tr><th>日付</th>';
        e.cells.forEach(function (c) {
          html += '<th>' + mdw(c.date) + '</th>';
        });
        html += '</tr>';

        html += row('金額', F.pay, true); // ★最低保証で出た日は 赤★
        html += row('時間', F.hours);
        // ★車ごとの売上を載せるか（社長が決める・既定は載せる）★ 2026-08-25
        if (SHOW_CAR_SALES) {
          cars.forEach(function (x, n) {
            html += row('売上' + (n + 1) + '（' + x.car.label + '）', function (c) {
              return F.car(c, x.i);
            });
          });
        }
        html += row('全部の車の時間', F.pool);

        html += '</tbody></table></div>';

        // ───────── 縦（★スマホの画面だけ★・1日1行で 全部の日が見える）─────────
        //   紙は ★1バイトも変えない★。出し分けは CSS（@media）だけ。
        html += '<div class="tate">';
        e.cells.forEach(function (c) {
          var pay = F.pay(c);
          var hh = F.hours(c);
          var yasumi = pay === '' && hh === '';
          html +=
            '<div class="d' +
            (yasumi ? ' off' : '') +
            '"><div class="dh"><b>' +
            mdw(c.date) +
            '</b>' +
            (yasumi
              ? '<span class="dn">—</span>'
              : '<span' +
                (payByFloor(c) ? ' class="floor"' : '') +
                '>¥' +
                pay +
                '</span><span>' +
                hh +
                ' 時間</span>') +
            '</div></div>';
          // ★スマホの一覧は 金額と時間だけ★ 2026-08-25（司さん
          //   「この一覧の所は 赤丸の部分除けて 金額と時間だけにして スマートにしろ」）
          //   売上・時間（全台）は ★紙（PDF）には 今までどおり出る★。
          //   ＝この画面は「いくら・何時間」を ざっと見る所、紙が 渡す物。
        });
        html += '</div>';
      }

      html += '</div>';
    });

    // ★会社に残る分（オーナーの 取り分）★ ★人の 名前は 出さない★（司さん 2026-09-04）
    // ★★本人モードでは 出しません★★ 2026-09-03
    //   ★従業員に 会社の 取り分・みんなの給料・売上合計を 見せない★
    //   ★絵を 開いて 見たら 本人の 画面に 出ていた★（数字だけ 見ていたら 気づかなかった）
    if (HONNIN) {
      box.innerHTML = html;
      return;
    }
    // ★★給料と 会社に残る分は 明細の 差引支給（人ごとに 丸めた 額）から★★ 2026-10-23 件G
    //   みんなの給料＝明細の 差引支給を 全員分 足した 額（REP.harai）＝月次集計の 回の 額と 同じ
    //   会社に残る分＝売上 − みんなの給料 − 積立（REP.nokori・決まりは js/payroll-daily.js の 1か所）
    var nokoriTome = gakuDasu ? '' : yomeTome() || '計算できない物があるので出せません';
    html +=
      '<div class="card noprint nokori"><h2>会社に残る分</h2>' +
      (nokoriTome
        ? '<div class="msg">' + esc(nokoriTome) + '</div>'
        : // ★売上・積立は 自分の 車も 入れた 全部★ 2026-10-23 件G（月次集計と 同じ 数・売上 − 給料 − 積立 ＝ 会社に残る分）
          nokoriGyou('売上合計', yen(REP.uriageZen) + ' 円') +
          nokoriGyou('積立', hikuYen(REP.reserveTotal + REP.reserveOwnerTotal)) +
          nokoriGyou('みんなの給料', hikuYen(REP.harai)) +
          nokoriGyou('会社に残る分', yen(REP.nokori) + ' 円', true) +
          nokoriGyou('全部の車の時間', hrs(REP.poolHoursTotal) + ' 時間')) +
      '</div>';
    // ★箱の 高さを 保って 入れ替える★ 2026-10-23（入れ替えた 直後は 紙の 箱が 空＝ページが 短く なり、
    //   幅を 測る 所で 巻いた 位置が その 底へ 詰められた。webkit 390×664 で 1147→469・kami-maki-zurenai）
    var tamotsu = box.offsetHeight;
    if (tamotsu) box.style.minHeight = tamotsu + 'px';
    box.innerHTML = html;
    adjNuruZen();
    kamiMadoNuru();
    box.style.minHeight = '';
  }

  // ★幅が 変わったら 紙を 描き直す★（10-05 対立役：PC で 開いて 窓を 縮めると 紙の 右が 切れた）
  // ★描いた 時の 幅（kamiMadoNuru が 残す data-haba）と 比べる★ 2026-10-23
  //   前は「前の 幅＝0」から 数え、iPhone の 幅の 同じ resize（帯の 伸び縮み・板の 開け閉め）で 全員の 紙を
  //   作り直して 巻いた 位置が 飛んだ（tests/e2e/kami-maki-zurenai.spec.js）
  window.addEventListener('resize', function () {
    if (HONNIN || TAB !== 'slip' || !REP) return;
    var b = $('slips');
    var w = b ? b.clientWidth : 0;
    if (!w || String(w) === b.getAttribute('data-haba')) return;
    clearTimeout(window.__slipT);
    window.__slipT = setTimeout(renderSlips, 150);
  });
  // ★本人の 画面は 幅が 変わったら 縮め直す だけ★ 2026-10-31（見本 _onViewportChange → fitInvoice と 同じ 3つの 合図）
  //   絵（本物の PDF）は 幅で 変わらない＝作り直さない（前は HTML の 紙を 幅ごとに 組み直していた）
  function hnMiseKawatta() {
    if (HONNIN) hnMiseFit();
  }
  window.addEventListener('resize', hnMiseKawatta);
  window.addEventListener('orientationchange', hnMiseKawatta);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', hnMiseKawatta);
