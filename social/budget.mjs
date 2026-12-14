// Estimated post-creation budget only. Integer microdollars avoid rounding errors.
// Real publisher must reserve every attempted billable operation durably before sending.
export const DEFAULT_BUDGET=10000000;
export function estimatedPostCost(text){
 if(typeof text!=="string")throw Error("Invalid post text");
 // Conservative classification: ambiguous URLs must be treated as linked.
 return /https?:|www\.|(?:[\p{L}\p{N}-]+\.)+[\p{L}]{2,}/iu.test(text)?200000:15000;
}
function month(ms){
 if(!Number.isSafeInteger(ms))throw Error("Invalid timestamp");
 return new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",year:"numeric",month:"2-digit"}).format(ms);
}
export function budgetDecision(items,text,now,limit=DEFAULT_BUDGET){
 if(!Number.isSafeInteger(limit)||limit<0||!Array.isArray(items))throw Error("Invalid budget");
 const current=month(now);
 let spent=0;
 for(const i of items){
  if(i.status!=="simulated")continue;
  if(month(i.sentAt)!==current)continue;
  const cost=i.estimatedCost??estimatedPostCost(i.candidate?.text);
  if(!Number.isSafeInteger(cost)||cost<15000)throw Error("Invalid cost record");
  spent+=cost;
 }
 const next=estimatedPostCost(text);
 return {allowed:spent+next<=limit,spent,next,limit,currency:"USD",unit:"microdollars",scope:"post-creation-estimate"};
}
