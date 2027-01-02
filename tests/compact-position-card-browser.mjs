// Real dashboard entry point in Chromium; all market/feed requests mocked.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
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
    const common={quote_valid:true,analysis_fresh:true,valid:true,quote_ts:clock-1000,tick:.001};
    return {alfa_runtime:{project:'ALFA',mode:'PAPER',schema:1},updated_ts:clock,last_attempt_ts:clock,
      main_profile:'V168_PROFIT_5_7',main_status:'OK',exchange:'MEXC',
      health:{status:'OK',fresh_analysis_count:3,fresh_quotes:3,expected_interval_sec:120},
      main_summary:{mode:'PAPER_SEPARATE_ACCOUNT',asof_ts:clock,started_ts:openAt-86400000,initial_deposit:100,balance_usdt:100,equity_usdt:100,trades:0,wins:0,realised_usdt:0},
      manual_control:{mode:'DISABLED'},
      instruments:[{...common,...filled,label:'ORDI',price:1.99,valid:false},
        {...common,symbol:'LINK_USDT',label:'LINK',status:ready?'READY':'WAIT',side:1,entry:100,stop:99.5,tp:102,price:100,rr:4,order_type:'MARKET',sizing:{portfolio_reserved_risk_usd:4.5,v168_planned_loss_cost_usd:.21,v168_net_tp_usd:11.25,v168_net_rr_usd:2.5}},
        {...common,symbol:'SOL_USDT',label:'SOL',status:'WAIT',side:0,price:100}],
      cm_slot:{active_positions:[filled],active:filled},closed_history:[]};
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
  const levels=page.locator('#ms-highlight .ms-hl-levels');
  const level=idx=>levels.locator(':scope > .ms-lvl').nth(idx);
  const checkRemoved=async()=>{
    const card=page.locator('#ms-highlight');
    assert.equal(await card.locator('.ms-manual-calc,.ms-manual-calc-anchor,.ms-lvl.ms-rr,.ms-entry-context-stack').count(),0);
    assert.doesNotMatch(await card.innerText(),/НОМІНАЛ PAPER|BTC на вході:|BTC при постановці:|Позиція попереднього розміру/);
  };
  await page.goto(origin);
  await levels.waitFor({timeout:15000});
  await checkRemoved();
  assert.equal(await levels.locator(':scope > .ms-lvl').count(),3);
  assert.match(await level(0).innerText(),/ВХІД[\s\S]*2\.03[\s\S]*5×[\s\S]*66\.00 USDT/);
  assert.match(await level(1).innerText(),/СТОП-ЛОСС \(ПЕРЕНЕСЕНО\)[\s\S]*Поч\. план\. збиток з витратами: −6\.67 USDT[\s\S]*Планові витрати: 0\.97 USDT/);
  assert.match(await level(2).innerText(),/ТЕЙК-ПРОФІТ[\s\S]*1\.943[\s\S]*\+10\.40 USDT[\s\S]*R:R чистий 1\.56 · валовий 2\.49/);
  assert.equal(await page.locator('#ms-highlight .ms-sizing-bar').count(),0);
  for(const width of [320,390,768,1280]){
    await page.setViewportSize({width,height:844});
    const layout=await levels.evaluate(el=>({
      display:getComputedStyle(el).display, overflow:el.scrollWidth-el.clientWidth,
      rows:[...el.children].map(r=>({top:r.getBoundingClientRect().top,left:r.getBoundingClientRect().left,width:r.getBoundingClientRect().width,overflow:r.scrollWidth-r.clientWidth}))
    }));
    assert.equal(layout.display,'block');
    assert.ok(layout.overflow<=1,'level group overflow at '+width+': '+layout.overflow);
    assert.equal(layout.rows.length,3);
    for(const r of layout.rows){
      assert.ok(r.overflow<=1,'row overflow at '+width);
      assert.ok(Math.abs(r.width-layout.rows[0].width)<=1);
      assert.ok(Math.abs(r.left-layout.rows[0].left)<=1);
    }
    assert.ok(layout.rows[0].top<layout.rows[1].top&&layout.rows[1].top<layout.rows[2].top);
    console.log('Position card '+width+'px: three stacked full-width rows, overflow '+layout.overflow);
  }
  await page.locator('#ms-rows [data-symbol="LINK_USDT"]').click();
  await levels.waitFor();
  await checkRemoved();
  assert.match(await level(1).innerText(),/План\. збиток з витратами: −4\.50 USDT/);
  assert.match(await level(2).innerText(),/\+11\.25 USDT[\s\S]*R:R чистий 2\.50 · валовий 4\.00/);
  await page.locator('#ms-rows [data-symbol="SOL_USDT"]').click();
  assert.equal(await levels.count(),0);
  await page.locator('#ms-rows [data-symbol="ORDI_USDT"]').click();
  target=1.94;missing=true;clock=Date.now();
  await page.waitForFunction(()=>document.querySelector('#ms-highlight .ms-hl-levels .ms-lvl:last-child')?.textContent.includes('1.94')&&document.querySelector('#ms-highlight .ms-hl-levels .ms-lvl:last-child')?.textContent.includes('чистий TP: —'),{},{timeout:20000});
  assert.match(await level(1).innerText(),/Поч\. план\. збиток з витратами: —/);
  assert.match(await level(2).innerText(),/R:R чистий — · валовий 2\.49/);
  await checkRemoved();
  assert.deepEqual(errors,[]);
  console.log('Browser PASS: open protected SHORT, READY LONG, no WAIT geometry, updated snapshot missing amounts remain unknown; calculator/nominal/context/grandfather warning hidden.');
}finally{await browser.close();await new Promise(r=>server.close(r));}
