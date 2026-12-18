-- Read-only production schema audit. No simulated publication rows.
select conname, pg_get_constraintdef(oid) as constraint_definition
from pg_constraint where conrelid='hoop_private.editorial_published'::regclass;
select count(*) as publications,count(distinct draft_id) as distinct_ids
from hoop_private.editorial_published;
select role_name,has_function_privilege(role_name,'public.hoop_editorial_record_publication(uuid,text,text)','execute') as can_record
from (values ('anon'),('authenticated'),('service_role')) as roles(role_name);
-- Test actual conflict behavior in isolated temporary storage, never the production ledger.
begin;
create temporary table editorial_ledger_fixture(draft_id text primary key, body text not null) on commit drop;
insert into editorial_ledger_fixture values ('milestone:123:7:points-50:watch','First') on conflict(draft_id) do nothing;
insert into editorial_ledger_fixture values ('milestone:123:7:points-50:watch','Repeated') on conflict(draft_id) do nothing;
insert into editorial_ledger_fixture values ('milestone:123:7:points-50:achieved','Achievement') on conflict(draft_id) do nothing;
do $$ begin
 if (select count(*) from editorial_ledger_fixture)<>2 or (select body from editorial_ledger_fixture where draft_id='milestone:123:7:points-50:watch')<>'First' then raise exception 'ledger identity regression'; end if;
end $$;
rollback;
