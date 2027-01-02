import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateManualPosition,manualPlan,formatManualNotional} from '../manual-position-calculator.js';

const now=1800000000000;
const plan={entry:2.03,stop:2.065,tp:1.943,side:-1};
const settings={balance:'20.94',risk:'1.00',leverage:'10'};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`expected ${b}, got ${a}`);
test('ORDI SHORT exact user example',()=>{
  const r=calculateManualPosition(plan,settings);
  assert.equal(r.side,-1);close(r.nominal,58);close(r.margin,5.8);close(r.sl,1);close(r.tp,2.48571428571429);close(r.rr,2.48571428571429);
  assert.equal(r.capped,false);assert.equal(formatManualNotional(r.nominal),'58.00');
});
test('LONG, fixed two-slot cap and conservative display',()=>{
  const r=calculateManualPosition({entry:100,stop:99,tp:102,side:1},settings);
  close(r.nominal,100);close(r.margin,10);close(r.sl,1);close(r.tp,2);
  const c=calculateManualPosition({entry:100,stop:99.5,tp:102,side:1},{...settings,balance:'20.95'});
  assert.equal(c.capped,true);close(c.nominal,104.75);close(c.margin,10.475);close(c.sl,.52375);close(c.tp,2.095);close(c.rr,4);
  assert.equal(formatManualNotional(104.749),'104.74');
});
test('invalid settings, invalid levels, overflow and direction conflict fail closed',()=>{
  for(const v of ['', ' ', '0','-1','Infinity','1e999','NaN','12x'])for(const key of Object.keys(settings))
    assert.equal(calculateManualPosition(plan,{...settings,[key]:v}),null);
  for(const p of [{...plan,entry:0},{...plan,stop:2.03},{...plan,tp:2.03},{...plan,stop:2},{...plan,tp:2.1},{...plan,side:1},{...plan,entry:'2.03'},{...plan,stop:null},{...plan,tp:Infinity},null])
    assert.equal(calculateManualPosition(p,settings),null);
  assert.equal(calculateManualPosition(plan,{...settings,balance:'20,94'}).side,-1);
});
test('fresh selected READY only, pending/unknown/stale/preview do not generate a plan',()=>{
  const item={...plan,symbol:'ORDI_USDT',status:'READY',analysis_fresh:true,quote_valid:true,valid:true};
  const data={updated_ts:now,main_status:'OK',health:{status:'OK'},instruments:[item]};
  const ready={actionable:true,showLevels:true};
  assert.deepEqual(manualPlan(item,data,ready,false,null,now),{...plan,initial:false,kind:'READY'});
  for(const stale of [true])assert.equal(manualPlan(item,data,ready,stale,null,now),null);
  for(const patch of [{status:'WAIT'},{status:'IN_TRADE',phase:'PENDING_LIMIT'},{analysis_fresh:false},{quote_valid:undefined},{research_variant:true},{valid:false}])
    {const bad={...item,...patch};assert.equal(manualPlan(bad,{...data,instruments:[bad]},ready,false,null,now),null);}
  Object.assign(item,{status:'READY',analysis_fresh:true,quote_valid:true,research_variant:false,valid:true});
  assert.equal(manualPlan(item,data,{actionable:false},false,null,now),null);
  assert.equal(manualPlan(item,{...data,updated_ts:now+1},ready,false,null,now),null);
});
test('protected active trade uses matching canonical initial stop, never the reversed trailing stop',()=>{
 const item={...plan,stop:2.0,initial_stop:2.065,symbol:'ORDI_USDT',status:'IN_TRADE',phase:'OPEN',opened_ts:now-10,analysis_fresh:true,quote_valid:true,valid:false};
 const act={...item};const data={updated_ts:now,main_status:'OK',health:{status:'OK'},instruments:[item]};
 const ready={actionable:true,showLevels:true};
 assert.deepEqual(manualPlan(item,data,ready,false,act,now),{...plan,initial:true,kind:'OPEN'});
 assert.equal(manualPlan(item,data,ready,false,{...act,opened_ts:now-20},now),null);
 assert.equal(manualPlan(item,data,ready,false,{...act,initial_stop:null},now),null);
 assert.equal(manualPlan(item,data,ready,false,{...act,tp:1.8},now),null);
 assert.equal(manualPlan(item,data,ready,true,act,now),null);
 assert.equal(manualPlan(item,data,ready,false,null,now),null);
});

test('audit: no unsafe cent-format fallback that rounds a nominal up',()=>{
  assert.equal(formatManualNotional(104749999999999.5),'—');
  assert.equal(calculateManualPosition({entry:100,stop:99.5,tp:102,side:1},
      {balance:'20949999999999.9',risk:'999999999999',leverage:'10'}),null);
});
test('audit: contradictory pending READY is not a confirmed signal or fill',()=>{
  const item={...plan,symbol:'ORDI_USDT',status:'READY',phase:'PENDING_LIMIT',analysis_fresh:true,quote_valid:true,valid:true};
  const data={updated_ts:now,main_status:'OK',health:{status:'OK'},instruments:[item]};
  assert.equal(manualPlan(item,data,{actionable:true,showLevels:true},false,null,now),null);
});
