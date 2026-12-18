import assert from "node:assert/strict";
import {replySuggestions} from "../site/editorial/engagement.mjs";
const now=1797600000000;
const drafts=[
{id:"pregame:test:top",kind:"pregame",graphic:{type:"rankings",rows:[{matchup:"LAL @ MIN",score:79.3,time:"8:00 PM ET"}]}},
{id:"heat:123",kind:"heating",graphic:{type:"heating",matchup:"DAL @ PHI",score:94.2,headline:"104 – 102",clock:"Q4 2:15"}},
{id:"milestone:123:7:points-50:watch",kind:"watch",graphic:{type:"milestone",matchup:"DAL @ PHI",subtitle:"Example Player",headline:"46 POINTS",detail:"4 More for 50 Points",clock:"Q4 7:24"}}
];
const s=replySuggestions(drafts,now,now);
assert.equal(s.length,3);
assert.equal(s[0].context,"Live Game");
assert.equal(s[1].query,"Example Player NBA");
assert.ok(s[1].text.includes("4 More for 50 Points"));
assert.ok(s[2].text.includes("79.3/100"));
assert.equal(replySuggestions(drafts,now,now-45001).length,0);
assert.equal(replySuggestions(drafts,now,now+1).length,0);
assert.equal(replySuggestions([...drafts,...drafts],now,now).length,3);
assert.equal(replySuggestions([{...drafts[1],graphic:{...drafts[1].graphic,score:101}}],now,now).length,0);
assert.ok(s.every(x=>x.text.length<=250&&!x.text.includes("http")));
console.log("PASS: reply generation, live priority, freshness, deduplication and validation");
