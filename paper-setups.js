// Display only the versioned native allowlist; never infer PAPER admission from
// the legacy quarantine registry. The latter is used solely for status labels.
const PROFILE = 'ALFA_CLEAN_PROFILE_V1';
const KNOWN = new Set(['BREAKOUT_RETEST','LIQUIDITY_SWEEP','SMC_FVG','SMC_ORDER_BLOCK','SMC_SWEEP_MSS']);
export function projectCleanProfile(value) {
  if (!value || value.version !== PROFILE || !Array.isArray(value.allowed_routes) ||
      value.allowed_routes.length > KNOWN.size ||
      !value.allowed_routes.every(x=>KNOWN.has(x)) ||
      new Set(value.allowed_routes).size !== value.allowed_routes.length) return null;
  return {version:PROFILE, allowed_routes:[...value.allowed_routes]};
}
export function paperSetupsView(profile, monitor) {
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
  return {count:rows.length,rows,quarantined:rows.filter(r=>r.status==='QUARANTINE').length,
    outside:rows.filter(r=>r.status==='NON_QUARANTINE').length,unknown:rows.filter(r=>r.status==='UNKNOWN').length};
}
