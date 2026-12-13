-- Operator-only stop. Preserve budgets and last published feed; revoke active leases.
create function hoop_private.stop_all_live() returns void
language plpgsql security invoker set search_path='' as $$
begin
 perform 1 from hoop_private.scheduler where id=1 for update;
 perform 1 from hoop_private.player_scheduler where id=1 for update;
 perform 1 from hoop_private.play_scheduler where id=1 for update;
 update hoop_private.scheduler set enabled=false where id=1;
 update hoop_private.player_scheduler set enabled=false where id=1;
 update hoop_private.play_scheduler set enabled=false where id=1;
 update public.hoop_collector set enabled=false,token=null,lease_until='-infinity',momentum_history='{}',identity_cache='[]',identity_observed_at=null where id=1;
 update public.hoop_player_collector set enabled=false,token=null,lease_until='-infinity',history='{}',observed_at=null where id=1;
 update public.hoop_play_collector set enabled=false,token=null,lease_until='-infinity',history='{}' where id=1;
 update public.hoop_observation_control set enabled=false where id=1;
end;
$$;
revoke all on function hoop_private.stop_all_live() from public,anon,authenticated,service_role;
