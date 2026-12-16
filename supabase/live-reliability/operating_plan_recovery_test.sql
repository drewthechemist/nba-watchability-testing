-- Run only against an isolated database after applying recovery proposal.
do $test$
declare t timestamptz:='2026-12-16 01:30:00+00'; o timestamptz:='2026-12-15 18:00:00+00';
 p jsonb:='{"date":"2026-12-15","complete_remaining_slate":true,"predictions":[{"game_id":1,"tipoff":"2026-12-16T01:00:00Z"},{"game_id":2,"tipoff":"2026-12-16T04:00:00Z"}]}';
 c jsonb;
begin
 c:=hoop_private.plan_recovery_candidate(t,o,p);
 if c->>'status' is distinct from 'eligible' or c->>'game_count' is distinct from '2' then raise exception 'valid slate rejected';end if;
 if hoop_private.plan_recovery_candidate(t,o,p||'{"date":"2026-12-14"}')->>'status' is distinct from 'unavailable' then raise exception 'wrong day accepted';end if;
 if hoop_private.plan_recovery_candidate(t,o,p||'{"complete_remaining_slate":false}')->>'status' is distinct from 'unavailable' then raise exception 'incomplete slate accepted';end if;
 if hoop_private.plan_recovery_candidate(t,t-interval '19 hours',p)->>'status' is distinct from 'unavailable' then raise exception 'stale slate accepted';end if;
 if hoop_private.plan_recovery_candidate(t,o,p||'{"predictions":[]}')->>'status' is distinct from 'unavailable' then raise exception 'empty slate accepted';end if;
 if hoop_private.plan_recovery_candidate(t,o,jsonb_set(p,'{predictions,1,game_id}','1'))->>'status' is distinct from 'unavailable' then raise exception 'duplicate accepted';end if;
 if hoop_private.plan_recovery_candidate(t,o,jsonb_set(p,'{predictions,1,tipoff}','"invalid"'))->>'status' is distinct from 'unavailable' then raise exception 'malformed tip accepted';end if;
 if hoop_private.plan_recovery_candidate(t,'2026-12-16 01:15:00+00',p)->>'status' is distinct from 'unavailable' then raise exception 'partial day accepted';end if;
 if hoop_private.plan_recovery_candidate(t,o,jsonb_set(p,'{predictions,1,tipoff}','"2026-12-16T06:00:00Z"'))->>'status' is distinct from 'unavailable' then raise exception 'cross-day game accepted';end if;
end $test$;
