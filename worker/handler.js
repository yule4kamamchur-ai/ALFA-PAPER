import {createBtcAdmissionLedger} from "../btc-admission.js?v=20261230-entry-context-1";
import {projectAtlasData,projectAtlasEvents,isSupportedPaperSession} from "./atlas-data.js?v=20270102-capital-adjustment-1";
// Credential-free ALFA public view. Only the fixed public ALFA runtime source is read.
const COMMON = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https://api.mexc.com wss://contract.mexc.com; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};
class Bad extends Error {}
const bad = () => { throw new Bad("invalid_snapshot"); };
const plain = (v) => v && typeof v === "object" && !Array.isArray(v);
const nullable = (fn) => (v) => v === null ? null : fn(v);
const enumv = (...codes) => (v) => codes.includes(v) ? v : bad();
const num = (min = -1e14, max = 1e14) => (v) =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : bad();
const count = nullable((v) => Number.isSafeInteger(v) && v >= 0 && v <= 1e9 ? v : bad());
const code = (v) => typeof v === "string" && /^[A-Z][A-Z0-9_]{0,63}$/.test(v) ? v : bad();
const symbol = (v) => typeof v === "string" && /^[A-Z0-9]{2,18}_USDT$/.test(v) ? v : bad();
const bool = (v) => typeof v === "boolean" ? v : bad();
const date = (v) => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)) return bad();
  const ms = Date.parse(v);
  return Number.isFinite(ms) && ms >= 1577836800000 && ms < 4102444800000 && new Date(ms).toISOString() === v ? v : bad();
};
const tuple = (value, shape) => {
  const keys = Object.keys(shape);
  if (!plain(value) || Object.keys(value).length !== keys.length) return bad();
  return Object.fromEntries(keys.map((k) => {
    if (!Object.hasOwn(value, k)) return bad();
    return [k, shape[k](value[k])];
  }));
};
const array = (fn, max) => (value) => {
  if (!Array.isArray(value) || value.length > max) return bad();
  return value.map(fn);
};
const position = {
  symbol, side: enumv("LONG","SHORT"), setup: nullable(code),
  order_type: nullable(enumv("MARKET","LIMIT")),
  placed_at: nullable(date), opened_at: nullable(date),
};
const open = (v) => {
  const d = tuple(v, {...position, phase: enumv("OPEN","PENDING_LIMIT")});
  if (d.phase === "OPEN" ? !d.opened_at : (d.opened_at || !d.placed_at)) return bad();
  return d;
};
const closed = (v) => tuple(v, {...position, closed_at: date,
  close_origin: nullable(enumv("MANUAL","BOT")), reason: nullable(code), net_usdt: nullable(num()),
});
const performance = (v) => tuple(v, {
  balance_usdt: nullable(num(0)), equity_usdt: nullable(num(0)), realised_usdt: nullable(num()),
  trades: count, wins: count, win_rate_pct: nullable(num(0,100)), profit_factor: nullable(num(0)),
  weekly_closed_usdt: nullable(num()), weekly_full: nullable(bool),
});
const research = (v) => tuple(v, {
  active: count, completed: count, excluded: count, fills: (a) => tuple(a,{A:count,B:count,C:count}),
  routes: array((r) => tuple(r,{setup:code,active:count,completed:count,fills_a:count,fills_b:count,fills_c:count}),65),
});
const quarantine = (v) => tuple(v, {
  setup: code, legacy_status: nullable(enumv("ACTIVE","SHADOW_QUARANTINE","PROBATION_STRICT","PROBATION_REHABILITATED")),
  legacy_shadow_count: count, abc_status: nullable(enumv("COLLECTING","EVIDENCE_READY")), abc_primary_closed: count,
});
export function validateSnapshot(v) {
  return tuple(v, {
    schema_version: enumv(1), project: enumv("ALFA"), mode: enumv("PAPER"),
    exchange: nullable(enumv("MEXC")), state_at: date, scan_health: nullable(enumv("OK","DEGRADED","ERROR")),
    performance, entries: array(open,30), closed: array(closed,30), research: nullable(research),
    night_pause: nullable(bool), quarantine: array(quarantine,65),
  });
}
function json(status, payload, method="GET", extraHeaders={}) {
  return new Response(method === "HEAD" ? null : JSON.stringify(payload),{
    status, headers: {...COMMON,"Content-Type":"application/json; charset=utf-8",...extraHeaders},
  });
}
async function readLimited(request, limit) {
  if (!request.body) return bad();
  const announced = request.headers.get("content-length");
  if (announced !== null && (!/^\d+$/.test(announced) || Number(announced) > limit)) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8",{fatal:true});
  let size=0, text="";
  try {
    for (;;) {
      const {done,value}=await reader.read();
      if (done) break;
      size+=value.byteLength;
      if (size>limit) { await reader.cancel(); return null; }
      text+=decoder.decode(value,{stream:true});
    }
    return text+decoder.decode();
  } finally { reader.releaseLock(); }
}
// Only this published ALFA runtime file is allowed. Never accept a request,
// environment, redirect, commit-list or caller supplied URL as an upstream.
export const ALFA_PUBLIC_SOURCE =
  "https://raw.githubusercontent.com/yule4kamamchur-ai/ALFA/refs/heads/alfa-runtime/state/multi_scanner_state.json";
// GitHub Raw can otherwise reuse the same moving-branch response for five
// minutes. Use one server-controlled version per half-minute across all viewers.
export const ALFA_CDN_WINDOW_MS = 30_000;
export function alfaRuntimeUrl(now=Date.now()) {
  return `${ALFA_PUBLIC_SOURCE}?alfa_cycle=${Math.floor(now/ALFA_CDN_WINDOW_MS)}`;
}
const MAX_PUBLIC_BYTES = 4 * 1024 * 1024;
const MAX_FUTURE_SKEW = 120_000;
const dict = (v) => plain(v) ? v : {};
const items = (v) => Array.isArray(v) ? v : [];
const nval = (v,{min=-1e14,max=1e14}={}) =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : null;
const cval = (v) => Number.isSafeInteger(v) && v >= 0 && v <= 1e9 ? v : null;
const bval = (v) => typeof v === "boolean" ? v : null;
const kval = (v, pattern = /^[A-Z][A-Z0-9_]{0,63}$/) =>
  typeof v === "string" && pattern.test(v) ? v : null;
const enval = (v,...allowed) => allowed.includes(v) ? v : null;
const iso = (v) => Number.isSafeInteger(v) && v >= 1_577_836_800_000 && v < 4_102_444_800_000 ?
  new Date(v).toISOString() : null;
const direction = (v) => v === 1 ? "LONG" : v === -1 ? "SHORT" : enval(v,"LONG","SHORT");
function projectPosition(row, ended) {
  const symbol = kval(row.symbol,/^[A-Z0-9]{2,18}_USDT$/), side=direction(row.side);
  if (!symbol || !side) return null;
  const p={symbol,side,setup:kval(row.v167_route),order_type:enval(row.order_type,"MARKET","LIMIT"),
    placed_at:iso(row.placed_ts),opened_at:iso(row.opened_ts)};
  if (ended) {
    const t=iso(row.closed_ts);
    if (!t) return null;
    return {...p,closed_at:t,close_origin:enval(row.close_origin,"MANUAL","BOT"),
      reason:kval(row.reason),net_usdt:nval(row.net_usd)};
  }
  if (p.opened_at) return {...p,phase:"OPEN"};
  if (row.phase === "PENDING_LIMIT" && p.placed_at) return {...p,phase:"PENDING_LIMIT"};
  return null;
}
function projectEntries(raw) {
  const seen=new Set(), out=[];
  for (const key of ["oil_slot","cm_slot","metal_slot"]) {
    const slot=dict(raw[key]);
    for (const item of [...items(slot.active_positions),slot.active]) {
      const d=projectPosition(dict(item),false);
      if (!d) continue;
      const key=JSON.stringify([d.symbol,d.side,d.phase,d.placed_at,d.opened_at]);
      if (!seen.has(key)) {seen.add(key);out.push(d);}
      if (out.length===30) return out;
    }
  }
  return out;
}
function projectResearch(raw) {
  if (!plain(raw.routes)) return null;
  const routes=Object.entries(raw.routes)
    .filter(([k]) => kval(k))
    .sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([setup,x])=>({setup,data:dict(x)}));
  if (routes.length>65) return null;
  const sum=(vals)=>vals.every((v)=>v!==null) ? cval(vals.reduce((a,b)=>a+b,0)):null;
  const fills=(x,a) => cval(dict(x.data[a]).fills);
  return {
    active:sum(routes.map(r=>cval(r.data.active))),
    completed:sum(routes.map(r=>cval(r.data.complete))),
    excluded:sum(routes.map(r=>cval(r.data.censored))),
    fills:Object.fromEntries(["A","B","C"].map(a=>[a,sum(routes.map(r=>fills(r,a)))])),
    routes:routes.map(r=>({setup:r.setup,active:cval(r.data.active),completed:cval(r.data.complete),
      fills_a:fills(r,"A"),fills_b:fills(r,"B"),fills_c:fills(r,"C")})),
  };
}
function projectQuarantine(raw) {
  return items(raw.routes).flatMap((r) => {
    r=dict(r);
    const setup=kval(r.route);
    if (!setup) return [];
    const rehab=dict(r.v180_rehabilitation);
    return [{
      setup, legacy_status:enval(r.health,"ACTIVE","SHADOW_QUARANTINE","PROBATION_STRICT","PROBATION_REHABILITATED"),
      legacy_shadow_count:cval(r.shadow_after_n),
      abc_status:enval(rehab.state,"COLLECTING","EVIDENCE_READY"),
      abc_primary_closed:cval(rehab.primary_closed),
    }];
  }).slice(0,65);
}

const chartTfs={M1:["chart_candles_1m",60,100],M5:["candles_5m",300,100],
  M15:["candles_15m",900,100],H4:["chart_candles_4h",14400,100]};
const kyivDay=new Intl.DateTimeFormat("en-CA",{
  timeZone:"Europe/Kyiv",year:"numeric",month:"2-digit",day:"2-digit",
});
const dayms=86400_000;
const pval=(v)=>typeof v==="number" && Number.isFinite(v) && v>0 && v<=1e14?v:null;
const atMs=(v,asof)=>iso(v)&&v<=asof?v:null;
function localSerial(ms) {
  const d=Object.fromEntries(kyivDay.formatToParts(new Date(ms)).map(x=>[x.type,x.value]));
  return Date.UTC(Number(d.year),Number(d.month)-1,Number(d.day));
}
function projectCandles(values,step,n,asof) {
  const valid=new Map(), conflicting=new Set();
  for (const row of items(values).slice(-300)) {
    const {t,o,h,l,c}=dict(row);
    if (!Number.isSafeInteger(t) || !iso(t*1000) || (t+step)*1000>asof ||
        ![o,h,l,c].every(v=>pval(v)!==null) || l>Math.min(o,c) || h<Math.max(o,c)) continue;
    const bar={t,o,h,l,c}, prev=valid.get(t);
    if (prev && (prev.o!==o||prev.h!==h||prev.l!==l||prev.c!==c)) conflicting.add(t);
    valid.set(t,bar);
  }
  return [...valid.values()].filter(b=>!conflicting.has(b.t)).sort((a,b)=>a.t-b.t).slice(-n);
}
function chartPosition(x,asof) {
  const core=projectPosition(x,false);
  if (!core) return null;
  const runner=dict(x.v1713_runner_state), target=dict(runner.next_target);
  const low=pval(target.low),high=pval(target.high);
  return {side:core.side,phase:core.phase,entry:pval(x.entry),initial_stop:pval(x.initial_stop),
    stop:pval(x.stop),tp:pval(x.tp),opened_ts:atMs(x.opened_ts,asof),placed_ts:atMs(x.placed_ts,asof),
    be_trigger:pval(x.be_trigger),be_armed:bval(x.be_armed),v171_runner:bval(x.v171_runner),
    initial_target_reached:bval(runner.initial_target_reached),
    next_target:low!==null&&high!==null&&low<=high?{low,high,projected:bval(target.projected)}:null};
}
function visualPositions(raw,asof) {
  const selected=new Map();
  for (const name of ["oil_slot","cm_slot","metal_slot"]) {
    const slot=dict(raw[name]);
    for (const row of [...items(slot.active_positions),slot.active]) {
      const x=dict(row),sym=kval(x.symbol,/^[A-Z0-9]{2,18}_USDT$/);
      if (!sym) continue;
      const pos=chartPosition(x,asof);
      if (!pos || (pos.phase==="OPEN"?!pos.opened_ts:!pos.placed_ts)) continue;
      const rank=pos.placed_ts??pos.opened_ts,old=selected.get(sym);
      if (!old || rank>=old.rank) selected.set(sym,{rank,pos});
    }
  }
  return selected;
}
function projectVisual(raw,summary,core) {
  const asof=raw.updated_ts,started=atMs(summary.started_ts,asof),positions=visualPositions(raw,asof);
  const seen=new Set(), instruments=[];
  for (const item of items(raw.instruments).slice(0,35)) {
    const x=dict(item),symbol=kval(x.symbol,/^[A-Z0-9]{2,18}_USDT$/);
    if (!symbol || seen.has(symbol)) continue;
    seen.add(symbol);
    const tick=pval(x.tick), quote=atMs(x.quote_ts,asof);
    const price=x.quote_valid===true && quote!==null && asof-quote<=60_000 ? pval(x.price):null;
    instruments.push({
      symbol,tick,price,quote_ts:price===null?null:quote,quote_source:price===null?null:"MEXC_ALFA_SCANNER",
      candles:Object.fromEntries(Object.entries(chartTfs).map(([tf,[key,step,n]])=>
        [tf,projectCandles(x[key],step,n,asof)])),
      position:positions.get(symbol)?.pos??null,
    });
  }
  const hist=[];
  const rawHist=items(raw.closed_history), done=new Set();
  for (const item of rawHist.slice(0,120)) {
    const x=dict(item),p=projectPosition(x,true),closed=atMs(x.closed_ts,asof);
    if (!p||closed===null||(started!==null&&closed<started)) continue;
    const opened=atMs(x.opened_ts,closed);
    const key=JSON.stringify([p.symbol,p.side,p.setup,opened,closed]);
    if (done.has(key)) continue;
    done.add(key);
    hist.push({symbol:p.symbol,side:p.side,route:p.setup,opened_ts:opened,closed_ts:closed,
      entry:pval(x.entry),exit:pval(x.exit),net_usd:p.net_usdt,net_r:nval(x.net_r),
      close_origin:p.close_origin,reason:p.reason});
  }
  hist.sort((a,b)=>b.closed_ts-a.closed_ts);
  const history_complete=started!==null&&cval(summary.trades)===hist.length&&
    hist.length===rawHist.length&&hist.every(r=>r.net_usd!==null);
  const today=localSerial(asof), week=today-((new Date(today).getUTCDay()+6)%7)*dayms;
  function period(start) {
    const start_date_kyiv=new Date(start).toISOString().slice(0,10);
    if (!history_complete) return {complete:false,trades:null,wins:null,losses:null,flat:null,
      net_usdt:null,net_r:null,start_date_kyiv};
    const rows=hist.filter(r=>localSerial(r.closed_ts)>=start);
    const wins=rows.filter(r=>r.net_usd>0).length,losses=rows.filter(r=>r.net_usd<0).length;
    return {complete:true,trades:rows.length,wins,losses,flat:rows.length-wins-losses,
      net_usdt:nval(rows.reduce((sum,r)=>sum+r.net_usd,0)),
      net_r:rows.every(r=>r.net_r!==null)?nval(rows.reduce((sum,r)=>sum+r.net_r,0)):null,
      start_date_kyiv};
  }
  const q=dict(raw.quarantine_monitor);
  return {started_ts:started,instruments,periods:{today:period(today),two_days:period(today-dayms),week:period(week)},
    history_complete,closed_history:hist,
    quarantine:{
      summary:{updated_ts:atMs(q.updated_ts,asof),total_count:cval(q.total_count),active_count:cval(q.active_count),
        quarantined_count:cval(q.quarantined_count),probation_count:cval(q.probation_count)},
      quarantined_routes:items(q.quarantined_routes).map(x=>kval(x)).filter(Boolean).slice(0,65),
      routes:core.quarantine,
      events:items(q.events).flatMap(item=>{
        const x=dict(item),ts=atMs(x.ts,asof),route=kval(x.route),event=kval(x.event);
        return ts&&route&&event?[{ts,route,event,from_health:kval(x.from_health),to_health:kval(x.to_health)}]:[];
      }).sort((a,b)=>b.ts-a.ts).slice(0,30),
    },
  };
}

export function projectPublicRuntime(input, now=Date.now()) {
  const raw=dict(input);
  const marker=dict(raw.alfa_runtime);
  const summary=dict(raw.main_summary);
  if (marker.project!=="ALFA" || marker.mode!=="PAPER" || marker.schema!==1 ||
      summary.mode!=="PAPER_SEPARATE_ACCOUNT" || raw.main_status!=="OK" ||
      !isSupportedPaperSession(summary) || dict(raw.manual_control).mode!=="DISABLED" ||
      summary.asof_ts!==raw.updated_ts || !iso(raw.updated_ts) ||
      raw.updated_ts > now + MAX_FUTURE_SKEW) return bad();
  const sourceHealth=dict(raw.health);
  const health=enval(sourceHealth.status,"OK","DEGRADED");
  if (!health || !(cval(sourceHealth.fresh_quotes)>0) || !(cval(sourceHealth.fresh_analysis_count)>0)) return bad();
  const count=cval(summary.trades);
  const core=validateSnapshot({
    schema_version:1,project:"ALFA",mode:"PAPER",exchange:enval(raw.exchange,"MEXC"),
    state_at:iso(raw.updated_ts),scan_health:health,
    performance:{
      balance_usdt:nval(summary.balance_usdt,{min:0}),
      equity_usdt:nval(summary.equity_usdt,{min:0}),
      realised_usdt:nval(summary.realised_usdt),
      trades:count,wins:cval(summary.wins),
      win_rate_pct:count ? nval(summary.wr_pct,{min:0,max:100}):null,
      profit_factor:count ? nval(summary.pf,{min:0}):null,
      weekly_closed_usdt:nval(summary.weekly_closed_usdt),weekly_full:bval(summary.weekly_full),
    },
    entries:projectEntries(raw),
    closed:items(raw.closed_history).map(r=>projectPosition(dict(r),true))
      .filter(Boolean).sort((a,b)=>b.closed_at.localeCompare(a.closed_at)).slice(0,30),
    research:projectResearch(dict(summary.v179_setup_optimizer)),
    night_pause:bval(summary.quiet_hours_active),
    quarantine:projectQuarantine(dict(raw.quarantine_monitor)),
  });
  return {...core,visual:projectVisual(raw,summary,core)};
}
class SourceReadError extends Error {
  constructor(stage,detail=null) { super(stage); this.stage=stage; this.detail=detail; }
}
const STAGES = new Set(["fetch_error","fetch_timeout","source_status","source_redirect","source_mime",
  "body_read","body_timeout","body_too_large","invalid_snapshot"]);
const runtimeFetch=(...args)=>globalThis.fetch(...args);
const HTTP_DETAILS=new Set(['forbidden','rate_limited','http_status']);
function httpDetail(response) {
  if(response.status===429||(response.status===403&&
     (response.headers.get('x-ratelimit-remaining')==='0'||response.headers.has('retry-after'))))return 'rate_limited';
  return response.status===403?'forbidden':'http_status';
}
function stageOf(error) {
  return error instanceof SourceReadError&&STAGES.has(error.stage)?error.stage:'internal';
}
function branchOrPinReason(error) {
  return stageOf(error)==='source_status'&&HTTP_DETAILS.has(error.detail)?error.detail:stageOf(error);
}
function diagnosticHeaders({source,reason,commit,headMemo,branchReason}={}) {
  return {...(source&&{'X-Alfa-Read-Source':source}),
    ...(reason&&{'X-Alfa-Read-Reason':reason}),
    ...(source==='exact_commit'&&validSha(commit)&&{'X-Alfa-Read-Commit':commit}),
    ...(headMemo&&{'X-Alfa-Ref-Memo':headMemo}),
    ...(branchReason&&{'X-Alfa-Branch-Reason':branchReason})};
}

export async function pullPublicRuntime(fetcher=runtimeFetch, timeoutMs=8_000, project=projectPublicRuntime, commitSha=null) {
  const source=commitSha===null?alfaRuntimeUrl():alfaCommitUrl(commitSha);
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),timeoutMs);
  try {
    let response;
    try {
      response=await fetcher(source,{
        method:"GET",headers:{"Accept":"application/json, text/plain","Cache-Control":"no-cache"},
        redirect:"manual",signal:ctl.signal,
      });
    } catch {
      throw new SourceReadError(ctl.signal.aborted?"fetch_timeout":"fetch_error");
    }
    if (response.redirected || (response.status>=300 && response.status<400) ||
        (response.url && response.url!==source)) throw new SourceReadError("source_redirect");
    if (!response.ok) throw new SourceReadError("source_status",httpDetail(response));
    const mime=(response.headers.get("content-type")||"").split(";")[0].trim().toLowerCase();
    if (!["text/plain","application/json"].includes(mime)) throw new SourceReadError("source_mime");
    let raw;
    try { raw=await readLimited(response, MAX_PUBLIC_BYTES); }
    catch { throw new SourceReadError(ctl.signal.aborted?"body_timeout":"body_read"); }
    if (raw===null) throw new SourceReadError("body_too_large");
    try { return project(JSON.parse(raw)); }
    catch { throw new SourceReadError("invalid_snapshot"); }
  } finally {clearTimeout(timer);}
}
export const ALFA_REF_URL = "https://api.github.com/repos/yule4kamamchur-ai/ALFA/git/ref/heads/alfa-runtime";
const ALFA_REF = "refs/heads/alfa-runtime";
const validSha = sha=>typeof sha==="string"&&/^[0-9a-f]{40}$/.test(sha);
function alfaCommitUrl(sha) {
  if(!validSha(sha)) throw new SourceReadError("invalid_snapshot");
  return ALFA_PUBLIC_SOURCE.replace("/refs/heads/alfa-runtime/","/"+sha+"/");
}
function refReader(fetcher) {
  let last=null, cacheUntil=0;
  return ()=>{
    if(last&&Date.now()<cacheUntil)return {result:last,headMemo:'hit'};
    cacheUntil=Date.now()+90_000;
    last=(async()=>{
      const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),1800);
      try {
        const r=await fetcher(ALFA_REF_URL,{method:"GET",redirect:"manual",signal:ctl.signal,headers:{
          "Accept":"application/vnd.github+json","Cache-Control":"no-cache","User-Agent":"ALFA-PAPER-dashboard"
        }});
        if(!r.ok)return {reason:'ref_'+httpDetail(r)};
        if(r.redirected||(r.url&&r.url!==ALFA_REF_URL))return {reason:'ref_redirect'};
        if(!r.headers.get("content-type")?.toLowerCase().includes("json"))return {reason:'ref_mime'};
        const parsed=JSON.parse(await readLimited(r,16_384));
        return parsed?.ref===ALFA_REF&&parsed?.object?.type==="commit"&&validSha(parsed.object.sha)
          ?{sha:parsed.object.sha}:{reason:'ref_invalid'};
      } catch {return {reason:ctl.signal.aborted?'ref_timeout':'ref_unavailable'};}
      finally {clearTimeout(timer);}
    })();
    return {result:last,headMemo:'miss'};
  };
}
const verifiedTime = data=>data ? (data.updated_ts ?? Date.parse(data.state_at)) : 0;
export function createHandler(assets,{fetcher=runtimeFetch}={}) {
  const btcLedger=createBtcAdmissionLedger();
  const readHead=refReader(fetcher);
  async function newest(project) {
    let primary, error;
    try { primary=await pullPublicRuntime(fetcher,3500,project); } catch(e) {error=e;}
    if(primary && Date.now()-verifiedTime(primary)<=135_000)
      return {data:primary,source:'branch_unpinned',reason:'branch_fresh'};
    const branchReason=primary?'stale':branchOrPinReason(error);
    const {result,headMemo}=readHead();
    const head=await result;
    let reason=head.reason;
    if(head.sha) {
      try {
        const pinned=await pullPublicRuntime(fetcher,2400,project,head.sha);
        if(verifiedTime(pinned)>verifiedTime(primary))
          return {data:pinned,source:'exact_commit',reason:primary?'pin_newer':'pin_after_branch_error',
                  commit:head.sha,headMemo,branchReason};
        reason='pin_same_or_older';
      } catch(e) {reason='pin_'+branchOrPinReason(e);}
    }
    if(primary)return {data:primary,source:'retained',reason,headMemo,branchReason};
    return {error,reason,headMemo,branchReason};
  }
  const types={"/":"text/html; charset=utf-8","/index.html":"text/html; charset=utf-8",
    "/styles.css":"text/css; charset=utf-8","/app.js":"text/javascript; charset=utf-8",
    "/live_terminal.css":"text/css; charset=utf-8","/multi_scanner.js":"text/javascript; charset=utf-8",
    "/chart-lib.js":"text/javascript; charset=utf-8","/chart-license.txt":"text/plain; charset=utf-8",
    "/chart-notice.txt":"text/plain; charset=utf-8"};
  return {async fetch(request) {
    const {pathname}=new URL(request.url);
    const method=request.method;
    if (Object.hasOwn(types,pathname)) {
      if (!["GET","HEAD"].includes(method)) return json(405,{error:"method_not_allowed"},method);
      return new Response(method==="HEAD"?null:assets[pathname],{status:200,headers:{...COMMON,"Content-Type":types[pathname]}});
    }
    if (!["/public_state.json","/multi_scanner_state.json","/multi_scanner_events.json"].includes(pathname)) return json(404,{error:"not_found"},method);
    if (!["GET","HEAD"].includes(method)) return json(405,{error:"method_not_allowed"},method);
    try {
      const original=pathname!=="/public_state.json";
      const selection=await newest(original
        ? (raw)=>projectAtlasData(raw,projectPublicRuntime(raw),btcLedger) : projectPublicRuntime);
      const {data}=selection;
      if(!data){
        console.warn("ALFA_UPSTREAM",stageOf(selection.error));
        return json(503,{error:"no_verified_alfa_snapshot"},method,diagnosticHeaders(selection));
      }
      const ageSeconds=Math.max(0,Math.floor((Date.now()-(original?data.updated_ts:Date.parse(data.state_at)))/1000));
      const payload=pathname==="/multi_scanner_events.json"?projectAtlasEvents(data):data;
      return json(200,payload,method,{"X-Alfa-Data-Source":"public-alfa-runtime","X-Alfa-Snapshot-Age-Seconds":String(ageSeconds),"X-Alfa-Reader":"commit-fallback",...diagnosticHeaders(selection)});
    } catch (err) {
      const stage=stageOf(err);
      console.warn("ALFA_UPSTREAM",stage);
      return json(503,{error:"no_verified_alfa_snapshot"},method,diagnosticHeaders({reason:stage}));
    }
  }};
}
