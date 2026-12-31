  // ★★倉庫の 設定 → 画面の 欄★★
  //   tsuyoku＝触った 欄も 倉庫の 形に 戻す（保存・記録の 読み直しの 後だけ）
  //   ★触った 欄は 役割の 足し消し・タブ・日付の 変更で 黙って 戻さない★（対立役 2回目 直3）
  function shimeKataIreru(tsuyoku) {
    if (SHIME_SAWATTA && !tsuyoku) {
      kikanDashiwake();
      return;
    }
    var sh = SET && SET.period_shime;
    var mo = SET && SET.period_end_mode;
    // ★日付が 在る＝その 日に 効く 形を 出す★（何日から 2026-10-19・列の 形を 出すと 直した 後に 戻って 見える）
    var hiNoK = shimeNoHiKata(shimeHi());
    if (hiNoK) {
      if (hiNoK.kind === 'thirds') {
        sh = null;
        mo = 'thirds';
      } else {
        sh = hiNoK;
        mo = 'shime';
      }
    }
    SHIME_SAWATTA = false;
    shimeRanNiIreru(sh, mo);
    kikanDashiwake();
  }
  // ★締めの 形 → 払い方の 欄★（倉庫の 形を 出す 時と テンプレを 選んだ 時の 1か所・2026-10-24）
  //   sh＝{kind,hi,youbi,nazuke}（無い 時は mo で 月3回 か 選び直し）
  function shimeRanNiIreru(sh, mo) {
    $('pShimeHi').value = '';
    $('pNarabe').value = '';
    $('pYoubi').value = '0';
    $('pNazuke').value = '';
    if (sh && typeof sh === 'object') {
      if (sh.nazuke) $('pNazuke').value = sh.nazuke;
      var hi = Array.isArray(sh.hi) ? sh.hi : [];
      var j = hi.join(',');
      if (sh.kind === 'hi') $('pMode').value = 'hi';
      else if (sh.kind === 'shuu') {
        $('pMode').value = 'shuu';
        $('pYoubi').value = String(sh.youbi);
      } else if (sh.kind === 'tsuki' && j === '15,0') $('pMode').value = 'tsuki2';
      else if (sh.kind === 'tsuki' && j === '0') $('pMode').value = 'matsu';
      else if (sh.kind === 'tsuki' && hi.length === 1) {
        $('pMode').value = 'tsuki1';
        $('pShimeHi').value = String(hi[0]);
      } else if (sh.kind === 'tsuki') {
        $('pMode').value = 'narabe';
        $('pNarabe').value = hi
          .map(function (x) {
            return x === 0 ? '末' : String(x);
          })
          .join(',');
      } else $('pMode').value = '';
    } else if (!mo || mo === 'thirds') {
      $('pMode').value = 'thirds';
    } else {
      // ★昔の month_end／days は 今の 作りでは 読めない＝選び直して もらう★
      $('pMode').value = '';
    }
  }

  function renderSet() {
    var st = PayrollDaily.normSettings(SET, RAW.shimeRireki);
    kikanDashiwake();
    renderRoles();
    hokaKaku(st);

    $('poolMode').value = st.poolMode;
    $('resPool').value = Math.round(st.reservePoolRate * 1000) / 10;
    $('resOwner').value = Math.round(st.reserveOwnerRate * 1000) / 10;
    $('resFirst').checked = !!st.deductReserveBeforeRate;
    // ★既定は 載せる（true）★＝倉庫にまだ無い会社も 今までと同じ見た目
    $('showCarSales').checked = !(SET && SET.show_car_sales === false);
    shimeKataIreru(); // ★締めの 形★ 2026-10-07
    renderShimeRireki(); // ★締めの 何日から★ 2026-10-19

    var devs = ((CTX && CTX.devices) || []).slice();
    // ★消した 車は すぐ 出さない（記録の 在る 期は 出す）★ 2026-12-14（CarName.ikiteru の 1か所）
    var ds = (PERIOD && PERIOD.dates) || [];
    if (window.CarName && window.CarName.ikiteru && CTX && CTX.kesu && ds.length) {
      var aru = PayrollDaily.kirokuAru(CTX, ds);
      devs = devs.filter(function (d) {
        return window.CarName.ikiteru(d, CTX.kesu, ds[0], !!aru[d]);
      });
    }
    // ★今の 自分の 車が 名簿に 無くても 選び肢に 残す★ 2026-10-16 対立役
    //   （名前が 無く この 期に 走っていない 車だと「決めていない」に なり、保存で 黙って 空に なった＝
    //     売上の 分け方「自分の車を 除いた 全部」の 取り分が 変わる）
    if (st.ownerDeviceId && devs.indexOf(st.ownerDeviceId) < 0) devs.push(st.ownerDeviceId);
    $('ownerDev').innerHTML =
      '<option value="">（決めていない）</option>' +
      devs
        .map(function (d) {
          var lab = _carName(d); // ★UUIDは出さない (2026-08-05)★
          return (
            '<option value="' +
            esc(d) +
            '"' +
            (d === st.ownerDeviceId ? ' selected' : '') +
            '>' +
            esc(lab) +
            '</option>'
          );
        })
        .join('');
  }

  // ★役割の 表だけ 描き直す★ 2026-10-18（何日から・対立役 3回目 直2）
  //   日付・記録・値の 直しで renderSet を 呼ぶと、打っただけで 保存していない 積立・締め 等の 欄が SET の 値に 戻った
  function renderRoles() {
    var st = PayrollDaily.normSettings(SET, RAW.shimeRireki);
    var html = '';
    // data-l は★スマホで1行1枚にした時の見出し★（横スクロールさせない）
    //   ★欄には 選んだ 日に 効く 値★（何日から 10-18・対立役 止2＝列の 値を 出すと 直した 後に 戻って 見える）
    Object.keys(st.roles).forEach(function (r) {
      var v = yakuNoHiAtai(r, yakuHi(r)) || st.roles[r];
      var n = yakuRirekiNo(yakuMotoNo(r)).length;
      html +=
        '<tr><td data-l="役割"><input class="txt" data-role="' +
        esc(r) +
        '" data-f="name" value="' +
        esc(r) +
        '"></td>' +
        // ★日付は 値の 前★（値を 打ってから 日付を 変えると 前の 日付で 書かれる・対立役 直3）
        '<td data-l="何日から"><input type="date" class="hi-in" data-yh="' +
        esc(r) +
        '" value="' +
        esc(yakuHi(r)) +
        '"> <button class="btn ghost" type="button" data-yrk="' +
        esc(r) +
        '">記録 ' +
        (Array.isArray(RAW.yakuRireki) ? n : '?') +
        '</button>' +
        yakuHiNoChui(r) +
        '<span class="saved" data-yk-saved="' +
        esc(r) +
        '"></span></td>' +
        '<td data-l="歩合"><input class="hrs" data-role="' +
        esc(r) +
        '" data-f="rate" value="' +
        v.rate +
        '"></td>' +
        '<td data-l="最低保証"><span class="tani"><input class="yen" data-role="' +
        esc(r) +
        '" data-f="floor" value="' +
        v.floor +
        '"><i>円</i></span></td>' +
        '<td data-l="消す"><button class="btn ghost" type="button" data-role-del="' +
        esc(r) +
        '">消す</button></td></tr>';
      if (YAKU_RIREKI_HIRAKU[r]) html += yakuRirekiNoGyou(yakuMotoNo(r), st.roles[r]);
    });
    // ★決まりに 無い 役割の 記録（残った 記録）も 出して 消せる 様に★（対立役 2回目 止1）
    if (yakuKimariYomenai())
      html = SET_YONDA
        ? '<tr class="rireki-tr"><td colspan="5"><div class="rolewarn">' +
          '給料の 設定を 読めませんでした（開き直してください）。' +
          '</div></td></tr>'
        : '';
    else
      yakuNokoriNo(st).forEach(function (y) {
        html += yakuRirekiNoGyou(y, null);
      });
    $('roleBody').innerHTML = html;
    yakuRirekiNoBotan();
    Array.prototype.forEach.call(document.querySelectorAll('[data-role-del]'), function (b) {
      b.onclick = function () {
        var r = b.getAttribute('data-role-del');
        var st2 = PayrollDaily.normSettings(SET, RAW.shimeRireki);
        // ★最後の 1つは 消させない★（空に すると 既定の 役割に 黙って 戻る）2026-10-17
        if (Object.keys(st2.roles).length <= 1)
          return showErr('役割を 全部 消す 事は できません。1つは 残してください。');
        // ★その 役割の 人（辞めた 人も）が 居れば 消させない★（消すと その人の 給料が 計算できない）
        var hito = yakuNoHito(r);
        if (hito.length)
          return showErr(
            '「' +
              r +
              '」の 人が 居るので 消せません：' +
              hito.slice(0, 5).join('・') +
              (hito.length > 5 ? ' ほか ' + (hito.length - 5) + '人' : '') +
              '。先に「従業員」で その 人の 役割を 変えてください。'
          );
        // ★変えた 記録の 在る 役割は 消させない★（何日から 10-18＝同じ 名前を 足すと 古い 記録が 黙って 効く）
        if (!Array.isArray(RAW.yakuRireki))
          return showErr('役割の 変えた 記録を 読めていないので 消せません。開き直してください。');
        if (yakuRirekiNo(yakuMotoNo(r)).length)
          return showErr(
            '「' + r + '」には 変えた 記録が 在るので 消せません。先に「記録」で 消してください。'
          );
        delete st2.roles[r];
        delete YAKU_MOTO[r];
        stageRoles(st2.roles);
        renderSet();
      };
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-role]'), function (i) {
      i.onchange = function () {
        var st2 = PayrollDaily.normSettings(SET, RAW.shimeRireki);
        var old = i.getAttribute('data-role');
        var f = i.getAttribute('data-f');
        var cur = st2.roles[old] || { rate: 0, floor: 0 };
        if (f === 'name') {
          var nv = String(i.value || '').trim();
          if (!nv || nv === old) {
            i.value = old;
            return;
          }
          // ★在る 名前には 直させない★（その 役割の 決まりが 上書きされる）2026-10-17
          if (Object.prototype.hasOwnProperty.call(st2.roles, nv)) {
            i.value = old;
            return showErr('「' + nv + '」は もう 在る 役割です。同じ 名前には できません。');
          }
          // ★この 画面で 消した 名前には 保存の 前に 直させない★（倉庫には まだ 在る＝保存で「同じ 名前」と 断られる）
          if (
            YAKU_YOMI.indexOf(nv) >= 0 &&
            !Object.keys(YAKU_MOTO).some(function (ima) {
              return YAKU_MOTO[ima] === nv;
            })
          ) {
            i.value = old;
            return showErr(
              '「' +
                nv +
                '」は この 画面で 消した 名前です。一度 保存してから その 名前に 直してください。'
            );
          }
          // ★変えた 記録が 残っている 名前には 直させない★（その 記録が 黙って 効く・対立役 2回目 止1）
          if (
            (RAW.yakuRireki || []).some(function (x) {
              return x && x.yaku === nv;
            }) &&
            !Object.keys(YAKU_MOTO).some(function (ima) {
              return YAKU_MOTO[ima] === nv;
            })
          ) {
            i.value = old;
            return showErr(
              '「' +
                nv +
                '」には 変えた 記録が 在ります。開き直しても 同じ 時だけ、先に その 記録を 消してください。'
            );
          }
          if (Object.prototype.hasOwnProperty.call(YAKU_HI, old)) {
            YAKU_HI[nv] = YAKU_HI[old];
            delete YAKU_HI[old];
          }
          // 覚えた 日も 新しい 名前へ 付け替える（古い 名前の 覚えを 残さない・2026-10-25）
          var oboe = hiOboeHiku('yaku', old);
          hiOboeKaku('yaku', old, null);
          if (oboe !== null) hiOboeKaku('yaku', nv, oboe);
          delete st2.roles[old];
          st2.roles[nv] = cur;
          // ★日給・段階歩合も 新しい 名前へ 一緒に 移す★（前は 古い 名前の まま 残り、保存で 消えた）
          var px = hokaYomu();
          if (px && px.roles && px.roles[old]) {
            px = JSON.parse(JSON.stringify(px));
            px.roles[nv] = px.roles[old];
            delete px.roles[old];
          }
          if (px) {
            SET = SET || {};
            SET.pay_extra = px;
          }
          // 読み込んだ 時の 名前を 控える（保存の 時に 人の 役割も 倉庫で 一緒に 直す）
          var moto = Object.prototype.hasOwnProperty.call(YAKU_MOTO, old) ? YAKU_MOTO[old] : old;
          delete YAKU_MOTO[old];
          YAKU_MOTO[nv] = moto;
        } else {
          // ★日付が 在る＝その 日から の 記録を その場で 書く★（列は 変えない・何日から 10-18）
          if (hiHiGawariTomeru()) return;
          var yh = yakuHi(old);
          if (yh) return saveYakuRireki(old, f, i.value, yh);
          cur[f] = num(i.value);
          st2.roles[old] = cur;
          stageRoles(st2.roles);
          return renderRoles();
        }
        stageRoles(st2.roles);
        renderSet();
      };
    });
  }

  // ── 車の名前と並び (2026-08-05) ─────────────────
  //   司さん「売上1,2.3とかもここで並べ変えや名前を決めれるようにしたら楽」
  //   ★保存はその場★（役割の決まりと違い「保存」ボタンを押させない）
  function renderCars() {
    var devs = (CTX && CTX.devices) || [];
    var rows = (RAW && RAW.labels) || [];
    var byId = {};
    rows.forEach(function (l) {
      if (l && l.device_id) byId[l.device_id] = l;
    });
    var names = window.CarName ? window.CarName.nameMap(devs, rows) : {};
    var zen = window.CarName ? window.CarName.sortIds(devs, rows) : devs.slice();
    // ★消した 車★ 2026-12-04 K3+K5：上の 表は 印の 無い 車だけ・印の 在る 車は 畳んだ「消した車」へ（番号は 全部で 振る）
    var kmap = window.CarName && window.CarName.kesuMap ? window.CarName.kesuMap(RAW.kesu) : {};
    var sorted = zen.filter(function (d) {
      return !kmap[d];
    });
    var kesita = zen.filter(function (d) {
      return !!kmap[d];
    });
    Object.keys(kmap).forEach(function (d) {
      if (kesita.indexOf(d) < 0) kesita.push(d);
    });

    var html = sorted
      .map(function (d) {
        var cur = byId[d] || {};
        return (
          '<tr data-car-row="' +
          esc(d) +
          '"' +
          (d === NARABI_UGOITA ? ' class="car-ugoita"' : '') +
          '><td data-l="今の呼び方">' +
          // ★つまみ★ 2026-12-13 N5：長押しで 行を つかんで 上下へ（押す所 44px）
          '<button class="car-tsumami" type="button" aria-label="長押しで並べ替え" data-tsumami="' +
          esc(d) +
          '">≡</button><span class="car-na' +
          // 長い 名前は 欄に 入りきらない＝欄の 下に 全部の 字を 出す（css）
          (String(names[d] || '').length > 5 ? ' nagai' : '') +
          '">' +
          esc(names[d] || '車') +
          '</span>' +
          // ★持ち主の 車の 印★ 12-06 K4 残り：この 行の 印だけ 既定が 外れ（owner_in_slip）＝見分けが 付くように
          (d === ownerDev() ? '<div class="th-sub">持ち主の車</div>' : '') +
          '</td>' +
          '<td data-l="名前"><input class="txt" data-car="' +
          esc(d) +
          '" data-f="label" placeholder="' +
          esc(names[d] || '') +
          '" value="' +
          esc(cur.label || '') +
          '"></td>' +
          '<td data-l="並び"><input class="hrs" data-car="' +
          esc(d) +
          '" data-f="sort_order" inputmode="numeric" value="' +
          (cur.sort_order === null || cur.sort_order === undefined ? '' : cur.sort_order) +
          '"></td>' +
          // ★1台ずつ 明細に出す/出さない (2026-08-25)★ 決めていなければ出す（今までどおり）
          '<td data-l="明細に出す"><input type="checkbox" style="width:17px;height:17px" data-car="' +
          esc(d) +
          // ★つかさの 車は owner_in_slip★（既定 false・K4）
          '" data-f="' +
          (d === ownerDev() ? 'owner_in_slip' : 'show_in_slip') +
          '"' +
          // ★出す/出さないの判定は carShowsInSlip 1か所★
          //   ここで もう一度 決めると 設定の画面と 明細が 食い違う。
          (carShowsInSlip(d) ? ' checked' : '') +
          '></td>' +
          '<td data-l=""><button class="btn ghost" type="button" data-kuruma-kesu="' +
          esc(d) +
          '">消す</button></td></tr>'
        );
      })
      .join('');
    if (!sorted.length) {
      html = '<tr><td colspan="5" class="empty">まだ車がありません。</td></tr>';
    }
    $('carBody').innerHTML = html;
    kesitaKaku(kesita, names);

    // ★車タブの 中だけ 結ぶ★ K4（人の 箱も data-car を 持つ＝拾うと 車の 棚へ slip_cars を 送る）
    Array.prototype.forEach.call($('carBody').querySelectorAll('[data-car]'), function (i) {
      i.onchange = function () {
        var f = i.getAttribute('data-f');
        var v;
        if (i.type === 'checkbox') {
          // ★チェックは value ではなく checked★（value を読むと いつも "on" になる）
          v = i.checked;
        } else if (f === 'sort_order') {
          if (String(i.value).trim() === '') {
            saveCar(i.getAttribute('data-car'), f, null); // ★空欄なら今までどおり（その1台だけ）★
            return;
          }
          // ★n 番目へ 移して 見えている 車を 1..N に 振り直す★ 2026-12-13 N5（定め 1）
          narabiKaeru(sorted, kesita, sorted.indexOf(i.getAttribute('data-car')), num(i.value) - 1);
          return;
        } else {
          v = String(i.value).trim();
        }
        saveCar(i.getAttribute('data-car'), f, v);
      };
    });
    tsumamiMusubu(sorted, kesita);
    NARABI_UGOITA = null; // 色付けは 振り直した 直後の 1回だけ
  }

  // ── 並びの 振り直し 2026-12-13 N5（司さん 12-06「2 を 3 に変えると 3 が2つ」→ 振り直し＋長押しで並べ替え）
  //   定め＝C:/Users/zeroa/dk-n5-narabi-sadame_2026-12-13.md v2
  //   ・見えている 車を 1..N、消した 車を N+1..（今の 順のまま）＝全部の 車で 番号が 重ならない（S2）
  //   ・★全部を 1回の upsert★（配列・列は company_id,device_id,sort_order,updated_at だけ）＝
  //     返事だけ 届かなかった 時に 控えと 倉庫が ずれて 重なりが 黙って 戻らない（S1）
  var NARABI_MACHI = false; // 2度押し・保存中の 描き直しでも 止まる（定め 7）
  var NARABI_UGOITA = null; // 動かした 車（描き直しで 一瞬 色付け・定め 8）
  function narabiKaeru(sorted, kesita, from, to) {
    if (!COMPANY || NARABI_MACHI || !window.CarName || typeof window.CarName.moveTo !== 'function')
      return Promise.resolve(false);
    if (from < 0) return Promise.resolve(false);
    var ima = {};
    var gyouAru = {};
    (RAW.labels || []).forEach(function (l) {
      if (l && l.device_id) {
        ima[l.device_id] = l.sort_order;
        gyouAru[l.device_id] = true;
      }
    });
    // ★札の 行が 無い 車は 送らない★ 2026-12-13 N5 本番前 taiketsu 止め1
    //   行を 作ると payroll-daily が「知っている車」に 入れ、記録の 無い 月の 明細にも 空の 売上列が 出る（K3+K5 と 同じ 形）
    //   ＝動かす 車に 行が 無ければ 保存せず「先に名前を」・振り直しは 行の 在る 車だけで 1..M
    if (from < sorted.length && !gyouAru[sorted[from]]) {
      showErr('この車は先に名前を付けてから並べ替えてください');
      renderCars();
      return Promise.resolve(false);
    }
    var r = window.CarName.moveTo(sorted, from, to);
    var zenbu = r.order
      .concat(
        (kesita || []).filter(function (d) {
          return r.order.indexOf(d) < 0;
        })
      )
      .filter(function (d) {
        return gyouAru[d];
      });
    var kawaru = zenbu.some(function (d, k) {
      return ima[d] !== k + 1;
    });
    if (!kawaru) {
      renderCars(); // 打った 字を 今の 番号へ 戻す
      return Promise.resolve(true);
    }
    var now = new Date().toISOString();
    var body = zenbu.map(function (d, k) {
      return {
        company_id: COMPANY.company_id,
        device_id: d,
        sort_order: k + 1,
        updated_at: now,
      };
    });
    NARABI_MACHI = true;
    return matsu('nara', function () {
      return DKSession.rest(SESS, 'dk_device_labels?on_conflict=company_id,device_id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(body),
      })
        .then(
          function (res) {
            return !!(res && res.ok);
          },
          function () {
            return false;
          }
        )
        .then(function (ok) {
          if (!ok) return narabiYomiNaoshi();
          showErr('');
          body.forEach(function (b) {
            var hit = null;
            RAW.labels.forEach(function (l) {
              if (l && l.device_id === b.device_id) hit = l;
            });
            if (!hit) {
              hit = { company_id: b.company_id, device_id: b.device_id };
              RAW.labels.push(hit);
            }
            hit.sort_order = b.sort_order;
          });
          NARABI_MACHI = false;
          NARABI_UGOITA = r.order[Math.max(0, Math.min(r.order.length - 1, to))] || null;
          try {
            recalc();
            renderCars();
            flash('carSaved', '保存しました');
          } catch (e) {
            // eslint-disable-next-line no-console -- saveCar と 同じ 形
            if (window.console) console.warn('[narabiKaeru] 描き直し', e);
            showErr(
              '並びは保存しましたが、画面の計算で問題が出ました。画面を読み込み直してください。'
            );
          }
          return true;
        });
    });
  }
  // 失敗（書けていた 時も 在る）＝倉庫を 読み直して 控えを 合わせてから 描き直す（定め 4・6）
  function narabiYomiNaoshi() {
    var st = DKSession.newLoadState();
    return DKSession.softList(SESS, kaishaDake('dk_device_labels?select=*&limit=500'), st).then(
      function (rows) {
        NARABI_MACHI = false;
        var yometa = !DKSession.loadFailed(st);
        if (yometa) RAW.labels = rows || [];
        try {
          recalc();
          renderCars();
        } catch (e) {
          // eslint-disable-next-line no-console -- saveCar と 同じ 形
          if (window.console) console.warn('[narabiYomiNaoshi] 描き直し', e);
        }
        showErr(
          yometa
            ? '並びの保存を確かめられませんでした。今の並びを読み直しました。'
            : '並びの保存を確かめられませんでした。画面を読み込み直してください。'
        );
        return false;
      }
    );
  }

  // ★長押しで つかんで 引っ張る★（定め 2）：つまみを 約0.4秒 押すと つかむ・マウスも 同じ
  function tsumamiMusubu(sorted, kesita) {
    var body = $('carBody');
    if (!body) return;
    Array.prototype.forEach.call(body.querySelectorAll('[data-tsumami]'), function (b) {
      b.onpointerdown = function (ev) {
        if (NARABI_MACHI || (ev.button !== undefined && ev.button > 0)) return;
        var d = b.getAttribute('data-tsumami');
        var tr = b.closest('tr');
        var from = sorted.indexOf(d);
        if (!tr || from < 0) return;
        ev.preventDefault();
        var x0 = ev.clientX;
        var y0 = ev.clientY;
        var tsukanda = false;
        var pid = ev.pointerId;
        var tm = setTimeout(function () {
          tsukanda = true;
          tr.classList.add('car-tsukami');
        }, 400);
        try {
          b.setPointerCapture(pid);
        } catch (_) {
          /* 取れない 端末は 外の 動きを 拾わない だけ */
        }
        // ★画面の 端で 止めると 自動で 送る★ 12-13（車の 行は 縦長＝390幅で 1台 266px。
        //   3台目を 1番目へ 引くと 行き先が 画面の 外＝送らないと 届かない）
        var lastY = y0;
        var okuru = null;
        var oku = function (cy) {
          var rows = Array.prototype.slice.call(body.querySelectorAll('tr[data-car-row]'));
          var hoka = rows.filter(function (x) {
            return x !== tr;
          });
          var mae = null;
          for (var k = 0; k < hoka.length; k++) {
            var rc = hoka[k].getBoundingClientRect();
            if (cy < rc.top + rc.height / 2) {
              mae = hoka[k];
              break;
            }
          }
          if (mae) {
            if (tr.nextSibling !== mae) body.insertBefore(tr, mae);
          } else if (body.lastChild !== tr) {
            body.appendChild(tr);
          }
        };
        var hashi = function () {
          var hh = window.innerHeight || document.documentElement.clientHeight || 0;
          var dy = lastY < 56 ? -14 : lastY > hh - 56 ? 14 : 0;
          if (!dy) return;
          var mae = window.scrollY;
          window.scrollBy(0, dy);
          if (window.scrollY !== mae) oku(lastY);
        };
        var owari = function () {
          clearTimeout(tm);
          if (okuru) clearInterval(okuru);
          okuru = null;
          document.removeEventListener('pointermove', ugoku, true);
          document.removeEventListener('pointerup', hanasu, true);
          document.removeEventListener('pointercancel', yameru, true);
          tr.classList.remove('car-tsukami');
        };
        // ★動き・離すは 文書で 受ける★ 12-13（行を 入れ替えると つまみの 捕まえ（pointer capture）が
        //   外れ、つまみには もう 動きも 離すも 来ない＝並べ替えが 黙って 消えた・CI 実測）
        var ugoku = function (e) {
          if (e.pointerId !== pid) return;
          if (!tsukanda) {
            // つかむ 前に 大きく 動いた＝並べ替えでは ない
            if (Math.abs(e.clientX - x0) > 10 || Math.abs(e.clientY - y0) > 10) owari();
            return;
          }
          e.preventDefault();
          lastY = e.clientY;
          oku(lastY);
          if (!okuru) okuru = setInterval(hashi, 16);
        };
        var hanasu = function (e) {
          if (e.pointerId !== pid) return;
          var ita = tsukanda;
          owari();
          if (!ita) return;
          var to = Array.prototype.indexOf.call(body.querySelectorAll('tr[data-car-row]'), tr);
          if (to === from) {
            renderCars();
            return;
          }
          narabiKaeru(sorted, kesita, from, to);
        };
        var yameru = function (e) {
          if (e.pointerId !== pid) return;
          var ita = tsukanda;
          owari();
          if (ita) renderCars(); // 元の 並びへ
        };
        document.addEventListener('pointermove', ugoku, true);
        document.addEventListener('pointerup', hanasu, true);
        document.addEventListener('pointercancel', yameru, true);
      };
    });
  }

  // ★［消す］［戻す］★ 2026-12-04 K3+K5（倉庫の 関数 1本ずつ・返りの ok を 見る＝CarName.kesuYobu）
  var KESU_MACHI = false;
  // kyouJst は 上（何日から の 覚え）の 1つを 使う（12-04 ERRSTR で 二重を 外した・中身は 同じ）
  function kesitaKaku(kesita, names) {
    var box = document.getElementById('carKesita');
    if (!box) {
      var saved = $('carSaved');
      if (!saved || !saved.parentNode) return;
      box = document.createElement('div');
      box.id = 'carKesita';
      saved.parentNode.insertBefore(box, saved.nextSibling);
    }
    var h = '<span class="saved" id="carKesuJi" role="status"></span>';
    if (kesita.length) {
      h +=
        '<details class="car-kesita"><summary>消した車（' +
        kesita.length +
        '台）</summary>' +
        kesita
          .map(function (d) {
            var l = null;
            (RAW.labels || []).forEach(function (x) {
              if (x && x.device_id === d) l = x;
            });
            return (
              '<div class="car-kesita-gyou">' +
              esc(names[d] || (l && l.label) || '車') +
              ' <button class="btn ghost" type="button" data-kuruma-modosu="' +
              esc(d) +
              '">戻す</button></div>'
            );
          })
          .join('') +
        '</details>';
    }
    box.innerHTML = h;
    Array.prototype.forEach.call(
      document.querySelectorAll('[data-kuruma-kesu],[data-kuruma-modosu]'),
      function (b) {
        b.onclick = function () {
          var kesu = b.hasAttribute('data-kuruma-kesu');
          kurumaKesu(
            kesu ? 'kesu' : 'modosu',
            b.getAttribute(kesu ? 'data-kuruma-kesu' : 'data-kuruma-modosu')
          );
        };
      }
    );
  }
  function kurumaKesu(kind, deviceId) {
    if (!COMPANY || !deviceId || KESU_MACHI || !window.CarName || !window.CarName.kesuYobu) return;
    if (
      kind === 'kesu' &&
      !window.confirm(
        'この車を消します。この車のスマホは事務所へ送れなくなります（記録は消えません）'
      )
    )
      return;
    KESU_MACHI = true;
    var botan = document.querySelectorAll('[data-kuruma-kesu],[data-kuruma-modosu]');
    Array.prototype.forEach.call(botan, function (b) {
      b.disabled = true;
    });
    var cid = COMPANY.company_id;
    matsu('kesu', function () {
      return window.CarName.kesuYobu(
        function (path, body) {
          return DKSession.rest(SESS, path, { method: 'POST', body: body });
        },
        kind,
        cid,
        deviceId
      ).then(function (x) {
        KESU_MACHI = false;
        if (x.ok && COMPANY && COMPANY.company_id === cid) {
          // ★ok:true の 時だけ 一覧を 変える★
          RAW.kesu = (RAW.kesu || []).filter(function (k) {
            return k && k.device_id !== deviceId;
          });
          if (kind === 'kesu') RAW.kesu.push({ device_id: deviceId, deleted_on: kyouJst() });
          try {
            recalc();
            render();
          } catch (e) {
            // eslint-disable-next-line no-console -- 描き直しが 転んでも 字は 出す（倉庫は 変わった）
            if (window.console) console.warn('[kurumaKesu] 描き直し', e);
          }
          renderCars();
          empCarBoxesKaku();
        } else {
          Array.prototype.forEach.call(botan, function (b) {
            b.disabled = false;
          });
        }
        var el = document.getElementById('carKesuJi');
        if (el) el.textContent = x.ji;
      });
    });
  }

  function saveCar(deviceId, field, value) {
    if (!COMPANY) return Promise.resolve(false);
    var body = {
      company_id: COMPANY.company_id,
      device_id: deviceId,
      updated_at: new Date().toISOString(),
    };
    body[field] = value;
    // 返り値＝書けたか（true/false）。新しい 車を 足す 時は 書けてから その日の 行を 足す
    return matsu('car|' + deviceId + field, function () {
      return DKSession.rest(SESS, 'dk_device_labels?on_conflict=company_id,device_id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(body),
      })
        .then(function (r) {
          if (!r.ok) {
            saveErr('車の名前を保存できませんでした。', r);
            return false;
          }
          showErr('');
          // 手元の控えも合わせる（画面のあちこちで同じ名前になるように）
          var hit = null;
          RAW.labels.forEach(function (l) {
            if (l && l.device_id === deviceId) hit = l;
          });
          if (!hit) {
            hit = { company_id: COMPANY.company_id, device_id: deviceId };
            RAW.labels.push(hit);
          }
          hit[field] = value;
          // 名前は 書けた＝true を 返す。描き直しが 転んだら 黙らず 赤字で 知らせる（対立役：console だけだと
          //   給料の 計算が 古い まま 何も 出なかった）
          try {
            recalc();
            renderCars();
            // K4：明細に 出す 印を 変えたら 人の 箱も 車タブの 通りに 描き直す
            if (field === 'show_in_slip' || field === 'owner_in_slip') empCarBoxesKaku();
            flash('carSaved', '保存しました');
          } catch (e) {
            // eslint-disable-next-line no-console -- 2026-11-07 html から 出した 前からの 行（中身は 変えない・件2 で 直す）
            if (window.console) console.warn('[saveCar] 描き直し', e);
            showErr(
              '車の名前は保存しましたが、画面の計算で問題が出ました。画面を読み込み直してください。'
            );
          }
          return true;
        })
        .catch(function () {
          showErr('車の名前を保存できませんでした。');
          return false;
        });
    });
  }

