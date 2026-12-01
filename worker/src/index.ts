wimport { handleIntelligence } from "./intelligence";
export interface Env {
  APP_ORIGIN: string;
  DB: D1Database;
  ADMIN_EMAIL?: string;
  RESEND_API_KEY?: string;
  AUTH_FROM_EMAIL?: string;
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
  TIKTOK_SCOPES?: string;
}
const json=(data:unknown,status=200,origin="",extra:Record<string,string>={})=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer","content-security-policy":"default-src 'none'; frame-ancestors 'none'",...(origin?{"access-control-allow-origin":origin,"access-control-allow-credentials":"true","vary":"Origin"}:{}),...extra}});
const hex=(b:ArrayBuffer)=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");
const unhex=(s:string)=>{const out=new Uint8Array(s.length/2);for(let i=0;i<out.length;i++)out[i]=parseInt(s.slice(i*2,i*2+2),16);return out;};
const digest=async(s:string)=>hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)));
const cookie=(r:Request,n:string)=>r.headers.get("cookie")?.split(";").map(x=>x.trim()).find(x=>x.startsWith(n+"="))?.slice(n.length+1)||"";
const id=()=>crypto.randomUUID();
const unix=()=>Math.floor(Date.now()/1000);
const pipedreamEnv=(env:Env)=>env.PIPEDREAM_ENVIRONMENT==="production"?"production":"development";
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
async function requestCode(req:Request,env:Env,origin:string){
 if(!env.RESEND_API_KEY||!env.AUTH_FROM_EMAIL)return json({error:"email_auth_not_configured",message:"Email sign-in is not enabled until the mail provider is configured."},503,origin);
 const body=await req.json().catch(()=>({}));const email=String(body.email||"").trim().toLowerCase();
 if(!validEmail(email))return json({error:"invalid_email"},400,origin);
 const old=await env.DB.prepare("SELECT requested_at FROM auth_codes WHERE email=?").bind(email).first<any>();
 if(old&&unix()-Number(old.requested_at)<60)return json({error:"please_wait_before_requesting_another_code"},429,origin);
 const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,"0");
 await env.DB.prepare("INSERT INTO auth_codes(email,code_hash,expires_at,attempts,requested_at) VALUES(?,?,?,0,?) ON CONFLICT(email) DO UPDATE SET code_hash=excluded.code_hash,expires_at=excluded.expires_at,attempts=0,requested_at=excluded.requested_at").bind(email,await digest(email+":"+code),unix()+600,unix()).run();
 const sent=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"authorization":"Bearer "+env.RESEND_API_KEY,"content-type":"application/json"},body:JSON.stringify({from:env.AUTH_FROM_EMAIL,to:[email],subject:"Your Social Watch sign-in code",text:"Your Social Watch sign-in code is "+code+". It expires in 10 minutes. If you did not request this, you can ignore this email."})});
 if(!sent.ok){await env.DB.prepare("DELETE FROM auth_codes WHERE email=?").bind(email).run();return json({error:"email_delivery_failed"},502,origin);}
 return json({ok:true,message:"If this address can receive sign-in mail, a code is on its way."},200,origin);
}
async function verifyCode(req:Request,env:Env,origin:string,u:URL){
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
 const r=await fetch("https://api.pipedream.com/v1/oauth/token",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({grant_type:"client_credentials",client_id:env.PIPEDREAM_CLIENT_ID,client_secret:env.PIPEDREAM_CLIENT_SECRET})});
 const d:any=await r.json().catch(()=>({}));
 if(!r.ok||!d.access_token){const detail=d.error_description||d.error||d.message||"";throw new Error("Pipedream authentication failed ("+r.status+(detail?": "+detail:"")+")");}
 return String(d.access_token);
}
async function pipedreamApps(env:Env,query:string){
 const token=await pipedreamAccessToken(env);if(!token)return null;
 const url=new URL("https://api.pipedream.com/v1/connect/apps");
 url.searchParams.set("limit","24");
 if(query.trim())url.searchParams.set("q",query.trim());
 const r=await fetch(url.toString(),{headers:{"authorization":"Bearer "+token,"x-pd-environment":pipedreamEnv(env)}});
 const d:any=await r.json().catch(()=>({}));
 if(!r.ok){const detail=d.message||d.error||"";throw new Error("Could not load Pipedream apps ("+r.status+(detail?": "+detail:"")+")");}
 const items=Array.isArray(d.data)?d.data:(Array.isArray(d)?d:[]);
 return items.map((a:any)=>({id:a.id,name_slug:a.name_slug,name:a.name||a.name_slug,auth_type:a.auth_type||"",img_src:a.img_src||"",description:a.description||""}));
}
async function pipedreamConnectLink(env:Env,userId:string,appSlug:string,requestOrigin:string){
 const token=await pipedreamAccessToken(env);if(!token)return null;
 const allowedOrigins=Array.from(new Set([env.APP_ORIGIN,"https://www.socialwatch.net","https://socialwatch.net"].filter(Boolean)));
 const redirectBase=(requestOrigin===env.APP_ORIGIN||requestOrigin==="https://socialwatch.net"||requestOrigin==="https://www.socialwatch.net")?requestOrigin:env.APP_ORIGIN;
 const r=await fetch("https://api.pipedream.com/v1/connect/"+encodeURIComponent(env.PIPEDREAM_PROJECT_ID!)+"/tokens",{method:"POST",headers:{"authorization":"Bearer "+token,"content-type":"application/json","x-pd-environment":pipedreamEnv(env)},body:JSON.stringify({external_user_id:userId,app_id:appSlug,allowed_origins:allowedOrigins,success_redirect_uri:redirectBase+"/app.html?view=connections&pipedream=connected&app="+encodeURIComponent(appSlug),error_redirect_uri:redirectBase+"/app.html?view=connections&pipedream=error&app="+encodeURIComponent(appSlug),expires_in:900})});
 const d:any=await r.json().catch(()=>({}));
 if(!r.ok||!d.connect_link_url){const detail=d.message||d.error||"";throw new Error("Pipedream could not create a connection link ("+r.status+(detail?": "+detail:"")+")");}
 const linkUrl=new URL(String(d.connect_link_url));
 linkUrl.searchParams.set("app",appSlug);
 return linkUrl.toString();
}
async function pipedreamAccounts(env:Env,userId:string){
 const token=await pipedreamAccessToken(env);if(!token)return null;
 const r=await fetch("https://api.pipedream.com/v1/connect/"+encodeURIComponent(env.PIPEDREAM_PROJECT_ID!)+"/users/"+encodeURIComponent(userId)+"/accounts",{headers:{"authorization":"Bearer "+token,"x-pd-environment":pipedreamEnv(env)}});
 const d:any=await r.json().catch(()=>({}));
 if(!r.ok){const detail=d.message||d.error||"";throw new Error("Could not load connected accounts from Pipedream ("+r.status+(detail?": "+detail:"")+")");}
 return Array.isArray(d)?d:(Array.isArray(d.data)?d.data:[]);
}
async function pipedreamDeleteAccount(env:Env,userId:string,accountId:string){
 const accounts=await pipedreamAccounts(env,userId);if(!accounts)return null;
 const owns=accounts.some((a:any)=>String(a.id)===accountId);
 if(!owns)return false;
 const token=await pipedreamAccessToken(env);if(!token)return null;
 const r=await fetch("https://api.pipedream.com/v1/connect/"+encodeURIComponent(env.PIPEDREAM_PROJECT_ID!)+"/accounts/"+encodeURIComponent(accountId),{method:"DELETE",headers:{"authorization":"Bearer "+token,"x-pd-environment":pipedreamEnv(env)}});
 if(!r.ok){const d:any=await r.json().catch(()=>({}));const detail=d.message||d.error||"";throw new Error("Could not disconnect account ("+r.status+(detail?": "+detail:"")+")");}
 return true;
}

const tiktokRedirectUri=(env:Env)=>(env.APP_ORIGIN||"https://www.socialwatch.net").replace(/\/+$/,"")+"/api/connections/tiktok/callback";
function safeAppOrigin(raw:string,env:Env){
 return (raw==="https://socialwatch.net"||raw==="https://www.socialwatch.net"||raw===env.APP_ORIGIN)?raw:(env.APP_ORIGIN||"https://www.socialwatch.net");
}
async function tiktokStart(req:Request,env:Env,u:URL,user:any){
 const backOrigin=safeAppOrigin(u.origin,env);
 if(!user)return Response.redirect(backOrigin+"/app.html?view=connections&tiktok=error&reason="+encodeURIComponent("Sign in first, then connect TikTok."),302);
 if(!env.TIKTOK_CLIENT_KEY||!env.TIKTOK_CLIENT_SECRET)return Response.redirect(backOrigin+"/app.html?view=connections&tiktok=error&reason="+encodeURIComponent("TikTok keys are not saved in Cloudflare Secrets yet."),302);
 const payload=b64u(JSON.stringify({u:user.id,o:backOrigin,n:id(),exp:unix()+600}));
 const sig=await hmacHex(env.TIKTOK_CLIENT_SECRET,payload);
 const state=payload+"."+sig;
 const scopes=(env.TIKTOK_SCOPES||"user.info.basic").trim();
 const auth=new URL("https://www.tiktok.com/v2/auth/authorize/");
 auth.searchParams.set("client_key",env.TIKTOK_CLIENT_KEY);
 auth.searchParams.set("scope",scopes);
 auth.searchParams.set("response_type","code");
 auth.searchParams.set("redirect_uri",tiktokRedirectUri(env));
 auth.searchParams.set("state",state);
 return new Response(null,{status:302,headers:{location:auth.toString(),"cache-control":"no-store","set-cookie":"sw_tiktok_state="+state+"; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600"+cookieDomainAttr(u)}});
}
async function tiktokCallback(req:Request,env:Env,u:URL){
 const fallbackOrigin=env.APP_ORIGIN||"https://www.socialwatch.net";
 const clearCookie="sw_tiktok_state=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0"+cookieDomainAttr(u);
 const fail=(originBase:string,reason:string)=>new Response(null,{status:302,headers:{location:originBase+"/app.html?view=connections&tiktok=error&reason="+encodeURIComponent(reason),"cache-control":"no-store","set-cookie":clearCookie}});
 if(!env.TIKTOK_CLIENT_KEY||!env.TIKTOK_CLIENT_SECRET)return fail(fallbackOrigin,"TikTok keys are not configured in Cloudflare.");
 const errParam=u.searchParams.get("error")||u.searchParams.get("error_description");
 const code=u.searchParams.get("code")||"";
 const state=u.searchParams.get("state")||"";
 const stateCookie=cookie(req,"sw_tiktok_state");
 if(!state||!stateCookie||state!==stateCookie)return fail(fallbackOrigin,"TikTok security check expired. Please click Connect TikTok again.");
 const [payload,sig]=state.split(".");
 if(!payload||!sig)return fail(fallbackOrigin,"Invalid TikTok state.");
 const expectedSig=await hmacHex(env.TIKTOK_CLIENT_SECRET,payload);
 if(sig!==expectedSig)return fail(fallbackOrigin,"Invalid TikTok signature.");
 let parsed:any;try{parsed=JSON.parse(unb64u(payload))}catch{return fail(fallbackOrigin,"Invalid TikTok state payload.");}
 const backOrigin=safeAppOrigin(String(parsed?.o||""),env);
 if(!parsed?.u||Number(parsed?.exp||0)<unix())return fail(backOrigin,"TikTok sign-in timed out. Please try again.");
 if(errParam)return fail(backOrigin,String(errParam));
 if(!code)return fail(backOrigin,"TikTok did not return an authorization code.");
 const form=new URLSearchParams({client_key:env.TIKTOK_CLIENT_KEY,client_secret:env.TIKTOK_CLIENT_SECRET,code,grant_type:"authorization_code",redirect_uri:tiktokRedirectUri(env)});
 const tr=await fetch("https://open.tiktokapis.com/v2/oauth/token/",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:form});
 const td:any=await tr.json().catch(()=>({}));
 if(!tr.ok||!td.access_token){
  const msg=td.error_description||td.error||td.message||("TikTok token error ("+tr.status+")");
  return fail(backOrigin,String(msg));
 }
 let subject=String(td.open_id||"tiktok_user");
 try{
  const ur=await fetch("https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name",{headers:{authorization:"Bearer "+td.access_token}});
  const ud:any=await ur.json().catch(()=>({}));
  const name=ud?.data?.user?.display_name;
  if(name)subject=String(name)+(td.open_id?" ("+String(td.open_id).slice(0,8)+"…)":"");
 }catch{}
 const scopes=String(td.scope||"").split(",").map(s=>s.trim()).filter(Boolean);
 const encrypted=await encryptToken(env.TIKTOK_CLIENT_SECRET,JSON.stringify({access_token:td.access_token,refresh_token:td.refresh_token||"",open_id:td.open_id||"",expires_at:unix()+Number(td.expires_in||0)}));
 await env.DB.prepare("UPDATE social_connections SET status='revoked',token_ciphertext=NULL WHERE user_id=? AND provider='tiktok' AND status='active'").bind(String(parsed.u)).run();
 await env.DB.prepare("INSERT INTO social_connections(id,user_id,provider,provider_subject,scopes_json,token_ciphertext,status,last_sync_at) VALUES(?,?,?,?,?,?,'active',strftime('%Y-%m-%dT%H:%M:%fZ','now'))").bind(id(),String(parsed.u),"tiktok",subject,JSON.stringify(scopes),encrypted).run();
 return new Response(null,{status:302,headers:{location:backOrigin+"/app.html?view=connections&tiktok=connected","cache-control":"no-store","set-cookie":clearCookie}});
}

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
export default {async fetch(req:Request,env:E
