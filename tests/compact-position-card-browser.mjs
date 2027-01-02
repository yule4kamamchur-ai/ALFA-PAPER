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
      stop_effective_ts:openAt+1000,tick:.001,pnl_usd:-.47,status:'IN_TRADE',order_type:'MARKET',be_armed:true,trade_id:'test-open',rr:2.49,grandfathered_5_7:true,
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
      const style=n=>{const s=getComputedStyle(n);return {display:s.display,border:s.borderTopStyle,borderWidth:parseFloat(s.borderTopWidth),radius:parseFloat(s.borderTopLeftRadius),backgroundColor:s.backgroundColor,backgroundImage:s.backgroundImage,gap:parseFloat(s.columnGap),columns:s.gridTemplateColumns,font:parseFloat(s.fontSize),weight:parseFloat(s.fontWeight),numeric:s.fontVariantNumeric,paddingTop:parseFloat(s.paddingTop),whiteSpace:s.whiteSpace}};
      const tp=levels.lastElementChild.querySelector('.ms-open-level-value'), [net,dot,rr,gross]=tp.children;
      const range=document.createRange();range.selectNodeContents(gross);
      const lock=levels.nextElementSibling?.matches('.ms-portfolio')?levels.nextElementSibling:null;
      const typography={asset:style(header.children[0]),marketPrice:style(header.children[1]),pnl:style(status.children[0]),risk:style(status.querySelector('.p1-title')),levelPrices:[...levels.querySelectorAll('.ms-open-level-price')].map(style),tp:{net:rect(net),rr:rect(rr),rrStyle:style(rr),gross:rect(gross),grossStyle:style(gross),grossLines:range.getClientRects().length,dotDisplay:style(dot).display},lock:lock?style(lock):null};
      return {typography,outer:style(el),tone:el.classList.contains('ms-highlight-profit')?'profit':el.classList.contains('ms-highlight-loss')?'loss':'neutral',header:{...rect(header),style:style(header)},headerCells:[...header.children].map(rect),status:{...rect(status),style:style(status)},statusCells:[...status.children].map(rect),levelGroup:{...rect(levels),style:style(levels)},tiles:[...levels.children].map(r=>({...rect(r),style:style(r),cells:[...r.children].map(rect)}))};
    });
    assert.ok(layout.header.overflow<=1,'header overflow '+width);
    assert.ok(layout.status.overflow<=1,'result strip overflow '+width);
    assert.ok(layout.levelGroup.overflow<=1,'level grid overflow '+width);
    assert.equal(layout.headerCells.length,4);assert.ok(layout.headerCells[0].overflow<=1,'asset truncated at '+width);assert.equal(layout.statusCells.length,2);
    const borders=[layout.header,layout.status,...layout.tiles];
    for(const block of borders){
      assert.equal(block.style.border,'solid');
      assert.ok(block.style.borderWidth>=1&&block.style.radius>=7,'missing separate rounded block');
      assert.ok(block.style.backgroundColor!=='rgba(0, 0, 0, 0)'||block.style.backgroundImage!=='none','missing separate filled surface');
    }
    assert.equal(layout.tiles.length,3);assert.equal(layout.levelGroup.style.display,'grid');
    const type=layout.typography;
    assert.ok(type.asset.font>=15&&type.asset.font<=16&&type.asset.weight>=600&&type.asset.weight<=700,'asset typography');
    assert.ok(type.marketPrice.font>=14&&type.marketPrice.font<=15&&type.marketPrice.numeric.includes('tabular-nums'),'quote typography');
    assert.ok(type.pnl.font>=15&&type.pnl.font<=16&&type.pnl.weight>=600&&type.pnl.weight<=700&&type.pnl.numeric.includes('tabular-nums'),'P&L typography');
    assert.ok(layout.header.style.paddingTop<=6&&layout.status.style.paddingTop<=5,'compact padding');
    assert.ok(type.risk.font<=11,'compact risk badge');
    assert.ok(type.levelPrices.every(p=>p.font===15&&p.numeric.includes('tabular-nums')),'level price typography');
    assert.ok(layout.tiles.every(t=>t.style.paddingTop<=5),'compact tile padding');
    assert.equal(type.tp.dotDisplay,'none','decorative separator hidden only for TP');
    assert.ok(type.tp.rr.y>=type.tp.net.y+type.tp.net.h-1,'net TP must be on its own first line');
    assert.equal(type.tp.grossStyle.whiteSpace,'nowrap');assert.equal(type.tp.grossLines,1,'gross RR must never split');
    assert.ok(type.tp.rrStyle.weight>=600&&type.tp.rr.overflow<=1&&type.tp.gross.overflow<=1,'RR/Gross ratios remain intact and readable');
    if(type.lock)assert.ok(type.lock.font>=11&&type.lock.font<=12,'Profit Lock typography');
    assert.equal(layout.levelGroup.style.borderWidth,0,'group should not be a shared outlined card');
    assert.ok(layout.levelGroup.style.gap>=4,'tiles need visible spacing');
    const mid=c=>c.y+c.h/2;
    const headerLine=width<=360?[layout.headerCells[0],layout.headerCells[1],layout.headerCells[3]]:layout.headerCells;
    for(const cells of [headerLine,layout.statusCells])
      assert.ok(cells.every(c=>Math.abs(mid(c)-mid(cells[0]))<3),'header or status left same row at '+width);
    if(width<=360)assert.ok(layout.headerCells[2].y>=layout.headerCells[0].y+layout.headerCells[0].h,'tiny-phone direction badge occupies a separate line');
    for(const tile of layout.tiles){
      assert.equal(tile.style.display,'grid');assert.equal(tile.cells.length,3);
      assert.ok(tile.overflow<=1,'tile overflow '+width);
      assert.ok(Math.abs(tile.w-layout.tiles[0].w)<=1,'unequal tile widths '+width);
      assert.ok(tile.cells.every(c=>c.overflow<=1),'tile cell overflow '+width+JSON.stringify(tile.cells));
    }
    if(width<=360){
      assert.ok(layout.tiles.every(t=>Math.abs(t.x-layout.tiles[0].x)<=1));
      assert.ok(layout.tiles[0].y<layout.tiles[1].y&&layout.tiles[1].y<layout.tiles[2].y);
    }else{
      assert.ok(layout.tiles.every(t=>Math.abs(t.y-layout.tiles[0].y)<=1));
      assert.ok(layout.tiles[0].x<layout.tiles[1].x&&layout.tiles[1].x<layout.tiles[2].x);
      assert.ok(layout.tiles[1].x-layout.tiles[0].x-layout.tiles[0].w>=3);
      assert.ok(layout.tiles[2].x-layout.tiles[1].x-layout.tiles[1].w>=3);
    }
    // Assert the pre-existing ALFA outer profit/loss backgrounds, not MOON grey.
    if(layout.tone==='profit')assert.equal(layout.outer.backgroundImage,'linear-gradient(145deg, rgb(220, 250, 233), rgb(197, 237, 219) 55%, rgb(239, 252, 244))');
    if(layout.tone==='loss')assert.equal(layout.outer.backgroundImage,'linear-gradient(145deg, rgb(255, 240, 241), rgb(255, 220, 226) 55%, rgb(255, 242, 243))');
    console.log('OPEN tiled card '+width+'px: framed header/result, 3 separate equal tiles, compact type, TP net above intact gross RR, '+layout.tone+' ALFA outer unchanged, no overflow.');
  };
  await page.goto(origin);
  await levels.waitFor({timeout:15000});
  await checkRemoved();
  assert.match(await level(1).innerText(),/поч\. план −6\.67 USDT[\s\S]*витрати 0\.97/);
  assert.match(await level(2).innerText(),/ТЕЙК-ПРОФІТ[\s\S]*1\.943[\s\S]*\+10\.40 USDT[\s\S]*R:R 1\.56[\s\S]*\(вал\. 2\.49\)/);
  assert.match(await level(1).locator('.ms-open-level-label').getAttribute('title'),/перенесено/);
  assert.equal(await card.locator('.ms-sizing-bar').count(),0);
  await mkdir(resolve(root,'artifacts'),{recursive:true});
  await checkLayout(1280);
  await card.screenshot({path:resolve(root,'artifacts','open-card-after-loss-desktop.png'),animations:'disabled'});
  await page.locator('#ms-rows [data-symbol="ETH_USDT"]').click();
  assert.match(await card.locator('.ms-open-header').innerText(),/Ethereum[\s\S]*1499\.83 USDT[\s\S]*↘ SHORT[\s\S]*MEXC/);
  assert.match(await card.locator('.ms-open-status-row').innerText(),/\+1\.35 USDT/);
  assert.match(await card.locator('.ms-open-pnl').getAttribute('title'),/Модельний чистий P&L/);
  assert.equal(await card.locator('.p1-panel').getAttribute('data-p1'),'NORMAL');
  assert.match(await card.locator('.p1-title').innerText(),/Звичайний відкат/);
  assert.doesNotMatch(await card.locator('.ms-open-status-row').innerText(),/ПОТОЧНИЙ РЕЗУЛЬТАТ|В УГОДІ|P&L/);
  assert.match(await level(0).innerText(),/ВХІД[\s\S]*1509\.49[\s\S]*3× · Маржа 120\.76 USDT/);
  assert.match(await level(1).innerText(),/СТОП-ЛОСС[\s\S]*1533\.23[\s\S]*−6\.67 USDT · витрати 0\.97/);
  assert.match(await level(2).innerText(),/ТЕЙК-ПРОФІТ[\s\S]*1462\.17[\s\S]*\+10\.40 USDT[\s\S]*R:R 1\.56[\s\S]*\(вал\. 1\.99\)/);
  assert.match(await level(2).locator('.ms-open-level-label').getAttribute('title'),/Перший орієнтир Runner/);
  assert.match(await card.locator('.ms-open-levels + .ms-portfolio').innerText(),/Profit Lock: \+1\.00R при 1485\.75 · досягнуто 0\.41R/);
  await mkdir(resolve(root,'artifacts'),{recursive:true});
  for(const width of [320,390,768,1280]){
    await checkLayout(width);
    if([390,1280].includes(width)) await card.screenshot({path:resolve(root,'artifacts',width===390?'open-card-after-mobile.png':'open-card-after-desktop.png'),animations:'disabled'});
  }
  await writeFile(resolve(root,'artifacts','README.txt'),'Mocked ETH positive and ORDI negative PAPER fixtures. Screenshots from real dashboard entry point via Chromium: ETH at 390px and 1280px, ORDI at 1280px. Compact typography and spacing, net TP above intact RR/gross; visible separate header, result strip and each level tile; original ALFA outer profit/loss gradients retained. No live ledger, no credentials, no trading or exchange requests. Values are fixed fixture presentation data.\n');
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
  assert.match(await level(2).innerText(),/R:R —[\s\S]*\(вал\. 2\.49\)/);
  await checkRemoved();assert.deepEqual(errors,[]);
  console.log('Browser PASS: ETH/NEAR separated OPEN tiles, ORDI moved stop, READY/WAIT original layout, live fixture refresh unknown, no legacy calculator or verbose labels. Screenshots saved.');
}finally{await browser.close();await new Promise(r=>server.close(r));}
