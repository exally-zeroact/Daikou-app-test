  // ★★その 期に 渡す 給料の 合計（#haraiCard）★★ 2026-11-06（司さん「切り替える度に その時に 渡す 給料の 合計」）
  //   額＝REP.harai（明細の 差引支給を 人ごとに 丸めて 全員 足した 額・js/payroll-daily.js haraiGoukei）
  //   ＝下の「みんなの給料」・月次集計の 回の 額と 同じ 数（ここで 足し直さない）。名前を 選んでも 全員の 合計。
  //   ★出さない★ 本人の 画面／読み込み中（REP は 前の 期の まま・対立役 止2）／読めなかった 物が 在る（控除の 抜けた 額・止1）／
  //              計算が 転んだ／計算 できない 人が 居る（kyuDameBun）／期が 無い／0人／額が 数で ない
  //   門は 明細の PDF（printAll）と 同じ 物に 揃える。
  function haraiKakusu() {
    var c = $('haraiCard');
    if (c) c.hidden = true;
  }
  function haraiNuru() {
    var c = $('haraiCard');
    if (!c) return;
    if (
      HONNIN ||
      LP_YOMICHU ||
      KEISAN_NG ||
      !PERIOD ||
      !REP ||
      !REP.employees ||
      !REP.employees.length ||
      DKSession.loadFailed(LOAD) ||
      kyuDameBun(CTX) ||
      !isFinite(REP.harai)
    ) {
      c.hidden = true;
      return;
    }
    // 期の 日付は すぐ 上の 月の 帯（#monthLabel）に 出ている
    $('haraiKi').textContent = '全員に渡す給料（' + REP.employees.length + '人）';
    $('haraiGaku').innerHTML = yen(REP.harai) + '<small> 円</small>';
    // ★差引支給が マイナスの 人が 居れば 一言★ 2026-11-06（作った後 対立役 注2）
    //   額は「みんなの給料」と 同じ（マイナスも 足す）＝額は 変えない（変えるなら お金の 決め＝司さんに 訊く）。字だけ 足す
    var minus = REP.employees.filter(function (e) {
      return PayrollDaily.haraiGaku(e.totalPay) < 0;
    }).length;
    $('haraiNote').textContent = minus ? '差引支給が マイナスの 人 ' + minus + '人を 含みます' : '';
    c.hidden = false;
  }
  // ★会社に残る分の 1行★ 2026-12-27（引く 額は − を 付ける・0 は そのまま）
  function nokoriGyou(na, ji, kei) {
    return (
      '<div class="nokori-gyou' +
      (kei ? ' kei' : '') +
      '"><span>' +
      na +
      '</span><b>' +
      ji +
      '</b></div>'
    );
  }
  function hikuYen(v) {
    var r = Math.round(v);
    return (r > 0 ? '− ' + yen(r) : yen(0 - r)) + ' 円';
  }
