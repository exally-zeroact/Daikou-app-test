  // ★★払い方の 名前と 区切りの 言葉（ここ 1か所）★★ 2026-10-24（司さん「保存するボタンの下の説明書が変わらない。
  //   選択したものに関してリアルタイムで確認のための説明書として変わるようにしろ」「テンプレの上に今の給料設定は何日締めです」）
  //   kata は seiki を 通した 形（thirds／tsuki／shuu／hi）。返り＝{ na: 名前, bun: 確かめの 一文 }・読めない 形は null
  function haraiNa(kata) {
    if (!kata) return null;
    if (kata.kind === 'thirds') return '月3回（10日・20日・末日締め）';
    if (kata.kind === 'hi') return '毎日';
    if (kata.kind === 'shuu') return '週1回（' + YOUBI_NA[kata.youbi] + '曜締め）';
    if (kata.kind !== 'tsuki' || !Array.isArray(kata.hi) || !kata.hi.length) return null;
    return (
      '月' +
      kata.hi.length +
      '回（' +
      kata.hi
        .map(function (h) {
          return h === 0 ? '末日' : h + '日';
        })
        .join('・') +
      '締め）'
    );
  }
  // 選んだ 払い方の 名前と 期間（#pSetsumei の 確かめの 字）
  function haraiKikan(kata) {
    var na = haraiNa(kata);
    if (!na) return '';
    if (kata.kind === 'thirds') return na + '：1日〜10日／11日〜20日／21日〜末日';
    if (kata.kind === 'hi') return na + '：1日ごと';
    var nz = kata.nazuke === 'hajime' ? '（始まった日の月の分）' : '（締めた日の月の分）';
    if (kata.kind === 'shuu')
      return na + '：' + YOUBI_NA[(kata.youbi + 1) % 7] + '曜〜' + YOUBI_NA[kata.youbi] + '曜' + nz;
    var hi = kata.hi;
    var n = hi.length;
    var matsu = hi[n - 1] === 0; // 最後が 末日＝月を またがない
    var ku = hi.map(function (h, i) {
      var hajime =
        i > 0 ? hi[i - 1] + 1 + '日' : matsu ? '1日' : '前の月の' + (hi[n - 1] + 1) + '日';
      return hajime + '〜' + (h === 0 ? '末日' : h + '日');
    });
    return na + '：' + ku.join('／') + (matsu ? '' : nz);
  }
  function renderShimeRireki() {
    var l = Array.isArray(RAW.shimeRireki)
      ? RAW.shimeRireki.slice().sort(function (a, b) {
          return a.from_date < b.from_date ? -1 : a.from_date > b.from_date ? 1 : 0;
        })
      : null;
    if ($('pHi') && $('pHi').value !== shimeHi()) $('pHi').value = shimeHi();
    if ($('pRirekiBtn')) $('pRirekiBtn').textContent = '履歴 ' + (l ? l.length : '?');
    var hi = shimeHi();
    var chui = '';
    if (!l) chui = '給料の締め日の履歴を読めませんでした。開き直してください';
    else if (hi)
      chui = ''; // いつからかは すぐ 上の「何日から」の 欄
    else if (l.length) chui = String(l[0].from_date).slice(0, 10) + 'より前の分が変わります';
    // ★記録が 無い 時の 空＝今までの 全部の 月が 変わる★ 2026-10-24（前は 何も 出さず 黙って 全部の 月を 書き換えた・対立役 B／司さん「おけ」）
    else chui = '今までの全部の月が変わります';
    if ($('pHiChui')) $('pHiChui').textContent = chui;
    var box = $('pRireki');
    if (!box) return;
    box.style.display = SHIME_RIREKI_HIRAKU ? '' : 'none';
    if (!SHIME_RIREKI_HIRAKU) return;
    var h = '<div class="rireki-waku"><b>給料の締め日の変えた履歴</b>';
    if (!l) h += '<div class="rolewarn">履歴を読めませんでした。開き直してください</div>';
    else if (!l.length) h += '<div class="th-sub">まだ履歴はありません</div>';
    (l || []).forEach(function (x) {
      h +=
        '<div class="rireki-r"><input type="date" data-sk-hi="' +
        esc(x.rireki_id) +
        '" value="' +
        esc(String(x.from_date).slice(0, 10)) +
        '">から ' +
        esc(shimeNoNa(x.value)) +
        ' <button class="btn ghost" type="button" data-sk-del="' +
        esc(x.rireki_id) +
        '">消す</button></div>';
    });
    box.innerHTML = h + '</div>';
    Array.prototype.forEach.call(box.querySelectorAll('[data-sk-hi]'), function (i) {
      i.onchange = function () {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(i.value)) return showErr('日付を入れてください');
        var skId = i.getAttribute('data-sk-hi');
        var skHi = i.value;
        shimeAkiMonRows(function (rows) {
          return rows.map(function (x) {
            return x && x.rireki_id === skId ? Object.assign({}, x, { from_date: skHi }) : x;
          });
        })
          .then(function (aki) {
            if (aki) return { tome: aki };
            return rirekiKaku('dk_shime_rireki?rireki_id=eq.' + encodeURIComponent(skId), 'PATCH', {
              from_date: skHi,
            });
          })
          .then(function (x) {
            if (!x || !x.tome)
              return shimeRirekiOwari('日付を直せませんでした。', '日付を直しました')(x);
            // ★止めた＝倉庫の 日付に 戻して 訳を 出す★
            return shimeRirekiYomiNaoshi().then(function () {
              showErr(x.tome);
            });
          })
          .catch(function () {
            // 訳は 読み直し（loadPeriod が 字を 消す）の 後に 出す
            return shimeRirekiYomiNaoshi().then(function () {
              showErr('日付を直せませんでした。');
            });
          });
      };
    });
    Array.prototype.forEach.call(box.querySelectorAll('[data-sk-del]'), function (b) {
      b.onclick = function () {
        var skId = b.getAttribute('data-sk-del');
        shimeAkiMonRows(function (rows) {
          return rows.filter(function (x) {
            return !(x && x.rireki_id === skId);
          });
        })
          .then(function (aki) {
            if (aki) return { tome: aki };
            return rirekiKaku('dk_shime_rireki?rireki_id=eq.' + encodeURIComponent(skId), 'DELETE');
          })
          .then(function (x) {
            if (!x || !x.tome) return shimeRirekiOwari('消せませんでした。', '消しました')(x);
            return shimeRirekiYomiNaoshi().then(function () {
              showErr(x.tome);
            });
          })
          .catch(function () {
            // 訳は 読み直し（loadPeriod が 字を 消す）の 後に 出す
            return shimeRirekiYomiNaoshi().then(function () {
              showErr('消せませんでした。');
            });
          });
      };
    });
  }
  //   nokosu＝欄を 倉庫の 形に 戻さない（書けなかった 時＝選んだ 形を 残して もう一度 押せる・対立役 3回目 直1）
  function shimeRirekiYomiNaoshi(nokosu) {
    var y = { tried: 0, failed: 0 };
    return DKSession.softList(
      SESS,
      kaishaDake('dk_shime_rireki?select=*&order=from_date.asc&limit=100000'),
      y
    ).then(function (rows) {
      RAW.shimeRireki = y.failed > 0 ? null : rows || [];
      recalc();
      shimeKataIreru(!nokosu);
      renderShimeRireki();
      loadPeriod(); // 期が 変わる
      return RAW.shimeRireki;
    });
  }
  function shimeRirekiOwari(msg, flashMsg) {
    return function (x) {
      if (!x.ok) {
        // ★読み直し（loadPeriod が 字を 消す）の 後に 訳を 出す★（前は 訳が すぐ 消えた・2026-10-19）
        return shimeRirekiYomiNaoshi().then(function () {
          if (x && x.r && x.r.status === 409)
            showErr('同じ日の履歴がもうあります。そちらを直すか消してください');
          else if (x && x.zero) showErr(msg + '開き直してください');
          else saveErr(msg, x && x.r);
        });
      }
      showErr('');
      return shimeRirekiYomiNaoshi().then(function () {
        if (flashMsg) flash('setSaved', flashMsg);
      });
    };
  }
