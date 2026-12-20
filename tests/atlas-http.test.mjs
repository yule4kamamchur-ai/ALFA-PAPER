import test from "node:test";
import assert from "node:assert/strict";
import {ALFA_PUBLIC_SOURCE,createHandler} from "../worker/handler.js";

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
    quote_ts:now-1000,tick:.001,entry:7.837,stop:7.938,tp:7.619,mexc_url:"javascript:alert(1)"}],
  cm_slot:{active_positions:[filled],active:filled},
  closed_history:[],raw_memory:"must_not_expose",
};
const address="https://alfa.example";
const make=(f=state)=>createHandler({}, {fetcher:async (url,req)=>{
  assert.equal(url.split("?")[0],ALFA_PUBLIC_SOURCE); assert.match(new URL(url).search,/^\?alfa_cycle=\d+$/); assert.equal(req.method,"GET");
  return new Response(JSON.stringify(f), {headers:{"Content-Type":"text/plain"}});
}});
test("Atlas dashboard state and event index reflect the same ALFA PAPER revision without private keys",async()=>{
  const h=make();
  const res=await h.fetch(new Request(address+"/multi_scanner_state.json?t=123"));
  assert.equal(res.status,200);
  const txt=await res.text(),d=JSON.parse(txt);
  assert.equal(d.project,"ALFA");assert.equal(d.mode,"PAPER");
  assert.equal(d.main_summary.initial_deposit,100);
  assert.deepEqual(d.instruments.map(x=>x.symbol),["LINK_USDT"]);
  assert.equal(d.cm_slot.active_positions[0].phase,"OPEN");
  assert.equal(d.cm_slot.active_positions[0].stop,7.938);
  assert.equal(d.cm_slot.active_positions[0].tp,7.619);
  assert.doesNotMatch(txt,/javascript:|must_not_expose|private_sid/);
  const er=await h.fetch(new Request(address+"/multi_scanner_events.json"));
  assert.equal(er.status,200);const e=await er.json();
  assert.equal(e.main_profile,d.main_profile);assert.equal(e.revision,d.updated_ts);
  assert.deepEqual(e.active.map(x=>x.symbol),["LINK_USDT"]);
});
test("Atlas dashboard API rejects mutations, BZU input, and raw memory",async()=>{
  const h=make();
  for(const path of ["/multi_scanner_state.json","/multi_scanner_events.json"]){
    const r=await h.fetch(new Request(address+path,{method:"POST"}));assert.equal(r.status,405);
    const b=await make({...state,alfa_runtime:{...state.alfa_runtime,project:"BZU"}}).fetch(new Request(address+path));
    assert.equal(b.status,503);
  }
  assert.equal((await h.fetch(new Request(address+"/multi_scanner_memory.json"))).status,404);
});
