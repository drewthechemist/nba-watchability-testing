-- Fixed forecast windows anchored to first alert; repeated forecasts do not extend an episode.
create or replace view hoop_private.excitement_shadow_episodes with (security_invoker=true) as
with recursive signals as (
 select p.game_id,p.observed_at,p.model,s.value->>'signal' signal,s.value->>'model' signal_model,
 (s.value->>'elapsed')::numeric elapsed,(s.value->>'horizon_seconds')::numeric horizon,
 row_number() over(partition by p.game_id,s.value->>'signal',s.value->>'model' order by p.observed_at) rn
 from hoop_private.excitement_shadow_predictions p cross join lateral jsonb_array_elements(p.prediction->'signals') s
), episodes as (
 select s.*,s.observed_at episode_start,s.elapsed+s.horizon episode_end from signals s where rn=1
 union all
 select s.*,case when s.elapsed>e.episode_end or s.elapsed<e.elapsed or s.observed_at-e.observed_at>interval '5 minutes' then s.observed_at else e.episode_start end,
 case when s.elapsed>e.episode_end or s.elapsed<e.elapsed or s.observed_at-e.observed_at>interval '5 minutes' then s.elapsed+s.horizon else e.episode_end end
 from episodes e join signals s on s.game_id=e.game_id and s.signal=e.signal and s.signal_model=e.signal_model and s.rn=e.rn+1
), grouped as (
 select game_id,signal,signal_model,episode_start,count(*) alerts from episodes group by game_id,signal,signal_model,episode_start
)
select g.*,coalesce(o.status,'pending') status,o.lead_seconds
from grouped g join episodes e on e.game_id=g.game_id and e.signal=g.signal and e.signal_model=g.signal_model and e.observed_at=g.episode_start
left join hoop_private.excitement_shadow_outcomes o on (o.game_id,o.observed_at,o.model,o.signal)=(e.game_id,e.observed_at,e.model,e.signal);
revoke all on hoop_private.excitement_shadow_episodes from public,anon,authenticated;
grant select on hoop_private.excitement_shadow_episodes to service_role;
