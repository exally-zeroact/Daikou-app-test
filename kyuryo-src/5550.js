  // ★★自分の車の率を入れる箱★★ 2027-01-02（J2）
  //   「保存する」とは別＝押したその場で dk_jibun_ritsu_rireki に書く。「乗った車ごと」で自分の車が選ばれている時だけ出す。
  //   ★描き直すのはこの箱だけ★（renderSet を呼ぶと、打ちかけの母数・自分の車・積立が保存済みの値に戻る）
  var JIBUN_SAISHO = '2000-01-01'; // 最初の行の日＝いつもこの日
  var JIBUN_YOMENAI_JI = '読めませんでした。開き直してください';
  var JIBUN_KAWARU_JI = 'この日から後の給料が全部変わります';
  var JIBUN_KAKICHU = false; // 書きから計算し直しの終わりまで＝箱の釦を全部押せない
  var JIBUN_UCHI = { ritsu: '', hi: '', naosu: '', atai: '' }; // 打ちかけ（描き直しても残す）
  // 日付順の行／読めない・形が壊れている ⇒ null（計算と同じ判じ＝0件と扱わない）
  function jibunGyou() {
    try {
      var c = PayrollDaily.buildCtx({
        payrollSettings: { pool_mode: 'per_car' },
        rireki: RAW.rireki,
        yakuRireki: RAW.yakuRireki,
        jibunRitsu: RAW.jibunRitsu,
      });
      if (!Array.isArray(c.jibunRitsu)) return null;
    } catch (_) {
      return null;
    }
    return RAW.jibunRitsu.slice().sort(function (a, b) {
      return a.from_date < b.from_date ? -1 : a.from_date > b.from_date ? 1 : 0;
    });
  }
  // 欄の％ → 倉庫の数（÷100・小数4桁）。空・字・0〜100の外・小数3桁以上は null（書かない）
  function jibunAtai(v) {
    var n = yakuRirekiAtai(v);
    if (n === null || n > 100 || !/^(\d+\.?\d{0,2}|\.\d{1,2})$/.test(String(v).trim())) return null;
    return Math.round(n * 100) / 10000;
  }
  function jibunPct(v) {
    return String(Math.round(Number(v) * 10000) / 100);
  }
  function renderJibun() {
    var box = $('jibunHako');
    if (!box) return;
    var dasu = $('poolMode').value === 'per_car' && !!$('ownerDev').value;
    box.style.display = dasu ? '' : 'none';
    if (!dasu) {
      box.innerHTML = '';
      return;
    }
    var tome = JIBUN_KAKICHU ? ' disabled' : '';
    var ran = function (na, atai) {
      return (
        '<span class="tani"><input class="hrs" inputmode="decimal" aria-label="率" ' +
        na +
        ' value="' +
        esc(atai) +
        '"' +
        tome +
        '><i>％</i></span>'
      );
    };
    var botan = function (na, ji) {
      return '<button class="btn ghost" type="button" ' + na + tome + '>' + esc(ji) + '</button>';
    };
    var l = jibunGyou();
    var h = '<div class="rireki-waku"><b>自分の車の率</b>';
    if (!l) h += '<div class="rolewarn">' + JIBUN_YOMENAI_JI + '</div>';
    (l || []).forEach(function (x, i) {
      var id = esc(x.rireki_id);
      var naosu = JIBUN_UCHI.naosu === String(x.rireki_id);
      h +=
        '<div class="rireki-r"><span>' +
        (i ? esc(String(x.from_date).slice(0, 10)) + ' から' : '最初から') +
        (naosu ? '' : ' ' + jibunPct(x.value) + '％') +
        '</span>' +
        (naosu
          ? ran('data-jr-v', JIBUN_UCHI.atai) + botan('data-jr-kaku="' + id + '"', '入れる')
          : '') +
        botan('data-jr-naosu="' + id + '" aria-expanded="' + naosu + '"', '直す') +
        // ★最初の行は消せない★
        (i && !naosu ? botan('data-jr-kesu="' + id + '"', '消す') : '') +
        '</div>';
    });
    h +=
      '<div class="rireki-r"><label>率 ' +
      ran('data-jr-ritsu', JIBUN_UCHI.ritsu) +
      '</label>' +
      // 0行の時は日を出さない（最初の行＝2000-01-01 で足す）
      (l && !l.length
        ? ''
        : '<label>いつから <input type="date" class="hi-in" data-jr-hi value="' +
          esc(JIBUN_UCHI.hi) +
          '"' +
          tome +
          '></label>') +
      botan('data-jr-tasu', '入れる') +
      '</div>';
    box.innerHTML = h + '</div>';
    jibunNoBotan(box);
  }
  function jibunNoBotan(box) {
    var q = function (sel, fn) {
      Array.prototype.forEach.call(box.querySelectorAll(sel), fn);
    };
    var uchi = function (sel, kagi) {
      q(sel, function (i) {
        i.oninput = i.onchange = function () {
          JIBUN_UCHI[kagi] = i.value;
        };
      });
    };
    uchi('[data-jr-v]', 'atai');
    uchi('[data-jr-ritsu]', 'ritsu');
    uchi('[data-jr-hi]', 'hi');
    q('[data-jr-naosu]', function (b) {
      b.onclick = function () {
        jibunNaosuHiraku(b.getAttribute('data-jr-naosu'));
      };
    });
    q('[data-jr-kaku]', function (b) {
      b.onclick = function () {
        return jibunNaosu(b.getAttribute('data-jr-kaku'));
      };
    });
    q('[data-jr-kesu]', function (b) {
      b.onclick = function () {
        return jibunKesu(b.getAttribute('data-jr-kesu'));
      };
    });
    q('[data-jr-tasu]', function (b) {
      b.onclick = jibunTasu;
    });
  }
  // 書く口は全部 先にこれを見る。行の並びを返す／null＝断った（字は出した）
  function jibunKakeru() {
    if (!COMPANY || JIBUN_KAKICHU) return null;
    if (yakuKimariYomenai()) {
      showErr('給料の 設定を 読めませんでした（開き直してください）。');
      return null;
    }
    var l = jibunGyou();
    if (!l) showErr(JIBUN_YOMENAI_JI);
    return l;
  }
  function jibunAtaiKaDame(v) {
    var a = jibunAtai(v);
    if (a === null) showErr('率を 0〜100 で入れてください');
    return a;
  }
  function jibunHiku(l, id) {
    return l.filter(function (x) {
      return String(x.rireki_id) === id;
    })[0];
  }
  function jibunTasu() {
    var l = jibunKakeru();
    if (!l) return;
    var atai = jibunAtaiKaDame(JIBUN_UCHI.ritsu);
    if (atai === null) return;
    var hi = l.length ? JIBUN_UCHI.hi : JIBUN_SAISHO;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(hi)) return showErr('日付を入れてください');
    if (l.length && hi <= JIBUN_SAISHO)
      return showErr(JIBUN_SAISHO + ' より後の日付を入れてください');
    // ★足すだけ★（同じ日が在れば倉庫の unique が断る＝ほかの画面が入れた率を上書きしない）
    return jibunKaku(
      'dk_jibun_ritsu_rireki',
      'POST',
      { company_id: COMPANY.company_id, from_date: hi, value: atai },
      '率を入れられませんでした。',
      function () {
        JIBUN_UCHI.ritsu = '';
        JIBUN_UCHI.hi = '';
      }
    );
  }
  function jibunNaosuHiraku(id) {
    var l = jibunKakeru();
    var x = l && jibunHiku(l, id);
    if (!x) return;
    var toji = JIBUN_UCHI.naosu === id; // もう1度押すと閉じる
    JIBUN_UCHI.naosu = toji ? '' : id;
    JIBUN_UCHI.atai = toji ? '' : jibunPct(x.value);
    renderJibun();
  }
  function jibunNaosu(id) {
    if (!jibunKakeru()) return;
    var atai = jibunAtaiKaDame(JIBUN_UCHI.atai);
    if (atai === null || !window.confirm(JIBUN_KAWARU_JI)) return;
    return jibunKaku(
      'dk_jibun_ritsu_rireki?rireki_id=eq.' + encodeURIComponent(id),
      'PATCH',
      { value: atai },
      '率を直せませんでした。',
      function () {
        JIBUN_UCHI.naosu = '';
        JIBUN_UCHI.atai = '';
      }
    );
  }
  function jibunKesu(id) {
    var l = jibunKakeru();
    var x = l && jibunHiku(l, id);
    if (!x || x === l[0]) return;
    if (
      !window.confirm(
        String(x.from_date).slice(0, 10) +
          ' から ' +
          jibunPct(x.value) +
          '％ を消します。' +
          JIBUN_KAWARU_JI
      )
    )
      return;
    return jibunKaku(
      'dk_jibun_ritsu_rireki?rireki_id=eq.' + encodeURIComponent(id),
      'DELETE',
      undefined,
      '率を消せませんでした。',
      function () {}
    );
  }
  function jibunErr(msg, x) {
    if (x.fumei) return showErr('保存できたか分かりません。自分の車の率を確かめてください');
    if (x.r && x.r.status === 409) return showErr('同じ日の率が在ります');
    if (x.zero) return showErr(msg + '（書けた行がありません。開き直してください）');
    return saveErr(msg, x.r);
  }
  // 書く → 赤い字を消す → 率を読み直す → 計算し直す → 失敗の訳を最後に出す（成功・失敗・不明のどれでも同じ道）
  //   全部 matsu の中＝終わるまで明細・紙が止まる。返事が来ない間は止めたまま
  function jibunKaku(path, method, body, msg, dekita) {
    JIBUN_KAKICHU = true;
    renderJibun();
    return matsu('jr', function () {
      return rirekiKaku(path, method, body)
        .catch(function () {
          return { ok: false, fumei: true }; // 通信が切れた＝書けたか分からない
        })
        .then(function (x) {
          showErr('');
          return jibunRitsuYomu().then(function () {
            recalc();
            if (x.ok) dekita();
            else jibunErr(msg, x);
          });
        })
        .catch(function (e) {
          // 計算が転んだ＝古い額の明細を残さない
          // eslint-disable-next-line no-console -- 2027-01-02 訳を追える様に
          if (window.console) console.warn('[自分の車の率]', e);
          KEISAN_NG = true;
          showErr(KEISAN_NG_JI);
        })
        .then(function () {
          JIBUN_KAKICHU = false;
          renderJibun();
        });
    });
  }
  // 「保存する」で「乗った車ごと」にする時、率が無ければ断る訳（''＝保存してよい）
  function jibunHozonDame() {
    if ($('poolMode').value !== 'per_car' || !$('ownerDev').value) return '';
    var l = jibunGyou();
    return !l ? JIBUN_YOMENAI_JI : l.length ? '' : '先に自分の車の率を入れてください';
  }
  $('poolMode').onchange = renderJibun;
  $('ownerDev').onchange = renderJibun;

