begin;
do $$ begin
 if hoop_private.service_day('2026-12-13 16:59:00+00') is not null then raise exception 'winter early start'; end if;
 if hoop_private.service_day('2026-12-13 17:00:00+00') is distinct from date '2026-12-13' then raise exception 'winter noon'; end if;
 if hoop_private.service_day('2026-12-14 08:59:00+00') is distinct from date '2026-12-13' then raise exception 'overnight date'; end if;
 if hoop_private.service_day('2026-12-14 09:00:00+00') is not null then raise exception 'winter cutoff'; end if;
 if hoop_private.service_day('2027-07-01 16:00:00+00') is distinct from date '2027-07-01' then raise exception 'summer noon'; end if;
 if hoop_private.service_day('2027-07-02 08:00:00+00') is not null then raise exception 'summer cutoff'; end if;
 if hoop_private.daily_start()<>'disabled' then raise exception 'default must be disabled'; end if;
 if has_function_privilege('anon','hoop_private.daily_start()','execute') then raise exception 'public access'; end if;
end $$;
rollback;
select 'PASS: Eastern operating window, midnight, DST and disabled default' as result;
