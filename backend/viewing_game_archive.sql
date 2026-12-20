create or replace function public.hoop_viewing_game_archive(p_date date,p_game bigint) returns jsonb language sql stable security invoker set search_path='' as $$
select jsonb_build_object('version','viewing-game-archive-v1','game_id',b.game_id,'record_count',b.record_count,'archive',b.payload)
from hoop_private.research_export_batches b join hoop_private.research_export_receipts r using(slate_date,game_id,dataset,sha256) join hoop_private.predictive_final_coverage c using(game_id)
where b.slate_date=p_date and b.game_id=p_game and b.dataset='game' and b.record_count between 1 and 1500 and jsonb_array_length(b.payload)=b.record_count and c.missing_alerted_count=0 and c.player_count>=10 and b.sha256=encode(extensions.digest(b.payload::text,'sha256'),'hex') limit 1
$$;
revoke all on function public.hoop_viewing_game_archive(date,bigint) from public,anon,authenticated;
grant execute on function public.hoop_viewing_game_archive(date,bigint) to service_role;