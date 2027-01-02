  // ★★打ちかけの 1件＝1つの 番号★★ 2027-01-01 J10t（「足す」の 2度押し・返事が 切れた 後の 押し直しで 2行 入った）
  //   番号（adj_id）は 画面が 先に 決め、同じ 番号は ★同じ 中身でしか 送らない★＝何度 届いても 倉庫は 1行。
  //   人と 期ごとに 持つ（別の 月に 打った 字は 出ない）。読み直し・月替えでは 消さない・頁を 読み直すと 消える。
  //   okuri＝送って 返事を 待っている／fumei＝入ったか 分からない 返事が 1度 在った（中身を 変えさせない）
  var ADJ_KAKI = {};
  function adjKikan() {
    return PERIOD ? '|' + PERIOD.start + '|' + PERIOD.end : '';
  }
  function adjKagi(eid) {
    return PERIOD ? String(eid) + adjKikan() : '';
  }
  function adjBan() {
    var c = window.crypto;
    if (c.randomUUID) return c.randomUUID();
    var b = c.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 15) | 64;
    b[8] = (b[8] & 63) | 128;
    var h = Array.prototype.map
      .call(b, function (x) {
        return (x + 256).toString(16).slice(1);
      })
      .join('');
    return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join('-');
  }
  function adjAtarashii() {
    return {
      date: PERIOD.start,
      kind: 'teate',
      label: '',
      yen: '',
      aki: false,
      adjId: adjBan(),
      body: null,
      okuri: false,
      fumei: false,
    };
  }
  function adjUtsusu(a, p) {
    if (a.okuri || a.fumei) return;
    ['date', 'kind', 'label', 'yen'].forEach(function (k) {
      var el = p.querySelector('[data-adj-f="' + k + '"]');
      if (el) a[k] = el.value;
    });
  }
  // ★一覧に その 番号の 行が 在る＝入っていた★（送っている 間でも 打ちかけを 捨てる＝行と 打ちかけを 同時に 出さない）
  function adjHaitta(kagi) {
    var a = ADJ_KAKI[kagi];
    if (!a) return;
    var aru = (RAW.adjustments || []).some(function (r) {
      return String(r.adj_id) === a.adjId;
    });
    if (aru) delete ADJ_KAKI[kagi];
  }
  // 人を 描いた 後に 呼ぶ：打ちかけの 在る 人の 引き出しを 開き直す
  function adjNuruZen() {
    if (!PERIOD) return;
    var kikan = adjKikan();
    Object.keys(ADJ_KAKI).forEach(function (kagi) {
      if (kagi.slice(-kikan.length) !== kikan) return;
      adjHaitta(kagi);
      var a = ADJ_KAKI[kagi];
      if (a) a.aki = !!(a.label || a.yen);
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-adj-panel]'), function (p) {
      var eid = p.getAttribute('data-adj-panel');
      var a = ADJ_KAKI[adjKagi(eid)];
      if (a && a.aki) adjNuru(eid);
    });
  }
  function adjHiraku(eid) {
    var kagi = adjKagi(eid);
    if (!kagi || !adjPanelOf(eid)) return;
    adjHaitta(kagi);
    var a = ADJ_KAKI[kagi] || (ADJ_KAKI[kagi] = adjAtarashii());
    a.aki = !a.aki;
    adjNuru(eid);
  }
  // 引き出しを 今の 打ちかけの 通りに 描く（開け閉めは しない＝aki が 決める）
  function adjNuru(eid) {
    var kagi = adjKagi(eid);
    adjHaitta(kagi);
    var p = adjPanelOf(eid);
    if (!p) return;
    var a = ADJ_KAKI[kagi];
    if (!a || !a.aki) {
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
          '　<span class="adj-gaku">' +
          yen(a.yen) +
          ' 円</span>' +
          (a.adj_id
            ? ' <button class="xbtn" data-adj-del="' +
              esc(a.adj_id) +
              '" aria-label="消す">✕</button>'
            : '') +
          '</div>'
        );
      })
      .join('');
    var tojiru = a.okuri || a.fumei ? ' disabled' : '';
    p.innerHTML =
      (rows || '<div class="adj-nashi">まだありません</div>') +
      '<div class="adj-form">' +
      '<input type="date" data-adj-f="date" value="' +
      esc(a.date) +
      '" min="' +
      esc(PERIOD.start) +
      '" max="' +
      esc(PERIOD.end) +
      '"' +
      tojiru +
      '>' +
      '<select data-adj-f="kind"' +
      tojiru +
      '><option value="teate">手当を足す</option><option value="koujo"' +
      (a.kind === 'koujo' ? ' selected' : '') +
      '>控除を足す</option></select>' +
      '<input type="text" data-adj-f="label" placeholder="名前（ガソリン代など）" value="' +
      esc(a.label) +
      '"' +
      tojiru +
      '>' +
      '<input type="number" inputmode="numeric" min="1" data-adj-f="yen" placeholder="円" value="' +
      esc(a.yen) +
      '"' +
      tojiru +
      '>' +
      '<button class="btn" data-adj-add="' +
      esc(eid) +
      '"' +
      (a.okuri ? ' disabled' : '') +
      '>足す</button></div>' +
      (a.fumei && !a.okuri
        ? '<div class="adj-msg" data-adj-fumei>保存できたか分かりません。もう一度「足す」を押してください（2回分にはなりません）</div>'
        : '') +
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
    var kagi = adjKagi(eid);
    if (!kagi) return;
    var a = ADJ_KAKI[kagi] || (ADJ_KAKI[kagi] = adjAtarashii());
    if (a.okuri) return;
    adjUtsusu(a, p);
    var en = Math.round(num(a.yen));
    var msg = p.querySelector('[data-adj-msg]');
    if (!a.date || a.date < PERIOD.start || a.date > PERIOD.end) {
      if (msg) msg.textContent = PERIOD.rangeLabel + 'の日付を入れてください';
      return;
    }
    if (!(en > 0)) {
      if (msg) msg.textContent = '金額を入れてください';
      return;
    }
    // ★分からない 返事の 後は 前と 全く 同じ 中身で 送る★
    if (!a.fumei)
      a.body = {
        adj_id: a.adjId,
        company_id: COMPANY.company_id,
        employee_id: eid,
        work_date: a.date,
        kind: a.kind === 'koujo' ? 'koujo' : 'teate',
        label: a.label || '',
        yen: en,
      };
    a.aki = true;
    a.okuri = true;
    adjNuru(eid);
    var DAME = '手当・控除を保存できませんでした。';
    // 返事は ★送った 時の 打ちかけ★ だけを 動かす（一覧に 出て 捨てた 後・新しい 打ちかけには 触らない）
    var nuru = function () {
      if (adjKagi(eid) === kagi) adjNuru(eid);
    };
    var shippai = function (r) {
      if (ADJ_KAKI[kagi] !== a) return;
      a.okuri = false;
      if (!a.fumei && r && r.status >= 400 && r.status < 500) a.adjId = adjBan();
      else a.fumei = true;
      if (r) saveErr(DAME, r);
      else showErr(DAME);
      nuru();
    };
    upsert('dk_pay_adjustments', 'adj_id', a.body).then(
      function (r) {
        if (!r.ok) return shippai(r);
        if (ADJ_KAKI[kagi] === a) {
          delete ADJ_KAKI[kagi];
          nuru();
          showErr('');
        }
        loadPeriod();
      },
      function () {
        shippai(null);
      }
    );
  }
  function adjKesu(id) {
    if (keisanNgNara()) return;
    if (yomeTome()) return showErr(yomeTome());
    DKSession.rest(SESS, 'dk_pay_adjustments?adj_id=eq.' + encodeURIComponent(id), {
      method: 'DELETE',
    })
      .then(function (r) {
        if (!r.ok) return saveErr('手当・控除を消せませんでした。', r);
        showErr('');
        loadPeriod();
      })
      .catch(function () {
        showErr('手当・控除を消せませんでした。');
      });
  }

