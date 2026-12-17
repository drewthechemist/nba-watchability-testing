export type RatingExplanation={category:"base"|"flow"|"achievement";text:string;effective_points:number};
export function explainRating(base:number,flow:number,final:number,baseReasons:string[],flowReasons:string[],achievementReasons:string[],home:number,away:number):RatingExplanation[]{
 const round=(n:number)=>Math.round(n*10)/10;
 if(![base,flow,final].every(Number.isFinite)||base<0||base>flow||flow>final||final>100)return [];
 const margin=Math.abs(home-away);
 const context=baseReasons.filter(r=>!/^(?:one-possession game|two-possession game|game in progress)$/i.test(r));
 const baseText=[margin===0?"Tied game":margin+"-point margin",...context].join(" · ");
 const rows:RatingExplanation[]=[{category:"base",text:baseText,effective_points:round(base)}];
 // Flow is a single overlapping signal group; never attribute its bonus to each reason.
 if(flow>base&&flowReasons.length)rows.push({category:"flow",text:[...new Set(flowReasons)].slice(0,2).join(" · "),effective_points:round(flow-base)});
 // Achievement floors only add the amount above the already-adjusted rating.
 if(final>flow&&achievementReasons.length)rows.push({category:"achievement",text:achievementReasons[0],effective_points:round(final-flow)});
 // Base is the baseline, not a competing bonus. Lead with the largest effective uplift.
 return rows.sort((a,b)=>Number(a.category==="base")-Number(b.category==="base")||b.effective_points-a.effective_points).slice(0,3);
}
