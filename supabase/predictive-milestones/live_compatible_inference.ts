// Frozen live-compatible ensemble, research only. No provider calls.
export const MODEL_VERSION="live-compatible-2026-12-16-v1";
const mean=[.4007686581976491,.4579626149137127,.5779810936880077,.5627125169035042,5.818397063394333,.4528135533372299];
const scale=[.10101631235993994,.3171037897414305,.4360978017775502,.1706614748892771,7.030972565363272,.37648283686223155];
const logistic=[1.5780060169891965,1.4237397281843858,-.7775590372979551,.44932835853067615,-1.0255579564195343,-.513950807536729];
const count=[.1536829414853604,.4411495063457365,.24241344755570154,-.07186578578244547,-.46329748813399796,-.6637533978185213];
export type Input={points:number;elapsed:number;margin:number;priorElapsed:number};
export function predict50(x:Input){
 const {points,elapsed,margin,priorElapsed}=x;
 if(!Number.isSafeInteger(points)||points<15||points>=50||!Number.isFinite(elapsed)||elapsed<12||elapsed>=48||!Number.isSafeInteger(margin)||margin<0||!Number.isFinite(priorElapsed)||priorElapsed<0||elapsed-priorElapsed<3||elapsed-priorElapsed>6)return null;
 const rem=48-elapsed;
 const f=[points/50,rem/24,Math.min(margin,40)/20,points/elapsed,(50-points)/Math.max(rem,1),margin*elapsed/960];
 const z=f.map((v,i)=>(v-mean[i])/scale[i]);
 const dot=(c:number[],b:number)=>z.reduce((a,v,i)=>a+v*c[i],b);
 const p=1/(1+Math.exp(-dot(logistic,-9.535848153943787)));
 const mu=Math.exp(dot(count,1.1449682600913835));
 if(!Number.isFinite(mu))return null;
 let term=Math.exp(-mu),cdf=term;
 for(let k=1;k<50-points;k++){term*=mu/k;cdf+=term;}
 const q=Math.max(0,Math.min(1,1-cdf));
 const probability=(p+q)/2,threshold=elapsed<36?.7:.3;
 return {model_version:MODEL_VERSION,probability,threshold,alert:probability>=threshold};
}
