begin;
do $$ begin
 if hoop_private.budget_delay(15,1500,57600,false)<>40 then raise exception 'opening pace mismatch'; end if;
 if hoop_private.budget_delay(15,1500,57600,true)<>15 then raise exception 'critical priority lost'; end if;
 if hoop_private.budget_delay(15,100,7200,true)<60 then raise exception 'reserve bypassed'; end if;
 if hoop_private.budget_delay(300,1500,57600,false)<>300 then raise exception 'idle pacing changed'; end if;
 if hoop_private.budget_delay(60,1500,57600,false)<>60 then raise exception 'halftime pacing changed'; end if;
 if (select budget_pacing from hoop_private.scheduler where id=1) then raise exception 'baseline must remain opt-in'; end if;
 if has_function_privilege('anon','hoop_private.budget_delay(integer,integer,double precision,boolean)','execute') then raise exception 'public access'; end if;
end $$;
rollback;
select 'PASS: pacing policy, reserve, critical priority and disabled default' as result;
