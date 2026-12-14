// X v2 HTTP request implementation. Deliberately test-only: no default fetch,
// no production activation path, no token persistence or automatic retries.
export function testXTransport({fetcher,token,getToken,cooldown,clock=Date.now,timeoutMs=10000}={}){
 if(typeof fetcher!=="function"||(typeof getToken!=="function"&&(typeof token!=="string"||!token.trim()||/[\r\n]/.test(token))))throw Error("Invalid transport configuration");
 if(!Number.isInteger(timeoutMs)||timeoutMs<100||timeoutMs>30000)throw Error("Invalid timeout");
 let blockedUntil=0;
 async function request(path,body){
  if(cooldown)blockedUntil=Math.max(blockedUntil,await cooldown.get());
  if(clock()<blockedUntil)return {status:429,retryAfter:Math.ceil((blockedUntil-clock())/1000)};
  const bearer=getToken?await getToken():token;
  if(typeof bearer!=="string"||!bearer.trim()||/[\r\n]/.test(bearer))throw Error("Invalid access token");
  let response;
  try{response=await fetcher("https://api.x.com"+path,{method:"POST",headers:{Authorization:"Bearer "+bearer,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify(body),redirect:"error",signal:AbortSignal.timeout(timeoutMs)})}catch{throw Error("X request outcome uncertain")}
  if(response.status===429){
   const retry=response.headers?.get("retry-after"),reset=response.headers?.get("x-rate-limit-reset");
   const seconds=retry!==null&&retry!==undefined&&/^\d+$/.test(retry)?Number(retry):0;
   const epoch=reset!==null&&reset!==undefined&&/^\d+$/.test(reset)?Number(reset)*1000:0;
   blockedUntil=Math.max(clock()+60000,clock()+seconds*1000,epoch);
   if(cooldown)await cooldown.hold(blockedUntil);
   return {status:429,retryAfter:Math.ceil((blockedUntil-clock())/1000)};
  }
  if(response.status<200||response.status>=300)return {status:response.status};
  let data;try{data=await response.json()}catch{throw Error("X response outcome uncertain")}
  const id=data?.data?.id;
  if(typeof id!=="string"||!/^\d+$/.test(id))throw Error("X response outcome uncertain");
  return {status:response.status,id};
 }
 return {mode:"mock",async upload(png){
  if(!Buffer.isBuffer(png)||png.length<24||png.length>5000000||png.subarray(0,8).toString("hex")!=="89504e470d0a1a0a")throw Error("Invalid PNG");
  return request("/2/media/upload",{media:png.toString("base64"),media_category:"tweet_image",media_type:"image/png"});
 },async create({text,mediaId}={}){
  if(typeof text!=="string"||!text.trim()||[...text].length>280||typeof mediaId!=="string"||!/^\d+$/.test(mediaId))throw Error("Invalid post");
  return request("/2/tweets",{text,media:{media_ids:[mediaId]}});
 }};
}
