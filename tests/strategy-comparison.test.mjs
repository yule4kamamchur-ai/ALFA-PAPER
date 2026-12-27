import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createPagesReader} from '../pages-reader.js';
import {ALFA_PUBLIC_SOURCE} from '../worker/handler.js';
import {projectStrategyComparison,renderStrategyComparison} from '../strategy-comparison.js';
const now=1798294423469;
const empty={status:'OBSERVED_RETAINED',orders:0,filled:0,unfilled:0,closed:0,wins:0,
  fill_pct:null,win_pct:null,net_usdt:0,net_r:0,profit_factor:null,avg_win_usdt:null,
  avg_loss_usdt:null,realized_mdd_usdt:null};
const valid={status:'OBSERVED_RETAINED',orders:3,filled:2,unfilled:1,closed:2,wins:1,
  fill_pct:66.67,win_pct:50,net_usdt:7,net_r:.7,profit_factor:3.333,avg_win_usdt:10,
  avg_loss_usdt:-3,realized_mdd_usdt:3};
function snapshot(){return {status:'PAIRED',stats_version:2,since_ms:now-240000,asof_ms:now,
  paired_cycles:3,window:'RETAINED_SINCE_SWITCH',drawdown_basis:'REALIZED_CLOSED_TIMESTAMP_BATCH',
  shadow_policy:'A',same_feed:true,adaptive_paper_retention_limited:false,
  legacy_shadow_retention_limited:true,adaptive_paper:{MARKET:{...empty},LIMIT:{...valid}},
  legacy_shadow:{MARKET:{...empty},LIMIT:{...empty,orders:2,fill_pct:0}}};}
test('independent groups stay isolated, aggregate-only, old and conflicting snapshots fail closed',()=>{
  let s=snapshot();s.secret='never';s.adaptive_paper.LIMIT.trade_id='never';
  const result=projectStrategyComparison(s,now);
  assert.equal(result.adaptive_paper.LIMIT.net_usdt,7);
  assert.equal(result.legacy_shadow.LIMIT.net_usdt,0);
  assert.equal(result.legacy_shadow.LIMIT.orders,2);
  assert.equal(result.legacy_paper.MARKET.status,'UNKNOWN');
  assert.equal(result.legacy_paper.LIMIT.orders,null);
  assert.equal(result.legacy_paper_retention_limited,null);
  assert.equal(result.adaptive_paper.MARKET.win_pct,null);
  assert.equal(result.adaptive_paper.MARKET.realized_mdd_usdt,null);
  assert(!JSON.stringify(result).includes('never'));
  assert.equal(projectStrategyComparison({...s,stats_version:1},now),null);
  assert.equal(projectStrategyComparison(s,now-1),null);
  s.adaptive_paper.LIMIT.filled=4;
  const invalid=projectStrategyComparison(s,now);
  assert.equal(invalid.adaptive_paper.LIMIT.status,'UNKNOWN');
  assert.equal(invalid.adaptive_paper.LIMIT.net_usdt,null);
  assert.equal(invalid.legacy_shadow.LIMIT.orders,2);
});
test('dashboard omits strategy cards while keeping independent projection and stale-clearing renderer',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const code=readFileSync(new URL('../multi_scanner.js',import.meta.url),'utf8');
  const worker=readFileSync(new URL('../worker/atlas-data.js',import.meta.url),'utf8');
  assert.doesNotMatch(code,/renderStrategyComparison/);
  assert.doesNotMatch(html,/Atlas · результати стратегій|ms-strategy-comparison-meta|ms-comparison-/);
  assert.match(html,/id="ms-daily-summary"/);
  assert.match(worker,/strategy_comparison:projectStrategyComparison\(m\.strategy_comparison,asof\)/);
  const el=new Map();
  for(const g of ['adaptive_paper','legacy_paper','legacy_shadow'])for(const k of ['market','limit']){
    const id='ms-comparison-'+g+'-'+k;
    assert(!html.includes('id="'+id+'"'));
    const fields=new Map();
    el.set(id,{querySelector(sel){if(!fields.has(sel))fields.set(sel,{});return fields.get(sel);}});
  }
  el.set('ms-strategy-comparison-meta',{});
  const doc={getElementById:id=>el.get(id)};
  const snap=snapshot(); snap.legacy_paper_retention_limited=false;
  snap.legacy_paper={MARKET:{...empty},LIMIT:{...valid,by_route:{SMC_FVG:{...valid}}}};
  renderStrategyComparison(snap,now,doc);
  assert.match(el.get('ms-comparison-adaptive_paper-limit').querySelector('[data-metric="net_usdt"]').textContent,/7\.0000 USDT/);
  assert.match(el.get('ms-comparison-adaptive_paper-market').querySelector('[data-metric="win_pct"]').textContent,/UNKNOWN/);
  assert.match(el.get('ms-comparison-legacy_shadow-limit').querySelector('[data-comparison-status]').textContent,/Неповна/);
  assert.match(el.get('ms-comparison-legacy_paper-limit').querySelector('[data-metric="net_usdt"]').textContent,/7\.0000 USDT/);
  assert.match(el.get('ms-comparison-legacy_paper-limit').querySelector('[data-comparison-routes]').textContent,/SMC_FVG.*7\.0000 USDT/);
  renderStrategyComparison(snapshot(),now,doc);
  assert.match(el.get('ms-comparison-legacy_paper-limit').querySelector('[data-metric="net_usdt"]').textContent,/UNKNOWN/);
  assert.match(el.get('ms-comparison-legacy_paper-limit').querySelector('[data-comparison-routes]').textContent,/UNKNOWN/);
  renderStrategyComparison(null,now,doc);
  assert.match(el.get('ms-comparison-adaptive_paper-limit').querySelector('[data-metric="net_usdt"]').textContent,/UNKNOWN/);
});

test('actual Pages reader consumes only aggregate native comparison, one public GET',async()=>{
  const comp=snapshot(); comp.legacy_shadow.LIMIT.secret='must_not_expose';
  comp.legacy_paper_retention_limited=false;
  comp.legacy_paper={MARKET:{...empty},LIMIT:{...valid,by_route:{R24_FRESH_BASE_CONTINUATION:{...valid}}}};
  comp.legacy_paper.LIMIT.by_route.R24_FRESH_BASE_CONTINUATION.secret='must_not_expose';
  const raw={alfa_runtime:{project:'ALFA',mode:'PAPER',schema:1},updated_ts:now,last_attempt_ts:now,
    main_profile:'V168_PROFIT_5_7',main_status:'OK',exchange:'MEXC',
    health:{status:'OK',fresh_analysis_count:1,fresh_quotes:1,expected_interval_sec:120},
    main_summary:{mode:'PAPER_SEPARATE_ACCOUNT',asof_ts:now,started_ts:now-86400000,
      initial_deposit:100,balance_usdt:98.25,equity_usdt:98.25,trades:1,wins:0,
      realised_usdt:-1.75,strategy_comparison:comp},
    manual_control:{mode:'DISABLED'},instruments:[{symbol:'LINK_USDT',label:'Chainlink',
      status:'WAIT',price:7.855,quote_valid:true,quote_ts:now-1000,tick:.001}],closed_history:[]};
  let requests=0;
  const read=createPagesReader(async(url,opts)=>{
    ++requests;assert.equal(url.split('?')[0],ALFA_PUBLIC_SOURCE);
    assert.equal(opts.method,'GET');assert.equal(opts.credentials,'omit');
    return new Response(JSON.stringify(raw),{headers:{'Content-Type':'application/json'}});
  },()=>now,{feedEnabled:false});
  const res=await read('./multi_scanner_state.json');
  assert.equal(res.status,200);const body=await res.text(),data=JSON.parse(body);
  assert.equal(data.main_summary.strategy_comparison.adaptive_paper.LIMIT.net_usdt,7);
  assert.equal(data.main_summary.realised_usdt,-1.75);
  assert.equal(data.main_summary.strategy_comparison.legacy_shadow.LIMIT.orders,2);
  assert.equal(data.main_summary.strategy_comparison.legacy_paper.LIMIT.orders,3);
  assert.equal(data.main_summary.strategy_comparison.legacy_paper.LIMIT.by_route.R24_FRESH_BASE_CONTINUATION.net_usdt,7);
  assert.doesNotMatch(body,/must_not_expose/);
  assert.equal(requests,1);
});

test('coexistence groups: optional legacy-paper evidence fail closed; routes validate and cannot leak arbitrary keys',()=>{
  const s=snapshot();
  s.legacy_paper_retention_limited=false;
  s.legacy_paper={MARKET:{...empty,by_route:{}},LIMIT:{...valid,by_route:{SMC_SWEEP_MSS:{...valid,trade_id:'private'}}}};
  const p=projectStrategyComparison(s,now);
  assert.equal(p.legacy_paper.LIMIT.net_usdt,7);
  assert.equal(p.legacy_paper.LIMIT.by_route.SMC_SWEEP_MSS.orders,3);
  assert.equal(p.legacy_paper.MARKET.status,'OBSERVED_RETAINED');
  assert.equal(Object.keys(p.legacy_paper.MARKET.by_route).length,0);
  assert.doesNotMatch(JSON.stringify(p),/private/);
  assert.deepEqual(projectStrategyComparison(p,now),p); // actual Pages projection followed by the renderer
  s.legacy_paper.LIMIT.by_route.SECRET_FOO={...empty};
  const bad=projectStrategyComparison(s,now);
  assert.equal(bad.legacy_paper.LIMIT.orders,3);
  assert.equal(bad.legacy_paper.LIMIT.by_route,null);
  assert.doesNotMatch(JSON.stringify(bad),/SECRET_FOO/);
  delete s.legacy_paper.LIMIT.by_route.SECRET_FOO;
  s.legacy_paper.LIMIT.by_route.SMC_SWEEP_MSS.orders=4;
  assert.equal(projectStrategyComparison(s,now).legacy_paper.LIMIT.by_route,null);
  delete s.legacy_paper_retention_limited;
  assert.equal(projectStrategyComparison(s,now).legacy_paper.LIMIT.status,'UNKNOWN');
  assert.equal(projectStrategyComparison(s,now).legacy_shadow.LIMIT.orders,2);
});
