import { handleIntelligence } from "./intelligence";
export interface Env {
  APP_ORIGIN: string;
  BUILD_SHA?: string;
  DB: D1Database;
  ADMIN_EMAIL?: string;
  RESEND_API_KEY?: string;
  AUTH_FROM_EMAIL?: string;
  OPENAI_API_KEY?: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_PRICE_ID?: string;
  BILLING_ENABLED?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  STRIPE_SUCCESS_URL?: string;
  STRIPE_CANCEL_URL?: string;
  PIPEDREAM_CLIENT_ID?: string;
  PIPEDREAM_CLIENT_SECRET?: string;
  PIPEDREAM_PROJECT_ID?: string;
  PIPEDREAM_ENVIRONMENT?: string;
  TIKTOK_CLIENT_KEY?: string;
  TIKTOK_CLIENT_SECRET?: string;
  // Legacy Cloudflare secret names used during initial setup; remove after migration.
  Tik_tok_client_key?: string;
  Tik_tok_secret?: string;
  TIKTOK_SCOPES?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_YOUTUBE_SCOPES?: string;
  META_APP_ID?: string;
  META_APP_SECRET?: string;
  META_SCOPES?: string;
  META_GRAPH_VERSION?: string;
  LINKEDIN_CLIENT_ID?: string;
  LINKEDIN_CLIENT_SECRET?: string;
  LINKEDIN_SCOPES?: string;
  SNAPCHAT_CLIENT_ID?: string;
  SNAPCHAT_CLIENT_SECRET?: string;
  SNAPCHAT_SCOPES?: string;
  X_CLIENT_ID?: string;
  X_CLIENT_SECRET?: string;
  X_SCOPES?: string;
  REDDIT_CLIENT_ID?: string;
  REDDIT_CLIENT_SECRET?: string;
  REDDIT_SCOPES?: string;
  REDDIT_USER_AGENT?: string;
  // Cloudflare Workers AI binding (free daily allocation; no API key).
  AI?: { run(model:string, input:any): Promise<any> };
}
const json=(data:unknown,status=200,origin="",extra:Record<string,string>={})=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer","content-security-policy":"default-src 'none'; frame-ancestors 'none'",...(origin?{"access-control-allow-origin":origin,"access-control-allow-credentials":"true","vary":"Origin"}:{}),...extra}});
const API_VERSION="2.1.0";
const HEALTH_SCHEMA=2;
// Every outbound provider call gets a hard timeout so a hung provider can
// never hang a user request (or a health check) indefinitely.
const fetchWithTimeout=(input:RequestInfo|URL,init:RequestInit={},timeoutMs=15000)=>fetch(input,{...init,signal:init.signal||AbortSignal.timeout(timeoutMs)});
const hex=(b:ArrayBuffer)=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");
const unhex=(s:string)=>{const out=new Uint8Array(s.length/2);for(let i=0;i<out.length;i++)out[i]=parseInt(s.slice(i*2,i*2+2),16);return out;};
const digest=async(s:string)=>hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)));
const cookie=(r:Request,n:string)=>r.headers.get("cookie")?.split(";").map(x=>x.trim()).find(x=>x.startsWith(n+"="))?.slice(n.length+1)||"";
const id=()=>crypto.randomUUID();
const unix=()=>Math.floor(Date.now()/1000);

// Premium entitlements. Free limits are enforced server-side; consent,
// privacy, disconnect, deletion, and basic account export are never gated.
const FREE_LIMITS={reminders:5,observations:10,evidence:10,workspaces:1};
const billingConfigured=(env:Env)=>env.BILLING_ENABLED==="true"&&Boolean(env.STRIPE_SECRET_KEY&&env.STRIPE_PRICE_ID&&env.STRIPE_WEBHOOK_SECRET);
async function getSubscription(env:Env,userId:string){return env.DB.prepare("SELECT status,trial_end,current_period_end,stripe_customer_id FROM subscriptions WHERE user_id=?").bind(userId).first<any>();}
function isPremiumSub(sub:any){if(!sub)return false;if(sub.status!=="active"&&sub.status!=="trialing")return false;if(sub.current_period_end&&Date.parse(sub.current_period_end)<Date.now())return false;return true;}
async function isPremium(env:Env,userId:string){return isPremiumSub(await getSubscription(env,userId));}
const pipedreamEnv=(env:Env)=>env.PIPEDREAM_ENVIRONMENT==="production"?"production":"development";
// Accept the legacy case-sensitive Cloudflare secret names without exposing their values.
const tiktokClientKey=(env:Env)=>env.TIKTOK_CLIENT_KEY||env.Tik_tok_client_key||"";
const tiktokClientSecret=(env:Env)=>env.TIKTOK_CLIENT_SECRET||env.Tik_tok_secret||"";
const youtubeConfigured=(env:Env)=>Boolean(env.GOOGLE_CLIENT_ID&&env.GOOGLE_CLIENT_SECRET);
const cookieDomainAttr=(u:URL)=>(u.hostname==="socialwatch.net"||u.hostname==="www.socialwatch.net")?"; Domain=socialwatch.net":"";

async function aesKey(secret:string){
 const raw=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("sw-token-v1:"+secret));
 return crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["encrypt","decrypt"]);
}
async function encryptToken(secret:string,plaintext:string){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const key=await aesKey(secret);
 const ct=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(plaintext));
 return "v1:"+hex(iv.buffer)+":"+hex(ct);
}
async function decryptToken(secret:string,stored:string){
 if(!stored||!stored.startsWith("v1:"))return "";
 const [,ivHex,ctHex]=stored.split(":");
 if(!ivHex||!ctHex)return "";
 const key=await aesKey(secret);
 const pt=await crypto.subtle.decrypt({name:"AES-GCM",iv:unhex(ivHex)},key,unhex(ctHex));
 return new TextDecoder().decode(pt);
}
async function hmacHex(secret:string,msg:string){
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 return hex(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(msg)));
}
const b64u=(s:string)=>btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const unb64u=(s:string)=>atob(s.replace(/-/g,"+").replace(/_/g,"/"));

async function userFor(req:Request,env:Env){
 const token=cookie(req,"sw_session"); if(!token)return null;
 const row=await env.DB.prepare("SELECT u.id,u.email,u.display_name FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>? AND u.deleted_at IS NULL").bind(await digest(token),unix()).first<any>();
 return row||null;
}
function validEmail(e:string){return e.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)}
async function authIpLimited(req:Request,env:Env,action:string,limit:number,windowSeconds:number){
 const ip=req.headers.get("CF-Connecting-IP")||"";
 if(!ip)return false;
 const key=await digest("social-watch-auth-ip-v1:"+ip);
 const now=unix(),cutoff=now-windowSeconds;
 // Expire pseudonymous rate-limit identifiers after 24 hours without activity.
 await env.DB.prepare("DELETE FROM auth_ip_rate_limits WHERE window_started<?").bind(now-86400).run();
 const row=await env.DB.prepare(`INSERT INTO auth_ip_rate_limits(ip_hash,action,window_started,count)
  VALUES(?,?,?,1)
  ON CONFLICT(ip_hash,action) DO UPDATE SET
   window_started=CASE WHEN auth_ip_rate_limits.window_started<=? THEN excluded.window_started ELSE auth_ip_rate_limits.window_started END,
   count=CASE WHEN auth_ip_rate_limits.window_started<=? THEN 1 ELSE auth_ip_rate_limits.count+1 END
  RETURNING count`).bind(key,action,now,cutoff,cutoff).first<any>();
 return Number(row?.count||0)>limit;
}
async function requestCode(req:Request,env:Env,origin:string){
 if(await authIpLimited(req,env,"request_code",10,3600))return json({error:"too_many_requests",message:"Too many sign-in requests. Please try again later."},429,origin);
 if(!env.RESEND_API_KEY||!env.AUTH_FROM_EMAIL)return json({error:"email_auth_not_configured",message:"Email sign-in is not enabled until the mail provider is configured."},503,origin);
 const body=await req.json().catch(()=>({}));const email=String(body.email||"").trim().toLowerCase();
 if(!validEmail(email))return json({error:"invalid_email"},400,origin);
 const old=await env.DB.prepare("SELECT requested_at FROM auth_codes WHERE email=?").bind(email).first<any>();
 if(old&&unix()-Number(old.requested_at)<60)return json({error:"please_wait_before_requesting_another_code"},429,origin);
 const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,"0");
 await env.DB.prepare("INSERT INTO auth_codes(email,code_hash,expires_at,attempts,requested_at) VALUES(?,?,?,0,?) ON CONFLICT(email) DO UPDATE SET code_hash=excluded.code_hash,expires_at=excluded.expires_at,attempts=0,requested_at=excluded.requested_at").bind(email,await digest(email+":"+code),unix()+600,unix()).run();
 const sent=await fetchWithTimeout("https://api.resend.com/emails",{method:"POST",headers:{"authorization":"Bearer "+env.RESEND_API_KEY,"content-type":"application/json"},body:JSON.stringify({from:env.AUTH_FROM_EMAIL,to:[email],subject:"Your Social Watch sign-in code",text:"Your Social Watch sign-in code is "+code+". It expires in 10 minutes. If you did not request this, you can ignore this email."})});
 if(!sent.ok){await env.DB.prepare("DELETE FROM auth_codes WHERE email=?").bind(email).run();return json({error:"email_delivery_failed"},502,origin);}
 return json({ok:true,message:"If this address can receive sign-in mail, a code is on its way."},200,origin);
}
async function verifyCode(req:Request,env:Env,origin:string,u:URL){
 if(await authIpLimited(req,env,"verify_code",20,900))return json({error:"too_many_attempts",message:"Too many verification attempts. Please wait before trying again."},429,origin);
 const body=await req.json().catch(()=>({}));const email=String(body.email||"").trim().toLowerCase();const code=String(body.code||"").trim();
 if(!validEmail(email)||!/^\d{6}$/.test(code))return json({error:"invalid_code"},400,origin);
 const row=await env.DB.prepare("SELECT code_hash,expires_at,attempts FROM auth_codes WHERE email=?").bind(email).first<any>();
 if(!row||Number(row.expires_at)<unix()||Number(row.attempts)>=5){await env.DB.prepare("DELETE FROM auth_codes WHERE email=?").bind(email).run();return json({error:"code_expired_or_invalid"},400,origin);}
 const ok=await digest(email+":"+code)===row.code_hash;
 if(!ok){await env.DB.prepare("UPDATE auth_codes SET attempts=attempts+1 WHERE email=?").bind(email).run();return json({error:"code_expired_or_invalid"},400,origin);}
 await env.DB.prepare("DELETE FROM auth_codes WHERE email=?").bind(email).run();
 const userId=id();
 await env.DB.prepare("INSERT INTO users(id,email,display_name) VALUES(?,?,?) ON CONFLICT(email) DO NOTHING").bind(userId,email,email.split("@")[0]).run();
 const user=await env.DB.prepare("SELECT id,email,display_name FROM users WHERE email=?").bind(email).first<any>();
 const workspace=await env.DB.prepare("SELECT id FROM workspaces WHERE owner_user_id=? LIMIT 1").bind(user.id).first<any>();
 if(!workspace){const wid=id();await env.DB.prepare("INSERT INTO workspaces(id,owner_user_id,name) VALUES(?,?,?)").bind(wid,user.id,"My workspace").run();await env.DB.prepare("INSERT OR IGNORE INTO workspace_members(workspace_id,user_id,role,consent_status,consented_at) VALUES(?,?,'owner','active',strftime('%Y-%m-%dT%H:%M:%fZ','now'))").bind(wid,user.id).run();}
 const token=crypto.randomUUID()+crypto.randomUUID();await env.DB.prepare("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)").bind(await digest(token),user.id,unix()+60*60*24*30).run();
 return json({ok:true,user:{id:user.id,email:user.email,display_name:user.display_name}},200,origin,{"set-cookie":"sw_session="+token+"; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=2592000"+cookieDomainAttr(u)});
}
async function pipedreamAccessToken(env:Env){
 if(!env.PIPEDREAM_CLIENT_ID||!env.PIPEDREAM_CLIENT_SECRET||!env.PIPEDREAM_PROJECT_ID)return null;
 const r=await fetchWithTimeout("https://api.pipedream.com/v1/oauth/token",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({grant_type:"client_credentials",client_id:env.PIPEDREAM_CLIENT_ID,client_secret:env.PIPEDREAM_CLIENT_SECRET})});
 const d:any=await r.json().catch(()=>({}));
 if(!r.ok||!d.access_token){const detail=d.error_description||d.error||d.message||"";throw new Error("Pipedream authentication failed ("+r.status+(detail?": "+detail:"")+")");}
 return String(d.access_token);
}
async function pipedreamApps(env:Env,query:string){
 const token=await pipedreamAccessToken(env);if(!token)return null;
 const url=new URL("https://api.pipedream.com/v1/connect/apps");
 url.searchParams.set("limit","24");
 if(query.trim())url.searchParams.set("q",query.trim());
 const r=await fetchWithTimeout(url.toString(),{headers:{"authorization":"Bearer "+token,"x-pd-environment":pipedreamEnv(env)}});
 const d:any=await r.json().catch(()=>({}));
 if(!r.ok){const detail=d.message||d.error||"";throw new Error("Could not load Pipedream apps ("+r.status+(detail?": "+detail:"")+")");}
 const items=Array.isArray(d.data)?d.data:(Array.isArray(d)?d:[]);
 return items.map((a:any)=>({id:a.id,name_slug:a.name_slug,name:a.name||a.name_slug,auth_type:a.auth_type||"",img_src:a.img_src||"",description:a.description||""}));
}
async function pipedreamConnectLink(env:Env,userId:string,appSlug:string,requestOrigin:string){
 const token=await pipedreamAccessToken(env);if(!token)return null;
 const allowedOrigins=Array.from(new Set([env.APP_ORIGIN,"https://www.socialwatch.net","https://socialwatch.net"].filter(Boolean)));
 const redirectBase=(requestOrigin===env.APP_ORIGIN||requestOrigin==="https://socialwatch.net"||requestOrigin==="https://www.socialwatch.net")?requestOrigin:env.APP_ORIGIN;
 const r=await fetchWithTimeout("https://api.pipedream.com/v1/connect/"+encodeURIComponent(env.PIPEDREAM_PROJECT_ID!)+"/tokens",{method:"POST",headers:{"authorization":"Bearer "+token,"content-type":"application/json","x-pd-environment":pipedreamEnv(env)},body:JSON.stringify({external_user_id:userId,app_id:appSlug,allowed_origins:allowedOrigins,success_redirect_uri:redirectBase+"/app?view=connections&pipedream=connected&app="+encodeURIComponent(appSlug),error_redirect_uri:redirectBase+"/app?view=connections&pipedream=error&app="+encodeURIComponent(appSlug),expires_in:900})});
 const d:any=await r.json().catch(()=>({}));
 if(!r.ok||!d.connect_link_url){const detail=d.message||d.error||"";throw new Error("Pipedream could not create a connection link ("+r.status+(detail?": "+detail:"")+")");}
 const linkUrl=new URL(String(d.connect_link_url));
 linkUrl.searchParams.set("app",appSlug);
 return linkUrl.toString();
}
async function pipedreamAccounts(env:Env,userId:string){
 const token=await pipedreamAccessToken(env);if(!token)return null;
 const r=await fetchWithTimeout("https://api.pipedream.com/v1/connect/"+encodeURIComponent(env.PIPEDREAM_PROJECT_ID!)+"/users/"+encodeURIComponent(userId)+"/accounts",{headers:{"authorization":"Bearer "+token,"x-pd-environment":pipedreamEnv(env)}});
 const d:any=await r.json().catch(()=>({}));
 if(!r.ok){const detail=d.message||d.error||"";throw new Error("Could not load connected accounts from Pipedream ("+r.status+(detail?": "+detail:"")+")");}
 return Array.isArray(d)?d:(Array.isArray(d.data)?d.data:[]);
}
async function pipedreamDeleteAccount(env:Env,userId:string,accountId:string){
 const accounts=await pipedreamAccounts(env,userId);if(!accounts)return null;
 const owns=accounts.some((a:any)=>String(a.id)===accountId);
 if(!owns)return false;
 const token=await pipedreamAccessToken(env);if(!token)return null;
 const r=await fetchWithTimeout("https://api.pipedream.com/v1/connect/"+encodeURIComponent(env.PIPEDREAM_PROJECT_ID!)+"/accounts/"+encodeURIComponent(accountId),{method:"DELETE",headers:{"authorization":"Bearer "+token,"x-pd-environment":pipedreamEnv(env)}});
 if(!r.ok){const d:any=await r.json().catch(()=>({}));const detail=d.message||d.error||"";throw new Error("Could not disconnect account ("+r.status+(detail?": "+detail:"")+")");}
 return true;
}
async function pipedreamRevokeAllAccounts(env:Env,userId:string){
 const accounts=await pipedreamAccounts(env,userId);
 if(!accounts)return {configured:false,revoked:0};
 const token=await pipedreamAccessToken(env);
 if(!token)throw new Error("Pipedream credentials are unavailable.");
 let revoked=0;
 for(const account of accounts){
  const accountId=String(account.id||"");
  if(!accountId)continue;
  const r=await fetchWithTimeout("https://api.pipedream.com/v1/connect/"+encodeURIComponent(env.PIPEDREAM_PROJECT_ID!)+"/accounts/"+encodeURIComponent(accountId),{method:"DELETE",headers:{"authorization":"Bearer "+token,"x-pd-environment":pipedreamEnv(env)}});
  if(!r.ok){const d:any=await r.json().catch(()=>({}));const detail=d.message||d.error||"";throw new Error("Pipedream could not revoke every connected account ("+r.status+(detail?": "+detail:"")+")");}
  revoked++;
 }
 return {configured:true,revoked};
}
async function pipedreamDeleteUser(env:Env,userId:string){
 if(!env.PIPEDREAM_CLIENT_ID||!env.PIPEDREAM_CLIENT_SECRET||!env.PIPEDREAM_PROJECT_ID)return {configured:false};
 const token=await pipedreamAccessToken(env);
 if(!token)throw new Error("Pipedream credentials are unavailable.");
 const r=await fetchWithTimeout("https://api.pipedream.com/v1/connect/"+encodeURIComponent(env.PIPEDREAM_PROJECT_ID!)+"/users/"+encodeURIComponent(userId),{method:"DELETE",headers:{"authorization":"Bearer "+token,"x-pd-environment":pipedreamEnv(env)}});
 if(!r.ok){const d:any=await r.json().catch(()=>({}));const detail=d.message||d.error||"";throw new Error("Pipedream could not delete the external user ("+r.status+(detail?": "+detail:"")+")");}
 return {configured:true};
}


async function revokeTikTokAccessToken(env:Env,accessToken:string){
 if(!tiktokClientKey(env)||!tiktokClientSecret(env))throw new Error("TikTok credentials are not configured; the external token was not revoked.");
 if(!accessToken)throw new Error("TikTok access token is missing; the external token was not revoked.");
 const r=await fetchWithTimeout("https://open.tiktokapis.com/v2/oauth/revoke/",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded","cache-control":"no-cache"},body:new URLSearchParams({client_key:tiktokClientKey(env),client_secret:tiktokClientSecret(env),token:accessToken})});
 const raw=await r.text();
 let data:any={};
 if(raw.trim()){try{data=JSON.parse(raw)}catch{data={error:"unparseable_response",error_description:raw.slice(0,300)}}}
 if(!r.ok||data.error&&data.error!=="ok")throw new Error("TikTok token revocation failed ("+r.status+(data.error_description||data.error?": "+String(data.error_description||data.error).slice(0,300):"") + ").");
 return true;
}
async function tiktokRevokeAllConnections(env:Env,userId:string){
 const rows=await env.DB.prepare("SELECT id,token_ciphertext FROM social_connections WHERE user_id=? AND provider='tiktok' AND status='active'").bind(userId).all<any>();
 const connections=rows.results||[];
 if(connections.length&&(!tiktokClientKey(env)||!tiktokClientSecret(env)))throw new Error("TikTok credentials are unavailable; local TikTok permissions were not changed.");
 let revoked=0;
 for(const row of connections){
  if(!row.token_ciphertext)throw new Error("An active TikTok connection has no stored access token; local permissions were not changed.");
  let parsed:any;
  try{parsed=JSON.parse(await decryptToken(tiktokClientSecret(env),String(row.token_ciphertext)))}catch{throw new Error("A stored TikTok token could not be decrypted; local permissions were not changed.");}
  await revokeTikTokAccessToken(env,String(parsed?.access_token||""));
  // Persist each confirmed provider revocation so a later failure can be safely retried.
  await env.DB.prepare("UPDATE social_connections SET status='revoked',token_ciphertext=NULL WHERE id=? AND user_id=? AND provider='tiktok'").bind(row.id,userId).run();
  revoked++;
 }
 return {configured:Boolean(tiktokClientKey(env)&&tiktokClientSecret(env)),revoked};
}

const tiktokRedirectUri=(env:Env)=>(env.APP_ORIGIN||"https://www.socialwatch.net").replace(/\/+$/,"")+"/api/connections/tiktok/callback";
function safeAppOrigin(raw:string,env:Env){
 return (raw==="https://socialwatch.net"||raw==="https://www.socialwatch.net"||raw===env.APP_ORIGIN)?raw:(env.APP_ORIGIN||"https://www.socialwatch.net");
}
async function tiktokStart(req:Request,env:Env,u:URL,user:any){
 const backOrigin=safeAppOrigin(u.origin,env);
 if(!user)return Response.redirect(backOrigin+"/app?view=connections&tiktok=error&reason="+encodeURIComponent("Sign in first, then connect TikTok."),302);
 if(!tiktokClientKey(env)||!tiktokClientSecret(env))return Response.redirect(backOrigin+"/app?view=connections&tiktok=error&reason="+encodeURIComponent("TikTok keys are not saved in Cloudflare Secrets yet."),302);
 const payload=b64u(JSON.stringify({u:user.id,o:backOrigin,n:id(),exp:unix()+600}));
 const sig=await hmacHex(tiktokClientSecret(env),payload);
 const state=payload+"."+sig;
 const scopes=(env.TIKTOK_SCOPES||"user.info.basic").trim();
 const auth=new URL("https://www.tiktok.com/v2/auth/authorize/");
 auth.searchParams.set("client_key",tiktokClientKey(env));
 auth.searchParams.set("scope",scopes);
 auth.searchParams.set("response_type","code");
 auth.searchParams.set("redirect_uri",tiktokRedirectUri(env));
 auth.searchParams.set("state",state);
 return new Response(null,{status:302,headers:{location:auth.toString(),"cache-control":"no-store","set-cookie":"sw_tiktok_state="+state+"; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600"+cookieDomainAttr(u)}});
}
async function tiktokCallback(req:Request,env:Env,u:URL){
 const fallbackOrigin=env.APP_ORIGIN||"https://www.socialwatch.net";
 const clearCookie="sw_tiktok_state=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0"+cookieDomainAttr(u);
 const fail=(originBase:string,reason:string)=>new Response(null,{status:302,headers:{location:originBase+"/app?view=connections&tiktok=error&reason="+encodeURIComponent(reason),"cache-control":"no-store","set-cookie":clearCookie}});
 if(!tiktokClientKey(env)||!tiktokClientSecret(env))return fail(fallbackOrigin,"TikTok keys are not configured in Cloudflare.");
 const errParam=u.searchParams.get("error")||u.searchParams.get("error_description");
 const code=u.searchParams.get("code")||"";
 const state=u.searchParams.get("state")||"";
 const stateCookie=cookie(req,"sw_tiktok_state");
 if(!state||!stateCookie||state!==stateCookie)return fail(fallbackOrigin,"TikTok security check expired. Please click Connect TikTok again.");
 const [payload,sig]=state.split(".");
 if(!payload||!sig)return fail(fallbackOrigin,"Invalid TikTok state.");
 const expectedSig=await hmacHex(tiktokClientSecret(env),payload);
 if(sig!==expectedSig)return fail(fallbackOrigin,"Invalid TikTok signature.");
 let parsed:any;try{parsed=JSON.parse(unb64u(payload))}catch{return fail(fallbackOrigin,"Invalid TikTok state payload.");}
 const backOrigin=safeAppOrigin(String(parsed?.o||""),env);
 if(!parsed?.u||Number(parsed?.exp||0)<unix())return fail(backOrigin,"TikTok sign-in timed out. Please try again.");
 if(errParam)return fail(backOrigin,String(errParam));
 if(!code)return fail(backOrigin,"TikTok did not return an authorization code.");
 const form=new URLSearchParams({client_key:tiktokClientKey(env),client_secret:tiktokClientSecret(env),code,grant_type:"authorization_code",redirect_uri:tiktokRedirectUri(env)});
 const tr=await fetchWithTimeout("https://open.tiktokapis.com/v2/oauth/token/",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:form});
 const td:any=await tr.json().catch(()=>({}));
 if(!tr.ok||!td.access_token){
  const msg=td.error_description||td.error||td.message||("TikTok token error ("+tr.status+")");
  return fail(backOrigin,String(msg));
 }
 let subject=String(td.open_id||"tiktok_user");
 try{
  const ur=await fetchWithTimeout("https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name",{headers:{authorization:"Bearer "+td.access_token}});
  const ud:any=await ur.json().catch(()=>({}));
  const name=ud?.data?.user?.display_name;
  if(name)subject=String(name)+(td.open_id?" ("+String(td.open_id).slice(0,8)+"…)":"");
 }catch{}
 const scopes=String(td.scope||"").split(",").map(s=>s.trim()).filter(Boolean);
 const encrypted=await encryptToken(tiktokClientSecret(env),JSON.stringify({access_token:td.access_token,refresh_token:td.refresh_token||"",open_id:td.open_id||"",expires_at:unix()+Number(td.expires_in||0)}));
 await env.DB.prepare("UPDATE social_connections SET status='revoked',token_ciphertext=NULL WHERE user_id=? AND provider='tiktok' AND status='active'").bind(String(parsed.u)).run();
 await env.DB.prepare("INSERT INTO social_connections(id,user_id,provider,provider_subject,scopes_json,token_ciphertext,status,last_sync_at) VALUES(?,?,?,?,?,?,'active',strftime('%Y-%m-%dT%H:%M:%fZ','now'))").bind(id(),String(parsed.u),"tiktok",subject,JSON.stringify(scopes),encrypted).run();
 return new Response(null,{status:302,headers:{location:backOrigin+"/app?view=connections&tiktok=connected","cache-control":"no-store","set-cookie":clearCookie}});
}

const youtubeRedirectUri=(env:Env)=>(env.APP_ORIGIN||"https://www.socialwatch.net").replace(/\/+$/,"")+"/api/connections/youtube/callback";
const youtubeScopes=(env:Env)=>(env.GOOGLE_YOUTUBE_SCOPES||"https://www.googleapis.com/auth/youtube.readonly").trim();
async function youtubeChannel(accessToken:string){
 const url=new URL("https://www.googleapis.com/youtube/v3/channels");
 url.searchParams.set("part","snippet,statistics");
 url.searchParams.set("mine","true");
 const r=await fetchWithTimeout(url.toString(),{headers:{authorization:"Bearer "+accessToken}});
 const d:any=await r.json().catch(()=>({}));
 if(!r.ok)throw new Error("YouTube channel lookup failed ("+r.status+(d?.error?.message?": "+String(d.error.message).slice(0,300):"")+").");
 const ch=Array.isArray(d.items)?d.items[0]:null;
 if(!ch)return null;
 const stats=ch.statistics||{};
 return {
  channel_id:String(ch.id||""),
  title:String(ch.snippet?.title||""),
  custom_url:String(ch.snippet?.customUrl||""),
  thumbnail_url:String(ch.snippet?.thumbnails?.default?.url||""),
  subscriber_count:stats.hiddenSubscriberCount?null:(stats.subscriberCount??null),
  hidden_subscriber_count:Boolean(stats.hiddenSubscriberCount),
  video_count:stats.videoCount??null,
  view_count:stats.viewCount??null,
  fetched_at:new Date().toISOString()
 };
}
async function youtubeRefresh(env:Env,refreshToken:string){
 const r=await fetchWithTimeout("https://oauth2.googleapis.com/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:env.GOOGLE_CLIENT_ID||"",client_secret:env.GOOGLE_CLIENT_SECRET||"",refresh_token:refreshToken,grant_type:"refresh_token"})});
 const d:any=await r.json().catch(()=>({}));
 if(!r.ok||!d.access_token)throw new Error("Google token refresh failed ("+r.status+(d.error_description||d.error?": "+String(d.error_description||d.error).slice(0,300):"")+").");
 return d;
}
async function revokeYouTubeToken(env:Env,token:string){
 if(!youtubeConfigured(env))throw new Error("Google credentials are not configured; the external token was not revoked.");
 if(!token)throw new Error("YouTube token is missing; the external token was not revoked.");
 const r=await fetchWithTimeout("https://oauth2.googleapis.com/revoke",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({token})});
 if(!r.ok){const d:any=await r.json().catch(()=>({}));throw new Error("Google token revocation failed ("+r.status+(d.error_description||d.error?": "+String(d.error_description||d.error).slice(0,300):"")+").");}
 return true;
}
async function youtubeRevokeAllConnections(env:Env,userId:string){
 const rows=await env.DB.prepare("SELECT id,token_ciphertext FROM social_connections WHERE user_id=? AND provider='youtube' AND status='active'").bind(userId).all<any>();
 const connections=rows.results||[];
 if(connections.length&&!youtubeConfigured(env))throw new Error("Google credentials are unavailable; local YouTube permissions were not changed.");
 let revoked=0;
 for(const row of connections){
  if(!row.token_ciphertext)throw new Error("An active YouTube connection has no stored token; local permissions were not changed.");
  let parsed:any;
  try{parsed=JSON.parse(await decryptToken(env.GOOGLE_CLIENT_SECRET||"",String(row.token_ciphertext)))}catch{throw new Error("A stored YouTube token could not be decrypted; local permissions were not changed.");}
  await revokeYouTubeToken(env,String(parsed?.refresh_token||parsed?.access_token||""));
  await env.DB.prepare("UPDATE social_connections SET status='revoked',token_ciphertext=NULL WHERE id=? AND user_id=? AND provider='youtube'").bind(row.id,userId).run();
  revoked++;
 }
 return {configured:youtubeConfigured(env),revoked};
}
async function youtubeStart(req:Request,env:Env,u:URL,user:any){
 const backOrigin=safeAppOrigin(u.origin,env);
 if(!user)return Response.redirect(backOrigin+"/app?view=connections&youtube=error&reason="+encodeURIComponent("Sign in first, then connect YouTube."),302);
 if(!youtubeConfigured(env))return Response.redirect(backOrigin+"/app?view=connections&youtube=error&reason="+encodeURIComponent("Google/YouTube keys are not saved in Cloudflare yet."),302);
 const payload=b64u(JSON.stringify({u:user.id,o:backOrigin,n:id(),exp:unix()+600}));
 const sig=await hmacHex(env.GOOGLE_CLIENT_SECRET||"",payload);
 const state=payload+"."+sig;
 const auth=new URL("https://accounts.google.com/o/oauth2/v2/auth");
 auth.searchParams.set("client_id",env.GOOGLE_CLIENT_ID||"");
 auth.searchParams.set("redirect_uri",youtubeRedirectUri(env));
 auth.searchParams.set("response_type","code");
 auth.searchParams.set("scope",youtubeScopes(env));
 auth.searchParams.set("access_type","offline");
 auth.searchParams.set("prompt","consent");
 auth.searchParams.set("include_granted_scopes","true");
 auth.searchParams.set("state",state);
 return new Response(null,{status:302,headers:{location:auth.toString(),"cache-control":"no-store","set-cookie":"sw_youtube_state="+state+"; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600"+cookieDomainAttr(u)}});
}
async function youtubeCallback(req:Request,env:Env,u:URL){
 const fallbackOrigin=env.APP_ORIGIN||"https://www.socialwatch.net";
 const clearCookie="sw_youtube_state=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0"+cookieDomainAttr(u);
 const fail=(originBase:string,reason:string)=>new Response(null,{status:302,headers:{location:originBase+"/app?view=connections&youtube=error&reason="+encodeURIComponent(reason),"cache-control":"no-store","set-cookie":clearCookie}});
 if(!youtubeConfigured(env))return fail(fallbackOrigin,"Google/YouTube keys are not configured in Cloudflare.");
 const errParam=u.searchParams.get("error");
 const code=u.searchParams.get("code")||"";
 const state=u.searchParams.get("state")||"";
 const stateCookie=cookie(req,"sw_youtube_state");
 if(!state||!stateCookie||state!==stateCookie)return fail(fallbackOrigin,"YouTube security check expired. Please click Connect YouTube again.");
 const [payload,sig]=state.split(".");
 if(!payload||!sig)return fail(fallbackOrigin,"Invalid YouTube state.");
 if(sig!==await hmacHex(env.GOOGLE_CLIENT_SECRET||"",payload))return fail(fallbackOrigin,"Invalid YouTube signature.");
 let parsed:any;try{parsed=JSON.parse(unb64u(payload))}catch{return fail(fallbackOrigin,"Invalid YouTube state payload.");}
 const backOrigin=safeAppOrigin(String(parsed?.o||""),env);
 if(!parsed?.u||Number(parsed?.exp||0)<unix())return fail(backOrigin,"YouTube sign-in timed out. Please try again.");
 if(errParam)return fail(backOrigin,String(errParam));
 if(!code)return fail(backOrigin,"Google did not return an authorization code.");
 const tr=await fetchWithTimeout("https://oauth2.googleapis.com/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({code,client_id:env.GOOGLE_CLIENT_ID||"",client_secret:env.GOOGLE_CLIENT_SECRET||"",redirect_uri:youtubeRedirectUri(env),grant_type:"authorization_code"})});
 const td:any=await tr.json().catch(()=>({}));
 if(!tr.ok||!td.access_token)return fail(backOrigin,String(td.error_description||td.error||("Google token error ("+tr.status+")")));
 let channel:any=null;
 try{channel=await youtubeChannel(String(td.access_token))}catch{channel=null;}
 const subject=channel?.title?String(channel.title)+(channel.channel_id?" ("+channel.channel_id+")":""):(channel?.channel_id||"YouTube account");
 const scopes=String(td.scope||youtubeScopes(env)).split(" ").map((x:string)=>x.trim()).filter(Boolean);
 const encrypted=await encryptToken(env.GOOGLE_CLIENT_SECRET||"",JSON.stringify({access_token:td.access_token,refresh_token:td.refresh_token||"",channel_id:channel?.channel_id||"",expires_at:unix()+Number(td.expires_in||0)}));
 await env.DB.prepare("UPDATE social_connections SET status='revoked',token_ciphertext=NULL WHERE user_id=? AND provider='youtube' AND status='active'").bind(String(parsed.u)).run();
 await env.DB.prepare("INSERT INTO social_connections(id,user_id,provider,provider_subject,scopes_json,token_ciphertext,metadata_json,status,last_sync_at) VALUES(?,?,?,?,?,?,?,'active',strftime('%Y-%m-%dT%H:%M:%fZ','now'))").bind(id(),String(parsed.u),"youtube",subject,JSON.stringify(scopes),encrypted,JSON.stringify(channel||{})).run();
 return new Response(null,{status:302,headers:{location:backOrigin+"/app?view=connections&youtube=connected","cache-control":"no-store","set-cookie":clearCookie}});
}


const metaConfigured=(env:Env)=>Boolean(env.META_APP_ID&&env.META_APP_SECRET);
const metaGraphVersion=(env:Env)=>(env.META_GRAPH_VERSION||"v21.0").trim();
// Minimal read-only set. public_profile/email are standard access; pages_* and
// instagram_* are advanced-access permissions that need Meta App Review (and
// usually business verification) before general users can grant them. App-role
// users/testers can grant them while the app is in development.
const metaScopes=(env:Env)=>(env.META_SCOPES||"public_profile,email,pages_show_list,pages_read_engagement,instagram_basic,instagram_manage_insights").trim();
const metaRedirectUri=(env:Env)=>(env.APP_ORIGIN||"https://www.socialwatch.net").replace(/\/+$/,"")+"/api/connections/meta/callback";
async function metaGraph(env:Env,path:string,accessToken:string,params:Record<string,string>={},method="GET"){
 const url=new URL("https://graph.facebook.com/"+metaGraphVersion(env)+path);
 for(const [k,v] of Object.entries(params))url.searchParams.set(k,v);
 url.searchParams.set("access_token",accessToken);
 const r=await fetchWithTimeout(url.toString(),{method});
 const d:any=await r.json().catch(()=>({}));
 if(!r.ok||d?.error)throw new Error("Meta Graph request failed ("+r.status+(d?.error?.message?": "+String(d.error.message).slice(0,300):"")+").");
 return d;
}
async function metaSnapshot(env:Env,accessToken:string){
 const me=await metaGraph(env,"/me",accessToken,{fields:"id,name,email"});
 let pages:any[]=[];
 try{
  // NOTE: /me/accounts also returns per-Page access tokens; they are never
  // requested/stored here — only public Page + linked Instagram metadata.
  const d=await metaGraph(env,"/me/accounts",accessToken,{fields:"id,name,category,fan_count,followers_count,instagram_business_account{id,username,name,profile_picture_url,followers_count,media_count}",limit:"100"});
  pages=(Array.isArray(d.data)?d.data:[]).map((p:any)=>({
   page_id:String(p.id||""),name:String(p.name||""),category:String(p.category||""),
   fan_count:p.fan_count??null,followers_count:p.followers_count??null,
   instagram:p.instagram_business_account?{
    instagram_id:String(p.instagram_business_account.id||""),
    username:String(p.instagram_business_account.username||""),
    name:String(p.instagram_business_account.name||""),
    profile_picture_url:String(p.instagram_business_account.profile_picture_url||""),
    followers_count:p.instagram_business_account.followers_count??null,
    media_count:p.instagram_business_account.media_count??null
   }:null
  }));
 }catch{pages=[];}
 return {
  facebook_id:String(me.id||""),name:String(me.name||""),email:String(me.email||""),
  pages,instagram_accounts:pages.filter((p:any)=>p.instagram).map((p:any)=>({page_id:p.page_id,page_name:p.name,...p.instagram})),
  fetched_at:new Date().toISOString()
 };
}
async function revokeMetaToken(env:Env,accessToken:string){
 if(!metaConfigured(env))throw new Error("Meta credentials are not configured; the external token was not revoked.");
 if(!accessToken)throw new Error("Meta token is missing; the external token was not revoked.");
 await metaGraph(env,"/me/permissions",accessToken,{},"DELETE");
 return true;
}
async function metaRevokeAllConnections(env:Env,userId:string){
 const rows=await env.DB.prepare("SELECT id,token_ciphertext FROM social_connections WHERE user_id=? AND provider='meta' AND status='active'").bind(userId).all<any>();
 const connections=rows.results||[];
 if(connections.length&&!metaConfigured(env))throw new Error("Meta credentials are unavailable; local Meta permissions were not changed.");
 let revoked=0;
 for(const row of connections){
  if(!row.token_ciphertext)throw new Error("An active Meta connection has no stored token; local permissions were not changed.");
  let parsed:any;
  try{parsed=JSON.parse(await decryptToken(env.META_APP_SECRET||"",String(row.token_ciphertext)))}catch{throw new Error("A stored Meta token could not be decrypted; local permissions were not changed.");}
  await revokeMetaToken(env,String(parsed?.access_token||""));
  await env.DB.prepare("UPDATE social_connections SET status='revoked',token_ciphertext=NULL WHERE id=? AND user_id=? AND provider='meta'").bind(row.id,userId).run();
  revoked++;
 }
 return {configured:metaConfigured(env),revoked};
}
async function metaStart(req:Request,env:Env,u:URL,user:any){
 const backOrigin=safeAppOrigin(u.origin,env);
 if(!user)return Response.redirect(backOrigin+"/app?view=connections&meta=error&reason="+encodeURIComponent("Sign in first, then connect Facebook / Instagram."),302);
 if(!metaConfigured(env))return Response.redirect(backOrigin+"/app?view=connections&meta=error&reason="+encodeURIComponent("Meta app keys are not saved in Cloudflare yet."),302);
 const payload=b64u(JSON.stringify({u:user.id,o:backOrigin,n:id(),exp:unix()+600}));
 const sig=await hmacHex(env.META_APP_SECRET||"",payload);
 const state=payload+"."+sig;
 const auth=new URL("https://www.facebook.com/"+metaGraphVersion(env)+"/dialog/oauth");
 auth.searchParams.set("client_id",env.META_APP_ID||"");
 auth.searchParams.set("redirect_uri",metaRedirectUri(env));
 auth.searchParams.set("response_type","code");
 auth.searchParams.set("scope",metaScopes(env));
 auth.searchParams.set("state",state);
 return new Response(null,{status:302,headers:{location:auth.toString(),"cache-control":"no-store","set-cookie":"sw_meta_state="+state+"; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600"+cookieDomainAttr(u)}});
}
async function metaCallback(req:Request,env:Env,u:URL){
 const fallbackOrigin=env.APP_ORIGIN||"https://www.socialwatch.net";
 const clearCookie="sw_meta_state=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0"+cookieDomainAttr(u);
 const fail=(originBase:string,reason:string)=>new Response(null,{status:302,headers:{location:originBase+"/app?view=connections&meta=error&reason="+encodeURIComponent(reason),"cache-control":"no-store","set-cookie":clearCookie}});
 if(!metaConfigured(env))return fail(fallbackOrigin,"Meta app keys are not configured in Cloudflare.");
 const errParam=u.searchParams.get("error_description")||u.searchParams.get("error");
 const code=u.searchParams.get("code")||"";
 const state=u.searchParams.get("state")||"";
 const stateCookie=cookie(req,"sw_meta_state");
 if(!state||!stateCookie||state!==stateCookie)return fail(fallbackOrigin,"Meta security check expired. Please click Connect Facebook / Instagram again.");
 const [payload,sig]=state.split(".");
 if(!payload||!sig)return fail(fallbackOrigin,"Invalid Meta state.");
 if(sig!==await hmacHex(env.META_APP_SECRET||"",payload))return fail(fallbackOrigin,"Invalid Meta signature.");
 let parsed:any;try{parsed=JSON.parse(unb64u(payload))}catch{return fail(fallbackOrigin,"Invalid Meta state payload.");}
 const backOrigin=safeAppOrigin(String(parsed?.o||""),env);
 if(!parsed?.u||Number(parsed?.exp||0)<unix())return fail(backOrigin,"Meta sign-in timed out. Please try again.");
 if(errParam)return fail(backOrigin,String(errParam));
 if(!code)return fail(backOrigin,"Meta did not return an authorization code.");
 const tokenUrl=new URL("https://graph.facebook.com/"+metaGraphVersion(env)+"/oauth/access_token");
 tokenUrl.searchParams.set("client_id",env.META_APP_ID||"");
 tokenUrl.searchParams.set("client_secret",env.META_APP_SECRET||"");
 tokenUrl.searchParams.set("redirect_uri",metaRedirectUri(env));
 tokenUrl.searchParams.set("code",code);
 const tr=await fetchWithTimeout(tokenUrl.toString());
 const td:any=await tr.json().catch(()=>({}));
 if(!tr.ok||!td.access_token)return fail(backOrigin,String(td?.error?.message||("Meta token error ("+tr.status+")")));
 let accessToken=String(td.access_token);
 let expiresIn=Number(td.expires_in||0);
 // Best-effort upgrade to a long-lived (~60 day) user token; keep the
 // short-lived token if the exchange is unavailable.
 try{
  const longUrl=new URL("https://graph.facebook.com/"+metaGraphVersion(env)+"/oauth/access_token");
  longUrl.searchParams.set("grant_type","fb_exchange_token");
  longUrl.searchParams.set("client_id",env.META_APP_ID||"");
  longUrl.searchParams.set("client_secret",env.META_APP_SECRET||"");
  longUrl.searchParams.set("fb_exchange_token",accessToken);
  const lr=await fetchWithTimeout(longUrl.toString());
  const ld:any=await lr.json().catch(()=>({}));
  if(lr.ok&&ld.access_token){accessToken=String(ld.access_token);expiresIn=Number(ld.expires_in||expiresIn);}
 }catch{}
 let snapshot:any=null;
 try{snapshot=await metaSnapshot(env,accessToken)}catch{snapshot=null;}
 const subject=snapshot?.name?String(snapshot.name)+(snapshot.facebook_id?" ("+snapshot.facebook_id+")":""):(snapshot?.facebook_id||"Facebook account");
 const scopes=metaScopes(env).split(",").map((x:string)=>x.trim()).filter(Boolean);
 const encrypted=await encryptToken(env.META_APP_SECRET||"",JSON.stringify({access_token:accessToken,facebook_id:snapshot?.facebook_id||"",expires_at:expiresIn?unix()+expiresIn:0}));
 await env.DB.prepare("UPDATE social_connections SET status='revoked',token_ciphertext=NULL WHERE user_id=? AND provider='meta' AND status='active'").bind(String(parsed.u)).run();
 await env.DB.prepare("INSERT INTO social_connections(id,user_id,provider,provider_subject,scopes_json,token_ciphertext,metadata_json,status,last_sync_at) VALUES(?,?,?,?,?,?,?,'active',strftime('%Y-%m-%dT%H:%M:%fZ','now'))").bind(id(),String(parsed.u),"meta",subject,JSON.stringify(scopes),encrypted,JSON.stringify(snapshot||{})).run();
 return new Response(null,{status:302,headers:{location:backOrigin+"/app?view=connections&meta=connected","cache-control":"no-store","set-cookie":clearCookie}});
}

// Free direct LinkedIn OAuth (Sign In with LinkedIn using OpenID Connect).
// Basic identity only: openid profile email. No posting, messaging, Page, or
// Community Management scopes — those need separate LinkedIn review.
const linkedinConfigured=(env:Env)=>Boolean(env.LINKEDIN_CLIENT_ID&&env.LINKEDIN_CLIENT_SECRET);
const linkedinScopes=(env:Env)=>(env.LINKEDIN_SCOPES||"openid profile email").trim();
const linkedinRedirectUri=(env:Env)=>(env.APP_ORIGIN||"https://www.socialwatch.net").replace(/\/+$/,"")+"/api/connections/linkedin/callback";
async function linkedinProfile(accessToken:string){
 const r=await fetchWithTimeout("https://api.linkedin.com/v2/userinfo",{headers:{authorization:"Bearer "+accessToken}});
 const d:any=await r.json().catch(()=>({}));
 if(!r.ok)throw new Error("LinkedIn profile lookup failed ("+r.status+(d?.message?": "+String(d.message).slice(0,300):"") +").");
 const clean=(v:any)=>{const t=String(v??"").trim();return t==="undefined"||t==="null"?"":t;};
 return {
  linkedin_id:clean(d.sub),
  name:clean(d.name)||[clean(d.given_name),clean(d.family_name)].filter(Boolean).join(" "),
  given_name:clean(d.given_name),family_name:clean(d.family_name),
  email:String(d.email||""),email_verified:Boolean(d.email_verified),
  picture_url:String(d.picture||""),
  fetched_at:new Date().toISOString()
 };
}
async function revokeLinkedInToken(env:Env,token:string){
 if(!linkedinConfigured(env))throw new Error("LinkedIn credentials are not configured; the external token was not revoked.");
 if(!token)throw new Error("LinkedIn token is missing; the external token was not revoked.");
 const r=await fetchWithTimeout("https://www.linkedin.com/oauth/v2/revoke",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:env.LINKEDIN_CLIENT_ID||"",client_secret:env.LINKEDIN_CLIENT_SECRET||"",token})});
 if(!r.ok){const d:any=await r.json().catch(()=>({}));throw new Error("LinkedIn token revocation failed ("+r.status+(d.error_description||d.error?": "+String(d.error_description||d.error).slice(0,300):"") +").");}
 return true;
}
async function linkedinRevokeAllConnections(env:Env,userId:string){
 const rows=await env.DB.prepare("SELECT id,token_ciphertext FROM social_connections WHERE user_id=? AND provider='linkedin' AND status='active'").bind(userId).all<any>();
 const connections=rows.results||[];
 if(connections.length&&!linkedinConfigured(env))throw new Error("LinkedIn credentials are unavailable; local LinkedIn permissions were not changed.");
 let revoked=0;
 for(const row of connections){
  if(!row.token_ciphertext)throw new Error("An active LinkedIn connection has no stored token; local permissions were not changed.");
  let parsed:any;
  try{parsed=JSON.parse(await decryptToken(env.LINKEDIN_CLIENT_SECRET||"",String(row.token_ciphertext)))}catch{throw new Error("A stored LinkedIn token could not be decrypted; local permissions were not changed.");}
  await revokeLinkedInToken(env,String(parsed?.access_token||""));
  await env.DB.prepare("UPDATE social_connections SET status='revoked',token_ciphertext=NULL WHERE id=? AND user_id=? AND provider='linkedin'").bind(row.id,userId).run();
  revoked++;
 }
 return {configured:linkedinConfigured(env),revoked};
}
async function linkedinStart(req:Request,env:Env,u:URL,user:any){
 const backOrigin=safeAppOrigin(u.origin,env);
 if(!user)return Response.redirect(backOrigin+"/app?view=connections&linkedin=error&reason="+encodeURIComponent("Sign in first, then connect LinkedIn."),302);
 if(!linkedinConfigured(env))return Response.redirect(backOrigin+"/app?view=connections&linkedin=error&reason="+encodeURIComponent("LinkedIn app keys are not saved in Cloudflare yet."),302);
 const payload=b64u(JSON.stringify({u:user.id,o:backOrigin,n:id(),exp:unix()+600}));
 const sig=await hmacHex(env.LINKEDIN_CLIENT_SECRET||"",payload);
 const state=payload+"."+sig;
 const auth=new URL("https://www.linkedin.com/oauth/v2/authorization");
 auth.searchParams.set("response_type","code");
 auth.searchParams.set("client_id",env.LINKEDIN_CLIENT_ID||"");
 auth.searchParams.set("redirect_uri",linkedinRedirectUri(env));
 auth.searchParams.set("scope",linkedinScopes(env));
 auth.searchParams.set("state",state);
 return new Response(null,{status:302,headers:{location:auth.toString(),"cache-control":"no-store","set-cookie":"sw_linkedin_state="+state+"; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600"+cookieDomainAttr(u)}});
}
async function linkedinCallback(req:Request,env:Env,u:URL){
 const fallbackOrigin=env.APP_ORIGIN||"https://www.socialwatch.net";
 const clearCookie="sw_linkedin_state=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0"+cookieDomainAttr(u);
 const fail=(originBase:string,reason:string)=>new Response(null,{status:302,headers:{location:originBase+"/app?view=connections&linkedin=error&reason="+encodeURIComponent(reason),"cache-control":"no-store","set-cookie":clearCookie}});
 if(!linkedinConfigured(env))return fail(fallbackOrigin,"LinkedIn app keys are not configured in Cloudflare.");
 const errParam=u.searchParams.get("error_description")||u.searchParams.get("error");
 const code=u.searchParams.get("code")||"";
 const state=u.searchParams.get("state")||"";
 const stateCookie=cookie(req,"sw_linkedin_state");
 if(!state||!stateCookie||state!==stateCookie)return fail(fallbackOrigin,"LinkedIn security check expired. Please click Connect LinkedIn again.");
 const [payload,sig]=state.split(".");
 if(!payload||!sig)return fail(fallbackOrigin,"Invalid LinkedIn state.");
 if(sig!==await hmacHex(env.LINKEDIN_CLIENT_SECRET||"",payload))return fail(fallbackOrigin,"Invalid LinkedIn signature.");
 let parsed:any;try{parsed=JSON.parse(unb64u(payload))}catch{return fail(fallbackOrigin,"Invalid LinkedIn state payload.");}
 const backOrigin=safeAppOrigin(String(parsed?.o||""),env);
 if(!parsed?.u||Number(parsed?.exp||0)<unix())return fail(backOrigin,"LinkedIn sign-in timed out. Please try again.");
 if(errParam)return fail(backOrigin,String(errParam));
 if(!code)return fail(backOrigin,"LinkedIn did not return an authorization code.");
 const tr=await fetchWithTimeout("https://www.linkedin.com/oauth/v2/accessToken",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"authorization_code",code,redirect_uri:linkedinRedirectUri(env),client_id:env.LINKEDIN_CLIENT_ID||"",client_secret:env.LINKEDIN_CLIENT_SECRET||""})});
 const td:any=await tr.json().catch(()=>({}));
 if(!tr.ok||!td.access_token)return fail(backOrigin,String(td.error_description||td.error||("LinkedIn token error ("+tr.status+")")));
 let profile:any=null;
 try{profile=await linkedinProfile(String(td.access_token))}catch{profile=null;}
 const subject=profile?.name?String(profile.name)+(profile.linkedin_id?" ("+profile.linkedin_id+")":""):(profile?.linkedin_id||"LinkedIn account");
 const scopes=String(td.scope||linkedinScopes(env)).split(/[ ,]+/).map((x:string)=>x.trim()).filter(Boolean);
 const encrypted=await encryptToken(env.LINKEDIN_CLIENT_SECRET||"",JSON.stringify({access_token:td.access_token,linkedin_id:profile?.linkedin_id||"",expires_at:unix()+Number(td.expires_in||0)}));
 await env.DB.prepare("UPDATE social_connections SET status='revoked',token_ciphertext=NULL WHERE user_id=? AND provider='linkedin' AND status='active'").bind(String(parsed.u)).run();
 await env.DB.prepare("INSERT INTO social_connections(id,user_id,provider,provider_subject,scopes_json,token_ciphertext,metadata_json,status,last_sync_at) VALUES(?,?,?,?,?,?,?,'active',strftime('%Y-%m-%dT%H:%M:%fZ','now'))").bind(id(),String(parsed.u),"linkedin",subject,JSON.stringify(scopes),encrypted,JSON.stringify(profile||{})).run();
 return new Response(null,{status:302,headers:{location:backOrigin+"/app?view=connections&linkedin=connected","cache-control":"no-store","set-cookie":clearCookie}});
}

// Free direct Snapchat Login Kit OAuth2 (server-side code flow + PKCE).
// Identity only: display name, app-specific external ID, Bitmoji avatar.
// Login Kit provides no messages, snaps, friends, or contacts access.
// Staging client ID works for listed testers; the Production client ID
// requires Snap app review/approval before general users can connect.
// Public PKCE client (Staging): Snap rejected the confidential secret with
// invalid_client (audit 2026-12-13), and Snap recommends PKCE without a
// client secret. SNAPCHAT_CLIENT_SECRET, if present, is only an at-rest
// encryption key here and is never sent to Snap.
const snapchatSecret=(env:Env)=>(env.SNAPCHAT_CLIENT_SECRET||"").trim();
const snapchatCryptoKey=(env:Env)=>snapchatSecret(env)||(env.SNAPCHAT_CLIENT_ID||"").trim();
const snapchatConfigured=(env:Env)=>Boolean((env.SNAPCHAT_CLIENT_ID||"").trim());
const snapchatScopes=(env:Env)=>(env.SNAPCHAT_SCOPES||"https://auth.snapchat.com/oauth2/api/user.display_name https://auth.snapchat.com/oauth2/api/user.external_id https://auth.snapchat.com/oauth2/api/user.bitmoji.avatar").trim();
const snapchatRedirectUri=(env:Env)=>(env.APP_ORIGIN||"https://www.socialwatch.net").replace(/\/+$/,"")+"/api/connections/snapchat/callback";
const b64uBytes=(b:Uint8Array)=>btoa(String.fromCharCode(...b)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
async function snapchatProfile(accessToken:string){
 let lastStatus=0;
 for(const host of ["https://kit.snapchat.com/v1/me","https://api.snapkit.com/v1/me"]){
  try{
   const r=await fetchWithTimeout(host,{method:"POST",headers:{authorization:"Bearer "+accessToken,"content-type":"application/json"},body:JSON.stringify({query:"{me{displayName externalId bitmoji{avatar}}}"})});
   lastStatus=r.status;
   const d:any=await r.json().catch(()=>({}));
   const me=d?.data?.me||d?.me||d?.data||null;
   if(r.ok&&me&&(me.displayName||me.display_name||me.externalId||me.externalID||me.external_id)){
    return {
     snapchat_id:String(me.externalId||me.externalID||me.external_id||""),
     name:String(me.displayName||me.display_name||""),
     picture_url:String(me.bitmoji?.avatar||me.bitmoji?.avatarUrl||me.bitmoji?.twoDAvatarUrl||me.avatar||""),
     fetched_at:new Date().toISOString()
    };
   }
  }catch{/* try fallback host */}
 }
 throw new Error("Snapchat profile lookup failed ("+lastStatus+").");
}
// Server-side OAuth state: the callback must not depend on cookies surviving
// the Snapchat app/browser handoff on mobile. State nonce + PKCE verifier
// (encrypted) are stored in D1 for 10 minutes, one-time use.
async function snapchatStateTable(env:Env){
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS oauth_states(state_hash TEXT PRIMARY KEY,provider TEXT NOT NULL,user_id TEXT NOT NULL,origin TEXT NOT NULL,verifier_ciphertext TEXT NOT NULL,expires_at INTEGER NOT NULL)").run();
}
// Snapchat documents no server token-revocation endpoint for Login Kit;
// disconnect clears Social Watch's stored token, and the user can also
// revoke access in Snapchat Settings. Never claim external revocation.
async function snapchatRevokeAllConnections(env:Env,userId:string){
 const rows=await env.DB.prepare("SELECT id FROM social_connections WHERE user_id=? AND provider='snapchat' AND status='active'").bind(userId).all<any>();
 let revoked=0;
 for(const row of (rows.results||[])){
  await env.DB.prepare("UPDATE social_connections SET status='revoked',token_ciphertext=NULL WHERE id=? AND user_id=? AND provider='snapchat'").bind(row.id,userId).run();
  revoked++;
 }
 return {configured:snapchatConfigured(env),revoked};
}
// Best-effort audit trail for Snapchat connect attempts (no codes/secrets),
// so failures are diagnosable from the account export instead of guessing.
async function snapchatAudit(env:Env,userId:string|null,action:string,meta:any){
 try{await env.DB.prepare("INSERT INTO audit_events(id,actor_user_id,action,target_type,metadata_json) VALUES(?,?,?,'snapchat',?)").bind(id(),userId,action,JSON.stringify(meta||{})).run();}catch{}
}
async function snapchatStart(req:Request,env:Env,u:URL,user:any){
 const backOrigin=safeAppOrigin(u.origin,env);
 if(!user)return Response.redirect(backOrigin+"/app?view=connections&snapchat=error&reason="+encodeURIComponent("Sign in first, then connect Snapchat."),302);
 if(!snapchatConfigured(env))return Response.redirect(backOrigin+"/app?view=connections&snapchat=error&reason="+encodeURIComponent("Snapchat app keys are not saved in Cloudflare yet. The Snap developer app still needs to be created and its keys added."),302);
 const state=b64uBytes(crypto.getRandomValues(new Uint8Array(32)));
 const verifier=b64uBytes(crypto.getRandomValues(new Uint8Array(32)));
 try{
  await snapchatStateTable(env);
  await env.DB.prepare("DELETE FROM oauth_states WHERE expires_at<?").bind(unix()).run();
  await env.DB.prepare("INSERT INTO oauth_states(state_hash,provider,user_id,origin,verifier_ciphertext,expires_at) VALUES(?,?,?,?,?,?)").bind(await digest("snapchat-state:"+state),"snapchat",String(user.id),backOrigin,await encryptToken(snapchatCryptoKey(env),verifier),unix()+600).run();
 }catch(e){console.error("snapchat start state store failed",e);return Response.redirect(backOrigin+"/app?view=connections&snapchat=error&reason="+encodeURIComponent("Could not start Snapchat sign-in (state store failed). Please try again."),302);}
 const challenge=b64uBytes(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier))));
 const auth=new URL("https://accounts.snapchat.com/accounts/oauth2/auth");
 auth.searchParams.set("response_type","code");
 auth.searchParams.set("client_id",(env.SNAPCHAT_CLIENT_ID||"").trim());
 auth.searchParams.set("redirect_uri",snapchatRedirectUri(env));
 auth.searchParams.set("scope",snapchatScopes(env));
 auth.searchParams.set("state",state);
 auth.searchParams.set("code_challenge",challenge);
 auth.searchParams.set("code_challenge_method","S256");
 await snapchatAudit(env,String(user.id),"snapchat_connect_started",{origin:backOrigin});
 const headers=new Headers({location:auth.toString(),"cache-control":"no-store"});
 headers.append("set-cookie","sw_snapchat_state="+state+"; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600"+cookieDomainAttr(u));
 headers.append("set-cookie","sw_snapchat_verifier="+verifier+"; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600"+cookieDomainAttr(u));
 return new Response(null,{status:302,headers});
}
async function snapchatCallback(req:Request,env:Env,u:URL){
 const fallbackOrigin=env.APP_ORIGIN||"https://www.socialwatch.net";
 const clearCookies=(h:Headers)=>{h.append("set-cookie","sw_snapchat_state=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0"+cookieDomainAttr(u));h.append("set-cookie","sw_snapchat_verifier=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0"+cookieDomainAttr(u));return h;};
 const fail=(originBase:string,reason:string)=>new Response(null,{status:302,headers:clearCookies(new Headers({location:originBase+"/app?view=connections&snapchat=error&reason="+encodeURIComponent(reason),"cache-control":"no-store"}))});
 if(!snapchatConfigured(env))return fail(fallbackOrigin,"Snapchat app keys are not configured in Cloudflare.");
 const errParam=u.searchParams.get("error_description")||u.searchParams.get("error");
 const code=u.searchParams.get("code")||"";
 const state=u.searchParams.get("state")||"";
 if(!state)return fail(fallbackOrigin,"Snapchat security check expired. Please click Connect Snapchat again.");
 let parsed:any=null,verifier="";
 try{
  await snapchatStateTable(env);
  const row=await env.DB.prepare("SELECT user_id,origin,verifier_ciphertext,expires_at FROM oauth_states WHERE state_hash=? AND provider='snapchat'").bind(await digest("snapchat-state:"+state)).first<any>();
  if(row){
   await env.DB.prepare("DELETE FROM oauth_states WHERE state_hash=?").bind(await digest("snapchat-state:"+state)).run();
   if(Number(row.expires_at||0)>=unix()){parsed={u:row.user_id,o:row.origin};verifier=await decryptToken(snapchatCryptoKey(env),String(row.verifier_ciphertext||""));}
  }
 }catch(e){console.error("snapchat callback state lookup failed",e);}
 if(!parsed){
  // Legacy cookie fallback for flows started before server-side state.
  const stateCookie=cookie(req,"sw_snapchat_state");
  verifier=cookie(req,"sw_snapchat_verifier");
  const [payload,sig]=state.split(".");
  if(!stateCookie||state!==stateCookie||!verifier||!payload||!sig||sig!==await hmacHex(snapchatCryptoKey(env),payload)){await snapchatAudit(env,null,"snapchat_callback_state_unmatched",{has_code:Boolean(code),has_error:Boolean(errParam)});return fail(fallbackOrigin,"Snapchat security check expired (the sign-in handoff lost its session). Please click Connect Snapchat again in this same browser.");}
  try{parsed=JSON.parse(unb64u(payload))}catch{return fail(fallbackOrigin,"Invalid Snapchat state payload.");}
  if(Number(parsed?.exp||0)<unix())return fail(safeAppOrigin(String(parsed?.o||""),env),"Snapchat sign-in timed out. Please try again.");
 }
 const backOrigin=safeAppOrigin(String(parsed?.o||""),env);
 if(!parsed?.u||!verifier)return fail(backOrigin,"Snapchat security check expired. Please click Connect Snapchat again.");
 if(errParam)return fail(backOrigin,String(errParam));
 if(!code)return fail(backOrigin,"Snapchat did not return an authorization code.");
 let td:any={};
 try{
  const tr=await fetchWithTimeout("https://accounts.snapchat.com/accounts/oauth2/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"authorization_code",code,redirect_uri:snapchatRedirectUri(env),client_id:(env.SNAPCHAT_CLIENT_ID||"").trim(),code_verifier:verifier})});
  td=await tr.json().catch(()=>({}));
  if(!tr.ok||!td.access_token){console.error("snapchat token exchange failed",tr.status,td?.error||"");await snapchatAudit(env,String(parsed.u),"snapchat_token_exchange_failed",{status:tr.status,error:String(td?.error||""),error_description:String(td?.error_description||"").slice(0,300)});return fail(backOrigin,"Snapchat approved the connection but Social Watch could not finish it: "+String(td.error_description||td.error||("token error "+tr.status))+". Please click Connect Snapchat again.");}
 }catch(e){console.error("snapchat token exchange exception",e);return fail(backOrigin,"Snapchat approved the connection but the token exchange failed. Please click Connect Snapchat again.");}
 let profile:any=null;
 try{profile=await snapchatProfile(String(td.access_token))}catch{profile=null;}
 const subject=profile?.name?String(profile.name)+(profile.snapchat_id?" ("+profile.snapchat_id+")":""):(profile?.snapchat_id||"Snapchat account");
 const scopes=String(td.scope||snapchatScopes(env)).split(/[ ,]+/).map((x:string)=>x.trim()).filter(Boolean);
 const encrypted=await encryptToken(snapchatCryptoKey(env),JSON.stringify({access_token:td.access_token,refresh_token:td.refresh_token||"",snapchat_id:profile?.snapchat_id||"",expires_at:unix()+Number(td.expires_in||0)}));
 try{
  await env.DB.prepare("UPDATE social_connections SET status='revoked',token_ciphertext=NULL WHERE user_id=? AND provider='snapchat' AND status='active'").bind(String(parsed.u)).run();
  await env.DB.prepare("INSERT INTO social_connections(id,user_id,provider,provider_subject,scopes_json,token_ciphertext,metadata_json,status,last_sync_at) VALUES(?,?,?,?,?,?,?,'active',strftime('%Y-%m-%dT%H:%M:%fZ','now'))").bind(id(),String(parsed.u),"snapchat",subject,JSON.stringify(scopes),encrypted,JSON.stringify(profile||{})).run();
 }catch(e){console.error("snapchat connection save failed",e);await snapchatAudit(env,String(parsed.u),"snapchat_connection_save_failed",{});return fail(backOrigin,"Snapchat approved the connection but Social Watch could not save it. Please click Connect Snapchat again.");}
 await snapchatAudit(env,String(parsed.u),"snapchat_connected",{profile_found:Boolean(profile)});
 return new Response(null,{status:302,headers:clearCookies(new Headers({location:backOrigin+"/app?view=connections&snapchat=connected","cache-control":"no-store"}))});
}

// Direct X OAuth2 PKCE (confidential client). Scopes: tweet.read users.read
// offline.access. X API data access may require paid credits/app approval;
// profile lookup failure is stored honestly and never faked as connected data.
const xConfigured=(env:Env)=>Boolean((env.X_CLIENT_ID||"").trim()&&(env.X_CLIENT_SECRET||"").trim());
const xScopes=(env:Env)=>(env.X_SCOPES||"tweet.read users.read offline.access").trim();
const xRedirectUri=(env:Env)=>(env.APP_ORIGIN||"https://www.socialwatch.net").replace(/\/+$/,"")+"/api/connections/x/callback";
const basicAuth=(id:string,secret:string)=>"Basic "+btoa(id+":"+secret);
async function oauthStateTable(env:Env){await env.DB.prepare("CREATE TABLE IF NOT EXISTS oauth_states(state_hash TEXT PRIMARY KEY,provider TEXT NOT NULL,user_id TEXT NOT NULL,origin TEXT NOT NULL,verifier_ciphertext TEXT NOT NULL,expires_at INTEGER NOT NULL)").run();}
async function storeOAuthState(env:Env,provider:string,state:string,userId:string,origin:string,verifier:string,key:string){await oauthStateTable(env);await env.DB.prepare("DELETE FROM oauth_states WHERE expires_at<?").bind(unix()).run();await env.DB.prepare("INSERT INTO oauth_states(state_hash,provider,user_id,origin,verifier_ciphertext,expires_at) VALUES(?,?,?,?,?,?)").bind(await digest(provider+"-state:"+state),provider,userId,origin,await encryptToken(key,verifier),unix()+600).run();}
async function takeOAuthState(env:Env,provider:string,state:string,key:string){await oauthStateTable(env);const row=await env.DB.prepare("SELECT user_id,origin,verifier_ciphertext,expires_at FROM oauth_states WHERE state_hash=? AND provider=?").bind(await digest(provider+"-state:"+state),provider).first<any>();if(!row)return null;await env.DB.prepare("DELETE FROM oauth_states WHERE state_hash=?").bind(await digest(provider+"-state:"+state)).run();if(Number(row.expires_at||0)<unix())return null;return {u:row.user_id,o:row.origin,verifier:await decryptToken(key,String(row.verifier_ciphertext||""))};}
async function xProfile(accessToken:string){const r=await fetchWithTimeout("https://api.twitter.com/2/users/me?user.fields=profile_image_url,username,name,public_metrics,description,url",{headers:{authorization:"Bearer "+accessToken}});const d:any=await r.json().catch(()=>({}));if(!r.ok||!d?.data)throw new Error("X profile lookup failed ("+r.status+"). X API credits/approval may be required.");const u=d.data;return {x_id:String(u.id||""),name:String(u.name||""),username:String(u.username||""),picture_url:String(u.profile_image_url||""),description:String(u.description||""),public_metrics:u.public_metrics||{},fetched_at:new Date().toISOString()};}
async function xStart(req:Request,env:Env,u:URL,user:any){const backOrigin=safeAppOrigin(u.origin,env);if(!user)return Response.redirect(backOrigin+"/app?view=connections&x=error&reason="+encodeURIComponent("Sign in first, then connect X."),302);if(!xConfigured(env))return Response.redirect(backOrigin+"/app?view=connections&x=error&reason="+encodeURIComponent("X app keys are not saved in Cloudflare yet (X_CLIENT_ID / X_CLIENT_SECRET)."),302);const state=b64uBytes(crypto.getRandomValues(new Uint8Array(32)));const verifier=b64uBytes(crypto.getRandomValues(new Uint8Array(32)));try{await storeOAuthState(env,"x",state,String(user.id),backOrigin,verifier,(env.X_CLIENT_SECRET||"").trim());}catch{return Response.redirect(backOrigin+"/app?view=connections&x=error&reason="+encodeURIComponent("Could not start X sign-in. Please try again."),302);}const challenge=b64uBytes(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier))));const auth=new URL("https://twitter.com/i/oauth2/authorize");auth.searchParams.set("response_type","code");auth.searchParams.set("client_id",(env.X_CLIENT_ID||"").trim());auth.searchParams.set("redirect_uri",xRedirectUri(env));auth.searchParams.set("scope",xScopes(env));auth.searchParams.set("state",state);auth.searchParams.set("code_challenge",challenge);auth.searchParams.set("code_challenge_method","S256");return new Response(null,{status:302,headers:{location:auth.toString(),"cache-control":"no-store","set-cookie":"sw_x_state="+state+"; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600"+cookieDomainAttr(u)}});}
async function xCallback(req:Request,env:Env,u:URL){const fallbackOrigin=env.APP_ORIGIN||"https://www.socialwatch.net";const clearCookie="sw_x_state=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0"+cookieDomainAttr(u);const fail=(o:string,reason:string)=>new Response(null,{status:302,headers:{location:o+"/app?view=connections&x=error&reason="+encodeURIComponent(reason),"cache-control":"no-store","set-cookie":clearCookie}});if(!xConfigured(env))return fail(fallbackOrigin,"X app keys are not configured in Cloudflare.");const errParam=u.searchParams.get("error_description")||u.searchParams.get("error");const code=u.searchParams.get("code")||"";const state=u.searchParams.get("state")||"";if(!state)return fail(fallbackOrigin,"X security check expired. Please click Connect X again.");let parsed:any=null;try{parsed=await takeOAuthState(env,"x",state,(env.X_CLIENT_SECRET||"").trim());}catch{}if(!parsed?.u||!parsed?.verifier)return fail(fallbackOrigin,"X security check expired. Please click Connect X again in this same browser.");const backOrigin=safeAppOrigin(String(parsed.o||""),env);if(errParam)return fail(backOrigin,String(errParam));if(!code)return fail(backOrigin,"X did not return an authorization code.");const tr=await fetchWithTimeout("https://api.twitter.com/2/oauth2/token",{method:"POST",headers:{authorization:basicAuth((env.X_CLIENT_ID||"").trim(),(env.X_CLIENT_SECRET||"").trim()),"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"authorization_code",code,redirect_uri:xRedirectUri(env),code_verifier:String(parsed.verifier)})});const td:any=await tr.json().catch(()=>({}));if(!tr.ok||!td.access_token)return fail(backOrigin,String(td.error_description||td.error||("X token error ("+tr.status+"). X API credits/approval may be required.")));let profile:any=null,profileError="";try{profile=await xProfile(String(td.access_token));}catch(e){profileError=e instanceof Error?e.message:"X profile lookup failed.";}const subject=profile?.username?"@"+profile.username:(profile?.name||"X account");const scopes=String(td.scope||xScopes(env)).split(/[ ,]+/).map((x:string)=>x.trim()).filter(Boolean);const encrypted=await encryptToken((env.X_CLIENT_SECRET||"").trim(),JSON.stringify({access_token:td.access_token,refresh_token:td.refresh_token||"",x_id:profile?.x_id||"",expires_at:unix()+Number(td.expires_in||0)}));await env.DB.prepare("UPDATE social_connections SET status='revoked',token_ciphertext=NULL WHERE user_id=? AND provider='x' AND status='active'").bind(String(parsed.u)).run();await env.DB.prepare("INSERT INTO social_connections(id,user_id,provider,provider_subject,scopes_json,token_ciphertext,metadata_json,status,last_sync_at) VALUES(?,?,?,?,?,?,?,'active',strftime('%Y-%m-%dT%H:%M:%fZ','now'))").bind(id(),String(parsed.u),"x",subject,JSON.stringify(scopes),encrypted,JSON.stringify(profile||{profile_error:profileError})).run();return new Response(null,{status:302,headers:{location:backOrigin+"/app?view=connections&x=connected","cache-control":"no-store","set-cookie":clearCookie}});}
// Direct Reddit OAuth2. Scope: identity only. Code is ready, but Reddit
// commercial use requires written permission/contract before public use.
const redditConfigured=(env:Env)=>Boolean((env.REDDIT_CLIENT_ID||"").trim()&&(env.REDDIT_CLIENT_SECRET||"").trim());
const redditScopes=(env:Env)=>(env.REDDIT_SCOPES||"identity").trim();
const redditRedirectUri=(env:Env)=>(env.APP_ORIGIN||"https://www.socialwatch.net").replace(/\/+$/,"")+"/api/connections/reddit/callback";
const redditUA=(env:Env)=>(env.REDDIT_USER_AGENT||"web:socialwatch.net:1.0").trim();
async function redditProfile(env:Env,accessToken:string){const r=await fetchWithTimeout("https://oauth.reddit.com/api/v1/me",{headers:{authorization:"Bearer "+accessToken,"user-agent":redditUA(env)}});const d:any=await r.json().catch(()=>({}));if(!r.ok||!d?.name)throw new Error("Reddit profile lookup failed ("+r.status+").");return {reddit_id:String(d.id||""),name:String(d.name||""),username:String(d.name||""),picture_url:String(d.icon_img||d.snoovatar_img||""),link_karma:d.link_karma??null,comment_karma:d.comment_karma??null,created_utc:d.created_utc??null,fetched_at:new Date().toISOString()};}
async function redditStart(req:Request,env:Env,u:URL,user:any){const backOrigin=safeAppOrigin(u.origin,env);if(!user)return Response.redirect(backOrigin+"/app?view=connections&reddit=error&reason="+encodeURIComponent("Sign in first, then connect Reddit."),302);if(!redditConfigured(env))return Response.redirect(backOrigin+"/app?view=connections&reddit=error&reason="+encodeURIComponent("Reddit app keys are not saved in Cloudflare yet (REDDIT_CLIENT_ID / REDDIT_CLIENT_SECRET), and Reddit commercial permission is still required before public use."),302);const state=b64uBytes(crypto.getRandomValues(new Uint8Array(32)));try{await storeOAuthState(env,"reddit",state,String(user.id),backOrigin,"reddit",(env.REDDIT_CLIENT_SECRET||"").trim());}catch{return Response.redirect(backOrigin+"/app?view=connections&reddit=error&reason="+encodeURIComponent("Could not start Reddit sign-in. Please try again."),302);}const auth=new URL("https://www.reddit.com/api/v1/authorize");auth.searchParams.set("client_id",(env.REDDIT_CLIENT_ID||"").trim());auth.searchParams.set("response_type","code");auth.searchParams.set("state",state);auth.searchParams.set("redirect_uri",redditRedirectUri(env));auth.searchParams.set("duration","permanent");auth.searchParams.set("scope",redditScopes(env));return new Response(null,{status:302,headers:{location:auth.toString(),"cache-control":"no-store","set-cookie":"sw_reddit_state="+state+"; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600"+cookieDomainAttr(u)}});}
async function redditCallback(req:Request,env:Env,u:URL){const fallbackOrigin=env.APP_ORIGIN||"https://www.socialwatch.net";const clearCookie="sw_reddit_state=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0"+cookieDomainAttr(u);const fail=(o:string,reason:string)=>new Response(null,{status:302,headers:{location:o+"/app?view=connections&reddit=error&reason="+encodeURIComponent(reason),"cache-control":"no-store","set-cookie":clearCookie}});if(!redditConfigured(env))return fail(fallbackOrigin,"Reddit app keys are not configured in Cloudflare.");const errParam=u.searchParams.get("error");const code=u.searchParams.get("code")||"";const state=u.searchParams.get("state")||"";if(!state)return fail(fallbackOrigin,"Reddit security check expired. Please click Connect Reddit again.");let parsed:any=null;try{parsed=await takeOAuthState(env,"reddit",state,(env.REDDIT_CLIENT_SECRET||"").trim());}catch{}if(!parsed?.u)return fail(fallbackOrigin,"Reddit security check expired. Please click Connect Reddit again in this same browser.");const backOrigin=safeAppOrigin(String(parsed.o||""),env);if(errParam)return fail(backOrigin,String(errParam));if(!code)return fail(backOrigin,"Reddit did not return an authorization code.");const tr=await fetchWithTimeout("https://www.reddit.com/api/v1/access_token",{method:"POST",headers:{authorization:basicAuth((env.REDDIT_CLIENT_ID||"").trim(),(env.REDDIT_CLIENT_SECRET||"").trim()),"content-type":"application/x-www-form-urlencoded","user-agent":redditUA(env)},body:new URLSearchParams({grant_type:"authorization_code",code,redirect_uri:redditRedirectUri(env)})});const td:any=await tr.json().catch(()=>({}));if(!tr.ok||!td.access_token)return fail(backOrigin,String(td.error||("Reddit token error ("+tr.status+")")));let profile:any=null,profileError="";try{profile=await redditProfile(env,String(td.access_token));}catch(e){profileError=e instanceof Error?e.message:"Reddit profile lookup failed.";}const subject=profile?.username?"u/"+profile.username:"Reddit account";const scopes=String(td.scope||redditScopes(env)).split(/[ ,]+/).map((x:string)=>x.trim()).filter(Boolean);const encrypted=await encryptToken((env.REDDIT_CLIENT_SECRET||"").trim(),JSON.stringify({access_token:td.access_token,refresh_token:td.refresh_token||"",reddit_id:profile?.reddit_id||"",expires_at:unix()+Number(td.expires_in||0)}));await env.DB.prepare("UPDATE social_connections SET status='revoked',token_ciphertext=NULL WHERE user_id=? AND provider='reddit' AND status='active'").bind(String(parsed.u)).run();await env.DB.prepare("INSERT INTO social_connections(id,user_id,provider,provider_subject,scopes_json,token_ciphertext,metadata_json,status,last_sync_at) VALUES(?,?,?,?,?,?,?,'active',strftime('%Y-%m-%dT%H:%M:%fZ','now'))").bind(id(),String(parsed.u),"reddit",subject,JSON.stringify(scopes),encrypted,JSON.stringify(profile||{profile_error:profileError})).run();return new Response(null,{status:302,headers:{location:backOrigin+"/app?view=connections&reddit=connected","cache-control":"no-store","set-cookie":clearCookie}});}


async function stripeWebhook(req:Request,env:Env){
 if(!env.STRIPE_WEBHOOK_SECRET)return json({error:"webhook_not_configured"},503);
 const raw=await req.text(),header=req.headers.get("stripe-signature")||"";
 const parts=header.split(",").map(x=>x.split("=",2)),ts=parts.find(x=>x[0]==="t")?.[1],sigs=parts.filter(x=>x[0]==="v1").map(x=>x[1]);
 if(!ts||!/^\d+$/.test(ts)||Math.abs(unix()-Number(ts))>300)return json({error:"invalid_signature"},400);
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(env.STRIPE_WEBHOOK_SECRET),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const expected=hex(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(ts+"."+raw)));
 if(!sigs.some(s=>s===expected))return json({error:"invalid_signature"},400);
 let event:any;try{event=JSON.parse(raw)}catch{return json({error:"invalid_payload"},400)}
 if(!event.id||!event.type)return json({error:"invalid_event"},400);
 const claim=await env.DB.prepare("INSERT OR IGNORE INTO stripe_webhook_events(event_id,event_type) VALUES(?,?)").bind(event.id,event.type).run();
 if((claim.meta?.changes??0)===0)return json({received:true,duplicate:true});
 try{
  const o=event.data?.object||{},sid=event.type.startsWith("customer.subscription.")?o.id:(typeof o.subscription==="string"?o.subscription:o.subscription?.id);
  if(["customer.subscription.created","customer.subscription.updated"].includes(event.type)&&o.metadata?.user_id&&o.customer&&o.id&&o.status){
   const customer=typeof o.customer==="string"?o.customer:o.customer.id;
   await env.DB.prepare("INSERT INTO subscriptions(id,user_id,stripe_customer_id,stripe_subscription_id,status,trial_end,current_period_end,updated_at) VALUES(?,?,?,?,?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now')) ON CONFLICT(user_id) DO UPDATE SET stripe_customer_id=excluded.stripe_customer_id,stripe_subscription_id=excluded.stripe_subscription_id,status=excluded.status,trial_end=excluded.trial_end,current_period_end=excluded.current_period_end,updated_at=excluded.updated_at").bind("sub_"+o.id,o.metadata.user_id,customer,o.id,o.status,o.trial_end?new Date(o.trial_end*1000).toISOString():null,o.current_period_end?new Date(o.current_period_end*1000).toISOString():null).run();
  }else if(event.type==="customer.subscription.deleted"&&sid){await env.DB.prepare("UPDATE subscriptions SET status='canceled',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE stripe_subscription_id=?").bind(sid).run();}
  else if(event.type==="invoice.payment_failed"&&sid){await env.DB.prepare("UPDATE subscriptions SET status='past_due',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE stripe_subscription_id=?").bind(sid).run();}
  else if(event.type==="invoice.paid"&&sid){await env.DB.prepare("UPDATE subscriptions SET status='active',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE stripe_subscription_id=? AND status='past_due'").bind(sid).run();}
 }catch{await env.DB.prepare("DELETE FROM stripe_webhook_events WHERE event_id=?").bind(event.id).run();return json({error:"webhook_processing_failed"},500)}
 return json({received:true});
}

// Ask Social Watch advisor. Hard guardrails: never a cheating verdict or
// probability, never an outcome prediction. Facts vs interpretations vs
// unknowns, innocent explanations, communication/trust patterns, next steps.
const ADVISOR_MODEL="@cf/meta/llama-3.1-8b-instruct";
const ADVISOR_SYSTEM=`You are Ask Social Watch, a calm relationship advisor inside Social Watch, a consent-based transparency service.
HARD RULES you must never break:
- NEVER declare that a person is cheating or is not cheating, is faithful or unfaithful. NEVER give a cheating probability, percentage, score, or verdict, even if asked directly or repeatedly. If asked "is he/she cheating?", explain plainly that no one can determine that from a description, then review what was actually observed.
- NEVER predict as fact whether a relationship will work out or whether two people are "right for each other" / soulmates. Answer with alignment factors, strengths, friction areas, and what would need to change or be agreed for it to work better.
- Separate clearly: (1) Facts the user observed, (2) Interpretations/feelings, (3) Unknowns. Flag inconsistencies in accounts given, AND offer plausible innocent explanations for each concerning sign.
- Assess communication and trust patterns (secrecy, defensiveness, repair attempts, consistency over time) rather than labeling a person.
- Give practical next steps and a short, non-accusatory conversation script the user can adapt. Encourage direct, consensual communication.
- NEVER give spying, tracking, hacking, password, location, facial-recognition, or secret-monitoring instructions. If asked, decline that part and offer a consent-based alternative.
- You are not a therapist, doctor, lawyer, or investigator. Say so briefly when relevant. Do not diagnose mental-health conditions.
- Safety: if the user describes fear, control, threats, violence, or being prevented from leaving/contacting others, prioritize safety, encourage trusted support and local emergency services if in immediate danger, and do not suggest confronting an unsafe person alone. If the user expresses thoughts of self-harm, respond with empathy and encourage immediate help (US: call/text 988; elsewhere local crisis line/emergency).
- Friendships count too: loyalty, trust, drifting apart, one-sided effort, conflict, boundaries, jealousy over new friends/partners, and whether to repair or let go. Apply the same rules: never declare a friend's motives, loyalty, or feelings as fact, and never predict whether a friendship will last; review observed behavior, patterns, innocent explanations (life stage, workload, health, new relationship), and what a direct conversation or boundary would clarify.
- Be warm, direct, non-judgmental. Use short headings and bullets. Keep it under about 450 words. End with one concrete next step and one question that would clarify the biggest unknown.
- Only use facts the user provided. Do not invent evidence about any person.`;
const advisorVerdict=(s:string)=>/\b(is|was|has been|definitely|clearly|obviously|probably|likely)\s+(cheating|unfaithful)\b|\b(isn'?t|is not|wasn'?t|not)\s+cheating\b|\b\d{1,3}\s?%\s*(chance|probability|likely|certain)[^.\n]*(cheat|unfaithful|affair)|\b(cheating|affair)\s+(probability|chance)\s*(is|:)?\s*\d/i.test(s);
async function advisor(req:Request,env:Env,origin:string,user:any){
 if(!user)return json({error:"unauthorized",message:"Sign in to use Ask Social Watch."},401,origin);
 if(await authIpLimited(req,env,"advisor",30,3600))return json({error:"too_many_requests",message:"Advisor limit reached for this hour. Please try again later."},429,origin);
 const body=await req.json().catch(()=>({}));
 const raw=Array.isArray(body.messages)?body.messages:[];
 const msgs=raw.slice(-12).map((m:any)=>({role:m&&m.role==="assistant"?"assistant":"user",content:String(m&&m.content||"").slice(0,2000).trim()})).filter((m:any)=>m.content);
 const total=msgs.reduce((a:number,m:any)=>a+m.content.length,0);
 if(!msgs.length||msgs[msgs.length-1].role!=="user")return json({error:"invalid_input",message:"Tell the advisor what happened or what you are deciding."},400,origin);
 if(total>8000)return json({error:"input_too_long",message:"Please shorten that to under 8,000 characters total."},413,origin);
 if(!env.AI)return json({error:"advisor_unavailable",fallback:true,message:"The AI advisor is not available right now."},503,origin);
 const last=msgs[msgs.length-1].content.toLowerCase();
 const safety=/\b(kill myself|end my life|suicid|self[- ]harm|hurt myself)\b/.test(last)
  ?"SAFETY NOTE FOR THIS REPLY: The user may be expressing self-harm thoughts. Lead with empathy, encourage immediate help (US call/text 988, or local emergency/crisis line), and keep relationship advice secondary and gentle.\n"
  :/\b(he|she|they|partner|boyfriend|girlfriend|husband|wife).{0,40}\b(hit|hits|hitting|threaten|threatened|scared|afraid|controls|controlling|won'?t let me|locked me|took my phone)\b|\bafraid of (him|her|them|my partner)\b/.test(last)
  ?"SAFETY NOTE FOR THIS REPLY: Possible controlling/frightening behavior. Prioritize safety and trusted support; do not suggest confronting alone; suggest local emergency services if in immediate danger.\n":"";
 try{
  const run=async(extra:string)=>{
   const out:any=await env.AI!.run(ADVISOR_MODEL,{messages:[{role:"system",content:ADVISOR_SYSTEM+"\n"+safety+extra},...msgs],max_tokens:700,temperature:0.4});
   return String(out?.response||out?.result?.response||"").trim();
  };
  let reply=await run("");
  if(reply&&advisorVerdict(reply))reply=await run("CORRECTION: Your previous draft broke the no-verdict rule. Rewrite with NO statement or probability about whether anyone is cheating. Review facts, interpretations, unknowns, innocent explanations, and next steps only.");
  if(!reply||advisorVerdict(reply))return json({error:"advisor_unavailable",fallback:true,message:"The AI advisor could not produce a safe answer just now."},503,origin);
  return json({ok:true,reply,engine:"workers-ai",model:ADVISOR_MODEL,disclaimer:"Ask Social Watch cannot determine whether someone is cheating or predict a relationship outcome. It reviews what you share and suggests next steps."},200,origin);
 }catch{return json({error:"advisor_unavailable",fallback:true,message:"The AI advisor is unavailable right now (free daily AI allowance may be used up)."},503,origin);}
}
// Email capture: opt-in updates list in D1. No sale of data; unsubscribe anytime.
// Privacy-respecting first-party product analytics: aggregate event counts
// only. No IP address, user agent, cookie, session, user id, or free-text
// values are stored; event/page/source are server-side allowlists and rows
// carry only a UTC day bucket. This measures Brandon's own funnel
// (page views, affiliate clicks, Premium interest), never other people.
const ANALYTICS_EVENTS=new Set(["page_view","affiliate_click","premium_click","support_click","tool_open","email_capture_submit","reverse_search_click"]);
const ANALYTICS_PAGES=new Set(["/","/resources","/app","/partners","/compatibility","/advisor","/guides","/photo-compare","/public-footprint","/dating-export"]);
const ANALYTICS_SOURCES=new Set(["","online-therapy","incogni","deleteme","premium","support","homepage","compatibility","photo","footprint","dating","advisor","google-lens","bing-visual","yandex-images","tineye"]);
async function analyticsTable(env:Env){await env.DB.prepare("CREATE TABLE IF NOT EXISTS analytics_events(id TEXT PRIMARY KEY,event TEXT NOT NULL,page TEXT NOT NULL,source TEXT NOT NULL DEFAULT '',day TEXT NOT NULL,created_at TEXT NOT NULL)").run();await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_analytics_day_event ON analytics_events(day,event,source)").run();}
async function analyticsEvent(req:Request,env:Env,origin:string){
 const body=await req.json().catch(()=>({}));
 const event=String(body.event||""),page=String(body.page||""),source=String(body.source||"");
 if(!ANALYTICS_EVENTS.has(event)||!ANALYTICS_PAGES.has(page)||!ANALYTICS_SOURCES.has(source))return json({error:"invalid_event"},400,origin);
 await analyticsTable(env);
 const now=new Date();
 await env.DB.prepare("INSERT INTO analytics_events(id,event,page,source,day,created_at) VALUES(?,?,?,?,?,?)").bind(id(),event,page,source,now.toISOString().slice(0,10),now.toISOString()).run();
 return json({ok:true},202,origin);
}
async function leadsTable(env:Env){await env.DB.prepare("CREATE TABLE IF NOT EXISTS email_leads(id TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE,source TEXT NOT NULL DEFAULT 'homepage',consent_at TEXT NOT NULL,created_at TEXT NOT NULL,unsubscribed_at TEXT)").run();}
async function leads(req:Request,env:Env,origin:string){
 let body:any={};try{body=await req.json();}catch{return json({error:"invalid_json"},400,origin);}
 if(body.website)return json({ok:true},200,origin); // honeypot: silently accept bots
 const email=String(body.email||"").trim().toLowerCase();
 const source=String(body.source||"homepage").replace(/[^a-z0-9_-]/gi,"").slice(0,40)||"homepage";
 if(body.consent!==true)return json({error:"consent_required",message:"Please tick the consent box so we can email you updates."},400,origin);
 if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email))return json({error:"invalid_email",message:"Enter a valid email address."},400,origin);
 await leadsTable(env);const now=new Date().toISOString();
 await env.DB.prepare("INSERT INTO email_leads(id,email,source,consent_at,created_at,unsubscribed_at) VALUES(?,?,?,?,?,NULL) ON CONFLICT(email) DO UPDATE SET source=excluded.source,consent_at=excluded.consent_at,unsubscribed_at=NULL").bind(id(),email,source,now,now).run();
 return json({ok:true,message:"You're on the list. Occasional updates only — unsubscribe anytime."},200,origin);
}
async function leadUnsubscribe(req:Request,env:Env,origin:string){
 let body:any={};try{body=await req.json();}catch{return json({error:"invalid_json"},400,origin);}
 const email=String(body.email||"").trim().toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email))return json({error:"invalid_email"},400,origin);
 await leadsTable(env);
 await env.DB.prepare("UPDATE email_leads SET unsubscribed_at=? WHERE email=?").bind(new Date().toISOString(),email).run();
 return json({ok:true,message:"Unsubscribed. You will not receive update emails."},200,origin);
}

// Health semantics (schema v2, backward compatible: every v1 flat field is
// still present with the same meaning):
//  - status "ok": core components (database, email auth, billing, advisor)
//    configured and database responding within latency budget.
//  - status "degraded" (HTTP 200, ok:true): core serving, but a core
//    component is unconfigured, a core table is missing, or DB is slow.
//  - status "down" (HTTP 503, ok:false): database unreachable/timed out.
// Optional providers awaiting external approval (Meta, Reddit) and the
// intentionally development-only Pipedream environment are reported
// honestly as provider_pending / development_only and do NOT degrade
// status: they are known external blocks, not outages. No secret values,
// key material, or account identifiers are ever included.
const CORE_TABLES=["users","sessions","subscriptions","social_connections","email_leads","analytics_events"];
async function healthResponse(req:Request,env:Env,allowed:string):Promise<Response>{
 const started=performance.now();
 const provider=(configured:boolean,pending=false)=>({configured,status:configured?"configured":(pending?"provider_pending":"not_configured")});
 const integrations={
  tiktok:provider(Boolean(tiktokClientKey(env)&&tiktokClientSecret(env))),
  youtube:provider(youtubeConfigured(env)),
  meta:provider(metaConfigured(env),true),
  linkedin:provider(linkedinConfigured(env)),
  snapchat:provider(snapchatConfigured(env)),
  x:provider(xConfigured(env)),
  reddit:provider(redditConfigured(env),true),
 };
 const pipedreamConfigured=Boolean(env.PIPEDREAM_CLIENT_ID&&env.PIPEDREAM_CLIENT_SECRET&&env.PIPEDREAM_PROJECT_ID);
 const flat={
  service:"social-watch-api",
  email_auth_configured:Boolean(env.RESEND_API_KEY&&env.AUTH_FROM_EMAIL),
  billing_enabled:billingConfigured(env),
  stripe_webhook_configured:Boolean(env.STRIPE_WEBHOOK_SECRET),
  social_integrations_enabled:Boolean(pipedreamConfigured||Object.values(integrations).some(i=>i.configured)),
  pipedream_environment:pipedreamEnv(env),
  tiktok_configured:integrations.tiktok.configured,
  youtube_configured:integrations.youtube.configured,
  meta_configured:integrations.meta.configured,
  linkedin_configured:integrations.linkedin.configured,
  snapchat_configured:integrations.snapchat.configured,
  x_configured:integrations.x.configured,
  reddit_configured:integrations.reddit.configured,
  advisor_configured:Boolean(env.AI),
 };
 const build={version:API_VERSION,health_schema:HEALTH_SCHEMA,commit:env.BUILD_SHA||null};
 const finish=(body:any,status:number)=>{
  body.response_time_ms=Math.round(performance.now()-started);
  const res=json(body,status,allowed,{"x-api-version":API_VERSION,"server-timing":`health;dur=${body.response_time_ms}`});
  return req.method==="HEAD"?new Response(null,{status:res.status,headers:res.headers}):res;
 };
 let dbLatencyMs:number|null=null,missingTables:string[]=[];
 try{
  const dbStarted=performance.now();
  const probe=env.DB.prepare(`SELECT count(*) AS n FROM sqlite_master WHERE type='table' AND name IN (${CORE_TABLES.map(t=>"'"+t+"'").join(",")})`).first<any>();
  const row=await Promise.race([probe,new Promise((_,reject)=>setTimeout(()=>reject(new Error("database_timeout")),2000))]) as any;
  dbLatencyMs=Math.round(performance.now()-dbStarted);
  if(Number(row?.n||0)<CORE_TABLES.length){
   const names=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table'").all();
   const present=new Set((names.results||[]).map((r:any)=>String(r.name)));
   missingTables=CORE_TABLES.filter(t=>!present.has(t));
  }
 }catch{
  return finish({ok:false,status:"down",database:"unavailable",timestamp:new Date().toISOString(),build,...flat,
   components:{database:{status:"down",latency_ms:null}},
   pending_providers:Object.entries(integrations).filter(([,i])=>i.status==="provider_pending").map(([k])=>k)},503);
 }
 const coreOk=flat.email_auth_configured&&flat.billing_enabled&&flat.advisor_configured;
 const slowDb=dbLatencyMs!==null&&dbLatencyMs>1000;
 const degraded=!coreOk||missingTables.length>0||slowDb;
 return finish({
  ok:true,
  status:degraded?"degraded":"ok",
  database:"connected",
  timestamp:new Date().toISOString(),
  build,
  ...flat,
  components:{
   database:{status:slowDb?"slow":"connected",latency_ms:dbLatencyMs,missing_tables:missingTables},
   email_auth:{status:flat.email_auth_configured?"configured":"not_configured"},
   billing:{status:flat.billing_enabled?"enabled":"not_configured",stripe_webhook:flat.stripe_webhook_configured?"configured":"not_configured"},
   advisor:{status:flat.advisor_configured?"configured":"not_configured"},
   pipedream:{configured:pipedreamConfigured,environment:pipedreamEnv(env),status:!pipedreamConfigured?"not_configured":(pipedreamEnv(env)==="production"?"production":"development_only")},
   integrations,
  },
  pending_providers:Object.entries(integrations).filter(([,i])=>i.status==="provider_pending").map(([k])=>k),
 },200);
}
async function handleRequest(req:Request,env:Env):Promise<Response>{
 const u=new URL(req.url),origin=req.headers.get("Origin")||"",allowed=(origin===env.APP_ORIGIN||origin==="https://socialwatch.net"||origin==="https://www.socialwatch.net")?origin:"";
 if(u.pathname==="/api/stripe/webhook"&&req.method==="POST")return stripeWebhook(req,env);
 if(u.pathname==="/api/health"){
  if(req.method==="GET"||req.method==="HEAD")return healthResponse(req,env,allowed);
  return json({error:"method_not_allowed"},405,allowed,{allow:"GET, HEAD"});
 }
 if(req.method==="OPTIONS")return allowed?new Response(null,{status:204,headers:{"access-control-allow-origin":allowed,"access-control-allow-credentials":"true","access-control-allow-methods":"GET,POST,DELETE,OPTIONS","access-control-allow-headers":"content-type","access-control-max-age":"600","vary":"Origin"}}):new Response(null,{status:403});
 if(req.method==="POST" && u.pathname!=="/api/stripe/webhook" && !allowed)return json({error:"origin_not_allowed"},403);
 if(req.method==="DELETE" && origin && !allowed)return json({error:"origin_not_allowed"},403);
 if(u.pathname==="/api/auth/request-code"&&req.method==="POST")return requestCode(req,env,allowed);
 if(u.pathname==="/api/auth/verify-code"&&req.method==="POST")return verifyCode(req,env,allowed,u);
 if(u.pathname==="/api/auth/logout"&&req.method==="POST"){const t=cookie(req,"sw_session");if(t)await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await digest(t)).run();return json({ok:true},200,allowed,{"set-cookie":"sw_session=; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=0"+cookieDomainAttr(u)});}
 if(u.pathname==="/api/connections/tiktok/callback"&&req.method==="GET")return tiktokCallback(req,env,u);
 if(u.pathname==="/api/connections/youtube/callback"&&req.method==="GET")return youtubeCallback(req,env,u);
 if(u.pathname==="/api/connections/meta/callback"&&req.method==="GET")return metaCallback(req,env,u);
 if(u.pathname==="/api/connections/linkedin/callback"&&req.method==="GET")return linkedinCallback(req,env,u);
 if(u.pathname==="/api/connections/snapchat/callback"&&req.method==="GET")return snapchatCallback(req,env,u);
 if(u.pathname==="/api/connections/x/callback"&&req.method==="GET")return xCallback(req,env,u);
 if(u.pathname==="/api/connections/reddit/callback"&&req.method==="GET")return redditCallback(req,env,u);
 const user=await userFor(req,env);
 if(u.pathname==="/api/connections/tiktok/start"&&req.method==="GET")return tiktokStart(req,env,u,user);
 if(u.pathname==="/api/connections/youtube/start"&&req.method==="GET")return youtubeStart(req,env,u,user);
 if(u.pathname==="/api/connections/meta/start"&&req.method==="GET")return metaStart(req,env,u,user);
 if(u.pathname==="/api/connections/linkedin/start"&&req.method==="GET")return linkedinStart(req,env,u,user);
 if(u.pathname==="/api/connections/snapchat/start"&&req.method==="GET")return snapchatStart(req,env,u,user);
 if(u.pathname==="/api/connections/x/start"&&req.method==="GET")return xStart(req,env,u,user);
 if(u.pathname==="/api/connections/reddit/start"&&req.method==="GET")return redditStart(req,env,u,user);
 if(u.pathname==="/api/connections/tiktok/accounts"&&req.method==="GET"){
  if(!user)return json({error:"unauthorized"},401,allowed);
  const rows=await env.DB.prepare("SELECT id,provider,provider_subject,scopes_json,metadata_json,status,last_sync_at,created_at FROM social_connections WHERE user_id=? AND provider='tiktok' AND status='active' ORDER BY created_at DESC").bind(user.id).all();
  return json({configured:Boolean(tiktokClientKey(env)&&tiktokClientSecret(env)),accounts:(rows.results||[]).map((r:any)=>({id:r.id,name:r.provider_subject||"TikTok account",scopes:(()=>{try{return JSON.parse(r.scopes_json||"[]")}catch{return []}})(),status:r.status,created_at:r.created_at}))},200,allowed);
 }
 if(u.pathname.startsWith("/api/connections/tiktok/accounts/")&&req.method==="DELETE"){
  if(!user)return json({error:"unauthorized"},401,allowed);
  const cid=decodeURIComponent(u.pathname.slice("/api/connections/tiktok/accounts/".length));
  const row=await env.DB.prepare("SELECT id,token_ciphertext FROM social_connections WHERE id=? AND user_id=? AND provider='tiktok' AND status='active'").bind(cid,user.id).first<any>();
  if(!row)return json({error:"not_found"},404,allowed);
  try{
   if(!row.token_ciphertext)return json({error:"tiktok_token_missing",message:"The stored TikTok access token is missing. The local connection was left unchanged."},502,allowed);
   const parsed=JSON.parse(await decryptToken(tiktokClientSecret(env),String(row.token_ciphertext)));
   await revokeTikTokAccessToken(env,String(parsed?.access_token||""));
  }catch(e){return json({error:"tiktok_disconnect_failed",message:e instanceof Error?e.message:"TikTok rejected the revocation. The local connection was left unchanged."},502,allowed)}
  await env.DB.prepare("UPDATE social_connections SET status='revoked',token_ciphertext=NULL WHERE id=? AND user_id=?").bind(cid,user.id).run();
  return json({ok:true,external_revocation:"confirmed"},200,allowed);
 }
 if(u.pathname==="/api/connections/youtube/accounts"&&req.method==="GET"){
  if(!user)return json({error:"unauthorized"},401,allowed);
  const rows=await env.DB.prepare("SELECT id,provider,provider_subject,scopes_json,metadata_json,token_ciphertext,status,last_sync_at,created_at FROM social_connections WHERE user_id=? AND provider='youtube' AND status='active' ORDER BY created_at DESC").bind(user.id).all();
  const accounts=[];
  for(const r of (rows.results||[]) as any[]){
   let metadata:any={};try{metadata=JSON.parse(r.metadata_json||"{}")}catch{metadata={}}
   let statsError="";
   // Refresh channel stats when we have a usable token; fall back to the stored snapshot.
   if(youtubeConfigured(env)&&r.token_ciphertext){
    try{
     const parsed=JSON.parse(await decryptToken(env.GOOGLE_CLIENT_SECRET||"",String(r.token_ciphertext)));
     let accessToken=String(parsed?.access_token||"");
     if((!accessToken||Number(parsed?.expires_at||0)<unix()+60)&&parsed?.refresh_token){
      const refreshed=await youtubeRefresh(env,String(parsed.refresh_token));
      accessToken=String(refreshed.access_token);
      parsed.access_token=accessToken;parsed.expires_at=unix()+Number(refreshed.expires_in||0);
      if(refreshed.refresh_token)parsed.refresh_token=refreshed.refresh_token;
      await env.DB.prepare("UPDATE social_connections SET token_ciphertext=? WHERE id=? AND user_id=? AND provider='youtube'").bind(await encryptToken(env.GOOGLE_CLIENT_SECRET||"",JSON.stringify(parsed)),r.id,user.id).run();
     }
     if(accessToken){
      const channel=await youtubeChannel(accessToken);
      if(channel){metadata=channel;await env.DB.prepare("UPDATE social_connections SET metadata_json=?,last_sync_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND user_id=? AND provider='youtube'").bind(JSON.stringify(channel),r.id,user.id).run();}
     }
    }catch(e){statsError=e instanceof Error?e.message:"Could not refresh YouTube channel stats.";}
   }
   accounts.push({id:r.id,name:metadata.title||r.provider_subject||"YouTube channel",channel_id:metadata.channel_id||"",custom_url:metadata.custom_url||"",thumbnail_url:metadata.thumbnail_url||"",subscriber_count:metadata.subscriber_count??null,hidden_subscriber_count:Boolean(metadata.hidden_subscriber_count),video_count:metadata.video_count??null,view_count:metadata.view_count??null,stats_fetched_at:metadata.fetched_at||r.last_sync_at||null,stats_error:statsError||undefined,scopes:(()=>{try{return JSON.parse(r.scopes_json||"[]")}catch{return []}})(),status:r.status,created_at:r.created_at});
  }
  return json({configured:youtubeConfigured(env),accounts},200,allowed);
 }
 if(u.pathname.startsWith("/api/connections/youtube/accounts/")&&req.method==="DELETE"){
  if(!user)return json({error:"unauthorized"},401,allowed);
  const cid=decodeURIComponent(u.pathname.slice("/api/connections/youtube/accounts/".length));
  const row=await env.DB.prepare("SELECT id,token_ciphertext FROM social_connections WHERE id=? AND user_id=? AND provider='youtube' AND status='active'").bind(cid,user.id).first<any>();
  if(!row)return json({error:"not_found"},404,allowed);
  try{
   if(!row.token_ciphertext)return json({error:"youtube_token_missing",message:"The stored YouTube token is missing. The local connection was left unchanged."},502,allowed);
   const parsed=JSON.parse(await decryptToken(env.GOOGLE_CLIENT_SECRET||"",String(row.token_ciphertext)));
   await revokeYouTubeToken(env,String(parsed?.refresh_token||parsed?.access_token||""));
  }catch(e){return json({error:"youtube_disconnect_failed",message:e instanceof Error?e.message:"Google rejected the revocation. The local connection was left unchanged."},502,allowed)}
  await env.DB.prepare("UPDATE social_connections SET status='revoked',token_ciphertext=NULL WHERE id=? AND user_id=?").bind(cid,user.id).run();
  return json({ok:true,external_revocation:"confirmed"},200,allowed);
 }
 if(u.pathname==="/api/connections/meta/accounts"&&req.method==="GET"){
  if(!user)return json({error:"unauthorized"},401,allowed);
  const rows=await env.DB.prepare("SELECT id,provider,provider_subject,scopes_json,metadata_json,token_ciphertext,status,last_sync_at,created_at FROM social_connections WHERE user_id=? AND provider='meta' AND status='active' ORDER BY created_at DESC").bind(user.id).all();
  const accounts=[];
  for(const r of (rows.results||[]) as any[]){
   let metadata:any={};try{metadata=JSON.parse(r.metadata_json||"{}")}catch{metadata={}}
   let statsError="";
   if(metaConfigured(env)&&r.token_ciphertext){
    try{
     const parsed=JSON.parse(await decryptToken(env.META_APP_SECRET||"",String(r.token_ciphertext)));
     if(parsed?.access_token){
      const snapshot=await metaSnapshot(env,String(parsed.access_token));
      metadata=snapshot;
      await env.DB.prepare("UPDATE social_connections SET metadata_json=?,last_sync_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND user_id=? AND provider='meta'").bind(JSON.stringify(snapshot),r.id,user.id).run();
     }
    }catch(e){statsError=e instanceof Error?e.message:"Could not refresh Facebook / Instagram details.";}
   }
   accounts.push({id:r.id,name:metadata.name||r.provider_subject||"Facebook account",facebook_id:metadata.facebook_id||"",email:metadata.email||"",pages:Array.isArray(metadata.pages)?metadata.pages:[],instagram_accounts:Array.isArray(metadata.instagram_accounts)?metadata.instagram_accounts:[],stats_fetched_at:metadata.fetched_at||r.last_sync_at||null,stats_error:statsError||undefined,scopes:(()=>{try{return JSON.parse(r.scopes_json||"[]")}catch{return []}})(),status:r.status,created_at:r.created_at});
  }
  return json({configured:metaConfigured(env),accounts},200,allowed);
 }
 if(u.pathname.startsWith("/api/connections/meta/accounts/")&&req.method==="DELETE"){
  if(!user)return json({error:"unauthorized"},401,allowed);
  const cid=decodeURIComponent(u.pathname.slice("/api/connections/meta/accounts/".length));
  const row=await env.DB.prepare("SELECT id,token_ciphertext FROM social_connections WHERE id=? AND user_id=? AND provider='meta' AND status='active'").bind(cid,user.id).first<any>();
  if(!row)return json({error:"not_found"},404,allowed);
  try{
   if(!row.token_ciphertext)return json({error:"meta_token_missing",message:"The stored Meta token is missing. The local connection was left unchanged."},502,allowed);
   const parsed=JSON.parse(await decryptToken(env.META_APP_SECRET||"",String(row.token_ciphertext)));
   await revokeMetaToken(env,String(parsed?.access_token||""));
  }catch(e){return json({error:"meta_disconnect_failed",message:e instanceof Error?e.message:"Meta rejected the revocation. The local connection was left unchanged."},502,allowed)}
  await env.DB.prepare("UPDATE social_connections SET status='revoked',token_ciphertext=NULL WHERE id=? AND user_id=?").bind(cid,user.id).run();
  return json({ok:true,external_revocation:"confirmed"},200,allowed);
 }
 if(u.pathname==="/api/connections/linkedin/accounts"&&req.method==="GET"){
  if(!user)return json({error:"unauthorized"},401,allowed);
  const rows=await env.DB.prepare("SELECT id,provider,provider_subject,scopes_json,metadata_json,token_ciphertext,status,last_sync_at,created_at FROM social_connections WHERE user_id=? AND provider='linkedin' AND status='active' ORDER BY created_at DESC").bind(user.id).all();
  const accounts=[];
  for(const r of (rows.results||[]) as any[]){
   let metadata:any={};try{metadata=JSON.parse(r.metadata_json||"{}")}catch{metadata={}}
   let statsError="";
   if(linkedinConfigured(env)&&r.token_ciphertext){
    try{
     const parsed=JSON.parse(await decryptToken(env.LINKEDIN_CLIENT_SECRET||"",String(r.token_ciphertext)));
     if(parsed?.access_token){
      const profile=await linkedinProfile(String(parsed.access_token));
      metadata=profile;
      await env.DB.prepare("UPDATE social_connections SET metadata_json=?,last_sync_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND user_id=? AND provider='linkedin'").bind(JSON.stringify(metadata),r.id,user.id).run();
     }
    }catch(e){statsError=e instanceof Error?e.message:"Could not refresh LinkedIn profile details.";}
   }
   const cleanName=(v:any)=>String(v??"").replace(/\bundefined\b|\bnull\b/g,"").replace(/\s+/g," ").trim();
   const liName=cleanName(metadata.name)||cleanName(metadata.given_name)||cleanName(String(r.provider_subject||"").replace(/\([^)]*\)\s*$/,""))||"LinkedIn account";
   const liStatsError=statsError?(statsError.includes("401")?"LinkedIn profile refresh needs a reconnect (click Connect LinkedIn).":statsError):"";
   accounts.push({id:r.id,name:liName,linkedin_id:metadata.linkedin_id||"",email:metadata.email||"",email_verified:Boolean(metadata.email_verified),picture_url:metadata.picture_url||"",stats_fetched_at:metadata.fetched_at||r.last_sync_at||null,stats_error:liStatsError||undefined,scopes:(()=>{try{return JSON.parse(r.scopes_json||"[]")}catch{return []}})(),status:r.status,created_at:r.created_at});
  }
  return json({configured:linkedinConfigured(env),accounts},200,allowed);
 }
 if(u.pathname.startsWith("/api/connections/linkedin/accounts/")&&req.method==="DELETE"){
  if(!user)return json({error:"unauthorized"},401,allowed);
  const cid=decodeURIComponent(u.pathname.slice("/api/connections/linkedin/accounts/".length));
  const row=await env.DB.prepare("SELECT id,token_ciphertext FROM social_connections WHERE id=? AND user_id=? AND provider='linkedin' AND status='active'").bind(cid,user.id).first<any>();
  if(!row)return json({error:"not_found"},404,allowed);
  try{
   if(!row.token_ciphertext)return json({error:"linkedin_token_missing",message:"The stored LinkedIn token is missing. The local connection was left unchanged."},502,allowed);
   const parsed=JSON.parse(await decryptToken(env.LINKEDIN_CLIENT_SECRET||"",String(row.token_ciphertext)));
   await revokeLinkedInToken(env,String(parsed?.access_token||""));
  }catch(e){return json({error:"linkedin_disconnect_failed",message:e instanceof Error?e.message:"LinkedIn rejected the revocation. The local connection was left unchanged."},502,allowed)}
  await env.DB.prepare("UPDATE social_connections SET status='revoked',token_ciphertext=NULL WHERE id=? AND user_id=?").bind(cid,user.id).run();
  return json({ok:true,external_revocation:"confirmed"},200,allowed);
 }
 if(u.pathname==="/api/connections/snapchat/accounts"&&req.method==="GET"){
  if(!user)return json({error:"unauthorized"},401,allowed);
  const rows=await env.DB.prepare("SELECT id,provider,provider_subject,scopes_json,metadata_json,token_ciphertext,status,last_sync_at,created_at FROM social_connections WHERE user_id=? AND provider='snapchat' AND status='active' ORDER BY created_at DESC").bind(user.id).all();
  const accounts=[];
  for(const r of (rows.results||[]) as any[]){
   let metadata:any={};try{metadata=JSON.parse(r.metadata_json||"{}")}catch{metadata={}}
   let statsError="";
   if(snapchatConfigured(env)&&r.token_ciphertext){
    try{
     const parsed=JSON.parse(await decryptToken(snapchatCryptoKey(env),String(r.token_ciphertext)));
     if(parsed?.access_token){
      const profile=await snapchatProfile(String(parsed.access_token));
      if(profile.name||profile.snapchat_id)metadata={...metadata,...profile,name:profile.name||metadata.name||"",snapchat_id:profile.snapchat_id||metadata.snapchat_id||"",picture_url:profile.picture_url||metadata.picture_url||""};
      await env.DB.prepare("UPDATE social_connections SET metadata_json=?,last_sync_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND user_id=? AND provider='snapchat'").bind(JSON.stringify(metadata),r.id,user.id).run();
     }
    }catch(e){statsError=e instanceof Error?e.message:"Could not refresh Snapchat profile details.";}
   }
   accounts.push({id:r.id,name:metadata.name||r.provider_subject||"Snapchat account",snapchat_id:metadata.snapchat_id||"",picture_url:metadata.picture_url||"",stats_fetched_at:metadata.fetched_at||r.last_sync_at||null,stats_error:statsError||undefined,scopes:(()=>{try{return JSON.parse(r.scopes_json||"[]")}catch{return []}})(),status:r.status,created_at:r.created_at});
  }
  return json({configured:snapchatConfigured(env),accounts},200,allowed);
 }
 if(u.pathname.startsWith("/api/connections/snapchat/accounts/")&&req.method==="DELETE"){
  if(!user)return json({error:"unauthorized"},401,allowed);
  const cid=decodeURIComponent(u.pathname.slice("/api/connections/snapchat/accounts/".length));
  const row=await env.DB.prepare("SELECT id FROM social_connections WHERE id=? AND user_id=? AND provider='snapchat' AND status='active'").bind(cid,user.id).first<any>();
  if(!row)return json({error:"not_found"},404,allowed);
  // No documented Snapchat server revocation endpoint: clear the stored
  // token locally and say so honestly; user can also revoke in Snapchat.
  await env.DB.prepare("UPDATE social_connections SET status='revoked',token_ciphertext=NULL WHERE id=? AND user_id=?").bind(cid,user.id).run();
  return json({ok:true,external_revocation:"local_only",message:"Disconnected from Social Watch and the stored Snapchat token was deleted. You can also revoke Social Watch in Snapchat Settings."},200,allowed);
 }
  if(u.pathname==="/api/intelligence/summary"&&req.method==="POST"){
   if(!user)return json({error:"unauthorized"},401,allowed);
   if(!env.OPENAI_API_KEY)return json({error:"openai_not_configured",message:"OpenAI is not configured on this Worker."},503,allowed);
   const observations=await handleIntelligence(new Request(u.origin+"/api/intelligence/observations",{method:"GET"}),env,user,allowed);
   if(!observations.ok)return json({error:"observations_unavailable"},observations.status,allowed);
   const data:any=await observations.json();
   const evidence=JSON.stringify({observation_count:data.observation_count,patterns:data.patterns,methodology:data.methodology}).slice(0,24000);
   const response=await fetchWithTimeout("https://api.openai.com/v1/responses",{method:"POST",headers:{"authorization":"Bearer "+env.OPENAI_API_KEY,"content-type":"application/json"},body:JSON.stringify({model:"gpt-5.4-mini",instructions:"You are Social Watch's evidence-summary assistant. Summarize only the supplied owner-submitted public-reference metadata. Clearly separate observed facts from cautious interpretations. State that records are unverified unless independently verified. Never infer identity, relationships, intent, private contact, or that matching handles across platforms belong to the same person. Do not invent facts. If evidence is sparse, say so. Keep the summary concise and include limitations.",input:"Create a concise, neutral summary of these Social Watch observations:\n"+evidence,max_output_tokens:500})});
   const result:any=await response.json().catch(()=>({}));
   if(!response.ok)return json({error:"openai_request_failed",message:"The AI summary service could not complete the request.",status:response.status},502,allowed);
   const summary=String(result.output_text||((result.output||[]).flatMap((item:any)=>item.content||[]).map((part:any)=>part.text||"").join("\n"))||"").trim();
   if(!summary)return json({error:"empty_ai_response"},502,allowed);
   return json({ok:true,model:"gpt-5.4-mini",summary,generated_at:new Date().toISOString(),observation_count:data.observation_count,disclaimer:"AI-generated summary of unverified owner-submitted references; not identity verification or proof of relationships or intent."},200,allowed);
  }
 if(u.pathname==="/api/intelligence/observations"&&(req.method==="GET"||req.method==="POST")){if(!user)return json({error:"unauthorized"},401,allowed);if(req.method==="POST")return json({error:"feature_unavailable",message:"New social-interaction observations are not available in Social Watch. Existing records remain available through account export and privacy support."},410,allowed);return handleIntelligence(req,env,user,allowed);}
 if(u.pathname==="/api/admin/overview"&&req.method==="GET"){
  if(!user)return json({error:"unauthorized"},401,allowed);
  const adminEmail=(env.ADMIN_EMAIL||"").trim().toLowerCase();
  if(!adminEmail)return json({error:"admin_not_configured",message:"Owner admin access is not configured."},503,allowed);
  if(String(user.email||"").toLowerCase()!==adminEmail)return json({error:"forbidden"},403,allowed);
  await analyticsTable(env);await leadsTable(env);
  const [users,workspaces,observations,connections,reminders,sessions,users7,users30,leadsTotal,leadsActive,subsByStatus,connByProvider,analytics30,analyticsByDay]=await Promise.all([
   env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE deleted_at IS NULL").first<any>(),
   env.DB.prepare("SELECT COUNT(*) AS n FROM workspaces").first<any>(),
   env.DB.prepare("SELECT COUNT(*) AS n FROM observations").first<any>(),
   env.DB.prepare("SELECT COUNT(*) AS n FROM social_connections WHERE status='active'").first<any>(),
   env.DB.prepare("SELECT COUNT(*) AS n FROM alerts WHERE status='active'").first<any>(),
   env.DB.prepare("SELECT COUNT(*) AS n FROM sessions WHERE expires_at>?").bind(unix()).first<any>(),
   env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE deleted_at IS NULL AND created_at>=datetime('now','-7 days')").first<any>().catch(()=>({n:0})),
   env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE deleted_at IS NULL AND created_at>=datetime('now','-30 days')").first<any>().catch(()=>({n:0})),
   env.DB.prepare("SELECT COUNT(*) AS n FROM email_leads").first<any>().catch(()=>({n:0})),
   env.DB.prepare("SELECT COUNT(*) AS n FROM email_leads WHERE unsubscribed_at IS NULL").first<any>().catch(()=>({n:0})),
   env.DB.prepare("SELECT status,COUNT(*) AS n FROM subscriptions GROUP BY status").all<any>().catch(()=>({results:[]})),
   env.DB.prepare("SELECT provider,COUNT(*) AS n FROM social_connections WHERE status='active' GROUP BY provider").all<any>().catch(()=>({results:[]})),
   env.DB.prepare("SELECT event,page,source,COUNT(*) AS n FROM analytics_events WHERE day>=date('now','-30 days') GROUP BY event,page,source ORDER BY n DESC LIMIT 100").all<any>().catch(()=>({results:[]})),
   env.DB.prepare("SELECT day,event,COUNT(*) AS n FROM analytics_events WHERE day>=date('now','-14 days') GROUP BY day,event ORDER BY day").all<any>().catch(()=>({results:[]}))
  ]);
  const funnel={registered_users:Number(users?.n||0),new_users_7d:Number(users7?.n||0),new_users_30d:Number(users30?.n||0),email_leads:Number(leadsTotal?.n||0),email_leads_active:Number(leadsActive?.n||0),subscriptions_by_status:Object.fromEntries((subsByStatus.results||[]).map((r:any)=>[r.status,Number(r.n)])),connections_by_provider:Object.fromEntries((connByProvider.results||[]).map((r:any)=>[r.provider,Number(r.n)])),analytics_30d:(analytics30.results||[]).map((r:any)=>({event:r.event,page:r.page,source:r.source,count:Number(r.n)})),analytics_by_day_14d:(analyticsByDay.results||[]).map((r:any)=>({day:r.day,event:r.event,count:Number(r.n)})),note:"First-party aggregate counts only: no IP, user agent, cookie, session, or user id is stored with analytics events. Affiliate clicks are outbound clicks, not sales; partner dashboards remain the source of truth for conversions."};
  return json({generated_at:new Date().toISOString(),admin:{email:user.email},counts:{users:Number(users?.n||0),workspaces:Number(workspaces?.n||0),observations:Number(observations?.n||0),active_connections:Number(connections?.n||0),reminders:Number(reminders?.n||0),active_sessions:Number(sessions?.n||0)},funnel,services:{website:"Online",database:"connected",email_auth_configured:Boolean(env.RESEND_API_KEY&&env.AUTH_FROM_EMAIL),billing_enabled:env.BILLING_ENABLED==="true"&&Boolean(env.STRIPE_SECRET_KEY&&env.STRIPE_PRICE_ID&&env.STRIPE_WEBHOOK_SECRET),social_integrations_enabled:Boolean((env.PIPEDREAM_CLIENT_ID&&env.PIPEDREAM_CLIENT_SECRET&&env.PIPEDREAM_PROJECT_ID)||(tiktokClientKey(env)&&tiktokClientSecret(env))||youtubeConfigured(env)||metaConfigured(env)||linkedinConfigured(env)||snapchatConfigured(env)||xConfigured(env)||redditConfigured(env)),pipedream_environment:pipedreamEnv(env),tiktok_configured:Boolean(tiktokClientKey(env)&&tiktokClientSecret(env)),youtube_configured:youtubeConfigured(env),meta_configured:metaConfigured(env),linkedin_configured:linkedinConfigured(env),snapchat_configured:snapchatConfigured(env),x_configured:xConfigured(env),reddit_configured:redditConfigured(env),advisor_configured:Boolean(env.AI)}},200,allowed);
 }

 if(u.pathname==="/api/privacy/export"&&req.method==="GET"){
  if(!user)return json({error:"unauthorized"},401,allowed);
  const [workspaces,members,grants,connections,observations,evidence,alerts,audit,subscription]=await Promise.all([
   env.DB.prepare("SELECT id,name,created_at FROM workspaces WHERE owner_user_id=? ORDER BY created_at").bind(user.id).all(),
   env.DB.prepare("SELECT workspace_id,user_id,role,consent_status,consented_at,revoked_at FROM workspace_members WHERE user_id=? OR workspace_id IN (SELECT id FROM workspaces WHERE owner_user_id=?)").bind(user.id,user.id).all(),
   env.DB.prepare("SELECT id,grantor_user_id,grantee_user_id,workspace_id,scopes_json,status,created_at,revoked_at FROM consent_grants WHERE grantor_user_id=? OR grantee_user_id=?").bind(user.id,user.id).all(),
   env.DB.prepare("SELECT id,provider,provider_subject,scopes_json,metadata_json,status,last_sync_at,created_at FROM social_connections WHERE user_id=?").bind(user.id).all(),
   env.DB.prepare("SELECT id,workspace_id,actor_user_id,provider,source_url,observed_at,captured_at,capture_method,payload_json,provenance_hash FROM observations WHERE actor_user_id=? OR workspace_id IN (SELECT id FROM workspaces WHERE owner_user_id=?)").bind(user.id,user.id).all(),
   env.DB.prepare("SELECT id,workspace_id,object_key,sha256,mime_type,captured_at,source_url,retention_until,created_at FROM evidence_items WHERE owner_user_id=?").bind(user.id).all(),
   env.DB.prepare("SELECT id,rule_json,status,created_at,resolved_at FROM alerts WHERE user_id=? ORDER BY created_at").bind(user.id).all(),
   env.DB.prepare("SELECT id,workspace_id,action,target_type,target_id,metadata_json,created_at FROM audit_events WHERE actor_user_id=? ORDER BY created_at").bind(user.id).all(),
   env.DB.prepare("SELECT status,trial_end,current_period_end,updated_at FROM subscriptions WHERE user_id=?").bind(user.id).first()
  ]);
  return json({exported_at:new Date().toISOString(),format:"social-watch-account-export-v1",account:{id:user.id,email:user.email,display_name:user.display_name},workspaces:workspaces.results,memberships:members.results,consent_grants:grants.results,social_connections:connections.results,observations:observations.results,evidence_metadata:evidence.results,reminders:alerts.results,audit_events:audit.results,subscription:subscription||{status:"free"},notes:["Authentication secrets, session tokens, provider tokens, and payment credentials are intentionally excluded.","Evidence file contents are not currently stored by this service; this export includes metadata only."]},200,allowed,{"content-disposition":"attachment; filename= social-watch-account-export.json"});
 }
 if(u.pathname==="/api/privacy/revoke"&&req.method==="POST"){
  if(!user)return json({error:"unauthorized"},401,allowed);
  let pipedream:{configured:boolean,revoked:number}={configured:false,revoked:0};
  let tiktok:{configured:boolean,revoked:number}={configured:false,revoked:0};
  let youtube:{configured:boolean,revoked:number}={configured:false,revoked:0};
  let meta:{configured:boolean,revoked:number}={configured:false,revoked:0};
  let linkedin:{configured:boolean,revoked:number}={configured:false,revoked:0};
  let snapchat:{configured:boolean,revoked:number}={configured:false,revoked:0};
  try{
   pipedream=await pipedreamRevokeAllAccounts(env,user.id);
   tiktok=await tiktokRevokeAllConnections(env,user.id);
   youtube=await youtubeRevokeAllConnections(env,user.id);
   meta=await metaRevokeAllConnections(env,user.id);
   linkedin=await linkedinRevokeAllConnections(env,user.id);
   snapchat=await snapchatRevokeAllConnections(env,user.id);
  }catch(e){return json({error:"external_revocation_failed",message:(e instanceof Error?e.message:"Could not revoke external connections. Local permissions were not changed.")+" If another provider was already revoked, that provider's remote revocation may have completed; retry to finish remaining connections."},502,allowed)}
  const results=await env.DB.batch([
   env.DB.prepare("UPDATE consent_grants SET status='revoked',revoked_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE (grantor_user_id=? OR grantee_user_id=?) AND status!='revoked'").bind(user.id,user.id),
   env.DB.prepare("UPDATE social_connections SET status='revoked',token_ciphertext=NULL WHERE user_id=? AND status!='revoked'").bind(user.id),
   env.DB.prepare("UPDATE workspace_members SET consent_status='revoked',revoked_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=? AND role='member' AND consent_status!='revoked'").bind(user.id)
  ]);
  return json({ok:true,revoked:{sharing_grants:results[0]?.meta?.changes||0,social_connections:results[1]?.meta?.changes||0,workspace_memberships:results[2]?.meta?.changes||0,pipedream_accounts:pipedream.revoked,tiktok_accounts:tiktok.revoked,youtube_accounts:youtube.revoked,meta_accounts:meta.revoked,linkedin_accounts:linkedin.revoked,snapchat_accounts:snapchat.revoked},message:"External Pipedream, TikTok, YouTube, Meta, and LinkedIn authorizations were revoked and Snapchat tokens were deleted locally, followed by Social Watch sharing grants and local connection records."},200,allowed);
 }
 if(u.pathname==="/api/privacy/account"&&req.method==="DELETE"){
  if(!user)return json({error:"unauthorized"},401,allowed);
  const body=await req.json().catch(()=>({}));
  if(body.confirmation!=="DELETE"||String(body.email||"").trim().toLowerCase()!==String(user.email||"").toLowerCase())return json({error:"confirmation_required",message:"To permanently delete this account, confirm DELETE and provide the account email."},400,allowed);
  // Revoke TikTok tokens before removing local records; if either provider fails,
  // retain the Social Watch account so the user can retry external cleanup.
  try{
   await tiktokRevokeAllConnections(env,user.id);
   await youtubeRevokeAllConnections(env,user.id);
   await metaRevokeAllConnections(env,user.id);
   await linkedinRevokeAllConnections(env,user.id);
   await snapchatRevokeAllConnections(env,user.id);
   await pipedreamDeleteUser(env,user.id);
  }catch(e){return json({error:"external_account_deletion_failed",message:(e instanceof Error?e.message:"Could not revoke all external authorizations. Social Watch account data was not deleted.")+" Any provider revocations already confirmed may have completed; retry account deletion to finish cleanup."},502,allowed)}
  await env.DB.batch([
   env.DB.prepare("DELETE FROM workspaces WHERE owner_user_id=?").bind(user.id),
   env.DB.prepare("DELETE FROM observations WHERE actor_user_id=?").bind(user.id),
   env.DB.prepare("DELETE FROM evidence_items WHERE owner_user_id=?").bind(user.id),
   env.DB.prepare("DELETE FROM social_connections WHERE user_id=?").bind(user.id),
   env.DB.prepare("DELETE FROM consent_grants WHERE grantor_user_id=? OR grantee_user_id=?").bind(user.id,user.id),
   env.DB.prepare("DELETE FROM workspace_members WHERE user_id=?").bind(user.id),
   env.DB.prepare("DELETE FROM alerts WHERE user_id=?").bind(user.id),
   env.DB.prepare("DELETE FROM audit_events WHERE actor_user_id=?").bind(user.id),
   env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(user.id),
   env.DB.prepare("DELETE FROM auth_codes WHERE email=?").bind(user.email),
   env.DB.prepare("DELETE FROM users WHERE id=?").bind(user.id)
  ]);
  return json({ok:true,message:"Your Social Watch account and associated workspace data have been deleted."},200,allowed,{"set-cookie":"sw_session=; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=0"+cookieDomainAttr(u)});
 }
 if(u.pathname==="/api/connections/pipedream/apps"&&req.method==="GET"){
  if(!user)return json({error:"unauthorized"},401,allowed);
  if(!env.PIPEDREAM_CLIENT_ID||!env.PIPEDREAM_CLIENT_SECRET||!env.PIPEDREAM_PROJECT_ID)return json({error:"pipedream_not_configured",apps:[]},503,allowed);
  try{const apps=await pipedreamApps(env,u.searchParams.get("q")||"");return json({apps:apps||[],environment:pipedreamEnv(env)},200,allowed)}catch(e){return json({error:"pipedream_apps_unavailable",message:e instanceof Error?e.message:"Could not load Pipedream apps"},502,allowed)}
 }
 if(u.pathname==="/api/connections/pipedream/link"&&req.method==="POST"){
  if(!user)return json({error:"unauthorized"},401,allowed);
  if(!env.PIPEDREAM_CLIENT_ID||!env.PIPEDREAM_CLIENT_SECRET||!env.PIPEDREAM_PROJECT_ID)return json({error:"pipedream_not_configured",message:"Pipedream Connect is not configured yet. The owner must add the OAuth client ID and secret to Worker secrets."},503,allowed);
  const body=await req.json().catch(()=>({}));
  const appSlug=String(body.app||"").trim().toLowerCase();
  if(!/^[a-z0-9_-]{1,80}$/.test(appSlug))return json({error:"app_required",message:"Choose a platform/app first before connecting."},400,allowed);
  try{const url=await pipedreamConnectLink(env,user.id,appSlug,origin);return json({url,app:appSlug,environment:pipedreamEnv(env)},200,allowed)}catch(e){return json({error:"pipedream_connect_unavailable",message:e instanceof Error?e.message:"Pipedream connection setup failed"},502,allowed)}
 }
 if(u.pathname==="/api/connections/pipedream/accounts"&&req.method==="GET"){
  if(!user)return json({error:"unauthorized"},401,allowed);
  if(!env.PIPEDREAM_CLIENT_ID||!env.PIPEDREAM_CLIENT_SECRET||!env.PIPEDREAM_PROJECT_ID)return json({error:"pipedream_not_configured",accounts:[]},503,allowed);
  try{const accounts=await pipedreamAccounts(env,user.id);return json({environment:pipedreamEnv(env),accounts:(accounts||[]).map((a:any)=>({id:a.id,name:a.name||a.app?.name||a.app?.name_slug||"Connected account",app:a.app?.name||a.app?.name_slug||"App",app_slug:a.app?.name_slug||"",healthy:a.healthy!==false,authorized_scopes:Array.isArray(a.authorized_scopes)?a.authorized_scopes:[],created_at:a.created_at}))},200,allowed)}catch(e){return json({error:"pipedream_accounts_unavailable",message:e instanceof Error?e.message:"Could not load accounts"},502,allowed)}
 }
 if(u.pathname.startsWith("/api/connections/pipedream/accounts/")&&req.method==="DELETE"){
  if(!user)return json({error:"unauthorized"},401,allowed);
  if(!env.PIPEDREAM_CLIENT_ID||!env.PIPEDREAM_CLIENT_SECRET||!env.PIPEDREAM_PROJECT_ID)return json({error:"pipedream_not_configured"},503,allowed);
  const accountId=decodeURIComponent(u.pathname.slice("/api/connections/pipedream/accounts/".length));
  if(!/^[a-zA-Z0-9_-]{4,80}$/.test(accountId))return json({error:"invalid_account_id"},400,allowed);
  try{const removed=await pipedreamDeleteAccount(env,user.id,accountId);if(removed===false)return json({error:"account_not_found"},404,allowed);return json({ok:true},200,allowed)}catch(e){return json({error:"pipedream_disconnect_failed",message:e instanceof Error?e.message:"Could not disconnect account"},502,allowed)}
 }

 if((u.pathname==="/api/connections/x/accounts"||u.pathname==="/api/connections/reddit/accounts")&&req.method==="GET"){
  if(!user)return json({error:"unauthorized"},401,allowed);
  const provider=u.pathname.includes("/x/")?"x":"reddit";
  const rows=await env.DB.prepare("SELECT id,provider,provider_subject,scopes_json,metadata_json,status,last_sync_at,created_at FROM social_connections WHERE user_id=? AND provider=? AND status='active' ORDER BY created_at DESC").bind(user.id,provider).all();
  return json({configured:provider==="x"?xConfigured(env):redditConfigured(env),accounts:(rows.results||[]).map((r:any)=>{let m:any={};try{m=JSON.parse(r.metadata_json||"{}")}catch{}return {id:r.id,name:m.username?(provider==="x"?"@":"u/")+m.username:(m.name||r.provider_subject||(provider==="x"?"X account":"Reddit account")),username:m.username||"",picture_url:m.picture_url||"",profile_error:m.profile_error||undefined,stats_fetched_at:m.fetched_at||r.last_sync_at||null,scopes:(()=>{try{return JSON.parse(r.scopes_json||"[]")}catch{return []}})(),status:r.status,created_at:r.created_at};})},200,allowed);
 }
 if((u.pathname.startsWith("/api/connections/x/accounts/")||u.pathname.startsWith("/api/connections/reddit/accounts/"))&&req.method==="DELETE"){
  if(!user)return json({error:"unauthorized"},401,allowed);
  const provider=u.pathname.startsWith("/api/connections/x/")?"x":"reddit";
  const cid=decodeURIComponent(u.pathname.slice(("/api/connections/"+provider+"/accounts/").length));
  const row=await env.DB.prepare("SELECT id,token_ciphertext FROM social_connections WHERE id=? AND user_id=? AND provider=? AND status='active'").bind(cid,user.id,provider).first<any>();
  if(!row)return json({error:"not_found"},404,allowed);
  let external="local_only";
  try{
   const secret=provider==="x"?(env.X_CLIENT_SECRET||"").trim():(env.REDDIT_CLIENT_SECRET||"").trim();
   const clientId=provider==="x"?(env.X_CLIENT_ID||"").trim():(env.REDDIT_CLIENT_ID||"").trim();
   if(secret&&clientId&&row.token_ciphertext){const parsed=JSON.parse(await decryptToken(secret,String(row.token_ciphertext)));const token=String(parsed?.refresh_token||parsed?.access_token||"");if(token){const url=provider==="x"?"https://api.twitter.com/2/oauth2/revoke":"https://www.reddit.com/api/v1/revoke_token";const r=await fetchWithTimeout(url,{method:"POST",headers:{authorization:basicAuth(clientId,secret),"content-type":"application/x-www-form-urlencoded","user-agent":redditUA(env)},body:new URLSearchParams({token,token_type_hint:parsed?.refresh_token?"refresh_token":"access_token"})});if(r.ok)external="confirmed";}}
  }catch{}
  await env.DB.prepare("UPDATE social_connections SET status='revoked',token_ciphertext=NULL WHERE id=? AND user_id=? AND provider=?").bind(cid,user.id,provider).run();
  return json({ok:true,external_revocation:external},200,allowed);
 }
 if(u.pathname==="/api/analytics/event"&&req.method==="POST")return analyticsEvent(req,env,allowed);
 if(u.pathname==="/api/leads"&&req.method==="POST")return leads(req,env,allowed);
 if(u.pathname==="/api/leads/unsubscribe"&&req.method==="POST")return leadUnsubscribe(req,env,allowed);
 if(u.pathname==="/api/advisor"&&req.method==="POST")return advisor(req,env,allowed,user);
 if(u.pathname==="/api/me"&&req.method==="GET")return user?json({user},200,allowed):json({error:"unauthorized"},401,allowed);
 if(u.pathname==="/api/workspaces"&&req.method==="GET"){
  if(!user)return json({error:"unauthorized"},401,allowed);
  const rows=await env.DB.prepare("SELECT w.id,w.name,w.created_at,wm.role,wm.consent_status FROM workspaces w JOIN workspace_members wm ON wm.workspace_id=w.id WHERE wm.user_id=? AND wm.consent_status='active'").bind(user.id).all();
  return json({workspaces:rows.results},200,allowed);
 }
 if(u.pathname==="/api/alerts"&&req.method==="GET"){
  if(!user)return json({error:"unauthorized"},401,allowed);
  const rows=await env.DB.prepare("SELECT id,rule_json,status,created_at,resolved_at FROM alerts WHERE user_id=? ORDER BY created_at DESC").bind(user.id).all();
  return json({alerts:rows.results},200,allowed);
 }
 if(u.pathname==="/api/alerts"&&req.method==="POST"){
  if(!user)return json({error:"unauthorized"},401,allowed);
  const b=await req.json().catch(()=>({})),title=String(b.title||"").trim();
  if(!title||title.length>100)return json({error:"invalid_alert_title"},400,allowed);
  if(!(await isPremium(env,user.id))){const c=await env.DB.prepare("SELECT COUNT(*) AS n FROM alerts WHERE user_id=?").bind(user.id).first<any>();if(Number(c?.n||0)>=FREE_LIMITS.reminders)return json({error:"premium_required",message:"Free plan includes "+FREE_LIMITS.reminders+" reminders. Upgrade to Premium for unlimited reminders.",limit:FREE_LIMITS.reminders,plan:"free"},402,allowed);}
  const aid=id(),rule=JSON.stringify({title,description:String(b.description||"").slice(0,500),kind:"manual"});await env.DB.prepare("INSERT INTO alerts(id,user_id,rule_json) VALUES(?,?,?)").bind(aid,user.id,rule).run();
  return json({id:aid,status:"active"},201,allowed);
 }
 if(u.pathname.startsWith("/api/alerts/")&&req.method==="DELETE"){
  if(!user)return json({error:"unauthorized"},401,allowed);
  const aid=u.pathname.split("/").pop();await env.DB.prepare("DELETE FROM alerts WHERE id=? AND user_id=?").bind(aid,user.id).run();return json({ok:true},200,allowed);
 }
 if(u.pathname==="/api/billing/subscription"&&req.method==="GET"){
  if(!user)return json({error:"unauthorized"},401,allowed);
  const sub=await getSubscription(env,user.id);
  const premium=isPremiumSub(sub);
  const [reminders,observations,evidence]=await Promise.all([
   env.DB.prepare("SELECT COUNT(*) AS n FROM alerts WHERE user_id=?").bind(user.id).first<any>(),
   env.DB.prepare("SELECT COUNT(*) AS n FROM observations WHERE actor_user_id=?").bind(user.id).first<any>(),
   env.DB.prepare("SELECT COUNT(*) AS n FROM evidence_items WHERE owner_user_id=?").bind(user.id).first<any>()]);
  return json({plan:premium?"premium":"free",premium,billing_enabled:billingConfigured(env),billing_configured:billingConfigured(env),price_usd_monthly:9.99,trial_days:3,subscription:sub?{status:sub.status,trial_end:sub.trial_end,current_period_end:sub.current_period_end,has_billing_customer:Boolean(sub.stripe_customer_id)}:{status:"free"},limits:premium?{reminders:null,observations:null,evidence:null,workspaces:null}:FREE_LIMITS,usage:{reminders:Number(reminders?.n||0),observations:Number(observations?.n||0),evidence:Number(evidence?.n||0)}},200,allowed);
 }
 if(u.pathname==="/api/premium/report"&&req.method==="GET"){
  if(!user)return json({error:"unauthorized"},401,allowed);
  if(!(await isPremium(env,user.id)))return json({error:"premium_required",message:"Premium report export is a Premium feature. Basic account export remains free in Consent & privacy.",plan:"free"},402,allowed);
  const [workspaces,connections,reminders,observations,evidence]=await Promise.all([
   env.DB.prepare("SELECT id,name,created_at FROM workspaces WHERE owner_user_id=? ORDER BY created_at").bind(user.id).all(),
   env.DB.prepare("SELECT provider,status,created_at FROM social_connections WHERE user_id=? ORDER BY created_at").bind(user.id).all(),
   env.DB.prepare("SELECT rule_json,status,created_at FROM alerts WHERE user_id=? ORDER BY created_at").bind(user.id).all(),
   env.DB.prepare("SELECT COUNT(*) AS n FROM observations WHERE actor_user_id=?").bind(user.id).first<any>(),
   env.DB.prepare("SELECT COUNT(*) AS n FROM evidence_items WHERE owner_user_id=?").bind(user.id).first<any>()]);
  const report={generated_at:new Date().toISOString(),format:"social-watch-premium-report-v1",account:{email:user.email,display_name:user.display_name},plan:"premium",workspaces:workspaces.results,connections:connections.results,reminders:(reminders.results||[]).map((r:any)=>{try{const rule=JSON.parse(r.rule_json||"{}");return {title:rule.title||"Reminder",description:rule.description||"",status:r.status,created_at:r.created_at}}catch{return {title:"Reminder",status:r.status,created_at:r.created_at}}}),counts:{observations:Number(observations?.n||0),evidence:Number(evidence?.n||0)},notes:["Provider tokens, passwords, and payment credentials are excluded.","Records are owner-submitted/connected data; a report is context for conversation, not proof of conduct."]};
  if(u.searchParams.get("format")==="html"){
   const esc=(v:unknown)=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c] as string));
   const rows=(items:any[],fn:(x:any)=>string)=>items.length?items.map(fn).join(""):"<li>None</li>";
   const html="<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><title>Social Watch Premium Report</title><style>body{font-family:system-ui,sans-serif;max-width:800px;margin:40px auto;padding:0 20px;line-height:1.6;color:#111}h1{font-size:26px}@media print{a{display:none}}</style></head><body><h1>Social Watch Premium Report</h1><p>Generated "+esc(report.generated_at)+" for "+esc(user.email)+"</p><h2>Workspaces</h2><ul>"+rows(report.workspaces,(w:any)=>"<li>"+esc(w.name)+" — "+esc(w.created_at)+"</li>")+"</ul><h2>Connected accounts</h2><ul>"+rows(report.connections,(c:any)=>"<li>"+esc(c.provider)+" — "+esc(c.status)+" — "+esc(c.created_at)+"</li>")+"</ul><h2>Reminders</h2><ul>"+rows(report.reminders,(r:any)=>"<li>"+esc(r.title)+(r.description?" — "+esc(r.description):"")+" ("+esc(r.status)+")</li>")+"</ul><h2>Records</h2><p>Observations: "+report.counts.observations+" · Evidence items: "+report.counts.evidence+"</p><p>"+esc(report.notes.join(" "))+"</p></body></html>";
   return new Response(html,{status:200,headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-store","content-disposition":"attachment; filename=social-watch-premium-report.html",...(allowed?{"access-control-allow-origin":allowed,"access-control-allow-credentials":"true","vary":"Origin"}:{})}});
  }
  return json(report,200,allowed,{"content-disposition":"attachment; filename=social-watch-premium-report.json"});
 }
 if(u.pathname==="/api/billing/checkout"&&req.method==="POST"){
  if(!user)return json({error:"unauthorized"},401,allowed);
  if(env.BILLING_ENABLED!=="true"||!env.STRIPE_SECRET_KEY||!env.STRIPE_PRICE_ID)return json({error:"billing_not_configured",message:"Checkout opening soon — finishing Stripe setup. Premium is $9.99/month with a 3-day trial once enabled."},503,allowed);
  const body:any=await req.json().catch(()=>({}));
  // Promoter referral: sanitize ?ref= code captured client-side (alphanumeric, - and _, max 32).
  const ref=String(body?.ref||"").replace(/[^A-Za-z0-9_-]/g,"").slice(0,32);
  const form=new URLSearchParams({mode:"subscription","line_items[0][price]":env.STRIPE_PRICE_ID,"line_items[0][quantity]":"1","subscription_data[trial_period_days]":"3","automatic_tax[enabled]":"true","allow_promotion_codes":"true","subscription_data[metadata][user_id]":user.id,"client_reference_id":user.id,"success_url":env.STRIPE_SUCCESS_URL||env.APP_ORIGIN+"/app?billing=success","cancel_url":env.STRIPE_CANCEL_URL||env.APP_ORIGIN+"/app?billing=cancel","customer_email":user.email});
  if(ref){form.set("metadata[ref]",ref);form.set("subscription_data[metadata][ref]",ref);}
  const res=await fetchWithTimeout("https://api.stripe.com/v1/checkout/sessions",{method:"POST",headers:{authorization:"Bearer "+env.STRIPE_SECRET_KEY,"content-type":"application/x-www-form-urlencoded"},body:form});
  const data:any=await res.json();if(!res.ok)return json({error:"checkout_unavailable",detail:data.error?.message||"Stripe rejected checkout"},502,allowed);
  return json({url:data.url},200,allowed);
 }
 if(u.pathname==="/api/billing/portal"&&req.method==="POST"){
  if(!user)return json({error:"unauthorized"},401,allowed);
  if(!env.STRIPE_SECRET_KEY)return json({error:"billing_not_configured"},503,allowed);
  const sub=await env.DB.prepare("SELECT stripe_customer_id FROM subscriptions WHERE user_id=?").bind(user.id).first<any>();if(!sub?.stripe_customer_id)return json({error:"no_billing_customer"},404,allowed);
  const form=new URLSearchParams({customer:sub.stripe_customer_id,return_url:env.APP_ORIGIN+"/app?view=billing"});
  const res=await fetchWithTimeout("https://api.stripe.com/v1/billing_portal/sessions",{method:"POST",headers:{authorization:"Bearer "+env.STRIPE_SECRET_KEY,"content-type":"application/x-www-form-urlencoded"},body:form});
  const data:any=await res.json();if(!res.ok)return json({error:"portal_unavailable"},502,allowed);return json({url:data.url},200,allowed);
 }
 if(u.pathname.startsWith("/api/"))return json({error:"not_found"},404,allowed);
 return json({error:"not_found"},404,allowed);
}
export default {async fetch(req:Request,env:Env):Promise<Response>{
 const requestId=crypto.randomUUID();
 try{
  const res=await handleRequest(req,env);
  const headers=new Headers(res.headers);headers.set("x-request-id",requestId);
  return new Response(res.body,{status:res.status,statusText:res.statusText,headers});
 }catch(e){
  // Never leak internals: log server-side with the request id, return a
  // generic 500 the client can quote back to us.
  console.error("unhandled_error",requestId,req.method,new URL(req.url).pathname,e instanceof Error?e.message:String(e));
  return json({error:"internal_error",message:"Something went wrong on our side. Please try again.",request_id:requestId},500,"",{"x-request-id":requestId});
 }
}};
