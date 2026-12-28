import test from 'node:test';
import assert from 'node:assert/strict';
import {positionRisk} from '../live-position-risk.js';

const STEP=60_000, T=1_800_000_000_000, NOW=T+20_000;
const pos=(side=1,stop=side===1?90:110)=>({symbol:'APT_USDT',side,
  entry:100,stop,initial_stop:side===1?90:110,opened_ts:T-60_000,
  stop_effective_ts:T-30_000,phase:'OPEN',tick:.1});
const quote=(price,extra={})=>({symbol:'APT_USDT',price,ts:NOW-1000,source:'WS',verified:true,...extra});
const view=(side,price,stop)=>positionRisk(pos(side,stop),quote(price),NOW);
const closeRows=(side=1,step=STEP)=>Array.from({length:15},(_,i)=>({
  t:T-(15-i)*step,o:100,h:101,l:99,c:100}));
function proof(side=1,{step=STEP,source='WS_KLINE',start=100,end=side===1?98.8:101.2,
  received=NOW-1000,closed=closeRows(side,step)}={}){
  const tf=step===STEP?'M1':'M5';
  return {symbol:'APT_USDT',tf,verified:true,closed,current:{
    t:T,o:start,c:end,h:Math.max(start,end),l:Math.min(start,end),ts:received,source,
    ...(source==='WS_OBSERVED_SEGMENT'?{fromTs:T+1000,samples:3}:{})}};
}

test('exact adverse tiers symmetric, initial R and stop crossing',()=>{
  for(const side of [1,-1]){
    for(const [progress,level] of [[0,1],[.349,1],[.35,2],[.649,2],[.65,3],[.849,3],[.85,4],[.99,4],[1,4],[1.1,4]]){
      const r=view(side,100-side*progress*10);
      assert.equal(r.level,level,JSON.stringify([side,progress,r]));
      assert.ok(Math.abs(r.currentR+progress)<1e-12);
      assert.ok(Math.abs(r.adverseFraction-progress)<1e-12);
    }
    assert.equal(view(side,100+side*5).level,1);
    assert.equal(view(side,100-side*10).stopCrossed,true);
  }
});
test('moved loss-side stop progress conservatively uses both denominators',()=>{
  assert.equal(view(1,97,95).level,2);
  assert.equal(view(1,96.7,95).level,3);
  let r=view(1,93,80);
  assert.ok(Math.abs(r.currentStopAdverseFraction-.35)<1e-12);
  assert.equal(r.adverseFraction,.7);
  assert.equal(r.level,3);
  assert.equal(view(-1,103,105).level,2);
  assert.equal(view(-1,103.3,105).level,3);
});
test('profit and break-even stop proximity only; no fake adverse loss',()=>{
  for(const [side,stop,far,near] of [[1,105,106,105.1],[-1,95,94,94.9],[1,100,101,100.1],[-1,100,99,99.9]]){
    let r=view(side,far,stop);
    assert.equal(r.level,1);assert.equal(r.protectedStop,true);assert.equal(r.adverseFraction,null);assert.ok(r.currentR>0);
    r=view(side,near,stop);assert.equal(r.level,4);assert.equal(r.adverseFraction,null);
    assert.equal(view(side,stop,stop).stopCrossed,true);
  }
  // Exactly .15% not proximity-critical; just below must be critical.
  let price=101,stop=price*(1-.0015);
  assert.equal(view(1,price,stop).level,1);
  assert.equal(view(1,price,price*(1-.001499)).level,4);
});
test('stale, future, mismatched, pre-open, pre-stop and invalid quote never produce severity',()=>{
  const p=pos(),cases=[quote(99,{ts:NOW-30_001}),quote(99,{ts:NOW+1}),quote(99,{symbol:'NEAR_USDT'}),
    quote(99,{source:'ENTRY'}),quote(99,{verified:false}),quote(99,{price:NaN}),
    quote(99,{ts:T-30_001})];
  for(const q of cases){const r=positionRisk(p,q,NOW);assert.equal(r.level,null);assert.equal(r.status,'UNKNOWN');}
  assert.equal(positionRisk(p,quote(99),NOW,{positionTs:NOW-500}).status,'UNKNOWN');
  assert.equal(positionRisk(p,quote(99,{source:'SCANNER'}),NOW,{positionTs:NOW-500}).level,1);
  assert.equal(positionRisk({...p,initial_stop:null},quote(99),NOW).status,'UNKNOWN');
  assert.equal(positionRisk({...p,phase:'PENDING_LIMIT'},quote(99),NOW).status,'UNKNOWN');
});
test('causal adverse M1/M5 real impulse raises one tier only, same for protected',()=>{
  for(const side of [1,-1]){
    const p=pos(side),price=side===1?98.8:101.2;
    for(const source of ['WS_KLINE','REST_KLINE','WS_OBSERVED_SEGMENT']){
      const r=positionRisk(p,quote(price),NOW,{series:[proof(side,{source})]});
      assert.equal(r.level,2);assert.equal(r.escalated,true);assert.equal(r.impulseSource,source);
      assert.equal(positionRisk(p,quote(price),NOW,{series:[proof(side,{source}),proof(side,{source,step:300000})]}).level,2);
    }
  }
  const protectedPos={...pos(1,105),entry:100,initial_stop:90};
  const rows=closeRows().map(r=>({...r,o:109,h:110,l:108,c:109}));
  const proofProtected=proof(1,{start:109,end:107.8,closed:rows});
  const r=positionRisk(protectedPos,quote(107.8),NOW,{series:[proofProtected]});
  assert.equal(r.level,2);assert.equal(r.adverseFraction,null);assert.ok(r.currentR>0);
});
test('missing/gap/duplicate/shifted/future/stale structure or recovery does not escalate',()=>{
  const p=pos(),r=proof();
  const malformed=[{...r,verified:false},{...r,symbol:'OTHER_USDT'},
    {...r,closed:r.closed.slice(1)},{...r,closed:[...r.closed,r.closed.at(-1)]},
    {...r,closed:r.closed.map(x=>({...x,t:x.t+1}))},
    {...r,current:{...r.current,ts:NOW+1}},
    {...r,current:{...r.current,ts:NOW-6000}},
    {...r,current:{...r.current,o:99.0}},
    {...r,current:{...r.current,t:r.current.t+1}},
    {...r,current:{...r.current,source:'WS_OBSERVED_SEGMENT',samples:1,fromTs:T+1000}}];
  for(const bad of malformed){const v=positionRisk(p,quote(98.8),NOW,{series:[bad]});assert.equal(v.level,1,JSON.stringify(bad));assert.equal(v.escalated,false);}
  assert.equal(positionRisk(p,quote(99.2),NOW,{series:[r]}).level,1);
  assert.equal(positionRisk({...p,opened_ts:T+5000},quote(98.8),NOW,{series:[r]}).level,1);
});

test('exact owner title strings without descriptive text',()=>{
  for(const [price,title] of [[99,'Звичайний відкат'],[96,'Ослаблення структури'],[93,'Високий ризик SL'],[91,'Критично: біля SL']])
    assert.equal(view(1,price).title,title);
  assert.equal(positionRisk(pos(),null,NOW).title,'Оцінка ризику недоступна');
});
