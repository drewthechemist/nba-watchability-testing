-- Dashboard authorization is deliberately independent of ordinary user accounts.
-- No account is authorized until an operator explicitly adds its Auth user UUID.
create table if not exists hoop_private.editorial_members (
 user_id uuid primary key references auth.users(id) on delete cascade
);
alter table hoop_private.editorial_members enable row level security;
revoke all on hoop_private.editorial_members from public,anon,authenticated;
grant select on hoop_private.editorial_members to service_role;
create table if not exists hoop_private.editorial_published (
 draft_id text primary key check(length(draft_id) between 1 and 150),
 body text not null check(length(body) between 1 and 600),
 published_at timestamptz not null default now(),
 recorded_by uuid not null references auth.users(id)
);
alter table hoop_private.editorial_published enable row level security;
revoke all on hoop_private.editorial_published from public,anon,authenticated;
grant select,insert on hoop_private.editorial_published to service_role;
create or replace function public.hoop_editorial_workspace()
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if current_user <> 'service_role' then raise exception 'unauthorized' using errcode='42501'; end if;
 return jsonb_build_object(
 'feeds',coalesce((select jsonb_agg(jsonb_build_object('kind',kind,'observed_at',observed_at,'payload',payload)) from public.hoop_feed where kind in ('pregame','live')),'[]'::jsonb),
 'alerts',coalesce((select jsonb_agg(to_jsonb(a) order by a.last_seen desc) from (select game_id,player_id,milestone,stage,first_seen,last_seen,event from hoop_private.milestone_alerts where last_seen>now()-interval '36 hours' order by last_seen desc limit 200) a),'[]'::jsonb),
 'published',coalesce((select jsonb_agg(to_jsonb(p) order by p.published_at desc) from (select draft_id,body,published_at from hoop_private.editorial_published where published_at>now()-interval '30 days' order by published_at desc limit 1000) p),'[]'::jsonb));
end;
$$;
create or replace function public.hoop_editorial_authorized(p_user uuid)
returns boolean language sql security invoker set search_path='' as $$
 select current_user='service_role' and exists(select 1 from hoop_private.editorial_members where user_id=p_user);
$$;
create or replace function public.hoop_editorial_record_publication(p_user uuid,p_id text,p_body text)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if not public.hoop_editorial_authorized(p_user) then raise exception 'unauthorized' using errcode='42501'; end if;
 insert into hoop_private.editorial_published(draft_id,body,recorded_by) values(p_id,p_body,p_user) on conflict(draft_id) do nothing;
 return found;
end;
$$;
revoke all on function public.hoop_editorial_workspace(),public.hoop_editorial_authorized(uuid),public.hoop_editorial_record_publication(uuid,text,text) from public,anon,authenticated;
grant execute on function public.hoop_editorial_workspace(),public.hoop_editorial_authorized(uuid),public.hoop_editorial_record_publication(uuid,text,text) to service_role;
