import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {projectCleanProfile,paperSetupsView,paperEconomicsLabel} from '../paper-setups.js';
import {projectAtlasData,MAX_PAIRS,isPaperSymbol} from '../worker/atlas-data.js';
import {projectPublicRuntime,ALFA_PUBLIC_SOURCE} from '../worker/handler.js';
import {createPagesReader} from '../pages-reader.js';
const routes=['BREAKOUT_RETEST','LIQUIDITY_SWEEP','SMC_FVG','SMC_ORDER_BLOCK','SMC_SWEEP_MSS'];
const profile={version:'ALFA_CLEAN_PROFILE_V1',allowed_routes:routes};
const monitor={total_count:19,active_count:18,quarantined_count:1,probation_count:7,quarantined_routes:['SMC_FVG'],
  routes:[...routes.slice(1),'LOCAL_M5_BOS','MEMORY_RETEST','R24_PULLBACK_CONTINUATION'].map(route=>({route,in_quarantine:route==='SMC_FVG',health:route==='SMC_FVG'?'SHADOW_QUARANTINE':'ACTIVE'}))};
test('allowlist drives count; quarantine registry never grants PAPER admission',()=>{
  const v=paperSetupsView(profile,monitor);
  assert.deepEqual(v.rows.map(r=>r.route),routes);
  assert.equal(v.count,5);assert.equal(v.outside,4);assert.equal(v.quarantined,1);assert.equal(v.unknown,0);
  assert.equal(v.rows.find(r=>r.route==='SMC_FVG').status,'QUARANTINE');
  assert.equal(paperSetupsView({...profile,allowed_routes:['SMC_FVG']},monitor).count,1);
});
test('unknown, invalid, duplicate and unauthorized profile values fail closed',()=>{
  for(const p of [undefined,null,{version:'OTHER',allowed_routes:routes},{...profile,allowed_routes:['MEMORY_RETEST']},{...profile,allowed_routes:['SMC_FVG','SMC_FVG']},{...profile,allowed_routes:['<script>']}])assert.equal(paperSetupsView(p,monitor),null);
  assert.equal(paperSetupsView(profile,undefined).unknown,5);
  assert.equal(paperSetupsView(profile,{...monitor,quarantined_routes:['LOCAL_M5_BOS','SMC_FVG']}).quarantined,2);
  assert.deepEqual(projectCleanProfile({...profile,secret:'NOT_PUBLIC'}),profile);
});
test('native runtime projection exposes only validated profile without changing other data',()=>{
  const asof=1798485000000, start=asof-60000, symbol='SOL_USDT';
  const raw={alfa_runtime:{project:'ALFA',mode:'PAPER',schema:1},updated_ts:asof,last_attempt_ts:asof,
    main_profile:'V168_PROFIT_5_7',main_status:'OK',exchange:'MEXC',
    health:{status:'OK',fresh_analysis_count:1,fresh_quotes:1,expected_interval_sec:120},
    main_summary:{mode:'PAPER_SEPARATE_ACCOUNT',asof_ts:asof,started_ts:start,initial_deposit:100,balance_usdt:100,equity_usdt:100,trades:0,wins:0,free_slots:2,open_count:0,allow_new:true},
    manual_control:{mode:'DISABLED'},universe:{active_symbols:[symbol]},
    instruments:[{symbol,status:'WATCH',quote_valid:true,quote_ts:asof-500,analysis_fresh:true}],
    oil_slot:{active_positions:[]},cm_slot:{active_positions:[]},metal_slot:{active_positions:[]},closed_history:[],quarantine_monitor:monitor};
  const project=r=>projectAtlasData(r,projectPublicRuntime(r,asof));
  const before=project(raw);raw.main_summary.clean_profile={...profile,secret:'NOT_PUBLIC'};
  const after=project(raw);
  assert.deepEqual(after.main_summary.clean_profile,profile);assert.doesNotMatch(JSON.stringify(after),/NOT_PUBLIC/);
  delete after.main_summary.clean_profile;assert.deepEqual(after,before);
  const enabled={...profile,economics_policy:'ALFA_PRIMARY_CLEAN_COST_ROUNDING_V2',gross_rr_floor_low_cost:1.70,
    max_native_cost_r:.12,exception_max_all_in_usd:8.25,max_risk_usd:7.50,target_risk_usd:4.50};
  raw.main_summary.clean_profile={...enabled,secret:'NOT_PUBLIC'};
  const economicsView=project(raw);
  assert.deepEqual(economicsView.main_summary.clean_profile,enabled);
  assert.doesNotMatch(JSON.stringify(economicsView),/NOT_PUBLIC/);
  delete economicsView.main_summary.clean_profile;assert.deepEqual(economicsView,before);
  raw.main_summary.clean_profile={...enabled,max_native_cost_r:0.13};
  assert.deepEqual(project(raw).main_summary.clean_profile,profile);
});
test('display card and clickable modal use only the native five routes',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const source=readFileSync(new URL('../multi_scanner.js',import.meta.url),'utf8');
  assert.match(html,/АКТИВНІ СЕТАПИ/);
  const nodes=Object.fromEntries(['ms-quarantine-count','ms-quarantine-sub','ms-quarantine-kpis','ms-quarantine-routes','ms-quarantine-subtitle'].map(x=>[x,{}]));
  const context={paperSetupsView,MAX_PAIRS,isPaperSymbol,window:{},document:{getElementById:id=>nodes[id]||null,querySelector:()=>null}};
  vm.runInNewContext(source.replace(/^import .*$/gm,'').split("  if (document.readyState === 'loading')")[0]+
    'globalThis.render=(d)=>{latestData=d;renderQuarantineSummary();renderQuarantineModal();};})();',context);
  context.render({main_summary:{clean_profile:profile},quarantine_monitor:monitor});
  assert.match(nodes['ms-quarantine-count'].textContent,/Дозволено: 5/);
  assert.match(nodes['ms-quarantine-sub'].textContent,/Поза карантином: 4 · у карантині: 1/);
  const body=nodes['ms-quarantine-routes'].innerHTML;
  for(const r of routes)assert.ok(body.includes(r));
  assert.doesNotMatch(body,/MEMORY_RETEST|R24_|LOCAL_M5_BOS/);
  assert.equal((body.match(/<tr>/g)||[]).length,5);
  context.render({main_summary:{},quarantine_monitor:monitor});
  assert.match(nodes['ms-quarantine-count'].textContent,/Немає підтвердження/);
  assert.doesNotMatch(nodes['ms-quarantine-routes'].innerHTML,/MEMORY_RETEST|SMC_FVG/);
});

const economics={economics_policy:'ALFA_PRIMARY_CLEAN_COST_ROUNDING_V2',gross_rr_floor_low_cost:1.70,
  max_native_cost_r:.12,exception_max_all_in_usd:8.25,max_risk_usd:7.50,target_risk_usd:4.50};
test('conditional clean-profile economics requires exact enabled native schema and is never a global limit',()=>{
  const on={...profile,...economics,private:'NOT_PUBLIC'};
  const view=projectCleanProfile(on);
  assert.deepEqual(view,{...profile,...economics});assert.deepEqual(projectCleanProfile(view),view);
  const label=paperEconomicsLabel(view);
  assert.match(label,/звичайний Gross RR ≥ 2\.00/);
  assert.match(label,/1\.70 лише за підтвердженого максимуму витрат SL\/TP ≤ 0\.12 R/);
  assert.match(label,/природного TP без підгонки/);
  assert.match(label,/8\.25 USDT з усіма витратами лише мінімальний виняток/);
  assert.match(label,/портфель ≤ 15 USDT/);
  for(const bad of [undefined,null,profile,{...on,economics_policy:'OTHER'},{...on,max_native_cost_r:'0.12'},
    {...on,gross_rr_floor_low_cost:1.6},{...on,exception_max_all_in_usd:9},{...on,max_risk_usd:8.25},{...on,target_risk_usd:5}]){
    assert.match(paperEconomicsLabel(bad),/не підтверджено/);
    assert.doesNotMatch(paperEconomicsLabel(bad),/1\.70|8\.25/);
    if(bad?.version===profile.version)assert.deepEqual(projectCleanProfile(bad),profile);
  }
});
test('actual dashboard renders conditional economics only from projected native profile',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const source=readFileSync(new URL('../multi_scanner.js',import.meta.url),'utf8');
  assert.match(html,/id="ms-paper-economics"/);
  const nodes=Object.fromEntries(['ms-paper-economics','ms-quarantine-count','ms-quarantine-sub'].map(x=>[x,{}]));
  const context={paperSetupsView,paperEconomicsLabel,MAX_PAIRS,isPaperSymbol,window:{},document:{getElementById:id=>nodes[id]||null,querySelector:()=>null}};
  vm.runInNewContext(source.replace(/^import .*$/gm,'').split("  if (document.readyState === 'loading')")[0]+
    'globalThis.render=(d)=>{latestData=d;renderQuarantineSummary();};})();',context);
  context.render({main_summary:{clean_profile:projectCleanProfile({...profile,...economics})},quarantine_monitor:monitor});
  assert.match(nodes['ms-paper-economics'].textContent,/1\.70 лише/);
  context.render({main_summary:{clean_profile:profile},quarantine_monitor:monitor});
  assert.match(nodes['ms-paper-economics'].textContent,/не підтверджено/);
  assert.doesNotMatch(nodes['ms-paper-economics'].textContent,/1\.70|8\.25/);
});


// Exact public runtime profile and quarantine receipt fields at 2fd47a00
// (29.12.2026 09:46 Kyiv); remaining envelope fields below are a minimal
// generated reader fixture, not a claim of any trade or portfolio state.
const ictRoutes=['ICT_BREAKER_BLOCK','ICT_FALSE_FLAG','ICT_MITIGATION_BLOCK','ICT_REJECTION_BLOCK'];
const currentProfile={
  "version": "ALFA_CLEAN_PROFILE_V1",
  "allowed_routes": [
    "BREAKOUT_RETEST",
    "ICT_BREAKER_BLOCK",
    "ICT_FALSE_FLAG",
    "ICT_MITIGATION_BLOCK",
    "ICT_REJECTION_BLOCK",
    "LIQUIDITY_SWEEP",
    "SMC_FVG",
    "SMC_ORDER_BLOCK",
    "SMC_SWEEP_MSS"
  ],
  "target_risk_usd": 4.5,
  "max_risk_usd": 7.5,
  "economics_policy": "ALFA_PRIMARY_CLEAN_COST_ROUNDING_V2",
  "gross_rr_floor_low_cost": 1.7,
  "max_native_cost_r": 0.12,
  "exception_max_all_in_usd": 8.25
};
const currentMonitor={
  "routes": [
    {
      "route": "ST_M15_CONTROL",
      "in_quarantine": false,
      "health": "PROBATION_STRICT"
    },
    {
      "route": "RETEST_12",
      "in_quarantine": false,
      "health": "ACTIVE"
    },
    {
      "route": "MEMORY_RETEST",
      "in_quarantine": false,
      "health": "ACTIVE"
    },
    {
      "route": "LIQUIDITY_SWEEP",
      "in_quarantine": false,
      "health": "ACTIVE"
    },
    {
      "route": "ST_M1_SHORT_PULLBACK",
      "in_quarantine": false,
      "health": "ACTIVE"
    },
    {
      "route": "ST_M5_STRUCTURE",
      "in_quarantine": false,
      "health": "ACTIVE"
    },
    {
      "route": "EARLY_TREND_M1",
      "in_quarantine": false,
      "health": "ACTIVE"
    },
    {
      "route": "ST_LIMIT_RETEST",
      "in_quarantine": false,
      "health": "PROBATION_REHABILITATED"
    },
    {
      "route": "SMC_ORDER_BLOCK",
      "in_quarantine": false,
      "health": "PROBATION_STRICT"
    },
    {
      "route": "SMC_FVG",
      "in_quarantine": true,
      "health": "SHADOW_QUARANTINE"
    },
    {
      "route": "SMC_ACCUMULATION",
      "in_quarantine": false,
      "health": "ACTIVE"
    },
    {
      "route": "SMC_SWEEP_MSS",
      "in_quarantine": false,
      "health": "PROBATION_REHABILITATED"
    },
    {
      "route": "LOCAL_M5_BOS",
      "in_quarantine": false,
      "health": "PROBATION_REHABILITATED"
    },
    {
      "route": "LOCAL_M1_IGNITION",
      "in_quarantine": false,
      "health": "PROBATION_REHABILITATED"
    },
    {
      "route": "LOCAL_M5_CONTINUATION",
      "in_quarantine": false,
      "health": "PROBATION_REHABILITATED"
    },
    {
      "route": "R24_PULLBACK_CONTINUATION",
      "in_quarantine": false,
      "health": "ACTIVE"
    },
    {
      "route": "R24_FRESH_BASE_CONTINUATION",
      "in_quarantine": false,
      "health": "ACTIVE"
    },
    {
      "route": "R24_MOMENTUM_NO_PULLBACK_CONTINUATION",
      "in_quarantine": false,
      "health": "ACTIVE"
    },
    {
      "route": "R24_TREND_IGNITION",
      "in_quarantine": false,
      "health": "PROBATION_REHABILITATED"
    }
  ],
  "quarantined_routes": [
    "SMC_FVG"
  ],
  "total_count": 19,
  "active_count": 18,
  "quarantined_count": 1,
  "probation_count": 8
};

test('nine current native routes and independent OFF subsets preserve exact policy witness',()=>{
  const current=projectCleanProfile(currentProfile);
  assert.deepEqual(current,currentProfile);
  assert.deepEqual(projectCleanProfile(current),currentProfile);
  const v=paperSetupsView(current,currentMonitor);
  assert.equal(v.count,9);assert.equal(v.baselineCount,5);assert.equal(v.ictCount,4);assert.equal(v.highFreqConfirmed,true);
  assert.deepEqual(v.rows.map(r=>r.route),currentProfile.allowed_routes);
  assert.equal(v.outside,4);assert.equal(v.quarantined,1);assert.equal(v.unknown,4);
  for(const route of ictRoutes)assert.equal(v.rows.find(r=>r.route===route).status,'UNKNOWN');
  for(const route of ictRoutes){
    const subset={...currentProfile,allowed_routes:currentProfile.allowed_routes.filter(r=>r!==route)};
    const view=paperSetupsView(subset,currentMonitor);
    assert.equal(view.count,8);assert.equal(view.ictCount,3);assert.equal(view.highFreqConfirmed,true);
  }
  const baseline=paperSetupsView(profile,monitor);
  assert.equal(baseline.baselineCount,5);assert.equal(baseline.ictCount,0);assert.equal(baseline.highFreqConfirmed,null);
  assert.match(paperEconomicsLabel(current),/звичайний плановий збиток з усіма витратами ≤ 7\.50 USDT/);
  assert.match(paperEconomicsLabel(current),/1\.70 лише/);
  assert.match(paperEconomicsLabel(current),/8\.25 USDT з усіма витратами лише мінімальний виняток/);
});

test('ICT cannot be asserted without exact native V2 policy, and passive tags are not routes',()=>{
  for(const bad of [
    {version:profile.version,allowed_routes:currentProfile.allowed_routes},
    {...currentProfile,economics_policy:'UNKNOWN'},
    {...currentProfile,max_native_cost_r:.13},
    {...currentProfile,gross_rr_floor_low_cost:1.6},
    {...currentProfile,target_risk_usd:5},
    {...currentProfile,max_risk_usd:8.25},
    {...currentProfile,exception_max_all_in_usd:8.5},
    {...currentProfile,allowed_routes:[...currentProfile.allowed_routes,ictRoutes[0]]},
    {...currentProfile,allowed_routes:[ictRoutes[0],ictRoutes[0]]},
    {...currentProfile,allowed_routes:Array(1)},
    ...['ICT_SMT_DIVERGENCE','ICT_LIQUIDITY_VOID','ICT_PROPULSION_BLOCK','ICT_FALSE_TRENDLINE','ICT_FAKE_HS','MEMORY_RETEST','ALTERNATIVE_EXT'].map(r=>({...currentProfile,allowed_routes:[...routes,r]}))
  ]){
    assert.equal(projectCleanProfile(bad),null);
    assert.equal(paperSetupsView(bad,currentMonitor),null);
    assert.match(paperEconomicsLabel(bad),/не підтверджено/);
  }
  assert.deepEqual(projectCleanProfile({...profile,high_freq:true,enabled_flags:['ICT_SMT_DIVERGENCE']}),profile);
  assert.equal(paperSetupsView({...profile,high_freq:true},monitor).highFreqConfirmed,null);
});

test('real GitHub Pages reader → projected snapshot → actual card/modal renders all nine',async()=>{
  const asof=1798530386931,start=asof-60000,symbol='SOL_USDT';
  const raw={alfa_runtime:{project:'ALFA',mode:'PAPER',schema:1},updated_ts:asof,last_attempt_ts:asof,
    main_profile:'V168_PROFIT_5_7',main_status:'OK',exchange:'MEXC',
    health:{status:'OK',fresh_analysis_count:1,fresh_quotes:1,expected_interval_sec:120},
    main_summary:{mode:'PAPER_SEPARATE_ACCOUNT',asof_ts:asof,started_ts:start,initial_deposit:100,balance_usdt:100,equity_usdt:100,
      trades:0,wins:0,free_slots:2,open_count:0,allow_new:true,clean_profile:{...currentProfile,private:'NOT_PUBLIC'}},
    manual_control:{mode:'DISABLED'},universe:{active_symbols:[symbol]},
    instruments:[{symbol,status:'WATCH',quote_valid:true,quote_ts:asof-500,analysis_fresh:true}],
    oil_slot:{active_positions:[]},cm_slot:{active_positions:[]},metal_slot:{active_positions:[]},closed_history:[],quarantine_monitor:currentMonitor};
  let calls=0;
  const read=createPagesReader(async(url,opts)=>{
    calls++;assert.equal(url.split('?')[0],ALFA_PUBLIC_SOURCE);assert.equal(opts.method,'GET');assert.equal(opts.credentials,'omit');
    return new Response(JSON.stringify(raw),{headers:{'Content-Type':'application/json'}});
  },()=>asof,{feedEnabled:false});
  const response=await read('./multi_scanner_state.json');
  assert.equal(response.status,200);assert.equal(calls,1);
  const d=await response.json();
  assert.deepEqual(d.main_summary.clean_profile,currentProfile);
  assert.doesNotMatch(JSON.stringify(d),/NOT_PUBLIC/);
  assert.deepEqual(projectCleanProfile(d.main_summary.clean_profile),d.main_summary.clean_profile);
  const source=readFileSync(new URL('../multi_scanner.js',import.meta.url),'utf8');
  const nodes=Object.fromEntries(['ms-paper-economics','ms-quarantine-count','ms-quarantine-sub','ms-quarantine-kpis','ms-quarantine-routes','ms-quarantine-subtitle'].map(x=>[x,{}]));
  const context={paperSetupsView,paperEconomicsLabel,MAX_PAIRS,isPaperSymbol,window:{},document:{getElementById:id=>nodes[id]||null,querySelector:()=>null}};
  vm.runInNewContext(source.replace(/^import .*$/gm,'').split("  if (document.readyState === 'loading')")[0]+
    'globalThis.render=(d)=>{latestData=d;renderQuarantineSummary();renderQuarantineModal();};})();',context);
  context.render(d);
  assert.equal(nodes['ms-quarantine-count'].textContent,'Дозволено: 9');
  assert.match(nodes['ms-quarantine-sub'].textContent,/5 базових \+ 4 ICT · HIGH_FREQ PAPER/);
  assert.match(nodes['ms-quarantine-sub'].textContent,/Поза карантином: 4 · у карантині: 1 · невідомо: 4/);
  assert.match(nodes['ms-paper-economics'].textContent,/1\.70 лише/);
  assert.match(nodes['ms-quarantine-subtitle'].textContent,/Остаточний допуск залежить від усіх торгових гейтів/);
  const table=nodes['ms-quarantine-routes'].innerHTML;
  assert.equal((table.match(/<tr>/g)||[]).length,9);
  for(const r of currentProfile.allowed_routes)assert.ok(table.includes(r));
  assert.equal((table.match(/Статус карантину невідомий/g)||[]).length,4);
  assert.doesNotMatch(table,/MEMORY_RETEST|R24_|ICT_SMT|>—<\/td>/);
  d.main_summary.clean_profile=projectCleanProfile({...currentProfile,max_native_cost_r:.13});
  context.render(d);
  assert.equal(nodes['ms-quarantine-count'].textContent,'Немає підтвердження');
  assert.match(nodes['ms-paper-economics'].textContent,/не підтверджено/);
});

test('actual entry advances for UI-only edit and unchanged projector imports retain verified profile cache version',()=>{
  const paths=[
    ['../index.html','./multi_scanner.js'],
    ['../multi_scanner.js','./paper-setups.js'],
    ['../multi_scanner.js','./pages-reader.js'],
    ['../multi_scanner.js','./worker/atlas-data.js'],
    ['../pages-reader.js','./worker/handler.js'],
    ['../pages-reader.js','./worker/atlas-data.js'],
    ['../worker/handler.js','./atlas-data.js'],
    ['../worker/atlas-data.js','../paper-setups.js'],
    ['../app.js','./pages-reader.js']
  ];
  for(const [file,dependency] of paths)assert.ok(readFileSync(new URL(file,import.meta.url),'utf8').includes(dependency+'?v='+(dependency.endsWith('multi_scanner.js')?'20270103-open-card-layout-1':dependency.endsWith('paper-setups.js')?'20261230-entry-context-1':'20270102-capital-adjustment-1')),file+' → '+dependency);
});
