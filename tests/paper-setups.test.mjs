import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {projectCleanProfile,paperSetupsView,paperEconomicsLabel} from '../paper-setups.js';
import {projectAtlasData,MAX_PAIRS,isPaperSymbol} from '../worker/atlas-data.js';
import {projectPublicRuntime} from '../worker/handler.js';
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
  assert.match(nodes['ms-quarantine-count'].textContent,/Очікуємо дані/);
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
