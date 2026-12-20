import {parseBoxClock} from "./clock-collector/box_scores.ts";
import type {ExcitementSample} from "./excitement_trajectory.ts";
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==="object"&&!Array.isArray(x);
const integer=(x:unknown):x is number=>typeof x==="number"&&Number.isSafeInteger(x)&&x>=0;
export function embeddedBoxClock(box:unknown,game:number,at:number):ExcitementSample|null{
 if(!obj(box)||box.game_id!==game||!integer(game)||game===0||!Number.isFinite(at)||at<=0||typeof box.observed_at!=="number"||Math.abs(box.observed_at-at)>1||box.clock_observed_at!==box.observed_at||!integer(box.period)||box.period<1||box.period>8||!integer(box.home_score)||!integer(box.away_score)||!obj(box.box_clock))return null;
 const c=box.box_clock,p=parseBoxClock(c.raw,box.period);
 if(!p||c.source!==p.source||c.period!==p.period||c.remaining_seconds!==p.remaining_seconds)return null;
 return {game_id:game,at:box.observed_at,period:box.period,elapsed:box.period<=4?box.period*720-p.remaining_seconds:2880+(box.period-4)*300-p.remaining_seconds,home:box.home_score,away:box.away_score,paused:false,rating:0};
}
// Rating is a placeholder for urgency-only use; never pass this sample into viewing ratings.
