import {adaptPlayerBox} from "./player_forecast_adapter.ts";
import type {AllAroundBaseline} from "./player_forecast_triple_double.ts";
import type {MilestoneCategory} from "./excitement_player_urgency.ts";
export function milestoneTargets(base:AllAroundBaseline){
 const targets:[MilestoneCategory,number][]=[["points",Math.ceil(Math.max(base.points_per_game+8,base.points_per_game*1.4))]];
 if(base.rebounds_per_game>=3)targets.push(["rebounds",Math.ceil(Math.max(base.rebounds_per_game+4,base.rebounds_per_game*1.5))]);
 if(base.assists_per_game>=3)targets.push(["assists",Math.ceil(Math.max(base.assists_per_game+4,base.assists_per_game*1.5))]);
 return targets;
}
type Final={game_id:number;game_date:string;player_id:number;points:number;rebounds:number;assists:number;certified_final:boolean};
type Signal={issued_at:number;alert:{game_id:number;player_id:number;category:MilestoneCategory;target:number}};
type Box={game_id:number;observed_at:number;box:unknown};
export function recall(finals:Final[],profiles:{as_of:string;through:string;players:Record<string,AllAroundBaseline>}[],signals:Signal[],boxes:Box[]){
 const dates=new Map(profiles.map(p=>[p.as_of,p]));
 if(dates.size!==profiles.length||profiles.some(p=>!p.through||p.through>=p.as_of))throw Error("Profile leakage");
 const index=new Map<string,ReturnType<typeof adaptPlayerBox>>();
 const counts=new Map<string,number>();
 for(const b of boxes){const k=b.game_id+":"+b.observed_at;counts.set(k,(counts.get(k)||0)+1);}
 for(const b of boxes){
   if(counts.get(b.game_id+":"+b.observed_at)!==1)continue;
   for(const p of adaptPlayerBox(b.box,b.game_id,b.observed_at)){
     const k=p.game_id+":"+p.player_id,h=index.get(k)||[];
     h.push(p);index.set(k,h);
   }
 }
 let extra=0,below=0,additional=0,early=0;
 const watches:{at:number;game_id:number;player_id:number;category:MilestoneCategory;target:number;shortfall:number;backup:boolean}[]=[];
 const seen=new Set<string>();
 let excluded=0;
 const events:{game_id:number;player_id:number;category:MilestoneCategory;target:number;warned:boolean;corrected:boolean;observed_crossing:boolean;below_after_seconds:number|null;first_seen_after_seconds:number|null}[]=[];
 for(const f of finals){
   const key=f.game_id+":"+f.player_id;
   if(!f.certified_final||seen.has(key))throw Error("Invalid final");
   seen.add(key);
   const base=dates.get(f.game_date)?.players[String(f.player_id)];
   if(!base||base.games<10){excluded++;continue;}
   const history=(index.get(key)||[]).sort((a,b)=>a.at-b.at);
   for(const [category,target] of milestoneTargets(base)){
     
     const signal=signals.filter(({alert:a})=>a.game_id===f.game_id&&a.player_id===f.player_id&&a.category===category&&a.target===target).sort((a,b)=>a.issued_at-b.issued_at)[0];
     const crossing=history.find(p=>p[category]>=target);
     const corrected=history.some((p,i)=>i>0&&p[category]<history[i-1][category]);
     const prior=history.filter(p=>p[category]<target).at(-1);
     // First eligible observation within one scoring play or one board/assist.
     // Use only preceding boxes. Finals and later signals are evaluation labels.
     const candidate=history.find((p,i)=>{
       const last=history[i-1];
       return last&&p.period===last.period&&p.period<=4&&p.team_id===last.team_id&&
         p.at>last.at&&p.at-last.at<=90&&p.minutes>last.minutes&&p[category]>last[category]&&
         target>p[category]&&target-p[category]<=(category==="points"?3:1)&&
         !history.slice(0,i).some(x=>x[category]>=target);
     });
     const backup=candidate&&(!signal||signal.issued_at>candidate.at);
     const at=backup?candidate.at:signal?.issued_at;
     if(at!==undefined)watches.push({at,game_id:f.game_id,player_id:f.player_id,category,target,shortfall:Math.max(0,target-f[category]),backup:!!backup});
     if(backup){extra++;if(f[category]<target)below++;}
     if(f[category]<target)continue;
     const warned=!!signal&&!corrected&&(!crossing||signal.issued_at<crossing.at);
     if(backup&&!warned&&!corrected){
       additional++;
       if(prior&&prior.at-candidate.at>=30)early++;
     }
     const floor=warned&&prior?Math.max(0,prior.at-signal.issued_at):null;
     events.push({game_id:f.game_id,player_id:f.player_id,category,target,warned,corrected,
       observed_crossing:!!crossing,below_after_seconds:floor,
       first_seen_after_seconds:warned&&crossing?crossing.at-signal.issued_at:null});
   }
 }
 function stats(rows:typeof events){
   const warned=rows.filter(x=>x.warned).length;
   return {reached:rows.length,warned,without_verified_warning:rows.length-warned,
     recall:rows.length?warned/rows.length:null,observed_crossings:rows.filter(x=>x.observed_crossing).length,
     still_below_30s:rows.filter(x=>(x.below_after_seconds??0)>=30).length,
     still_below_60s:rows.filter(x=>(x.below_after_seconds??0)>=60).length};
 }
 return {watches,backup:{extra,below,additional,early},excluded,overall:stats(events),categories:Object.fromEntries(["points","rebounds","assists"].map(c=>[c,stats(events.filter(x=>x.category===c))])),events};
}
