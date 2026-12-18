-- Disabled by default; independent state and optimistic revision guard.
create table hoop_private.predictive_shadow_state(
 id integer primary key check(id=1),
 enabled boolean not null default false,
 revision bigint not null default 0,
 history jsonb not null default '{}'::jsonb check(jsonb_typeof(history)='object' and octet_length(history::text)<2097152),
 updated_at timestamptz not null default clock_timestamp()
);
insert into hoop_private.predictive_shadow_state(id) values(1);
alter table hoop_private.predictive_shadow_state enable row level security;
revoke all on hoop_private.predictive_shadow_state from public,anon,authenticated;
grant select,update on hoop_private.predictive_shadow_state to service_role;
create function public.hoop_predictive_shadow_context() returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('enabled',enabled,'revision',revision,'history',history) from hoop_private.predictive_shadow_state where id=1;
$$;
create function public.hoop_predictive_shadow_commit(p_history jsonb,p_alerts jsonb,p_revision bigint) returns boolean
language plpgsql security invoker set search_path='' as $$
begin
 if p_history is null or jsonb_typeof(p_history)<>'object' or octet_length(p_history::text)>=2097152 or p_revision is null then return false;end if;
 update hoop_private.predictive_shadow_state set history=p_history,revision=revision+1,updated_at=clock_timestamp()
 where id=1 and enabled and revision=p_revision;
 if not found then return false;end if;
 perform public.hoop_predictive_shadow_ingest(p_alerts);
 return true;
end;
$$;
revoke all on function public.hoop_predictive_shadow_context(),public.hoop_predictive_shadow_commit(jsonb,jsonb,bigint) from public,anon,authenticated;
grant execute on function public.hoop_predictive_shadow_context(),public.hoop_predictive_shadow_commit(jsonb,jsonb,bigint) to service_role;
