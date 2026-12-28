import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {positionRisk} from '../live-position-risk.js';
import {advisoryCard,renderAdvisory} from '../p1-advisory.js';
import {scannerClosedKlines,chartQuoteFreshness,appliedLiveSource} from '../live-kline-policy.js';
import {MAX_PAIRS,isPaperSymbol} from '../worker/atlas-data.js';

const T=1800000000000, NOW=T+20000;
const source=readFileSync(new URL('../multi_scanner.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../p1-advisory.css',import.meta.url),'utf8');
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const rows=step=>Array.from({length:15},(_,i)=>({t:T/1000-(15-i)*step,o:100,h:101,l:99,c:100}));
function fixture(){
  const act={symbol:'APT_USDT',phase:'OPEN',side:1,entry:100,stop:90,initial_stop:90,tick:.1,
    opened_ts:T-60000,stop_effective_ts:T-30000};
  const item={...act,status:'IN_TRADE',analysis_fresh:true,price:100,quote_valid:false,
    chart_candles_1m:rows(60),candles_5m:rows(300),
    p1:{status:'EXIT_RECOMMENDED',reason:'CONFIRMED_BREAK',asof_ms:T+2000}};
  return {item,act,data:{project:'ALFA',mode:'PAPER',exchange:'MEXC',updated_ts:T+2000,scan_started_ts:T+1000,
    main_status:'OK',health:{status:'OK',expected_interval_sec:120},instruments:[item],
    cm_slot:{active_positions:[act]},oil_slot:{active_positions:[]},metal_slot:{active_positions:[]}}};
}
function harness(){
  let now=NOW;
  class Clock extends Date {static now(){return now;}}
  const panel={dataset:{},node:{},querySelector(k){assert.equal(k,'.p1-title');return this.node;}};
  const tab={dataset:{},textContent:''};
  const button={dataset:{asset:'APT_USDT'},querySelector:k=>k==='.p1-tab'?tab:null};
  const context={MAX_PAIRS,isPaperSymbol,positionRisk,renderAdvisory,scannerClosedKlines,chartQuoteFreshness,appliedLiveSource,
    Date:Clock,window:{},document:{getElementById:id=>id==='ms-highlight'?{querySelector:k=>k==='.p1-panel'?panel:null}:null,
      querySelectorAll:()=>[button],querySelector:()=>null}};
  vm.runInNewContext(source.replace(/^import .*$/gm,'').split("  if (document.readyState === 'loading')")[0]+
    `globalThis.api={
      setData(d){latestData=d;scannerFetchError=false;selectedSymbol='APT_USDT';ws={readyState:1};},
      tick(sym,p,ts){livePrices[sym]=p;livePriceTs[sym]=ts;recordRiskTick(sym,p,ts);},
      risk(item){return livePositionRisk(item,latestData,Date.now());},
      paint(item){patchPositionRisk(item);},
      timer(){renderMeta=()=>{};renderTable=()=>{};patchPositionPnl=()=>{};renderPositionTabs=()=>{};lastDecisionStale=isSnapshotStale(latestData);refreshDecisionStatus();},
      quote(item){const a=riskPositionFor(item,latestData);return a?verifiedRiskQuote(item,a,latestData,Date.now()):null;},
      segments(sym){return riskTickSegments.get(sym);},
      series(item){return verifiedRiskSeries(item,riskPositionFor(item,latestData),latestData,Date.now());},
      feed(f,tf){klineFeed=f;selectedTf=tf;},
      clear(){riskTickSegments.clear();livePrices={};livePriceTs={};}
    };})();`,context);
  return {api:context.api,panel,tab,setNow:t=>{now=t;}};
}
function clean(x){return JSON.parse(JSON.stringify(x));}
test('live quote tiers override old structural advice on card and tab; stale/closed geometry unknown',()=>{
  const x=fixture(),h=harness();x.item.chart_candles_1m=[];x.item.candles_5m=[];h.api.setData(x.data);
  for(const [price,ts,status] of [[100,T+5000,'NORMAL'],[96,T+7000,'WEAKENING'],[93,T+9000,'HIGH_RISK'],[91,T+12000,'CRITICAL']]){
    h.api.tick('APT_USDT',price,ts);h.api.paint(x.item);
    assert.equal(h.panel.dataset.p1,status);assert.equal(h.tab.dataset.p1,status);
    assert.equal(h.panel.node.textContent,h.tab.textContent);
    assert.doesNotMatch(h.panel.node.textContent,/Рекомендовано вийти/);
  }
  h.setNow(T+43001);h.api.paint(x.item);
  assert.equal(h.panel.dataset.p1,'UNKNOWN');assert.equal(h.tab.dataset.p1,'UNKNOWN');
  h.setNow(T+200000);h.api.tick('APT_USDT',91,T+199999);h.api.paint(x.item);
  assert.equal(h.panel.dataset.p1,'UNKNOWN');
});
test('current scanner quote verified; no entry fallback, no mismatched or pre-stop quote',()=>{
  const x=fixture(),h=harness();h.api.setData(x.data);
  assert.equal(h.api.risk(x.item).status,'UNKNOWN');
  Object.assign(x.item,{quote_valid:true,price:93,quote_ts:T+1500});
  assert.equal(h.api.risk(x.item).status,'HIGH_RISK');
  x.item.quote_ts=T-1000;assert.equal(h.api.risk(x.item).status,'UNKNOWN');
  x.item.quote_valid=false;x.act.stop=95;assert.equal(h.api.risk(x.item),null);
  x.item.stop=95;x.item.stop_effective_ts=x.act.stop_effective_ts=T+10000;x.data.updated_ts=T+12000;
  h.api.tick('APT_USDT',94,T+9000);assert.equal(h.api.risk(x.item).status,'UNKNOWN');
});
test('observed current segment is actual ticker samples, causal prior closed prefix, one level',()=>{
  const x=fixture(),h=harness();h.api.setData(x.data);
  h.api.tick('APT_USDT',100,T+5000);assert.equal(h.api.risk(x.item).level,1);
  h.api.tick('APT_USDT',98.8,T+19000);
  assert.equal(h.api.risk(x.item).level,2);
  assert.equal(h.api.risk(x.item).impulseSource,'WS_OBSERVED_SEGMENT');
  const seg=clean(h.api.segments('APT_USDT').M1);
  assert.deepEqual(seg,{t:T,o:100,h:100,l:98.8,c:98.8,ts:T+19000,fromTs:T+5000,samples:2,source:'WS_OBSERVED_SEGMENT'});
  x.item.chart_candles_1m=x.item.chart_candles_1m.slice(0,-1);x.item.candles_5m=[];
  assert.equal(h.api.risk(x.item).level,1);
  h.setNow(T+60000);h.api.tick('APT_USDT',98.7,T+60000);
  assert.equal(h.api.segments('APT_USDT').M5.samples,1); // >30s gap resets run
  x.item.opened_ts=x.act.opened_ts=T+60000;x.data.updated_ts=T+60000;
  h.setNow(T+61000);h.api.tick('APT_USDT',98.6,T+61000);
  assert.equal(h.api.segments('APT_USDT').M5.samples,1); // position identity reset
  h.api.clear();assert.equal(h.api.segments('APT_USDT'),undefined);
});
test('selected actual current M1 feed may escalate only with verified source; no promotion of forming history',()=>{
  const x=fixture(),h=harness();h.api.setData(x.data);
  h.api.tick('APT_USDT',98.8,T+19000);
  const row={bar:{time:T/1000,open:100,high:100,low:98.8,close:98.8},source:'WS',received:T+18000,serverTs:T+18000};
  const feed={key:'APT_USDT:1m',symbol:'APT_USDT',step:60,lastWs:T+18000,lastRest:0,bars:new Map([[T/1000,row]])};
  h.api.feed(feed,'1m');
  assert.equal(h.api.risk(x.item).impulseSource,'WS_KLINE');
  delete row.serverTs;assert.equal(h.api.risk(x.item).impulseSource,null);
  row.serverTs=T+18000;x.item.chart_candles_1m=x.item.chart_candles_1m.slice(0,-1);
  // Even if browser map happens to contain the missing prior bar, it is not promoted.
  feed.bars.set(T/1000-60,{bar:{time:T/1000-60,open:100,high:101,low:99,close:100},source:'WS',serverTs:T+1,received:T+1});
  assert.equal(h.api.risk(x.item).impulseSource,null);
});
test('desktop/mobile title-only markup and responsive colors, no historical descriptions',()=>{
  assert.match(advisoryCard,/<strong class="p1-title"><\/strong>/);
  assert.doesNotMatch(advisoryCard,/p1-time|p1-reason|p1-note|p1-policy|автоматично/);
  for(const status of ['NORMAL','WEAKENING','HIGH_RISK','CRITICAL','UNKNOWN'])
    assert.match(css,new RegExp('data-p1="'+status+'"[^}]*color:[^}]*background:'));
  assert.match(css,/overflow-wrap:anywhere/);assert.match(css,/flex-wrap:wrap/);
  assert.match(html,/p1-advisory\.css\?v=20261228-live-risk-2/);
  assert.match(source,/riskTickSegments\.clear\(\);refreshChartNote/);
  assert.match(source,/recordRiskTick\(msg\.symbol,p,stamp\)/);
  assert.match(source,/patchPositionPnl\(item\);patchPositionRisk\(item\)/);
});

test('actual periodic status timer preserves fresh live title then ages to unknown',()=>{
  const x=fixture(),h=harness();x.item.chart_candles_1m=[];x.item.candles_5m=[];h.api.setData(x.data);
  h.api.tick('APT_USDT',93,T+19000);h.api.paint(x.item);
  assert.equal(h.panel.node.textContent,'Високий ризик SL');
  h.setNow(T+24000);h.api.timer();
  assert.equal(h.panel.node.textContent,'Високий ризик SL');
  h.setNow(T+49001);h.api.timer();
  assert.equal(h.panel.node.textContent,'Оцінка ризику недоступна');
});
test('matched short ask versus last quote changes risk tier; newer verified WS last wins',()=>{
  const x=fixture(),h=harness();
  for(const p of [x.item,x.act])Object.assign(p,{side:-1,entry:2.135,initial_stop:2.161,stop:2.161,tick:.001});
  Object.assign(x.item,{quote_valid:true,price:2.150,quote_ts:T+1500,chart_candles_1m:[],candles_5m:[]});
  h.api.setData(x.data);
  assert.equal(h.api.quote(x.item).basis,'LAST');assert.equal(h.api.risk(x.item).status,'WEAKENING');
  x.item.risk_exit_quote={price:2.152,ts:T+1500,kind:'ASK'};
  assert.equal(h.api.quote(x.item).basis,'ASK');assert.equal(h.api.risk(x.item).status,'HIGH_RISK');
  h.api.tick('APT_USDT',2.150,T+19000);
  assert.equal(h.api.quote(x.item).basis,'LAST');assert.equal(h.api.quote(x.item).source,'WS');
  assert.equal(h.api.risk(x.item).status,'WEAKENING');
  x.item.phase='CLOSED';assert.equal(h.api.risk(x.item),null);
});
