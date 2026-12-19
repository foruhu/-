-- 短い共有URLを、合言葉で削除する関数（Supabase の SQL Editor で、1回だけ実行する）
-- ★ <テーブル名> と <列名> は、作る前に必ず確認して置き換える（このファイルのままでは動きません）
--   確認の仕方：  select pg_get_functiondef(p.oid) from pg_proc p where p.proname = 'get_character_by_token';
--   出てきた文章の中の「from ○○ where △△ = p_token」の ○○ がテーブル名、△△ が列名です。

create or replace function public.delete_character_by_token(p_token text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  if p_token is null or length(p_token) < 8 then
    return false;            -- 短すぎる合言葉では、何も消さない
  end if;
  delete from public.<テーブル名> where <列名> = p_token;
  get diagnostics n = row_count;
  return n > 0;              -- 消せたら true、無ければ false
end;
$$;

-- 画面のサイト（anon）から呼べるようにする
grant execute on function public.delete_character_by_token(text) to anon;

-- 確認：存在しない合言葉なら false が返る（何も消えない）
-- select public.delete_character_by_token('zzzzzzzzzz');
