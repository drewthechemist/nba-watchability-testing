import {readFileSync} from "node:fs";
import {evaluate} from "./historical_evaluation.ts";
const result=evaluate(JSON.parse(readFileSync(0,"utf8")));
console.log(JSON.stringify(result));
if(result.checkpoints===0)process.exitCode=1;
