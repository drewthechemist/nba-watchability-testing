-- Optional play worker control. Inert until explicit operator activation.
create table public.hoop_play_collector(
 id integer primary key check(id=1),enabled boolean not null default false,
 expires_at timestamptz not null default '-infinity',
 token uuid,lease_until timestamptz not null default '-infinity',
 remaining integer not null default 0 check(remaining between 0 and 15000),
 next_poll timestamptz not null default '-infinity'
);
insert into public.hoop_play_collector(id) values(1);
alter table public.hoop_play_collector enable row level security;
revoke all on public.hoop_play_collector from public,anon,authenticated;
grant select,update on public.hoop_play_collector to service_role;
-- A worker lease never consumes upstream quota.
create function public.hoop_play_claim(p_token uuid) returns boolean
language sql security invoker set search_path='' as $$
 with claimed as (
 update public.hoop_play_collector set token=p_token,lease_until=clock_timestamp()+interval '30 seconds'
 where id=1 and p_token is not null and enabled and remaining>0 and expires_at>clock_timestamp()
 and next_poll<=clock_timestamp() and lease_until<=clock_timestamp()
 and exists(select 1 from public.hoop_api_budget where id=1 and admission_profile='goat')
 returning id
 ) select exists(select 1 from claimed);
$$;
-- Lock order: primary collector, player collector, play collector, shared budget.
-- Horizon is conservatively the entire remaining UTC budget day, not client input.
create function public.hoop_play_admit(p_token uuid,p_game_id bigint) returns boolean
language plpgsql security invoker set search_path='' as $$
declare c public.hoop_collector%rowtype;p public.hoop_player_collector%rowtype;
 a public.hoop_play_collector%rowtype;b public.hoop_api_budget%rowtype;
 n timestamptz; horizon integer; available integer;
begin
 select * into c from public.hoop_collector where id=1 for update;
 if not found or not c.enabled or c.lease_until>clock_timestamp() or c.next_poll<=clock_timestamp()+interval '1 second' then return false;end if;
 if c.identity_observed_at is null or c.identity_observed_at not between clock_timestamp()-interval '30 seconds' and clock_timestamp() then return false;end if;
 if p_game_id is null or p_game_id<=0 or not exists(select 1 from jsonb_array_elements(c.identity_cache) g where g->>'id'=p_game_id::text) then return false;end if;
 select * into p from public.hoop_player_collector where id=1 for update;
 if not found or (p.enabled and (p.lease_until>clock_timestamp() or p.next_poll<=clock_timestamp()+interval '1 second')) then return false;end if;
 select * into a from public.hoop_play_collector where id=1 for update;
 if not found or not a.enabled or a.token is distinct from p_token or p_token is null or a.lease_until<=clock_timestamp() or a.expires_at<=clock_timestamp() or a.remaining<=0 then return false;end if;
 select * into b from public.hoop_api_budget where id=1 for update;
 if not found or b.admission_profile<>'goat' then return false;end if;
 n:=clock_timestamp();
 -- Conservative full UTC-day remainder: no optional worker can shorten the core horizon.
 horizon:=ceil(extract(epoch from ((date_trunc('day',n at time zone 'UTC')+interval '1 day') at time zone 'UTC')-n))::integer;
 available:=case when b.day_utc=(n at time zone 'UTC')::date then greatest(0,b.max_requests-b.requests) else b.max_requests end;
 if public.hoop_play_allowance(available,horizon)<=0 then return false;end if;
 if not public.hoop_api_admit() then return false;end if;
 update public.hoop_play_collector set remaining=remaining-1 where id=1;
 return true;
end;
$$;
create function public.hoop_play_release(p_token uuid) returns boolean
language sql security invoker set search_path='' as $$
 with released as (
 update public.hoop_play_collector set token=null,lease_until='-infinity',next_poll=clock_timestamp()+interval '5 seconds'
 where id=1 and enabled and token=p_token and lease_until>clock_timestamp() returning id
 ) select exists(select 1 from released);
$$;
revoke all on function public.hoop_play_claim(uuid),public.hoop_play_admit(uuid,bigint),public.hoop_play_release(uuid) from public,anon,authenticated;
grant execute on function public.hoop_play_claim(uuid),public.hoop_play_admit(uuid,bigint),public.hoop_play_release(uuid) to service_role;
