// supabase/functions/dk-stop-side
// ★止まった側の数え（RSLOG）を 受ける★ 2026-12-17（定め＝reports/daikome_rslog_A_2026-12-17.md v3）
//   ★一度きりの測り★＝司さんの 会社（STOPSIDE_COMPANY_IDS）だけ・道の外が 200件で 自動で 止める。
//   ★外す 件★ RSLOG-X＝端末の送り → この関数と STOPSIDE_* 環境 → privacy の文（他社へ 売る前に 必ず）。
//
//   POST { url_token, device_id, items:[{v,press,kind,off,diff,ver}] }
//     → { ok:true, used } | { ok:true, off:true, used } | { ok:true, off:true, done:true, used } | { ok:false, reason }
//     ★確かめの 順★ url_token→端末（dk_company_devices）→会社の門→数え（dk-sync-jobs と 同じ 確かめを 写す）
//   GET ?yomi=1（頭 x-stopside-read＝STOPSIDE_READ_KEY）→ 数だけ（行・d_hash・日ごとは 返さない）
//
//   環境：STOPSIDE_HASH_KEY（無い＝書かない）／STOPSIDE_COMPANY_IDS（未設定＝誰も 書かない）／
//         STOPSIDE_READ_KEY（未設定＝読めない）／STOPSIDE_OFF=1（配り直し 無しで 止める）
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.116.0';
import {
  MAX_BATCH,
  KEEP_DAYS,
  aggregate,
  readAllPages,
  companyList,
  dHash,
  dayMinus,
  jstDay,
  planWrite,
  readKeyOk,
} from './stop-side-core.js';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' },
  });
}

const env = (k: string) => (Deno.env.get(k) || '').trim();

function sbAdmin() {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
}

async function yomi(req: Request): Promise<Response> {
  if (!readKeyOk(env('STOPSIDE_READ_KEY'), req.headers.get('x-stopside-read'))) {
    return json({ ok: false, reason: 'unauthorized' }, 401);
  }
  const sb = sbAdmin();
  const { rows, error } = await readAllPages((from: number, to: number) =>
    sb.from('dk_stop_side').select('kind, off, diff').order('id').range(from, to)
  );
  if (error || !rows) return json({ ok: false, reason: 'db_error' }, 500);
  return json({ ok: true, ...aggregate(rows) });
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
  if (req.method === 'GET' && new URL(req.url).searchParams.get('yomi') === '1') return yomi(req);
  if (req.method !== 'POST') return json({ ok: false, reason: 'method' }, 405);

  let input: { url_token?: string; device_id?: string; items?: unknown[] };
  try {
    input = await req.json();
  } catch {
    return json({ ok: false, reason: 'bad_json' }, 400);
  }
  const url_token = String(input.url_token || '').trim();
  const device_id = String(input.device_id || '').trim();
  const items = Array.isArray(input.items) ? input.items : [];
  if (!url_token || !device_id) return json({ ok: false, reason: 'missing' }, 400);
  if (items.length > MAX_BATCH) return json({ ok: false, reason: 'too_many' }, 413);
  const used = items.length;

  const sb = sbAdmin();

  // ① 会社（url_token）
  const { data: co, error: coErr } = await sb
    .from('dk_companies')
    .select('company_id')
    .eq('url_token', url_token)
    .maybeSingle();
  if (coErr) return json({ ok: false, reason: 'db_error' }, 500);
  if (!co) return json({ ok: false, reason: 'invalid_url' }, 404);

  // ② その会社の 端末か（よそ・偽の device_id を 拒む）
  const { data: dev, error: devErr } = await sb
    .from('dk_company_devices')
    .select('device_id')
    .eq('company_id', co.company_id)
    .eq('device_id', device_id)
    .maybeSingle();
  if (devErr) return json({ ok: false, reason: 'db_error' }, 500);
  if (!dev) return json({ ok: false, reason: 'unknown_device' }, 403);

  // ③ 止める口・会社の門
  if (env('STOPSIDE_OFF') === '1') return json({ ok: true, off: true, used });
  if (!companyList(env('STOPSIDE_COMPANY_IDS')).has(String(co.company_id))) {
    return json({ ok: true, off: true, done: true, used });
  }
  if (!used) return json({ ok: true, used: 0 });

  const key = env('STOPSIDE_HASH_KEY');
  if (!key) return json({ ok: false, reason: 'no_key' }, 500);
  const day = jstDay(Date.now());
  const d_hash = await dHash(key, device_id, day);

  // ④ 数え（転んだら 書かない）
  const tot = await sb
    .from('dk_stop_side')
    .select('id', { count: 'exact', head: true })
    .in('kind', ['offroad-L', 'offroad-R']);
  if (tot.error || typeof tot.count !== 'number') return json({ ok: false, reason: 'db_error' }, 500);
  const today = await sb
    .from('dk_stop_side')
    .select('id', { count: 'exact', head: true })
    .eq('day', day)
    .eq('d_hash', d_hash);
  if (today.error || typeof today.count !== 'number') return json({ ok: false, reason: 'db_error' }, 500);

  const plan = planWrite(items, today.count, tot.count);
  if (plan.done) return json({ ok: true, off: true, done: true, used });

  if (plan.rows.length) {
    const { error: insErr } = await sb
      .from('dk_stop_side')
      .insert(plan.rows.map((r: Record<string, unknown>) => ({ ...r, day, d_hash })));
    if (insErr) return json({ ok: false, reason: 'db_error' }, 500);
  }

  // ⑤ 1年より 古い 行を 消す（転んでも 受けた 答えは 変えない）
  try {
    await sb.from('dk_stop_side').delete().lt('day', dayMinus(day, KEEP_DAYS));
  } catch (_) {
    /* 次の 書きで また 消す */
  }

  return json({ ok: true, used, inserted: plan.rows.length, dropped: plan.dropped, refused: plan.refused });
});
