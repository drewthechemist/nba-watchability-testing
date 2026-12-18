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
assert.equal(s[0].context,"Player Milestone Watch");
assert.equal(s[0].query,'"Example Player" -filter:retweets');
assert.equal(s[1].query,'"Mavericks" "76ers" -filter:retweets');
assert.ok(s[0].text.includes("4 More for 50 Points"));
assert.ok(s[2].text.includes("79.3/100"));
assert.equal(replySuggestions(drafts,now,now-45001).length,0);
assert.equal(replySuggestions(drafts,now,now+1).length,0);
assert.equal(replySuggestions([...drafts,...drafts],now,now).length,3);
assert.equal(replySuggestions([{...drafts[1],graphic:{...drafts[1].graphic,score:101}}],now,now).length,0);
assert.ok(s.every(x=>x.text.length<=250&&!x.text.includes("http")));
const featured={id:"featured",kind:"pregame",graphic:{type:"featured",matchup:"LAL @ MIN",score:79.3,headline:"Projected Close Matchup"}};
assert.equal(replySuggestions([...drafts,featured],now,now).length,3);
assert.ok(replySuggestions([...drafts,featured],now,now).some(x=>x.text.includes("Projected Close Matchup")));
const achieved={...drafts[2],id:"achieved",kind:"achieved",graphic:{...drafts[2].graphic,headline:"50 POINTS",detail:"50+ Points Milestone Reached"}};
assert.ok(replySuggestions([achieved],now,now).some(x=>x.context==="Milestone Achieved"));
assert.ok(s.every((x,i)=>Number.isInteger(x.priority)&&x.priority>=0&&x.priority<=100&&x.priorityReason&&(!i||s[i-1].priority>=x.priority)));
assert.ok(s[0].priority>s[2].priority);
console.log("PASS: reply generation, live priority, freshness, deduplication and validation");
