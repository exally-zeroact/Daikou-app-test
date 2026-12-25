// ============================================================
// scripts/apply-jusho-kage.mjs の 守り（字の 印・閉じる 口・読み戻しの 比べ）2026-12-25 K1a
//   倉庫の 中の 動きは tests/db-tameshi/jusho-kage.rollback.sql（本物の テストの 倉庫・62個）
//   ここの 読み戻しの 字は 手で 書いた
// ============================================================
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..', '..');
const BUF = fs.readFileSync(path.join(ROOT, 'supabase', 'apply-jusho-kage.sql'));
let M;
beforeAll(async () => {
  M = await import(pathToFileURL(path.join(ROOT, 'scripts', 'apply-jusho-kage.mjs')).href);
});

const KEN = 'DELETE,INSERT,SELECT,UPDATE';
const TS = 'timestamp with time zone';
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
    expect(M.chigai(yomi(), 'HONBUN')).toEqual([]);
    expect(M.chigai(yomi(), 'HONBUN', true)).toHaveLength(1);
    const t = yomi();
    t.fn[0].yobu = ['service_role'];
    expect(M.chigai(t, 'HONBUN', true)).toEqual([]);
    expect(M.chigai(t, 'HONBUN')).toHaveLength(1);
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
  ])
    it('④ ' + na + '＝違いに 出る', () => {
      const y = yomi();
      f(y);
      expect(M.chigai(y, 'HONBUN')).toHaveLength(1);
    });
  it('⑤ 読み戻しが 空＝違い', () => {
    expect(M.chigai(undefined, 'HONBUN')).not.toEqual([]);
    expect(M.chigai({}, 'HONBUN').length).toBeGreaterThan(5);
  });
});
