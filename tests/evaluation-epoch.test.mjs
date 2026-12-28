import test from 'node:test';
import assert from 'node:assert/strict';
import {projectEvaluationEpoch,evaluationRows,evaluationNotices,evaluationLabel,evaluationRrLabel} from '../evaluation-epoch.js';
import {projectAtlasData} from '../worker/atlas-data.js';
import {projectPublicRuntime} from '../worker/handler.js';

const start=1798488000000, asof=start+60000, cash=485.34;
const zero={trades:0,wins:0,losses:0,net_usd:0,gross_profit:0,gross_loss:0,wr_pct:null,pf:null};
const epoch={version:'ALFA_EVALUATION_EPOCH_V1',status:'OBSERVED',id:'1'.repeat(64),started_ts:start,
  starting_balance_usdt:cash,balance_usdt:cash,equity_usdt:cash,realised_usdt:0,scan_mdd_usdt:0,
  trades:0,wins:0,losses:0,wr_pct:null,pf:null,cycles:1,admissions:0,
  rr_buckets:{GROSS_2_TO_LT3:{...zero,planned_net_rr_n:0,planned_net_rr_mean:null},GROSS_3_TO_5:zero},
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
