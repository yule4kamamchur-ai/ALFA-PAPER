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
