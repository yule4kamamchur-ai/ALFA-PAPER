import {advisoryCard,renderAdvisory} from '../p1-advisory.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {paperSizingView} from '../paper-sizing-display.js';
import {MAX_PAIRS,isPaperSymbol} from '../worker/atlas-data.js';

const source=readFileSync(new URL('../multi_scanner.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const css=readFileSync(new URL('../live_terminal.css',import.meta.url),'utf8');
const now=Date.now();
function client(){
  const rows={querySelectorAll:()=>[]},card={querySelector:()=>null,classList:{add(){},remove(){}}};
  const detail={children:[],set textContent(v){this.children=[];this.value=v},get textContent(){return [this.value,...this.children.map(x=>x.textContent)].join(' ')},appendChild(v){this.children.push(v)}};
  const context={advisoryCard,renderAdvisory,paperSizingView,MAX_PAIRS,isPaperSymbol,window:{},document:{title:'Atlas',querySelector:()=>null,createElement:()=>({textContent:''}),
    getElementById:id=>({'ms-rows':rows,'ms-highlight':card,'ms-v164-accounts':detail}[id]||null)}};
  vm.runInNewContext(source.replace(/^import .*$/gm,'').split("  if (document.readyState === 'loading')")[0]+
    `renderSelectedPanel=renderPositionTabs=()=>{};
    globalThis.render=d=>{latestData=d;renderTable(d,false)};
    globalThis.highlight=(item,d)=>{latestData=d;renderHighlight(item)};
    globalThis.research=d=>{latestData=d;renderResearch()};
    })();`, context);
  return {render:context.render,highlight:context.highlight,research:context.research,rows,card,detail};
}

test('OPEN card: compact header, shared live status, native three-column levels and unchanged pending/READY amounts',()=>{
  const ui=client(),item={symbol:'ETH_USDT',label:'Ethereum (ETH)',short:'ETH',side:-1,status:'IN_TRADE',phase:'OPEN',price:1499.83,entry:1509.49,stop:1533.23,initial_stop:1533.23,tp:1462.17,tick:.01,rr:1.99,
    pnl_usd:1.35,grandfathered_5_7:true,quote_valid:true,order_type:'LIMIT',v171_runner:true,profit_lock_trigger_price:1485.75,profit_lock_trigger_r:1,profit_lock_peak_r:.41,sizing:{position_usdt:362.2776,contracts:24,v168_leverage:3,v168_margin_usd:120.7592,portfolio_reserved_risk_usd:6.6687446,v168_net_tp_usd:10.399929,v168_planned_loss_cost_usd:.971144,v168_net_rr_usd:1.5595}};
  const data={updated_ts:now,health:{status:'OK'},main_policy:{allocation_mode:'PRIMARY_ADAPTIVE_FUNDED_COLLATERAL_V1'},portfolio:{risk_usd:15},cm_slot:{active:item}};
  ui.highlight(item,data);
  const markup=ui.card.innerHTML;
  assert.match(markup,/class="ms-open-header">[\s\S]*Ethereum<\/h3>[\s\S]*1499\.83 USDT[\s\S]*↘ SHORT[\s\S]*MEXC ↗/);
  assert.match(markup,/class="ms-open-status-row">[\s\S]*data-pnl-view="open-card"[\s\S]*\+1\.35 USDT[\s\S]*class="p1-panel"/);
  assert.equal([...markup.matchAll(/class="ms-open-level"/g)].length,3);
  assert.match(markup,/ВХІД<\/small><strong class="ms-open-level-price">1509\.49<\/strong>.*<strong>3×<\/strong> <span>· Маржа 120\.76 USDT/);
  assert.match(markup,/СТОП-ЛОСС<\/small><strong class="ms-open-level-price ms-dn">1533\.23<\/strong>.*<strong class="ms-dn">−6\.67 USDT<\/strong> <span>· витрати 0\.97/);
  assert.match(markup,/Перший орієнтир Runner, не обов’язково фіксований вихід/);
  assert.match(markup,/ТЕЙК-ПРОФІТ<\/small><strong class="ms-open-level-price ms-up">1462\.17<\/strong>.*<strong class="ms-up">\+10\.40 USDT<\/strong> <span>· <\/span><strong>R:R 1\.56<\/strong> <span class="ms-open-rr-gross">\(вал\. 1\.99\)/);
  assert.ok(markup.indexOf('Profit Lock:')>markup.indexOf('ms-open-levels'));
  assert.doesNotMatch(markup,/ПОТОЧНИЙ РЕЗУЛЬТАТ|В УГОДІ ·|НОМІНАЛ PAPER|Контракти:|ms-manual-calc|ms-sizing-bar|ms-lvl ms-rr|BTC на вході:|BTC при постановці:|Позиція попереднього розміру/);
  assert.doesNotMatch(source,/manual-position-calculator\.js|renderManualCalculator/);
  assert.match(css,/#ms-highlight \.ms-open-level \{[\s\S]*display:grid;/);
  const openCss=css.slice(css.indexOf('/* OPEN position only: MOON-style'));
  assert.match(openCss,/#ms-highlight \.ms-open-header \{[\s\S]*?border-radius:10px;/);
  assert.match(openCss,/#ms-highlight \.ms-open-status-row \{[\s\S]*?border-radius:10px;/);
  assert.match(openCss,/#ms-highlight \.ms-open-levels \{[^}]*grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(openCss,/#ms-highlight \.ms-open-level \{[^}]*border-radius:9px;[^}]*border:1px solid/);
  assert.doesNotMatch(openCss,/#ms-highlight\s*\{|#ms-highlight\.ms-highlight-(?:profit|loss|open)\s*\{/,'outer surface stays untouched');
  assert.match(openCss,/#ms-highlight \.ms-open-header \.ms-open-asset \{[^}]*font-weight:650; font-size:16px;/);
  assert.match(openCss,/#ms-highlight \.ms-open-pnl \{[^}]*font-size:16px; font-weight:650;/);
  assert.match(openCss,/#ms-highlight \.ms-open-level-price \{[^}]*font-size:15px;[^}]*font-variant-numeric:tabular-nums;/);
  assert.match(openCss,/\.ms-open-level:nth-child\(3\) \.ms-open-level-value > strong:first-child \{flex:0 0 100%;\}/);
  assert.match(openCss,/\.ms-open-level:nth-child\(3\) \.ms-open-level-value > \.ms-open-rr-gross \{[^}]*white-space:nowrap;flex-shrink:0;/);
  assert.match(openCss,/\.ms-open-levels \+ \.ms-portfolio \{[^}]*font-size:11px;/);
  ui.highlight({...item,phase:'PENDING_LIMIT'},data);
  assert.doesNotMatch(ui.card.innerHTML,/ms-open-header|ms-open-levels|BTC на вході:|BTC при постановці:|Позиція попереднього розміру|Позиція попередньої політики/);
  assert.match(ui.card.innerHTML,/class="ms-hl-levels"/);
  assert.match(ui.card.innerHTML,/План\. збиток з витратами: <strong class="ms-dn">−6\.67 USDT/);
  ui.highlight({...item,status:'READY',phase:'READY',valid:true,analysis_fresh:true},data);
  assert.match(ui.card.innerHTML,/class="ms-hl-levels"/);
  assert.doesNotMatch(ui.card.innerHTML,/ms-open-levels|ms-open-header/);
});

test('OPEN moved stop labels initial plan, missing native values remain unknown',()=>{
  const ui=client(),base={symbol:'ORDI_USDT',label:'ORDI',side:-1,status:'IN_TRADE',phase:'OPEN',entry:2.03,stop:2.00,initial_stop:2.065,tp:1.943,price:1.97,tick:.001,be_armed:true,quote_valid:true,v171_runner:true,rr:2.49,sizing:{portfolio_reserved_risk_usd:6.00,v168_planned_loss_cost_usd:.50,v168_net_tp_usd:11.50,v168_net_rr_usd:1.916}};
  const data={updated_ts:now,health:{status:'OK'},cm_slot:{active:base}};
  ui.highlight(base,data);
  assert.match(ui.card.innerHTML,/title="Поточний стоп \(перенесено\)">СТОП-ЛОСС.*2(?:\.0+)?<\/strong>.*поч\. план <\/span><strong class="ms-dn">−6\.00 USDT/);
  assert.match(ui.card.innerHTML,/ТЕЙК-ПРОФІТ.*<strong class="ms-up">\+11\.50 USDT/);
  ui.highlight({...base,sizing:{}},data);
  assert.match(ui.card.innerHTML,/поч\. план <\/span><strong class="ms-dn">—<\/strong>/);
  assert.match(ui.card.innerHTML,/витрати —/);
  assert.match(ui.card.innerHTML,/<strong class="ms-up">—<\/strong> <span>· <\/span><strong>R:R —<\/strong> <span class="ms-open-rr-gross">\(вал\. 2\.49\)/);
});

test('live P&L patch keeps compact OPEN text while original signal row and tab stay distinct',()=>{
  const item={symbol:'ETH_USDT',status:'IN_TRADE',phase:'OPEN',side:-1,entry:1509.49,price:1499.83};
  const mock=(view,tab=false)=>({dataset:{pnlView:view},classList:{remove(){},add(){}},closest:()=>tab?{dataset:{}}:null,setAttribute(k,v){this[k]=v;}});
  const compact=mock('open-card'),signal=mock(undefined),tab=mock(undefined,true);
  const doc={querySelector:()=>null,querySelectorAll:()=>[compact,signal,tab],getElementById:()=>null};
  const ctx={window:{},document:doc,MAX_PAIRS,isPaperSymbol};
  vm.runInNewContext(source.replace(/^import .*$/gm,'').split("  if (document.readyState === 'loading')")[0]+
    `globalThis.patch=(item,data)=>{latestData=data;livePrices[item.symbol]=1499;livePriceTs[item.symbol]=Date.now();patchPositionPnl(item)};})();`,ctx);
  const live={...item,pnl_usd:.50,current_price:1499.83,sizing:{position_usdt:362.2776}};
  ctx.patch(item,{updated_ts:now,health:{status:'OK'},cm_slot:{active:live}});
  assert.match(compact.textContent,/^\+/);
  assert.doesNotMatch(compact.textContent,/В УГОДІ|≈|P&L/);
  assert.match(compact['aria-label'],/модельна оцінка за WS.*P&L \+/);
  assert.match(signal.textContent,/^В УГОДІ · ≈ /);
  assert.match(tab.textContent,/^≈ /);
});

test('four signal cells; neutral and absent strength are empty, real rank and independent labels survive',()=>{
  const ui=client();
  const instrument=(name,relative_alpha)=>({symbol:name+'_USDT',label:name,short:name,side:1,status:'WAIT',price:1,tick:.01,relative_alpha});
  ui.render({updated_ts:now,instruments:[
    instrument('XRP',{available:true,label:'LAGGARD',absolute_label:'NEUTRAL'}),
    instrument('DOGE',{available:true,label:'LAGGARD',absolute_label:'NEUTRAL'}),
    instrument('NEAR',{available:true,label:'NEUTRAL'}),
    instrument('LTC',undefined),
    instrument('LINK',{available:true,label:'LEADER',absolute_label:'LEADER'}),
    instrument('SOL',{available:true,label:'INDEPENDENT'})]});
  const table=html.match(/<table class="ms-table"[\s\S]*?<\/table>/)[0];
  assert.equal([...table.matchAll(/<th role="columnheader"/g)].length,4);
  assert.doesNotMatch(table,/Напрямок/);
  assert.match(table,/colspan="4"/);
  const rows=[...ui.rows.innerHTML.matchAll(/<tr role="row"[\s\S]*?<\/tr>/g)].map(m=>m[0]);
  assert.equal(rows.length,6);
  for(const row of rows)assert.equal([...row.matchAll(/<td role="cell"/g)].length,4);
  for(const row of rows.slice(0,2))assert.match(row,/Аутсайдер ↓ \(ранг\)/);
  for(const row of rows.slice(2,4))assert.match(row,/<td role="cell" class="ms-alpha-cell"><\/td>/);
  assert.match(rows[4],/Лідер ↑/);
  assert.match(rows[5],/Незалежний/);
  assert.doesNotMatch(ui.rows.innerHTML,/ms-direction-cell|>Нейтральний</);
  ui.render({updated_ts:now,instruments:[]});
  assert.match(ui.rows.innerHTML,/colspan="4"/);
});

test('signal grid tracks and mobile areas match the four cells; badges wrap inside their own column',()=>{
  assert.match(css,/--signal-cols:(?:minmax\(0,[\d.]+fr\)\s*){4};/);
  assert.match(css,/grid-template-areas:'asset price alpha decision'/);
  assert.match(css,/grid-template-areas:'asset price alpha' 'decision decision decision'/);
  assert.match(css,/\.ms-alpha-badge\s*\{[^}]*max-width:\s*100%/);
  assert.match(css,/\.ms-alpha-badge\s*\{[^}]*white-space:\s*normal/);
  assert.match(css,/\.ms-alpha-badge\s*\{[^}]*overflow-wrap:\s*anywhere/);
});

test('XRP 23:33 passive baseline risk never appears as an Active PAPER decision',()=>{
  const ui=client();
  const preview={tp:.7872,net_tp_usd:12.642105590288484,planned_loss_usd:8.395925981626416,
    entry:.7661,stop:.7546,rr:1.83478260869566,reason:'ALFA_CLEAN_BASELINE_OBSERVATION_ONLY',
    final_admission_status:'NOT_EVALUATED',eligible:false,money_ok:false};
  const item={symbol:'XRP_USDT',label:'XRP',short:'XRP',side:0,status:'WATCH',price:.767,tick:.0001,
    analysis_fresh:true,quote_valid:true,candidate_count:12,rejection_codes:['ALFA_CLEAN_BASELINE_OBSERVATION_ONLY'],
    v168_best_potential:preview};
  const data={updated_ts:now,health:{status:'OK'}};
  ui.highlight(item,data);
  assert.match(ui.card.innerHTML,/Немає підтвердженого входу/);
  assert.doesNotMatch(ui.card.innerHTML,/Лише дослідницький сценарій|НЕ ВХОДИМО|LONG · ідея|SHORT · ідея/);
  assert.doesNotMatch(ui.card.innerHTML,/0\.787200|12\.64 USDT|8\.40 USDT|class="ms-hl-levels"/);
  // Cached / sanitized worker payloads historically omitted provenance.
  for(const reason of ['ALFA_CLEAN_PROFILE_ROUTE_BLOCKED','ALFA_PRIMARY_NET_TP_LT_10','UNRECOGNIZED_PREVIEW']){
    ui.highlight({...item,rejection_codes:[reason],v168_best_potential:{tp:preview.tp,net_tp_usd:preview.net_tp_usd,planned_loss_usd:preview.planned_loss_usd}},data);
    assert.doesNotMatch(ui.card.innerHTML,/0\.787200|12\.64 USDT|8\.40 USDT|class="ms-hl-levels"/);
    if(reason==='ALFA_CLEAN_PROFILE_ROUTE_BLOCKED')assert.match(ui.card.innerHTML,/Маршрут поза профілем Active PAPER/);
    if(reason==='ALFA_PRIMARY_NET_TP_LT_10')assert.match(ui.card.innerHTML,/Чистий TP нижче фінального мінімуму PAPER 10 USDT/);
  }
});

test('native READY and open positions keep actual levels and persisted economics, not preview fields',()=>{
  const ui=client(),base={symbol:'XRP_USDT',label:'XRP',short:'XRP',status:'READY',side:1,order_type:'LIMIT',
    entry:.7661,stop:.7561,tp:.79,tick:.0001,price:.767,quote_valid:true,analysis_fresh:true,valid:true,
    sizing:{position_usdt:500,contracts:500,v168_leverage:5,v168_margin_usd:100,portfolio_reserved_risk_usd:6.64,v168_net_tp_usd:11.23},
    v168_best_potential:{tp:.7872,net_tp_usd:12.642105590288484,planned_loss_usd:8.395925981626416}};
  const data={updated_ts:now,health:{status:'OK'},main_policy:{allocation_mode:'PRIMARY_ADAPTIVE_FUNDED_COLLATERAL_V1'},portfolio:{risk_usd:15}};
  for(const item of [base,{...base,status:'IN_TRADE',phase:'PENDING_LIMIT'},{...base,status:'IN_TRADE',phase:'OPEN'}]){
    ui.highlight(item,{...data,cm_slot:{active:item}});
    assert.match(ui.card.innerHTML,item.phase==='OPEN'?/class="ms-open-levels"/:/class="ms-hl-levels"/);
    assert.match(ui.card.innerHTML,/0\.7561/);
    assert.match(ui.card.innerHTML,/−6\.64 USDT/);
    assert.match(ui.card.innerHTML,/\+11\.23 USDT/);
    assert.doesNotMatch(ui.card.innerHTML,/0\.787200|12\.64 USDT|8\.40 USDT/);
  }
});


test('actual signal view hides sole passive baseline, retains substantive rejection and real positions',()=>{
  const ui=client(), baseline='ALFA_CLEAN_BASELINE_OBSERVATION_ONLY';
  const item={symbol:'XRP_USDT',label:'XRP',short:'XRP',side:1,status:'WATCH',setup:'SMC_FVG',price:.767,tick:.0001,
    analysis_fresh:true,quote_valid:true,candidate_count:12,rejection_codes:[baseline],opportunity_rank:1,
    v168_best_potential:{reason:baseline,final_admission_status:'NOT_EVALUATED',tp:.7872}};
  const other={...item,symbol:'NEAR_USDT',short:'NEAR',rejection_codes:[baseline,'SMC_NO_STRUCTURAL_TARGET']};
  const data={updated_ts:now,instruments:[item,other]};
  ui.render(data); ui.highlight(item,data);
  assert.match(ui.rows.innerHTML,/Немає підтвердженого входу/);
  assert.match(ui.card.innerHTML,/Немає підтвердженого входу/);
  assert.doesNotMatch(ui.rows.innerHTML+ui.card.innerHTML,/Лише дослідницький сценарій|Місце у рейтингу можливостей|LONG · ідея|0\.7872/);
  ui.highlight(other,data);
  assert.match(ui.card.innerHTML,/структурної цілі/i);
  assert.doesNotMatch(ui.card.innerHTML,/Лише дослідницький сценарій/);
});

test('legacy detail never renders unevaluated previews or research-only reasons',()=>{
  assert.doesNotMatch(source,/Дослідницький preview|Лише дослідницький сценарій — не рішення Active PAPER/);
});

test('cached raw diagnostic rendering hides research observations but retains real portfolio positions and rejection',()=>{
  const ui=client(), old={reason:'ALFA_CLEAN_BASELINE_OBSERVATION_ONLY',final_admission_status:'NOT_EVALUATED',money_basis:'LEGACY_100_RISK_5',rr:1.835,
    planned_loss_usd:8.3959,net_tp_usd:12.6421,tp:.7872};
  ui.research({parallel_v164:{accounts:{PAPER:{mode:'PAPER_SEPARATE_ACCOUNT',equity_usdt:500,trades:0,realised_usdt:0,open_count:1,
    v168:{XRP_USDT:{rejections:[old.reason],best_target_option:old,target_options:[old],target_option_count:99,research24:{a:'SHADOW'},entry_routes:{SMC_FVG:old.reason}},
      NEAR_USDT:{rejections:[old.reason,'SMC_NO_STRUCTURAL_TARGET']}},
    open_positions:[{symbol:'SOL_USDT',side:1,phase:'OPEN',entry:100,stop:99,tp:102,pnl_usd:0}]}}}});
  assert.match(ui.detail.textContent,/NEAR: немає структурної цілі/);
  assert.match(ui.detail.textContent,/SOL_USDT · LONG · OPEN · вхід 100 · SL 99 · TP 102/);
  assert.doesNotMatch(ui.detail.textContent,/XRP|ALFA_CLEAN_BASELINE_OBSERVATION_ONLY|R24 Shadow|12\.64|8\.40|99 вар/);
});

test('contradictory cached READY with explicit baseline rejection cannot show phantom trade levels',()=>{
  const ui=client(), item={symbol:'XRP_USDT',label:'XRP',short:'XRP',status:'READY',side:1,price:.767,entry:.7661,stop:.7546,tp:.7872,tick:.0001,
    analysis_fresh:true,quote_valid:true,valid:true,rejection_codes:['ALFA_CLEAN_BASELINE_OBSERVATION_ONLY']};
  const data={updated_ts:now,health:{status:'OK'}};
  ui.highlight(item,data);
  assert.match(ui.card.innerHTML,/Немає підтвердженого входу/);
  assert.doesNotMatch(ui.card.innerHTML,/ЛІМІТКА ГОТОВА|ВХІД ГОТОВИЙ|ms-hl-levels|0\.7872/);
  ui.highlight({...item,rejection_codes:[],v168_best_potential:{reason:'ALFA_CLEAN_BASELINE_OBSERVATION_ONLY'}},data);
  assert.match(ui.card.innerHTML,/ВХІД ГОТОВИЙ/);
  assert.match(ui.card.innerHTML,/ms-hl-levels/);
});
