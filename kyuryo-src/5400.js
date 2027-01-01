  // ★★ほかの 払い方の 欄を 描く／読む★★ 2026-10-06
  //   読む 形＝js/daiko-payroll.js normExtra の 形（倉庫の pay_extra）。空の 欄は 使わない
  function hokaKaku(st) {
    var ex = st.extra || {};
    var re = ex.roles || {};
    var h = '';
    Object.keys(st.roles).forEach(function (r) {
      var x = re[r] || {};
      var dk = x.dankai || [];
      var a = function (k, v, tani) {
        return (
          '<span class="tani"><input class="yen" data-hr="' +
          esc(r) +
          '" data-hk="' +
          k +
          '" placeholder="なし" value="' +
          (v ? v : '') +
          '" inputmode="decimal"><i>' +
          tani +
          '</i></span>'
        );
      };
      var dan = '';
      for (var i = 0; i < 3; i++) {
        var t = dk[i] || {};
        dan +=
          '<div class="hoka-gyou hoka-dan">' +
          a('d' + i + 'i', t.ijou, '円') +
          a('d' + i + 'r', t.rate ? Math.round(t.rate * 1000) / 10 : '', '％') +
          '</div>';
      }
      var mode = ['kawari:歩合の代わりに日給', 'tasu:歩合＋日給', 'takai:歩合と日給の高い方']
        .map(function (o) {
          var p = o.split(':');
          return (
            '<option value="' +
            p[0] +
            '"' +
            (x.nikkyuMode === p[0] ? ' selected' : '') +
            '>' +
            p[1] +
            '</option>'
          );
        })
        .join('');
      h +=
        '<div class="hoka-yaku"><div class="hoka-na">' +
        esc(r) +
        '</div>' +
        '<div class="hoka-lab">日給</div><div class="hoka-gyou hoka-nikkyu">' +
        a('nikkyu', x.nikkyu, '円') +
        '<select data-hr="' +
        esc(r) +
        '" data-hk="nikkyuMode">' +
        mode +
        '</select></div><label class="empcar"><input type="checkbox" data-hr="' +
        esc(r) +
        '" data-hk="nikkyuHoshou"' +
        (x.nikkyuHoshou === false ? '' : ' checked') +
        '>最低でも払う額より下げない</label>' +
        '<div class="hoka-lab">売上が多い日の歩合（円以上で％）</div>' +
        dan +
        '</div>';
    });
    var wh = ex.wariHi || {};
    var hi = Object.keys(wh).sort();
    var wr = '';
    for (var j = 0; j < Math.max(3, hi.length + 1); j++) {
      var d = hi[j] || '';
      var o = wh[d] || {};
      wr +=
        '<div class="hoka-gyou hoka-hi"><input type="date" data-hw="' +
        j +
        '" data-hk="hi" value="' +
        d +
        '"><span class="tani"><input class="yen" data-hw="' +
        j +
        '" data-hk="mult" placeholder="なし" value="' +
        (o.mult || '') +
        '" inputmode="decimal"><i>倍</i></span><input class="txt" data-hw="' +
        j +
        '" data-hk="label" value="' +
        esc(o.label || '') +
        '" placeholder="名前（大晦日など）"></div>';
    }
    h +=
      '<div class="hoka-yaku"><div class="hoka-na">会社全体</div>' +
      // ★回数・距離は 1台 として★（司さん 10-06「回数距離は1台としてやろが」）
      '<div class="hoka-2"><div><div class="hoka-lab">1回いくら（1台あたり）</div><span class="tani"><input class="yen" data-hk="kaisu" placeholder="なし" value="' +
      (ex.kaisu || '') +
      '" inputmode="decimal"><i>円</i></span></div>' +
      '<div><div class="hoka-lab">1kmいくら（1台あたり）</div><span class="tani"><input class="yen" data-hk="kyori" placeholder="なし" value="' +
      (ex.kyori || '') +
      '" inputmode="decimal"><i>円</i></span></div></div>' +
      '<div class="hoka-lab">乗った人での分け方</div><div class="hoka-gyou"><select data-hk="bunpai"><option value="ritsu"' +
      (ex.bunpai === 'touwari' ? '' : ' selected') +
      '>歩合に合わせて分ける</option><option value="touwari"' +
      (ex.bunpai === 'touwari' ? ' selected' : '') +
      '>同じ額で分ける</option></select></div>' +
      '<div class="hoka-lab">どの距離で計算するか</div><div class="hoka-gyou"><select data-hk="kyoriShu"><option value="jissha"' +
      (ex.kyoriShu === 'sou' ? '' : ' selected') +
      '>お客を乗せた距離</option><option value="sou"' +
      (ex.kyoriShu === 'sou' ? ' selected' : '') +
      '>走った全部の距離</option></select></div>' +
      '<label class="empcar"><input type="checkbox" data-hk="kasanAto"' +
      (ex.kasanAto ? ' checked' : '') +
      '>1回・1kmの分は、最低でも払う額とは別に足す</label>' +
      '<div class="hoka-na2">決めた日の割増（倍）</div>' +
      wr +
      '<div class="hoka-lab">何を増やすか</div><div class="hoka-gyou"><select data-hk="wariMode"><option value="buai"' +
      (ex.wariMode === 'zentai' ? '' : ' selected') +
      '>歩合だけ</option><option value="zentai"' +
      (ex.wariMode === 'zentai' ? ' selected' : '') +
      '>その日の給料全部</option></select></div>' +
      // ★★夜の 割増★★ 2026-10-06（車の 打刻から 夜の 時間の 割合を 出して 掛ける・手で 入れた 日は 付かない）
      '<div class="hoka-na2">夜の割増</div>' +
      '<div class="hoka-gyou hoka-yoru"><input type="time" aria-label="始まり" data-hk="yKara" value="' +
      hmOf(ex.yakan && ex.yakan.kara, '22:00') +
      '">〜<input type="time" aria-label="終わり" data-hk="yMade" value="' +
      hmOf(ex.yakan && ex.yakan.made, '05:00') +
      '"><span class="tani"><input class="yen" data-hk="yMult" value="' +
      ((ex.yakan && ex.yakan.mult) || '') +
      // 空の 時は 割増 無し（計算は 1 より 大きい 時だけ）＝例と 分かる 字に する 2026-10-19（自動の 数を 濃く した 時の 対立役 指摘）
      '" inputmode="decimal" placeholder="なし"><i>倍</i></span></div>' +
      '<div class="hoka-lab">何を増やすか</div><div class="hoka-gyou"><select data-hk="yMode"><option value="buai"' +
      (ex.yakan && ex.yakan.mode === 'zentai' ? '' : ' selected') +
      '>歩合だけ</option><option value="zentai"' +
      (ex.yakan && ex.yakan.mode === 'zentai' ? ' selected' : '') +
      '>その日の給料全部</option></select></div>' +
      '<div class="hoka-lab">決めた日と重なる時</div><div class="hoka-gyou"><select data-hk="kasane"><option value="kakeru"' +
      (ex.kasane === 'tasu' ? '' : ' selected') +
      '>両方かける（1.1倍と1.5倍→1.65倍）</option><option value="tasu"' +
      (ex.kasane === 'tasu' ? ' selected' : '') +
      '>足す（1.1倍と1.5倍→1.6倍）</option></select></div>' +
      '</div>';
    $('hokaBody').innerHTML = h;
    Array.prototype.forEach.call(
      document.querySelectorAll('#hokaBody input, #hokaBody select'),
      function (el) {
        el.onchange = function () {
          SET = SET || {};
          SET.pay_extra = hokaYomu();
          RAW.payrollSettings = SET;
          recalc();
        };
      }
    );
  }
  // ★分の 数（0時から）→「HH:MM」★（夜の 時間帯の 欄に 戻す 為）
  function hmOf(v, dflt) {
    if (typeof v !== 'number' || !(v >= 0)) return dflt;
    var h = Math.floor(v / 60) % 24;
    var m = v % 60;
    return ('0' + h).slice(-2) + ':' + ('0' + m).slice(-2);
  }
  function hokaYomu() {
    var body = document.getElementById('hokaBody');
    if (!body || !body.querySelector('[data-hk]')) return (SET && SET.pay_extra) || null;
    var out = { roles: {}, wariHi: {} };
    var v = function (el) {
      return el ? num(el.value) : 0;
    };
    var hr = {};
    Array.prototype.forEach.call(body.querySelectorAll('[data-hr]'), function (el) {
      var r = el.getAttribute('data-hr');
      if (!hr[r]) hr[r] = {};
      hr[r][el.getAttribute('data-hk')] = el;
    });
    Object.keys(hr).forEach(function (r) {
      var b = hr[r];
      var dk = [];
      for (var i = 0; i < 3; i++) {
        var ij = v(b['d' + i + 'i']);
        var rt = v(b['d' + i + 'r']) / 100;
        if (ij > 0 && rt > 0) dk.push({ ijou: ij, rate: rt });
      }
      var x = {
        nikkyu: v(b.nikkyu),
        nikkyuMode: (b.nikkyuMode || {}).value || 'kawari',
        nikkyuHoshou: !!(b.nikkyuHoshou || {}).checked,
        dankai: dk,
      };
      if (x.nikkyu || dk.length) out.roles[r] = x;
    });
    var hw = {};
    Array.prototype.forEach.call(body.querySelectorAll('[data-hw]'), function (el) {
      var j = el.getAttribute('data-hw');
      if (!hw[j]) hw[j] = {};
      hw[j][el.getAttribute('data-hk')] = el;
    });
    Object.keys(hw).forEach(function (j) {
      var w = hw[j];
      var m = v(w.mult);
      if (w.hi && w.hi.value && m > 0) {
        out.wariHi[w.hi.value] = { mult: m, label: (w.label || {}).value || '' };
      }
    });
    var g = function (k) {
      return body.querySelector('[data-hk="' + k + '"]:not([data-hr]):not([data-hw])');
    };
    out.kaisu = v(g('kaisu'));
    out.kyori = v(g('kyori'));
    out.bunpai = (g('bunpai') || {}).value || 'ritsu';
    out.kyoriShu = (g('kyoriShu') || {}).value || 'jissha';
    out.kasanAto = !!(g('kasanAto') || {}).checked;
    out.wariMode = (g('wariMode') || {}).value || 'buai';
    out.kasane = (g('kasane') || {}).value || 'kakeru';
    var ym = v(g('yMult'));
    out.yakan =
      ym > 1
        ? {
            kara: (g('yKara') || {}).value || '22:00',
            made: (g('yMade') || {}).value || '05:00',
            mult: ym,
            mode: (g('yMode') || {}).value || 'buai',
          }
        : null;
    return out;
  }

