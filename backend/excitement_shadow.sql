-- Staged migration; not activated by repository merge.
create table if not exists hoop_private.excitement_shadow_state (
 id integer primary key check(id=1), revision bigint not null default 0,
 observed_at timestamptz, history jsonb not null default '{}'::jsonb,
 check(jsonb_typeof(history)='object')
);
insert into hoop_private.excitement_shadow_state(id) values(1) on conflict do nothing;
create table if not exists hoop_private.excitement_shadow_predictions (
 game_id bigint not null check(game_id>0), observed_at timestamptz not null,
 model text not null check(model='unified-watch-v1'), prediction jsonb not null,
 primary key(game_id,observed_at,model),check(jsonb_typeof(prediction)='object')
);
alter table hoop_private.excitement_shadow_state enable row level security;
alter table hoop_private.excitement_shadow_predictions enable row level security;
revoke all on hoop_private.excitement_shadow_state,hoop_private.excitement_shadow_predictions from public,anon,authenticated;
grant select,update on hoop_private.excitement_shadow_state to service_role;
grant select,insert on hoop_private.excitement_shadow_predictions to service_role;
create or replace function public.hoop_excitement_shadow_input() returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('now',extract(epoch from now()),'revision',s.revision,'history',s.history,'observed',extract(epoch from f.observed_at),'rows',coalesce(f.payload->'rankings','[]'::jsonb))
 from hoop_private.excitement_shadow_state s left join public.hoop_feed f on f.kind='live' and f.observed_at between now()-interval '30 seconds' and now() where s.id=1;
$$;
revoke all on function public.hoop_excitement_shadow_input() from public,anon,authenticated;
grant execute on function public.hoop_excitement_shadow_input() to service_role;
create or replace function public.hoop_excitement_shadow_finish(p_revision bigint,p_observed double precision,p_history jsonb,p_watches jsonb) returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if p_revision is null or p_observed is null or p_observed not between extract(epoch from now())-45 and extract(epoch from now()) or jsonb_typeof(p_history) is distinct from 'object' or length(p_history::text)>1000000 or jsonb_typeof(p_watches) is distinct from 'array' or jsonb_array_length(p_watches)>30 then raise exception 'invalid shadow batch'; end if;
 if exists(select 1 from jsonb_array_elements(p_watches) w where w->>'visibility' is distinct from 'private' or w->>'model' is distinct from 'unified-watch-v1' or w->>'calibrated' is distinct from 'false' or (w->>'game_id') is null or (w->>'observed_at')::double precision is distinct from p_observed) then raise exception 'invalid prediction';end if;
 update hoop_private.excitement_shadow_state set revision=revision+1,observed_at=to_timestamp(p_observed),history=p_history where id=1 and revision=p_revision and (observed_at is null or observed_at<to_timestamp(p_observed));
 if not found then return false;end if;
 insert into hoop_private.excitement_shadow_predictions select (w->>'game_id')::bigint,to_timestamp(p_observed),w->>'model',w from jsonb_array_elements(p_watches) w on conflict do nothing;
 return true;
end $$;
revoke all on function public.hoop_excitement_shadow_finish(bigint,double precision,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.hoop_excitement_shadow_finish(bigint,double precision,jsonb,jsonb) to service_role;
