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
