import test from "node:test";
import assert from "node:assert/strict";
import { createPagesReader, ALFA_CONTENTS_API, ALFA_RAW_ALTERNATE, ALFA_PAGES_FEED } from "../pages-reader.js";
import { ALFA_PUBLIC_SOURCE } from "../worker/handler.js";
const now=Date.now();
const filled={symbol:"LINK_USDT",side:-1,phase:"OPEN",opened_ts:now-30_000,entry:7.837,stop:7.938,tp:7.619,
  pnl_usd:-1.1,pnl_net_usd:-1.2,status:"IN_TRADE",order_type:"LIMIT",api_key:"must_not_expose",trade_id:"private_sid"};
const state={
  alfa_runtime:{project:"ALFA",mode:"PAPER",schema:1},updated_ts:now,last_attempt_ts:now,
  main_profile:"V168_PROFIT_5_7",main_status:"OK",exchange:"MEXC",
  health:{status:"OK",fresh_analysis_count:1,fresh_quotes:1,expected_interval_sec:120},
  main_summary:{mode:"PAPER_SEPARATE_ACCOUNT",asof_ts:now,started_ts:now-86_400_000,initial_deposit:100, balance_usdt:100,
    equity_usdt:98.8,trades:0,wins:0,realised_usdt:0},
  manual_control:{mode:"DISABLED",secret:"must_not_expose"},
  instruments:[{symbol:"LINK_USDT",label:"Chainlink",phase:"OPEN",status:"IN_TRADE",side:-1,price:7.855,quote_valid:true,
    quote_ts:now-1000,tick:.001,entry:7.837,stop:7.938,tp:7.619,relative_alpha:{available:true,label:"LEADER",absolute_label:"NEUTRAL",cross_rank:2,corr_btc:.55,beta:.8,secret:"must_not_expose"},mexc_url:"javascript:alert(1)"}],
  cm_slot:{active_positions:[filled],active:filled},
  closed_history:[],raw_memory:"must_not_expose",
};

test("GitHub Pages reader preserves and sanitizes the live schema; uses only public credential-free GET", async()=>{
  let calls=0;const read=createPagesReader(async (url,opts)=>{
    calls++;assert.equal(new URL(url).origin,"https://raw.githubusercontent.com");
    assert.equal(url.split("?")[0],ALFA_PUBLIC_SOURCE);assert.equal(opts.method,"GET");
    assert.equal(opts.credentials,"omit");assert.equal(opts.mode,"cors");
    assert.equal(opts.redirect,"error");assert.deepEqual([...opts.headers.keys()],["accept"]);
    return new Response(JSON.stringify(state),{headers:{"Content-Type":"text/plain"}});
  },()=>now,{feedEnabled:false});
  const res=await read("./multi_scanner_state.json?t=123");assert.equal(res.status,200);
  const body=await res.text();const data=JSON.parse(body);assert.equal(data.updated_ts,state.updated_ts);
  assert.equal(data.cm_slot.active_positions[0].stop,7.938);
  assert.deepEqual(data.instruments[0].relative_alpha,{label:"LEADER",absolute_label:"NEUTRAL",cross_rank:2,corr_btc:.55,beta:.8,available:true});
  assert.doesNotMatch(body,/must_not_expose|private_sid|raw_memory/);
  const events=await (await read("./multi_scanner_events.json")).json();assert.equal(events.revision,data.updated_ts);
  assert.equal((await read("https://evil.invalid/multi_scanner_state.json")).status,405);
  assert.equal((await read("./multi_scanner_state.json",{method:"POST"})).status,405);
  assert.equal(calls,1); // full state and event index share a single verified generation
});
test("GitHub Pages reader does not display BZU or unhealthy state as ALFA",async()=>{
 const read=createPagesReader(async()=>new Response(JSON.stringify({...state,alfa_runtime:{...state.alfa_runtime,project:"BZU"}}),{headers:{"Content-Type":"text/plain"}}),()=>now,{feedEnabled:false});
 const res=await read("./multi_scanner_state.json");assert.equal(res.status,503);
 assert.deepEqual(await res.json(),{error:"no_verified_alfa_snapshot"});
});

function snapshotAt(ts) {
  const d=structuredClone(state);d.updated_ts=d.last_attempt_ts=d.main_summary.asof_ts=ts;
  d.main_summary.started_ts=ts-86_400_000;d.instruments[0].quote_ts=ts-1000;
  d.cm_slot.active_positions[0].opened_ts=ts-30_000;d.cm_slot.active.opened_ts=ts-30_000;
  return d;
}
const asJSON=(s,headers={})=>new Response(JSON.stringify(s),{headers:{'Content-Type':'application/json',...headers}});
test('Old branch cache cannot override newer API or alternate generation; API attempts are throttled and full/event share',async()=>{
  let clock=now,calls=[];const read=createPagesReader(async(url,opts)=>{
    const base=url.split('?')[0];calls.push(base);
    assert.equal(opts.credentials,'omit');assert.equal(opts.method,'GET');
    assert.equal(opts.redirect,'error');assert.equal(opts.headers.has('Authorization'),false);
    if(base===ALFA_CONTENTS_API){assert.equal(new URL(url).searchParams.get('ref'),'alfa-runtime');assert.equal(opts.headers.get('Accept'),'application/vnd.github.raw+json');return asJSON(snapshotAt(now-5000));}
    if(base===ALFA_RAW_ALTERNATE)return asJSON(snapshotAt(now-125000));
    assert.equal(base,ALFA_PUBLIC_SOURCE);return asJSON(snapshotAt(now-240000));
  },()=>clock,{feedEnabled:false});
  const f=await read('./multi_scanner_state.json');assert.equal(f.headers.get('X-Alfa-Read-Source'),'github_contents_api');assert.equal((await f.json()).updated_ts,now-5000);
  const e=await (await read('./multi_scanner_events.json')).json();assert.equal(e.revision,now-5000);assert.equal(calls.length,3);
  const core=await (await read('./public_state.json')).json();assert.equal(Date.parse(core.state_at),now-5000);assert.equal(calls.length,3);
  clock=now+15000;const old=await read('./multi_scanner_state.json');assert.equal((await old.json()).updated_ts,now-5000);assert.equal(calls.filter(x=>x===ALFA_CONTENTS_API).length,1);
});
test('Rate limits are respected: Retry-After prevents new API attempts; Raw fallback remains usable',async()=>{
  let clock=now,apiCalls=0;const read=createPagesReader(async(url)=>{
    const base=url.split('?')[0];
    if(base===ALFA_CONTENTS_API){apiCalls++;return new Response('',{status:429,headers:{'Retry-After':'240','x-ratelimit-remaining':'0','x-ratelimit-reset':String(Math.floor((now+240000)/1000))}});}
    if(base===ALFA_RAW_ALTERNATE)return asJSON(snapshotAt(clock-115000));
    return asJSON(snapshotAt(clock-300000));
  },()=>clock,{feedEnabled:false});
  const first=await read('./multi_scanner_state.json');assert.equal(first.headers.get('X-Alfa-Read-Source'),'raw_alternate');assert.equal(apiCalls,1);
  clock=now+120000;assert.equal((await (await read('./multi_scanner_state.json')).json()).updated_ts,clock-115000);assert.equal(apiCalls,1);
  clock=now+250000;await read('./multi_scanner_state.json');assert.equal(apiCalls,2);
});
test('A healthy primary needs no API; errors never fabricate a newer state or expose raw error fragments',async()=>{
  let clock=now,failed=false;const seen=[];const read=createPagesReader(async url=>{
    seen.push(url.split('?')[0]);if(failed)return new Response('broken Ж secret-marker',{headers:{'Content-Type':'application/json'}});
    return asJSON(snapshotAt(now-1000));
  },()=>clock,{feedEnabled:false});
  const first=await read('./multi_scanner_state.json');assert.equal(first.headers.get('X-Alfa-Read-Source'),'raw_primary');assert.deepEqual(seen,[ALFA_PUBLIC_SOURCE]);
  clock=now+150000;failed=true;const next=await read('./multi_scanner_state.json');assert.equal((await next.json()).updated_ts,now-1000);assert.doesNotMatch(next.headers.get('X-Alfa-Read-Reason'),/secret-marker/);
});


const manifest=revision=>({project:'ALFA',mode:'PAPER',schema:1,revision,updated_ts:revision,snapshot:'snapshots/'+revision+'.json'});
test('Pages revision probe delivers a new ALFA generation without waiting for Raw; deduplicates full snapshots',async()=>{
  let clock=now,rev=now-2000;const calls=[];
  const read=createPagesReader(async(url,opts)=>{
    const base=url.split('?')[0];calls.push(base);
    assert.equal(opts.credentials,'omit');assert.equal(opts.method,'GET');
    if(base===ALFA_PAGES_FEED+'latest.json')return asJSON(manifest(rev));
    if(base===ALFA_PAGES_FEED+'snapshots/'+rev+'.json')return asJSON(snapshotAt(rev));
    if(base===ALFA_PUBLIC_SOURCE)return asJSON(snapshotAt(now-10000));
    throw Error('unexpected channel');
  },()=>clock);
  let a=await read('./multi_scanner_state.json');assert.equal(a.headers.get('X-Alfa-Read-Source'),'pages_feed');assert.equal((await a.json()).updated_ts,rev);
  assert.equal((await (await read('./multi_scanner_events.json')).json()).revision,rev);
  clock+=3000;await read('./multi_scanner_events.json');
  assert.equal(calls.filter(x=>x.includes('/snapshots/')).length,1);
  rev=clock;clock+=3000;
  assert.equal((await (await read('./multi_scanner_events.json')).json()).revision,rev);
  assert.equal((await (await read('./multi_scanner_state.json')).json()).updated_ts,rev);
  assert.equal(calls.filter(x=>x.includes('/snapshots/')).length,2);
  assert.equal(calls.filter(x=>x===ALFA_PUBLIC_SOURCE).length,1);
});
test('Manifest cannot redirect to an arbitrary path or impersonate ALFA; mismatched revision is ignored',async()=>{
  for(const meta of [{...manifest(now-1000),snapshot:'https://evil.invalid/'},{...manifest(now-1000),project:'BZU'},manifest(now-1000)]){
    const calls=[];const read=createPagesReader(async url=>{
      const base=url.split('?')[0];calls.push(base);
      if(base===ALFA_PAGES_FEED+'latest.json')return asJSON(meta);
      if(base===ALFA_PUBLIC_SOURCE)return asJSON(snapshotAt(now-10000));
      if(base===ALFA_PAGES_FEED+'snapshots/'+(now-1000)+'.json')return asJSON(snapshotAt(now-3000));
      throw Error('unexpected URL');
    },()=>now);
    const a=await read('./multi_scanner_state.json');assert.equal((await a.json()).updated_ts,now-10000);
    assert.ok(!calls.some(x=>x.includes('evil.invalid')));
    if(meta.project==='BZU'||meta.snapshot.startsWith('https'))assert.ok(!calls.some(x=>x.includes('/snapshots/')));
  }
});
