import test from 'node:test';
import assert from 'node:assert/strict';
import {shouldPollLiveKline,liveKlineRetryMs,LIVE_KLINE_INTERVAL_MS} from '../live-kline-policy.js';
test('Two-second selected-chart REST fallback runs only while visible, idle, due and WS quiet',()=>{
 const due={now:20000,visible:true,loading:false,lastWs:10000,wsOpen:true,nextAt:20000};
 assert.equal(LIVE_KLINE_INTERVAL_MS,2000);
 assert.equal(shouldPollLiveKline(due),true);
 for(const x of [{visible:false},{loading:true},{lastWs:19000},{nextAt:20001}])assert.equal(shouldPollLiveKline({...due,...x}),false);
 assert.equal(shouldPollLiveKline({...due,lastWs:19999,wsOpen:false}),true);
});
test('Respect Retry-After and exponentially back off on REST failures',()=>{
 assert.equal(liveKlineRetryMs(1),15000);
 assert.equal(liveKlineRetryMs(2),30000);
 assert.equal(liveKlineRetryMs(12),120000);
 assert.equal(liveKlineRetryMs(1,'240'),240000);
 const now=Date.parse('2026-12-20T09:00:00Z');
 assert.equal(liveKlineRetryMs(1,'Sun, 20 Dec 2026 09:04:00 GMT',now),240000);
});
import {canApplyRestBar,canApplyWsBar,appliedLiveSource,WS_FRESH_MS} from '../live-kline-policy.js';
test('expired WS lease permits the same fallback that the poller requested',()=>{
 const start=20000,old={source:'WS',received:start-6000,serverTs:14000};
 assert.equal(shouldPollLiveKline({now:start,visible:true,loading:false,wsOpen:true,lastWs:old.received,nextAt:0}),true);
 assert.equal(canApplyRestBar(old,true,start),true);
 assert.equal(canApplyRestBar({...old,received:start-WS_FRESH_MS},true,start),false);
 assert.equal(canApplyRestBar({...old,received:start-WS_FRESH_MS-1},true,start),true);
});
test('newer or tied in-flight WS blocks REST; past candle from earlier request is not a live badge',()=>{
 const start=20000;
 assert.equal(canApplyRestBar({source:'WS',received:start},true,start),false);
 assert.equal(canApplyRestBar({source:'WS',received:start+1},true,start),false);
 assert.equal(canApplyRestBar({source:'WS',received:start-100},false,start),true);
});
test('after REST, reject pre-receipt and unclocked WS frames and preserve previous server watermark',()=>{
 const rest={source:'REST',received:20000,serverTs:20040};
 for(const ts of [0,undefined,19999,20000,20040])assert.equal(canApplyWsBar(rest,ts),false);
 assert.equal(canApplyWsBar(rest,20041),true);
 assert.equal(canApplyWsBar({source:'WS',received:20123,serverTs:20050},20040),false);
});
test('display source follows the newest applied current candle only, not quiet WS or network success',()=>{
 assert.equal(appliedLiveSource({lastWs:1000,lastRest:7000},7001,true),'REST');
 assert.equal(appliedLiveSource({lastWs:7002,lastRest:7000},7003,true),'WS');
 assert.equal(appliedLiveSource({lastWs:1000,lastRest:0},7000,true),null);
 assert.equal(appliedLiveSource({lastWs:1000,lastRest:7000},38000,true),null);
});

test('a delayed WS that falls inside a slow REST request cannot replace its result',()=>{
 const old={source:'REST',received:23000,serverTs:18000}; // request started at 20000
 for(const stamp of [19999,20000,20500,22999,23000])assert.equal(canApplyWsBar(old,stamp),false);
 assert.equal(canApplyWsBar(old,23001),true);
});

import {scannerClosedKlines} from '../live-kline-policy.js';
test('scanner closed bars require authentic snapshot, clock, symbol and timeframe',()=>{
  const start=1798006292753,asof=1798006303106,b={t:1798006200,o:1,h:2,l:.5,c:1.5};
  const item={symbol:'APT_USDT',analysis_fresh:true,chart_candles_1m:[b]};
  const d={project:'ALFA',mode:'PAPER',exchange:'MEXC',updated_ts:asof,scan_started_ts:start,health:{status:'OK'},instruments:[item]};
  const get=(x=item,data=d,now=asof,tf='1m')=>scannerClosedKlines(x,tf,data,now);
  assert.deepEqual(get().bars,[b]);assert.equal(get().lastClose,1798006260000);assert.equal(get().stale,false);
  assert.equal(get(item,{...d,exchange:'OTHER'}).reason,'UNKNOWN');
  assert.equal(get(item,{...d,scan_started_ts:undefined}).reason,'UNKNOWN');
  assert.equal(get({...item}).reason,'UNKNOWN');
  assert.equal(get(item,d,asof,'5m').reason,'EMPTY');
  for(const bars of [[{...b,t:b.t+60}],[b,b],[{...b,c:3}],[{...b,t:b.t+1}]]){
    const x={...item,chart_candles_1m:bars};
    assert.equal(get(x,{...d,instruments:[x]}).reason,'INVALID_CLOSED_BAR');
  }
  const gap={...item,chart_candles_1m:[{...b,t:b.t-120},b]};
  assert.deepEqual(get(gap,{...d,instruments:[gap]}).bars,[]);
  assert.equal(get(gap,{...d,instruments:[gap]}).reason,'GAP');
  assert.equal(get(item,d,asof+180001).stale,true);
  const x={...item,analysis_fresh:false};
  assert.equal(get(x,{...d,instruments:[x]}).stale,true);
});

import {chartQuoteFreshness} from '../live-kline-policy.js';
test('Quote line freshness uses source clock independently of closed candles',()=>{
 const start=1798006292000,asof=start+5000,quote=start+3000;
 const scan={project:'ALFA',mode:'PAPER',exchange:'MEXC',scan_started_ts:start,updated_ts:asof};
 assert.equal(chartQuoteFreshness('SCANNER',quote,asof,scan),'FRESH');
 assert.equal(chartQuoteFreshness('SCANNER',quote,quote+60000,scan),'FRESH');
 assert.equal(chartQuoteFreshness('SCANNER',quote,quote+60001,scan),'STALE');
 for(const stamp of [start-1,asof+1,NaN,0,undefined])assert.equal(chartQuoteFreshness('SCANNER',stamp,asof+100,scan),'UNKNOWN');
 assert.equal(chartQuoteFreshness('SCANNER',quote,asof-1,scan),'UNKNOWN');
 assert.equal(chartQuoteFreshness('SCANNER',quote,asof,{...scan,exchange:'BINANCE'}),'UNKNOWN');
 assert.equal(chartQuoteFreshness('SCANNER',quote,asof,{...scan,scan_started_ts:undefined}),'UNKNOWN');
 assert.equal(chartQuoteFreshness('WS',quote,quote+60001),'STALE');
 assert.equal(chartQuoteFreshness('WS',quote,quote-1),'UNKNOWN');
 assert.equal(chartQuoteFreshness('WS',quote,quote+60000),'FRESH');
 assert.equal(chartQuoteFreshness('REST',quote,asof),'UNKNOWN');
});

import {restFailureKind,wsRetryDelay,wsCloseKind} from '../live-kline-policy.js';
test('Transport diagnostics distinguish observable HTTP, unknown network or CORS, timeout and invalid response',()=>{
 assert.equal(restFailureKind({status:403}),'HTTP_403');
 assert.equal(restFailureKind({status:429}),'HTTP_429');
 assert.equal(restFailureKind({stage:'FETCH'}),'NETWORK_OR_CORS_UNKNOWN');
 assert.equal(restFailureKind({timedOut:true,aborted:true}),'TIMEOUT');
 assert.equal(restFailureKind({aborted:true}),'ABORTED');
 assert.equal(restFailureKind({stage:'JSON'}),'INVALID_RESPONSE');
 assert.equal(restFailureKind({stage:'PAYLOAD'}),'INVALID_RESPONSE');
 assert.equal(restFailureKind({stage:'NO_CURRENT'}),'NO_CURRENT_CANDLE');
 assert.equal(restFailureKind({stage:'LOCAL_PROCESSING'}),'LOCAL_PROCESSING_UNKNOWN');
});
test('WebSocket reconnect backoff reduces attempts and holds after explicit policy violation',()=>{
 assert.deepEqual([1,2,3,4,5,6,7].map(n=>wsRetryDelay(n,1006)),[5000,10000,20000,40000,80000,120000,120000]);
 assert.equal(wsRetryDelay(1,1008),null);
 assert.equal(wsCloseKind(1006),'ABNORMAL_UNKNOWN');assert.equal(wsCloseKind(1008),'POLICY_VIOLATION');
 assert.equal(wsCloseKind(1000),'NORMAL');assert.equal(wsCloseKind(null),'UNKNOWN');
});
