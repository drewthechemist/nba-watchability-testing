// Bounded cross-invocation history; only sampled score changes, never play-by-play.
export type Row={game_id:number;matchup:string;score:number;period:number;clock:string;home_score:number;away_score:number;reasons:string[];critical:boolean;paused?:boolean};
export type Sample={at:number;t:number;a:number;b:number};
export type History=Record<string,Sample[]>;
export type MomentumPolicy={surgePoints:number;surgeMargin:number;contextSensitive?:boolean;sustained?:boolean};
export const DEFAULT_MOMENTUM_POLICY:Readonly<MomentumPolicy>=Object.freeze({surgePoints:8,surgeMargin:15});
export function momentum(rows:Row[],previous:History,now:number,clock:(v:unknown)=>number|null,policy:Readonly<MomentumPolicy>=DEFAULT_MOMENTUM_POLICY){
 const history:History={};
 const rankings=rows.map(row=>{
  const r={...row,reasons:[...row.reasons],base_score:row.score,momentum_bonus:0};
  const c=clock(r.clock);if(c===null)return r;
  const t=r.period<=4?r.period*720-c:2880+(r.period-4)*300-c;
  const a=r.away_score,b=r.home_score,k=String(r.game_id);
  let h=(Array.isArray(previous[k])?previous[k]:[]).filter(s=>s&&[s.at,s.t,s.a,s.b].every(Number.isFinite));
  const last=h.at(-1);
  if(last&&(now<last.at||now-last.at>45||t<last.t||a<last.a||b<last.b))h=[];
  h=[...h,{at:now,t,a,b}].filter(s=>t-s.t>=0&&t-s.t<=300&&now-s.at>=0&&now-s.at<=600).slice(-64);
  history[k]=h;
  const [away,home]=r.matchup.split(" @ ");
  const seen=new Set<string>();
  // Repeated unchanged polls cannot keep an old scoring event alive indefinitely.
  const changes=h.slice(1).filter((s,i)=>s.a!==h[i].a||s.b!==h[i].b);
  if(!changes.length||now-changes.at(-1)!.at>90)return r;
  for(const s of h){
   const dt=t-s.t;if(dt<30||dt>300||now-s.at>180)continue;
   for(const [team,scored,allowed,oldDef,newDef] of [[away,a-s.a,b-s.b,s.b-s.a,b-a],[home,b-s.b,a-s.a,s.a-s.b,a-b]] as [string,number,number,number,number][]){
    if(dt<=180&&scored>=policy.surgePoints&&scored-allowed>=policy.surgePoints&&Math.abs(a-b)<=policy.surgeMargin){
     const key="surge:"+team;
     if(!seen.has(key)){r.reasons.push(team+": "+scored+"–"+allowed+" scoring surge in observed window");seen.add(key)}
     const bonus=policy.contextSensitive?(oldDef>0&&Math.abs(newDef)<oldDef?8:oldDef>=0?4:2):8;
     r.momentum_bonus=Math.max(r.momentum_bonus,bonus);
    }
    // Challenger: sustained net runs over a longer game-clock window, not ordinary exchanges.
    if(policy.sustained&&dt>=90&&dt<=300&&now-s.at<=180&&scored>=12&&scored-allowed>=8&&oldDef>=4&&Math.abs(newDef)<oldDef&&Math.abs(a-b)<=10&&!seen.has("surge:"+team)){
     r.reasons.push(team+": "+scored+"–"+allowed+" sustained scoring surge in observed window");
     seen.add("surge:"+team);r.momentum_bonus=Math.max(r.momentum_bonus,6);
    }
    if(oldDef>=12&&oldDef-newDef>=10&&newDef>=-5&&newDef<=5){
     const key="comeback:"+team;
     if(!seen.has(key)){r.reasons.push(team+": erased most of a "+oldDef+"-point deficit in observed window");seen.add(key)}
     r.momentum_bonus=Math.max(r.momentum_bonus,12);
    }
   }
  }
  r.score=Math.round(Math.min(100,r.score+r.momentum_bonus)*10)/10;
  return r;
 });
 return {history,rankings:rankings.sort((a,b)=>b.score-a.score||a.game_id-b.game_id)};
}
