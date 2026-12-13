begin;
do $$ declare t timestamptz:='2026-12-13 16:50:00+00'; d date:='2026-12-13'; f timestamptz:='2026-12-13 17:00:00+00'; l timestamptz:='2026-12-14 03:00:00+00'; begin
 if hoop_private.planned_window(t,d,t-interval '1 hour',f,l)<>'eligible' then raise exception 'early tipoff missed';end if;
 if hoop_private.planned_window(t-interval '10 minutes',d,t-interval '1 hour',f,l)<>'standby' then raise exception 'premature start';end if;
 if hoop_private.planned_window(t,d,t-interval '19 hours',f,l)<>'schedule unavailable' then raise exception 'stale plan accepted';end if;
 if hoop_private.planned_window(t,d,t,null,null)<>'no games' then raise exception 'empty slate';end if;
 if hoop_private.planned_window(l+interval '4 hours',d,l,f,l)<>'window ended' then raise exception 'overnight bound';end if;
 if hoop_private.planned_window('2027-07-01 15:50+00','2027-07-01','2027-07-01 15:00+00','2027-07-01 16:00+00','2027-07-01 22:00+00')<>'eligible' then raise exception 'summer noon missed';end if;
 if has_function_privilege('anon','hoop_private.planned_window(timestamptz,date,timestamptz,timestamptz,timestamptz)','execute') then raise exception 'public access';end if;
end $$;
rollback;
select 'PASS: schedule-driven operating window, early games, stale plans, empty slates and overnight cutoff';
