// Full season-to-date regular-season appearances; not a rolling sample.
export const categories=["pts","reb","ast","stl","blk"] as const;
export type Category=typeof categories[number];
export type Statline=Record<Category,number>;
export type Appearance=Statline&{player_id:number;game_id:number;date:string;minutes:number};
export type Profile={games:number;average:Statline;high:Statline};
export type Context={season:Profile;career?:Profile;career_complete?:true;recent?:Profile};
const dateOK=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const statOK=(r:Statline)=>categories.every(k=>Number.isSafeInteger(r[k])&&r[k]>=0);
export function seasonProfiles(rows:Appearance[],asOf:string):Record<string,Profile>{
 if(!dateOK(asOf))throw Error("invalid cutoff");
 const groups=new Map<number,Appearance[]>(),seen=new Set<string>();
 for(const r of rows){
 if(!dateOK(r.date)||r.date>=asOf)continue;
 if(!Number.isSafeInteger(r.player_id)||r.player_id<=0||!Number.isSafeInteger(r.game_id)||r.game_id<=0||!statOK(r)||!Number.isFinite(r.minutes)||r.minutes<=0||r.minutes>70)continue;
 const key=r.player_id+":"+r.game_id;if(seen.has(key))throw Error("duplicate appearance");seen.add(key);
 const a=groups.get(r.player_id)||[];a.push(r);groups.set(r.player_id,a);
 }
 const result:Record<string,Profile>={};
 for(const [id,a] of groups){const average={} as Statline,high={} as Statline;for(const k of categories){average[k]=a.reduce((s,r)=>s+r[k],0)/a.length;high[k]=Math.max(...a.map(r=>r[k]));}result[id]={games:a.length,average,high};}
 return result;
}
const names:Record<Category,string>={pts:"points",reb:"rebounds",ast:"assists",stl:"steals",blk:"blocks"};
const floors:Statline={pts:20,reb:10,ast:8,stl:4,blk:4};
function validProfile(p:Profile|undefined){return !!p&&Number.isSafeInteger(p.games)&&p.games>=10&&statOK(p.high)&&categories.every(k=>Number.isFinite(p.average[k])&&p.average[k]>=0&&p.average[k]<=p.high[k]);}
export function contextualDescriptors(p:Statline,c:Context,elapsed:number,remaining:number):string[]{
 if(!statOK(p)||!Number.isFinite(elapsed)||elapsed<12||elapsed>68||!Number.isFinite(remaining)||remaining<0||!validProfile(c.season))return [];
 const candidates:{priority:number;message:string}[]=[];
 const add=(priority:number,message:string)=>candidates.push({priority,message});
 const career=c.career_complete===true&&validProfile(c.career)&&c.career!.games>=c.season.games&&categories.every(k=>c.career!.high[k]>=c.season.high[k])?c.career:undefined;
 for(const k of categories){
 const v=p[k];if(v<floors[k])continue;
 const label=names[k],s=c.season;
 if(career&&career.games>=20&&v>career.high[k])add(110,v+" "+label+" — new regular-season career high");
 else if(career&&career.games>=20&&v===career.high[k])add(100,v+" "+label+" — ties regular-season career high");
 else if(career&&career.games>=20&&remaining>=1&&career.high[k]-v>=1&&career.high[k]-v<= (k==="pts"?3:1))add(90,(career.high[k]-v+1)+" more "+label+" for a new regular-season career high");
 else if(v>s.high[k])add(80,v+" "+label+" — new season high");
 else if(v===s.high[k])add(70,v+" "+label+" — ties season high");
 else if(remaining>=1&&s.high[k]-v>=1&&s.high[k]-v<=(k==="pts"?3:1))add(60,(s.high[k]-v+1)+" more "+label+" for a new season high");
 else if(s.average[k]>=(k==="pts"?8:k==="reb"||k==="ast"?3:1)&&v>=2*s.average[k])add(50,v+" "+label+" — at least twice his season average ("+s.average[k].toFixed(1)+")");
 else if(elapsed<24&&v>=s.average[k]+(k==="pts"?5:2))add(40,v+" "+label+" — above his season average ("+s.average[k].toFixed(1)+") before halftime");
 else if(career&&career.average[k]>=(k==="pts"?8:k==="reb"||k==="ast"?3:1)&&v>=2*career.average[k])add(35,v+" "+label+" — at least twice his regular-season career average ("+career.average[k].toFixed(1)+")");
 else if(career&&elapsed<24&&career.average[k]>=(k==="pts"?8:k==="reb"||k==="ast"?3:1)&&v>=career.average[k]+(k==="pts"?5:2))add(30,v+" "+label+" — above his regular-season career average ("+career.average[k].toFixed(1)+") before halftime");
 }
 return candidates.sort((a,b)=>b.priority-a.priority||a.message.localeCompare(b.message)).slice(0,2).map(x=>x.message);
}
