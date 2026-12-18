      // ★★乗車を 直した 分だけ 今日の 売上を 直す★★ 2026-12-18 CAND2（司さん「直せ」・reports/daikome_cand2_naoshi_kyou_v2.md）
      //   前は TripEdit.apply が 行と 業務を 直しても todayFareYen は 前の 額の まま＝値引きで 下げても ホームの 売上が 下がらない。
      //   今の 業務の 乗車を 直した 時だけ（shiftStart＝Business の start_time）、直した 差（後−前）を 足す（0 未満は 0）。
      //   距離・回数は 動かさない（applyToRide は 距離に 触らない）。返す：'nashi'|'ok'|'kyou-dame'
      function _naoshiNoKyou(r) {
        if (!r || !r.ok) return 'nashi';
        if (typeof r.total !== 'number' || !isFinite(r.total)) return 'nashi';
        if (typeof r.prevTotal !== 'number' || !isFinite(r.prevTotal)) return 'nashi';
        let bs = null;
        try {
          bs =
            typeof Business !== 'undefined' && Business.getState
              ? Business.getState().start_time
              : null;
        } catch (_) {
          bs = null;
        }
        if (typeof r.shiftStart !== 'number' || !isFinite(r.shiftStart) || r.shiftStart !== bs)
          return 'nashi';
        const nf = Math.max(0, (todayFareYen || 0) + r.total - r.prevTotal);
        if (nf === todayFareYen) return 'nashi';
        todayFareYen = nf;
        if (_kyouWoKaku(localStorage, todayDist, todayCount, todayFareYen, lastGoodTotalM))
          return 'ok';
        _kyouMiHozon = true; // 空車の 毎秒（_kyouKakinaoshi）で 書き直す
        if (typeof showToastLong === 'function')
          showToastLong(
            '今日の 合計が 保存できませんでした（端末の 空きが 足りない 等）。\nもう一度 書きます。'
          );
        return 'kyou-dame';
      }
