create or replace function public.hoop_player_backtest_manifest(p_through date) returns jsonb language sql stable security invoker set search_path='' as $$
select coalesce(jsonb_agg(to_jsonb(q) order by q.slate_date,q.game_id),'[]'::jsonb) from (
select b.slate_date,b.game_id,b.record_count from hoop_private.research_export_batches b join hoop_private.research_export_receipts r using(slate_date,game_id,dataset,sha256) join hoop_private.predictive_final_coverage c using(game_id)
where b.dataset='player' and b.slate_date between p_through-6 and p_through and b.record_count between 1 and 1500 and c.missing_alerted_count=0 and c.player_count>=10 order by b.slate_date,b.game_id limit 100) q
$$;
revoke all on function public.hoop_player_backtest_manifest(date) from public,anon,authenticated;
grant execute on function public.hoop_player_backtest_manifest(date) to service_role;