begin;
do $$ declare j jsonb; t timestamptz:=clock_timestamp(); begin
 j:=hoop_private.startup_preview();
 if j->>'status'<>'disabled' or (j->>'player_cap')::int<>0 or (j->>'play_cap')::int<>0 then raise exception 'unsafe default';end if;
 update hoop_private.startup_control set enabled=true where id=1;
 update public.hoop_api_budget set admission_profile='goat',max_requests=30000 where id=1;
 j:=hoop_private.startup_preview();
 if j->>'status'<>'entitlement unverified' or (j->>'player_cap')::int<>0 then raise exception 'unverified upgrade';end if;
 update hoop_private.startup_control set goat_verified=true,last_started=(t at time zone 'America/New_York')::date where id=1;
 j:=hoop_private.startup_preview();
 if j->>'status'<>'already started' or (j->>'score_interval')::int<>5 then raise exception 'duplicate start or cadence';end if;
 if has_function_privilege('anon','hoop_private.startup_preview()','execute') or has_function_privilege('service_role','hoop_private.startup_preview()','execute') then raise exception 'unexpected access';end if;
end $$;
rollback;
select 'PASS: inert profile preview, unverified entitlement, duplicate start and isolation';
