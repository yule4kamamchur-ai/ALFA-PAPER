import { projectEntryContexts, projectPaperSample, paperOrderType } from '../paper-entry-context.js?v=20261230-entry-context-1';
import { createBtcAdmissionLedger } from '../btc-admission.js?v=20261230-entry-context-1';
import { projectCleanProfile } from '../paper-setups.js?v=20261230-entry-context-1';
import { projectEvaluationEpoch } from '../evaluation-epoch.js?v=20270102-capital-adjustment-1';
import { projectStrategyComparison } from '../strategy-comparison.js?v=20261226-comparison-2';
/* ALFA PAPER → read-only Atlas view. No raw-object forwards, market hooks, or delivery state. */
export const MAX_PAIRS = 30;
const PAPER_V3_SESSION = "ALFA_PAPER_CLEAN_START_20261228_V3_500";
// Allow only the explicitly verified clean 500-USDT V3 session. Legacy
// 100-USDT generations can predate financial_session metadata. This is a
// read-only projection check, not a capital migration or ledger adjustment.
export function isSupportedPaperSession(summary) {
  const session=summary?.financial_session;
  if(summary?.initial_deposit===100)return session?.id!==PAPER_V3_SESSION;
  if(summary?.initial_deposit!==500||session?.id!==PAPER_V3_SESSION||
     session.starting_balance_usdt!==500||session.prior_history_preserved!==true)return false;
  const t=session.started_ts;
  return Number.isSafeInteger(t)&&t>=1577836800000&&t<4102444800000&&
    t===summary.started_ts&&Number.isSafeInteger(summary.asof_ts)&&t<=summary.asof_ts;
}
export const isPaperSymbol = s => typeof s==="string" && s!=="BTC_USDT" && /^[A-Z0-9]{2,18}_USDT$/.test(s);
// Historical records can outlive membership. Never take subscriptions from the radar.
const historical = ["SOL_USDT","LINK_USDT","LTC_USDT","APT_USDT","ORDI_USDT","SUI_USDT","NEAR_USDT",
                    "ETH_USDT","XRP_USDT","DOGE_USDT","BNB_USDT","AVAX_USDT"];
function alfaAtlasProjection(snapshot,btcLedger=createBtcAdmissionLedger()) {
  const roster=snapshot?.universe?.active_symbols;
  const financialSession=snapshot?.main_summary?.financial_session?.id;
  if(roster!==undefined && (!Array.isArray(roster)||!roster.length||roster.length>MAX_PAIRS||
      !roster.every(isPaperSymbol)||new Set(roster).size!==roster.length))throw Error("invalid_alfa_universe");
  const coins=new Set([...historical,...(roster||[])]);
  const obj = x => x && typeof x === "object" && !Array.isArray(x) ? x : {};
  const own = (x,k) => Object.hasOwn(x,k) ? x[k] : undefined;
  const row = (x, names, conv) => {
    const out = {};
    for (const k of names.split(" ")) {
      const v = own(obj(x),k), a = conv(v,k);
      if (a !== undefined) out[k]=a;
    }
    return out;
  };
  const list = x => Array.isArray(x) ? x : [];
  const n = x => x === null ? null : typeof x === "number" && Number.isFinite(x) && Math.abs(x)<=1e15 ? x : undefined;
  const p = x => n(x)>0 ? x : undefined;
  const ts = x => Number.isSafeInteger(x)&&x>=1577836800000&&x<4102444800000 ? x : undefined;
  const t = x => typeof x === "string" ? x.replace(/[<>&"'\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,c=>({'"':"”","'":"’","&":"＋","<":"‹",">":"›"}[c]||" ")).slice(0,350) : undefined;
  const b = x => typeof x==="boolean" ? x : undefined;
  const k = x => typeof x==="string"&&/^[A-Z0-9_]{1,100}$/.test(x) ? x : undefined;
  const symbol=x=>coins.has(x)?x:undefined;
  const phase=x=>["OPEN","PENDING_LIMIT","READY"].includes(x)?x:undefined;
  const codeList=(x,cap=24)=>list(x).filter(v=>k(v)).slice(0,cap);
  const ns = (x,keys) => row(x,keys,n);
  const bs = (x,keys) => row(x,keys,b);
  const ss = (x,keys) => row(x,keys,t);
  const ks = (x,keys) => row(x,keys,k);
  const times = (x,keys,asof) => row(x,keys,v=>ts(v)&&v<=asof ? v : undefined);
  const count=x=>Number.isSafeInteger(x)&&x>=0&&x<=1e8?x:undefined;
  const sized=x=>({...ns(x,"deposit_usdt position_usdt effective_leverage contract_size contracts contract_step portfolio_reserved_risk_usd risk_usd v168_net_tp_usd target_profit_usd v168_margin_usd v168_leverage v168_reserved_margin_usd v168_planned_loss_cost_usd v168_planned_tp_cost_usd v168_net_rr_usd primary_margin_ceiling_usdt primary_funded_free_collateral_usdt sl_pct tp_pct"),...ks(x,"primary_allocation_mode"),...bs(x,"portfolio_capped")});
  const child=(out,key,v)=>{if(v&&Object.keys(v).length)out[key]=v;};
  const validId=(x)=>x&&Number.isSafeInteger(x)&&x>0;
  const tradeKey=a=>{
    if(!symbol(a.symbol)||!validId(a.opened_ts)||![-1,1].includes(a.side)||!p(a.entry)) return undefined;
    // Public, deterministic display identity. Never copy source trade/signal/account IDs.
    return ["ALFA",a.symbol,a.side,a.opened_ts,a.entry].join(":");
  };
  const decision=(x,asof)=>({...ks(x,"state reason next_action structure m5_direction m15_direction h1_direction"),
    ...ns(x,"m5_direction m15_direction h1_direction early_stop applied_stop exit_boundary be_target_net_r"),
    ...bs(x,"confirmed_exit stop_tightened origin_break anchor_break pivot_break support_reaction"),
    ...times(x,"asof_ts evidence_bar_end_ts executed_ts execution_quote_ts",asof)});
  const runner=(x,asof)=>{
    const out={...ks(x,"impulse"),...ns(x,"protected_net_usd retention_actual_pct retention_target_pct"),
      ...bs(x,"retention_shortfall initial_target_reached exit_pending"),...times(x,"asof_ts decision_ts decision_quote_ts",asof)};
    const z=obj(x).next_target;
    if(p(z?.low)&&p(z?.high)&&z.low<=z.high) out.next_target={low:z.low,high:z.high,projected:b(z.projected)};
    return out;
  };
  const alert=(x,asof)=>({...ks(x,"code"),...ss(x,"level title_ua detail_ua"),...times(x,"ts",asof)});
  const sizingKeys="position_usdt risk_usd leverage contracts";
  function position(input,asof){
    const x=obj(input), sym=symbol(x.symbol);
    if(!sym||![-1,1].includes(x.side)||!["OPEN","PENDING_LIMIT"].includes(x.phase)||!p(x.entry))return null;
    const a={symbol:sym,phase:phase(x.phase),side:x.side,entry:x.entry,
      ...ns(x,"tick stop initial_stop tp be_trigger rr risk pnl_usd pnl_r current_price peak_r v177_reversal_risk v177_distal_entry v177_prox_entry v168_locked_profit_usd profit_lock_trigger_price profit_lock_trigger_r profit_lock_peak_r exit_fee_rate fee_rate exit_slip_rate slippage_rate spread_cost_rate time_stop_countdown_min funding_pct"),
      ...bs(x,"be_armed v171_runner v177_two_step_limit stale_tightened grandfathered_5_7"),
      ...ks(x,"order_type entry_profile v167_route route_name alpha_profile v171_asset_class v1713_release_status v177_limit_stage"),
      ...ss(x,"setup_ua setup label side_ua regime"),...times(x,"opened_ts placed_ts stop_effective_ts v177_reversal_risk_ts quote_ts",asof)};
    if(a.phase==="OPEN"&&!a.opened_ts||a.phase==="PENDING_LIMIT"&&!a.placed_ts)return null;
    if(a.phase==="PENDING_LIMIT"&&ts(x.expires_ts)&&x.expires_ts>a.placed_ts&&x.expires_ts<=a.placed_ts+86_400_000) a.expires_ts=x.expires_ts;
    child(a,"btc_at_admission",btcLedger.lookup(x,financialSession));
    Object.assign(a,projectEntryContexts(x,asof));
    child(a,"sizing",sized(x.sizing));child(a,"action_alert",alert(x.action_alert,asof));
    child(a,"v1715_decision",decision(x.v1715_decision,asof));child(a,"v1713_runner_state",runner(x.v1713_runner_state,asof));
    const id=tradeKey(a);if(id)a.trade_id=id;
    return a;
  }
  const alpha=x=>({...ks(x,"label absolute_label"),...ns(x,"cross_rank alpha_30m_pct alpha_1h_pct alpha_4h_pct alpha_24h_pct pullback_resilience_pct corr_btc beta"),...bs(x,"available")});
  const pressure=x=>({...ks(x,"status pressure_cause"),...ss(x,"label_ua"),...ns(x,"level pressure_side ret_15m ret_1h ret_4h z_15m z_1h z_4h vwap_dist_pct breadth"),...bs(x,"enabled hard_veto_released allow_counter_market allow_counter_limit")});
  function bars(rows,step,cap,asof){
    const data=new Map(), invalid=new Set();
    for(const v of list(rows).slice(-300)){
      const c=obj(v), {t,o,h,l}=c, close=c.c;
      if(!Number.isSafeInteger(t)||!ts(t*1000)||t%step!==0||(t+step)*1000>asof||![o,h,l,close].every(p)||l>Math.min(o,close)||h<Math.max(o,close))continue;
      const old=data.get(t);if(old&&(old.o!==o||old.h!==h||old.l!==l||old.c!==close))invalid.add(t);
      data.set(t,{t,o,h,l,c:close});
    }
    return [...data.values()].filter(x=>!invalid.has(x.t)).sort((a,b)=>a.t-b.t).slice(-cap);
  }
  function instrument(input,asof,bySymbol,rawBySymbol,scanStarted) {
    const x=obj(input), sym=symbol(x.symbol);
    if(!sym)return null;
    const out={symbol:sym,short:sym.replace("_USDT",""),
      ...ss(x,"label cluster cluster_ua side_ua status_ua setup setup_ua reason_ua family trade_quality funding_regime geometry_reason"),
      ...ks(x,"status order_type v167_route research_variant main_profile v1713_release_status"),
      ...ns(x,"price tick change_24h_pct wave_side observed_wave_side side entry stop initial_stop tp rr min_rr be_trigger score candidate_count opportunity_rank v168_locked_profit_usd profit_lock_trigger_price profit_lock_trigger_r profit_lock_peak_r"),
      ...bs(x,"quote_valid analysis_fresh valid v171_runner be_armed grandfathered_5_7 stale_tightened v177_two_step_limit"),
      ...times(x,"quote_ts opened_ts placed_ts stop_effective_ts",asof),
      chart_candles_1m:bars(x.chart_candles_1m,60,100,asof),candles_5m:bars(x.candles_5m,300,80,asof),
      candles_15m:bars(x.candles_15m,900,80,asof),chart_candles_4h:bars(x.chart_candles_4h,14400,100,asof)};
    if(!out.label)out.label=sym;
    const step=phase(x.phase);if(step)out.phase=step;
    if(!["IN_TRADE","READY","WATCH","WAIT","LOCKED","BLOCKED","STALE"].includes(out.status))out.status="WATCH";
    out.rejection_codes=codeList(x.rejection_codes);
    child(out,"relative_alpha",alpha(x.relative_alpha));
    child(out,"limit_cancelled",{...ks(x.limit_cancelled,"reason"),...row(x.limit_cancelled,"replacement_symbol",symbol)});
    child(out,"v168_best_potential",{...ns(x.v168_best_potential,"tp net_tp_usd planned_loss_usd"),...ks(x.v168_best_potential,"money_basis")});
    const primary=bySymbol.get(sym);
    const shared=(out.phase==="READY"||out.status==="READY")&&!out.research_variant;
    const active=out.status==="IN_TRADE"&&primary&&primary.phase===out.phase&&primary.side===out.side&&primary.entry===out.entry;
    if(active){
      // One authoritative primary PAPER slot, not the old dashboard’s raw shadow/legacy fallback.
      const {symbol:_symbol,...keep}=primary;
      Object.assign(out,keep);
      const raw=rawBySymbol?.get(sym),r=raw?.length===1?raw[0]:null;
      const sidePrice=primary.side===1?x.bid:x.ask;
      // Minimal display-only executable-side quote, same native instrument
      // and checked active mark. The raw BBO and diagnostics stay private.
      if(primary.phase==="OPEN"&&r?.phase==="OPEN"&&r.opened_ts===primary.opened_ts&&
         r.side===primary.side&&r.entry===primary.entry&&r.stop===primary.stop&&
         x.quote_valid===true&&ts(scanStarted)&&ts(x.quote_ts)&&x.quote_ts>=scanStarted&&x.quote_ts<=asof&&
         out.quote_ts===x.quote_ts&&r.v168_checked_quote_ts===x.quote_ts&&
         p(x.bid)&&p(x.ask)&&x.bid<=x.ask&&p(sidePrice)&&primary.current_price===sidePrice)
        out.risk_exit_quote={price:sidePrice,ts:x.quote_ts,kind:primary.side===1?"BID":"ASK"};
      if(!out.sizing)child(out,"sizing",sized(x.sizing));
      if(!out.v1715_decision)child(out,"v1715_decision",decision(x.v1715_decision,asof));
      if(!out.v1713_runner_state)child(out,"v1713_runner_state",runner(x.v1713_runner_state,asof));
      if(!out.action_alert)child(out,"action_alert",alert(x.action_alert,asof));
    }else if(shared){
      child(out,"sizing",sized(x.sizing));
    }else if(out.status==="IN_TRADE"&&!active){
      // Do not display an unmatched record as an authoritative open or pending position.
      out.status="WATCH";
      delete out.phase;delete out.entry;delete out.stop;delete out.tp;delete out.be_trigger;
    }
    return out;
  }
  function slot(raw,asof) {
    const x=obj(raw);
    const candidates=Array.isArray(x.active_positions)?x.active_positions:[x.active];
    const bySymbol=new Map();
    for(const y of candidates.slice(0,MAX_PAIRS)){const a=position(y,asof);if(a&&!bySymbol.has(a.symbol))bySymbol.set(a.symbol,a);}
    const all=[...bySymbol.values()];
    const primary=position(x.active,asof);
    const fn=z=>({...ns(z,"trades wins losses net_r net_usd"),...ss(z,"day")});
    return {occupied:all.length>0,active:primary&&bySymbol.get(primary.symbol)||all[0]||null,active_positions:all,daily:fn(x.daily),daily_all:fn(x.daily_all),history:[]};
  }
  function historyRow(input,asof){
    const x=obj(input),sym=symbol(x.symbol),opened=ts(x.opened_ts),closed=ts(x.closed_ts);
    if(!sym||!opened||!closed||closed<opened||closed>asof||![-1,1].includes(x.side)||!p(x.entry)||!p(x.exit)||typeof n(x.net_usd)!=="number")return null;
    const out={symbol:sym,side:x.side,entry:x.entry,exit:x.exit,opened_ts:opened,closed_ts:closed,net_usd:x.net_usd,
      ...ns(x,"net_r final_stop initial_stop tp tick"),...ks(x,"reason close_origin v167_route route_name entry_profile"),
      order_type:paperOrderType(x),...ss(x,"setup setup_ua reason_ua closed_kyiv opened_kyiv"),
      ...times(x,"stop_effective_ts placed_ts",asof)};
    out.trade_id=tradeKey(out);
    child(out,'btc_at_admission',btcLedger.lookup(x,financialSession));
    Object.assign(out,projectEntryContexts(x,asof));
    const audit=x.v1714_exit_evidence;
    child(out,"v1714_exit_evidence",{...ks(audit,"source"),...ns(audit,"low high close quote applied_stop"),...times(audit,"bar_start_ts quote_ts stop_effective_ts processed_at_ts",asof)});
    return out;
  }
  const routeInfo=x=>({...ks(x,"route health"),...ss(x,"reason_ua"),...bs(x,"preferred in_quarantine on_probation"),
    ...ns(x,"live_n live_wins live_avg_r live_sum_r shadow_after_n"),
    v180_rehabilitation:{...ks(x.v180_rehabilitation,"state"),...ns(x.v180_rehabilitation,"primary_closed")}});
  const qEvent=(x,asof)=>({...ks(x,"route event from_health to_health"),...ss(x,"kyiv event_ua detail_ua"),...times(x,"ts",asof)});
  function qmon(input,asof){
    const x=obj(input);
    return {...ns(x,"total_count active_count quarantined_count probation_count"),...ss(x,"updated_kyiv"),
      ...times(x,"updated_ts",asof),quarantined_routes:codeList(x.quarantined_routes,65),
      active_routes:codeList(x.active_routes,65),probation_routes:codeList(x.probation_routes,65),
      routes:list(x.routes).slice(0,65).filter(x=>k(x?.route)).map(routeInfo),
      events:list(x.events).slice(0,50).filter(x=>k(x?.route)&&k(x?.event)).map(x=>qEvent(x,asof))};
  }
  function notices(input,asof,started){
    const x=obj(input), map=new Map();
    for(const e of list(x.events).slice(-80)){
      if(!symbol(e?.symbol)||!ts(e.when)||e.when>asof||started&&e.when<started||!["entry","action","win","loss","neutral"].includes(e.kind))continue;
      const code=k(e.code), title=t(e.title),detail=t(e.detail);
      if(!code||!title||typeof detail!=="string")continue;
      const id=["ALFA",e.symbol,e.kind,code,e.when].join(":");
      map.set(id,{id,symbol:e.symbol,kind:e.kind,code,when:e.when,title,detail});
    }
    return {schema:1,asof_ts:asof,events:[...map.values()].sort((a,b)=>a.when-b.when)};
  }
  const sumKeys="balance_usdt equity_usdt realised_usdt policy_realised_usdt initial_deposit trades wins wr_pct pf risk_budget_usdt max_positions max_unprotected position_margin_usdt max_trade_risk_usdt free_slots protected_count unprotected_count margin_used_usdt free_margin_usdt reserved_usdt notional_cap_usdt weekly_closed_usdt open_count admissions";
  const policyKeys="reference_balance_usdt reference_max_risk_usdt reference_min_net_tp_usd reference_target_risk_usd min_risk_usd max_risk_usd risk_scale min_net_tp_usd target_risk_usd max_leverage min_leverage max_unprotected max_positions position_margin_usdt initial_balance_usdt trade_allocation_usdt actual_min_net_tp_usd actual_min_net_rr actual_min_gross_rr actual_max_net_rr collateral_slots";
  function project(raw,core) {
    const data=obj(raw), c=obj(core), marker=obj(data.alfa_runtime), m=obj(data.main_summary), h=obj(data.health), asof=ts(data.updated_ts);
    if(c.project!=="ALFA"||c.mode!=="PAPER"||c.schema_version!==1||marker.project!=="ALFA"||marker.mode!=="PAPER"||marker.schema!==1||
       m.mode!=="PAPER_SEPARATE_ACCOUNT"||!isSupportedPaperSession(m)||data.main_status!=="OK"||data.manual_control?.mode!=="DISABLED"||
       !asof||m.asof_ts!==asof||data.main_profile!=="V168_PROFIT_5_7"||data.exchange!=="MEXC"||
       !["OK","DEGRADED"].includes(h.status)||!(count(h.fresh_quotes)>0)||!(count(h.fresh_analysis_count)>0)) {
      throw new Error("invalid_alfa_atlas_snapshot");
    }
    btcLedger.capture(data);
    const slots=Object.fromEntries(["oil_slot","cm_slot","metal_slot"].map(z=>[z,slot(data[z],asof)]));
    const bySymbol=new Map(Object.values(slots).flatMap(s=>s.active_positions).map(x=>[x.symbol,x]));
    const rawBySymbol=new Map();
    for(const name of ["oil_slot","cm_slot","metal_slot"]){const raw=obj(data[name]);
      for(const r of (Array.isArray(raw.active_positions)?raw.active_positions:[raw.active]).slice(0,MAX_PAIRS)){
        if(!symbol(r?.symbol))continue;
        const rows=rawBySymbol.get(r.symbol)||[];rows.push(r);rawBySymbol.set(r.symbol,rows);
      }
    }
    const byPair=new Map();
    for(const x of list(data.instruments).slice(0,MAX_PAIRS)){
      const y=instrument(x,asof,bySymbol,rawBySymbol,data.scan_started_ts);
      if(y&&!byPair.has(y.symbol))byPair.set(y.symbol,y);
    }
    // Legacy snapshots have no universe. Modern snapshots define membership and ordering.
    const activeSymbols=roster ? [...roster] : [...byPair.keys()];
    if(!activeSymbols.some(s=>byPair.has(s)))throw new Error("no_alfa_assets");
    const used=new Set(activeSymbols);
    const instruments=activeSymbols.map(symbol=>byPair.get(symbol)??instrument({
      symbol,status:"STALE",quote_valid:false,analysis_fresh:false,reason_ua:"Немає даних сканера"
    },asof,bySymbol,rawBySymbol,data.scan_started_ts));
    const started=ts(m.started_ts)&&m.started_ts<=asof?m.started_ts:undefined;
    const closeMap=new Map(),sampleRows=[];
    for(const x of list(data.closed_history).slice(0,120)){
      const y=historyRow(x,asof);if(y&&(!started||y.closed_ts>=started)){sampleRows.push(y);closeMap.set(y.trade_id+":"+y.closed_ts,y);}
    }
    const closed=[...closeMap.values()].sort((a,b)=>b.closed_ts-a.closed_ts);
    const epoch=projectEvaluationEpoch(m,asof);
    const historyComplete=!!started&&count(m.trades)===closed.length&&closed.length===list(data.closed_history).length;
    const paperSample=projectPaperSample(m,sampleRows,epoch,asof,historyComplete);
    // The four ICT passive families are not entry routes. Presence of their
    // bounded tag records on actual HF admissions is evidence of recorded
    // telemetry, never a proof that all four flags are ON in the latest cycle.
    const passive=new Set();
    const statuses=new Set(["UNKNOWN","NO_SIGNAL","OBSERVED","NOT_OBSERVED","HELD","WEAKNESS"]);
    const hasStatus=v=>statuses.has(v?.status);
    const mark=x=>{
      if(x?.entry_profile!=="HIGH_FREQ_PAPER_V1"||![-1,1].includes(x.side)||!p(x.entry)||!ts(x.placed_ts))return;
      const q=x.ict_tags;
      if(hasStatus(q?.smt))passive.add("SMT");
      if(hasStatus(q?.liquidity_void))passive.add("LIQUIDITY_VOID");
      if(hasStatus(q?.propulsion))passive.add("PROPULSION");
      if(hasStatus(q?.traps)||hasStatus(q?.traps?.ICT_FALSE_TRENDLINE)||hasStatus(q?.traps?.ICT_FAKE_HS))passive.add("TRAPS");
    };
    for(const [sym,rows] of rawBySymbol)for(const x of rows){const y=bySymbol.get(sym);if(y&&y.side===x.side&&y.entry===x.entry&&y.placed_ts===x.placed_ts)mark(x);}
    for(const x of list(data.closed_history).slice(0,120))if(closed.some(r=>r.symbol===x?.symbol&&r.side===x.side&&r.entry===x.entry&&r.opened_ts===x.opened_ts&&r.closed_ts===x.closed_ts))mark(x);
    const passiveTypes=["SMT","LIQUIDITY_VOID","PROPULSION","TRAPS"].filter(k=>passive.has(k));
    const main_summary={mode:"PAPER_SEPARATE_ACCOUNT",asof_ts:asof,started_ts:started,...ns(m,sumKeys),
      ...(epoch!==undefined?{evaluation_epoch:epoch}:{}),
      ...(paperSample!==undefined?{paper_sample:paperSample}:{}),
      ...(m.clean_profile!==undefined?{clean_profile:projectCleanProfile(m.clean_profile)}:{}),
      ...(passiveTypes.length?{ict_passive_evidence:passiveTypes}:{}),
      ...(k(m.financial_session?.id)?{financial_session_id:k(m.financial_session.id)}:{}),
      ...(typeof n(m.scan_mdd_usdt)==="number"&&m.scan_mdd_usdt>=0?{scan_mdd_usdt:m.scan_mdd_usdt}:{}),
      ...bs(m,"allow_new quiet_hours_active weekly_full over_cap"),
      ...ss(m,"quiet_hours_window strategy_version risk_policy selection_policy potential_policy"),
      strategy_comparison:projectStrategyComparison(m.strategy_comparison,asof),
      asset_stats:Object.fromEntries(activeSymbols.map(s=>{
        const x=obj(m.asset_stats)[s];
        return [s,{...ns(x,"trades wins net_usd wr_pct pf"),...bs(x,"complete"),active:true}];
      }))};
    const btc={...ns(data.btc_macro,"price side bias_1h bias_15m vwap"),...ks(data.btc_macro,"state"),
      ...ss(data.btc_macro,"label_ua"),pressure:pressure(data.btc_macro?.pressure)};
    const stats=Object.fromEntries(["MANUAL","BOT"].map(k=>[k,ns(data.close_origin_stats?.[k],"trades wins net_usd")]).filter(([,v])=>Object.keys(v).length));
    return {project:"ALFA",mode:"PAPER",schema_version:1,exchange:"MEXC",main_profile:"V168_PROFIT_5_7",main_status:"OK",
      updated_ts:asof,last_attempt_ts:asof,updated_kyiv:t(data.updated_kyiv),paper_started_ts:started,
      ...times(data,"scan_started_ts",asof),
      version:k(data.version)||"ALFA_PAPER",health:{status:h.status,...ns(h,"assets expected_assets fresh_quotes fresh_analysis_count errors expected_interval_sec"),...ss(h,"source")},
      defaults:ns(data.defaults,"deposit_usdt risk_pct max_leverage position_margin_usdt max_positions"),
      main_policy:{...ns(data.main_policy,policyKeys),...bs(data.main_policy,"strict_risk"),...ks(data.main_policy,"sizing_policy allocation_mode")},
      main_summary,portfolio:{...ns(data.portfolio,sumKeys+" used_risk_usd risk_usd used_notional_usd notional_usd"),...ks(data.portfolio,"status")},
      btc_macro:btc,top_pick:used.has(data.top_pick?.symbol)?{symbol:data.top_pick.symbol}:null,
      universe:{active_symbols:activeSymbols},instruments,...slots,closed_history:closed,history_complete:historyComplete,
      quarantine_monitor:qmon(data.quarantine_monitor,asof),notification_center:notices(data.notification_center,asof,started),
      close_origin_stats:stats,manual_control:{mode:"DISABLED"}};
  }
  function events(atlas) {
    if(atlas?.project!=="ALFA"||atlas?.mode!=="PAPER"||atlas?.schema_version!==1||atlas?.main_profile!=="V168_PROFIT_5_7"||!ts(atlas.updated_ts)||
       atlas?.main_summary?.mode!=="PAPER_SEPARATE_ACCOUNT"||atlas.main_summary.asof_ts!==atlas.updated_ts)
      throw new Error("invalid_alfa_atlas_events");
    const active = ["oil_slot","cm_slot","metal_slot"].flatMap(z=>list(atlas[z]?.active_positions))
      .filter(x=>x.phase==="OPEN"&&symbol(x.symbol)&&tradeKey(x))
      .map(x=>({symbol:x.symbol,trade_id:tradeKey(x),signal_id:null,opened_ts:x.opened_ts,side:x.side,
        ...ns(x,"stop"),...times(x,"stop_effective_ts",atlas.updated_ts)}));
    const closed=list(atlas.closed_history).map(x=>historyRow(x,atlas.updated_ts)).filter(Boolean)
      .sort((a,b)=>b.closed_ts-a.closed_ts).slice(0,16)
      .map(x=>({symbol:x.symbol,trade_id:tradeKey(x),signal_id:null,opened_ts:x.opened_ts,closed_ts:x.closed_ts,
        side:x.side,net_usd:x.net_usd,...ks(x,"reason close_origin")}));
    return {schema:1,main_profile:"V168_PROFIT_5_7",updated_ts:atlas.updated_ts,last_attempt_ts:atlas.updated_ts,
      revision:atlas.updated_ts,active,closed};
  }
  return {project,events};
}

export function projectAtlasData(raw,core,btcLedger) { return alfaAtlasProjection(raw,btcLedger).project(raw,core); }
export function projectAtlasEvents(atlas) { return alfaAtlasProjection(atlas).events(atlas); }
