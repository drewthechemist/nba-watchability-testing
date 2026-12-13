import {readFileSync} from "node:fs";
import {replay} from "./momentum_replay.ts";
console.log(JSON.stringify(replay(JSON.parse(readFileSync(0,"utf8"))),null,2));
