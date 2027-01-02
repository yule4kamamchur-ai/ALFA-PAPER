// Real dashboard entry point in Chromium; all market/feed requests mocked.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const root=resolve(new URL('..',import.meta.url).pathname);
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css'};
const server=createServer(async(req,res)=>{
  try{
    const path=new URL(req.url,'http://localhost').pathname;
    const file=resolve(root,'.'+(path==='/'?'/index.html':path));
    if(!file.startsWith(root+'/'))throw Error('path');
    res.writeHead(200,{'Content-Type':types[extname(file)]||'text/plain'});
    res.end(await readFile(file));
  }catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME||undefined,args:['--no-sandbox']});
try{
  let clock=Date.now()-1000,target=1.943,ready=true,missing=false;
  const openAt=clock-30000;
  function state(){
    const filled={symbol:'ORDI_USDT',side:-1,phase:'OPEN',opened_ts:openAt,initial_stop:2.065,entry:2.03,stop:2.0,tp:target,
      stop_effective_ts:openAt+1000,tick:.001,pnl_usd:0,status:'IN_TRADE',order_type:'MARKET',be_armed:true,trade_id:'test-open',rr:2.49,grandfathered_5_7:true,
      sizing:missing?{}:{position_usdt:330,contracts:90,v168_leverage:5,v168_margin_usd:66,portfolio_reserved_risk_usd:6.67,v168_planned_loss_cost_usd:.97,v168_net_tp_usd:10.40,v168_net_rr_usd:1.56}};
    const eth={symbol:'ETH_USDT',label:'Ethereum (ETH)',short:'ETH',side:-1,phase:'OPEN',opened_ts:openAt,initial_stop:1533.23,entry:1509.49,stop:1533.23,tp:1462.17,tick:.01,
      current_price:1499.83,price:1499.83,bid:1499.82,ask:1499.83,v168_checked_quote_ts:clock-1000,pnl_usd:1.35,status:'IN_TRADE',order_type:'MARKET',trade_id:'fixture-eth',rr:1.99,v171_runner:true,
      profit_lock_trigger_price:1485.75,profit_lock_trigger_r:1.0,profit_lock_peak_r:.41,
      sizing:{position_usdt:362.2776,contracts:24,v168_leverage:3,v168_margin_usd:120.7592,portfolio_reserved_risk_usd:6.6687446,v168_planned_loss_cost_usd:.971144,v168_net_tp_usd:10.399929,v168_net_rr_usd:1.5595}};
    const near={...eth,symbol:'NEAR_USDT',label:'NEAR Protocol (NEAR)',short:'NEAR',side:1,entry:2.546,stop:2.48,initial_stop:2.48,tp:2.67,tick:.001,price:2.555,current_price:2.555,bid:2.555,ask:2.556,trade_id:'fixture-near',pnl_usd:.58,profit_lock_trigger_price:2.612};
    const common={quote_valid:true,analysis_fresh:true,valid:true,quote_ts:clock-1000,tick:.001};
    return {alfa_runtime:{project:'ALFA',mode:'PAPER',schema:1},updated_ts:clock,last_attempt_ts:clock,scan_started_ts:clock-1200,
      main_profile:'V168_PROFIT_5_7',main_status:'OK',exchange:'MEXC',
      health:{status:'OK',fresh_analysis_count:5,fresh_quotes:5,expected_interval_sec:120},
      main_summary:{mode:'PAPER_SEPARATE_ACCOUNT',asof_ts:clock,started_ts:openAt-86400000,initial_deposit:100,balance_usdt:100,equity_usdt:100,trades:0,wins:0,realised_usdt:0},
      manual_control:{mode:'DISABLED'},
      instruments:[{...common,...filled,label:'ORDI',price:1.99,valid:false}, {...common,...eth}, {...common,...near},
        {...common,symbol:'LINK_USDT',label:'LINK',status:ready?'READY':'WAIT',side:1,entry:100,stop:99.5,tp:102,price:100,rr:4,order_type:'MARKET',sizing:{portfolio_reserved_risk_usd:4.5,v168_planned_loss_cost_usd:.21,v168_net_tp_usd:11.25,v168_net_rr_usd:2.5}},
        {...common,symbol:'SOL_USDT',label:'SOL',status:'WAIT',side:0,price:100}],
      cm_slot:{active_positions:[filled,eth,near],active:filled},closed_history:[]};
  }
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    const original=window.fetch;window.calcFetchCount=0;
    window.fetch=(...args)=>{window.calcFetchCount++;return original(...args);};
    window.WebSocket=class {constructor(){this.readyState=0;}close(){this.readyState=3;}send(){}};
  });
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin===origin)return route.continue();
    const headers={'access-control-allow-origin':'*','content-type':'application/json'};
    if(url.hostname==='yule4kamamchur-ai.github.io'&&url.pathname.endsWith('/latest.json'))
      return route.fulfill({status:200,headers,body:JSON.stringify({project:'ALFA',mode:'PAPER',schema:1,revision:clock,updated_ts:clock,snapshot:'snapshots/'+clock+'.json'})});
    if(url.hostname==='raw.githubusercontent.com'||url.hostname==='api.github.com'||url.hostname==='yule4kamamchur-ai.github.io')
      return route.fulfill({status:200,headers,body:JSON.stringify(state())});
    return route.fulfill({status:404,headers,body:'{}'});
  });
  const card=page.locator('#ms-highlight');
  const levels=card.locator('.ms-open-levels');
  const level=i=>levels.locator(':scope > .ms-open-level').nth(i);
  const legacy=card.locator('.ms-hl-levels');
  const checkRemoved=async()=>{
    assert.equal(await card.locator('.ms-manual-calc,.ms-manual-calc-anchor,.ms-lvl.ms-rr,.ms-entry-context-stack').count(),0);
    assert.doesNotMatch(await card.innerText(),/НОМІНАЛ PAPER|BTC на вході:|BTC при постановці:|Позиція попереднього розміру/);
  };
  const checkLayout=async(width)=>{
    await page.setViewportSize({width,height:844});
    const layout=await card.evaluate(el=>{
      const header=el.querySelector('.ms-open-header'),status=el.querySelector('.ms-open-status-row'),levels=el.querySelector('.ms-open-levels');
      const rect=n=>{const b=n.getBoundingClientRect();return {x:b.x,y:b.y,w:b.width,h:b.height,overflow:n.scrollWidth-n.clientWidth}};
      return {header:rect(header),headerCells:[...header.children].map(rect),status:rect(status),statusCells:[...status.children].map(rect),levelGroup:rect(levels),rows:[...levels.children].map(r=>({ ...rect(r),display:getComputedStyle(r).display,cells:[...r.children].map(rect)}))};
    });
    assert.ok(layout.header.overflow<=1,'header overflow '+width);
    assert.ok(layout.status.overflow<=1,'status overflow '+width);
    assert.ok(layout.levelGroup.overflow<=1,'level outline overflow '+width);
    assert.equal(layout.headerCells.length,4);assert.ok(layout.headerCells[0].overflow<=1,'asset truncated at '+width);assert.equal(layout.statusCells.length,2);
    assert.equal(layout.rows.length,3);
    for(const cells of [layout.headerCells,layout.statusCells]){
      const mid=c=>c.y+c.h/2;
      assert.ok(cells.every(c=>Math.abs(mid(c)-mid(cells[0]))<3),'header or status left same row at '+width);
    }
    for(const row of layout.rows){
      assert.equal(row.display,'grid');assert.equal(row.cells.length,3);
      assert.ok(row.overflow<=1,'row overflow '+width);
      assert.ok(Math.abs(row.w-layout.rows[0].w)<=1);
      assert.ok(row.cells.every((c,i)=>Math.abs(c.x-layout.rows[0].cells[i].x)<=1),'column mismatch '+width);
      assert.ok(row.cells.every(c=>c.overflow<=1),'cell overflow '+width+JSON.stringify(row.cells));
    }
    assert.ok(layout.rows[0].y<layout.rows[1].y&&layout.rows[1].y<layout.rows[2].y);
    console.log('OPEN card '+width+'px: header 4 cells, status 2 cells, levels 3×3, no overflow.');
  };
  await page.goto(origin);
  await levels.waitFor({timeout:15000});
  await checkRemoved();
  assert.match(await level(1).innerText(),/поч\. план −6\.67 USDT[\s\S]*витрати 0\.97/);
  assert.match(await level(2).innerText(),/ТЕЙК-ПРОФІТ[\s\S]*1\.943[\s\S]*\+10\.40 USDT[\s\S]*R:R 1\.56 \(вал\. 2\.49\)/);
  assert.match(await level(1).locator('.ms-open-level-label').getAttribute('title'),/перенесено/);
  assert.equal(await card.locator('.ms-sizing-bar').count(),0);
  await page.locator('#ms-rows [data-symbol="ETH_USDT"]').click();
  assert.match(await card.locator('.ms-open-header').innerText(),/Ethereum[\s\S]*1499\.83 USDT[\s\S]*↘ SHORT[\s\S]*MEXC/);
  assert.match(await card.locator('.ms-open-status-row').innerText(),/\+1\.35 USDT/);
  assert.match(await card.locator('.ms-open-pnl').getAttribute('title'),/Модельний чистий P&L/);
  assert.equal(await card.locator('.p1-panel').getAttribute('data-p1'),'NORMAL');
  assert.match(await card.locator('.p1-title').innerText(),/Звичайний відкат/);
  assert.doesNotMatch(await card.locator('.ms-open-status-row').innerText(),/ПОТОЧНИЙ РЕЗУЛЬТАТ|В УГОДІ|P&L/);
  assert.match(await level(0).innerText(),/ВХІД[\s\S]*1509\.49[\s\S]*3× · Маржа 120\.76 USDT/);
  assert.match(await level(1).innerText(),/СТОП-ЛОСС[\s\S]*1533\.23[\s\S]*−6\.67 USDT · витрати 0\.97/);
  assert.match(await level(2).innerText(),/ТЕЙК-ПРОФІТ[\s\S]*1462\.17[\s\S]*\+10\.40 USDT · R:R 1\.56 \(вал\. 1\.99\)/);
  assert.match(await level(2).locator('.ms-open-level-label').getAttribute('title'),/Перший орієнтир Runner/);
  assert.match(await card.locator('.ms-open-levels + .ms-portfolio').innerText(),/Profit Lock: \+1\.00R при 1485\.75 · досягнуто 0\.41R/);
  await mkdir(resolve(root,'artifacts'),{recursive:true});
  for(const width of [320,390,768,1280]){
    await checkLayout(width);
    if([390,1280].includes(width)) await card.screenshot({path:resolve(root,'artifacts',width===390?'open-card-after-mobile.png':'open-card-after-desktop.png'),animations:'disabled'});
  }
  await writeFile(resolve(root,'artifacts','README.txt'),'Mocked ETH PAPER fixture; screenshots from real dashboard entry point via Chromium at 390px and 1280px viewport. No live ledger, no credentials, no trading or exchange requests. Values are fixed fixture presentation data.\n');
  await page.locator('#ms-rows [data-symbol="NEAR_USDT"]').click();
  await checkLayout(320);
  assert.match(await card.locator('.ms-open-asset').getAttribute('title'),/NEAR Protocol \(NEAR\)/);
  await page.setViewportSize({width:1280,height:844});
  await page.locator('#ms-rows [data-symbol="LINK_USDT"]').click();
  await legacy.waitFor();assert.equal(await levels.count(),0);
  await checkRemoved();
  assert.match(await legacy.locator(':scope > .ms-lvl').nth(1).innerText(),/План\. збиток з витратами: −4\.50 USDT/);
  assert.match(await legacy.locator(':scope > .ms-lvl').nth(2).innerText(),/\+11\.25 USDT[\s\S]*R:R чистий 2\.50 · валовий 4\.00/);
  await page.locator('#ms-rows [data-symbol="SOL_USDT"]').click();
  assert.equal(await levels.count(),0);assert.equal(await legacy.count(),0);
  await page.locator('#ms-rows [data-symbol="ORDI_USDT"]').click();
  target=1.94;missing=true;clock=Date.now();
  await page.waitForFunction(()=>document.querySelector('#ms-highlight .ms-open-levels .ms-open-level:last-child')?.textContent.includes('1.94')&&document.querySelector('#ms-highlight .ms-open-levels .ms-open-level:last-child')?.textContent.includes('R:R —'),{},{timeout:20000});
  assert.match(await level(1).innerText(),/поч\. план —/);
  assert.match(await level(2).innerText(),/R:R — \(вал\. 2\.49\)/);
  await checkRemoved();assert.deepEqual(errors,[]);
  console.log('Browser PASS: ETH/NEAR OPEN compact layout, ORDI moved stop, READY/WAIT original layout, live fixture refresh unknown, no legacy calculator or verbose labels. Screenshots saved.');
}finally{await browser.close();await new Promise(r=>server.close(r));}
