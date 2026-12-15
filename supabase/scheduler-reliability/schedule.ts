// Pure planning logic. No network, credentials or production writes.
export type Slot={kind:"pregame"|"injury";key:string;workflow:string};
export function dueSlot(now:Date,injuryDue:boolean):Slot|null{
 if(!Number.isFinite(now.getTime()))return null;
 const parts=Object.fromEntries(new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(now).map(p=>[p.type,p.value]));
 const day=parts.year+"-"+parts.month+"-"+parts.day,h=Number(parts.hour),m=Number(parts.minute);
 // Recover a missed daily slot only within a bounded one-hour window.
 if(h===5||h===13)return {kind:"pregame",key:day+":pregame:"+h,workflow:"pregame-v04.yml"};
 // UTC bucket avoids repeated keys during daylight-saving fall-back.
 if(injuryDue)return {kind:"injury",key:"injury:"+Math.floor(now.getTime()/900000),workflow:"adaptive-injury-refresh.yml"};
 return null;
}
export function canDispatch(slot:Slot|null,enabled:boolean,claimedKeys:ReadonlySet<string>,busy:boolean):boolean{
 return enabled===true&&slot!==null&&!busy&&!claimedKeys.has(slot.key);
}
