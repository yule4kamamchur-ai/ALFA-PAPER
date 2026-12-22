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
