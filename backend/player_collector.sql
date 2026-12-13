-- Independent player collection state; inactive until paid profile and explicit enable.
create table public.hoop_player_collector (
 id integer primary key check(id=1),
 enabled boolean not null default false,
 token uuid,
 lease_until timestamptz not null default '-infinity',
 next_poll timestamptz not null default '-infinity',
 observed_at timestamptz,
 history jsonb not null default '{}' check(jsonb_typeof(history)='object' and octet_length(history::text)<524288),
 failures integer not null default 0
);
insert into public.hoop_player_collector(id) values(1);
alter table public.hoop_player_collector enable row level security;
revoke all on public.hoop_player_collector from public,anon,authenticated;
grant select,update on public.hoop_player_collector to service_role;
-- A lease does not consume quota. Each actual provider fetch must call the admission gate.
create function public.hoop_player_claim(p_token uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare h jsonb;
begin
 if p_token is null or not exists(select 1 from public.hoop_api_budget where id=1 and admission_profile='goat') then return null; end if;
 update public.hoop_player_collector set token=p_token,lease_until=clock_timestamp()+interval '30 seconds'
 where id=1 and enabled and next_poll<=clock_timestamp() and lease_until<=clock_timestamp()
 returning history into h;
 return h;
end;
$$;
create function public.hoop_player_finish(p_token uuid,p_observed timestamptz,p_history jsonb,p_ok boolean) returns boolean
language plpgsql security invoker set search_path='' as $$
begin
 if p_ok is null or (p_ok and (p_observed is null or p_observed>clock_timestamp()+interval '5 seconds' or p_observed<clock_timestamp()-interval '30 seconds' or p_history is null)) then return false; end if;
 update public.hoop_player_collector set token=null,lease_until='-infinity',
 next_poll=clock_timestamp()+make_interval(secs=>case when p_ok then 10 else least(300,30*(1<<least(4,greatest(0,failures)))) end),
 failures=case when p_ok then 0 else least(failures+1,1000000) end,
 history=case when not p_ok then '{}'::jsonb when observed_at is null or p_observed>observed_at then p_history else history end,
 observed_at=case when not p_ok then null when observed_at is null or p_observed>observed_at then p_observed else observed_at end
 where id=1 and enabled and token=p_token and lease_until>clock_timestamp();
 return found;
end;
$$;
revoke all on function public.hoop_player_claim(uuid),public.hoop_player_finish(uuid,timestamptz,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.hoop_player_claim(uuid),public.hoop_player_finish(uuid,timestamptz,jsonb,boolean) to service_role;
