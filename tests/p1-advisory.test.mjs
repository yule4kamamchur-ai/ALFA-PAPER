import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createPagesReader} from '../pages-reader.js';
import {advisoryCard, advisoryView, renderAdvisory} from '../p1-advisory.js';

const t=Date.UTC(2026,11,27,22,7,46);
function fixture(){
  const key={symbol:'APT_USDT',opened_ts:t-40_000,signal_id:'private_signal'};
  const pos={...key,status:'IN_TRADE',phase:'OPEN',side:1,entry:5,stop:4,tp:7,quote_valid:true,price:5};
  return {alfa_runtime:{project:'ALFA',mode:'PAPER',schema:1},updated_ts:t,last_attempt_ts:t,
    main_profile:'V168_PROFIT_5_7',main_status:'OK',exchange:'MEXC',
    health:{status:'OK',fresh_analysis_count:1,fresh_quotes:1},manual_control:{mode:'DISABLED'},
    main_summary:{mode:'PAPER_SEPARATE_ACCOUNT',asof_ts:t,started_ts:t-86400000,
      initial_deposit:100,balance_usdt:100,equity_usdt:100,trades:0,wins:0,realised_usdt:0},
    closed_history:[],instruments:[pos],cm_slot:{active_positions:[{...pos}]},
    p1_advisory:{version:1,asof_ms:t,positions:[{...key,asof_ms:t,status:'EXIT_RECOMMENDED',
      reason:'CONFIRMED_BREAK',clock_status:'OBSERVED',text:'<img src=x>'}]}};
}
async function read(raw) {
  const reader=createPagesReader(async()=>new Response(JSON.stringify(raw),{headers:{'Content-Type':'application/json'}}),
    ()=>t,{feedEnabled:false});
  const res=await reader('./multi_scanner_state.json');
  assert.equal(res.status,200);
  const body=await res.text();
  assert.doesNotMatch(body,/private_signal|<img|signal_id/);
  return JSON.parse(body).instruments[0];
}
test('native structural receipt remains validated but fresh live title alone is visible',async()=>{
  const item=await read(fixture());
  assert.equal(item.p1.status,'EXIT_RECOMMENDED');
  assert.deepEqual(advisoryView(item,t,t),{status:'UNKNOWN',title:'Оцінка ризику недоступна'});
  const live={status:'NORMAL',level:1,title:'<img>'};
  assert.deepEqual(advisoryView(item,t,t,live),{status:'NORMAL',title:'Звичайний відкат'});
  for(const now of [t-1,t+300001])assert.equal(advisoryView(item,t,now,live).status,'UNKNOWN');
  for(const phase of ['CLOSED','PENDING_LIMIT',undefined])assert.equal(advisoryView({...item,phase},t,t,live),null);
});
test('missing, ambiguous or inconsistent evidence cannot recommend an exit',async()=>{
  for(const change of [
    raw=>delete raw.p1_advisory, raw=>raw.p1_advisory.version=2, raw=>raw.p1_advisory.asof_ms--,
    raw=>raw.cm_slot.active_positions[0].signal_id='older',raw=>raw.instruments[0].opened_ts--,
    (raw,p)=>raw.p1_advisory.positions.push(p),(_,p)=>p.asof_ms--,(_,p)=>p.opened_ts--,
    (_,p)=>p.signal_id=null,(_,p)=>p.symbol='SOL_USDT',(_,p)=>p.reason='STALLED',
    (_,p)=>p.status='constructor',(_,p)=>p.reason='<img>',(_,p)=>delete p.clock_status,
    raw=>raw.instruments[0].data_gap=true,
  ]){
    const raw=fixture(); change(raw,raw.p1_advisory.positions[0]);
    const item=await read(raw);assert.equal(item.p1,undefined,String(change));
    assert.equal(advisoryView(item,t,t).status,'UNKNOWN',String(change));
  }
});
test('structural status and M1 caveat remain in the native projection only',async()=>{
  for(const [reason,status] of Object.entries({ORIGIN_HELD:'CURRENT',NORMAL_PULLBACK:'PULLBACK',
      WEAKENING:'WATCH',AT_RISK:'WATCH',STALLED:'WATCH',CONFIRMED_BREAK:'EXIT_RECOMMENDED',DATA_UNKNOWN:'UNKNOWN'})){
    const raw=fixture(),p=raw.p1_advisory.positions[0];Object.assign(p,{status,reason});
    const item=await read(raw);assert.equal(item.p1.status,status);
    assert.equal(advisoryView(item,t,t).status,'UNKNOWN');
    p.clock_status='DATA_UNKNOWN';const next=await read(raw);
    if(reason==='STALLED')assert.equal(next.p1,undefined);
    else assert.equal(next.p1.clock_status,'DATA_UNKNOWN');
  }
});
test('card and tab replace live status in place and never revive old structural advice',async()=>{
  const item=await read(fixture());
  const dom=()=>({dataset:{},nodes:{},querySelector(k){return this.nodes[k]??={};}});
  const tab=dom(),card=dom();
  for(const [now,risk,expected] of [[t,{status:'CRITICAL',level:4},'CRITICAL'],[t+1,null,'UNKNOWN'],[t+300001,{status:'NORMAL',level:1},'UNKNOWN']]){
    renderAdvisory(card,item,t,now,false,risk);renderAdvisory(tab,item,t,now,true,risk);
    assert.equal(card.dataset.p1,expected);assert.equal(tab.dataset.p1,expected);
    assert.equal(card.nodes['.p1-title'].textContent,tab.textContent);
    assert.doesNotMatch(JSON.stringify(card),/Рекомендовано вийти|p1-reason|p1-time|p1-note/);
  }
  assert.doesNotMatch(advisoryCard,/p1-reason|p1-time|p1-note|p1-policy|автоматично/);
});
test('legacy DATA_UNKNOWN keeps confirmed clock age but does not infer a structural cause',async()=>{
  const raw=fixture(),p=raw.p1_advisory.positions[0];
  const last=Math.floor(t/60000)*60000;
  Object.assign(p,{status:'UNKNOWN',reason:'DATA_UNKNOWN',clock_status:'OBSERVED',
    clock:{status:'OBSERVED',reason:'NO_REVIEW',last_close_ms:last,private:'MUST_NOT_EXPOSE'}});
  const item=await read(raw),view=advisoryView(item,t,t);
  assert.equal(item.p1.last_m1_close_ms,last);
  assert.equal(Object.hasOwn(item.p1,'clock'),false);
  assert.deepEqual(view,{status:'UNKNOWN',title:'Оцінка ризику недоступна'});
  assert.equal(item.p1.detail_reason,undefined);
});
test('exact native unknown cause, first full M15 and three verified closed-candle ages',async()=>{
  const raw=fixture(),p=raw.p1_advisory.positions[0];
  const opened=t-20*60000;
  for(const x of [p,raw.instruments[0],raw.cm_slot.active_positions[0]])x.opened_ts=opened;
  const first=Math.ceil(opened/900000)*900000+900000;
  Object.assign(p,{status:'UNKNOWN',reason:'DATA_UNKNOWN',clock_status:'OBSERVED',detail_reason:'AWAIT_FULL_POST_FILL_M15',
    last_m1_close_ms:Math.floor(t/60000)*60000,last_m5_close_ms:Math.floor(t/300000)*300000,
    last_m15_close_ms:Math.floor(t/900000)*900000,first_full_post_fill_m15_ms:first,
    anchor:'DO_NOT_EXPOSE'});
  const item=await read(raw),view=advisoryView(item,t,t);
  assert.equal(view.status,'UNKNOWN');
  assert.equal(item.p1.detail_reason,'AWAIT_FULL_POST_FILL_M15');
  assert.equal(item.p1.first_full_post_fill_m15_ms,first);
  assert.equal(item.p1.last_m1_close_ms,Math.floor(t/60000)*60000);
  assert.equal(item.p1.last_m5_close_ms,Math.floor(t/300000)*300000);
  assert.equal(item.p1.last_m15_close_ms,Math.floor(t/900000)*900000);
  assert.deepEqual(advisoryView(item,t,t,{status:'NORMAL',level:1}),{status:'NORMAL',title:'Звичайний відкат'});
  assert.doesNotMatch(JSON.stringify(item.p1),/DO_NOT_EXPOSE|private_signal/);
  assert.equal(advisoryView(item,t,t+300001).status,'UNKNOWN');
});
test('malformed native cause and timestamps never invent valid source clocks or a future close',async()=>{
  const raw=fixture(),p=raw.p1_advisory.positions[0];
  const last=Math.floor(t/60000)*60000;
  Object.assign(p,{status:'UNKNOWN',reason:'DATA_UNKNOWN',clock_status:'OBSERVED',detail_reason:'<img src=x>',
    last_m1_close_ms:last+60000,last_m5_close_ms:last,last_m15_close_ms:0,
    first_full_post_fill_m15_ms:t+123,clock:{status:'OBSERVED',last_close_ms:last}});
  const item=await read(raw),view=advisoryView(item,t,t);
  assert.equal(view.status,'UNKNOWN');assert.doesNotMatch(JSON.stringify(view),/<img|закриється/);
  assert.equal(Object.hasOwn(item.p1,'last_m1_close_ms'),false);
  assert.equal(Object.hasOwn(item.p1,'last_m5_close_ms'),false);
  assert.equal(Object.hasOwn(item.p1,'last_m15_close_ms'),false);
  assert.equal(Object.hasOwn(item.p1,'first_full_post_fill_m15_ms'),false);
});
test('all position display reversal percentage render paths are removed, advisory remains',()=>{
  const source=readFileSync(new URL('../multi_scanner.js',import.meta.url),'utf8');
  assert.doesNotMatch(source,/Ризик розвороту:|reversalRiskHtml|_findReversalRisk/);
  assert.match(source,/renderAdvisory\(/);assert.match(source,/advisoryCard/);
});

test('scanner executable side price only from matched native checked quote and current mark',async()=>{
  for(const side of [1,-1]){
    const raw=fixture();raw.scan_started_ts=t-2000;
    const instrument=raw.instruments[0],act=raw.cm_slot.active_positions[0];
    Object.assign(instrument,{side,price:5.02,bid:5.01,ask:5.03,quote_valid:true,quote_ts:t-1000});
    Object.assign(act,{side,v168_checked_quote_ts:t-1000,current_price:side===1?5.01:5.03});
    const item=await read(raw);
    assert.deepEqual(item.risk_exit_quote,{price:side===1?5.01:5.03,ts:t-1000,kind:side===1?'BID':'ASK'});
    for(const corrupt of [
      r=>r.cm_slot.active_positions[0].v168_checked_quote_ts--,
      r=>r.cm_slot.active_positions[0].current_price=5.02,
      r=>r.instruments[0].quote_valid=false,r=>r.instruments[0].bid=5.04,
      r=>r.instruments[0].quote_ts=r.scan_started_ts-1,
      r=>r.cm_slot.active_positions.push({...r.cm_slot.active_positions[0]}),
    ]){
      const bad=structuredClone(raw);corrupt(bad);assert.equal((await read(bad)).risk_exit_quote,undefined);
    }
  }
});
