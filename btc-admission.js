// Read-only admission-time BTC observations. No fetching, trading, or inference
// from current BTC or v178_context.btc_side (pressure, not Macro).
const SESSION='ALFA_PAPER_CLEAN_START_20261228_V3_500';
const HF='HIGH_FREQ_PAPER_V1';
const ROUTES=new Set(['BREAKOUT_RETEST','LIQUIDITY_SWEEP','SMC_FVG','SMC_ORDER_BLOCK','SMC_SWEEP_MSS',
  'ICT_BREAKER_BLOCK','ICT_MITIGATION_BLOCK','ICT_REJECTION_BLOCK','ICT_FALSE_FLAG']);
const MACRO=new Map([['BULLISH',1],['BEARISH',-1],['NEUTRAL',0]]);
const clock=x=>Number.isSafeInteger(x)&&x>=1577836800000&&x<4102444800000;
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const sourceSHA=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const LIMIT=256, KEY='alfa_btc_admission_receipts_v1';
// Minimal derived evidence only, not runtime snapshots or raw receipt data.
// Each source commit contains the exact matching slot, HF geometry, sizing
// witness, confirmed native decision clock, and contemporaneous BTC Macro.
const INITIAL=Object.freeze([
  {
    "symbol": "ETH_USDT",
    "side": -1,
    "entry": 1548.68,
    "placed_ts": 1798544629642,
    "v167_route": "SMC_FVG",
    "entry_profile": "HIGH_FREQ_PAPER_V1",
    "session": "ALFA_PAPER_CLEAN_START_20261228_V3_500",
    "scan_started_ts": 1798544615248,
    "generation_ts": 1798544626686,
    "decision_ts": 1798544626686,
    "macro_state": "BEARISH",
    "macro_side": -1,
    "source_kind": "IMMUTABLE_COMMIT",
    "source_sha": "39ab5719d4b3626b48107834bd3ba798c98ba744",
    "order_type": "MARKET"
  },
  {
    "symbol": "LINK_USDT",
    "side": 1,
    "entry": 7.502,
    "placed_ts": 1798556515831,
    "v167_route": "SMC_ORDER_BLOCK",
    "entry_profile": "HIGH_FREQ_PAPER_V1",
    "session": "ALFA_PAPER_CLEAN_START_20261228_V3_500",
    "scan_started_ts": 1798556500993,
    "generation_ts": 1798556513119,
    "decision_ts": 1798556513119,
    "macro_state": "BEARISH",
    "macro_side": -1,
    "source_kind": "IMMUTABLE_COMMIT",
    "source_sha": "f207a6aa58a794becac049c5ecce22eff67a0b95",
    "order_type": "LIMIT"
  },
  {
    "symbol": "NEAR_USDT",
    "side": 1,
    "entry": 2.245,
    "placed_ts": 1798567434532,
    "v167_route": "SMC_FVG",
    "entry_profile": "HIGH_FREQ_PAPER_V1",
    "session": "ALFA_PAPER_CLEAN_START_20261228_V3_500",
    "scan_started_ts": 1798567420023,
    "generation_ts": 1798567431633,
    "decision_ts": 1798567431633,
    "macro_state": "BEARISH",
    "macro_side": -1,
    "source_kind": "IMMUTABLE_COMMIT",
    "source_sha": "84351868c9b198fca2bda10a28c6ae42a0012ae5",
    "order_type": "LIMIT"
  }
]);
const orderType=x=>{const o=x?.order_type??x?.route;return ['MARKET','LIMIT'].includes(o)&&(!x?.order_type||!['MARKET','LIMIT'].includes(x?.route)||x.order_type===x.route)?o:null;};
function identity(x,session){
  if(session!==SESSION||!record(x)||!/^[A-Z0-9]{2,18}_USDT$/.test(x.symbol)||x.symbol==='BTC_USDT'||
    ![-1,1].includes(x.side)||typeof x.entry!=='number'||!Number.isFinite(x.entry)||x.entry<=0||x.entry>1e12||
    !clock(x.placed_ts)||!orderType(x)||x.entry_profile!==HF||!ROUTES.has(x.v167_route))return null;
  return [session,x.symbol,x.side,x.entry,x.placed_ts,x.v167_route,x.entry_profile,orderType(x)].join('|');
}
function checkedReceipt(x){
  if(!identity(x,x?.session)||!clock(x.generation_ts)||!clock(x.scan_started_ts)||x.decision_ts!==x.generation_ts||
    x.scan_started_ts>x.generation_ts||x.generation_ts-x.scan_started_ts>120000||
    x.placed_ts<x.generation_ts||x.placed_ts-x.generation_ts>30000||
    !MACRO.has(x.macro_state)||MACRO.get(x.macro_state)!==x.macro_side||
    !['IMMUTABLE_COMMIT','OBSERVED_CYCLE'].includes(x.source_kind)||
    (x.source_kind==='IMMUTABLE_COMMIT'?!sourceSHA(x.source_sha):Object.hasOwn(x,'source_sha')))return null;
  const keys=['session','symbol','side','entry','placed_ts','v167_route','entry_profile','order_type','scan_started_ts','generation_ts','decision_ts','macro_state','macro_side','source_kind'];
  return {...Object.fromEntries(keys.map(k=>[k,x[k]])),...(x.source_kind==='IMMUTABLE_COMMIT'?{source_sha:x.source_sha}:{})};
}
function nativeReceipt(raw,a){
  const session=raw?.main_summary?.financial_session?.id, generation=raw?.updated_ts;
  // Nominal scan update precedes JIT and admission timestamps by a few seconds.
  // Exact native HF geometry + pilot decision + sizing witness all bind this
  // entry to the same generation; timestamps near a later scan are NOT enough.
  const w=a?.sizing?.primary_leverage_witness,c=w?.candidate,g=c?.alfa_high_freq_geometry;
  if(!identity(a,session)||!['OPEN','PENDING_LIMIT'].includes(a.phase)||
    a.v178_context?.alt_trend_paper_pilot?.decision_ts!==generation||
    a.v178_context?.alt_trend_paper_pilot?.status!=='PASSED_ADMISSION_FILTER'||
    w?.verified_ts!==a.placed_ts||g?.version!==HF||g?.decision_ms!==generation||
    !c||c.symbol!==a.symbol||c.side!==a.side||c.entry!==a.entry||c.v167_route!==a.v167_route||c.order_type!==orderType(a)||
    !a.signal_id||c.signal_id!==a.signal_id||!a.signal_event_key||c.signal_event_key!==a.signal_event_key||
    raw?.btc_macro?.symbol!=='BTC_USDT')return null;
  return checkedReceipt({session,symbol:a.symbol,side:a.side,entry:a.entry,placed_ts:a.placed_ts,
    v167_route:a.v167_route,entry_profile:a.entry_profile,order_type:orderType(a),scan_started_ts:raw.scan_started_ts,
    generation_ts:generation,decision_ts:generation,macro_state:raw.btc_macro.state,macro_side:raw.btc_macro.side,
    source_kind:'OBSERVED_CYCLE'});
}
const same=(a,b)=>a.generation_ts===b.generation_ts&&a.macro_state===b.macro_state&&a.macro_side===b.macro_side;
function equivalentIdentityKey(k){
  if(typeof k!=='string'||k.length>250)return false;
  const [session,symbol,side,entry,placed_ts,v167_route,entry_profile,order_type,...rest]=k.split('|');
  return !rest.length&&identity({symbol,side:Number(side),entry:Number(entry),placed_ts:Number(placed_ts),v167_route,entry_profile,order_type},session)===k;
}
// Browser cache contains only bounded public derived observations. Missing,
// invalid, conflicting or not-seen entries are never reclassified from newer BTC.
// Storage is optional; the live reader can capture future verified generations
// and reuse their receipts for subsequent reloads/closures in that browser.
export function createBtcAdmissionLedger({storage=null}={}){
  const seeds=new Map(INITIAL.map(x=>[identity(x,x.session),checkedReceipt(x)]));
  const observed=new Map(), conflicts=new Set();
  function remember(r){
    const k=identity(r,r?.session);if(!k||!r)return false;
    const fixed=seeds.get(k);if(fixed)return false; // immutable receipt wins over any untrusted cache
    if(conflicts.has(k))return false;
    const old=observed.get(k);
    if(old){
      if(same(old,r))return false;
      observed.delete(k);conflicts.add(k);
      if(conflicts.size>LIMIT)conflicts.delete(conflicts.values().next().value);
      return true;
    }
    observed.set(k,r);
    if(observed.size>LIMIT)observed.delete(observed.keys().next().value);
    return true;
  }
  try {
    const payload=storage?.getItem(KEY);
    if(typeof payload==='string'&&payload.length<=200000){
      const z=JSON.parse(payload);
      if(z?.version===1&&Array.isArray(z.rows)&&z.rows.length<=LIMIT&&Array.isArray(z.conflicts)&&z.conflicts.length<=LIMIT){
        for(const k of z.conflicts)if(equivalentIdentityKey(k)&&!seeds.has(k))conflicts.add(k);
        for(const x of z.rows){const r=checkedReceipt(x);if(r?.source_kind==='OBSERVED_CYCLE')remember(r);}
      }
    }
  } catch {} // storage unavailable/corrupt: no new provenance
  function capture(raw){
    let changed=false;
    // Only projectAtlasData invokes capture, after the complete public runtime
    // and native PAPER schema have been accepted. Do not inspect raw history
    // or read any other source to infer placement-time BTC.
    for(const k of ['oil_slot','cm_slot','metal_slot']){
      const s=raw?.[k],rows=Array.isArray(s?.active_positions)?s.active_positions:[s?.active];
      for(const a of rows.slice(0,30)){const r=nativeReceipt(raw,a);if(r&&remember(r))changed=true;}
    }
    if(changed)try{storage?.setItem(KEY,JSON.stringify({version:1,rows:[...observed.values()],conflicts:[...conflicts]}));}catch{}
  }
  function lookup(row,session){
    const key=identity(row,session);if(!key)return undefined;
    const r=seeds.get(key)||(!conflicts.has(key)?observed.get(key):null);
    if(!r)return undefined;
    const relation=r.macro_side===0?'NEUTRAL':r.macro_side===row.side?'WITH':'AGAINST';
    return {relation,macro_state:r.macro_state,macro_side:r.macro_side,decision_ts:r.decision_ts,
      generation_ts:r.generation_ts,source_kind:r.source_kind,...(r.source_sha?{source_sha:r.source_sha}:{})};
  }
  return {capture,lookup};
}
