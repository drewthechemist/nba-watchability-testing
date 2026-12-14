// Test-only OAuth renewal. Storage must provide durable exclusive transactions.
// No default network client, real credentials or production activation.
export function tokenManager({store,fetcher,clientId,clientSecret,clock=Date.now}={}){
 if(typeof store?.transaction!=="function"||typeof fetcher!=="function"||typeof clientId!=="string"||!clientId)throw Error("Invalid OAuth configuration");
 let inflight;
 async function renew(){
  const result=await store.transaction(async s=>{
   if(s.authHold||s.refreshPending)return {error:"Reauthorization required"};
   if(typeof s.accessToken==="string"&&s.expiresAt>clock()+120000)return {token:s.accessToken};
   if(typeof s.refreshToken!=="string"||!s.refreshToken)return {error:"Reauthorization required"};
   // Commit intent before sending: crash or ambiguous rotation requires review.
   s.refreshPending=true;
   return {refresh:s.refreshToken};
  });
  if(result.error)throw Error(result.error);
  if(result.token)return result.token;
  let next;
  try{
   const body=new URLSearchParams({grant_type:"refresh_token",refresh_token:result.refresh,client_id:clientId});
   const headers={"Content-Type":"application/x-www-form-urlencoded",Accept:"application/json"};
   if(clientSecret)headers.Authorization="Basic "+Buffer.from(encodeURIComponent(clientId)+":"+encodeURIComponent(clientSecret)).toString("base64");
   const r=await fetcher("https://api.x.com/2/oauth2/token",{method:"POST",headers,body:body.toString(),redirect:"error",signal:AbortSignal.timeout(10000)});
   if(!r.ok)throw Error("Refresh failed");
   const d=await r.json();
   if(typeof d.access_token!=="string"||!d.access_token||typeof d.refresh_token!=="string"||!d.refresh_token||!Number.isSafeInteger(d.expires_in)||d.expires_in<180||d.expires_in>86400||String(d.token_type).toLowerCase()!=="bearer")throw Error("Invalid refresh response");
   next={accessToken:d.access_token,refreshToken:d.refresh_token,expiresAt:clock()+d.expires_in*1000};
  }catch{
   await store.transaction(s=>{s.authHold=true;s.refreshPending=false});
   throw Error("OAuth renewal failed; reauthorization required");
  }
  await store.transaction(s=>{if(!s.refreshPending||s.authHold)throw Error("OAuth state changed");Object.assign(s,next,{refreshPending:false})});
  return next.accessToken;
 }
 return {getToken(){if(!inflight)inflight=renew().finally(()=>{inflight=null});return inflight}};
}
