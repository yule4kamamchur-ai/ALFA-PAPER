import test from "node:test";
import assert from "node:assert/strict";
import { createPagesReader } from "../pages-reader.js";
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
    quote_ts:now-1000,tick:.001,entry:7.837,stop:7.938,tp:7.619,mexc_url:"javascript:alert(1)"}],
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
  });
  const res=await read("./multi_scanner_state.json?t=123");assert.equal(res.status,200);
  const body=await res.text();const data=JSON.parse(body);assert.equal(data.updated_ts,state.updated_ts);
  assert.equal(data.cm_slot.active_positions[0].stop,7.938);
  assert.doesNotMatch(body,/must_not_expose|private_sid|raw_memory/);
  const events=await (await read("./multi_scanner_events.json")).json();assert.equal(events.revision,data.updated_ts);
  assert.equal((await read("https://evil.invalid/multi_scanner_state.json")).status,405);
  assert.equal((await read("./multi_scanner_state.json",{method:"POST"})).status,405);
  assert.equal(calls,2);
});
test("GitHub Pages reader does not display BZU or unhealthy state as ALFA",async()=>{
 const read=createPagesReader(async()=>new Response(JSON.stringify({...state,alfa_runtime:{...state.alfa_runtime,project:"BZU"}}),{headers:{"Content-Type":"text/plain"}}));
 const res=await read("./multi_scanner_state.json");assert.equal(res.status,503);
 assert.deepEqual(await res.json(),{error:"no_verified_alfa_snapshot"});
});
