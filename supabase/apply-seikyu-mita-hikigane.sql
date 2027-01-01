-- ============================================================
-- ★控えを 知らない 古い 画面が 打った 請求書を 正しく 数える 引き金★ 2027-01-02 M2b2a
--   定め＝reports/daikome_kotoba_2027-01-01/sadame_m2b2a_hikigane_v4.md（司さん「最後に直した物が正」）
--   ㋐前：額（seikyu_yen）を 書く 直しで 控え（seikyu_mita）が 前と 同じ 字の まま ⇒ null（控えなし）
--        古い 画面は 控えの 列を 送らない＝前の 字が 残る。新しい 画面は 4つ目（送った 時刻）が 毎回 違う ので 残る
--   ㋑後：額が 在り（0 も）控えが null の 行 ⇒ 同じ 会社・同じ 車・同じ 日（日本の 日）の 他の 行の 控えを null
--        ＝その 車日は 全部「控えなし」＝古い 画面に 見えていた 額どおり
--   ★額 seikyu_yen は 決して 触らない★・呼んだ 人の 権限の まま（security invoker＝RLS を 越えない）
--   ㋑の 直しは 控えの 列だけ＝㋐も ㋑も 呼ばない。業務が 見つからない 行は 何も せず 通す
--   何度 流しても 同じ・当てた 時に 行は 1つも 変わらない
--   ★当てる 順★ apply-seikyu-mita.sql の 後・控えを 書く 画面（M2b2b）の 前。画面を 戻しても 残す
--   戻す＝modosu-seikyu-mita-hikigane.sql
-- ============================================================

create or replace function daikome.dk_seikyu_mita_mae() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.seikyu_mita is not null and new.seikyu_mita is not distinct from old.seikyu_mita then
    new.seikyu_mita := null;
  end if;
  return new;
end $$;

create or replace function daikome.dk_seikyu_mita_ato() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  v_dev text;
  v_hi timestamptz; -- その 日（日本）の 0時
begin
  if new.seikyu_yen is null or new.seikyu_mita is not null then
    return null;
  end if;
  select s.device_id, date_trunc('day', s.started_at at time zone 'Asia/Tokyo') at time zone 'Asia/Tokyo'
    into v_dev, v_hi
    from daikome.dk_shifts s
   where s.shift_id = new.shift_id and s.company_id = new.company_id;
  if v_dev is null or v_hi is null then
    return null;
  end if;
  update daikome.dk_shift_edits e
     set seikyu_mita = null
    from daikome.dk_shifts s
   where s.shift_id = e.shift_id
     and s.company_id = new.company_id
     and e.company_id = new.company_id
     and s.device_id = v_dev
     and s.started_at >= v_hi
     and s.started_at < v_hi + interval '1 day'
     and e.shift_id <> new.shift_id
     and e.seikyu_mita is not null;
  return null;
end $$;

revoke all on function daikome.dk_seikyu_mita_mae() from public;
revoke all on function daikome.dk_seikyu_mita_ato() from public;

drop trigger if exists dk_seikyu_mita_mae on daikome.dk_shift_edits;
create trigger dk_seikyu_mita_mae before update of seikyu_yen on daikome.dk_shift_edits
  for each row execute function daikome.dk_seikyu_mita_mae();

drop trigger if exists dk_seikyu_mita_ato on daikome.dk_shift_edits;
create trigger dk_seikyu_mita_ato after insert or update of seikyu_yen on daikome.dk_shift_edits
  for each row execute function daikome.dk_seikyu_mita_ato();
