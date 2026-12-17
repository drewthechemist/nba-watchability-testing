// Experimental pursuit screening, not calibrated probability.
// A player's current per-minute rates are shrunk toward broad provisional priors.
export type Player={pts:number;reb:number;ast:number;minutes_played?:number};
export function tripleDoublePursuit(p:Player,elapsed:number,remaining:number,margin:number){
 const min=p.minutes_played;
 if(![elapsed,remaining,margin].every(Number.isFinite)||elapsed<18||elapsed>48||remaining<=0||elapsed+remaining>48.01||min===undefined||!Number.isFinite(min)||min<8||min>elapsed+.1||![p.pts,p.reb,p.ast].every(x=>Number.isSafeInteger(x)&&x>=0))return null;
 const stats=[p.pts,p.reb,p.ast],gaps=stats.map(x=>Math.max(0,10-x));
 if(gaps.every(x=>x===0))return null;
 const share=Math.min(.94,min/elapsed);
 const abs=Math.abs(margin), late=elapsed>=36;
 const opportunity=abs>=25?(late?.2:.5):abs>=18?(late?.4:.7):abs>=12?(late?.75:.9):1;
 const expectedMinutes=Math.min(remaining,remaining*share*opportunity);
 const prior=[.45,.17,.13],rates=stats.map((x,i)=>(x+8*prior[i])/(min+8));
 const projected=stats.map((x,i)=>x+rates[i]*expectedMinutes);
 const feasibility=gaps.reduce((s,g,i)=>g===0?s:Math.min(s,rates[i]*expectedMinutes/g),Infinity);
 const tier=expectedMinutes>=1&&feasibility>=1.15?"strong":expectedMinutes>=2&&feasibility>=.8?"watch":"none";
 return {expectedMinutes,projected,gaps,feasibility,tier};
}
