import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createBtcAdmissionLedger} from '../btc-admission.js';
import {projectAtlasData,MAX_PAIRS,isPaperSymbol} from '../worker/atlas-data.js';
import {projectPublicRuntime} from '../worker/handler.js';
import {paperSetupsView,paperEconomicsLabel} from '../paper-setups.js';

const session='ALFA_PAPER_CLEAN_START_20261228_V3_500', start=1798443561982, now=1798568029915;
const routes=['BREAKOUT_RETEST','ICT_BREAKER_BLOCK','ICT_FALSE_FLAG','ICT_MITIGATION_BLOCK','ICT_REJECTION_BLOCK','LIQUIDITY_SWEEP','SMC_FVG','SMC_ORDER_BLOCK','SMC_SWEEP_MSS'];
const profile={version:'ALFA_CLEAN_PROFILE_V1',allowed_routes:routes,target_risk_usd:4.5,max_risk_usd:7.5,economics_policy:'ALFA_PRIMARY_CLEAN_COST_ROUNDING_V2',gross_rr_floor_low_cost:1.7,max_native_cost_r:.12,exception_max_all_in_usd:8.25,hf_funded_collateral_policy:{version:'ALFA_HF_FUNDED_COLLATERAL_V1',scope:'REGISTERED_HF_ONLY'}};
const eth={symbol:'ETH_USDT',side:-1,entry:1548.68,stop:1566.44,tp:1514.58,phase:'OPEN',order_type:'MARKET',placed_ts:1798544629642,opened_ts:1798544629642,v167_route:'SMC_FVG',entry_profile:'HIGH_FREQ_PAPER_V1',ict_tags:{smt:{status:'NO_SIGNAL'},liquidity_void:{status:'NO_SIGNAL'},propulsion:{status:'UNKNOWN'},traps:{ICT_FALSE_TRENDLINE:{status:'NOT_OBSERVED'},ICT_FAKE_HS:{status:'NOT_OBSERVED'}}}};
const link={symbol:'LINK_USDT',side:1,entry:7.502,exit:7.4,placed_ts:1798556515831,opened_ts:1798556867246,closed_ts:1798567308331,net_usd:-7.16,route:'LIMIT',close_origin:'BOT',v167_route:'SMC_ORDER_BLOCK',entry_profile:'HIGH_FREQ_PAPER_V1'};
const raw=(position=eth,history=[link])=>({alfa_runtime:{project:'ALFA',mode:'PAPER',schema:1},updated_ts:now,scan_started_ts:now-12000,last_attempt_ts:now,
    main_profile:'V168_PROFIT_5_7',main_status:'OK',exchange:'MEXC',health:{status:'OK',fresh_analysis_count:1,fresh_quotes:1,expected_interval_sec:120},
    main_summary:{mode:'PAPER_SEPARATE_ACCOUNT',asof_ts:now,started_ts:start,initial_deposit:500,balance_usdt:492.84,equity_usdt:492.84,trades:history.length,wins:0,free_slots:1,open_count:1,allow_new:true,clean_profile:profile,financial_session:{id:session,started_ts:start,starting_balance_usdt:500,prior_history_preserved:true}},
    manual_control:{mode:'DISABLED'},universe:{active_symbols:[position.symbol]},instruments:[{...position,status:'IN_TRADE',quote_valid:true,quote_ts:now-500,analysis_fresh:true}],
    cm_slot:{active_positions:[position],active:position},oil_slot:{active_positions:[]},metal_slot:{active_positions:[]},closed_history:history,quarantine_monitor:{routes:[],quarantined_routes:[]},
    btc_macro:{symbol:'BTC_USDT',state:'BULLISH',side:1}}); // intentionally opposite of immutable admission
const project=r=>projectAtlasData(r,projectPublicRuntime(r,r.updated_ts));

test('actual V3 contract shows nine routes + four observed passive ICT channels without counting them as trades',()=>{
    const d=project(raw());
    const v=paperSetupsView(d.main_summary.clean_profile,d.quarantine_monitor,d.main_summary.ict_passive_evidence);
    assert.equal(v.count,9);assert.equal(v.ictCount,4);assert.equal(v.baselineCount,5);assert.equal(v.highFreqConfirmed,true);
    assert.equal(v.passiveEvidenceCount,4);
    assert.deepEqual(d.main_summary.ict_passive_evidence,['SMT','LIQUIDITY_VOID','PROPULSION','TRAPS']);
});
test('immutable placement evidence survives a contradictory current BTC regime and is attached only to exact positions/closures',()=>{
    const d=project(raw());
    assert.equal(d.instruments[0].btc_at_admission?.relation,'WITH');
    assert.equal(d.closed_history[0].btc_at_admission?.relation,'AGAINST');
    assert.equal(d.instruments[0].btc_at_admission?.source_sha,'39ab5719d4b3626b48107834bd3ba798c98ba744');
    assert.equal(d.closed_history[0].btc_at_admission?.source_sha,'f207a6aa58a794becac049c5ecce22eff67a0b95');
    for(const changed of [{...eth,entry:1548.69},{...eth,placed_ts:eth.placed_ts+1},{...eth,side:1},{...eth,v167_route:'SMC_ORDER_BLOCK'}]){
      assert.equal(project(raw(changed)).instruments[0].btc_at_admission,undefined);
    }
    assert.equal(project(raw({...eth,placed_ts:now-120000})).instruments[0].btc_at_admission,undefined);
    assert.equal(project(raw({...eth,order_type:'LIMIT'})).instruments[0].btc_at_admission,undefined);
});
test('card shows exact determined route count, explicit unavailable state and passive-channel distinction',()=>{
    const source=readFileSync(new URL('../multi_scanner.js',import.meta.url),'utf8');
    const nodes=Object.fromEntries(['ms-quarantine-count','ms-quarantine-sub','ms-quarantine-kpis','ms-quarantine-routes','ms-quarantine-subtitle'].map(x=>[x,{}]));
    const context={paperSetupsView,paperEconomicsLabel,MAX_PAIRS,isPaperSymbol,window:{},document:{getElementById:id=>nodes[id]||null,querySelector:()=>null}};
    vm.runInNewContext(source.replace(/^import .*$/gm,'').split("  if (document.readyState === 'loading')")[0]+'globalThis.render=(d)=>{latestData=d;renderQuarantineSummary();renderQuarantineModal();};})();',context);
    context.render(project(raw()));
    assert.match(nodes['ms-quarantine-count'].textContent,/Дозволено: 9/);
    assert.match(nodes['ms-quarantine-sub'].textContent,/4 пасивні/);
    assert.match(nodes['ms-quarantine-subtitle'].textContent,/не є маршрутами/);
    assert.equal((nodes['ms-quarantine-routes'].innerHTML.match(/<tr>/g)||[]).length,9);
    context.render({main_summary:{},quarantine_monitor:{}});
    assert.match(nodes['ms-quarantine-count'].textContent,/Немає підтвердження/);
});
function futurePosition(symbol='SOL_USDT',side=1,macroState='BEARISH'){
  const placed=now+3000,entry=100,route='SMC_FVG',signal_id='fixture',signal_event_key='fixture-event';
  const pos={symbol,side,entry,stop:99,tp:102,phase:'OPEN',order_type:'MARKET',placed_ts:placed,opened_ts:placed,v167_route:route,entry_profile:'HIGH_FREQ_PAPER_V1',signal_id,signal_event_key,
    v178_context:{btc_side:side,alt_trend_paper_pilot:{status:'PASSED_ADMISSION_FILTER',decision_ts:now}},
    sizing:{primary_leverage_witness:{verified_ts:placed,candidate:{symbol,side,entry,v167_route:route,order_type:'MARKET',signal_id,signal_event_key,alfa_high_freq_geometry:{version:'HIGH_FREQ_PAPER_V1',decision_ms:now}}}}};
  const r=raw(pos,[]);
  r.btc_macro={symbol:'BTC_USDT',state:macroState,side:{BEARISH:-1,BULLISH:1,NEUTRAL:0}[macroState]};
  return {r,pos};
}
function later(r,pos,macro='BULLISH'){
  const updated=now+120000,r2=raw(pos,[]);
  return {...r2,updated_ts:updated,last_attempt_ts:updated,scan_started_ts:updated-10000,main_summary:{...r2.main_summary,asof_ts:updated},btc_macro:{symbol:'BTC_USDT',state:macro,side:macro==='BEARISH'?-1:macro==='NEUTRAL'?0:1}};
}
test('future admission generation captured despite JIT timestamp > nominal snapshot; later current BTC does not reclassify, browser cache preserves exact receipt',()=>{
  const backing=new Map(),storage={getItem:k=>backing.get(k),setItem:(k,v)=>backing.set(k,v)};
  const {r,pos}=futurePosition(),first=createBtcAdmissionLedger({storage});
  const apply=(raw,ledger)=>projectAtlasData(raw,projectPublicRuntime(raw,raw.updated_ts),ledger);
  apply(r,first);
  assert.equal(backing.size,1);
  const reload=createBtcAdmissionLedger({storage});
  const d=apply(later(r,pos),reload);
  assert.equal(d.instruments[0].btc_at_admission.relation,'AGAINST');
  assert.equal(d.instruments[0].btc_at_admission.source_kind,'OBSERVED_CYCLE');
  // A fresh browser that missed exact placement cannot infer from current macro.
  assert.equal(apply(later(r,pos),createBtcAdmissionLedger()).instruments[0].btc_at_admission,undefined);
  const closed={...pos,route:'MARKET',exit:102,closed_ts:now+60000,net_usd:1,close_origin:'BOT'};
  const laterClosed=later(r,pos);laterClosed.closed_history=[closed];
  assert.equal(apply(laterClosed,reload).closed_history[0].btc_at_admission.relation,'AGAINST');
});
test('pressure side cannot substitute for actual macro; wrong native decision or witness, missing macro and neutral handled honestly',()=>{
  for(const mutate of [
    a=>{a.pos.v178_context.alt_trend_paper_pilot.decision_ts-=120000;},
    a=>{a.pos.sizing.primary_leverage_witness.candidate.alfa_high_freq_geometry.decision_ms-=120000;},
    a=>{a.pos.sizing.primary_leverage_witness.verified_ts--;},
    a=>{delete a.r.btc_macro;},
    a=>{a.r.btc_macro.state='BULLISH';}, // contradictory side
    a=>{a.pos.sizing.primary_leverage_witness.candidate.order_type='LIMIT';}
  ]){const a=futurePosition();mutate(a);const l=createBtcAdmissionLedger();l.capture(a.r);assert.equal(l.lookup(a.pos,session),undefined);}
  const a=futurePosition('SOL_USDT',1,'NEUTRAL'),l=createBtcAdmissionLedger();l.capture(a.r);
  assert.equal(l.lookup(a.pos,session).relation,'NEUTRAL');
  const b=futurePosition('SOL_USDT',1,'BEARISH');l.capture(b.r);assert.equal(l.lookup(b.pos,session),undefined,'conflicting evidence fails closed');
});
test('history cross-tab uses confirmed admission only, includes UNKNOWN and reports undefined PF for no loss',()=>{
  const d=project(raw()),source=readFileSync(new URL('../multi_scanner.js',import.meta.url),'utf8');
  const context={MAX_PAIRS,isPaperSymbol,window:{},document:{getElementById:()=>null,querySelector:()=>null}};
  vm.runInNewContext(source.replace(/^import .*$/gm,'').split("  if (document.readyState === 'loading')")[0]+'globalThis.stats=btcAdmissionStats;globalThis.rel=btcAdmissionRelation;})();',context);
  const rows=[...d.closed_history,{...d.instruments[0],net_usd:5},{symbol:'APT_USDT',side:1,net_usd:3}];
  const s=context.stats(rows);
  assert.match(s,/За BTC: 1 уг\./);assert.match(s,/Проти BTC: 1 уг\./);assert.match(s,/Невідомо: 1 уг\./);assert.match(s,/PF —/);
  assert.equal(context.rel({...d.instruments[0],side:1}),'UNKNOWN');
});
