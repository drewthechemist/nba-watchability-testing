// Research-only logistic challenger. No provider calls or public rating integration.
// Train on earlier seasons; select thresholds on a separate validation season.
export type ScoringFeatures={points:number;elapsed:number;remaining:number;margin:number;recentPoints:number;recentMinutes:number;priorMean:number;priorGames:number};
export type Example={features:ScoringFeatures;hit:boolean;weight:number};
export type Model={version:"logistic-v3";weights:number[]};
export function features(x:ScoringFeatures):number[]{
 const {points,elapsed,remaining,margin,recentPoints,recentMinutes,priorMean,priorGames}=x;
 if(!Object.values(x).every(Number.isFinite)||!Number.isInteger(points)||points<0||points>=50||elapsed<=0||remaining<=0||remaining>48||elapsed+remaining<47.99||margin<0||recentPoints<0||recentPoints>points||recentMinutes<=0||recentMinutes>elapsed||priorMean<0||priorMean>100||!Number.isSafeInteger(priorGames)||priorGames<0)throw Error("invalid features");
 const prior=(priorMean*priorGames+12*10)/(priorGames+10);
 return [1,points/50,remaining/24,Math.min(margin,40)/20,Math.min(points/elapsed,3),Math.min(recentPoints/recentMinutes,3),prior/25,(50-points)/Math.max(remaining,1)/3,Math.min(margin,40)/20*(1-remaining/48)];
}
const sigmoid=(z:number)=>z>=0?1/(1+Math.exp(-z)):Math.exp(z)/(1+Math.exp(z));
export function predict(model:Model,x:ScoringFeatures){
 const v=features(x);
 if(model.version!=="logistic-v3"||model.weights.length!==v.length||!model.weights.every(Number.isFinite))throw Error("invalid model");
 return sigmoid(v.reduce((s,n,i)=>s+n*model.weights[i],0));
}
export function fit(examples:readonly Example[],options={iterations:600,learningRate:.25,l2:.001}):Model{
 if(!examples.length||examples.length>2000000||!Number.isSafeInteger(options.iterations)||options.iterations<1||options.iterations>2000||!Number.isFinite(options.learningRate)||options.learningRate<=0||options.learningRate>1||!Number.isFinite(options.l2)||options.l2<0)throw Error("invalid training configuration");
 const rows=examples.map(e=>{if(typeof e.hit!=="boolean"||!Number.isFinite(e.weight)||e.weight<=0)throw Error("invalid example");return {v:features(e.features),y:Number(e.hit),w:e.weight}});
 if(!rows.some(r=>r.y===1)||!rows.some(r=>r.y===0))throw Error("both outcome classes required");
 const total=rows.reduce((s,r)=>s+r.w,0);
 const weights=Array(rows[0].v.length).fill(0) as number[];
 for(let step=0;step<options.iterations;step++){
  const grad=weights.map(()=>0);
  for(const r of rows){
   const err=(sigmoid(r.v.reduce((s,n,i)=>s+n*weights[i],0))-r.y)*r.w/total;
   for(let i=0;i<grad.length;i++)grad[i]+=err*r.v[i];
  }
  for(let i=0;i<weights.length;i++)weights[i]-=options.learningRate*(grad[i]+(i?options.l2*weights[i]:0));
 }
 if(!weights.every(Number.isFinite))throw Error("nonfinite fit");
 return {version:"logistic-v3",weights};
}
export function probabilityMetrics(model:Model,examples:readonly Example[]){
 if(!examples.length)throw Error("empty evaluation");
 let weight=0,brier=0,logLoss=0;
 const bins=Array.from({length:10},()=>({weight:0,probabilitySum:0,hitSum:0}));
 for(const e of examples){
  if(typeof e.hit!=="boolean"||!Number.isFinite(e.weight)||e.weight<=0)throw Error("invalid example");
  const p=predict(model,e.features),y=Number(e.hit),q=Math.max(1e-12,Math.min(1-1e-12,p)),w=e.weight;
  weight+=w;brier+=w*(p-y)**2;logLoss-=w*(y*Math.log(q)+(1-y)*Math.log(1-q));
  const b=bins[Math.min(9,Math.floor(p*10))];b.weight+=w;b.probabilitySum+=w*p;b.hitSum+=w*y;
 }
 return {brier:brier/weight,logLoss:logLoss/weight,bins:bins.map((b,i)=>({bin:i,weight:b.weight,meanProbability:b.weight?b.probabilitySum/b.weight:null,actualRate:b.weight?b.hitSum/b.weight:null}))};
}
