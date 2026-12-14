// Read-only snapshot adapter. Never calls the upstream NBA provider.
const kinds=["pregame","live","replay"];
export async function readFeeds({url,key,fetcher=globalThis.fetch,timeoutMs=5000}={}){
 const base=new URL(url);
 if(base.protocol!=="https:"||base.username||base.password||base.search||base.hash||base.pathname!=="/")throw Error("Invalid feed origin");
 if(typeof key!=="string"||!key.trim())throw Error("Missing read-only feed key");
 if(!Number.isInteger(timeoutMs)||timeoutMs<100||timeoutMs>15000)throw Error("Invalid timeout");
 const endpoint=new URL("/rest/v1/hoop_feed",base);
 endpoint.searchParams.set("kind","in.(pregame,live,replay)");
 endpoint.searchParams.set("select","kind,observed_at,payload");
 const response=await fetcher(endpoint,{method:"GET",headers:{apikey:key,Accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(timeoutMs)});
 if(!response.ok)throw Error("Feed read failed: "+response.status);
 const rows=await response.json();
 if(!Array.isArray(rows)||rows.length>3)throw Error("Invalid feed response");
 const feeds={},missing=[],invalid=[];
 for(const kind of kinds){
  const matches=rows.filter(r=>r?.kind===kind);
  if(!matches.length){missing.push(kind);continue}
  if(matches.length!==1||!Number.isFinite(Date.parse(matches[0].observed_at))||!matches[0].payload||typeof matches[0].payload!=="object"||Array.isArray(matches[0].payload)){invalid.push(kind);continue}
  feeds[kind]={observed_at:matches[0].observed_at,payload:matches[0].payload};
 }
 return {feeds,missing,invalid};
}
