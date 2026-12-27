  //   1行＝1人の 1つの 手当 か 控除。日付は ★今 見ている 払う回の 中★（その回の 明細に 載る）
  // ★★手当・控除の 知らせ★★ 2026-10-06（対立役）
  //   ①外した 人（明細に 出ない 人）の 手当・控除＝どの 明細にも 出ない（給料の 合計 REP.harai にも 入らない・2026-11-06 字を 直した）
  //   ②差引 支給が マイナスの 人（控除が 働いた 分より 多い）
  //   ★止めは しない★（止めるかは お金の 決め＝司さんに 訊く）。数えて 出すだけ
  function adjChui() {
    if (HONNIN || !REP) return '';
    var aru = {};
    (REP.employees || []).forEach(function (e) {
      aru[e.employee_id] = true;
    });
    var nokori = 0;
    var nokoriKen = 0; // ★行の 数でも 見る★（手当と 控除が 同じ 額で 打ち消すと 0円 に なり 知らせが 消えた）
    Object.keys(REP.days || {}).forEach(function (d) {
      ((REP.days[d] || {}).adj || []).forEach(function (a) {
        if (aru[a.employee_id]) return;
        nokori += a.kind === 'koujo' ? -a.yen : a.yen;
        nokoriKen += 1;
      });
    });
    var minus = (REP.employees || []).filter(function (e) {
      return e.totalPay < 0;
    });
    var t = '';
    if (nokoriKen) {
      t +=
        '<div>外した 人に 手当・控除が ' +
        nokoriKen +
        '件（差し引き ¥' +
        yen(nokori) +
        '）あります（どの 明細にも 出ません・給料の 合計にも 入れていません）。</div>';
    }
    if (minus.length) {
      t +=
        '<div>差引 支給が マイナスの 人：' +
        minus
          .map(function (e) {
            return esc(e.name) + ' ¥' + yen(e.totalPay);
          })
          .join('、') +
        '</div>';
    }
    return t ? '<div class="card adj-chui noprint">' + t + '</div>' : '';
  }

  function adjPanelOf(eid) {
    return document.querySelector('[data-adj-panel="' + String(eid).replace(/"/g, '') + '"]');
  }
