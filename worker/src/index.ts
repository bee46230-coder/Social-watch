
import { handleIntelligence } from "./intelligence";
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
const unhex=(s:string)=>{const
