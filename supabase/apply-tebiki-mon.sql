-- ============================================================
-- ★M1 倉庫の 門＝メーターが 届いた 後は 手入力の 日の 電子決済・請求書を 変えさせない★ 2027-01-02
--   定め＝reports/daikome_kotoba_2027-01-01/sadame_m1_v4.md 決め 1
--   dk_manual_days の before insert or update（行ごと）。denshi_yen か seikyu_yen の 値が 変わり、
--   同じ 会社・device_id・日（日本時間の started_at の 日）に 外していない 勤務が 在れば 拒む（errcode DK001）。
--   比べは coalesce(x, 0)（空と 0 は 同じ）。足す 時＝今の 行が 在れば 何も しない（upsert は 続けて 直す 側の 門が 見る）・
--   無ければ 0 と 比べる。時間・経費などの 保存と 消すのは 通す。届いた 後の 直しは 回の 欄（dk_shift_edits）に 打つ。
--   definer＝勤務を 必ず 読む（読み損ないで 通さない）・search_path は 空・呼べる 人 無し。
--   ★2027-01-02 B2 の 6★ 印 dk.seikyu_hi が 在る 時（書く 口 public.dk_seikyu_hi の 中だけ）は 請求書の 額を 通す。直の 書きは 今まで 通り DK001
--   ★当てる 順★ ★この ファイル★ → 画面 → 3b（apply-te-gyou-musubu.sql）。B10 の ④ では apply-seikyu-hi-mado.sql が 同じ 字で 一緒に 当てる（試験が 縛る）
--   当て方：node scripts/apply-tebiki-mon.mjs --mon --ateru ／ 戻す＝supabase/modosu-tebiki-mon.sql（--mon-modosu）
--   画面（nyuryoku.html）は 符号 DK001 を 見て 訳を 出す。確かめ＝tests/db-tameshi/tebiki-mon.rollback.sql
-- ============================================================

create or replace function daikome.dk_tebiki_mon()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_shirushi boolean := coalesce(current_setting('dk.seikyu_hi', true), '') = '1';
begin
  if tg_op = 'UPDATE' then
    if coalesce(old.denshi_yen, 0) = coalesce(new.denshi_yen, 0)
       and (v_shirushi or coalesce(old.seikyu_yen, 0) = coalesce(new.seikyu_yen, 0)) then
      return new;
    end if;
  else
    if coalesce(new.denshi_yen, 0) = 0 and coalesce(new.seikyu_yen, 0) = 0 then
      return new;
    end if;
    if exists (
      select 1
        from daikome.dk_manual_days m
       where m.company_id = new.company_id
         and m.work_date = new.work_date
         and m.device_id = new.device_id
    ) then
      return new;
    end if;
  end if;

  if exists (
    select 1
      from daikome.dk_shifts s
     where s.company_id = new.company_id
       and s.device_id = new.device_id
       and s.excluded is not true
       and s.started_at >= (new.work_date::timestamp at time zone 'Asia/Tokyo')
       and s.started_at < ((new.work_date + 1)::timestamp at time zone 'Asia/Tokyo')
  ) then
    raise exception using errcode = 'DK001', message = 'dk_tebiki_meter';
  end if;
  return new;
end;
$fn$;

-- ★呼べる 人・引き金★（scripts/apply-tebiki-mon.mjs が この 字の まま 書く＝MON_KENGEN・MON_HIKIGANE）
revoke all on function daikome.dk_tebiki_mon() from public, anon, authenticated;
drop trigger if exists dk_tebiki_mon on daikome.dk_manual_days;
create trigger dk_tebiki_mon before insert or update on daikome.dk_manual_days for each row execute function daikome.dk_tebiki_mon();
