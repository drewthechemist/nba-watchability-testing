// Research-only factual descriptors; never imply a predicted final statline.
import {production,type Production,type Benchmark} from "./player_benchmarks.ts";
export function benchmarkDescriptor(p:Production,b:Benchmark|undefined,elapsed:number,strictDelta:number):string|null{
 if(!b||!Number.isInteger(b.games)||b.games<15||b.games>30||!Number.isFinite(b.mean)||b.mean<8||!Number.isFinite(b.sd)||b.sd<0||!Number.isFinite(elapsed)||elapsed<18||elapsed>68||!Number.isFinite(strictDelta)||strictDelta<2||strictDelta>6.1||![p.pts,p.reb,p.ast,p.stl,p.blk].every(x=>Number.isSafeInteger(x)&&x>=0))return null;
 const v=production(p),ratio=v/b.mean;
 // Compare achieved weighted production with usual FULL-GAME production, not a projected total.
 if(v>=b.mean*1.5&&v-b.mean>=12)return "Already 50% above usual full-game production";
 if(v>=b.mean*1.25&&v-b.mean>=8)return "Already 25% above usual full-game production";
 if(elapsed<=30&&ratio>=1.05&&v-b.mean>=2)return "Above usual full-game production before the fourth quarter";
 return null;
}
