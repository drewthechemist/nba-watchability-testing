do $$ begin
 if public.hoop_play_allowance(30000,57600)<>11560 then raise exception '16-hour reserve incorrect';end if;
 if public.hoop_play_allowance(5000,36000)<>0 then raise exception 'core reserve violated';end if;
 if public.hoop_play_allowance(1161,0)<>1 then raise exception 'emergency reserve incorrect';end if;
 if public.hoop_play_allowance(30000,null)<>0 or public.hoop_play_allowance(30000,-1)<>0 or public.hoop_play_allowance(30000,86401)<>0 then raise exception 'invalid horizon accepted';end if;
end $$;
select 'PASS: dynamic optional-play allowance protects core request envelope' as result;
