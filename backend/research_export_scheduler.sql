create or replace function hoop_private.dispatch_research_export() returns bigint language plpgsql security invoker set search_path='' as $$
declare request bigint;
begin
 if not exists(select 1 from hoop_private.research_export_batches b where not exists(select 1 from hoop_private.research_export_receipts r where (r.slate_date,r.game_id,r.dataset,r.sha256)=(b.slate_date,b.game_id,b.dataset,b.sha256))) then return null; end if;
 select net.http_post(url:='https://icgtfxtfuhgcnwvldghv.supabase.co/functions/v1/research-export',headers:=jsonb_build_object('Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='hoop_scheduler_anon_jwt'),'x-research-export-secret',(select decrypted_secret from vault.decrypted_secrets where name='hoop_research_export_secret'),'Content-Type','application/json'),body:='{}'::jsonb,timeout_milliseconds:=60000) into request;
 return request;
end $$;
revoke execute on function hoop_private.dispatch_research_export() from public,anon,authenticated;
select cron.schedule('hoop_research_export_worker','*/5 * * * *',$job$select hoop_private.dispatch_research_export();$job$);
-- Per-row equality with a verified batch protects late-arriving or changed samples.
-- Retain staging batches for now; external export must exist before raw cleanup.
create or replace function hoop_private.research_cleanup_verified() returns jsonb language plpgsql security invoker set search_path='' as $$
declare g integer;p integer;
begin
 delete from hoop_private.research_game_samples s using hoop_private.research_export_batches b,hoop_private.research_export_receipts r
 where s.observed_at<now()-interval '30 days' and b.dataset='game' and b.game_id=s.game_id and b.slate_date=((s.observed_at at time zone 'America/New_York')-interval '5 hours')::date and (r.slate_date,r.game_id,r.dataset,r.sha256)=(b.slate_date,b.game_id,b.dataset,b.sha256) and b.payload @> jsonb_build_array(to_jsonb(s)) and exists(select 1 from storage.objects o where o.bucket_id='hooptensity-research' and o.name=r.object_path);
 get diagnostics g=row_count;
 delete from hoop_private.research_player_samples s using hoop_private.research_export_batches b,hoop_private.research_export_receipts r
 where s.observed_at<now()-interval '30 days' and b.dataset='player' and b.game_id=s.game_id and b.slate_date=((s.observed_at at time zone 'America/New_York')-interval '5 hours')::date and (r.slate_date,r.game_id,r.dataset,r.sha256)=(b.slate_date,b.game_id,b.dataset,b.sha256) and b.payload @> jsonb_build_array(to_jsonb(s)) and exists(select 1 from storage.objects o where o.bucket_id='hooptensity-research' and o.name=r.object_path);
 get diagnostics p=row_count;
 return jsonb_build_object('game_rows',g,'player_rows',p);
end $$;
revoke execute on function hoop_private.research_cleanup_verified() from public,anon,authenticated;
-- Cleanup remains unscheduled until real dataset export has been verified.
