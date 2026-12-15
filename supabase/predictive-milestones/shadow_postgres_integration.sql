-- Run exclusively in disposable CI database after private_storage_proposal.sql.
\set ON_ERROR_STOP on
begin;
set local role service_role;
insert into hooptensity_predictive_private.observations values ('ci-v1',1,1,to_timestamp(20),24,34,'high-confidence pursuit');
do $$
begin
 begin
  insert into hooptensity_predictive_private.observations values ('ci-v1',1,1,to_timestamp(20),24,35,'watch');
  raise exception 'duplicate accepted';
 exception when unique_violation then null;
 end;
 begin
  insert into hooptensity_predictive_private.observations values ('ci-v1',1,2,to_timestamp(20),24,50,'watch');
  raise exception 'invalid alert accepted';
 exception when check_violation then null;
 end;
 if (select count(*) from hooptensity_predictive_private.observations) <> 1 then raise exception 'unexpected observations'; end if;
end $$;
rollback;
do $$
begin
 if exists(select 1 from hooptensity_predictive_private.observations) then raise exception 'rollback failed'; end if;
 if has_schema_privilege('anon','hooptensity_predictive_private','USAGE') or has_schema_privilege('authenticated','hooptensity_predictive_private','USAGE') then raise exception 'public schema access'; end if;
 if has_table_privilege('anon','hooptensity_predictive_private.observations','SELECT') or has_table_privilege('authenticated','hooptensity_predictive_private.final_games','SELECT') then raise exception 'public table access'; end if;
end $$;
