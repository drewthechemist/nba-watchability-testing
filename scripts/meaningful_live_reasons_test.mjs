import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const html=fs.readFileSync('site/index.html','utf8');
const script=html.split('<script>')[1].split('</script>')[0];
new vm.Script(script);
const code=['achievementReason','meaningfulLiveReasons','ratingExplanationPanel'].map(name=>{
 const start=script.indexOf('function '+name+'('),end=script.indexOf('\nfunction ',start+1);
 assert.ok(start>=0&&end>start,name);return script.slice(start,end);
}).join('\n');
const node=(tag,cls,text)=>({tag,cls,text,children:[],append(...items){this.children.push(...items)}});
const ctx=vm.createContext({node});vm.runInContext(code,ctx);
const reasons=g=>JSON.parse(JSON.stringify(ctx.meaningfulLiveReasons(g)));
const game={score:63,period:2,home_score:42,away_score:37,critical:false,paused:false,reasons:['Two-possession game'],explanations:[{category:'base',text:'5-point margin',effective_points:63}]};
assert.deepEqual(reasons(game),[]);
assert.equal(ctx.ratingExplanationPanel(game),null);
assert.equal(ctx.ratingExplanationPanel({...game,paused:true}),null);
const surge='BOS: 18–4 scoring surge in observed window',milestone='Player A: 50 points';
const hot={...game,score:90,reasons:[surge,milestone],explanations:[{category:'base',text:'5-point margin',effective_points:63},{category:'achievement',text:milestone,effective_points:19},{category:'flow',text:surge,effective_points:8}]};
assert.deepEqual(reasons(hot),[{text:milestone,points:19},{text:'BOS: 18–4 scoring surge',points:8}]);
assert.equal(ctx.ratingExplanationPanel(hot).children[0].text,'Why You Should Watch');
assert.equal(ctx.ratingExplanationPanel({...hot,paused:true}).children[0].text,'Before the Break');
assert.deepEqual(reasons({...hot,explanations:[{category:'base',text:'invalid',effective_points:1}]}),[{text:milestone,points:null},{text:'BOS: 18–4 scoring surge',points:null}]);
assert.deepEqual(reasons({...game,reasons:[milestone,milestone]}),[{text:milestone,points:null}]);
assert.equal(reasons({...game,reasons:[milestone,'Player B: triple-double','Player C: 10 made threes',surge]}).length,3);
assert.equal(reasons({...game,period:4,critical:true,paused:true}).length,0);
assert.ok(script.includes('if(explanation)c.append(explanation)'));
console.log('PASS: frontend syntax, ordinary and paused empty panels, ranked contributions, deduplication, legacy fallback, three-reason cap, paused labeling');

const flagg='Cooper Flagg: triple-double watch (11 PTS, 6 REB, 10 AST)';
assert.deepEqual(reasons({...game,paused:true,reasons:[flagg]}),[{text:flagg,points:null}]);
assert.deepEqual(reasons({...game,reasons:['Player A: 20 rebounds · 15 assists · triple-double']}),[{text:'Player A: 20 rebounds · 15 assists · triple-double',points:null}]);
assert.deepEqual(reasons({...game,reasons:['Devin Booker: 40 points']}),[{text:'Devin Booker: 40 points',points:null}]);
console.log('PASS: detailed player storyline compatibility');

const dual='Cooper Flagg: 15-assist pace (10 assists) · triple-double watch (11 PTS, 6 REB, 10 AST)';
assert.deepEqual(reasons({...game,reasons:[dual]}),[{text:dual,points:null}]);
for(const r of ['Player A: 40-point pace (24 points)','Player B: 20-rebound pace (12 rebounds)'])assert.deepEqual(reasons({...game,reasons:[r]}),[{text:r,points:null}]);
