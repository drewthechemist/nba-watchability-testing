import type {ViewingFrame} from "./excitement_viewing_simulation.ts";
import {summarizeWindows,type WindowEvidence} from "./excitement_windows.ts";

type Row={issued_at:number;alert:{game_id:number};window:WindowEvidence};

// Counterfactual context at issuance. Never use outcome data to choose a game.
export function watchContext(frames:ViewingFrame[],rows:Row[]){
 const groups:Record<string,WindowEvidence[]>={no_feed:[],solo:[],already_top:[],protected_finish:[],other_game:[]};
 let i=-1;
 for(const r of rows.slice().sort((a,b)=>a.issued_at-b.issued_at)){
   const at=r.issued_at;
   while(i+1<frames.length&&frames[i+1].at<=at)i++;
   const games=(frames[i]?.games??[]).filter(g=>!g.paused&&Number.isFinite(g.rating)&&
     g.observed_at<=at&&at-g.observed_at<=30);
   const target=games.find(g=>g.game_id===r.alert.game_id);
   const rivals=games.filter(g=>g.game_id!==r.alert.game_id);
   const key=!target?"no_feed":!rivals.length?"solo":
     rivals.some(g=>g.critical)?"protected_finish":
     rivals.every(g=>g.rating<=target.rating)?"already_top":"other_game";
   groups[key].push(r.window);
 }
 return {scope:"Alerts by concurrent live rating at issue time. Other game means a higher-rated alternative with no competing critical finish. No assumed switches.",
   groups:Object.fromEntries(Object.entries(groups).map(([key,list])=>[key,{
     count:list.length,scores:list.length?summarizeWindows(list):[]
   }]))};
}
