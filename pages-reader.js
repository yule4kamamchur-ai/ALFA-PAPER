import { ALFA_PUBLIC_SOURCE, projectPublicRuntime } from './worker/handler.js';
import { projectAtlasData, projectAtlasEvents } from './worker/atlas-data.js';

// These are fixed, public READ paths for the same ALFA runtime branch. The
// alternate Raw spelling has a different delivery/cache path. The documented
// Contents API is a last resort, not a second trading source.
export const ALFA_RAW_ALTERNATE = ALFA_PUBLIC_SOURCE.replace('/refs/heads/alfa-runtime/', '/alfa-runtime/');
export const ALFA_CONTENTS_API = 'https://api.github.com/repos/yule4kamamchur-ai/ALFA/contents/state/multi_scanner_state.json';
const MAX_BYTES = 4 * 1024 * 1024;
const PROBE_AGE_MS = 110_000;
const API_AGE_MS = 130_000;
const POLL_SHARE_MS = 8_000;
const API_INTERVAL_MS = 75_000; // <= 48 calls/hour per open reader, before other rate limits.
const ENDPOINTS = new Set(['/public_state.json','/multi_scanner_state.json','/multi_scanner_events.json']);
const json = (payload, status=200, headers={}) => new Response(JSON.stringify(payload),{
  status, headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...headers},
});

async function readLimited(response) {
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > MAX_BYTES || !response.body) throw Error('invalid_body_size');
  const rdr = response.body.getReader(), decoder = new TextDecoder('utf-8',{fatal:true});
  let bytes=0, value='';
  try {
    for (;;) {
      const part=await rdr.read();
      if(part.done) break;
      bytes += part.value.byteLength;
      if(bytes>MAX_BYTES){await rdr.cancel(); throw Error('invalid_body_size');}
      value += decoder.decode(part.value,{stream:true});
    }
    value += decoder.decode();
    return JSON.parse(value);
  } finally {rdr.releaseLock();}
}

export function createPagesReader(fetcher=(...args)=>fetch(...args), clock=()=>Date.now()) {
  let best=null, inFlight=null, pollFinished=-Infinity;
  let apiNext=0, apiDeniedCount=0, diagnostics=[];
  function apiBackoff(response, at) {
    const retry = Number(response.headers.get('retry-after') || 0)*1000;
    const reset = Number(response.headers.get('x-ratelimit-reset') || 0)*1000;
    if([403,429].includes(response.status)){
      apiDeniedCount++;
      apiNext=Math.max(apiNext, at+Math.min(900_000,API_INTERVAL_MS*2**Math.min(apiDeniedCount-1,4)),
        Number.isFinite(retry)?at+retry:0,Number.isFinite(reset)?reset+1000:0);
    } else if(response.ok){
      apiDeniedCount=0;
      if(response.headers.get('x-ratelimit-remaining')==='0' && reset>at)apiNext=Math.max(apiNext,reset+1000);
    }
  }
  async function readSource(base, label, now, api=false) {
    const url=`${base}?${api?'ref=alfa-runtime&':''}alfa_cycle=${Math.floor(now/(api?60_000:15_000))}`;
    const ctl=new AbortController(), timer=setTimeout(()=>ctl.abort(),api?4200:3000);
    try {
      const response=await fetcher(url,{
        method:'GET', headers:new Headers({Accept:api?'application/vnd.github.raw+json':'application/json, text/plain'}),
        signal:ctl.signal, redirect:'error',cache:'no-store',credentials:'omit',mode:'cors',referrerPolicy:'no-referrer',
      });
      if(api) apiBackoff(response,clock());
      if(response.redirected||(response.url&&response.url!==url))throw Error('unexpected_redirect');
      if(!response.ok)throw Error('HTTP_'+response.status);
      const mime=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
      if(!['text/plain','application/json','application/vnd.github.raw+json','application/octet-stream'].includes(mime))throw Error('invalid_mime');
      let raw=await readLimited(response);
      // Some Contents responses are JSON file envelopes despite requesting raw.
      // Decode only the fixed file, and never follow an envelope URL.
      if(api&&raw?.type==='file'&&raw?.path==='state/multi_scanner_state.json'&&raw?.encoding==='base64'&&typeof raw.content==='string'&&Number.isSafeInteger(raw.size)&&raw.size>0&&raw.size<=MAX_BYTES){
        const encoded=raw.content.replace(/\s/g,'');
        if(encoded.length>Math.ceil(MAX_BYTES/3)*4||!/^[A-Za-z0-9+/]*={0,2}$/.test(encoded))throw Error('invalid_body_size');
        const decoded=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
        if(decoded.length!==raw.size)throw Error('invalid_body_size');
        raw=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(decoded));
      }
      // Apply existing closed/healthy ALFA PAPER schema and allowlist. Never
      // expose the raw state, accept BZU, fabricate new timestamps, or regress.
      const core=projectPublicRuntime(raw,clock());
      const atlas=projectAtlasData(raw,core);
      return {core,atlas,source:label,at:atlas.updated_ts};
    } catch (e) { diagnostics.push(`${label}:${ctl.signal.aborted?'timeout':(/^(HTTP_\d{3}|unexpected_redirect|invalid_body_size|invalid_mime)$/.test(String(e?.message))?e.message:'invalid_or_unavailable')}`);return null; }
    finally {clearTimeout(timer);}
  }
  function adopt(candidate) {if(candidate&&(!best||candidate.at>best.at))best=candidate;}
  async function refresh() {
    const now=clock(); diagnostics=[];
    adopt(await readSource(ALFA_PUBLIC_SOURCE,'raw_primary',now));
    if(!best||clock()-best.at>=PROBE_AGE_MS){
      // Try both independent public delivery methods concurrently. Every API
      // attempt is throttled, including failures; honor GitHub's limit headers.
      const extra=[readSource(ALFA_RAW_ALTERNATE,'raw_alternate',clock())];
      if(!best||clock()-best.at>=API_AGE_MS){
        if(clock()>=apiNext){apiNext=clock()+API_INTERVAL_MS;extra.push(readSource(ALFA_CONTENTS_API,'github_contents_api',clock(),true));}
        else diagnostics.push('github_contents_api:backoff');
      }
      (await Promise.all(extra)).forEach(adopt);
    }
    return best;
  }
  function current() {
    if(inFlight)return inFlight;
    if(clock()-pollFinished<POLL_SHARE_MS)return Promise.resolve(best);
    inFlight=refresh().finally(()=>{pollFinished=clock();inFlight=null;});
    return inFlight;
  }
  return async function readPageData(path,options={}) {
    let parsed;
    try {parsed=new URL(path,'https://alfa-pages.invalid/');} catch {return new Response(null,{status:405});}
    if(parsed.origin!=='https://alfa-pages.invalid'||!ENDPOINTS.has(parsed.pathname)||(options.method&&options.method!=='GET'))return new Response(null,{status:405});
    options.signal?.throwIfAborted();
    const entry=await current();
    options.signal?.throwIfAborted();
    if(!entry)return json({error:'no_verified_alfa_snapshot'},503,{'X-Alfa-Read-Reason':diagnostics.join(';')});
    const payload=parsed.pathname==='/public_state.json'?entry.core:parsed.pathname==='/multi_scanner_events.json'?projectAtlasEvents(entry.atlas):entry.atlas;
    return json(payload,200,{'X-Alfa-Data-Source':'public-alfa-runtime','X-Alfa-Read-Source':entry.source,
      'X-Alfa-Read-Reason':diagnostics.join(';'),'X-Alfa-Snapshot-Age-Seconds':String(Math.max(0,Math.floor((clock()-entry.at)/1000)))});
  };
}
export const readPageData=createPagesReader();
