begin;
do $$ declare t timestamptz:=clock_timestamp(); d date:=(t at time zone 'America/New_York')::date; f timestamptz:=(d+time '12:00') at time zone 'America/New_York'; l timestamptz:=(d+time '22:00') at time zone 'America/New_York'; begin
 if hoop_private.publish_plan(d,t,f,l,2)<>'published' then raise exception 'initial publication failed';end if;
 if hoop_private.publish_plan(d,t,null,null,0)<>'unchanged' then raise exception 'same timestamp overwrite';end if;
 if ( (t-interval '1 second') at time zone 'America/New_York')::date=d then
 if hoop_private.publish_plan(d,t-interval '1 second',null,null,0)<>'unchanged' then raise exception 'stale overwrite';end if;
 end if;
 if (select game_count from hoop_private.daily_plan where service_date=d)<>2 then raise exception 'plan corrupted';end if;
 begin
 perform hoop_private.publish_plan(d,t+interval '1 hour',f,l,2);
 raise exception 'future accepted';
 exception when invalid_parameter_value then null;end;
 begin
 perform hoop_private.publish_plan(d,t,f,l,0);
 raise exception 'invalid empty accepted';
 exception when invalid_parameter_value then null;end;
 if has_function_privilege('anon','hoop_private.publish_plan(date,timestamptz,timestamptz,timestamptz,integer)','execute')
 or has_function_privilege('authenticated','hoop_private.publish_plan(date,timestamptz,timestamptz,timestamptz,integer)','execute')
 or has_function_privilege('service_role','hoop_private.publish_plan(date,timestamptz,timestamptz,timestamptz,integer)','execute') then raise exception 'unexpected execution grant';end if;
end $$;
rollback;
select 'PASS: operator-only plan publication, timestamp fencing and validation';
