#!/usr/bin/env python3
"""Run only against the disposable PostgreSQL CI service."""
import concurrent.futures
import os
import subprocess
from pathlib import Path

assert os.environ.get("PGHOST") == "127.0.0.1"
assert os.environ.get("PGDATABASE") == "scheduler_test"
def sql(query):
    return subprocess.check_output(["psql","-X","-qAt","-v","ON_ERROR_STOP=1","-c",query],text=True).strip()
def eq(actual,expected):
    assert actual==expected,(actual,expected)
sql("create role anon; create role authenticated;")
subprocess.run(["psql","-X","-v","ON_ERROR_STOP=1","-f",str(Path(__file__).with_name("ledger.sql"))],check=True)
key=sql("select 'injury:'||floor(extract(epoch from clock_timestamp())/900)::bigint::text")
def reserve():
    return sql(f"select hoop_private.reserve_workflow_slot('{key}','injury')")
eq(reserve(),"f")
eq(sql("select count(*) from hoop_private.workflow_dispatch_ledger"),"0")
sql("update hoop_private.workflow_dispatch_control set enabled=true where id=1")
eq(sql("select hoop_private.reserve_workflow_slot('wrong','injury')"),"f")
eq(sql("select hoop_private.reserve_workflow_slot(null,'injury')"),"f")
with concurrent.futures.ThreadPoolExecutor(max_workers=16) as pool:
    results=list(pool.map(lambda _:reserve(),range(32)))
eq(results.count("t"),1)
eq(results.count("f"),31)
eq(sql("select count(*) from hoop_private.workflow_dispatch_ledger"),"1")
eq(sql(f"select hoop_private.finish_workflow_dispatch('{key}',123,true)"),"f")
eq(sql(f"select hoop_private.record_workflow_dispatch('{key}','accepted',123)"),"t")
eq(sql(f"select hoop_private.record_workflow_dispatch('{key}','accepted',124)"),"f")
eq(sql(f"select hoop_private.finish_workflow_dispatch('{key}',124,true)"),"f")
eq(sql(f"select hoop_private.finish_workflow_dispatch('{key}',123,true)"),"t")
eq(reserve(),"f")
eq(sql("select state from hoop_private.workflow_dispatch_ledger"),"completed")
# Reset only the disposable fixture, then test ambiguous outcomes.
sql("truncate hoop_private.workflow_dispatch_ledger")
eq(reserve(),"t")
eq(sql(f"select hoop_private.record_workflow_dispatch('{key}','uncertain',null)"),"t")
eq(reserve(),"f")
eq(sql(f"select hoop_private.finish_workflow_dispatch('{key}',123,true)"),"f")
eq(sql("select state from hoop_private.workflow_dispatch_ledger"),"uncertain")
# Independent slot blocking and grants.
sql("update hoop_private.workflow_dispatch_ledger set slot_key='test-prior-slot'")
eq(reserve(),"f")
for role in ("anon","authenticated"):
    for sig in ("reserve_workflow_slot(text,text)","record_workflow_dispatch(text,text,bigint)","finish_workflow_dispatch(text,bigint,boolean)"):
        eq(sql(f"select has_function_privilege('{role}','hoop_private.{sig}','EXECUTE')"),"f")
    for table in ("workflow_dispatch_control","workflow_dispatch_ledger"):
        eq(sql(f"select has_table_privilege('{role}','hoop_private.{table}','SELECT,INSERT,UPDATE,DELETE')"),"f")
eq(sql("select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='hoop_private' and c.relname in ('workflow_dispatch_control','workflow_dispatch_ledger') and c.relrowsecurity"),"2")
print("PASS: 32 concurrent reservations, transition integrity, uncertain hold, permissions and RLS")
