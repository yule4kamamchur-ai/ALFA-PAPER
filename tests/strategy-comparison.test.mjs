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
test('four independent groups, aggregate-only, old and conflicting snapshots fail closed',()=>{
  let s=snapshot();s.secret='never';s.adaptive_paper.LIMIT.trade_id='never';
  const result=projectStrategyComparison(s,now);
  assert.equal(result.adaptive_paper.LIMIT.net_usdt,7);
  assert.equal(result.legacy_shadow.LIMIT.net_usdt,0);
  assert.equal(result.legacy_shadow.LIMIT.orders,2);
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
test('actual dashboard four independent DOM cards and stale-clearing render',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const code=readFileSync(new URL('../multi_scanner.js',import.meta.url),'utf8');
  const worker=readFileSync(new URL('../worker/atlas-data.js',import.meta.url),'utf8');
  assert.match(code,/renderStrategyComparison\(latestData\.main_summary\?\.strategy_comparison,latestData\.updated_ts\)/);
  assert.match(worker,/strategy_comparison:projectStrategyComparison\(m\.strategy_comparison,asof\)/);
  const el=new Map();
  for(const g of ['adaptive_paper','legacy_shadow'])for(const k of ['market','limit']){
    const id='ms-comparison-'+g+'-'+k;
    assert(html.includes('id="'+id+'"'));
    const fields=new Map();
    el.set(id,{querySelector(sel){if(!fields.has(sel))fields.set(sel,{});return fields.get(sel);}});
  }
  el.set('ms-strategy-comparison-meta',{});
  const doc={getElementById:id=>el.get(id)};
  renderStrategyComparison(snapshot(),now,doc);
  assert.match(el.get('ms-comparison-adaptive_paper-limit').querySelector('[data-metric="net_usdt"]').textContent,/7\.0000 USDT/);
  assert.match(el.get('ms-comparison-adaptive_paper-market').querySelector('[data-metric="win_pct"]').textContent,/UNKNOWN/);
  assert.match(el.get('ms-comparison-legacy_shadow-limit').querySelector('[data-comparison-status]').textContent,/Неповна/);
  renderStrategyComparison(null,now,doc);
  assert.match(el.get('ms-comparison-adaptive_paper-limit').querySelector('[data-metric="net_usdt"]').textContent,/UNKNOWN/);
});

test('actual Pages reader consumes only aggregate native comparison, one public GET',async()=>{
  const comp=snapshot(); comp.legacy_shadow.LIMIT.secret='must_not_expose';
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
  assert.doesNotMatch(body,/must_not_expose/);
  assert.equal(requests,1);
});
