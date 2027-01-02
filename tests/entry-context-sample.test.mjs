import test from 'node:test';
import assert from 'node:assert/strict';
import {projectAtlasData} from '../worker/atlas-data.js';
import {projectPublicRuntime,ALFA_PUBLIC_SOURCE} from '../worker/handler.js';
import {createPagesReader} from '../pages-reader.js';
import {readFileSync} from 'node:fs';

const now=1798614829131,start=1798443561982,session='ALFA_PAPER_CLEAN_START_20261228_V3_500';
const hf='HIGH_FREQ_PAPER_V1';
const routes=['BREAKOUT_RETEST','LIQUIDITY_SWEEP','SMC_FVG','SMC_ORDER_BLOCK','SMC_SWEEP_MSS','ICT_BREAKER_BLOCK','ICT_MITIGATION_BLOCK','ICT_REJECTION_BLOCK','ICT_FALSE_FLAG'];
const history=(symbol,kind='MARKET',v167_route='SMC_FVG',delta=0,net_usd=1)=>({
  symbol,side:1,entry:1,exit:1.01,placed_ts:now-60000-delta,opened_ts:now-30000-delta,closed_ts:now-10000-delta,
  route:kind,route_name:v167_route,v167_route,entry_profile:hf,net_usd,reason:'STOP',close_origin:'BOT'
});
function fixture(rows=[]){
  const a={symbol:'DOGE_USDT',side:-1,entry:.0464,stop:.04724,tp:.04484,phase:'OPEN',order_type:'LIMIT',
    placed_ts:now-120000,opened_ts:now-90000,v167_route:'SMC_ORDER_BLOCK',route_name:'SMC_ORDER_BLOCK',entry_profile:hf};
  return {alfa_runtime:{project:'ALFA',mode:'PAPER',schema:1},updated_ts:now,last_attempt_ts:now,scan_started_ts:now-10000,
    main_profile:'V168_PROFIT_5_7',main_status:'OK',exchange:'MEXC',health:{status:'OK',fresh_quotes:1,fresh_analysis_count:1,expected_interval_sec:120},
    main_summary:{mode:'PAPER_SEPARATE_ACCOUNT',asof_ts:now,started_ts:start,initial_deposit:500,balance_usdt:500,equity_usdt:500,trades:rows.length,
      wins:rows.filter(x=>x.net_usd>0).length,financial_session:{id:session,started_ts:start,starting_balance_usdt:500,prior_history_preserved:true},
      clean_profile:{version:'ALFA_CLEAN_PROFILE_V1',allowed_routes:routes,hf_funded_collateral_policy:{version:'ALFA_HF_FUNDED_COLLATERAL_V1',scope:'REGISTERED_HF_ONLY'}}},manual_control:{mode:'DISABLED'},
    universe:{active_symbols:[a.symbol]},instruments:[{...a,status:'IN_TRADE',quote_valid:true,quote_ts:now-1000,analysis_fresh:true}],
    oil_slot:{active_positions:[]},cm_slot:{active_positions:[a],active:a},metal_slot:{active_positions:[]},closed_history:rows,
    btc_macro:{symbol:'BTC_USDT',state:'BEARISH',side:-1}};
}
const project=raw=>projectAtlasData(raw,projectPublicRuntime(raw,raw.updated_ts));
test('current HF BOT sample counts actual closed rows, excludes manual/other and includes breakdowns without mixing archives',()=>{
  const a=history('NEAR_USDT','MARKET','SMC_ORDER_BLOCK',1,10.44),b=history('LINK_USDT','LIMIT','ICT_BREAKER_BLOCK',2,-7.16);
  const manual={...history('SOL_USDT','MARKET','SMC_FVG',3,100),close_origin:'MANUAL',reason:'MANUAL_CLOSE'};
  const old={...history('APT_USDT','LIMIT','SMC_FVG',4,80),entry_profile:'OTHER'};
  const d=project(fixture([a,b,manual,old]));
  const s=d.main_summary.paper_sample;
  assert.equal(s.status,'COMPLETE');assert.equal(s.total.n,2);assert.equal(s.total.wins,1);assert.equal(s.total.losses,1);
  assert.equal(s.total.net_usd,3.28);assert.equal(s.execution.MARKET.n,1);assert.equal(s.execution.LIMIT.n,1);
  assert.equal(s.family.BASE.n,1);assert.equal(s.family.ICT.n,1);assert.equal(s.btc.UNKNOWN.n,2);
  assert.equal(s.excluded.manual,1);assert.equal(s.excluded.other_profile,1);
});
test('incomplete ledger never presents an exact sample and conflicting duplicate identities never double-count',()=>{
  const a=history('NEAR_USDT','MARKET','SMC_ORDER_BLOCK',1,10.44);
  const raw=fixture([a,{...a,net_usd:99}]);raw.main_summary.trades=3;
  const s=project(raw).main_summary.paper_sample;
  assert.equal(s.status,'PARTIAL');assert.equal(s.total.n,0);assert.equal(s.excluded.conflicts,1);
});
test('empty sample is zero only with complete trusted current ledger; old receipt is not actual LIMIT fill BTC',()=>{
  const raw=fixture();const v=project(raw);
  assert.equal(v.main_summary.paper_sample.status,'COMPLETE');
  assert.equal(v.main_summary.paper_sample.total.n,0);
  assert.equal(v.cm_slot.active_positions[0].entry_context.status,'UNKNOWN');
  assert.equal(v.cm_slot.active_positions[0].entry_context.reason,'NATIVE_CONTEXT_UNAVAILABLE');
  assert.equal(v.cm_slot.active_positions[0].entry_context.btc_alignment_at_entry,'UNKNOWN');
});

function receipt(a,kind='FILL',macro='BULLISH',label='LAGGARD',smt_status='ALIGNED'){
  const event=kind==='FILL'?a.opened_ts:a.placed_ts,close=Math.floor(event/900000)*900000;
  const provenance=(kind,known_ms)=>({kind,known_ms,asof_ms:event-1,age_ms:event-known_ms,observation_age_ms:1,reason:null,m15_closed_ms:close,
    ...(kind==='MEXC_BTC_MACRO_CLOSED_BARS_TICKER'?{h1_closed_ms:Math.floor(event/3600000)*3600000}:{})});
  return {version:'ALFA_ENTRY_CONTEXT_V1',event_kind:kind,event_clock:kind==='PLACEMENT'?'NATIVE_LIMIT_PLACEMENT':(a.order_type||a.route)==='LIMIT'?'NATIVE_LIMIT_BAR_CLOSE':'NATIVE_MARKET_ADMISSION',symbol:a.symbol,side:a.side,signal_id:a.signal_id??a.trade_id??null,
    placed_ts:a.placed_ts,opened_ts:kind==='FILL'?a.opened_ts:null,entry_context_timestamp:event,
    btc_macro_at_entry:macro,btc_alignment_at_entry:macro==='NEUTRAL'?'NEUTRAL':(macro==='BULLISH'?1:-1)===a.side?'WITH':'AGAINST',
    is_leader:label==='LEADER',relative_label:label,relative_absolute_label:label,
    directional_strength:a.side===1?label==='LEADER':label==='LAGGARD',
    smt_aligned:smt_status==='ALIGNED',smt_status,status:'OBSERVED',reason:null,
    source:{btc_macro:provenance('MEXC_BTC_MACRO_CLOSED_BARS_TICKER',event-2000),
      relative_alpha:provenance('NATIVE_RELATIVE_ALPHA_M15',close),smt:provenance('NATIVE_ICT_SMT_M15',close)}};
}
test('persisted native fill and LIMIT placement remain separate after reload; source and identity are checked, raw identifiers stripped',()=>{
  const a={...history('LINK_USDT','LIMIT','SMC_ORDER_BLOCK',2,-7.16),trade_id:'PRIVATE_ID_DO_NOT_FORWARD'};
  a.entry_context=receipt(a,'FILL','BULLISH','LEADER','NO_SIGNAL');
  a.placement_context=receipt(a,'PLACEMENT','BEARISH','NEUTRAL','OPPOSITE');
  const raw=fixture([a]),open=raw.cm_slot.active_positions[0];
  open.signal_id='PRIVATE_SIGNAL_DO_NOT_FORWARD';
  open.entry_context=receipt(open,'FILL','BULLISH','LAGGARD','ALIGNED');
  open.placement_context=receipt(open,'PLACEMENT','BEARISH','NEUTRAL','NO_SIGNAL');
  const first=project(raw),later=structuredClone(raw);
  later.btc_macro={symbol:'BTC_USDT',state:'NEUTRAL',side:0}; // never reclassify from current market
  later.updated_ts+=120000;later.main_summary.asof_ts=later.updated_ts;
  const refreshed=project(later);
  for(const d of [first,refreshed]){
    const r=d.closed_history[0],p=d.instruments[0];
    assert.equal(r.entry_context.btc_alignment_at_entry,'WITH');assert.equal(r.placement_context.btc_alignment_at_entry,'AGAINST');
    assert.equal(r.entry_context.smt_status,'NO_SIGNAL');assert.equal(r.entry_context.is_leader,true);
    assert.equal(p.entry_context.btc_alignment_at_entry,'AGAINST');assert.equal(p.placement_context.btc_alignment_at_entry,'WITH');
    assert.equal(p.entry_context.directional_strength,true);assert.equal(p.entry_context.is_leader,false,'SHORT laggard directional strength is not literal leader');
    assert.equal(p.entry_context.smt_aligned,true);assert.equal(p.placement_context.smt_aligned,false);
    assert.equal(p.entry_context.source.btc_macro.age_ms,2000);
    assert.equal(p.entry_context.event_clock,'NATIVE_LIMIT_BAR_CLOSE');
    assert.equal(d.main_summary.paper_sample.btc.WITH.n,1);
    assert.doesNotMatch(JSON.stringify(d),/PRIVATE_ID_DO_NOT_FORWARD|PRIVATE_SIGNAL_DO_NOT_FORWARD/);
  }
  assert.deepEqual(first.instruments[0].entry_context,refreshed.instruments[0].entry_context);
});
test('unknown native receipts, future/stale timestamps and identity mismatch cannot turn old placement into actual fill',()=>{
  const raw=fixture(),a=raw.cm_slot.active_positions[0];
  a.entry_context=receipt(a);
  a.entry_context.source.btc_macro.known_ms=a.opened_ts+1;
  a.entry_context.source.btc_macro.age_ms=-1;
  a.entry_context.source.relative_alpha.known_ms-=900000;
  a.entry_context.source.relative_alpha.age_ms+=900000;
  const ctx=project(raw).instruments[0].entry_context;
  assert.equal(ctx.status,'PARTIAL');assert.equal(ctx.btc_alignment_at_entry,'UNKNOWN');
  assert.equal(ctx.is_leader,null);assert.equal(ctx.smt_aligned,true);
  assert.equal(ctx.source.btc_macro.known_ms,null);
  for(const bad of [r=>r.symbol='LTC_USDT',r=>r.side=1,r=>r.opened_ts++,r=>r.placed_ts++,r=>r.signal_id='OTHER',r=>r.event_clock='NATIVE_MARKET_ADMISSION']){
    a.entry_context=receipt(a);bad(a.entry_context);const p=project(raw).instruments[0].entry_context;
    assert.equal(p.receipt_origin,'DISPLAY_UNKNOWN');assert.equal(p.reason,'INVALID_CONTEXT_IDENTITY');
  }
  a.entry_context=receipt(a);a.entry_context.status='UNKNOWN';
  const p=project(raw).instruments[0].entry_context;
  assert.equal(p.reason,'INVALID_CONTEXT_STATUS');assert.equal(p.smt_aligned,null);
});
test('native UNKNOWN reason is kept; no accidental FILL on a resting LIMIT',()=>{
  const raw=fixture(),a=raw.cm_slot.active_positions[0];
  const r=receipt(a);Object.assign(r,{status:'UNKNOWN',reason:'NO_CAUSAL_SNAPSHOT',btc_macro_at_entry:'UNKNOWN',btc_alignment_at_entry:'UNKNOWN',
    is_leader:null,relative_label:'UNKNOWN',relative_absolute_label:'UNKNOWN',directional_strength:null,smt_aligned:null,smt_status:'UNKNOWN',
    source:Object.fromEntries(['btc_macro','relative_alpha','smt'].map(k=>[k,{kind:null,known_ms:null,asof_ms:null,age_ms:null,reason:'NO_CAUSAL_SNAPSHOT'}]))});
  a.entry_context=r;
  const d=project(raw);
  assert.equal(d.instruments[0].entry_context.receipt_origin,'NATIVE');
  assert.equal(d.instruments[0].entry_context.reason,'NO_CAUSAL_SNAPSHOT');
  a.placement_context=receipt(a,'PLACEMENT');a.phase='PENDING_LIMIT';
  Object.assign(raw.instruments[0],{phase:'PENDING_LIMIT'});
  const p=project(raw).instruments[0];
  assert.equal(p.entry_context,undefined);assert.equal(p.placement_context.status,'OBSERVED');
});
test('sample counts no mixed archives, rejects unknown origin, preserves UNKNOWN when evaluation epoch unverified',()=>{
  const a=history('NEAR_USDT','MARKET','SMC_ORDER_BLOCK',1,10.44),b={...history('LINK_USDT','LIMIT','ICT_BREAKER_BLOCK',2,-7.16),close_origin:'UNKNOWN'};
  const raw=fixture([a,b]);let d=project(raw);
  assert.equal(d.main_summary.paper_sample.status,'PARTIAL');assert.equal(d.main_summary.paper_sample.total.n,1);
  assert.equal(d.main_summary.paper_sample.excluded.unknown_origin,1);
  raw.main_summary.evaluation_epoch={version:'ALFA_EVALUATION_EPOCH_V1',status:'OBSERVED'};
  d=project(raw);assert.equal(d.main_summary.paper_sample.status,'UNKNOWN');assert.equal(d.main_summary.paper_sample.total,undefined);
  const ancient=fixture([]);delete ancient.main_summary.clean_profile;
  assert.equal(project(ancient).main_summary.paper_sample,undefined,'pre-HF zero is not fabricated');
});
test('same public GET path, shared event read, no extra network calls; a failed newer read preserves last verified generation and sample',async()=>{
  const raw=fixture([history('NEAR_USDT')]);let t=now,calls=0,fail=false;
  const r=createPagesReader(async(url,options)=>{
    calls++;assert.equal(options.method,'GET');assert.equal(options.credentials,'omit');
    assert.match(url,/^https:\/\/(raw\.githubusercontent\.com|api\.github\.com)\//);
    if(fail)return new Response(null,{status:503});
    return new Response(JSON.stringify(raw),{headers:{'Content-Type':'application/json'}});
  },()=>t,{feedEnabled:false});
  const d=await (await r('./multi_scanner_state.json')).json();
  assert.equal(d.main_summary.paper_sample.total.n,1);
  await r('./multi_scanner_events.json');assert.equal(calls,1);
  t+=140000;fail=true;
  const again=await (await r('./multi_scanner_state.json')).json();
  assert.equal(again.updated_ts,d.updated_ts);assert.equal(again.main_summary.paper_sample.total.n,1);
});

import vm from 'node:vm';
import {MAX_PAIRS,isPaperSymbol} from '../worker/atlas-data.js';
test('actual UI renders committed fill/placement labels separately, legacy LIMIT placement never answers fill',()=>{
  const raw=fixture(),a=raw.cm_slot.active_positions[0];a.entry_context=receipt(a,'FILL','BULLISH','LAGGARD','ALIGNED');
  a.placement_context=receipt(a,'PLACEMENT','BEARISH','NEUTRAL','NO_SIGNAL');
  const source=readFileSync(new URL('../multi_scanner.js',import.meta.url),'utf8');
  const ids=['ms-paper-sample','ms-paper-sample-value','ms-paper-sample-note','ms-paper-sample-progress','ms-paper-sample-groups'];
  const nodes=Object.fromEntries(ids.map(id=>[id,{textContent:'',innerHTML:''}]));
  class Clock extends Date{ static now(){return now+1000;} }
  const context={MAX_PAIRS,isPaperSymbol,Date:Clock,window:{},document:{getElementById:id=>nodes[id]||null,querySelector:()=>null}};
  vm.runInNewContext(source.replace(/^import .*$/gm,'').split("  if (document.readyState === 'loading')")[0]+
    'globalThis.render=(d,failed=false)=>{latestData=d;scannerFetchError=failed;renderPaperSample();};globalThis.badges=btcEntryBadges;globalThis.rel=btcEntryRelation;})();',context);
  const d=project(raw),card=context.badges(d.instruments[0]);
  assert.match(card,/BTC на вході: висхідний · проти BTC/);assert.match(card,/SMT: за напрямком · Лідер: ні/);
  assert.match(card,/BTC при постановці: низхідний · за BTC/);
  assert.match(card,/SMT: немає сигналу/);
  assert.match(context.badges(d.instruments[0],true),/BTC проти/);
  assert.doesNotMatch(context.badges(d.instruments[0],true),/BTC на вході:|BTC при постановці:|SMT:|Лідер:/);
  assert.match(source,/\$\{btcEntryBadges\(r,true\)\}/, 'History uses only the compact BTC marker');
  const legacy={...d.instruments[0],entry_context:undefined,placement_context:undefined,
    btc_at_admission:{relation:'WITH',macro_side:-1,macro_state:'BEARISH',source_kind:'OBSERVED_CYCLE',generation_ts:a.placed_ts,decision_ts:a.placed_ts}};
  assert.equal(context.rel(legacy),'UNKNOWN');
  assert.match(context.badges(legacy),/BTC на вході: невідомо · невідомо/);
  assert.match(context.badges(legacy),/Довідково, при допуску \(постановка LIMIT\): за BTC/);
  const sample=project(fixture([history('LINK_USDT','LIMIT','SMC_FVG',1,-7.16)]));
  context.render(sample);assert.equal(nodes['ms-paper-sample-value'].textContent,'1 / 30 закритих угод');
  assert.match(nodes['ms-paper-sample-groups'].innerHTML,/LIMIT<\/b> 1/);assert.match(nodes['ms-paper-sample-groups'].innerHTML,/Невідомо<\/b> 1/);
  context.render(sample,true);assert.match(nodes['ms-paper-sample-note'].textContent,/останній підтверджений зріз \(дані несвіжі\)/);
  const partial=structuredClone(sample);partial.main_summary.paper_sample.status='PARTIAL';
  context.render(partial);assert.equal(nodes['ms-paper-sample-value'].textContent,'≥1 / 30 закритих угод');
  assert.match(nodes['ms-paper-sample-note'].textContent,/точна повнота невідома/);
  context.render({...sample,main_summary:{}});assert.equal(nodes['ms-paper-sample-value'].textContent,'— / 30 закритих угод');assert.equal(nodes['ms-paper-sample-groups'].textContent,'');
});

import {projectEntryContexts} from '../paper-entry-context.js';
test('cross-repository native producer fixtures match exact FILL/PLACEMENT and source-bound UNKNOWN without browser inference',()=>{
  const packet=JSON.parse(readFileSync(new URL('./fixtures/native-entry-context-v1.json',import.meta.url),'utf8'));
  assert.match(packet.producer_sha256,/^[a-f0-9]{64}$/);
  for(const key of ['market','limit','unknown','partial']){
    const raw=packet[key],out=projectEntryContexts(raw,1800000700000);
    for(const k of ['entry_context','placement_context']){
      if(!raw[k]){assert.equal(out[k],undefined);continue;}
      const p=out[k],native=raw[k];
      assert.equal(p.receipt_origin,'NATIVE');
      for(const f of ['event_kind','event_clock','entry_context_timestamp','btc_macro_at_entry','btc_alignment_at_entry',
        'relative_label','relative_absolute_label','relative_cross_rank','is_leader','directional_strength','smt_status','smt_aligned','status','reason']){
        assert.equal(p[f],native[f],key+' '+k+' '+f);
      }
      assert.equal(p.signal_id,undefined);
      for(const field of ['btc_macro','relative_alpha','smt'])for(const f of ['kind','known_ms','asof_ms','age_ms','observation_age_ms','reason','m15_closed_ms','h1_closed_ms']){
        assert.equal(p.source[field][f],native.source[field][f],key+' '+field+' '+f);
      }
    }
  }
});
test('wrong H1/M15 proof or arbitrary native reason cannot leak or assert valid context',()=>{
  const raw=fixture(),a=raw.cm_slot.active_positions[0];a.entry_context=receipt(a);
  a.entry_context.source.btc_macro.h1_closed_ms-=3600000;
  a.entry_context.source.smt.m15_closed_ms-=900000;
  a.entry_context.reason='PRIVATE_REASON_NOT_DECLARED';
  const d=project(raw),p=d.instruments[0].entry_context;
  assert.equal(p.status,'PARTIAL');assert.equal(p.btc_alignment_at_entry,'UNKNOWN');assert.equal(p.smt_aligned,null);
  assert.doesNotMatch(JSON.stringify(d),/PRIVATE_REASON_NOT_DECLARED/);
});
