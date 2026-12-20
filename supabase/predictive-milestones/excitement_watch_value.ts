import type {ViewingFrame} from "./excitement_viewing_simulation.ts";
type Watch={at:number;game_id:number;category:string;shortfall:number};
export function evaluateWatch(frames:ViewingFrame[],watch:Watch){
 const {at,game_id,shortfall,category}=watch;
 const fresh=(f:ViewingFrame,t:number)=>f.games.filter(g=>!g.paused&&g.observed_at<=t&&t-g.observed_at<30&&Number.isFinite(g.rating));
 const first=frames.findLastIndex(f=>f.at<=at);
 const now=first<0?[]:fresh(frames[first],at);
 const target=now.find(g=>g.game_id===game_id);
 const others=now.filter(g=>g.game_id!==game_id).sort((a,b)=>b.rating-a.rating||a.game_id-b.game_id);
 const rival=others[0];
 // The recommendation sees only the current slate. Lock the alternative before scoring.
 const tune=!!target&&!!rival&&target.rating>=80&&target.rating>=rival.rating+5&&!others.some(g=>g.critical);
 let covered=0,hot=0,paired=0,delta=0;
 for(let i=Math.max(first,0);i<frames.length&&frames[i].at<at+180;i++){
   const f=frames[i],t=Math.max(at,f.at),games=fresh(f,t);
   const a=games.find(g=>g.game_id===game_id);
   if(!a)continue;
   const end=Math.min(at+180,frames[i+1]?.at??t,a.observed_at+30);
   const dt=Math.max(0,end-t);
   covered+=dt;
   if(a.rating>=80)hot+=dt;
   const b=games.find(g=>g.game_id===rival?.game_id);
   if(b){
     const overlap=Math.max(0,Math.min(end,b.observed_at+30)-t);
     paired+=overlap;delta+=overlap*(a.rating-b.rating);
   }
 }
 return {tier:tune?"Tune In Now":"Milestone Watch",outcome:shortfall===0?"hit":shortfall<=(category==="points"?3:1)?"near":"miss",
   rival:rival?.game_id??null,covered,hot,paired,mean_advantage:paired>=60?delta/paired:null};
}
export function watchReport(frames:ViewingFrame[],watches:Watch[]){
 const rows=watches.map(w=>({...w,...evaluateWatch(frames,w)}));
 const stats=(list:typeof rows)=>({count:list.length,high_intensity_30s:list.filter(x=>x.hot>=30).length,
   insufficient_coverage:list.filter(x=>x.covered<60).length,
   comparable:list.filter(x=>x.mean_advantage!==null).length,
   better:list.filter(x=>x.mean_advantage!==null&&x.mean_advantage>0).length,
   worse:list.filter(x=>x.mean_advantage!==null&&x.mean_advantage<0).length});
 return {rows,summary:{hit:stats(rows.filter(x=>x.outcome==="hit")),near:stats(rows.filter(x=>x.outcome==="near")),
   miss:stats(rows.filter(x=>x.outcome==="miss")),tune:stats(rows.filter(x=>x.tier==="Tune In Now"))}};
}