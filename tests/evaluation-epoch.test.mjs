import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {projectEvaluationEpoch,evaluationRows,evaluationNotices,evaluationLabel,evaluationRrLabel} from '../evaluation-epoch.js';
import {projectAtlasData} from '../worker/atlas-data.js';
import {projectPublicRuntime} from '../worker/handler.js';

const start=1798488000000, asof=start+60000, cash=485.34;
const zero={trades:0,wins:0,losses:0,net_usd:0,gross_profit:0,gross_loss:0,wr_pct:null,pf:null};
const epoch={version:'ALFA_EVALUATION_EPOCH_V1',status:'OBSERVED',id:'1'.repeat(64),started_ts:start,
  starting_balance_usdt:cash,balance_usdt:cash,equity_usdt:cash,realised_usdt:0,scan_mdd_usdt:0,
  trades:0,wins:0,losses:0,wr_pct:null,pf:null,cycles:1,admissions:0,
  rr_buckets:{GROSS_LT2:zero,GROSS_2_TO_LT3:{...zero,planned_net_rr_n:0,planned_net_rr_mean:null},GROSS_3_TO_5:zero,GROSS_GT5:zero,UNKNOWN:zero},
  origins:{BOT:zero,MANUAL:zero,UNKNOWN:zero},never_project_private:'PRIVATE_VALUE'};
const symbols=['SOL_USDT','LINK_USDT'];
const raw={alfa_runtime:{project:'ALFA',mode:'PAPER',schema:1},updated_ts:asof,last_attempt_ts:asof,
  main_profile:'V168_PROFIT_5_7',main_status:'OK',exchange:'MEXC',
  health:{status:'OK',fresh_analysis_count:2,fresh_quotes:2,expected_interval_sec:120},
  main_summary:{mode:'PAPER_SEPARATE_ACCOUNT',asof_ts:asof,started_ts:start-120000,
    initial_deposit:500,balance_usdt:cash,equity_usdt:cash,realised_usdt:-14.66,
    trades:1,wins:0,wr_pct:0,pf:0,scan_mdd_usdt:15,free_slots:2,open_count:0,
    weekly_closed_usdt:-14.66,weekly_full:false,allow_new:true,
    financial_session:{id:'ALFA_PAPER_CLEAN_START_20261228_V3_500',started_ts:start-120000,
      starting_balance_usdt:500,prior_history_preserved:true}},
  manual_control:{mode:'DISABLED'},universe:{active_symbols:symbols},
  instruments:symbols.map(symbol=>({symbol,status:'WATCH',quote_valid:true,quote_ts:asof-500,analysis_fresh:true})),
  oil_slot:{active_positions:[]},cm_slot:{active_positions:[]},metal_slot:{active_positions:[]},
  closed_history:[{symbol:'SOL_USDT',side:1,entry:100,exit:99,opened_ts:start-1000,closed_ts:start,
    net_usd:-14.66,close_origin:'MANUAL',reason:'MANUAL_CLOSE'}]};
const project=r=>projectAtlasData(r,projectPublicRuntime(r,asof));
test('epoch is additive and prior manual closure remains in canonical projection',()=>{
  const old=project(structuredClone(raw));
  const next=structuredClone(raw);next.main_summary.evaluation_epoch=epoch;
  const view=project(next),e=view.main_summary.evaluation_epoch;
  assert.equal(e.trades,0);assert.equal(e.balance_usdt,cash);
  assert.equal(e.wr_pct,null);assert.equal(e.pf,null);assert.equal(e.scan_mdd_usdt,0);
  assert.equal(view.closed_history.length,1);
  assert.equal(view.closed_history[0].close_origin,'MANUAL');
  assert.deepEqual(evaluationRows(view.closed_history,e,asof),[]);
  assert.doesNotMatch(JSON.stringify(view),/PRIVATE_VALUE/);
  delete view.main_summary.evaluation_epoch;
  assert.deepEqual(view,old);
  assert.equal(next.main_summary.initial_deposit,500);
});
test('old snapshot has no evaluation property and invalid optional epoch does not remove positions',()=>{
  const old=project(structuredClone(raw));
  assert.equal(Object.hasOwn(old.main_summary,'evaluation_epoch'),false);
  for(const invalid of [null,{...epoch,status:'INCOMPLETE'},{...epoch,id:'<bad>'},
    {...epoch,balance_usdt:500},{...epoch,started_ts:asof+1},{...epoch,wr_pct:0}]){
    const next=structuredClone(raw);next.main_summary.evaluation_epoch=invalid;
    const view=project(next);
    assert.equal(view.main_summary.evaluation_epoch,null);
    assert.deepEqual(view.cm_slot,old.cm_slot);
    assert.deepEqual(view.closed_history,old.closed_history);
    assert.equal(view.main_summary.initial_deposit,500);
  }
});
test('epoch boundaries strict for closed/opened and notifications, legacy identity unchanged',()=>{
  const rows=[{opened_ts:start-1,closed_ts:start},{opened_ts:start-1,closed_ts:start+1},
    {opened_ts:start,closed_ts:start+1},{opened_ts:start+1,closed_ts:start+2},
    {opened_ts:start+1,closed_ts:asof+1}];
  const e=projectEvaluationEpoch({...raw.main_summary,evaluation_epoch:epoch},asof);
  assert.deepEqual(evaluationRows(rows,e,asof),[rows[3]]);
  assert.equal(evaluationRows(rows,undefined,asof),rows);
  assert.deepEqual(evaluationRows(rows,null,asof),[]);
  const notices=[{when:start},{when:start+1},{when:asof+1}];
  assert.deepEqual(evaluationNotices(notices,e,asof),[notices[1]]);
});
test('visible label separates gross ranges and never fabricates WR/PF/net RR',()=>{
  const e=projectEvaluationEpoch({...raw.main_summary,evaluation_epoch:epoch},asof);
  assert.match(evaluationLabel(e),/485\.34 USDT/);
  assert.match(evaluationLabel(e),/WR: — · PF: —/);
  assert.match(evaluationLabel(e),/MDD за сканами: 0\.00 USDT/);
  assert.match(evaluationRrLabel(e),/2–<3: 0 уг\./);
  assert.match(evaluationRrLabel(e),/3–5: 0 уг\./);
  assert.match(evaluationRrLabel(e),/плановий net RR —/);
  assert.match(evaluationRrLabel(null),/невідомо/);
  assert.equal(evaluationLabel(undefined),undefined);
});

test('contradictory epoch metrics and incomplete group counts never become false zeros',()=>{
  const a=raw.main_summary, p=e=>projectEvaluationEpoch({...a,evaluation_epoch:e},asof);
  for(const invalid of [{...epoch,realised_usdt:12},{...epoch,starting_balance_usdt:100},
    {...epoch,trades:2,wins:1,losses:1,wr_pct:50,pf:null}])assert.equal(p(invalid),null);
  const missing=p({...epoch,origins:{BOT:zero}});
  assert.equal(Object.hasOwn(missing,'origins'),false);
  assert.equal(Object.hasOwn(missing,'rr_buckets'),false);
  assert.match(evaluationRrLabel(missing),/2–<3: невідомо/);
  const badGroup=p({...epoch,rr_buckets:{...epoch.rr_buckets,GROSS_2_TO_LT3:{...zero,trades:1,wr_pct:0}}});
  assert.equal(Object.hasOwn(badGroup,'rr_buckets'),false);
  const good=p(epoch);
  assert.equal(good.rr_buckets.GROSS_2_TO_LT3.trades,0);
  const notices=[{when:start-1},{when:start},{when:start+1}];
  assert.deepEqual(evaluationNotices(notices,good,asof),[notices[2]]);
  assert.deepEqual(evaluationNotices(notices,null,asof),[]);
});

test('actual compatibility notification path drops old notices even with no new event',()=>{
  const source=readFileSync(new URL('../multi_scanner.js',import.meta.url),'utf8');
  const body=source.slice(source.indexOf('  function checkSlotAlerts(data) {'),source.indexOf('  // === Interactive Trade History Modal ==='));
  const old=[{when:start-10},{when:start+10}];
  const e=projectEvaluationEpoch({...raw.main_summary,evaluation_epoch:epoch},asof);
  for(const serverPresent of [false,true]){
    const run=new Function('evaluationNotices','old','data','serverPresent',`
      let tradeNotices=old.slice(),hasServerJournal=serverPresent,previousEventSnapshot=null,updates=0;
      const syncNotificationJournal=()=>false,eventSnapshot=()=>null,refreshTradeEvents=()=>{updates++};
      ${body}
      checkSlotAlerts(data);
      return {tradeNotices,updates};
    `);
    const out=run(evaluationNotices,old,{main_summary:{evaluation_epoch:e},updated_ts:asof},serverPresent);
    assert.deepEqual(out.tradeNotices,[old[1]]);
    assert.equal(out.updates,1);
    const invalid=run(evaluationNotices,old,{main_summary:{evaluation_epoch:null},updated_ts:asof},serverPresent);
    assert.deepEqual(invalid.tradeNotices,[]);
  }
});

test('top PF reconciles verified origin gross profits/losses; contradictory PF is not displayed',()=>{
  const row={trades:2,wins:1,losses:1,net_usd:0,gross_profit:7,gross_loss:7,wr_pct:50,pf:1};
  const earned={...epoch,trades:2,wins:1,losses:1,realised_usdt:0,wr_pct:50,pf:1,
    origins:{BOT:row,MANUAL:zero,UNKNOWN:zero},
    rr_buckets:{...epoch.rr_buckets,GROSS_2_TO_LT3:row}};
  const p=e=>projectEvaluationEpoch({...raw.main_summary,evaluation_epoch:e},asof);
  assert.equal(p(earned).pf,1);
  assert.equal(p({...earned,pf:20}),null);
  assert.equal(p({...earned,origins:{BOT:row}}).pf,null);
  const altered={...row,gross_profit:8,gross_loss:8};
  assert.equal(Object.hasOwn(p({...earned,rr_buckets:{...earned.rr_buckets,GROSS_2_TO_LT3:altered}}),'rr_buckets'),false);
});

const floorZero=Object.fromEntries(['GROSS_1_70_TO_LT2','GROSS_GE2','GROSS_LT1_70','UNKNOWN','LEGACY_LT2_UNSPLIT'].map(k=>[k,{...zero,planned_gross_rr_n:0,planned_gross_rr_mean:null}]));
test('additive native floor bands: old source is unknown, exact zero source is observed',()=>{
  const p=e=>projectEvaluationEpoch({...raw.main_summary,evaluation_epoch:e},asof);
  const old=p(epoch);
  assert.equal(Object.hasOwn(old,'rr_floor_bands'),false);
  assert.match(evaluationRrLabel(old),/1\.70–<2: невідомо/);
  assert.match(evaluationRrLabel(old),/старий <2 \(не розділено\): невідомо/);
  assert.match(evaluationRrLabel(old),/Попередні групи/);
  const fresh=p({...epoch,rr_floor_bands:floorZero});
  assert.equal(fresh.rr_floor_bands.GROSS_1_70_TO_LT2.trades,0);
  assert.match(evaluationRrLabel(fresh),/1\.70–<2: 0 уг\./);
  assert.match(evaluationRrLabel(fresh),/≥2: 0 уг\./);
});
test('floor bands reconcile BOT only, preserve older unsplit history, reject swapped/contradictory groups',()=>{
  const stat=(w,l,gp,gl)=>({trades:w+l,wins:w,losses:l,net_usd:gp-gl,gross_profit:gp,gross_loss:gl,
    wr_pct:w+l?100*w/(w+l):null,pf:gl?gp/gl:null});
  const low=stat(1,0,10,0),high=stat(1,0,15,0),below=stat(0,1,0,3),
    unknown=stat(0,1,0,2),legacy=stat(0,1,0,4),bot=stat(2,3,25,9);
  const witness=(row,rr)=>({...row,planned_gross_rr_n:rr===null?0:row.trades,planned_gross_rr_mean:rr});
  const split={GROSS_1_70_TO_LT2:{...witness(low,1.7),planned_net_rr_n:1,planned_net_rr_mean:1.5,private:'MUST_NOT_LEAK'},
    GROSS_GE2:witness(high,2),GROSS_LT1_70:witness(below,1.6),UNKNOWN:witness(unknown,null),LEGACY_LT2_UNSPLIT:witness(legacy,1.8)};
  const earned={...epoch,starting_balance_usdt:cash,balance_usdt:cash+16,equity_usdt:cash+16,
    trades:5,wins:2,losses:3,realised_usdt:16,wr_pct:40,pf:25/9,
    origins:{BOT:bot,MANUAL:zero,UNKNOWN:zero},
    rr_buckets:{...epoch.rr_buckets,GROSS_LT2:stat(1,2,10,7),GROSS_2_TO_LT3:high,UNKNOWN:unknown},
    rr_floor_bands:split};
  const p=e=>projectEvaluationEpoch({...raw.main_summary,balance_usdt:cash+16,equity_usdt:cash+16,evaluation_epoch:e},asof);
  const good=p(earned);
  assert.equal(good.rr_floor_bands.GROSS_1_70_TO_LT2.trades,1);
  assert.equal(good.rr_floor_bands.LEGACY_LT2_UNSPLIT.net_usd,-4);
  assert.match(evaluationRrLabel(good),/1\.70–<2: 1 уг\. · \+10\.00 USDT · сер\. плановий net RR 1\.50/);
  assert.match(evaluationRrLabel(good),/≥2: 1 уг\. · \+15\.00 USDT/);
  assert.match(evaluationRrLabel(good),/старий <2 \(не розділено\): 1 уг\. · -4\.00 USDT/);
  assert.doesNotMatch(JSON.stringify(good),/MUST_NOT_LEAK/);
  for(const bad of [{...split,GROSS_GE2:low,GROSS_1_70_TO_LT2:high},
    {...split,GROSS_LT1_70:zero}, {...split,LEGACY_LT2_UNSPLIT:undefined},
    {...split,UNKNOWN:legacy,LEGACY_LT2_UNSPLIT:unknown},
    {...split,GROSS_1_70_TO_LT2:{...split.GROSS_1_70_TO_LT2,planned_gross_rr_mean:3}},
    {...split,GROSS_1_70_TO_LT2:{...split.GROSS_1_70_TO_LT2,planned_gross_rr_n:0,planned_gross_rr_mean:null}},
    {...split,GROSS_GE2:{...split.GROSS_GE2,planned_gross_rr_mean:1.9}},
    {...split,GROSS_LT1_70:{...split.GROSS_LT1_70,planned_gross_rr_mean:1.8}},
    {...split,UNKNOWN:{...split.UNKNOWN,planned_gross_rr_n:1,planned_gross_rr_mean:1.8}},
    {...split,LEGACY_LT2_UNSPLIT:{...split.LEGACY_LT2_UNSPLIT,planned_gross_rr_mean:2.2}},
    {...split,LEGACY_LT2_UNSPLIT:{...split.LEGACY_LT2_UNSPLIT,planned_gross_rr_n:0,planned_gross_rr_mean:null}}]){
    const view=p({...earned,rr_floor_bands:bad});
    assert.equal(Object.hasOwn(view,'rr_floor_bands'),false);
    assert.equal(view.rr_buckets.GROSS_LT2.trades,3);
    assert.match(evaluationRrLabel(view),/1\.70–<2: невідомо/);
  }
});

test('owner cash withdrawal remains separate from net profit, MDD and history',()=>{
  const next=structuredClone(raw),r=next.main_summary,delta=400-cash;
  r.balance_usdt=400;r.equity_usdt=400;
  r.evaluation_epoch={...structuredClone(epoch),balance_usdt:400,equity_usdt:400,capital_adjustment_usdt:delta};
  r.alfa_owner_capital_adjustment_400={operation:'OWNER_20270102_PAPER_BALANCE_400',session_ts:r.financial_session.started_ts,
    epoch_id:epoch.id,applied_ts:asof,balance_before_usdt:cash,balance_after_usdt:400,adjustment_usdt:delta};
  const projected=project(next),v=projected.main_summary.evaluation_epoch;
  assert.equal(v.balance_usdt,400);assert.equal(v.realised_usdt,0);assert.equal(v.scan_mdd_usdt,0);
  assert.equal(v.capital_adjustment_usdt,delta);assert.equal(projected.closed_history.length,1);
  assert.match(evaluationLabel(v),/Коригування капіталу/);
  for(const broken of [{...r.alfa_owner_capital_adjustment_400,adjustment_usdt:-99},
    {...r.alfa_owner_capital_adjustment_400,epoch_id:'wrong'},null]){
    r.alfa_owner_capital_adjustment_400=broken;
    assert.equal(project(next).main_summary.evaluation_epoch,null);
  }
});
