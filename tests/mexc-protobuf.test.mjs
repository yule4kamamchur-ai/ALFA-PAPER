import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {decodeMexcFrame, MEXC_PROTOBUF_WS, isCurrentCandle, validServerStamp} from '../mexc-protobuf.js';
const enc=new TextEncoder();
const cat=(...parts)=>Uint8Array.from(parts.flatMap(p=>[...p]));
function varint(n){let x=BigInt(n),out=[];while(x>=128n){out.push(Number(x&127n)|128);x>>=7n;}out.push(Number(x));return Uint8Array.from(out);}
const num=(field,n)=>cat(varint(field*8),varint(n));
const bytes=(field,data)=>cat(varint(field*8+2),varint(data.length),data);
const str=(field,s)=>bytes(field,enc.encode(s));
const NOW=1797788400000, SYMBOL='LINK_USDT', T=NOW/1000;
const kline=cat(str(1,SYMBOL),num(2,2),num(3,T),str(4,'7.8'),str(5,'7.9'),str(6,'8.0'),str(7,'7.7'),str(8,'100'),str(9,'12.5'));
const ticker=cat(str(1,SYMBOL),str(2,'7.9'),str(3,'-0.015'),num(12,NOW));
const wrap=(channel,field,payload,s=SYMBOL,ts=NOW)=>cat(str(1,s),str(2,channel),num(3,ts),bytes(field,payload));
test('official Futures Protobuf endpoint wired, binary and text control frames',()=>{
 assert.equal(MEXC_PROTOBUF_WS,'wss://contract.mexc.com/edge?Trans-Protocol=Protobuf');
 const source=fs.readFileSync(new URL('../multi_scanner.js',import.meta.url),'utf8');
 assert.match(source,/new WebSocket\(MEXC_PROTOBUF_WS\)/);
 assert.match(source,/binaryType\s*=\s*['"]arraybuffer['"]/);
 assert.match(source,/decodeMexcFrame\(ev.data\)/);
 assert.deepEqual(decodeMexcFrame('{"channel":"pong","data":1797788400000}'),{channel:'pong',data:NOW});
});
test('WsKLine exact wire fields and timestamp normalization',()=>{
 const d=decodeMexcFrame(wrap('push.kline',2101,kline).buffer);
 assert.equal(d.channel,'push.kline');assert.equal(d.symbol,SYMBOL);assert.equal(d.ts,NOW);
 assert.deepEqual(d.data,{symbol:SYMBOL,interval:'Min1',t:T,o:'7.8',c:'7.9',h:'8.0',l:'7.7',a:'100',q:'12.5'});
});
test('TickerDetail field mapping and foreign data rejection',()=>{
 const d=decodeMexcFrame(wrap('push.ticker',2017,ticker));
 assert.equal(d.data.lastPrice,'7.9');assert.equal(d.data.riseFallRate,'-0.015');assert.equal(d.ts,NOW);
 assert.equal(decodeMexcFrame(wrap('push.ticker',2017,ticker,'SUI_USDT')),null);
 assert.equal(decodeMexcFrame(wrap('push.kline',2017,ticker)),null);
 assert.equal(decodeMexcFrame(wrap('push.ticker',1001,ticker)),null);
});
test('unknown fields skipped, malformed duplicate and oversize frames rejected',()=>{
 assert.equal(decodeMexcFrame(cat(wrap('push.kline',2101,kline),num(3000,4))).channel,'push.kline');
 assert.equal(decodeMexcFrame(cat(wrap('push.kline',2101,kline),str(2,'push.ticker'))),null);
 assert.equal(decodeMexcFrame(wrap('push.kline',2101,kline).slice(0,-1)),null);
 assert.equal(decodeMexcFrame(new Uint8Array(1_048_577)),null);
 assert.equal(decodeMexcFrame(wrap('push.kline',2101,cat(kline,num(2,5)))),null);
});
test('live status cannot be refreshed by older candle or bad server clock',()=>{
 assert.equal(isCurrentCandle(T,60,NOW),true);
 assert.equal(isCurrentCandle(T-60,60,NOW),false);
 assert.equal(isCurrentCandle(T+60,60,NOW),false);
 assert.equal(validServerStamp(NOW,NOW),true);
 assert.equal(validServerStamp(NOW-31_000,NOW),false);
 assert.equal(validServerStamp(NOW+6_000,NOW),false);
});
