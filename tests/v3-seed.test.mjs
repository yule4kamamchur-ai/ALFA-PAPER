import test from "node:test";
import assert from "node:assert/strict";
import {createPagesReader, ALFA_PAGES_FEED} from "../pages-reader.js";
import {createHandler, projectPublicRuntime, ALFA_PUBLIC_SOURCE} from "../worker/handler.js";
import {projectAtlasData} from "../worker/atlas-data.js";

// Sanitized public V3 projection from 28 Dec runtime blob 1ed82570...,
// preserving exact session/revision and summary; only display fixture
// instruments constructed from the public 12-symbol roster, no raw ledger.
const updated = 1798448169857, started = 1798443561982;
const id = "ALFA_PAPER_CLEAN_START_20261228_V3_500";
const symbols = ["SOL_USDT","LINK_USDT","LTC_USDT","APT_USDT","ORDI_USDT","SUI_USDT","NEAR_USDT",
                 "ETH_USDT","XRP_USDT","DOGE_USDT","BNB_USDT","AVAX_USDT"];
const actual = {
  alfa_runtime:{project:"ALFA",mode:"PAPER",schema:1},updated_ts:updated,last_attempt_ts:updated,
  main_profile:"V168_PROFIT_5_7",main_status:"OK",exchange:"MEXC",
  health:{status:"OK",fresh_analysis_count:12,fresh_quotes:12,expected_interval_sec:120},
  main_summary:{mode:"PAPER_SEPARATE_ACCOUNT",asof_ts:updated,started_ts:started,initial_deposit:500,
    balance_usdt:500,equity_usdt:500,trades:0,wins:0,realised_usdt:0,wr_pct:null,pf:null,
    scan_mdd_usdt:0,free_slots:2,open_count:0,weekly_closed_usdt:0,weekly_full:false,allow_new:true,
    financial_session:{id,started_ts:started,starting_balance_usdt:500,prior_history_preserved:true}},
  manual_control:{mode:"DISABLED"},universe:{active_symbols:symbols},
  instruments:symbols.map(symbol=>({symbol,status:"WATCH",quote_valid:true,quote_ts:updated-4500,analysis_fresh:true})),
  oil_slot:{active_positions:[]},cm_slot:{active_positions:[]},metal_slot:{active_positions:[]},
  closed_history:[],raw_memory:"MUST_NOT_EXPOSE_V3"
};
const reply=x=>new Response(JSON.stringify(x),{headers:{"Content-Type":"application/json"}});
const clone=()=>structuredClone(actual);
const reader=x=>createPagesReader(async(url,options)=>{
  assert.equal(options.method,"GET");assert.equal(options.credentials,"omit");
  return reply(x);
},()=>updated+1000,{feedEnabled:false});

test("Public V3 raw fallback restores exact 500 USDT and all 12 pairs; shared event revision",async()=>{
  const read=reader(clone());
  const res=await read("./multi_scanner_state.json");
  assert.equal(res.status,200);
  assert.equal(res.headers.get("X-Alfa-Read-Source"),"raw_primary");
  const txt=await res.text(),d=JSON.parse(txt);
  assert.equal(d.main_summary.initial_deposit,500);assert.equal(d.main_summary.balance_usdt,500);
  assert.equal(d.main_summary.financial_session_id,id);assert.equal(d.updated_ts,updated);
  assert.deepEqual(d.universe.active_symbols,symbols);assert.doesNotMatch(txt,/MUST_NOT_EXPOSE/);
  const event=await (await read("./multi_scanner_events.json")).json();assert.equal(event.revision,updated);
  const core=await (await read("./public_state.json")).json();assert.equal(core.performance.balance_usdt,500);
});

test("Pages feed V3 revision supersedes old valid 100-USDT raw without fabricating timestamps",async()=>{
  const legacy=clone();legacy.main_summary.initial_deposit=100;legacy.main_summary.balance_usdt=100;
  legacy.main_summary.equity_usdt=100;delete legacy.main_summary.financial_session;
  legacy.updated_ts=legacy.last_attempt_ts=legacy.main_summary.asof_ts=updated-10000;
  const read=createPagesReader(async(url,options)=>{
    const base=url.split("?")[0];assert.equal(options.method,"GET");
    if(base===ALFA_PAGES_FEED+"latest.json")return reply({project:"ALFA",mode:"PAPER",schema:1,revision:updated,
      updated_ts:updated,snapshot:"snapshots/"+updated+".json"});
    if(base===ALFA_PAGES_FEED+"snapshots/"+updated+".json")return reply(actual);
    assert.equal(base,ALFA_PUBLIC_SOURCE);return reply(legacy);
  },()=>updated+1000);
  const res=await read("./multi_scanner_state.json");assert.equal(res.status,200);
  assert.equal(res.headers.get("X-Alfa-Read-Source"),"pages_feed");assert.equal((await res.json()).updated_ts,updated);
});

test("Worker API and both projectors support exact V3, preserve 100 legacy, reject invalid seed/session",async()=>{
  const core=projectPublicRuntime(actual,updated+1000);
  assert.equal(projectAtlasData(actual,core).main_summary.initial_deposit,500);
  const d=clone(),now=Date.now(),shift=now-updated;
  d.updated_ts=d.last_attempt_ts=d.main_summary.asof_ts=now;d.main_summary.started_ts=started+shift;
  d.main_summary.financial_session.started_ts=started+shift;
  d.instruments.forEach(x=>x.quote_ts=now-4500);
  const h=createHandler({}, {fetcher:async()=>reply(d)});
  const res=await h.fetch(new Request("https://alfa.example/multi_scanner_state.json"));
  assert.equal(res.status,200);assert.equal((await res.json()).main_summary.initial_deposit,500);
  const old=clone();old.main_summary.initial_deposit=100;delete old.main_summary.financial_session;
  old.main_summary.balance_usdt=old.main_summary.equity_usdt=100;
  assert.equal((await reader(old)("./multi_scanner_state.json")).status,200);
  for(const change of [
    x=>x.main_summary.initial_deposit=501,
    x=>x.main_summary.initial_deposit="500",
    x=>delete x.main_summary.financial_session,
    x=>x.main_summary.financial_session.id="UNAPPROVED_500",
    x=>x.main_summary.financial_session.starting_balance_usdt=100,
    x=>x.main_summary.financial_session.started_ts++,
    x=>x.main_summary.financial_session.prior_history_preserved=false,
    x=>x.main_summary.initial_deposit=100,
    x=>x.main_summary.mode="LIVE",
    x=>x.alfa_runtime.mode="LIVE",
    x=>x.health.fresh_quotes=0,
  ]){
    const bad=clone();change(bad);
    assert.throws(()=>projectPublicRuntime(bad,updated+1000));
    assert.throws(()=>projectAtlasData(bad,core));
    assert.equal((await reader(bad)("./multi_scanner_state.json")).status,503);
  }
});
