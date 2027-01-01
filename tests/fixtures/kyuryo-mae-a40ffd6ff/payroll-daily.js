// js/payroll-daily.js の a40ffd6ff の写し（注だけ外した・直さない）
/* eslint-disable */

(function (global) {
  'use strict';
  const JST_OFFSET_MIN = 540;
  function _need(name, path) {
    try {
      if (global && global[name]) return global[name];
    } catch (_) {}
    try {
      if (typeof require === 'function') {
        return require(path);
      }
    } catch (_) {}
    return null;
  }
  function n(v) {
    const x = typeof v === 'number' ? v : parseFloat(v);
    return isFinite(x) ? x : 0;
  }
  function arr(v) {
    return Array.isArray(v) ? v : [];
  }
  function pad(x) {
    return x < 10 ? '0' + x : String(x);
  }
  function quarter(h) {
    return Math.round(n(h) * 4) / 4;
  }
  function dateOf(iso, tzOffsetMin) {
    try {
      if (!iso) return '';
      const t = Date.parse(String(iso));
      if (!isFinite(t)) return '';
      const off = isFinite(Number(tzOffsetMin)) ? Number(tzOffsetMin) : JST_OFFSET_MIN;
      const d = new Date(t + off * 60000);
      return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
    } catch (_) {
      return '';
    }
  }
  function teJikan(edit) {
    if (!edit || edit.hours === null || edit.hours === undefined || edit.hours === '') return null;
    const v = Number(edit.hours);
    return isFinite(v) && v >= 0 ? v : null;
  }
  function carHoursOf(shift, edit) {
    try {
      const manual = teJikan(edit);
      if (manual !== null) return manual;
      const el = shift ? n(shift.elapsed_sec) : 0;
      if (el > 0) return quarter(el / 3600);
      if (shift && shift.started_at && shift.ended_at) {
        const a = Date.parse(shift.started_at);
        const b = Date.parse(shift.ended_at);
        if (isFinite(a) && isFinite(b) && b > a) return quarter((b - a) / 3600000);
      }
      return 0;
    } catch (_) {
      return 0;
    }
  }
  function yakanFun(s, y) {
    const out = { span: 0, yakan: 0 };
    try {
      const a = Date.parse(s && s.started_at);
      if (!isFinite(a)) return out;
      let b = Date.parse(s && s.ended_at);
      if (!isFinite(b)) b = n(s && s.elapsed_sec) > 0 ? a + n(s.elapsed_sec) * 1000 : NaN;
      if (!isFinite(b) || b <= a) return out;
      out.span = (b - a) / 60000;
      if (!y) return out;
      const JST = 9 * 3600000;
      const d0 = new Date(a + JST);
      const base = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), d0.getUTCDate()) - JST;
      [-1, 0, 1].forEach(function (k) {
        const day = base + k * 86400000;
        const s1 = day + y.kara * 60000;
        const e1 = y.kara > y.made ? day + 86400000 + y.made * 60000 : day + y.made * 60000;
        const o = Math.min(b, e1) - Math.max(a, s1);
        if (o > 0) out.yakan += o / 60000;
      });
    } catch (_) {}
    return out;
  }
  function yakuNoNa(row) {
    return Object.keys(Object.assign({}, normSettings(row, []).roles, row && row.roles));
  }
  function normSettings(row, shimeRows) {
    const Payroll = _need('DaikoPayroll', './daiko-payroll.js');
    const base = Payroll
      ? Payroll.normSettings(null)
      : {
          poolMode: 'others_total',
          deductReserveBeforeRate: true,
          reservePoolRate: 0.05,
          reserveOwnerRate: 0.05,
          roles: {},
        };
    try {
      const r = row && typeof row === 'object' ? row : {};
      const out = Payroll
        ? Payroll.normSettings({
            poolMode: r.pool_mode,
            deductReserveBeforeRate: r.deduct_reserve_before_rate,
            reservePoolRate: r.reserve_pool_rate,
            reserveOwnerRate: r.reserve_owner_rate,
            roles: r.roles,
            extra: r.pay_extra,
          })
        : base;
      out.ownerDeviceId = typeof r.owner_device_id === 'string' ? r.owner_device_id : '';
      out.periodStartDay = r.period_start_day === undefined ? 21 : n(r.period_start_day) || 21;
      out.periodEndMode =
        r.period_end_mode === 'days' || r.period_end_mode === 'month_end'
          ? r.period_end_mode
          : 'thirds';
      out.periodDays = r.period_days === undefined ? 11 : n(r.period_days) || 11;
      const Period = _need('PayrollPeriod', './payroll-period.js');
      const yomi = Period ? Period.yomu(r) : null;
      out.periodKata = yomi
        ? yomi.ok
          ? Period.rirekiKata(yomi.kata, shimeRows)
          : yomi
        : { dame: true, riyuu: '区切りの 道具が 読めません' };
      return out;
    } catch (_) {
      base.ownerDeviceId = '';
      base.periodStartDay = 21;
      base.periodEndMode = 'month_end';
      base.periodDays = 11;
      base.periodKata = { dame: true, riyuu: '払い方の 設定が 読めません' };
      return base;
    }
  }
  function buildCtx(raw) {
    const Uriage = _need('UriageAgg', './uriage-agg.js');
    function genkinKeihiNo(U, e) {
      if (ctx.genkinDame) return 0;
      const g = U && U.genkinKeihiOf ? U.genkinKeihiOf(e, ctx.payHow) : null;
      if (g === null) {
        ctx.genkinDame = true;
        return 0;
      }
      return g;
    }
    const ctx = {
      settings: normSettings(raw && raw.payrollSettings, raw ? raw.shimeRireki : undefined),
      byDate: {},
      hoursByDate: {},
      employees: [],
      empById: {},
      labels: {},
      labelRows: [],
      devices: [],
      uriageDame: [],
      yakuDame: [],
      kesu: {},
      kesuDame: false,
      payHow: null,
      genkinDame: false,
    };
    try {
      const r = raw && typeof raw === 'object' ? raw : {};
      if (Array.isArray(r.expenseKinds)) {
        const ph = Object.create(null);
        r.expenseKinds.forEach(function (k) {
          if (k && typeof k === 'object' && typeof k.kind_id === 'string' && k.kind_id)
            ph[k.kind_id] = k.pay_how;
        });
        ctx.payHow = ph;
      } else ctx.genkinDame = true;
      if (r.kesuDame === true) ctx.kesuDame = true;
      else if (global && global.CarName && typeof global.CarName.kesuMap === 'function')
        ctx.kesu = global.CarName.kesuMap(r.kesu);
      const seen = {};
      arr(r.labels).forEach(function (l) {
        if (!l || !l.device_id) return;
        ctx.labels[l.device_id] = l.label || '';
        ctx.labelRows.push(l);
        if (!seen[l.device_id]) {
          seen[l.device_id] = true;
          ctx.devices.push(l.device_id);
        }
      });
      const editById = {};
      arr(r.edits).forEach(function (e) {
        if (e && e.shift_id) editById[e.shift_id] = e;
      });
      arr(r.shifts).forEach(function (s) {
        if (!s || typeof s !== 'object') return;
        if (s.excluded === true) return;
        const dev = s.device_id;
        if (!dev || typeof dev !== 'string') return;
        const date = dateOf(s.started_at);
        if (!date) return;
        const e = editById[s.shift_id] || null;
        if (!ctx.byDate[date]) ctx.byDate[date] = {};
        if (!ctx.byDate[date][dev]) {
          ctx.byDate[date][dev] = {
            device_id: dev,
            sales: 0,
            expense: 0,
            hours: 0,
            trips: 0,
            jissha_m: 0,
            sou_m: 0,
            genkinKeihi: 0,
          };
        }
        const c = ctx.byDate[date][dev];
        const ym =
          teJikan(e) === 0
            ? { span: 0, yakan: 0 }
            : yakanFun(s, ctx.settings && ctx.settings.extra && ctx.settings.extra.yakan);
        c.span = n(c.span) + ym.span;
        c.yakan = n(c.yakan) + ym.yakan;
        const kz = Uriage && Uriage.kazuOf ? Uriage.kazuOf(s, e) : null;
        if (!kz) {
          ctx.uriageDame.push(s.shift_id);
          return;
        }
        c.trips += n(kz.trip_count);
        c.jissha_m += n(kz.actual_total_m);
        c.sou_m += n(kz.total_distance_m);
        const u = Uriage ? Uriage.uriageOf(s, e) : null;
        if (u === null) ctx.uriageDame.push(s.shift_id);
        else c.sales += u;
        c.expense += Uriage ? Uriage.deductOf(e) : 0;
        c.genkinKeihi = n(c.genkinKeihi) + genkinKeihiNo(Uriage, e);
        c.hours += carHoursOf(s, e);
        c.fromMeter = true;
        if (!seen[dev]) {
          seen[dev] = true;
          ctx.devices.push(dev);
        }
      });
      arr(r.manualDays).forEach(function (m) {
        if (!m || typeof m !== 'object') return;
        const dev = m.device_id;
        const date = m.work_date;
        if (!dev || typeof dev !== 'string' || !date || typeof date !== 'string') return;
        if (!ctx.byDate[date]) ctx.byDate[date] = {};
        const exist = ctx.byDate[date][dev];
        if (exist && exist.fromMeter) {
          exist.manualIgnored = true;
          return;
        }
        const mKeihi = {
          toll_yen: m.toll_yen,
          bridge_yen: m.bridge_yen,
          other_yen: m.other_yen,
          expenses: m.expenses,
        };
        ctx.byDate[date][dev] = {
          device_id: dev,
          sales: n(m.sales_yen),
          genkinKeihi: genkinKeihiNo(Uriage, mKeihi),
          expense: Uriage ? Uriage.deductOf(mKeihi) : 0,
          hours: n(m.hours),
          trips: n(m.trip_count),
          jissha_m: n(m.actual_total_m),
          sou_m: n(m.total_distance_m),
          fromManual: true,
        };
        if (!seen[dev]) {
          seen[dev] = true;
          ctx.devices.push(dev);
        }
      });
      arr(r.employees).forEach(function (e) {
        if (!e || !e.employee_id) return;
        ctx.employees.push(e);
        ctx.empById[e.employee_id] = e;
      });
      ctx.employees.sort(function (a, b) {
        const d = n(a.sort_order) - n(b.sort_order);
        return d !== 0 ? d : String(a.name || '').localeCompare(String(b.name || ''), 'ja');
      });
      arr(r.workHours).forEach(function (w) {
        if (!w || !w.work_date || !w.employee_id) return;
        if (!ctx.hoursByDate[w.work_date]) ctx.hoursByDate[w.work_date] = {};
        ctx.hoursByDate[w.work_date][w.employee_id] = {
          device_id: typeof w.device_id === 'string' ? w.device_id : '',
          hours: n(w.hours),
        };
      });
      ctx.adjByDate = {};
      arr(r.adjustments).forEach(function (a) {
        if (!a || !a.work_date || !a.employee_id) return;
        const d = String(a.work_date).slice(0, 10);
        const yen = n(a.yen);
        if (!(yen > 0)) return;
        if (!ctx.adjByDate[d]) ctx.adjByDate[d] = [];
        ctx.adjByDate[d].push({
          adj_id: a.adj_id || '',
          employee_id: a.employee_id,
          kind: a.kind === 'koujo' ? 'koujo' : 'teate',
          label: String(a.label || ''),
          yen: yen,
        });
      });
      if (Array.isArray(r.crew)) {
        ctx.crewByDate = {};
        r.crew.forEach(function (c) {
          if (!c || !c.work_date || !c.device_id) return;
          const d = String(c.work_date).slice(0, 10);
          if (!ctx.crewByDate[d]) ctx.crewByDate[d] = {};
          ctx.crewByDate[d][c.device_id] = arr(c.roles).map(function (x) {
            return String(x || '');
          });
        });
      }
    } catch (_) {}
    ctx.rireki = {};
    let rirekiDame = false;
    try {
      const rr = raw ? raw.rireki : undefined;
      if (rr !== undefined && !Array.isArray(rr)) rirekiDame = true;
      else rirekiWoKumu(ctx, rr || []);
    } catch (_) {
      rirekiDame = true;
    }
    if (rirekiDame)
      ctx.yakuDame.push({ employee_id: '', name: '', date: '', role: '', wake: 'rireki' });
    ctx.yakuRireki = Object.create(null);
    let yakuRirekiDame = false;
    try {
      const yr = raw ? raw.yakuRireki : undefined;
      if (yr !== undefined && !Array.isArray(yr)) yakuRirekiDame = true;
      else yakuRirekiWoKumu(ctx, yr || []);
    } catch (_) {
      yakuRirekiDame = true;
    }
    if (yakuRirekiDame)
      ctx.yakuDame.push({ employee_id: '', name: '', date: '', role: '', wake: 'yakuRireki' });
    else {
      const ro = (ctx.settings && ctx.settings.roles) || {};
      Object.keys(ctx.yakuRireki).forEach(function (y) {
        if (!Object.prototype.hasOwnProperty.call(ro, y))
          ctx.yakuDame.push({ employee_id: '', name: '', date: '', role: y, wake: 'yakuNokori' });
      });
    }
    try {
      yakuDameWoKazoeru(ctx);
    } catch (_) {
      ctx.yakuDame.push({ employee_id: '', name: '', date: '', role: '', wake: 'yomenai' });
    }
    if (!Uriage || !_need('DaikoPayroll', './daiko-payroll.js')) {
      ctx.uriageDame = [];
      ctx.yakuDame = [{ employee_id: '', name: '', date: '', role: '', wake: 'buhin' }];
    }
    ctx.yakuDameRiyuu = yakuDameBun(ctx.yakuDame);
    return ctx;
  }
  const RIREKI_KEYS = ['pay_rate', 'pay_floor', 'role'];
  function rirekiWoKumu(ctx, rows) {
    arr(rows).forEach(function (x) {
      if (!x || !x.employee_id) throw new Error('rireki');
      const d = String(x.from_date || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || RIREKI_KEYS.indexOf(x.key) < 0)
        throw new Error('rireki');
      const v = x.value === undefined ? null : x.value;
      if (
        v !== null &&
        (x.key === 'role' ? typeof v !== 'string' : typeof v !== 'number' || !isFinite(v))
      )
        throw new Error('rireki');
      const p = ctx.rireki[x.employee_id] || (ctx.rireki[x.employee_id] = {});
      (p[x.key] || (p[x.key] = [])).push({ d: d, v: x.value === undefined ? null : x.value });
    });
    Object.keys(ctx.rireki).forEach(function (id) {
      Object.keys(ctx.rireki[id]).forEach(function (k) {
        ctx.rireki[id][k].sort(function (a, b) {
          return a.d < b.d ? -1 : a.d > b.d ? 1 : 0;
        });
      });
    });
  }
  const YAKU_RIREKI_KEYS = ['rate', 'floor'];
  function yakuRirekiWoKumu(ctx, rows) {
    arr(rows).forEach(function (x) {
      if (!x || typeof x.yaku !== 'string') throw new Error('yakuRireki');
      const d = String(x.from_date || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || YAKU_RIREKI_KEYS.indexOf(x.key) < 0)
        throw new Error('yakuRireki');
      const v = typeof x.value === 'string' && x.value.trim() !== '' ? Number(x.value) : x.value;
      if (typeof v !== 'number' || !isFinite(v)) throw new Error('yakuRireki');
      const p = ctx.yakuRireki[x.yaku] || (ctx.yakuRireki[x.yaku] = Object.create(null));
      (p[x.key] || (p[x.key] = [])).push({ d: d, v: v });
    });
    Object.keys(ctx.yakuRireki).forEach(function (y) {
      Object.keys(ctx.yakuRireki[y]).forEach(function (k) {
        ctx.yakuRireki[y][k].sort(function (a, b) {
          return a.d < b.d ? -1 : a.d > b.d ? 1 : 0;
        });
      });
    });
  }
  function settingsOn(ctx, date) {
    const st = ctx && ctx.settings;
    const yr = ctx && ctx.yakuRireki;
    if (!st || !st.roles || !yr || !Object.keys(yr).length) return st;
    const d = String(date || '').slice(0, 10);
    let roles = null;
    Object.keys(yr).forEach(function (y) {
      if (!Object.prototype.hasOwnProperty.call(st.roles, y)) return;
      YAKU_RIREKI_KEYS.forEach(function (k) {
        const l = yr[y][k];
        if (!l) return;
        let hit;
        for (let i = 0; i < l.length; i++) if (l[i].d <= d) hit = l[i];
        if (!hit) return;
        if (!roles) roles = Object.assign({}, st.roles);
        if (roles[y] === st.roles[y]) roles[y] = Object.assign({}, st.roles[y]);
        roles[y][k] = hit.v;
      });
    });
    return roles ? Object.assign({}, st, { roles: roles }) : st;
  }
  function hajimeOf(ctx, empId) {
    try {
      if (!ctx) return '';
      if (!ctx._hajime) {
        const h = {};
        const mae = function (id, d) {
          if (!id || !d) return;
          if (!h[id] || d < h[id]) h[id] = d;
        };
        if (arr(ctx.employees).length < 2) {
          if (ctx.honnin) {
            arr(ctx.employees).forEach(function (e) {
              if (e && e.created_at) mae(e.employee_id, dateOf(e.created_at));
            });
          } else {
            ctx._hajime = h;
            return '';
          }
        } else {
          const kagi = function (e) {
            const s = String(e.created_at)
              .trim()
              .replace(' ', 'T')
              .replace(/(\.\d{3})\d+/, '$1')
              .replace(/([+-]\d\d)$/, '$1:00');
            const t = Date.parse(s);
            return isNaN(t) ? 'x' + String(e.created_at) : 't' + t;
          };
          const kazu = {};
          arr(ctx.employees).forEach(function (e) {
            if (e && e.created_at) kazu[kagi(e)] = (kazu[kagi(e)] || 0) + 1;
          });
          arr(ctx.employees).forEach(function (e) {
            if (e && e.created_at && kazu[kagi(e)] === 1) mae(e.employee_id, dateOf(e.created_at));
          });
        }
        Object.keys(ctx.hoursByDate || {}).forEach(function (d) {
          Object.keys(ctx.hoursByDate[d] || {}).forEach(function (id) {
            if (h[id]) mae(id, d);
          });
        });
        Object.keys(ctx.rireki || {}).forEach(function (id) {
          if (!h[id]) return;
          const p = ctx.rireki[id] || {};
          Object.keys(p).forEach(function (k) {
            arr(p[k]).forEach(function (x) {
              mae(id, x && x.d);
            });
          });
        });
        ctx._hajime = h;
      }
      return ctx._hajime[empId] || '';
    } catch (_) {
      return '';
    }
  }
  function hajimatteIru(ctx, empId, date) {
    const h = hajimeOf(ctx, empId);
    return !h || !date || h <= String(date).slice(0, 10);
  }
  function empOn(ctx, empId, date) {
    const emp = ctx && ctx.empById ? ctx.empById[empId] : null;
    if (!emp) return emp;
    const p = ctx.rireki && ctx.rireki[empId];
    if (!p) return emp;
    const d = String(date || '').slice(0, 10);
    let out = null;
    RIREKI_KEYS.forEach(function (k) {
      const l = p[k];
      if (!l) return;
      let hit;
      for (let i = 0; i < l.length; i++) if (l[i].d <= d) hit = l[i];
      if (!hit) return;
      if (!out) out = Object.assign({}, emp);
      out[k] = k === 'role' ? (hit.v === null ? '' : String(hit.v)) : hit.v;
    });
    return out || emp;
  }
  function yakuDameBun(list) {
    const l = arr(list);
    if (!l.length) return '';
    if (
      l.some(function (x) {
        return x && x.wake === 'buhin';
      })
    )
      return '読み込みに失敗しました。通信を確認してください。';
    if (
      l.some(function (x) {
        return x && x.wake === 'rireki';
      })
    )
      return '歩合・最低保証・役割の 変えた 記録を 読めませんでした。給料の 明細・紙は 止めています。もう一度 開いてください。';
    if (
      l.some(function (x) {
        return x && x.wake === 'yakuRireki';
      })
    )
      return '役割の 決まりの 変えた 記録を 読めませんでした。給料の 明細・紙は 止めています。もう一度 開いてください。';
    const nokori = l
      .filter(function (x) {
        return x && x.wake === 'yakuNokori';
      })
      .map(function (x) {
        return '「' + x.role + '」';
      });
    if (nokori.length)
      return (
        '設定に 無い 役割 ' +
        nokori.slice(0, 5).join('・') +
        ' の 変えた 記録が 在ります。給料の 明細・紙は 止めています。' +
        '開き直しても 出る 時だけ、「給料の 設定」の 役割ごとの 決まりで その 記録を 消してください（名前を 直した 後なら「保存する」で 直ります）。'
      );
    if (
      l.some(function (x) {
        return x && x.wake === 'yomenai';
      })
    )
      return '役割の 決まりを 確かめられませんでした。給料の 明細・紙は 止めています。もう一度 開いてください。';
    const na = [];
    l.forEach(function (x) {
      const s = (x.name || '名前の 無い 人') + '（' + (x.role || '役割 なし') + '）';
      if (na.indexOf(s) < 0) na.push(s);
    });
    const hi = l.some(function (x) {
      return x.wake === 'hi';
    });
    return (
      '役割の 決まりが 無くて 給料を 計算できない 人が 居ます：' +
      na.slice(0, 5).join('・') +
      (na.length > 5 ? ' ほか ' + (na.length - 5) + '人' : '') +
      '（' +
      l.length +
      '日ぶん）。給料の 明細・紙は 止めています。「給料の 設定 → 役割ごとの 決まり」で その 役割を 足すか、' +
      (hi
        ? '回数・距離の 分け方を 人数で 等分に するか、'
        : 'その 人の 歩合と 最低保証を 両方 打つか、') +
      '「従業員」で 役割を 決まりに 在る 物に 直してください。'
    );
  }
  function yakuDameWoKazoeru(ctx) {
    const roles = (ctx.settings && ctx.settings.roles) || {};
    const ex = (ctx.settings && ctx.settings.extra) || {};
    const aru = function (y) {
      return Object.prototype.hasOwnProperty.call(roles, y);
    };
    const has = function (v) {
      return v !== null && v !== undefined && v !== '' && isFinite(parseFloat(v));
    };
    const hiru = n(ex.kaisu) > 0 || n(ex.kyori) > 0;
    Object.keys(ctx.hoursByDate)
      .sort()
      .forEach(function (date) {
        const wh = ctx.hoursByDate[date] || {};
        const cars = ctx.byDate[date] || {};
        Object.keys(wh).forEach(function (empId) {
          const emp = empOn(ctx, empId, date);
          if (!emp) return;
          const w = wh[empId];
          const car = cars[w.device_id];
          const hours = w.hours > 0 ? w.hours : car ? car.hours : 0;
          if (!(hours > 0)) return;
          const role = emp.role || '';
          let wake = '';
          if (!aru(role) && !(has(emp.pay_rate) && has(emp.pay_floor))) wake = 'yaku';
          if (!wake && hiru && ex.bunpai !== 'touwari' && car) {
            const km = n(ex.kyoriShu === 'sou' ? car.sou_m : car.jissha_m) / 1000;
            const dai = n(ex.kaisu) * n(car.trips) + n(ex.kyori) * km;
            if (dai > 0) {
              const cr = ctx.crewByDate && ctx.crewByDate[date];
              const crew = cr
                ? arr(cr[w.device_id])
                : Object.keys(wh)
                    .filter(function (id) {
                      return ctx.empById[id] && wh[id] && wh[id].device_id === w.device_id;
                    })
                    .map(function (id) {
                      return empOn(ctx, id, date).role || '';
                    });
              if (!crew.length) crew.push(role);
              if (
                crew.some(function (y) {
                  return !aru(y);
                })
              )
                wake = 'hi';
            }
          }
          if (wake)
            ctx.yakuDame.push({
              employee_id: empId,
              name: emp.name || '',
              date: date,
              role: role,
              wake: wake,
            });
        });
      });
  }
  function _carLabels(ctx) {
    const ids = arr(ctx && ctx.devices)
      .map(function (d) {
        return typeof d === 'string' ? d : '';
      })
      .filter(Boolean);
    const named = (ctx && ctx.labels) || {};
    if (global && global.CarName) {
      const rows =
        ctx && arr(ctx.labelRows).length
          ? ctx.labelRows
          : Object.keys(named).map(function (k) {
              return { device_id: k, label: named[k] };
            });
      return global.CarName.nameMap(ids, rows);
    }
    const out = {};
    let n = 0;
    ids
      .filter(function (v, i, a) {
        return a.indexOf(v) === i;
      })
      .sort()
      .forEach(function (id) {
        if (named[id]) out[id] = named[id];
        else {
          n += 1;
          out[id] = '車' + n;
        }
      });
    return out;
  }
  function ownerInSlip(ownerId, rows) {
    if (!ownerId) return false;
    let hit = null;
    arr(rows).forEach(function (l) {
      if (l && l.device_id === ownerId) hit = l;
    });
    return !!(hit && hit.owner_in_slip === true);
  }
  function kirokuAru(ctx, dates) {
    const out = {};
    arr(dates).forEach(function (d) {
      const day = ctx && ctx.byDate && ctx.byDate[d];
      if (day)
        Object.keys(day).forEach(function (dev) {
          out[dev] = true;
        });
      const hrs = ctx && ctx.hoursByDate && ctx.hoursByDate[d];
      if (hrs)
        Object.keys(hrs).forEach(function (e) {
          const dev = hrs[e] && hrs[e].device_id;
          if (dev) out[dev] = true;
        });
    });
    return out;
  }
  function carsOf(ctx, dates) {
    try {
      const own = (ctx && ctx.settings && ctx.settings.ownerDeviceId) || '';
      const ownOk = ownerInSlip(own, ctx && ctx.labelRows);
      const names = _carLabels(ctx);
      const ds = Array.isArray(dates) ? dates : null;
      const CN = global && global.CarName;
      const kmap = (ctx && ctx.kesu) || {};
      const aru = ds && Object.keys(kmap).length ? kirokuAru(ctx, ds) : {};
      const ikiru = function (d) {
        if (!ds || !CN || typeof CN.ikiteru !== 'function') return true;
        return CN.ikiteru(d, kmap, ds[0], !!aru[d]);
      };
      const rows = arr(ctx && ctx.labelRows);
      if (global && global.CarName && typeof global.CarName.sortIds === 'function') {
        return global.CarName.sortIds(
          arr(ctx && ctx.devices).filter(function (d) {
            return (d !== own || ownOk) && ikiru(d);
          }),
          rows
        ).map(function (d) {
          return { device_id: d, label: names[d] || '車' };
        });
      }
      const ord = global && global.CarName && rows.length ? global.CarName.orderMap(rows) : {};
      const hasOrder = Object.keys(ord).length > 0;
      return arr(ctx && ctx.devices)
        .filter(function (d) {
          return (d !== own || ownOk) && ikiru(d);
        })
        .map(function (d) {
          return { device_id: d, label: names[d] || '車' };
        })
        .sort(function (a, b) {
          if (hasOrder) {
            const oa = ord[a.device_id] === undefined ? Infinity : ord[a.device_id];
            const ob = ord[b.device_id] === undefined ? Infinity : ord[b.device_id];
            if (oa !== ob) return oa - ob;
          }
          return String(a.label).localeCompare(String(b.label), 'ja', { numeric: true });
        });
    } catch (_) {
      return [];
    }
  }
  function dayInput(date, ctx) {
    const out = {
      date: date || '',
      cars: [],
      owner: { sales: 0, expense: 0, hours: 0 },
      staff: [],
    };
    try {
      if (!ctx) return out;
      const own = ctx.settings.ownerDeviceId || '';
      const cars = (ctx.byDate && ctx.byDate[date]) || {};
      const names = _carLabels(ctx);
      out.crewByCar = {};
      const cr = (ctx.crewByDate && ctx.crewByDate[date]) || null;
      if (cr) {
        Object.keys(cr).forEach(function (dev) {
          out.crewByCar[dev] = arr(cr[dev]).slice();
        });
      } else {
        const wh0 = (ctx.hoursByDate && ctx.hoursByDate[date]) || {};
        Object.keys(wh0).forEach(function (empId) {
          const emp = empOn(ctx, empId, date);
          const w = wh0[empId];
          if (!emp || !w || !w.device_id) return;
          if (!out.crewByCar[w.device_id]) out.crewByCar[w.device_id] = [];
          out.crewByCar[w.device_id].push(emp.role || '');
        });
      }
      out.yakanByCar = {};
      Object.keys(cars).forEach(function (dev) {
        const c = cars[dev] || {};
        out.yakanByCar[dev] = { span: n(c.span), yakan: n(c.yakan) };
      });
      out.tripsByCar = {};
      Object.keys(cars).forEach(function (dev) {
        const c = cars[dev] || {};
        out.tripsByCar[dev] = { trips: n(c.trips), jissha_m: n(c.jissha_m), sou_m: n(c.sou_m) };
      });
      Object.keys(cars).forEach(function (dev) {
        const c = cars[dev];
        if (dev === own) {
          out.owner = {
            sales: c.sales,
            expense: c.expense,
            hours: c.hours,
            fromManual: !!c.fromManual,
          };
        } else {
          out.cars.push({
            id: dev,
            device_id: dev,
            label: names[dev] || '車',
            sales: c.sales,
            expense: c.expense,
            hours: c.hours,
            fromManual: !!c.fromManual,
          });
        }
      });
      const wh = (ctx.hoursByDate && ctx.hoursByDate[date]) || {};
      Object.keys(wh).forEach(function (empId) {
        const emp = empOn(ctx, empId, date);
        if (!emp) return;
        const w = wh[empId];
        const car = cars[w.device_id];
        const hours = w.hours > 0 ? w.hours : car ? car.hours : 0;
        if (!(hours > 0)) return;
        out.staff.push({
          employee_id: empId,
          name: emp.name || '',
          role: emp.role || '',
          car: w.device_id,
          hours: hours,
          rate: emp.pay_rate,
          floor: emp.pay_floor,
        });
      });
      out.staff.sort(function (a, b) {
        const ea = ctx.empById[a.employee_id] || {};
        const eb = ctx.empById[b.employee_id] || {};
        return n(ea.sort_order) - n(eb.sort_order);
      });
    } catch (_) {}
    return out;
  }
  function computeDay(date, ctx) {
    const empty = {
      date: date || '',
      cars: [],
      owner: { sales: 0, expense: 0, hours: 0 },
      poolSales: 0,
      poolHours: 0,
      reservePool: 0,
      reserveOwner: 0,
      hourly: 0,
      staff: [],
      staffTotal: 0,
      ownerShare: 0,
    };
    try {
      const Payroll = _need('DaikoPayroll', './daiko-payroll.js');
      if (!Payroll || !ctx) return empty;
      const inp = dayInput(date, ctx);
      const r = Payroll.compute(inp, settingsOn(ctx, date));
      arr(r.staff).forEach(function (s, i) {
        const src = inp.staff[i];
        if (src) {
          s.employee_id = src.employee_id;
          s.car = src.car;
        }
      });
      const adj = (ctx.adjByDate && ctx.adjByDate[date]) || [];
      let teate = 0;
      let koujo = 0;
      adj.forEach(function (a) {
        if (a.kind === 'koujo') koujo += a.yen;
        else teate += a.yen;
      });
      r.adj = adj;
      r.teate = teate;
      r.koujo = koujo;
      if (teate || koujo) {
        r.staffTotal = n(r.staffTotal) + teate - koujo;
        r.ownerShare = n(r.ownerShare) - teate + koujo;
      }
      r.date = date || '';
      r.cars = inp.cars;
      r.owner = inp.owner;
      return r;
    } catch (_) {
      return empty;
    }
  }
  function report(dates, ctx) {
    const out = {
      dates: [],
      cars: [],
      carsZen: [],
      days: {},
      employees: [],
      poolSalesTotal: 0,
      poolHoursTotal: 0,
      reserveTotal: 0,
      reserveOwnerTotal: 0,
      uriageZen: 0,
      staffTotalAll: 0,
      ownerShareTotal: 0,
      meisaiGai: [],
      harai: 0,
      nokori: 0,
    };
    try {
      if (!ctx) return out;
      const ds = arr(dates).filter(function (d) {
        return typeof d === 'string' && d;
      });
      out.dates = ds;
      out.cars = carsOf(ctx, ds);
      out.carsZen = carsOf(ctx);
      const byEmp = {};
      const active = arr(ctx.employees);
      active.forEach(function (e) {
        byEmp[e.employee_id] = {
          employee_id: e.employee_id,
          name: e.name || '',
          role: e.role || '',
          cells: [],
          totalPay: 0,
          totalHours: 0,
          workedDays: 0,
          kasegi: 0,
          teate: 0,
          koujo: 0,
          adj: [],
          kasan: 0,
          nikkyuHi: 0,
          wariHi: 0,
          yakanHi: 0,
        };
      });
      ds.forEach(function (date) {
        const day = computeDay(date, ctx);
        out.days[date] = day;
        out.poolSalesTotal += n(day.poolSales);
        out.poolHoursTotal += n(day.poolHours);
        out.reserveTotal += n(day.reservePool);
        out.reserveOwnerTotal += n(day.reserveOwner);
        out.uriageZen +=
          n(day.ownerShare) + n(day.staffTotal) + n(day.reservePool) + n(day.reserveOwner);
        out.staffTotalAll += n(day.staffTotal);
        out.ownerShareTotal += n(day.ownerShare);
        const salesByDev = {};
        arr(day.cars).forEach(function (c) {
          salesByDev[c.device_id] = n(c.sales) - n(c.expense);
        });
        const ownId = (ctx.settings && ctx.settings.ownerDeviceId) || '';
        if (ownId && day.owner && (n(day.owner.sales) || n(day.owner.expense)))
          salesByDev[ownId] = n(day.owner.sales) - n(day.owner.expense);
        const payByEmp = {};
        arr(day.staff).forEach(function (s) {
          payByEmp[s.employee_id] = s;
        });
        active.forEach(function (e) {
          const s = payByEmp[e.employee_id];
          const worked = !!s && n(s.hours) > 0;
          const row = byEmp[e.employee_id];
          row.cells.push({
            date: date,
            worked: worked,
            pay: worked ? s.pay : null,
            hours: worked ? s.hours : null,
            usedFloor: worked ? !!s.usedFloor : null,
            car: worked ? s.car : '',
            carSales: out.cars.map(function (c) {
              if (!worked) return null;
              const v = salesByDev[c.device_id];
              return v === undefined || v === 0 ? null : v;
            }),
            poolHours: worked ? n(day.poolHours) : null,
          });
          if (worked) {
            row.totalPay += n(s.pay);
            row.kasegi += n(s.pay);
            row.kasan += n(s.kasan);
            if (n(s.nikkyu) > 0) row.nikkyuHi += 1;
            if (s.wariMult && s.wariMult !== 1) row.wariHi += 1;
            if (n(s.yakanRatio) > 0) row.yakanHi += 1;
            row.totalHours += n(s.hours);
            row.workedDays += 1;
          }
        });
        arr(day.adj).forEach(function (a) {
          const row = byEmp[a.employee_id];
          if (!row) {
            out.meisaiGai.push({
              date: date,
              employee_id: a.employee_id,
              kind: a.kind,
              yen: a.yen,
            });
            return;
          }
          row.adj.push({ date: date, kind: a.kind, label: a.label, yen: a.yen, adj_id: a.adj_id });
          if (a.kind === 'koujo') {
            row.koujo += a.yen;
            row.totalPay -= a.yen;
          } else {
            row.teate += a.yen;
            row.totalPay += a.yen;
          }
        });
      });
      const owari = ds.reduce(function (a, d) {
        return d > a ? d : a;
      }, '');
      out.employees = active
        .filter(function (e) {
          const row = byEmp[e.employee_id];
          const aru = !!row && (row.workedDays > 0 || row.adj.length > 0);
          if (e.active !== false) return aru || hajimatteIru(ctx, e.employee_id, owari);
          return aru;
        })
        .map(function (e) {
          return byEmp[e.employee_id];
        });
      out.harai = haraiGoukei(out);
      out.nokori = nokoriGaku(out);
    } catch (_) {}
    return out;
  }
  function haraiGaku(totalPay) {
    return Math.round(n(totalPay));
  }
  function haraiGoukei(rep) {
    return arr(rep && rep.employees).reduce(function (a, e) {
      return a + haraiGaku(e && e.totalPay);
    }, 0);
  }
  function nokoriGaku(rep) {
    if (!rep) return 0;
    return n(rep.ownerShareTotal) + n(rep.staffTotalAll) - haraiGoukei(rep);
  }
  function hiNoZure(e) {
    if (!e) return false;
    let s = 0;
    arr(e.cells).forEach(function (c) {
      if (c && c.pay !== null && c.pay !== undefined) s += Math.round(n(c.pay));
    });
    s += Math.round(n(e.teate)) - Math.round(n(e.koujo));
    return s !== haraiGaku(e.totalPay);
  }
  const HI_ZURE_JI =
    '日ごとの額は1円未満を丸めて出しています（合計は丸める前の額から出しています）';
  function meisaiGaiJi(kensu) {
    return kensu > 0
      ? '明細に載らない手当・控除が' + kensu + '件あります（合計に入れていません）'
      : '';
  }
  function manualAsShifts(manualDays) {
    const shifts = [];
    const edits = [];
    try {
      arr(manualDays).forEach(function (m) {
        if (!m || !m.work_date || !m.device_id) return;
        const id = 'manual:' + m.work_date + ':' + m.device_id;
        shifts.push({
          shift_id: id,
          device_id: m.device_id,
          started_at: m.work_date + 'T20:00:00+09:00',
          fare_total_yen: n(m.sales_yen),
          trip_count: n(m.trip_count),
          total_distance_m: n(m.total_distance_m),
          actual_total_m: n(m.actual_total_m),
          isManual: true,
        });
        edits.push({
          shift_id: id,
          toll_yen: n(m.toll_yen),
          bridge_yen: n(m.bridge_yen),
          other_yen: n(m.other_yen),
          expenses: m.expenses && typeof m.expenses === 'object' ? m.expenses : {},
          hours: n(m.hours),
          isManual: true,
        });
      });
    } catch (_) {}
    return { shifts: shifts, edits: edits };
  }
  const api = {
    JST_OFFSET_MIN: JST_OFFSET_MIN,
    manualAsShifts: manualAsShifts,
    dateOf: dateOf,
    carHoursOf: carHoursOf,
    normSettings: normSettings,
    yakuNoNa: yakuNoNa,
    buildCtx: buildCtx,
    empOn: empOn,
    hajimeOf: hajimeOf,
    hajimatteIru: hajimatteIru,
    settingsOn: settingsOn,
    carsOf: carsOf,
    kirokuAru: kirokuAru,
    ownerInSlip: ownerInSlip,
    dayInput: dayInput,
    computeDay: computeDay,
    report: report,
    haraiGaku: haraiGaku,
    haraiGoukei: haraiGoukei,
    nokoriGaku: nokoriGaku,
    hiNoZure: hiNoZure,
    HI_ZURE_JI: HI_ZURE_JI,
    meisaiGaiJi: meisaiGaiJi,
  };
  if (global) global.PayrollDaily = api;
  if (typeof module !== 'undefined' && typeof module.exports !== 'undefined') {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
