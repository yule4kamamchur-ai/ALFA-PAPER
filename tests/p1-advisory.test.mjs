import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createPagesReader} from '../pages-reader.js';
import {advisoryView, renderAdvisory} from '../p1-advisory.js';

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
test('only confirmed break is an exit hint, and only while fresh',async()=>{
  const item=await read(fixture());
  const view=advisoryView(item,t,t+300000);
  assert.equal(view.title,'Рекомендовано вийти');
  assert.match(view.time,/00:07:46/);
  for(const now of [t-1,t+300001])assert.equal(advisoryView(item,t,now).status,'UNKNOWN');
  assert.equal(advisoryView(item,t+1,t+1).status,'UNKNOWN');
  for(const phase of ['CLOSED','PENDING_LIMIT',undefined])assert.equal(advisoryView({...item,phase},t,t),null);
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
    assert.equal(advisoryView(await read(raw),t,t).status,'UNKNOWN',String(change));
  }
});
test('structural status survives missing M1 with an explicit caveat. A stall needs a complete clock',async()=>{
  for(const [reason,status] of Object.entries({ORIGIN_HELD:'CURRENT',NORMAL_PULLBACK:'PULLBACK',
      WEAKENING:'WATCH',AT_RISK:'WATCH',STALLED:'WATCH',CONFIRMED_BREAK:'EXIT_RECOMMENDED',DATA_UNKNOWN:'UNKNOWN'})){
    const raw=fixture(),p=raw.p1_advisory.positions[0];
    Object.assign(p,{status,reason});
    assert.equal(advisoryView(await read(raw),t,t).status,status);
    p.clock_status='DATA_UNKNOWN';
    const view=advisoryView(await read(raw),t,t);
    assert.equal(view.status,reason==='STALLED'?'UNKNOWN':status);
    if(view.status!=='UNKNOWN')assert.match(view.note,/неповна історія M1/);
  }
});
test('existing card and tab lose exit warning in place as scanner data ages',async()=>{
  const item=await read(fixture());
  const dom=()=>({dataset:{},nodes:{},querySelector(k){return this.nodes[k]??={};}});
  const tab=dom(),card=dom();
  for(const now of [t,t+300001]){
    renderAdvisory(card,item,t,now);
    renderAdvisory(tab,item,t,now,true);
    assert.equal(card.dataset.p1,now===t?'EXIT_RECOMMENDED':'UNKNOWN');
    assert.equal(tab.dataset.p1,card.dataset.p1);
    assert.equal(JSON.stringify(card).includes('Рекомендовано вийти'),now===t);
    assert.equal(JSON.stringify(tab).includes('Рекомендовано вийти'),now===t);
  }
});

test('legacy DATA_UNKNOWN keeps confirmed clock age but does not infer a structural cause',async()=>{
  const raw=fixture(),p=raw.p1_advisory.positions[0];
  const last=Math.floor(t/60000)*60000;
  Object.assign(p,{status:'UNKNOWN',reason:'DATA_UNKNOWN',clock_status:'OBSERVED',
    clock:{status:'OBSERVED',reason:'NO_REVIEW',last_close_ms:last,private:'MUST_NOT_EXPOSE'}});
  const item=await read(raw),view=advisoryView(item,t,t);
  assert.equal(item.p1.last_m1_close_ms,last);
  assert.equal(Object.hasOwn(item.p1,'clock'),false);
  assert.match(view.reason,/DATA_UNKNOWN; точну причину джерело не надало/);
  assert.doesNotMatch(view.reason,/AWAIT_FULL_POST_FILL_M15|NO_REVIEW/);
  assert.match(view.note,/M1 останнє закриття.*вік 46 с/);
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
  assert.match(view.reason,/AWAIT_FULL_POST_FILL_M15/);
  assert.match(view.reason,/Перша повна M15 закриється.*00:15:00/);
  assert.match(view.note,/M1 останнє закриття.*вік 46 с/);
  assert.match(view.note,/M5 останнє закриття.*вік 2 хв 46 с/);
  assert.match(view.note,/M15 останнє закриття.*вік 7 хв 46 с/);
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
  assert.equal(view.status,'UNKNOWN');assert.doesNotMatch(view.reason,/<img|закриється/);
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
