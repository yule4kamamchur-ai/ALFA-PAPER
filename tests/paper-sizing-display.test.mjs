import test from 'node:test';
import assert from 'node:assert/strict';
import {paperSizingView} from '../paper-sizing-display.js';
import {projectAtlasData} from '../worker/atlas-data.js';

test('Native adaptive sizing differentiates reserve, costs, net RR and venue leverage',()=>{
  const x={rr:2.40,sizing:{position_usdt:150,contracts:1500,v168_leverage:5,effective_leverage:1.5,
    v168_margin_usd:30,v168_reserved_margin_usd:30.70,primary_margin_ceiling_usdt:100,
    primary_funded_free_collateral_usdt:91,portfolio_reserved_risk_usd:5.7,risk_usd:5,
    v168_planned_loss_cost_usd:.70,v168_net_tp_usd:11.20,target_profit_usd:12,
    v168_planned_tp_cost_usd:.8,v168_net_rr_usd:11.2/5.7}};
  const y=paperSizingView(x,{allocation_mode:'PRIMARY_ADAPTIVE_FUNDED_COLLATERAL_V1',position_margin_usdt:100,actual_min_net_tp_usd:10,actual_min_net_rr:1.93},{used_risk_usd:0,risk_usd:15});
  assert.equal(y.leverage,'5×');assert.equal(y.nominal,'150.00 USDT');assert.equal(y.contracts,'1500');
  assert.equal(y.margin,'30.00 USDT');assert.equal(y.reservedMargin,'30.70 USDT');
  assert.equal(y.admissionCeiling,'100.00 USDT');assert.equal(y.admissionFreeCollateral,'91.00 USDT');
  assert.equal(y.plannedLoss,'−5.70 USDT');assert.equal(y.grossLoss,'−5.00 USDT');assert.equal(y.lossCost,'0.70 USDT');
  assert.equal(y.netTp,'+11.20 USDT');assert.equal(y.grossTp,'+12.00 USDT');assert.equal(y.tpCost,'0.80 USDT');
  assert.equal(y.netRR,'1.96');assert.equal(y.grossRR,'2.40');
  assert.equal(y.currentPortfolioRisk,'0.00 USDT');assert.equal(y.portfolioRiskLimit,'15.00 USDT');
  assert.equal(y.policyMarginCeiling,'100.00 USDT');assert.equal(y.policyMinTP,'10.00 USDT');assert.equal(y.policyMinRR,'1.93');
});

test('Primary policy is source-driven: cap updates, explicit null is not missing',()=>{
  const base={allocation_mode:'PRIMARY_ADAPTIVE_FUNDED_COLLATERAL_V1',actual_min_net_tp_usd:10,actual_min_net_rr:null,actual_min_gross_rr:2};
  for(const cap of [2.5,5,4.75]){
    const v=paperSizingView(null,{...base,actual_max_net_rr:cap});
    assert.equal(v.policyMinTP,'10.00 USDT');assert.equal(v.policyMinRR,'без фіксованого мінімуму');
    assert.equal(v.policyMinGrossRR,'2.00');assert.equal(v.policyMaxNetRR,cap.toFixed(2));
  }
  const missing=paperSizingView(null,{});
  for(const k of ['policyMinRR','policyMinGrossRR','policyMaxNetRR'])assert.equal(missing[k],'—');
});

test('Legacy and missing amounts never become zero or pretend estimated leverage/net RR is native',()=>{
  const old=paperSizingView({rr:6.85,sizing:{position_usdt:74.11,contracts:96,effective_leverage:2.45,risk_usd:1.29,
    portfolio_reserved_risk_usd:1.44,v168_net_tp_usd:10.42,target_profit_usd:10.58,v168_margin_usd:14.82}}, {}, {});
  assert.equal(old.leverage,'—');assert.equal(old.margin,'14.82 USDT');assert.equal(old.reservedMargin,'—');
  assert.equal(old.plannedLoss,'−1.44 USDT');assert.equal(old.netTp,'+10.42 USDT');assert.equal(old.netRR,'—');
  assert.equal(old.lossCost,'—');assert.equal(old.tpCost,'—');assert.equal(old.grossRR,'6.85');
  assert.equal(old.currentPortfolioRisk,'—');
  const missing=paperSizingView({rr:null,sizing:{v168_leverage:null,position_usdt:'150',risk_usd:NaN,v168_net_tp_usd:null,portfolio_reserved_risk_usd:undefined,v168_planned_loss_cost_usd:0}});
  for(const k of ['nominal','contracts','leverage','margin','reservedMargin','plannedLoss','grossLoss','netTp','netRR','grossRR'])assert.equal(missing[k],'—');
  assert.equal(missing.lossCost,'0.00 USDT'); // explicitly known zero, not missing
});

test('Native projection preserves sizing and policy without disclosing unrelated fields',()=>{
  const now=1798016864991, sizing={position_usdt:150,contracts:1500,v168_leverage:5,effective_leverage:1.5,
    v168_reserved_margin_usd:30.7,v168_planned_loss_cost_usd:.7,v168_planned_tp_cost_usd:.8,v168_net_rr_usd:1.965,
    primary_margin_ceiling_usdt:100,primary_funded_free_collateral_usdt:91,primary_allocation_mode:'PRIMARY_ADAPTIVE_FUNDED_COLLATERAL_V1',
    secret:'never_expose'};
  const rec={symbol:'LINK_USDT',side:1,phase:'OPEN',opened_ts:now-60000,entry:7.72,stop:7.58,tp:8.12,status:'IN_TRADE',sizing};
  const raw={alfa_runtime:{project:'ALFA',mode:'PAPER',schema:1},main_summary:{mode:'PAPER_SEPARATE_ACCOUNT',asof_ts:now,started_ts:now-86400000,initial_deposit:100},updated_ts:now,
    main_status:'OK',exchange:'MEXC',main_profile:'V168_PROFIT_5_7',manual_control:{mode:'DISABLED'},health:{status:'OK',fresh_quotes:1,fresh_analysis_count:1},
    main_policy:{allocation_mode:'PRIMARY_ADAPTIVE_FUNDED_COLLATERAL_V1',position_margin_usdt:100,actual_min_net_tp_usd:10,actual_min_net_rr:null,actual_min_gross_rr:2,actual_max_net_rr:5,collateral_slots:null,secret:'never_expose'},
    portfolio:{used_risk_usd:0,risk_usd:15,used_notional_usd:150,notional_usd:500},instruments:[rec],cm_slot:{active_positions:[rec],active:rec}};
  const p=projectAtlasData(raw,{project:'ALFA',mode:'PAPER',schema_version:1});
  for(const k of Object.keys(sizing).filter(k=>k!=='secret')){
    assert.equal(p.instruments[0].sizing[k],sizing[k]);assert.equal(p.cm_slot.active_positions[0].sizing[k],sizing[k]);
  }
  for(const k of Object.keys(raw.main_policy).filter(k=>k!=='secret'))assert.equal(p.main_policy[k],raw.main_policy[k]);
  assert.deepEqual(p.portfolio,raw.portfolio);assert.doesNotMatch(JSON.stringify(p),/never_expose/);
});
