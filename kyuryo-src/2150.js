  // ★★読めて いない 時の 訳★★ 2026-12-27 J100（空＝読めた）
  //   読み込み中＝REP は 前の 期の まま／読めない＝抜けた 計算。どちらも 額・人数・「ありません」を 出すと 嘘に なる
  function yomeTome() {
    if (LP_YOMICHU) return '読み込み中…';
    if (DKSession.loadFailed(LOAD))
      return '読めない 記録が あるので 出せません。上の「もう一度読む」を 押してください。';
    return '';
  }
  function adjHiraku(eid) {
    var p = adjPanelOf(eid);
    if (!p) return;
    if (p.style.display !== 'none') {
      p.style.display = 'none';
      return;
    }
    // ★読めて いない 時は「まだ ありません」も 前の 期の 行も 出さない★ 2026-12-27 J100（入れ直して 二重に 引いた）
    var tome = yomeTome();
    if (tome) {
      p.innerHTML = '<div class="adj-nashi">' + esc(tome) + '</div>';
      p.style.display = '';
      return;
    }
    var e = ((REP && REP.employees) || []).filter(function (x) {
      return String(x.employee_id) === String(eid);
    })[0];
    var rows = ((e && e.adj) || [])
      .map(function (a) {
        return (
          '<div class="adj-gyou">' +
          esc(String(a.date).slice(5).replace('-', '/')) +
          '　' +
          (a.kind === 'koujo' ? '控除' : '手当') +
          '　' +
          esc(a.label || '') +
          '　¥' +
          yen(a.yen) +
          (a.adj_id
            ? ' <button class="xbtn" data-adj-del="' +
              esc(a.adj_id) +
              '" aria-label="消す">✕</button>'
            : '') +
          '</div>'
        );
      })
      .join('');
    p.innerHTML =
      (rows || '<div class="adj-nashi">まだ ありません。</div>') +
      '<div class="adj-form">' +
      '<input type="date" data-adj-f="date" value="' +
      esc(PERIOD.start) +
      '" min="' +
      esc(PERIOD.start) +
      '" max="' +
      esc(PERIOD.end) +
      '">' +
      '<select data-adj-f="kind"><option value="teate">手当（足す）</option><option value="koujo">控除（引く）</option></select>' +
      '<input type="text" data-adj-f="label" placeholder="名前（ガソリン代・前借り など）">' +
      '<input type="number" inputmode="numeric" min="1" data-adj-f="yen" placeholder="円">' +
      '<button class="btn" data-adj-add="' +
      esc(eid) +
      '">足す</button></div>' +
      '<div class="adj-msg" data-adj-msg></div>';
    p.style.display = '';
  }
  function adjTasu(eid) {
    var p = adjPanelOf(eid);
    if (!p || !COMPANY) return;
    if (keisanNgNara()) return;
    if (yomeTome()) {
      var tm = p.querySelector('[data-adj-msg]');
      if (tm) tm.textContent = yomeTome();
      return;
    }
    var v = function (k) {
      var el = p.querySelector('[data-adj-f="' + k + '"]');
      return el ? el.value : '';
    };
    var hi = v('date');
    var en = Math.round(num(v('yen')));
    var msg = p.querySelector('[data-adj-msg]');
    if (!hi || hi < PERIOD.start || hi > PERIOD.end) {
      if (msg) msg.textContent = '日付は ' + PERIOD.rangeLabel + ' の 中に してください。';
      return;
    }
    if (!(en > 0)) {
      if (msg) msg.textContent = '円を 入れてください。';
      return;
    }
    DKSession.rest(SESS, 'dk_pay_adjustments', {
      method: 'POST',
      body: JSON.stringify({
        company_id: COMPANY.company_id,
        employee_id: eid,
        work_date: hi,
        kind: v('kind') === 'koujo' ? 'koujo' : 'teate',
        label: v('label') || '',
        yen: en,
      }),
    })
      .then(function (r) {
        if (!r.ok) return saveErr('手当・控除を 保存できませんでした。', r);
        showErr('');
        loadPeriod();
      })
      .catch(function () {
        showErr('手当・控除を 保存できませんでした。');
      });
  }
  function adjKesu(id) {
    if (keisanNgNara()) return;
    if (yomeTome()) return showErr(yomeTome());
    DKSession.rest(SESS, 'dk_pay_adjustments?adj_id=eq.' + encodeURIComponent(id), {
      method: 'DELETE',
    })
      .then(function (r) {
        if (!r.ok) return saveErr('手当・控除を 消せませんでした。', r);
        showErr('');
        loadPeriod();
      })
      .catch(function () {
        showErr('手当・控除を 消せませんでした。');
      });
  }

