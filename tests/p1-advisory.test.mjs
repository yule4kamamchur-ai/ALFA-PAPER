import test from 'node:test';
import assert from 'node:assert/strict';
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
