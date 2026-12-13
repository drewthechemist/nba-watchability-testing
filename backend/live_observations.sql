-- Opt-in bounded observation archive, independent of provider quota.
-- Trigger records accepted feed updates from both existing and future score workers.
create table public.hoop_observation_control(
 id integer primary key check(id=1), enabled boolean not null default false,
 expires_at timestamptz not null default '-infinity',
 remaining integer not null default 0 check(remaining between 0 and 10000)
);
insert into public.hoop_observation_control(id) values(1);
create table public.hoop_live_observations(
 observed_at timestamptz primary key, received_at timestamptz not null default clock_timestamp(),
 model text not null, rankings jsonb not null check(jsonb_typeof(rankings)='array' and octet_length(rankings::text)<65536)
);
alter table public.hoop_observation_control enable row level security;
alter table public.hoop_live_observations enable row level security;
revoke all on public.hoop_observation_control,public.hoop_live_observations from public,anon,authenticated;
grant select,update on public.hoop_observation_control to service_role;
grant select,insert,delete on public.hoop_live_observations to service_role;
create function public.hoop_capture_observation() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if new.kind<>'live' or (tg_op='UPDATE' and new.observed_at<=old.observed_at) then return new; end if;
 if jsonb_typeof(new.payload->'rankings') is distinct from 'array' or new.payload->>'model' is null or octet_length((new.payload->'rankings')::text)>=65536 then return new; end if;
 -- Fail open for the public feed, fail closed for the archive.
 begin
 update public.hoop_observation_control set remaining=remaining-1
 where id=1 and enabled and expires_at>clock_timestamp() and remaining>0;
 if found then
 insert into public.hoop_live_observations(observed_at,model,rankings)
 values(new.observed_at,new.payload->>'model',new.payload->'rankings') on conflict do nothing;
 end if;
 exception when others then null;
 end;
 return new;
end;
$$;
revoke all on function public.hoop_capture_observation() from public,anon,authenticated;
grant execute on function public.hoop_capture_observation() to service_role;
create trigger hoop_live_observation_capture after insert or update on public.hoop_feed for each row execute function public.hoop_capture_observation();
