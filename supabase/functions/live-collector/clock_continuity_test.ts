import {clockContinuity,MAX_PAUSED_RATING_AGE,type LiveGame} from "./clock_continuity.ts";
import {clock,active,rate} from "./index.ts";
function check(v:unknown,label:string){if(!v)throw Error(label);}
const game={id:1,period:2,time:"Q2 3:00",status:"In Progress",status_state:"live",home_team_score:50,visitor_team_score:48,home_team:{abbreviation:"CLE"},visitor_team:{abbreviation:"SAS"}};
Deno.test("clock interruptions preserve scores and original rating timestamp",()=>{
 const now=1000;
 const r=rate(game);check(r,"initial ranking");
 const initial=clockContinuity([game],[r!],{},now,clock);
 check(initial.paused_games.length===0,"ranked game");
 for(const [patch,state] of [[{time:"Q2 0:00"},"period_break"],[{time:"",status:"Halftime"},"halftime"],[{time:""},"clock_unavailable"]] as const){
  const g={...game,...patch,home_team_score:52};
  check(active(g)&&rate(g)===null,"active unrankable game");
  const paused=clockContinuity([g],[],initial.memory,now+30,clock);
  const p=paused.paused_games[0];
  check(p.state===state&&p.home_score===52&&p.last_rating===r!.score&&p.last_rating_at===now,"correct paused display");
  const repeated=clockContinuity([g],[],paused.memory,now+60,clock);
  check(repeated.paused_games[0].last_rating_at===now,"no timestamp renewal");
  const expired=clockContinuity([g],[],repeated.memory,now+MAX_PAUSED_RATING_AGE+1,clock);
  check(expired.paused_games[0].last_rating===null&&Object.keys(expired.memory).length===0,"rating expires");
  const resumed=clockContinuity([game],[r!],paused.memory,now+90,clock);
  check(resumed.paused_games.length===0&&resumed.memory["1"].at===now+90,"ranking resumes");
 }
});
Deno.test("unranked first observation, final games and unrelated games",()=>{
 const g={...game,time:""};
 const empty=clockContinuity([g],[],{},1000,clock);
 check(empty.paused_games[0].last_rating===null,"no invented rating");
 const memory={"1":{score:80,at:990}};
 const other=clockContinuity([{...g,id:2}],[],memory,1000,clock);
 check(other.paused_games[0].last_rating===null&&!other.memory["1"],"no cross-game rating");
 const finished={...g,status:"Final",status_state:"final"};
 const removed=clockContinuity([finished].filter(active),[],memory,1000,clock);
 check(!removed.paused_games.length&&!Object.keys(removed.memory).length,"final removed");
});
Deno.test("invalid and future rating memory is discarded",()=>{
 for(const old of [{score:101,at:990},{score:80,at:1001},{score:NaN,at:990}]){
  const result=clockContinuity([{...game,time:""}],[],{"1":old},1000,clock);
  check(result.paused_games[0].last_rating===null,"invalid rating discarded");
 }
});

Deno.test("explicit provider status preserves active games without clock or status_state",()=>{
 for(const status of ["In Progress","Live","End of 1st Quarter","Halftime"]){
  const g={...game,time:"",status,status_state:undefined};
  check(active(g)&&rate(g)===null,"active unrankable: "+status);
  check(clockContinuity([g].filter(active),[],{},1000,clock).paused_games.length===1,"visible: "+status);
 }
 check(!active({...game,time:"",status:"In Progress",status_state:"final"}),"terminal state wins");
 check(!active({...game,time:"",status:"In Progress",postponed:true}),"postponement wins");
 check(!active({...game,time:"",status:"Scheduled",status_state:undefined,period:0}),"scheduled game excluded");
});
