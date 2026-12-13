-- Proposed least-privilege migration. Apply only after hosted dependency review.
-- The live cron runs as postgres. No browser role needs direct HTTP requests.
revoke execute on function net.http_get(text,jsonb,jsonb,integer) from public,anon,authenticated;
revoke execute on function net.http_post(text,jsonb,jsonb,jsonb,integer) from public,anon,authenticated;
do $$ begin
 if has_function_privilege('anon','net.http_get(text,jsonb,jsonb,integer)','execute')
 or has_function_privilege('authenticated','net.http_get(text,jsonb,jsonb,integer)','execute')
 or has_function_privilege('anon','net.http_post(text,jsonb,jsonb,jsonb,integer)','execute')
 or has_function_privilege('authenticated','net.http_post(text,jsonb,jsonb,jsonb,integer)','execute') then raise exception 'unexpected inherited HTTP privilege';end if;
 if not has_function_privilege('postgres','net.http_post(text,jsonb,jsonb,jsonb,integer)','execute') then raise exception 'scheduler privilege lost';end if;
end $$;
