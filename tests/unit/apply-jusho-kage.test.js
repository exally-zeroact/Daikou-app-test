// ============================================================
// scripts/apply-jusho-kage.mjs の 守り（字の 印・閉じる 口・読み戻しの 比べ）2026-12-25 K1a・K1d
//   倉庫の 中の 動きは tests/db-tameshi/jusho-kage.rollback.sql（本物の テストの 倉庫・62個）
//     期限の 消し（K1d）は tests/db-tameshi/jusho-kage-kigen.mjs
//   ここの 読み戻しの 字は 手で 書いた
// ============================================================
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..', '..');
const BUF = fs.readFileSync(path.join(ROOT, 'supabase', 'apply-jusho-kage.sql'));
let M;
beforeAll(async () => {
  M = await import(pathToFileURL(path.join(ROOT, 'scripts', 'apply-jusho-kage.mjs')).href);
});

const KEN = 'DELETE,INSERT,SELECT,UPDATE';
const TS = 'timestamp with time zone';
// SQL の 代わり：関数 3つの 本文だけ
const SQL = 'a$fn$HONBUN$fn$b$fn$KIGEN$fn$c$fn$MIHARI$fn$d';
const KIGEN = 'daikome.dk_jusho_kage_kigen';
const MIHARI = 'public.dk_jusho_kage_mihari';
const yomi = () => ({
  retsu: {
    dk_jusho_kage_kou: `set:text:NO,at:text:NO,run:text:NO,afure:integer:NO,tsukuri:${TS}:NO`,
    dk_jusho_kage:
      'set:text:NO,at:text:NO,run:text:NO,dev:text:NO,msg:text:NO,why:text:NO,os:text:NO,' +
      `n:integer:YES,throw:integer:YES,diff:integer:YES,town:integer:YES,hajime:${TS}:NO,saigo:${TS}:NO`,
  },
  kagi: {
    dk_jusho_kage_kou: ['PRIMARY KEY (set, at)'],
    dk_jusho_kage: [
      'FOREIGN KEY (set, at) REFERENCES daikome.dk_jusho_kage_kou(set, at) ON DELETE CASCADE',
      'PRIMARY KEY (set, at, run, dev, msg, why)',
    ],
  },
  rls: { dk_jusho_kage: true, dk_jusho_kage_kou: true },
  policy: 0,
  kenri: { 'dk_jusho_kage_kou/service_role': KEN, 'dk_jusho_kage/service_role': KEN },
  fn: [
    {
      sig: 'dk_jusho_kage_ireru(text,text,text,text,text,text,text,integer,integer,integer,integer)',
      definer: true,
      config: ['search_path=""', 'lock_timeout=300ms'],
      src: 'HONBUN',
      ret: 'boolean',
      yobu: ['anon', 'authenticated', 'service_role'],
    },
  ],
  kigenfn: [
    {
      na: MIHARI,
      hikisuu: 0,
      definer: true,
      config: ['search_path=""'],
      src: 'MIHARI',
      ret: 'json',
      ugoki: 's',
      yobu: ['service_role'],
    },
    {
      na: KIGEN,
      hikisuu: 0,
      definer: true,
      config: ['search_path=""'],
      src: 'KIGEN',
      ret: 'integer',
      ugoki: 'v',
      yobu: null, // 持ち主の 他に 誰も 居ない
    },
  ],
  teiji: {
    hon: 1,
    active: true,
    meirei: 'select daikome.dk_jusho_kage_kigen()',
    jikoku: '23 18 * * *',
  },
});

describe('apply-jusho-kage の 守り', () => {
  it('① SQL の 字が 印と 同じ・1字 違えば 当てない・改行の 形は 問わない', () => {
    const s = M.sqlYomu(BUF);
    expect(s).toContain('enable row level security');
    expect(M.sqlYomu(Buffer.from(s.replace(/\n/g, '\r\n')))).toBe(s);
    expect(() => M.sqlYomu(Buffer.from(s + ' '))).toThrow('当てない');
  });
  it('② 閉じる 口は 実行を 外すだけ（表と 行に 触らない）', () => {
    expect(M.TOJIRU).toBe(
      'revoke all on function public.dk_jusho_kage_ireru(text,text,text,text,text,text,text,integer,integer,integer,integer) from public, anon, authenticated;'
    );
  });
  it('③ 決めた 通り＝違い 0・閉じた 後は 誰も 呼べない 時だけ 0', () => {
    expect(M.chigai(yomi(), SQL)).toEqual([]);
    expect(M.chigai(yomi(), SQL, true)).toHaveLength(1);
    const t = yomi();
    t.fn[0].yobu = ['service_role'];
    expect(M.chigai(t, SQL, true)).toEqual([]);
    expect(M.chigai(t, SQL)).toHaveLength(1);
  });
  for (const [na, f] of [
    ['RLS が 切れて いる', (y) => (y.rls.dk_jusho_kage = false)],
    ['policy が 在る', (y) => (y.policy = 1)],
    ['anon が 表を 読める', (y) => (y.kenri['dk_jusho_kage/anon'] = 'SELECT')],
    ['席の 鍵で 消せない', (y) => (y.kenri['dk_jusho_kage/service_role'] = 'INSERT,SELECT,UPDATE')],
    ['PUBLIC が 呼べる', (y) => y.fn[0].yobu.push('PUBLIC')],
    ['definer で ない', (y) => (y.fn[0].definer = false)],
    ['待ちの 上限が 無い', (y) => y.fn[0].config.pop()],
    ['本文が 違う', (y) => (y.fn[0].src = 'HOKA')],
    ['関数が 2本', (y) => y.fn.push(y.fn[0])],
    ['欄が 増えて いる', (y) => (y.retsu.dk_jusho_kage += ',ip:text:YES')],
    ['外の 鍵が 無い', (y) => y.kagi.dk_jusho_kage.shift()],
    // K1d 期限の 消し
    ['定時が 無い', (y) => (y.teiji = { hon: 0, active: null, meirei: null, jikoku: null })],
    ['定時が 読めない', (y) => delete y.teiji],
    ['定時が 2本', (y) => (y.teiji.hon = 2)],
    ['定時が 停止', (y) => (y.teiji.active = false)],
    ['定時の 命令が 違う', (y) => (y.teiji.meirei += ';')],
    ['定時の 時刻が 違う', (y) => (y.teiji.jikoku = '23 3 * * *')],
    ['期限の 関数が 無い', (y) => y.kigenfn.pop()],
    ['期限の 関数が 別の 部屋に もう 1つ', (y) => y.kigenfn.push({ ...y.kigenfn[1], na: 'x.y' })],
    ['消す 関数を 席の 鍵が 呼べる', (y) => (y.kigenfn[1].yobu = ['service_role'])],
    ['消す 関数を PUBLIC が 呼べる', (y) => (y.kigenfn[1].yobu = ['PUBLIC'])],
    ['様子を 席の 鍵が 呼べない', (y) => (y.kigenfn[0].yobu = null)],
    ['様子を anon が 呼べる', (y) => y.kigenfn[0].yobu.push('anon')],
    ['消す 関数が definer で ない', (y) => (y.kigenfn[1].definer = false)],
    ['様子の search_path が 無い', (y) => (y.kigenfn[0].config = null)],
    ['消す 関数の 本文が 違う', (y) => (y.kigenfn[1].src = 'MIHARI')],
    ['様子の 本文が 違う', (y) => (y.kigenfn[0].src = 'KIGEN')],
    ['消す 関数の 返しが 違う', (y) => (y.kigenfn[1].ret = 'void')],
    ['様子が 書ける 形', (y) => (y.kigenfn[0].ugoki = 'v')],
    ['消す 関数に 引数が 在る', (y) => (y.kigenfn[1].hikisuu = 1)],
  ])
    it('④ ' + na + '＝違いに 出る', () => {
      const y = yomi();
      f(y);
      expect(M.chigai(y, SQL)).toHaveLength(1);
    });
  it('④b 閉じた 後の 読み戻しでも 定時と 期限の 関数を 見る', () => {
    const t = () => {
      const y = yomi();
      y.fn[0].yobu = ['service_role'];
      return y;
    };
    const a = t();
    a.teiji.active = false;
    const b = t();
    b.kigenfn[1].yobu = ['service_role'];
    for (const y of [a, b]) expect(M.chigai(y, SQL, true)).toHaveLength(1);
  });
  it('⑤ 読み戻しが 空＝違い', () => {
    expect(M.chigai(undefined, SQL)).not.toEqual([]);
    expect(M.chigai({}, SQL).length).toBeGreaterThan(5);
  });
});

describe('K1d SQL の 字（手で 書いた 期待）', () => {
  const S = BUF.toString('utf8').replace(/\r\n/g, '\n');
  const chu = S.replace(/^\s*--.*$/gm, ''); // 注記を 外した 字
  it('関数は 3つ・この 順（honbun が 順で 読む）', () => {
    expect([...chu.matchAll(/create or replace function (\S+?)\(/g)].map((m) => m[1])).toEqual([
      'public.dk_jusho_kage_ireru',
      KIGEN,
      MIHARI,
    ]);
    expect(chu.split('$fn$')).toHaveLength(7);
    expect(M.honbun(S)).toContain('p_town');
  });
  it('消すのは 80日を 越えた 公開だけ', () => {
    expect(M.honbun(S, 1).replace(/\s+/g, ' ').trim()).toBe(
      "declare n integer; begin delete from daikome.dk_jusho_kage_kou where tsukuri < now() - interval '80 days'; get diagnostics n = row_count; return n; end;"
    );
  });
  it('様子の 関数は 読むだけ・7つを 返す', () => {
    const h = M.honbun(S, 2);
    expect(h).not.toMatch(/\b(delete|update|insert|alter|schedule\()\b/i);
    expect([...h.matchAll(/^ {4}'(\w+)',/gm)].map((m) => m[1])).toEqual([
      'hon',
      'active',
      'meirei',
      'jikoku',
      'seikou',
      'shippai',
      'furui',
    ]);
  });
  it('実行権：消す 関数は 持ち主だけ・様子は 席の 鍵だけ', () => {
    const y = 'from public, anon, authenticated, service_role;';
    expect(chu).toContain(`revoke all on function ${KIGEN}() ${y}`);
    expect(chu).toContain(`revoke all on function ${MIHARI}() ${y}`);
    expect(chu).toContain(`grant execute on function ${MIHARI}() to service_role;`);
    expect(chu).not.toMatch(/grant [^;]*kigen/);
  });
  it('定時を 置いて から 動かす・最後は 読み直しの 知らせ・外す 字と 拡張は 無い', () => {
    const i = chu.indexOf(
      "select cron.schedule('dk-jusho-kage-kigen', '23 18 * * *', 'select daikome.dk_jusho_kage_kigen()');"
    );
    const j = chu.indexOf('select cron.alter_job(');
    expect(i).toBeGreaterThan(0);
    expect(j).toBeGreaterThan(i);
    expect(chu.slice(j)).toMatch(/active := true\);\nnotify pgrst, 'reload schema';\n$/);
    expect(chu).not.toMatch(/unschedule|create extension/);
    expect(M.TOJIRU).not.toMatch(/cron|kigen|mihari/);
    expect(M.YOMU).toContain("from cron.job j where j.jobname='dk-jusho-kage-kigen')");
  });
});

// 道具を 子で 走らせる（倉庫の 返しは 偽・外へ 出さない）：閉じても 定時を 外さず、定時が 違えば 5
describe('K1d 道具の 終わり値（子プロセス）', () => {
  let d;
  beforeAll(() => {
    d = fs.mkdtempSync(path.join(os.tmpdir(), 'jusho-kage-'));
    fs.writeFileSync(
      path.join(d, 'nise.mjs'),
      `globalThis.fetch = async (u, i) => {
        const q = JSON.parse(i.body).query;
        const yomu = /^select/.test(q);
        if (!yomu) console.log('KAKU ' + JSON.stringify(q));
        return new Response(yomu ? process.env.NISE_YOMI : '[]', { status: 200 });
      };`
    );
    // 道具は 自分の 隣の js/dk-config.js で 向き先を 決める。本番の 木では 本番向き＝止め（3）に
    // なるので、写しを 作って 向き先を テスト版に 決める（どちらの 木でも 同じ 物を 測る）
    for (const p of [
      'supabase/apply-jusho-kage.sql',
      'scripts/apply-jusho-kage.mjs',
      'scripts/db-token.mjs',
      'scripts/honban-tome.mjs',
      'scripts/jusho-kigen.mjs',
    ]) {
      fs.mkdirSync(path.dirname(path.join(d, p)), { recursive: true });
      fs.copyFileSync(path.join(ROOT, p), path.join(d, p));
    }
    fs.mkdirSync(path.join(d, 'js'));
    fs.writeFileSync(
      path.join(d, 'js', 'dk-config.js'),
      fs
        .readFileSync(path.join(ROOT, 'js', 'dk-config.js'), 'utf8')
        .replace(
          /https:\/\/[a-z0-9]{20}\.supabase\.co/g,
          'https://khawdrnvssdenumbiwfg.supabase.co'
        )
    );
  });
  afterAll(() => fs.rmSync(d, { recursive: true, force: true }));
  const hashiru = (hiki, kaeru) => {
    const sql = M.sqlYomu(BUF);
    const y = yomi();
    y.fn[0].src = M.honbun(sql);
    y.kigenfn[0].src = M.honbun(sql, 2);
    y.kigenfn[1].src = M.honbun(sql, 1);
    if (hiki === '--tojiru') y.fn[0].yobu = ['service_role'];
    kaeru(y);
    const p = spawnSync(
      process.execPath,
      [
        '--import',
        pathToFileURL(path.join(d, 'nise.mjs')).href,
        path.join(d, 'scripts', 'apply-jusho-kage.mjs'),
        hiki,
      ],
      {
        encoding: 'utf8',
        env: {
          ...process.env,
          SUPABASE_ACCESS_TOKEN: 'sbp_tsukurimono',
          NISE_YOMI: JSON.stringify([y]),
        },
      }
    );
    const kaita = [...p.stdout.matchAll(/^KAKU (.*)$/gm)].map((m) => JSON.parse(m[1]));
    return { st: p.status, kaita, out: p.stdout + p.stderr };
  };
  for (const hiki of ['--ateru', '--tojiru'])
    it(`${hiki}：決めた 通り＝0・定時が 停止＝5・席の 鍵が 消す 関数を 呼べる＝5`, () => {
      const a = hashiru(hiki, () => {});
      expect(a.st, a.out).toBe(0);
      expect(a.kaita).toHaveLength(1);
      expect(/cron\./.test(a.kaita[0])).toBe(hiki === '--ateru');
      expect(hashiru(hiki, (y) => (y.teiji.active = false)).st).toBe(5);
      expect(hashiru(hiki, (y) => (y.kigenfn[1].yobu = ['service_role'])).st).toBe(5);
    });
});
