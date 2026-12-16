import {predict50} from "./live_compatible_inference.ts";
const fixtures=JSON.parse(await Deno.readTextFile("historical-output/live-parity-fixtures.json"));
Deno.test("Python sklearn/scipy parity across historical observations",()=>{
 for(const r of fixtures){
  const out=predict50(r.input);
  if(!out||Math.abs(out.probability-r.probability)>1e-10||out.alert!==r.alert||out.threshold!==r.threshold)throw Error(JSON.stringify({r,out}));
 }
 if(fixtures.length<10000)throw Error("insufficient coverage");
});
Deno.test("fail closed for invalid and out-of-scope observations",()=>{
 const valid={points:42,elapsed:40,margin:5,priorElapsed:36};
 if(!predict50(valid))throw Error("valid sample rejected");
 for(const changes of [{points:50},{points:14},{points:NaN},{points:42.5},{elapsed:48},{elapsed:11},{margin:-1},{margin:NaN},{priorElapsed:39},{priorElapsed:30},{priorElapsed:NaN}]){
  if(predict50({...valid,...changes})!==null)throw Error(JSON.stringify(changes));
 }
});
