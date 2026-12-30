// Read-only public projection of the native fill/placement telemetry.
// No reconstruction from today's market, browser admission cache, or pressure side.
export const ENTRY_CONTEXT_VERSION='ALFA_ENTRY_CONTEXT_V1';
const MACRO_SIDE=new Map([['BULLISH',1],['BEARISH',-1],['NEUTRAL',0]]);
const LABELS=new Set(['LEADER','LAGGARD','NEUTRAL','INDEPENDENT','UNKNOWN']);
const SOURCE_KINDS=Object.freeze({
  btc_macro:'MEXC_BTC_MACRO_CLOSED_BARS_TICKER',
  relative_alpha:'NATIVE_RELATIVE_ALPHA_M15',
  smt:'NATIVE_ICT_SMT_M15'
});
const clock=x=>Number.isSafeInteger(x)&&x>=1577836800000&&x<4102444800000;
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const NATIVE_REASONS=new Set(['NO_CAUSAL_SNAPSHOT','MISSING_BTC_TICKER_TIMESTAMP','STALE_OR_FUTURE_SOURCE',
  'BTC_BAR_BOUNDARY_UNPROVEN','BTC_MACRO_UNKNOWN','RELATIVE_ALPHA_UNAVAILABLE','M15_BOUNDARY_UNPROVEN',
  'SMT_DISABLED','SMT_INPUT_UNAVAILABLE','SMT_AMBIGUOUS','OBSERVER_ERROR','M15_BOUNDARY_CHANGED',
  'H1_BOUNDARY_CHANGED','PARTIAL_CONTEXT','NO_VALID_CONTEXT']);
const code=x=>NATIVE_REASONS.has(x)?x:null;
const relation=(state,side)=>MACRO_SIDE.has(state)&&[-1,1].includes(side)?
  (MACRO_SIDE.get(state)===0?'NEUTRAL':MACRO_SIDE.get(state)===side?'WITH':'AGAINST'):'UNKNOWN';
const unavailable=(reason,field)=>({kind:SOURCE_KINDS[field]??null,known_ms:null,asof_ms:null,age_ms:null,observation_age_ms:null,reason});
function validSource(raw,field,at){
  if(!record(raw)||raw.kind!==SOURCE_KINDS[field]||raw.reason!==null||
    !clock(raw.known_ms)||!clock(raw.asof_ms)||raw.known_ms>raw.asof_ms||raw.asof_ms>at||
    raw.age_ms!==at-raw.known_ms||raw.m15_closed_ms!==Math.floor(at/900000)*900000||
    (raw.observation_age_ms!==undefined&&raw.observation_age_ms!==at-raw.asof_ms))return null;
  if(field==='btc_macro' ? (raw.age_ms>60000||raw.h1_closed_ms!==Math.floor(at/3600000)*3600000) :
    (at-raw.asof_ms>120000||raw.known_ms!==Math.floor(at/900000)*900000))return null;
  return {kind:raw.kind,known_ms:raw.known_ms,asof_ms:raw.asof_ms,age_ms:raw.age_ms,
    observation_age_ms:at-raw.asof_ms,reason:null,m15_closed_ms:raw.m15_closed_ms,
    ...(field==='btc_macro'?{h1_closed_ms:raw.h1_closed_ms}:{})};
}
export function paperOrderType(row){
  const values=[row?.order_type,row?.route].filter(x=>x!==undefined&&x!==null);
  // 'route' in historical native rows is MARKET/LIMIT. In other display
  // contexts it may be a setup label and must not substitute for order_type.
  const order=values.filter(x=>['MARKET','LIMIT'].includes(x));
  if(!order.length||new Set(order).size!==1||row?.order_type!=null&&!['MARKET','LIMIT'].includes(row.order_type))return 'UNKNOWN';
  return order[0];
}
function identity(row,kind,asof){
  if(!record(row)||!/^[A-Z0-9]{2,18}_USDT$/.test(row.symbol)||row.symbol==='BTC_USDT'||![-1,1].includes(row.side)||
    !clock(asof)||!clock(row.placed_ts)||row.placed_ts>asof)return null;
  const opened=kind==='FILL'?row.opened_ts:null;
  if(kind==='FILL'&&(row.phase==='PENDING_LIMIT'||(!clock(opened)||opened<row.placed_ts||opened>asof)))return null;
  if(kind==='PLACEMENT'&&paperOrderType(row)!=='LIMIT')return null;
  return {version:ENTRY_CONTEXT_VERSION,event_kind:kind,symbol:row.symbol,side:row.side,
    placed_ts:row.placed_ts,opened_ts:opened,entry_context_timestamp:kind==='FILL'?opened:row.placed_ts};
}
function unknown(id,reason){
  return {...id,receipt_origin:'DISPLAY_UNKNOWN',status:'UNKNOWN',reason,
    btc_macro_at_entry:'UNKNOWN',btc_alignment_at_entry:'UNKNOWN',is_leader:null,
    relative_label:'UNKNOWN',relative_absolute_label:'UNKNOWN',relative_cross_rank:null,directional_strength:null,event_clock:null,
    smt_aligned:null,smt_status:'UNKNOWN',source:Object.fromEntries(Object.keys(SOURCE_KINDS).map(k=>[k,unavailable(reason,k)]))};
}
export function projectEntryContexts(row,asof){
  const out={};
  for(const [kind,key] of [['FILL','entry_context'],['PLACEMENT','placement_context']]){
    const id=identity(row,kind,asof);
    if(!id)continue; // a pending LIMIT has no actual FILL record
    const raw=row[key];
    if(!record(raw)){out[key]=unknown(id,'NATIVE_CONTEXT_UNAVAILABLE');continue;}
    const sourceIds=[row.signal_id,row.trade_id].filter(x=>typeof x==='string'&&x.length>0);
    const order=paperOrderType(row),allowedClock=kind==='PLACEMENT'?['NATIVE_LIMIT_PLACEMENT']:
      order==='MARKET'?['NATIVE_MARKET_ADMISSION']:order==='LIMIT'?['NATIVE_LIMIT_BAR_CLOSE','NATIVE_LIMIT_QUOTE','NATIVE_LIMIT_LEDGER_OPENED_TS']:[];
    if(Object.entries(id).some(([k,v])=>raw[k]!==v)||
       !['OBSERVED','PARTIAL','UNKNOWN'].includes(raw.status)||!allowedClock.includes(raw.event_clock)||
       (sourceIds.length?!sourceIds.includes(raw.signal_id):raw.signal_id!==null)){
      out[key]=unknown(id,'INVALID_CONTEXT_IDENTITY');continue;
    }
    const at=id.entry_context_timestamp,receipt=unknown(id,code(raw.reason)||'SOURCE_UNAVAILABLE');
    receipt.receipt_origin='NATIVE';receipt.event_clock=raw.event_clock;
    let good=0,invalid=false;
    const source=field=>validSource(raw.source?.[field],field,at);
    const missing=(field,claimed)=>{
      if(claimed)invalid=true;
      receipt.source[field]=unavailable(claimed?'INVALID_OR_STALE_FIELD_EVIDENCE':
        code(raw.source?.[field]?.reason)||code(raw.reason)||'SOURCE_UNAVAILABLE',field);
    };
    const btcSource=source('btc_macro'),expected=relation(raw.btc_macro_at_entry,id.side);
    if(btcSource&&expected!=='UNKNOWN'&&raw.btc_alignment_at_entry===expected){
      receipt.btc_macro_at_entry=raw.btc_macro_at_entry;receipt.btc_alignment_at_entry=expected;receipt.source.btc_macro=btcSource;good++;
    }else missing('btc_macro',raw.btc_macro_at_entry!=='UNKNOWN'||raw.btc_alignment_at_entry!=='UNKNOWN'||!!btcSource);
    const alphaSource=source('relative_alpha'),label=raw.relative_label;
    const strength=id.side===1?label==='LEADER':label==='LAGGARD';
    if(alphaSource&&LABELS.has(label)&&label!=='UNKNOWN'&&LABELS.has(raw.relative_absolute_label)&&
      raw.is_leader===(label==='LEADER')&&raw.directional_strength===strength){
      receipt.relative_label=label;receipt.relative_absolute_label=raw.relative_absolute_label;
      receipt.is_leader=raw.is_leader;receipt.directional_strength=strength;
      receipt.relative_cross_rank=Number.isSafeInteger(raw.relative_cross_rank)&&raw.relative_cross_rank>0&&raw.relative_cross_rank<=30?raw.relative_cross_rank:null;
      receipt.source.relative_alpha=alphaSource;good++;
    }else missing('relative_alpha',label!=='UNKNOWN'||raw.is_leader!==null||raw.directional_strength!==null||!!alphaSource);
    const smtSource=source('smt');
    if(smtSource&&['ALIGNED','OPPOSITE','NO_SIGNAL'].includes(raw.smt_status)&&raw.smt_aligned===(raw.smt_status==='ALIGNED')){
      receipt.smt_status=raw.smt_status;receipt.smt_aligned=raw.smt_aligned;receipt.source.smt=smtSource;good++;
    }else missing('smt',raw.smt_status!=='UNKNOWN'||raw.smt_aligned!==null||!!smtSource);
    const status=good===3?'OBSERVED':good?'PARTIAL':'UNKNOWN';
    // An unknown/partial receipt cannot silently promote additional fields.
    // Treat mismatched completeness or an inconsistent native envelope as missing.
    if(raw.status==='UNKNOWN'&&good||raw.status==='PARTIAL'&&good===3){
      out[key]=unknown(id,'INVALID_CONTEXT_STATUS');continue;
    }
    receipt.status=status;
    receipt.reason=status==='OBSERVED'?null:(invalid||raw.status!==status?'INVALID_OR_STALE_FIELD_EVIDENCE':
      (code(raw.reason)||'PARTIAL_CONTEXT'));
    out[key]=receipt;
  }
  return out;
}

const SESSION='ALFA_PAPER_CLEAN_START_20261228_V3_500';
const HF='HIGH_FREQ_PAPER_V1';
const BASE=new Set(['BREAKOUT_RETEST','LIQUIDITY_SWEEP','SMC_FVG','SMC_ORDER_BLOCK','SMC_SWEEP_MSS']);
const ICT=new Set(['ICT_BREAKER_BLOCK','ICT_MITIGATION_BLOCK','ICT_REJECTION_BLOCK','ICT_FALSE_FLAG']);
const GROUPS={execution:['MARKET','LIMIT','UNKNOWN'],btc:['WITH','AGAINST','NEUTRAL','UNKNOWN'],family:['BASE','ICT','UNKNOWN']};
const empty=()=>({n:0,wins:0,losses:0,breakeven:0,net_usd:0});
const finite=x=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=1e12;
const add=(group,pnl)=>{
  group.n++;if(pnl>0)group.wins++;else if(pnl<0)group.losses++;else group.breakeven++;
  group.net_usd+=pnl;
};
const flush=group=>{group.net_usd=Math.round((group.net_usd+Number.EPSILON)*100)/100;if(Object.is(group.net_usd,-0))group.net_usd=0;};
const classifyFamily=row=>{
  if(row.route_name&&row.v167_route&&row.route_name!==row.v167_route)return 'UNKNOWN';
  const r=row.route_name||row.v167_route;
  return BASE.has(r)?'BASE':ICT.has(r)?'ICT':'UNKNOWN';
};
export function projectPaperSample(summary,rows,epoch,asof,historyComplete){
  const session=summary?.financial_session?.id,start=summary?.started_ts;
  if(session!==SESSION||!clock(start)||!clock(asof)||start>asof)return undefined;
  const hfWitness=summary?.clean_profile?.hf_funded_collateral_policy;
  // A pre-HF 500-USDT session cannot establish an observed zero for HF.
  // Native profile witness or a historical HF receipt is required.
  if(!(hfWitness?.version==='ALFA_HF_FUNDED_COLLATERAL_V1'&&hfWitness.scope==='REGISTERED_HF_ONLY')&&
    !rows?.some?.(r=>r?.entry_profile===HF))return undefined;
  const header={version:'ALFA_HF_SAMPLE_VIEW_V1',session_id:session,profile:HF,asof_ts:asof,minimum:20,target:30};
  if(epoch===null||!Array.isArray(rows))return {...header,status:'UNKNOWN',reason:'UNVERIFIED_EVALUATION_EPOCH'};
  const scope=epoch===undefined?start:epoch.started_ts;
  if(!clock(scope)||scope<start||scope>asof)return {...header,status:'UNKNOWN',reason:'UNVERIFIED_SESSION_SCOPE'};
  const result={...header,scope_started_ts:scope,...(epoch?.id?{evaluation_epoch_id:epoch.id}:{}),
    status:'COMPLETE',total:empty(),
    ...Object.fromEntries(Object.entries(GROUPS).map(([k,ks])=>[k,Object.fromEntries(ks.map(v=>[v,empty()]))])),
    excluded:{outside_scope:0,manual:0,manual_outside_scope:0,other_profile:0,unknown_origin:0,ambiguous:0,duplicates:0,conflicts:0}};
  const byId=new Map(),conflicts=new Set();
  // Rows are the bounded, sanitized closed ledger BEFORE display dedup. The
  // identity is independent of close_ts, so contradictory repeated closes
  // cannot contribute twice (or be silently selected as a profitable version).
  for(const row of rows.slice(0,120)){
    if(!clock(row?.opened_ts)||!clock(row.closed_ts)||row.closed_ts<row.opened_ts||row.closed_ts>asof||
       ![-1,1].includes(row.side)||!finite(row.net_usd)||!finite(row.entry)||row.entry<=0||typeof row.symbol!=='string'){
      result.excluded.ambiguous++;continue;
    }
    const key=JSON.stringify([row.symbol,row.side,row.opened_ts,row.entry]);
    const shape=JSON.stringify([row.closed_ts,row.placed_ts,row.net_usd,row.entry_profile,row.close_origin,row.reason,
      paperOrderType(row),row.v167_route,row.route_name,row.entry_context?.btc_alignment_at_entry,row.entry_context?.status]);
    if(byId.has(key)){
      if(byId.get(key).shape===shape)result.excluded.duplicates++;
      else conflicts.add(key);
    }else byId.set(key,{row,shape});
  }
  result.excluded.conflicts=conflicts.size;
  for(const [id,{row}] of byId){
    if(conflicts.has(id))continue;
    if(row.opened_ts<=scope||row.closed_ts<=scope){result.excluded.outside_scope++;
      if(row.close_origin==='MANUAL'||row.reason==='MANUAL_CLOSE')result.excluded.manual_outside_scope++;continue;}
    if(row.close_origin==='MANUAL'||row.reason==='MANUAL_CLOSE'){result.excluded.manual++;continue;}
    if(row.close_origin!=='BOT'){result.excluded.unknown_origin++;continue;}
    if(row.entry_profile!==HF){result.excluded.other_profile++;continue;}
    if(!clock(row.placed_ts)||row.placed_ts>row.opened_ts){result.excluded.ambiguous++;continue;}
    if(row.placed_ts<scope){result.excluded.outside_scope++;continue;}
    const btc=row.entry_context?.receipt_origin==='NATIVE'&&
      ['WITH','AGAINST','NEUTRAL'].includes(row.entry_context?.btc_alignment_at_entry)?row.entry_context.btc_alignment_at_entry:'UNKNOWN';
    add(result.total,row.net_usd);add(result.execution[paperOrderType(row)],row.net_usd);
    add(result.family[classifyFamily(row)],row.net_usd);add(result.btc[btc],row.net_usd);
  }
  for(const group of [result.total,...Object.values(result.execution),...Object.values(result.btc),...Object.values(result.family)])flush(group);
  if(historyComplete!==true||result.excluded.ambiguous||result.excluded.conflicts||result.excluded.unknown_origin){
    result.status='PARTIAL';result.reason='INCOMPLETE_OR_AMBIGUOUS_LEDGER';
  }
  return result;
}
