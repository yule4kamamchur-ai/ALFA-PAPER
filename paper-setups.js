// Display only the versioned native allowlist; never infer PAPER admission from
// the legacy quarantine registry. The latter is used solely for status labels.
const PROFILE = 'ALFA_CLEAN_PROFILE_V1';
const ECONOMICS = 'ALFA_PRIMARY_CLEAN_COST_ROUNDING_V2';
const BASELINE = new Set(['BREAKOUT_RETEST','LIQUIDITY_SWEEP','SMC_FVG','SMC_ORDER_BLOCK','SMC_SWEEP_MSS']);
const ICT = new Set(['ICT_BREAKER_BLOCK','ICT_MITIGATION_BLOCK','ICT_REJECTION_BLOCK','ICT_FALSE_FLAG']);
const KNOWN = new Set([...BASELINE,...ICT]);
export function projectCleanProfile(value) {
  if (!value || typeof value!=='object' || Array.isArray(value) || value.version !== PROFILE || !Array.isArray(value.allowed_routes) ||
      value.allowed_routes.length > KNOWN.size ||
      !Array.from(value.allowed_routes).every(x=>KNOWN.has(x)) ||
      new Set(value.allowed_routes).size !== value.allowed_routes.length) return null;
  // Native ICT routes are serialized only in the protected HIGH_FREQ
  // + clean economics V2 scope. A nine-route (or smaller ICT subset)
  // snapshot without that exact witness is inconsistent, not active.
  // Baseline-only legacy profiles retain their existing independent status.
  const economicsConfirmed=value.economics_policy===ECONOMICS && value.gross_rr_floor_low_cost===1.70 &&
     value.max_native_cost_r===.12 && value.exception_max_all_in_usd===8.25 &&
     value.max_risk_usd===7.50 && value.target_risk_usd===4.50;
  if(value.allowed_routes.some(r=>ICT.has(r))&&!economicsConfirmed)return null;
  const out={version:PROFILE, allowed_routes:[...value.allowed_routes]};
  if(economicsConfirmed){
    Object.assign(out,{economics_policy:ECONOMICS,gross_rr_floor_low_cost:1.70,
      max_native_cost_r:.12,exception_max_all_in_usd:8.25,max_risk_usd:7.50,target_risk_usd:4.50});
  }
  return out;
}
const PASSIVE_TYPES=Object.freeze(['SMT','LIQUIDITY_VOID','PROPULSION','TRAPS']);
export function paperSetupsView(profile, monitor, passiveEvidence) {
  const clean=projectCleanProfile(profile);
  if (!clean) return null;
  const listed=Array.isArray(monitor?.routes)?monitor.routes:[];
  const quarantined=Array.isArray(monitor?.quarantined_routes)?monitor.quarantined_routes:null;
  const rows=clean.allowed_routes.map(route=>{
    // Native BREAKOUT_RETEST is the causally verified subset of LOCAL_M5_BOS.
    const underlying=route==='BREAKOUT_RETEST'?'LOCAL_M5_BOS':route;
    const receipt=listed.find(r=>r?.route===route)??listed.find(r=>r?.route===underlying);
    const blocked=quarantined?.includes(route)||quarantined?.includes(underlying)||receipt?.in_quarantine===true||receipt?.health==='SHADOW_QUARANTINE';
    const status=blocked?'QUARANTINE':quarantined&&receipt?.in_quarantine===false?'NON_QUARANTINE':'UNKNOWN';
    return {route,status};
  });
  const ictCount=rows.filter(r=>ICT.has(r.route)).length;
  // Positive proof only; absent ICT routes do not prove HIGH_FREQ OFF.
  const passiveEvidenceCount=PASSIVE_TYPES.filter(k=>Array.isArray(passiveEvidence)&&passiveEvidence.includes(k)).length;
  return {count:rows.length,baselineCount:rows.length-ictCount,ictCount,highFreqConfirmed:ictCount>0?true:null,
    passiveEvidenceCount,passiveTypeCount:PASSIVE_TYPES.length,
    rows,quarantined:rows.filter(r=>r.status==='QUARANTINE').length,
    outside:rows.filter(r=>r.status==='NON_QUARANTINE').length,unknown:rows.filter(r=>r.status==='UNKNOWN').length};
}

export function paperEconomicsLabel(profile) {
  const p=projectCleanProfile(profile);
  if(p?.economics_policy!==ECONOMICS)return 'Умовний режим RR/ризику: не підтверджено';
  return 'Умовний режим PAPER · звичайний Gross RR ≥ 2.00; від 1.70 лише за підтвердженого максимуму витрат SL/TP ≤ 0.12 R та природного TP без підгонки (показник витрат без дод. стресу/funding). '+
    'Ризик: ціль 4.50, звичайний плановий збиток з усіма витратами ≤ 7.50 USDT; до 8.25 USDT з усіма витратами лише мінімальний виняток округлення/витрат (валовий збиток ≤ 7.50 USDT); портфель ≤ 15 USDT. Інші гейти незмінні.';
}
