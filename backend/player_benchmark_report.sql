create index if not exists player_benchmark_shadow_observed_idx on hoop_private.player_benchmark_shadow_samples(observed_at);
create or replace function hoop_private.player_benchmark_report(p_start timestamptz,p_end timestamptz) returns jsonb language sql stable security invoker set search_path='' as $$
with samples as (
 select * from hoop_private.player_benchmark_shadow_samples where observed_at>=p_start and observed_at<p_end and p_end>p_start and p_end-p_start<=interval '31 days'
), expanded as (
 select s.*,v.policy,v.rating from samples s cross join lateral (values ('strict',s.strict),('centered',s.centered)) v(policy,rating)
), transitions as (
 select *,lag(rating-baseline) over w as prior_delta,lag(observed_at) over w as prior_at from expanded
 window w as(partition by policy,game_id,player_id order by observed_at)
), policy_stats as (
 select policy,count(*) as samples,count(*) filter(where rating>baseline) as boosted,count(*) filter(where rating<baseline) as reduced,count(*) filter(where baseline<40 and rating>=40) as new_eligible,count(*) filter(where baseline>=40 and rating<40) as removed,
 round(avg(abs(rating-baseline)),3) as mean_abs_adjustment,round(avg(rating-baseline),3) as mean_signed_adjustment,
 max(abs(rating-baseline)) as max_adjustment,
 count(*) filter(where prior_at is not null and observed_at-prior_at<=interval '120 seconds') as comparable_transitions,
 round(avg(abs(rating-baseline-prior_delta)) filter(where prior_at is not null and observed_at-prior_at<=interval '120 seconds'),3) as mean_adjustment_change
 from transitions group by policy
), summary as (
 select count(*) as observations,count(distinct game_id) as games,count(distinct player_id) as players,count(distinct (game_id,player_id)) as player_games,count(distinct ((observed_at at time zone 'America/New_York')-interval '5 hours')::date) as slates,min(observed_at) as first_at,max(observed_at) as last_at from samples
)
select jsonb_build_object('status',case when p_start is null or p_end is null or p_end<=p_start or p_end-p_start>interval '31 days' then 'invalid_window' when observations=0 then 'insufficient_data' when games<30 or slates<7 or player_games<200 then 'collecting' else 'review_ready' end,'coverage',to_jsonb(summary),'policies',coalesce((select jsonb_object_agg(policy,to_jsonb(policy_stats)-'policy') from policy_stats),'{}'::jsonb),'review_minimum',jsonb_build_object('games',30,'slates',7,'player_games',200),'scope','matched eligible benchmark observations only; not full leaderboard coverage or entertainment ground truth') from summary;
$$;
revoke all on function hoop_private.player_benchmark_report(timestamptz,timestamptz) from public,anon,authenticated;
