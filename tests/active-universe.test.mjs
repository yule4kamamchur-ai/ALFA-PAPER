import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {projectAtlasData, projectAtlasEvents, MAX_PAIRS, isPaperSymbol} from '../worker/atlas-data.js';
import {projectPublicRuntime} from '../worker/handler.js';

const pairs='SOL LINK LTC APT ORDI SUI NEAR ETH XRP DOGE BNB AVAX'.split(' ').map(s=>s+'_USDT');
const now=Date.now();
function snapshot(){
  return {alfa_runtime:{project:'ALFA',mode:'PAPER',schema:1},updated_ts:now,last_attempt_ts:now,
    main_profile:'V168_PROFIT_5_7',main_status:'OK',exchange:'MEXC',
    health:{status:'OK',fresh_analysis_count:12,fresh_quotes:12,atlas_radar:{shortlist:['ZEC_USDT']}},
    universe:{active_symbols:[...pairs],private_field:'do_not_publish'},
    main_summary:{mode:'PAPER_SEPARATE_ACCOUNT',asof_ts:now,started_ts:now-86400000,
      initial_deposit:100,balance_usdt:100,equity_usdt:100,trades:0,wins:0,realised_usdt:0,
      asset_stats:Object.fromEntries(pairs.map(s=>[s,{active:true,trades:0,net_usd:0,complete:true}]))},
    manual_control:{mode:'DISABLED'},closed_history:[],
    instruments:[...pairs].reverse().map(symbol=>({symbol,status:'WAIT',price:20,tick:.01,
      quote_ts:now-500,quote_valid:true,analysis_fresh:true}))};
}
function project(s){return JSON.parse(JSON.stringify(projectAtlasData(s,projectPublicRuntime(s,s.updated_ts))));}

// Use the deployed validator, table markup and subscription logic, without a real socket.
function client(){
  const source=readFileSync(new URL('../multi_scanner.js',import.meta.url),'utf8');
  const rows={querySelectorAll:()=>[]},header={},calls=[];
  const context={isPaperSymbol,MAX_PAIRS,window:{},document:{title:'Atlas',querySelector:()=>null,
    getElementById:id=>({'ms-rows':rows,'ms-signal-summary':header}[id]||null)},calls};
  vm.runInNewContext(source.replace(/^import .*$/gm,'').split("  if (document.readyState === 'loading')")[0]+
    `renderSelectedPanel=renderPositionTabs=()=>{};
     ws={readyState:1,send:m=>calls.push(JSON.parse(m))};
     globalThis.render=d=>{
       const verdict=confirmFullGeneration(d,null,0,d.updated_ts);
       latestData=d;renderTable(d,false);syncTickerSubscriptions();return verdict;
     };
    })();`,context);
  return {render:context.render,rows,header,calls};
}

test('active PAPER universe drives rows, report and current subscriptions, including changes',()=>{
  const s=snapshot(),ui=client();
  s.instruments.push({symbol:'ZEC_USDT'},{symbol:'BTC_USDT'},{symbol:'SOL_USDT'});
  const d=project(s);
  assert.deepEqual(d.universe,{active_symbols:pairs});
  assert.deepEqual(d.instruments.map(x=>x.symbol),pairs);
  assert.deepEqual(Object.keys(d.main_summary.asset_stats),pairs);
  assert.equal(ui.render(d),'new');
  assert.deepEqual([...ui.rows.innerHTML.matchAll(/data-symbol="([^"]+)"/g)].map(m=>m[1]),pairs);
  assert.match(ui.header.textContent,/Активних пар: 12/);
  assert.deepEqual(ui.calls.map(c=>c.param.symbol),['BTC_USDT',...pairs]);
  ui.render(d);
  assert.equal(ui.calls.length,13);
  s.universe.active_symbols.splice(7);
  ui.render(project(s));
  assert.deepEqual(ui.calls.slice(13).map(c=>[c.method,c.param.symbol]),pairs.slice(7).map(s=>['unsub.ticker',s]));
  assert.doesNotMatch(ui.rows.innerHTML,/AVAX_USDT/);
});

test('new pairs retain position, event and statistics; missing quotes are never fabricated',()=>{
  const s=snapshot();
  const a={symbol:'ETH_USDT',phase:'OPEN',side:1,entry:20,opened_ts:now-10000,order_type:'MARKET'};
  s.cm_slot={active_positions:[a]};
  Object.assign(s.instruments.find(x=>x.symbol===a.symbol),a,{status:'IN_TRADE'});
  s.instruments.shift();
  const d=project(s);
  assert.equal(d.instruments.length,12);
  assert.equal(d.instruments.at(-1).status,'STALE');
  assert.equal(d.instruments.at(-1).price,undefined);
  assert.equal(projectAtlasEvents(d).active[0].symbol,'ETH_USDT');
  assert.equal(d.main_summary.asset_stats.ETH_USDT.trades,0);
});

test('reject malformed and oversized lists and accept legacy snapshots without universe',()=>{
  const s=snapshot();
  for(const bad of [[],[...pairs,pairs[0]],['BTC_USDT'],['<script>_USDT'],Array(MAX_PAIRS+1).fill('X_USDT')]){
    s.universe.active_symbols=bad;
    assert.throws(()=>project(s),/invalid_alfa_universe/);
  }
  delete s.universe;
  s.instruments=s.instruments.slice(-7);
  assert.equal(project(s).instruments.length,7);
});
