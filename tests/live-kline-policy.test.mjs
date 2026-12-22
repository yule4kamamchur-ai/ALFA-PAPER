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
