import type { NextFunction, Request, Response } from 'express';
const DEFAULT_URL='https://qolbu-core-build.base44.app/api', MAX_RESPONSE=1_048_576;
const FIELDS=new Set(['title','tagline','idea','genre','art_style','camera','device','prototype_mode','palette','play_count','blueprint']);
export function normalizeBase44BaseUrl(value:string|undefined):string {
 const raw=(value??DEFAULT_URL).trim();let u:URL;try{u=new URL(raw)}catch{throw Error('Invalid Base44 URL')}
 if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash)throw Error('Base44 URL must be HTTPS without credentials, query, or fragment');
 if(process.env.NODE_ENV==='production'&&u.hostname!=='qolbu-core-build.base44.app')throw Error('Unexpected production Base44 host');
 return raw.replace(/\/+$/,'');
}
const validId=(s:string)=>/^[A-Za-z0-9_-]{1,128}$/.test(s);
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
function validatePayload(v:unknown,create:boolean):Record<string,unknown>|null {
 if(!obj(v)||Object.keys(v).some(k=>!FIELDS.has(k)))return null;
 if(create&&(typeof v.title!=='string'||!v.title.trim()||typeof v.idea!=='string'||!v.idea.trim()))return null;
 if(v.title!==undefined&&(typeof v.title!=='string'||v.title.length>200))return null;
 if(v.idea!==undefined&&(typeof v.idea!=='string'||v.idea.length>20000))return null;
 if(v.tagline!==undefined&&(typeof v.tagline!=='string'||v.tagline.length>500))return null;
 if(v.prototype_mode!==undefined&&!['runner','shooter','collect'].includes(String(v.prototype_mode)))return null;
 if(v.palette!==undefined&&(!Array.isArray(v.palette)||v.palette.length>32||v.palette.some(x=>typeof x!=='string'||x.length>32)))return null;
 if(v.blueprint!==undefined&&JSON.stringify(v.blueprint).length>96*1024)return null;
 if(v.play_count!==undefined&&(typeof v.play_count!=='number'||!Number.isSafeInteger(v.play_count)||v.play_count<0))return null;
 return v;
}
async function boundedText(r:globalThis.Response):Promise<string>{
 const reader=r.body?.getReader();if(!reader)return '';const chunks:Uint8Array[]=[];let n=0;
 try{while(true){const x=await reader.read();if(x.done)break;n+=x.value.byteLength;if(n>MAX_RESPONSE){await reader.cancel();throw Error('response too large')}chunks.push(x.value)}}finally{reader.releaseLock()}
 const out=new Uint8Array(n);let p=0;for(const c of chunks){out.set(c,p);p+=c.length}return new TextDecoder().decode(out);
}
export async function handleBase44Gateway(req:Request,res:Response,_next:NextFunction):Promise<void>{
 const token=process.env.BASE44_PERSONAL_ACCESS_TOKEN?.trim();if(!token){res.status(503).json({error:'Base44 integration is not configured.'});return}
 let base:string;try{base=normalizeBase44BaseUrl(process.env.BASE44_API_BASE_URL)}catch{res.status(503).json({error:'Base44 configuration is invalid.'});return}
 const parts=req.path.split('/').filter(Boolean);if(parts[0]!=='projects'||parts.length>2){res.status(404).json({error:'Route not found.'});return}
 const id=parts[1];if(id&&!validId(id)){res.status(400).json({error:'Invalid project ID.'});return}
 const method=req.method.toUpperCase(),allowed=parts.length===1?['GET','POST']:['GET','PUT','DELETE'];
 if(!allowed.includes(method)){res.setHeader('Allow',allowed.join(', '));res.status(405).json({error:'Method not allowed.'});return}
 const q=new URLSearchParams();
 if(method==='GET'&&!id){const limit=Number(req.query.limit??50),skip=Number(req.query.skip??0);
  if(!Number.isInteger(limit)||limit<1||limit>100||!Number.isInteger(skip)||skip<0||skip>100000){res.status(400).json({error:'Invalid pagination.'});return}
  q.set('limit',String(limit));q.set('skip',String(skip));
  if(typeof req.query.sort_by==='string'&&/^-?(title|created_date|updated_date|play_count)$/.test(req.query.sort_by))q.set('sort_by',req.query.sort_by);
  if(typeof req.query.q==='string'){try{const p=JSON.parse(req.query.q);if(!obj(p)||Object.keys(p).length>20)throw Error();q.set('q',JSON.stringify(p))}catch{res.status(400).json({error:'Invalid JSON query filter.'});return}}
 }
 let body:string|undefined;if(method==='POST'||method==='PUT'){const p=validatePayload(req.body,method==='POST');if(!p){res.status(400).json({error:'Invalid GameProject payload.'});return}body=JSON.stringify(p)}
 const url=base+'/entities/GameProject'+(id?'/'+encodeURIComponent(id):'')+(q.size?'?'+q.toString():'');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
 try{const upstream=await fetch(url,{method,headers:{Authorization:'Bearer '+token,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body}:{}),signal:controller.signal});
  const raw=await boundedText(upstream);if(!upstream.ok){res.status(upstream.status===404?404:502).json({error:'Base44 request failed.',upstreamStatus:upstream.status});return}
  if(!raw){res.status(upstream.status).end();return}try{res.status(upstream.status).json(JSON.parse(raw))}catch{res.status(502).json({error:'Invalid Base44 response.'})}
 }catch(e){res.status(e instanceof Error&&e.name==='AbortError'?504:502).json({error:e instanceof Error&&e.name==='AbortError'?'Base44 request timed out.':'Base44 unavailable.'})}finally{clearTimeout(timer)}
}
