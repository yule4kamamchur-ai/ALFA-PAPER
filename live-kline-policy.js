export const LIVE_KLINE_INTERVAL_MS=2000;
export const WS_FRESH_MS=5000;
export function shouldPollLiveKline({now,visible,loading,lastWs=0,wsOpen=false,nextAt=0}){
  return Boolean(visible&&!loading&&now>=nextAt&&(!wsOpen||!lastWs||now-lastWs>WS_FRESH_MS));
}
export function liveKlineRetryMs(failures,retryAfter='',now=Date.now()){
  const numeric=Number(retryAfter), date=Date.parse(retryAfter);
  const retry=retryAfter?(Number.isFinite(numeric)?Math.max(0,numeric*1000):Number.isFinite(date)?Math.max(0,date-now):0):0;
  return Math.max(retry,Math.min(120000,15000*2**Math.max(0,Math.min(3,failures-1))));
}

// A poll made because a WS lease expired must be permitted to update the bar.
// A WS value that arrived while this request was outstanding still wins.
export function canApplyRestBar(old, current, requestStart){
  return !old || !(old.received>=requestStart ||
    (current && old.source==='WS' && requestStart-old.received<=WS_FRESH_MS));
}

// REST does not publish a per-candle exchange update clock. Preserve the last
// known WS watermark; do not replace a REST snapshot with a delayed older WS
// message (or an untimestamped message with no usable order).
export function canApplyWsBar(old, stamp){
  if(!old)return true;
  if(old.source==='REST')return Number.isFinite(stamp)&&stamp>0&&stamp>old.received&&(!old.serverTs||stamp>old.serverTs);
  return !old.serverTs || (Number.isFinite(stamp)&&stamp>=old.serverTs);
}

// Return the source of the freshest applied CURRENT candle, not merely an HTTP
// response or socket subscription. A 30-second REST badge is not a 2s SLA.
export function appliedLiveSource(feed, now, wsOpen){
  const w=feed.lastWs||0, r=feed.lastRest||0;
  if(wsOpen&&w>0&&now>=w&&now-w<=WS_FRESH_MS&&w>=r)return 'WS';
  if(r>0&&now>=r&&now-r<=30000&&r>=w)return 'REST';
  return null;
}

const SCAN_TF = Object.freeze({'1m':['chart_candles_1m',60],'5m':['candles_5m',300],'15m':['candles_15m',900],'4h':['chart_candles_4h',14400]});
export function scannerClosedKlines(item,tf,data,now=Date.now()){
  const [field,step]=SCAN_TF[tf]||[];
  const asof=data?.updated_ts,start=data?.scan_started_ts;
  const unknown={bars:[],lastClose:null,asof:null,stale:true,reason:'UNKNOWN'};
  if(!step||!item||!item.symbol||data?.project!=='ALFA'||data.mode!=='PAPER'||data.exchange!=='MEXC'||
     !Number.isSafeInteger(asof)||!Number.isSafeInteger(start)||start<=0||asof<start||!Number.isFinite(now)||now<asof||
     !Array.isArray(data.instruments)||!data.instruments.includes(item))return unknown;
  const source=item[field];
  if(!Array.isArray(source)||!source.length)return {...unknown,asof,reason:'EMPTY'};
  let previous=0;
  for(const b of source){
    if(!b||!Number.isSafeInteger(b.t)||b.t<=previous||b.t%step!==0||(b.t+step)*1000>start||
       ![b.o,b.h,b.l,b.c].every(v=>typeof v==='number'&&Number.isFinite(v)&&v>0)||
       b.l>Math.min(b.o,b.c)||b.h<Math.max(b.o,b.c))return {...unknown,asof,reason:'INVALID_CLOSED_BAR'};
    if(previous&&b.t-previous!==step)return {...unknown,asof,reason:'GAP'};
    previous=b.t;
  }
  const lastClose=(previous+step)*1000;
  const stale=now-asof>180000 || lastClose<Math.floor(start/1000/step)*step*1000 || now-lastClose>(step*1000+180000) ||
    !['OK','DEGRADED'].includes(data.health?.status)||item.analysis_fresh!==true;
  return {bars:source,lastClose,asof,stale,reason:stale?'STALE':'VERIFIED'};
}

// Quote age is independent of closed-candle/snapshot freshness.
export function chartQuoteFreshness(source,stamp,now,snapshot){
  if(!Number.isSafeInteger(stamp)||stamp<=0||!Number.isSafeInteger(now)||stamp>now)return 'UNKNOWN';
  if(source==='SCANNER'){
    const start=snapshot?.scan_started_ts,asof=snapshot?.updated_ts;
    if(snapshot?.project!=='ALFA'||snapshot?.mode!=='PAPER'||snapshot?.exchange!=='MEXC'||
       !Number.isSafeInteger(start)||!Number.isSafeInteger(asof)||start<=0||asof<start||
       stamp<start||stamp>asof||asof>now)return 'UNKNOWN';
  }else if(source!=='WS')return 'UNKNOWN';
  return now-stamp>60000?'STALE':'FRESH';
}

// Diagnostics are observations only. A browser fetch rejection with no HTTP
// response cannot distinguish CORS from network/provider denial.
export function restFailureKind({status=null,timedOut=false,aborted=false,stage='FETCH'}={}){
  if(Number.isInteger(status)&&status>=400&&status<=599)return 'HTTP_'+status;
  if(timedOut)return 'TIMEOUT';
  if(aborted)return 'ABORTED';
  if(stage==='JSON'||stage==='PAYLOAD')return 'INVALID_RESPONSE';
  if(stage==='NO_CURRENT')return 'NO_CURRENT_CANDLE';
  if(stage==='LOCAL_PROCESSING')return 'LOCAL_PROCESSING_UNKNOWN';
  return 'NETWORK_OR_CORS_UNKNOWN';
}
// Do not repeatedly retry a policy violation. Other closures back off.
export function wsRetryDelay(failures,closeCode){
  if(closeCode===1008)return null;
  const n=Number.isSafeInteger(failures)&&failures>0?failures:1;
  return Math.min(120000,5000*2**Math.min(5,n-1));
}
export function wsCloseKind(code){
  if(!Number.isSafeInteger(code)||code<1000||code>4999)return 'UNKNOWN';
  if(code===1008)return 'POLICY_VIOLATION';
  if(code===1006)return 'ABNORMAL_UNKNOWN';
  if(code===1000)return 'NORMAL';
  return 'CLOSED';
}
