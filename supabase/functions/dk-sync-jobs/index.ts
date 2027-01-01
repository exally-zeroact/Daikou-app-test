// supabase/functions/dk-sync-jobs
// ★メーターの実績(勤務・代行)を受け取って倉庫に入れる (2026-07-31)★
//   事務所機能(売上/請求/給料/集計)の入口。
//
//   入力(POST JSON): { url_token, device_id, shifts:[{ start_time, end_time, ..., trips:[...] }] }
//   出力: { ok:true, accepted:[start_time...] } | { ok:false, reason }
//
//   ▼設計の要点
//     ・会社は url_token で引く(ドライバー端末はログインを持たないため。dk-issue-license と同じ考え方)。
//     ・★その端末が本当にその会社の端末か(dk_company_devices)を必ず確認する★=よそからの書き込みを拒む。
//     ・同じ勤務を何度送られても増えない(冪等)。鍵 = (company_id, device_id, started_at)。
//     ・代行(trip)は勤務ごとに入れ直す(seq で一意)=送り直しで重複しない。
//     ・★未払い(status='off')でもデータは受け取る★。データを人質にしない(締めは別の層でやる)。
//     ・値は一切いじらない。メーターが確定した距離・料金をそのまま保存する。
// ★★2026-09-29 版を x.y.z まで 固定した★★
//   前は `@2` だった。★ソースが 1バイトも 同じでも、配り直すだけで
//   借り物が 入れ替わる★（実測 2026-09-29: 配ってある 中身は 2.116.0 /
//   今 esm.sh が @2 に 返すのは 2.117.2（9/25 公開））。
//   しかも ★戻す 口が 無い★（/functions/<slug>/versions は 404）。
//   会社の 決まりとも 一致：[[feedback_cdn_version_must_be_pinned]]
//   ★今 動いている 物と 同じ 版に 固定する★（上げるなら 別の日に 測ってから）
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.116.0';
// ★請求書アプリに入れる行を作る所（テストが同じ物を触れるよう外出し）★
import {
  buildMeisaiRows,
  businessDate,
  planMeisaiHazushi,
  planMeisaiWrite,
  planJimushoModoshi,
  planJouhaModoshi,
  planJushoMamori,
  shiharaiKubun,
  denshiMeterYen,
  torikeshiZaseki,
} from './meisai-row.js';

const MAX_SHIFTS = 50; // 1リクエストの勤務上限
const MAX_TRIPS = 300; // 勤務1件あたりの代行上限
const MAX_WAYPOINTS = 50;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' },
  });
}

function isNum(v: unknown): v is number {
  return typeof v === 'number' && isFinite(v);
}

function toIso(ms: unknown): string | null {
  if (!isNum(ms) || ms <= 0) return null;
  try {
    return new Date(ms).toISOString();
  } catch (_) {
    return null;
  }
}

function str(v: unknown): string {
  return typeof v === 'string' ? v.slice(0, 300) : '';
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'content-type, authorization, apikey',
        'access-control-allow-methods': 'POST, OPTIONS',
      },
    });
  }
  if (req.method !== 'POST') return json({ ok: false, reason: 'method' }, 405);

  let input: { url_token?: string; device_id?: string; shifts?: unknown[] };
  try {
    input = await req.json();
  } catch {
    return json({ ok: false, reason: 'bad_json' }, 400);
  }

  const url_token = (input.url_token || '').trim();
  const device_id = (input.device_id || '').trim();
  const shifts = Array.isArray(input.shifts) ? input.shifts : [];
  if (!url_token || !device_id) return json({ ok: false, reason: 'missing' }, 400);
  if (!shifts.length) return json({ ok: true, accepted: [] });
  if (shifts.length > MAX_SHIFTS) return json({ ok: false, reason: 'too_many' }, 400);

  // ★直しの履歴（⑦・2026-11-08）★ 倉庫の 仕掛け daikome.dk_naoshi_kiroku() は service_role の 書き込みを
  //   頭 x-dk-dare で「誰が」と 残す＝運転手の 端末の 送りは device:<device_id>。
  //   ★頭は ASCII だけ★（日本語の 端末名が 来ると fetch が 投げて 送りが 止まる）＝encodeURIComponent で 包む。
  //   書き込みは 下の 端末の 確かめ（unknown_device）を 通った 後だけ＝偽の 名前は 残らない。
  const sb = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    {
      global: {
        headers: { 'x-dk-dare': ('device:' + encodeURIComponent(device_id)).slice(0, 200) },
      },
    }
  );

  // 会社を引く(service_role = RLSバイパス)。owner_id は請求書アプリへの橋渡しに使う。
  const { data: co, error: coErr } = await sb
    .from('dk_companies')
    // ★2026-08-09: 地元の市(home_city)も取る★
    //   請求書の行き先を「今治市は落として町名だけ／市外は市名を付ける」で書くため。
    //   空なら meisai-row.js の既定（今治市）が効く。
    .select('company_id, owner_id, home_city')
    .eq('url_token', url_token)
    .maybeSingle();
  if (coErr) return json({ ok: false, reason: 'db_error' }, 500);
  if (!co) return json({ ok: false, reason: 'invalid_url' }, 404);

  // ★その端末がこの会社の端末として登録されているかを確認(よそからの書き込みを拒む)★
  const { data: dev } = await sb
    .from('dk_company_devices')
    .select('device_id')
    .eq('company_id', co.company_id)
    .eq('device_id', device_id)
    .maybeSingle();
  if (!dev) return json({ ok: false, reason: 'unknown_device' }, 403);

  // ★事務所で 付けた「車の札」を 取る (2026-09-03・司さん)★
  //   請求書アプリの 一覧は extra の dk_car / dk_car_no で ★車ごとに 分けて 早い順★に 並べる。
  //   ★これが 無いと 全部「手で入れた分」に まとめられる★（2026-08-25以降 実際に そうなっていた）。
  //   ★取れなくても 送信は 絶対に 止めない★＝札が 無いだけ（今までどおり 入る）。
  const { data: lbl } = await sb
    .from('dk_device_labels')
    .select('label, sort_order')
    .eq('company_id', co.company_id)
    .eq('device_id', device_id)
    .maybeSingle();
  const carLabel = (lbl?.label as string | null) || null; // 車の名前（例 4987）
  const carNo = (lbl?.sort_order as number | null) ?? null; // 事務所で決めた並び順

  const accepted: number[] = [];
  const meisai: string[] = []; // 請求書アプリへ入れた/入れなかった理由
  let torikeshiTobashita = 0; // 取消を 入れられず／読めず 受け取らなかった 勤務の 数（返事に 出す）

  shiftLoop: for (const raw of shifts) {
    const s = raw as Record<string, unknown>;
    const startedAt = toIso(s?.start_time);
    if (!startedAt) continue; // 識別できない勤務は飛ばす(残りは処理する)

    try {
      // ★★取り消した 乗車（TORIKESHI 件2・2026-12-18）★★ 定め＝reports/daikome_torikeshi_v8_2edge.md §2・§4〜§7
      //   取消は 別の 欄 shift.torikeshi_trips で 来る（trips[] は 生きている 乗車だけ）。★推し量らない★（§1）
      //   送られた 取消が 在れば 倉庫の 関数で 入れる（1つの 取引で 事務所の 直しも 外す）／無ければ 倉庫の 取消を 読む。
      //   どちらも 転んだら この 勤務は 受け取らない（端末が 送り直す・入れるのは 1回だけ＝2回目の 外しは 無い）。
      //   取消が 1つも 無い 勤務は ★今までと 1バイトも 同じ 道★（sT＝s）。
      const okuriTorikeshi = (Array.isArray(s.torikeshi_trips) ? s.torikeshi_trips : [])
        .filter(
          (t): t is Record<string, unknown> =>
            !!t && typeof t === 'object' && isNum((t as Record<string, unknown>).trip_start_ms)
        )
        .slice(0, MAX_TRIPS);
      let kuraTorikeshi: Record<string, unknown>[] = [];
      if (okuriTorikeshi.length) {
        const { data: tk, error: tkErr } = await sb.rpc('dk_torikeshi_ireru', {
          p_company: co.company_id,
          p_device: device_id,
          p_started: startedAt,
          p_rows: okuriTorikeshi.map((t) => ({
            trip_start_ms: Math.round(t.trip_start_ms as number),
            distance_m: isNum(t.distance_m) ? Math.round(t.distance_m) : null,
            fare_yen: isNum(t.fare_yen) ? Math.round(t.fare_yen) : null,
            customer_name: str(t.customer_name),
            payment_type: ['invoice', 'denshi', 'cash'].includes(t.payment_type as string)
              ? t.payment_type
              : null,
            torikeshi_at: isNum(t.torikeshi_at)
              ? toIso(t.torikeshi_at)
              : typeof t.torikeshi_at === 'string' && isFinite(Date.parse(t.torikeshi_at))
                ? new Date(Date.parse(t.torikeshi_at)).toISOString()
                : null,
          })),
        });
        if (tkErr || !Array.isArray(tk)) {
          torikeshiTobashita++;
          console.warn(
            '[dk-sync-jobs] ' +
              device_id +
              ' 取消を 入れられず 受け取らない: ' +
              String(tkErr?.message || tkErr || 'not array').slice(0, 120)
          );
          continue;
        }
        kuraTorikeshi = tk as Record<string, unknown>[];
      } else {
        const { data: tk, error: tkErr } = await sb
          .from('dk_torikeshi_mado')
          .select('trip_start_ms, distance_m, fare_yen, payment_type')
          .eq('company_id', co.company_id)
          .eq('device_id', device_id)
          .eq('shift_started_at', startedAt);
        if (tkErr || !Array.isArray(tk)) {
          torikeshiTobashita++;
          console.warn(
            '[dk-sync-jobs] ' +
              device_id +
              ' 取消を 読めず 受け取らない: ' +
              String(tkErr?.message || tkErr || 'not array').slice(0, 120)
          );
          continue;
        }
        kuraTorikeshi = tk as Record<string, unknown>[];
      }
      const torikeshiAru = okuriTorikeshi.length > 0 || kuraTorikeshi.length > 0;
      // 席（MERGE RULE・端末と 同じ 1本）。300席で 切る。取消の 席は dk_trips・明細・戻し・電子決済に 入れない（§6）
      let sT: Record<string, unknown> = s;
      let torikeshiSeqs: number[] = [];
      let furui = { n: 0, fare: 0, m: 0 }; // 倉庫で 取消なのに trips[] に 生きて 来た 古い 写し（§7）
      if (torikeshiAru) {
        const ikiRaw = (
          Array.isArray(s.trips) ? (s.trips as Record<string, unknown>[]) : []
        ).filter((t) => t && isNum(t.distance_m) && isNum(t.fare_yen));
        const zaseki = torikeshiZaseki({
          trips: ikiRaw,
          torikeshi: okuriTorikeshi,
          kiroku: kuraTorikeshi,
        }).slice(0, MAX_TRIPS);
        const iki: Record<string, unknown>[] = [];
        for (const z of zaseki) {
          if (!z.torikeshi) {
            iki.push({ ...(z.item as Record<string, unknown>), seq: z.seq });
            continue;
          }
          torikeshiSeqs.push(z.seq);
          if (z.kara === 'trip') {
            // ★端末の 合計は この 乗車を 含む（件3 の 端末は 取消を 合計から 外して 送る＝ここに 来るのは 古い 写しだけ）★
            const t = z.item as Record<string, unknown>;
            furui = {
              n: furui.n + 1,
              fare: furui.fare + Math.round(t.fare_yen as number),
              m: furui.m + (t.distance_m as number),
            };
          }
        }
        sT = { ...s, trips: iki };
        meisai.push(
          'torikeshi:' + torikeshiSeqs.length + '席' + (furui.n ? '/古い写し' + furui.n : '')
        );
      }
      // ★★事務所が 直した 額を 先に 読む★★ 2026-10-22（meisai-row.js の planJimushoModoshi に 訳）
      //   ★入れる 前に 読む★（対立役 止1：入れ直した 後で 戻すと、戻しが 転んだ 時に 古い 額の まま
      //   accepted に なり 二度と 直らない）＝読めなければ この 勤務は 受け取らない（端末が 送り直す・冪等）。
      //   乗車は 最初から 使う 額で 1回だけ 入れ、業務の 合計にも その 差だけ 足す（途中の 形を 残さない）。
      //   dk_shift_edits.uriage_yen（給料の 画面の 直し）には 触らない＝後から 直した 売上を 外さない。
      const shiftStartMs = isNum(s.start_time) ? s.start_time : 0;
      const rawTrips0 = Array.isArray(sT.trips) ? (sT.trips as Record<string, unknown>[]) : [];
      const tripsKiroku = rawTrips0
        .filter((t) => t && isNum(t.distance_m) && isNum(t.fare_yen))
        .slice(0, MAX_TRIPS)
        .map((t, i) => {
          // ★始めの 時刻（ms）★ 2026-12-21 JOUHA＝dk_trips.started_at に 入るのと 同じ 値（toIso を 通す）
          const st = toIso(t.start_time);
          return {
            seq: isNum(t.seq) ? Math.round(t.seq) : i + 1,
            fare_yen: Math.round(t.fare_yen as number),
            customer_name: str(t.customer_name),
            // ★PayPay（denshi）も 運ぶ★ 2026-12-15 B6（ここで 現金に 倒すと 電子決済に 足せない）
            payment_type: shiharaiKubun(t),
            started_ms: st ? Date.parse(st) : null,
          };
        });
      // ★現金に 戻した 代行の 行を 外す／請求書払いに 戻ったら 戻す（2026-10-12）★
      //   入れる・直す より 先に 走らせる（戻した 行を 下の 直しが そのまま 直せる）
      //   ★明細の 先読みより も 前★ 2026-10-22（対立役 直A：後だと、現金→請求書払いに 戻した 乗車は 先読みの
      //   時点で まだ 消した 行に 見え、事務所が 直した 額が 売上に 乗らないまま 確定した）
      const hazushiKekka = await hazushiMeisai(
        sb,
        co.owner_id as string | null,
        device_id,
        sT,
        torikeshiSeqs
      );
      meisai.push(hazushiKekka);
      // ★外しが 転んだ（読めない・書けなかった）勤務は 受け取らない★ 2026-10-22（対立役 止2：受け取ると 端末は
      //   二度と 送らず、現金で 払った 客に 請求書の 行が 残る）＝端末が 送り直す（外しは 何度 走っても 同じ 形）
      if (hazushiKekka.startsWith('hazushi-error') || hazushiKekka.includes('件 書けなかった')) {
        console.warn(
          '[dk-sync-jobs] ' + device_id + ' 外しが 転んだので 受け取らない: ' + hazushiKekka
        );
        continue;
      }
      let modoshi: { bySeq: Record<string, number>; sa: number } = { bySeq: {}, sa: 0 };
      const seikyuRefs = tripsKiroku
        .filter((t) => t.payment_type === 'invoice' && t.customer_name)
        .map((t) => `${device_id}:${shiftStartMs}:${t.seq}`);
      if (co.owner_id && seikyuRefs.length) {
        const { data: mRows, error: mErr } = await sb
          .from('meisai')
          .select('id, amount, extra, deleted_at')
          .eq('user_id', co.owner_id as string)
          .in('extra->>dk_ref', seikyuRefs);
        if (mErr) {
          meisai.push('modoshi:明細を 読めない＝この 勤務は 受け取らない（送り直し待ち）');
          // ★関数の ログに 残す★（返事の 字は 端末が 読まない＝誰にも 見えない・対立役 軽1）
          console.warn(
            '[dk-sync-jobs] ' +
              device_id +
              ' 明細を 読めず 受け取らない: ' +
              String(mErr.message || mErr).slice(0, 120)
          );
          continue;
        }
        modoshi = planJimushoModoshi({
          deviceId: device_id,
          shiftStartMs,
          trips: tripsKiroku,
          meisai: mRows || [],
        });
        if (Object.keys(modoshi.bySeq).length)
          meisai.push('modoshi:事務所の 額を 守った ' + Object.keys(modoshi.bySeq).length + '件');
      }
      // ★★事務所が 乗車の 履歴で 直した 現金・PayPay の 額（R1〜R5）★★ 2026-12-21 JOUHA
      //   紙＝reports/daikome_jimusho_jouha_rireki_v3c.md・_v4.md（受け口の 順）。表＝daikome.dk_jouha_naoshi（窓 public）
      //   R1 その 勤務の 行を 読む（updated_at 込み）。読めない＝受け取らない（勤務・乗車は まだ 書いていない）
      //   R2 planJouhaModoshi で「効かせる／消す」
      //   R3 ★書く 前に★「消す」を 鍵＋読んだ updated_at で 消す。足りない・転んだ＝R1 から やり直し（1回）・2回目も＝受け取らない
      //   R4 勤務と 乗車を 書く（効かせる 額は 請求書の 戻しと 重ねる＝seq は 別の 乗車）
      //   R5 行を もう一度 読む。R1 から R3 で 消した 行を 除いた 物と 違う＝R1 から やり直し（1回）・2回目も＝受け取らない
      //   fare_total_yen が 数で ない 送り（古い 端末）は 表を 効かせない・消さない（関数が no_total で 作らせない）
      const jouhaKiku = isNum(s.fare_total_yen);
      let jouhaOk = false;
      let jouhaN = 0;
      let tripsM: Record<string, unknown>[] = [];
      for (let kai = 0; kai < 2; kai++) {
        const r1 = await jouhaYomu(sb, co.company_id as string, device_id, startedAt);
        if (!r1.ok) {
          console.warn(
            '[dk-sync-jobs] ' + device_id + ' 乗車の 直しを 読めず 受け取らない: ' + r1.why
          );
          break;
        }
        const jp = jouhaKiku
          ? planJouhaModoshi(tripsKiroku, r1.rows)
          : { bySeq: {} as Record<string, number>, sa: 0, kesu: [] as JouhaGyou[] };
        let keshita = new Set<string>();
        if (jp.kesu.length) {
          const k = await jouhaKesu(sb, co.company_id as string, device_id, startedAt, jp.kesu);
          keshita = k.keshita;
          if (!k.ok) {
            console.warn(
              '[dk-sync-jobs] ' +
                device_id +
                ' 乗車の 直しを 消せず（' +
                (kai + 1) +
                '回目）: ' +
                k.why
            );
            continue;
          }
        }
        // 請求書の 戻し（明細）と 乗車の 履歴の 直しを 重ねる（同じ seq は 来ない＝請求書と 現金・PayPay は 別の 乗車）
        const bySeq: Record<string, number> = { ...modoshi.bySeq, ...jp.bySeq };
        const sa = modoshi.sa + jp.sa;
        jouhaN = Object.keys(jp.bySeq).length;
        // 勤務を入れる/更新する(冪等・鍵は company+device+開始時刻)
        const { data: shiftRow, error: sErr } = await sb
          .from('dk_shifts')
          .upsert(
            {
              company_id: co.company_id,
              device_id,
              started_at: startedAt,
              ended_at: toIso(s.end_time),
              elapsed_sec: isNum(s.elapsed_sec) ? Math.round(s.elapsed_sec) : null,
              total_distance_m: isNum(s.total_distance_m) ? s.total_distance_m : null,
              // ★古い 写し（倉庫で 取消・trips[] に 生きて 来た）の 分を 引く★ TORIKESHI §7（無ければ 今と 同じ 値）
              actual_total_m: isNum(s.actual_total_m)
                ? Math.max(0, s.actual_total_m - furui.m)
                : null,
              empty_distance_m: isNum(s.empty_distance_m) ? s.empty_distance_m + furui.m : null,
              // ★事務所が 直した 乗車の 差だけ 足す★（戻しの 無い 勤務は 端末の 値の まま＝今と 同じ）
              fare_total_yen: isNum(s.fare_total_yen)
                ? Math.max(0, Math.round(s.fare_total_yen) - furui.fare) + sa
                : null,
              trip_count: isNum(s.trip_count)
                ? Math.max(0, Math.round(s.trip_count) - furui.n)
                : null,
              // ★★見えなかった分（後から「本当に 走ったか」を 確かめる為）★★ 2026-09-01
              //   ★ここで 落としていました★… 画面側(js/job-sync.js)は 送っていたのに、
              //   この 関数が ★列を 名指しで 組み直す★ので ★黙って 捨てられていました★。
              //   ★料金・距離には 一切 効きません★（記録するだけ・無ければ null）
              mienai_kaisuu: isNum(s.mienai_kaisuu) ? Math.round(s.mienai_kaisuu) : null,
              mienai_byou: isNum(s.mienai_byou) ? s.mienai_byou : null,
              mienai_m: isNum(s.mienai_m) ? s.mienai_m : null,
              // ★メーターで PayPay を 押した 分★ 2026-12-15 B9（fare_total と 同じ 1行・同じ 1回で 書く＝組が ずれない）
              //   乗車に 入れるのと 同じ 絞り・同じ 額（事務所の 戻しを 当てた 後）。古い 端末は 0。
              denshi_meter_yen: denshiMeterYen(tripsKiroku, bySeq),
            },
            { onConflict: 'company_id,device_id,started_at' }
          )
          .select('shift_id')
          .single();
        if (sErr || !shiftRow) continue shiftLoop;

        // 代行を入れ直す(送り直しでも重複しない)
        const rawTrips = Array.isArray(sT.trips) ? (sT.trips as Record<string, unknown>[]) : [];
        const trips = rawTrips
          .filter((t) => t && isNum(t.distance_m) && isNum(t.fare_yen))
          .slice(0, MAX_TRIPS)
          .map((t, i) => ({
            shift_id: shiftRow.shift_id,
            company_id: co.company_id,
            seq: isNum(t.seq) ? Math.round(t.seq) : i + 1,
            distance_m: t.distance_m as number, // ★そのまま★
            // ★そのまま(円は整数)★・事務所が 直した 乗車だけ 明細の 額（planJimushoModoshi）／乗車の 履歴で 直した 額（planJouhaModoshi）
            fare_yen:
              bySeq[String(isNum(t.seq) ? Math.round(t.seq) : i + 1)] ??
              Math.round(t.fare_yen as number),
            // 掛け先(請求書払い)。変な支払区分は現金に倒す。
            customer_id: typeof t.customer_id === 'string' && t.customer_id ? t.customer_id : null,
            customer_name: str(t.customer_name),
            // ★誰が乗ったか(会長/社長/専務など)★ 請求書の備考に入り、そこで小計が分かれる
            customer_note: str(t.customer_note),
            payment_type: shiharaiKubun(t), // 請求書／PayPay（denshi）／他は 現金
            started_at: toIso(t.start_time),
            ended_at: toIso(t.end_time),
            start_address: str(t.start_address),
            end_address: str(t.end_address),
            waypoints: Array.isArray(t.waypoints) ? t.waypoints.slice(0, MAX_WAYPOINTS) : [],
          }));

        // ★前の 行の 町名入りの 地名を 残す★ 2026-10-24（古い 版の 端末が 送り直す「○○市 付近」で 直した 地名を 戻さない）
        //   読めない 時は この 勤務を 受け取らない（次の 送り直しで また 来る）＝黙って 戻さない
        const { data: maeTrips, error: mErr } = await sb
          .from('dk_trips')
          .select('seq,start_address,end_address,waypoints')
          .eq('shift_id', shiftRow.shift_id);
        if (mErr) continue shiftLoop;
        tripsM = planJushoMamori(maeTrips || [], trips);

        // 同じ勤務の古い代行を消してから入れる = 件数が減る訂正にも追随できる
        await sb.from('dk_trips').delete().eq('shift_id', shiftRow.shift_id);
        if (tripsM.length) {
          const { error: tErr } = await sb.from('dk_trips').insert(tripsM);
          if (tErr) continue shiftLoop; // 代行が入らなかった勤務は「受け取った」と言わない=次回再送
        }
        // R5 読み直し（間に 事務所が 直した＝R4 が 上書きした かも しれない）
        const r5 = await jouhaYomu(sb, co.company_id as string, device_id, startedAt);
        if (!r5.ok) {
          console.warn(
            '[dk-sync-jobs] ' + device_id + ' 乗車の 直しを 読み直せず 受け取らない: ' + r5.why
          );
          break;
        }
        if (jouhaOnaji(r1.rows, keshita, r5.rows)) {
          jouhaOk = true;
          break;
        }
        console.warn(
          '[dk-sync-jobs] ' + device_id + ' 乗車の 直しが 間に 変わった（' + (kai + 1) + '回目）'
        );
      }
      if (!jouhaOk) {
        meisai.push('jouha:乗車の 直しと 合わせられない＝この 勤務は 受け取らない（送り直し待ち）');
        continue;
      }
      if (jouhaN) meisai.push('jouha:事務所の 額を 守った ' + jouhaN + '件');

      // ★請求書アプリ(代行請求書)の明細に流し込む (2026-08-01・司さん承認)★
      //   請求書払いの代行だけ。会社を選ばなかった代行(現金)は入れない。
      //   ・重複しない鍵 dk_ref = 端末:勤務開始:何件目 (再送で trip_id が変わっても変わらない)
      //   ・★既に入っている行には一切触らない★=事務所が後から書いた備考/人数を絶対に消さない
      //   ・失敗しても勤務の受け取りは取り消さない(明細は次回の再送で入る)
      //   ★2026-08-05 「なぜ入れなかったか」を返すようにした★
      //     入らない理由が7通りあるのに、全部 return で黙って抜けていたので
      //     ★立てたのに入らない時に、どこで止まったか分からなかった★（実際に踏んだ）。
      //     返事に出しておけば、事務所からでも1回叩けば理由が読める。
      meisai.push(
        await pushToInvoiceApp(
          sb,
          co.owner_id as string | null,
          device_id,
          s,
          // ★明細には 端末から 届いた 元の 額を 渡す★ 2026-10-22（事務所の 額を 渡すと 印 dk_meter_yen が
          //   事務所の 額に 進み、次の 送り直しで「運転手が 直した」と 読まれて 端末の 額に 戻る）
          tripsM.map((t) => {
            const k = tripsKiroku.find((x) => x.seq === t.seq);
            return k ? { ...t, fare_yen: k.fare_yen } : t;
          }),
          (co.home_city as string | null) || null, // ★地元の市★
          carLabel, // ★車の名前★ 2026-09-11（渡し忘れていた）
          carNo // ★並び順★
        )
      );

      accepted.push(s.start_time as number);
    } catch (_) {
      // この勤務は諦めて次へ(1件の失敗で全部を落とさない)
      continue;
    }
  }

  // 取消で 受け取らなかった 勤務の 数（0 の 時は 今と 同じ 返事）
  if (torikeshiTobashita)
    return json({ ok: true, accepted, meisai, torikeshi_tobashita: torikeshiTobashita });
  return json({ ok: true, accepted, meisai });
});

// ★★現金に 戻した 代行の 行を 外す（2026-10-12）★★
//   決めは meisai-row.js の planMeisaiHazushi（試験が 同じ 物を 触る）。ここは 読んで 書くだけ。
//   ・外した 記録は ダイコメ側の 表 dk_meisai_hazushi（請求書アプリの 保存で 消えない 所）
//   ・請求書を 出した 月は 外さない・戻さない（司さんの 決め待ち）＝止めた 数を 返事に 出す
//   ・何が 起きても 勤務の 受け取りは 止めない
async function hazushiMeisai(
  sb: ReturnType<typeof createClient>,
  ownerId: string | null,
  deviceId: string,
  shift: Record<string, unknown>,
  torikeshiSeqs: number[] = [] // 取り消した 席の seq＝いつも 外す・戻さない（TORIKESHI §6）
): Promise<string> {
  try {
    if (Deno.env.get('DK_MEISAI_AUTOPUSH') !== '1') return 'hazushi-off';
    if (!ownerId) return 'hazushi-skip:会社がアカウント登録していない';
    const shiftStart = isNum(shift.start_time) ? shift.start_time : 0;
    if (!shiftStart) return 'hazushi-skip:勤務の開始が読めない';
    const raw = Array.isArray(shift.trips) ? (shift.trips as Record<string, unknown>[]) : [];
    const trips = raw
      .filter((t) => t && isNum(t.distance_m) && isNum(t.fare_yen))
      .slice(0, MAX_TRIPS)
      .map((t, i) => ({
        seq: isNum(t.seq) ? Math.round(t.seq) : i + 1,
        payment_type: t.payment_type,
        customer_id: t.customer_id === undefined ? undefined : t.customer_id,
        customer_name: t.customer_name,
      }));
    // like の 特別な 字（% _ \）を 逃がす
    const head = `${deviceId}:${shiftStart}:`.replace(/[\\%_]/g, (c) => '\\' + c);
    const { data: exist, error: exErr } = await sb
      .from('meisai')
      .select('id, extra, company, date, deleted_at')
      .eq('user_id', ownerId)
      .like('extra->>dk_ref', head + '%');
    if (exErr)
      return 'hazushi-error:明細を 読めない ' + String(exErr.message || exErr).slice(0, 60);
    if (!exist || !exist.length) return 'hazushi-skip:この 勤務の 行が 無い';
    const ids = exist.map((e: Record<string, unknown>) => e.id as string);
    const { data: log, error: lErr } = await sb
      .from('dk_meisai_hazushi')
      .select('meisai_id, hidden_at')
      .in('meisai_id', ids);
    if (lErr)
      return 'hazushi-error:外した 記録を 読めない ' + String(lErr.message || lErr).slice(0, 60);
    // ★出した 月も 外す・戻す★ 2026-10-22（司さん「よい」）＝請求書（invoices・invoice_no）は 読まない
    const plan = planMeisaiHazushi({
      deviceId,
      shiftStartMs: shiftStart,
      trips,
      existing: exist,
      kiroku: log || [],
      torikeshi: torikeshiSeqs,
    });
    let hazushita = 0;
    let modoshita = 0;
    let ochita = 0;
    for (const h of plan.hides) {
      // ★記録に「端末が 立てる 消した 時刻」を 持たせ、同じ 時刻を 行に 書く★
      //   記録を 先に 書く（記録が 無いまま 消すと 戻せない 行に なる）。
      //   ★記録は 上書きしない★（taiketsu：同じ 端末の 送りが 重なると 記録と 行の 時刻が ずれ、
      //   戻せない 行に なる）。既に 記録が 在れば その 時刻を 使う＝前の 送りで 行の 書きが
      //   落ちて 残った 記録も、重なった 送りも、同じ 時刻で 揃う。
      let ts = new Date().toISOString();
      const { error: e1 } = await sb
        .from('dk_meisai_hazushi')
        .insert({ meisai_id: h.id, dk_ref: h.ref, hidden_at: ts });
      if (e1) {
        if (!/duplicate key|23505/i.test(String(e1.message || e1))) {
          ochita++;
          continue;
        }
        const { data: aru, error: e1b } = await sb
          .from('dk_meisai_hazushi')
          .select('hidden_at')
          .eq('meisai_id', h.id)
          .maybeSingle();
        if (e1b || !aru || !aru.hidden_at) {
          ochita++;
          continue;
        }
        ts = String(aru.hidden_at);
      }
      const { data: kaita, error: e2 } = await sb
        .from('meisai')
        .update({ deleted_at: ts })
        .eq('id', h.id)
        .is('deleted_at', null)
        .select('id');
      if (e2) ochita++;
      else if (kaita && kaita.length) hazushita++; // 0行＝重なった 送りが 先に 外した
    }
    for (const r of plan.restores) {
      // 戻した 時も メーターが 額を 変えた＝時刻の 印（M2a）。extra は 上で 読んだ 行の 物に 足す
      const moto = exist.find((e: Record<string, unknown>) => e.id === r.id);
      const { error: e3 } = await sb
        .from('meisai')
        .update({
          deleted_at: null,
          extra: Object.assign({}, moto && moto.extra, { dk_meter_at: Date.now() }),
        })
        .eq('id', r.id);
      if (e3) {
        ochita++;
        continue;
      }
      const { error: e4 } = await sb.from('dk_meisai_hazushi').delete().eq('meisai_id', r.id);
      if (e4) ochita++; // 残っても 時刻が 合わないので 次の 送りで 捨てる
      modoshita++;
    }
    // 古い 記録（行が 生きている・時刻が 違う＝事務所が 消し直した）は 捨てる
    for (const id of plan.sutekiroku) {
      const { error: e5 } = await sb.from('dk_meisai_hazushi').delete().eq('meisai_id', id);
      if (e5) ochita++;
    }
    // ★版の 印★ 2026-10-22（配ったかの 見張りが 字を 消すだけの 直しを 見分けられる 様に・対立役 直N1）
    const kekka =
      'hazushi-ok(出した月も):' +
      hazushita +
      '件外した/' +
      modoshita +
      '件戻した' +
      (ochita ? '/★' + ochita + '件 書けなかった★' : '');
    // ★返事の 字は 端末が 読まない★（taiketsu）＝関数の ログにも 残す（Supabase の Logs で 読める）
    if (ochita) console.warn('[dk-sync-jobs] ' + deviceId + ' ' + kekka);
    if (!hazushita && !modoshita && !ochita) return 'hazushi-skip:変わっていない';
    return kekka;
  } catch (e) {
    console.warn(
      '[dk-sync-jobs] hazushi-error ' + String((e as Error)?.message || e).slice(0, 120)
    );
    return 'hazushi-error:' + String((e as Error)?.message || e).slice(0, 120);
  }
}

// 代行請求書アプリの `meisai` に、請求書払いの代行を1件1行で入れる。
//   meisai の列: company(会社名) / date / destination(行き先) / amount(金額) / distance(距離) /
//                name(名前) / note(備考) / people(人数) / extra(jsonb・自由項目)
//   ★extra.dk_ref に安定した鍵を入れて二重登録を防ぐ★
async function pushToInvoiceApp(
  sb: ReturnType<typeof createClient>,
  ownerId: string | null,
  deviceId: string,
  shift: Record<string, unknown>,
  trips: Record<string, unknown>[],
  homeCity?: string | null, // ★地元の市（空なら既定 今治市）★
  // ★★2026-09-11 ここが 抜けていました★★
  //   ★2026-09-03 に 車の札を 足した 時、★取る所は 関数の 外・使う所は 中★ に 書いた。
  //   関数の 中からは 外の 変数が 見えない ので
  //   ★請求書へ 入れようと した 瞬間に 必ず 落ちる★。
  //   落ちた 所は「1件 失敗しても 次へ」で 握りつぶされる ので
  //   ★走行データは 今まで通り 入り、明細だけ 黙って 0件★に なっていた。
  //   ⇒ 実測 … 9/3〜9/10 の 請求書払い 24件 45,300円 が 入っていない。
  carLabel?: string | null, // ★車の名前（一覧を 車ごとに 分ける為）★
  carNo?: number | null // ★事務所で 決めた 並び順★
): Promise<string> {
  try {
    // ★★既定オフ (2026-08-01)★★
    //   代行請求書アプリは既に実務で使われていて、明細が1000件超入っている。
    //   司さんは今そこへ「手入力」している。自動投入を同時に走らせると★二重になる★。
    //   よって Edge Function secret `DK_MEISAI_AUTOPUSH=1` を明示的に立てるまで何もしない。
    //   (手入力から自動に切り替える、と決めた時に立てる)
    if (Deno.env.get('DK_MEISAI_AUTOPUSH') !== '1') return 'off:自動投入が立っていない';

    if (!ownerId) return 'skip:会社がアカウント登録していない'; // 請求書アプリ側に置き場が無い
    const invoiceTrips = trips.filter((t) => t.payment_type === 'invoice' && t.customer_name);
    if (!invoiceTrips.length) return 'skip:請求書払いの代行が0件';

    const shiftStart = isNum(shift.start_time) ? shift.start_time : 0;
    const refOf = (t: Record<string, unknown>) => `${deviceId}:${shiftStart}:${t.seq}`;
    const refs = invoiceTrips.map(refOf);

    // 既に入っている分を調べる
    //   ★2026-08-05 「飛ばす」から「中身が違えば直す」に変えた★
    //     メーターの履歴で金額や請求先を後から直せるようにしたため、
    //     飛ばすだけだと★請求書アプリだけ古い金額のまま残る★。
    //     直す時に触るのは金額/距離/請求先/日付/行き先だけ。
    //     ★備考・人数・名前は司さんが書いた物なので絶対に触らない★
    // ★★2026-09-29 対立役に 叩かれて 3つ 直した★★
    //   ①★error を 受ける★ … 前は `const { data: exist } =` だけで 捨てていた。
    //      落ちると exist=null ⇒ 全行 inserts ⇒ ★索引が 1行でも 弾くと 束ごと 失敗★
    //      ⇒ updates も 飛び、しかも 勤務は accepted 済み＝★二度と 送られない★。
    //      書き側の 2箸所は error を 受けているのに ★読み側だけ 非対称★ だった。
    //   ②★人の 絞り（.eq('user_id')）は 外さない★
    //      ★一度 外しかけて 自分で 気づいて 戻した（2026-09-29）★。
    //      `planMeisaiWrite` は ★dk_ref だけ★ で 突き合わせ、直す時は
    //      `update(patch).eq('id', …)` ＝★行の id★ で 書く（user_id は 見ない・patch にも 入らない）。
    //      ⇒ 絞りを 外すと ★A社の 同期が B社の 明細行を 書き換える★ 道が 開く。
    //      索引との 見方の ずれ（索引は 表 全体）は ★下の 1行ずつ insert ＋ 23505 を 数える★
    //      で 受け止める＝★弾かれた行は 飛ばして 数え、残りは 入る★。
    //   ③★note を 取る★ … 下の planMeisaiWrite は cur.note を 見るのに 取っていなかった。
    //      ⇒ いつも undefined ⇒ ★送るたび 備考を 上書きしに 行く★（司さんの 書いた 備考が 消える）。
    const { data: exist, error: exErr } = await sb
      .from('meisai')
      // ★deleted_at も 取る★2026-09-29：本番実測で dk_ref 付き 150行中 ★32行が 消されていた★。
      //   見ていなかったので ★事務所が 消した 32行に 書きに 行っていた★。
      .select('id, extra, company, date, destination, amount, distance, note, deleted_at')
      .eq('user_id', ownerId)
      .in('extra->>dk_ref', refs);
    // ★★読めなかった時の 振る舞いを 変えた（2026-09-29 対立役の 指摘・私も 数え直した）★★
    //   朝に 書いた `return 'error:…'` は ★永久に 欠ける 口★ だった：
    //     昇で accepted は ★返り値を 見ずに 立つ★（上の 210行・2026-08-01 の 決め）ので、
    //     読みが 1回 落ちた 晚の 勤務は ★明細が 空の まま 確定★ に なる。
    //   ★なぜ 今は 止めなくて 良いか★
    //     「二重を 作るより…」と 書いたのは ★一意の 索引が 無かった 頃の 話★。
    //     今は `meisai_dk_ref_uniq`（daikou.meisai の extra->>'dk_ref'）が
    //     本番・テスト 両方に ★当て済み★ なので、二重は DB が 弾く。
    //   ⇒ ★読めなくても 先へ 進む★：全行を insert に 落とし、既に 在る行は 23505 で
    //     弾かれて 数えられる。直し(updates)は ★今の値が 分からないので やらない★。
    //     ＝★何も 入らない★ から ★入るものは 入る★ に 変わる。理由は 返事に 出す。
    const yomeNakatta = exErr ? String(exErr.message || exErr).slice(0, 80) : '';

    // 行を作るのは meisai-row.js（★テストが同じ物を触れるように外に出してある★）
    //
    // ★請求書の日付は「その晩の仕事の日」= 業務開始の日（日本時間）★ 2026-08-05
    //
    //   ★直した穴（司さんの指摘）★
    //     旧: 代行1件ごとの started_at を UTC のまま slice していた。
    //         代行は夜の仕事なので★深夜0時をまたぐと、同じ晩なのに日付が変わる★。
    //         実データで実際に起きていた:
    //           8/4 23:34 の代行 → 8/4  ／  8/5 00:38 の代行 → ★8/5★
    //         ＝★同じ晩の仕事が請求書では2日に分かれる★。
    //         しかも UTC 切りなので、日本時間 朝9時より前は前日の日付になる。
    //     新: ★業務開始(shift.start_time)の日★を日本時間で切って全件に使う。
    //         給料・売上表も同じ切り方（業務開始の日）なので、★3つとも揃う★。
    const bizDate = businessDate(shiftStart as number);
    const rows = buildMeisaiRows({
      ownerId,
      deviceId,
      shiftStartMs: shiftStart as number,
      trips: invoiceTrips,
      homeCity: homeCity || undefined, // ★会社ごとの地元の市★
      carLabel: carLabel || undefined, // ★車の名前（一覧を 車ごとに 分ける為）2026-09-03★
      carNo: carNo === null ? undefined : carNo, // ★事務所で決めた並び順★
    });
    if (!bizDate) return 'skip:業務開始の日付が読めない';
    if (!rows.length) return 'skip:入れる代行が0件';

    const plan = planMeisaiWrite(rows, yomeNakatta ? [] : exist || [], Date.now());
    // ★★2026-09-29 1行ずつ 入れるに 変えた★★
    //   前は 束で 1回 の insert だった。
    //   `daikou.meisai` に dk_ref の unique 索引を 張った（2026-09-29）ので、
    //   ★束の 中の 1行が 弾かれるだけで 束ごと 失敗★ し、
    //   その場で return するので ★下の updates（金額・距離の 直し）も 丸ごと 飛ぶ★。
    //   しかも 勤務は accepted に 入るので ★二度と 送られない＝黙って 欠ける★。
    //   ⇒ ★入れるのは 1行ずつ★。弾かれた 1行だけ 飛ばして 残りは 入れる。
    //   弾かれた数は 返事に 出す（★黙って 消さない★）。
    // ★★2026-09-29 その2＝途中で 抜けない（対立役の 指摘）★★
    //   前は 23505 以外の error で ★その場で return★ していた。
    //   すると ①既に 入れた 行は 残る＝★半分 入った 請求書★
    //         ②★下の updates が 丸ごと 走らない★（金額・距離・請求先の 直しが 全部 消える）
    //         ③それでも 勤務は accepted に 入る ＝ ★二度と 送られず 半分の まま 確定★
    //   束で 入れていた 頃は「全部 入らない」だったが、1行ずつに した 事で
    //   ★見た目が 完成品に なる分 こちらの 方が 危ない★。
    //   ⇒ ★最後まで 回し、updates も 必ず 走らせ、落ちた 数を 返事に 出す★。
    //
    //   ★往復の 上限★ この 関数は verify_jwt:false ＝ 運転手なら 誰でも 叩ける。
    //   MAX_SHIFTS 50 × MAX_TRIPS 300 の 道が 開いている ので 上限を 置く。
    //   実運用の 最悪は 1勤務 8件（本番 実測・平均 2.73件）なので 500 で 足りる。
    const IRE_JOUGEN = 500;
    let hajikareta = 0;
    let shippai = 0;
    let saigoNoWake = '';
    let uchikiri = 0;
    for (const row of plan.inserts) {
      if (uchikiri >= IRE_JOUGEN) {
        saigoNoWake = '上限 ' + IRE_JOUGEN + ' 件で 打ち切った';
        shippai += plan.inserts.length - uchikiri;
        break;
      }
      uchikiri++;
      const { error: iErr } = await sb.from('meisai').insert([row]);
      if (!iErr) continue;
      const msg = String(iErr.message || iErr);
      // 23505 = 索引が 弾いた（既に 在る）… 二重を 作らなかっただけなので 進む
      if (/duplicate key|23505/i.test(msg)) {
        hajikareta++;
        continue;
      }
      shippai++;
      saigoNoWake = msg.slice(0, 100);
    }
    // ★★直しの 輪も 途中で 抜けない（2026-09-29・入れる輪だけ 直して こちらを 忘れていた）★★
    //   入れる輪は 09-29 に 直したのに ★この輪は `return` の まま★ だった。
    //   ★しかも 私の 見張りの 窓が `for (const u of plan.updates)` で 切れていて
    //     この輪を ★一度も 見ていなかった★（門が 自分の 見たい 所だけ 見ていた）。
    //   半分 直した まま accepted ＝★半分の 請求書が 確定★ に なる。
    let naoseNakatta = 0;
    for (const u of plan.updates) {
      const { error: uErr } = await sb.from('meisai').update(u.patch).eq('id', u.id);
      if (!uErr) continue;
      naoseNakatta++;
      saigoNoWake = '直し ' + String(uErr.message || uErr).slice(0, 80);
    }
    if (!plan.inserts.length && !plan.updates.length && !yomeNakatta) return 'skip:変わっていない';
    // ★入れられなかった 数も 必ず 返事に 出す（黙って 済ませない）★
    return (
      'ok:' +
      (plan.inserts.length - hajikareta - shippai) +
      '件入れた/' +
      plan.updates.length +
      '件直した' +
      // ★読めていたのに 23505 ＝★読みで 見えない 行が 在る★（別の 持ち主の 行 等）
      //   索引は 表 全体・読みは .eq('user_id', ownerId) ＝★見る 範囲が 違う★。
      //   その 代行は ★事務所に 一生 出ない★ ので 「既に 在った」と 同じ 箱に 入れない。
      (hajikareta
        ? yomeNakatta
          ? '/★' + hajikareta + '件 既に 在った★'
          : '/★★' + hajikareta + '件 読みで 見えない 行が 在る★★'
        : '') +
      (shippai ? '/★' + shippai + '件 入らなかった: ' + saigoNoWake + '★' : '') +
      (naoseNakatta ? '/★' + naoseNakatta + '件 直せなかった: ' + saigoNoWake + '★' : '') +
      (yomeNakatta ? '/★今の明細を 読めず 入れるだけに した: ' + yomeNakatta + '★' : '')
    );
  } catch (e) {
    // 請求書側で何が起きても、ダイコメの実績受け取りは止めない
    return 'error:' + String((e as Error)?.message || e).slice(0, 120);
  }
}

// ★★事務所が 乗車の 履歴で 直した 額の 表（daikome.dk_jouha_naoshi・窓 public）★★ 2026-12-21 JOUHA
//   紙＝reports/daikome_jimusho_jouha_rireki_v3c.md・_v4.md。決めは meisai-row.js の planJouhaModoshi。
type JouhaGyou = {
  seq: number;
  trip_started_at: string;
  amount: number;
  meter_yen: number;
  updated_at: string;
};
type Sb = ReturnType<typeof createClient>;

// R1・R5：その 勤務の 行を 全部（updated_at 込み）。誤りは 種類を 問わず ok:false（読めない 時に 端末の 額で 上書きしない）
async function jouhaYomu(
  sb: Sb,
  companyId: string,
  deviceId: string,
  startedAt: string
): Promise<{ ok: boolean; rows: JouhaGyou[]; why: string }> {
  try {
    const { data, error } = await sb
      .from('dk_jouha_naoshi')
      .select('seq,trip_started_at,amount,meter_yen,updated_at')
      .eq('company_id', companyId)
      .eq('device_id', deviceId)
      .eq('shift_started_at', startedAt);
    if (error || !Array.isArray(data))
      return {
        ok: false,
        rows: [],
        why: String(error?.message || error || 'not array').slice(0, 120),
      };
    return { ok: true, rows: data as JouhaGyou[], why: '' };
  } catch (e) {
    return { ok: false, rows: [], why: String((e as Error)?.message || e).slice(0, 120) };
  }
}

// R3：「消す」行を 鍵＋読んだ 時の updated_at で 消す（その 間に 事務所が 直した 行は 消さない）
//   消えた 数が 足りない・転んだ＝ok:false（R1 から やり直す）。keshita＝消えた 行の seq（R5 の 比べで 除く）
async function jouhaKesu(
  sb: Sb,
  companyId: string,
  deviceId: string,
  startedAt: string,
  kesu: JouhaGyou[]
): Promise<{ ok: boolean; keshita: Set<string>; why: string }> {
  const keshita = new Set<string>();
  let why = '';
  for (const r of kesu) {
    try {
      const { data, error } = await sb
        .from('dk_jouha_naoshi')
        .delete()
        .eq('company_id', companyId)
        .eq('device_id', deviceId)
        .eq('shift_started_at', startedAt)
        .eq('seq', r.seq)
        .eq('updated_at', r.updated_at)
        .select('seq');
      if (error) why = String(error.message || error).slice(0, 120);
      else if (Array.isArray(data) && data.length) keshita.add(String(r.seq));
      else why = why || '消えた 数が 足りない';
    } catch (e) {
      why = String((e as Error)?.message || e).slice(0, 120);
    }
  }
  return { ok: keshita.size === kesu.length, keshita, why };
}

// R5：R1 の 行から R3 で 消した 行を 除いた 物と 読み直した 行が 同じか（seq・updated_at・額・メーター・始め）
function jouhaOnaji(mae: JouhaGyou[], keshita: Set<string>, ato: JouhaGyou[]): boolean {
  const kao = (rows: JouhaGyou[]) =>
    rows
      .map((r) =>
        [r.seq, r.updated_at, r.amount, r.meter_yen, Date.parse(String(r.trip_started_at))].join(
          '|'
        )
      )
      .sort()
      .join('\n');
  return kao(mae.filter((r) => !keshita.has(String(r.seq)))) === kao(ato);
}
