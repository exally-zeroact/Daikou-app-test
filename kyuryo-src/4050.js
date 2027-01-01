  // ★★作っている 間に 別の 人・別の 期へ 替えたら 前の 人の PDF を 開かない★★ 2026-12-27 J10p
  //   前は PC・Android で A の 紙を 押す → B へ 替える ⇒ B の 画面で A の 明細が 開いた（ファイルの 名前に 人の 名前が 無い）
  //   PdfOkuru の 番号は 使わない（幅の 変わり・タブの 行き来の 描き直しでも 動く＝正しい PDF まで 捨てる）
  //   ★全員の 一覧で A → B と 続けて 押すのは 正しい 使い方★＝両方 開く。捨てるのは 同じ 人の 2度押しの 前の 分だけ
  //   字の 持ち主：#msg＝一番 新しい 押し／#err＝空か この 道が 出した 字の 時だけ 書く・消す（他の 止めの 訳を 潰さない）
  var PA_NO = 0;
  var PA_HITO = {};
  var PA_ERR = '';
  function kawariMihari(boxes, ki, hito, ji) {
    var no = ++PA_NO;
    var dare = boxes
      .map(function (b) {
        return String(b.employee_id);
      })
      .join(',');
    PA_HITO[dare] = no;
    var errJi = function () {
      return ($('err') && $('err').textContent) || '';
    };
    if (PA_ERR && errJi() === PA_ERR) showErr('');
    PA_ERR = '';
    showMsg(ji);
    function kawari() {
      if (PA_HITO[dare] !== no) return 'nido';
      var onaji = HITO === hito || (boxes.length === 1 && HITO === dare);
      return !onaji || gamenKawatta(boxes, ki) ? 'kawatta' : '';
    }
    // 自分の 字だけ 消す（新しい 期の「読み込み中…」・後から 押した 人の 字は 消さない）
    function jiKesu() {
      if (no === PA_NO && $('msg') && $('msg').textContent === ji) showMsg('');
    }
    return {
      // 真＝止めた
      tome: function () {
        var k = kawari();
        if (k) jiKesu();
        if (k === 'kawatta' && (!errJi() || errJi() === PA_ERR)) {
          showErr(KAWATTA_JI);
          PA_ERR = errJi();
        }
        return !!k;
      },
      // 渡す 直前（_dasuMachi）
      mae: function () {
        if (kawari()) throw new Error('kawatta');
      },
      // 渡した 後の 字
      ato: function (bun) {
        if (no === PA_NO && !kawari()) showMsg(bun);
        else jiKesu();
      },
      // 止めの 訳を 出す 所を 包む（後から 押した 人の「作っています」は 残す）
      wake: function (f) {
        var m = $('msg') ? $('msg').textContent : '';
        var r = f();
        if (r !== false) {
          PA_ERR = errJi();
          if (no !== PA_NO) showMsg(m);
        }
        return r;
      },
    };
  }
  // ★PDF の 道具が 読めず 印刷の 保険へ 落ちる 時も はみ出す 人が 居れば 止める★（対立役 10-07 4回目：
  //   門を 道具の 後へ 移したら 道具が 読めない 時に 門を 通らず 切れた 明細が 印刷に 出た）
  // ★手当・控除が 紙に 入りきらない 人が 居れば 作らない★ 2026-10-07（差引支給が 紙の 外に 出る）
  //   ★PDF の 字体を 読んだ 後で 測る★（前は 控えの 字体で 測り「入るのに 止める」事が あった・対立役 B）
  //   止める 時は 投げない（投げると 印刷の 保険へ 落ちる）＝文を 出して 抜ける
  // owari＝終わりの 合図（途中で 抜けた・転んだ・時間切れ・渡す 直前。共有の 画面は 返らない 事が 在る＝渡した 後は 待たない）
  function printAll(dake, owari) {
    var hanasu = typeof owari === 'function' ? owari : function () {};
    var p = null;
    try {
      p = printAllNaka(dake, hanasu);
    } finally {
      if (!p) hanasu();
    }
    if (p) p.then(hanasu, hanasu);
  }
  function printAllNaka(dake, hanasu) {
    if (yomikomichuTomeru()) return;
    var kiAll = PERIOD;
    var hitoAll = HITO;
    if ((!dake || !dake.length) && HITO) dake = [HITO]; // ★名前で 選んだ人だけ（10-03）★
    // ★数えるのは 人の数★（画面の枚数ではない＝紙は人ごとに組む）
    var zenin = REP && REP.employees ? REP.employees : [];
    var boxes =
      dake && dake.length
        ? zenin.filter(function (e) {
            return dake.indexOf(String(e.employee_id)) >= 0;
          })
        : zenin;
    // 売上の 直しが 読めない 業務が 在れば 明細の PDF を 作らない（画面の 明細と 同じ 門）2026-10-14
    if (kyuDameBun(CTX)) return showErr(kyuDameBun(CTX));
    // ★「選んだ人」で 呼ばれたのに 選びが 空＝★全員には しない★（10-03 対立役：前は 全員ぶん 出た）
    if (Array.isArray(dake) && !dake.length) {
      showErr('選んだ人が いません。明細の チェックで 選んでください。');
      return;
    }
    if (!boxes.length) {
      showErr(dake && dake.length ? '選んだ人の 明細が ありません。' : '明細がありません。');
      return;
    }
    // ★★読めなかった 物が 在る 時は 明細の PDF を 作らない★★ 2026-10-07（対立役：手当・控除が 読めないと
    //   控除の 無い 明細が 出た＝司さん「計算できなければ 止めて 警告」）
    if (DKSession.loadFailed(LOAD)) {
      yomiNaoshiObi(); // ★帯を 出す★（押す 所が 無い 文で 止めない・対立役 10-07）
      showErr(
        '読めなかった 物が あるので 明細の PDF は 作りません。上の「もう一度読む」を 押してください。'
      );
      return;
    }
    var ym = String(YM.year) + '-' + String(YM.month).padStart(2, '0');
    var tsukuruJi = 'PDFを作っています…（' + boxes.length + '人ぶん）';
    var mi = kawariMihari(boxes, kiAll, hitoAll, tsukuruJi);
    var dougu = false;
    var shippai = function (err) {
      if (mi.tome()) return; // 印刷へも 落とさない（替えた 後の 人の 画面が 出る）
      mi.wake(function () {
        pdfAtoshimatsu(boxes, dougu, err, kiAll);
      });
    };
    var kai3 = window.PdfOkuru ? PdfOkuru.kesu() : null;
    // ★道具が 返らない 時も 30秒で 止める★（名前は 'PDF'＝時間切れの 字に 乗る・印刷へ 落とさない）
    return _withTimeout(loadPdfLibs(), PDF_TIMEOUT_MS, 'PDF')
      .then(function (E) {
        dougu = true;
        if (mi.tome()) return null;
        var hami = mi.wake(function () {
          return hamiTomeru(boxes, kiAll);
        });
        if (hami) return null;
        var mai = [];
        boxes.forEach(function (e2) {
          mai = mai.concat(_empSheets(e2, slipCars(REP.cars, e2.employee_id)));
        });
        return _dasuMachi(E, mai, '給料明細_' + ym, kai3, function () {
          mi.mae();
          hanasu();
        });
      })
      .then(function (x) {
        if (x) mi.ato(meisaiBun(x));
      })
      .catch(shippai);
  }
  window.printAll = printAll;
  // ★明細の PDF を 出した 後の 字★ 出せない 字（見本と 同じ 字・2026-10-31）＋iPhone・iPad の 共有の 字（how ごと）
  function meisaiBun(x) {
    if (!x) return '';
    var miss = window.KamiEgaku ? window.KamiEgaku.missingBun(x.missing) : '';
    var w = window.PdfOkuru ? PdfOkuru.bun(x.how, miss) : null;
    return w !== null ? w : miss;
  }

  // ★見張りが 実際に紙を組んで 数を測る為の入口★ 2026-08-26
  //   ＝★ソースを読むだけの見張りにしない★（読むだけの見張りは 何度も嘘をついた）。
  //   組むだけ・返すだけ＝画面も倉庫も 1文字も動かさない。
  window.__paper = {
    build: function (ei, from, to, no, n) {
      var e = REP.employees[ei];
      return _buildPaperSheet(
        e,
        showCarSalesNow(),
        slipCars(REP.cars, e.employee_id),
        from,
        to,
        no,
        n
      );
    },
    // ★1人ぶんの 紙を 全部（日と 車の 両方で 分けた 後）★ 2026-10-07（見張りが 高さと 売上n を 数える）
    sheets: function (ei) {
      var e = REP.employees[ei];
      return _empSheets(e, slipCars(REP.cars, e.employee_id)).map(function (x) {
        return x.el;
      });
    },
    // テンプレの 見本を 読む 範囲（見張りが 12通りの 区切りを 全部 覆うかを 数える）
    tplHani: function (y, m) {
      return { hani: tplHani({ year: y, month: m }), n: tplNarabi().length };
    },
    tplKiri: function (y, m) {
      var out = [];
      tplNarabi().forEach(function (t) {
        var r = PayrollPeriod.seiki(tplKata(t));
        if (!r.ok) return;
        [-1, 0].forEach(function (z) {
          var t2 = PayrollPeriod.shift({ year: y, month: m }, z);
          (PayrollPeriod.periodsOf(t2.year, t2.month, { kata: r.kata }) || []).forEach(
            function (p) {
              out.push({ k: t.shurui, start: p.start, end: p.end });
            }
          );
        });
      });
      return out;
    },
    maisu: function (ei) {
      var e = REP.employees[ei];
      return _maisu(e, showCarSalesNow(), slipCars(REP.cars, e.employee_id));
    },
    ninzu: function () {
      return REP && REP.employees ? REP.employees.length : 0;
    },
    hi: function (ei) {
      return REP.employees[ei].cells.length;
    },
    emp: function (ei) {
      return REP.employees[ei];
    },
    cars: function () {
      return REP.cars;
    },
    // ★紙に 出す 車（明細に出す 印で 絞った 後）★ 2026-09-06
    //   ★見張りが「選んだ 車の 行が 出るか」を 数える 為★
    slipCars: function (ei) {
      var e = REP.employees[ei || 0];
      return slipCars(REP.cars, e.employee_id);
    },
    timeoutMs: function () {
      return PDF_TIMEOUT_MS;
    },
  };

  // ★どの車を 給料明細に出すか★ 2026-08-25（司さん「個別で見せる見せないも選べたら最高」）
  //   ・持ち場は ★車の棚（dk_device_labels.show_in_slip）★＝新しい棚を作らない
  //   ・★空（まだ決めていない）＝出す★＝今までと同じ見た目
  //   ・決めるのは 社長・会社ごと（「車の名前と並び」の表で1台ずつ）
  //   ・判定は ★ここ1か所★（設定の画面と 明細で 食い違わない）
  //   ★持ち主（つかさ）の 車は owner_in_slip（既定 false）で 決める★ 2026-12-03 K4＝判じは PayrollDaily.ownerInSlip 1か所
  //     （無い 版が 混ざった 時は 出さない 側に 倒す）
  function ownerDev() {
    return (CTX && CTX.settings && CTX.settings.ownerDeviceId) || '';
  }
  function carShowsInSlip(deviceId) {
    if (deviceId && deviceId === ownerDev()) {
      return !!(
        window.PayrollDaily &&
        typeof PayrollDaily.ownerInSlip === 'function' &&
        PayrollDaily.ownerInSlip(deviceId, RAW.labels)
      );
    }
    var hit = null;
    (RAW.labels || []).forEach(function (l) {
      if (l && l.device_id === deviceId) hit = l;
    });
    return !(hit && hit.show_in_slip === false);
  }

  // ★その人だけの車の指定★ 2026-08-25
  //   司さん「個人個人で給料明細に載せるかも選びたいんや
  //           山田太郎は車1、山田花子は車2と3とかカスタムしたい」
  //   ・持ち場は ★人の棚（dk_employees.slip_cars）★＝新しい棚を作らない
  //   ・★空（打っていない）＝会社の決まりどおり★＝今までと同じ見た目
  //   ・入っていれば ★その人は その車だけ★
  function empSlipCars(employeeId) {
    var hit = null;
    (RAW.employees || []).forEach(function (x) {
      if (x && x.employee_id === employeeId) hit = x;
    });
    var v = hit && hit.slip_cars;
    if (!v) return null;
    try {
      if (typeof v === 'string') v = JSON.parse(v); // 倉庫から文字で返る事がある
    } catch (_) {
      return null;
    }
    return v && v.length ? v : null;
  }

  // ★明細に出す車だけを 並び順のまま 取り出す★
  //   元の並びの何番目か（i）も一緒に持つ＝売上の数字を取り違えない。
  //   出す物だけで「売上1・売上2…」と番号を振り直す（間が抜けない）。
  //   ★決める順番は ここ1か所★ 2026-12-03 K4（司さん「車タブが 勝つ」）
  //     ①会社の「明細に出す」（車タブ）で 外した 車は 誰にも 出さない
  //     ②その人の指定が在れば その中だけ（指定は 狭める だけ）
  //     ③持ち主（つかさ）の 車は 人の 指定を 見ない＝車タブの 印だけ（人の 箱にも 出さない）
  function slipCars(cars, employeeId) {
    var mine = empSlipCars(employeeId);
    var own = ownerDev();
    var out = [];
    (cars || []).forEach(function (car, i) {
      var ok =
        carShowsInSlip(car.device_id) &&
        (car.device_id === own || !mine || mine.indexOf(car.device_id) >= 0);
      if (ok) out.push({ car: car, i: i });
    });
    return out;
  }

