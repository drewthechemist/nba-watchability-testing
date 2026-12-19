// Private research adapter. Never promotes provisional profiles or alters public ratings.
import {contextualDescriptors,categories,type Profile,type Statline} from "./player_season_context.ts";
export type CareerEvidence={career:Profile;career_complete:boolean;identity_verified:boolean;historical_reconciled:boolean;debut_verified:boolean;current_season_reconciled:boolean;usage_approved:boolean};
export type CareerSnapshot={as_of:string;through:string;players:Record<string,CareerEvidence>};
export function careerDescriptorShadow(playerId:number,line:Statline,season:Profile,snapshot:CareerSnapshot|null,slateDate:string,elapsed:number,remaining:number,regularSeason:boolean):string[]{
 if(!regularSeason||!snapshot||snapshot.as_of!==slateDate||!/^\d{4}-\d{2}-\d{2}$/.test(slateDate)||!/^\d{4}-\d{2}-\d{2}$/.test(snapshot.through)||!Number.isSafeInteger(playerId)||playerId<=0)return [];
 const previous=new Date(Date.parse(slateDate)-86400000).toISOString().slice(0,10);
 if(snapshot.through!==previous)return [];
 const e=snapshot.players[String(playerId)];
 if(!e||e.career_complete!==true||e.identity_verified!==true||e.historical_reconciled!==true||e.debut_verified!==true||e.current_season_reconciled!==true||e.usage_approved!==true||e.career.games<20||e.career.games<season.games||categories.some(k=>e.career.high[k]<season.high[k]))return [];
 return contextualDescriptors(line,{season,career:e.career,career_complete:true},elapsed,remaining).filter(x=>x.includes("regular-season career"));
}
