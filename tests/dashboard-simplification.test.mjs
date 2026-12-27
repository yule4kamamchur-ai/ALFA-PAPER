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
  const context={advisoryCard,renderAdvisory,paperSizingView,MAX_PAIRS,isPaperSymbol,window:{},document:{title:'Atlas',querySelector:()=>null,
    getElementById:id=>({'ms-rows':rows,'ms-highlight':card}[id]||null)}};
  vm.runInNewContext(source.replace(/^import .*$/gm,'').split("  if (document.readyState === 'loading')")[0]+
    `renderSelectedPanel=renderPositionTabs=()=>{};
    globalThis.render=d=>{latestData=d;renderTable(d,false)};
    globalThis.highlight=(item,d)=>{latestData=d;renderHighlight(item)};
    })();`, context);
  return {render:context.render,highlight:context.highlight,rows,card};
}

test('open-position sizing keeps persisted amounts and removes redundant detail',()=>{
  const ui=client(),item={symbol:'APT_USDT',label:'APT',short:'APT',side:1,status:'IN_TRADE',phase:'OPEN',price:.346,entry:.3452,stop:.3383,tp:.3598,tick:.0001,rr:2.12,
    quote_valid:true,sizing:{position_usdt:339.09,contracts:9823,v168_leverage:4,v168_margin_usd:84.77,v168_reserved_margin_usd:85.49,portfolio_reserved_risk_usd:7.5,v168_net_tp_usd:13.6,v168_planned_loss_cost_usd:.5,v168_planned_tp_cost_usd:.7}};
  ui.highlight(item,{updated_ts:now,health:{status:'OK'},main_policy:{allocation_mode:'PRIMARY_ADAPTIVE_FUNDED_COLLATERAL_V1'},portfolio:{risk_usd:15},cm_slot:{active:item}});
  assert.match(ui.card.innerHTML,/class="p1-panel"/);
  assert.match(ui.card.innerHTML,/КОНТРАКТНЕ ПЛЕЧЕ \(PAPER\)<\/small><strong>4×<\/strong><small>Використано: 84\.77 USDT<\/small>/);
  assert.match(ui.card.innerHTML,/ПОЧ\. ПЛАНОВИЙ ЗБИТОК З ВИТРАТАМИ<\/small><strong class="ms-dn">−7\.50 USDT<\/strong><\/div>/);
  assert.match(ui.card.innerHTML,/ПЛАНОВИЙ ЧИСТИЙ ПОТЕНЦІАЛ TP<\/small><strong class="ms-up">\+13\.60 USDT<\/strong><\/div>/);
  assert.doesNotMatch(ui.card.innerHTML,/Поч\. маржа \+ резерв витрат|Вільна маржа до входу|Поточна стеля політики|Валовий SL|Ризик портфеля \(знімок\)|Валовий TP|Поточний мін\. чистий TP|означає: немає підтверджених даних/);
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
