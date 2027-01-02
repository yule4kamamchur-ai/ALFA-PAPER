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
  let clock=Date.now()-1000,target=1.943,ready=true;
  const openAt=clock-30000;
  function state(){
    const filled={symbol:'ORDI_USDT',side:-1,phase:'OPEN',opened_ts:openAt,initial_stop:2.065,entry:2.03,stop:2.0,tp:target,
      stop_effective_ts:openAt+1000,tick:.001,pnl_usd:0,status:'IN_TRADE',order_type:'MARKET',be_armed:true,trade_id:'test-open'};
    const common={quote_valid:true,analysis_fresh:true,valid:true,quote_ts:clock-1000,tick:.001};
    return {alfa_runtime:{project:'ALFA',mode:'PAPER',schema:1},updated_ts:clock,last_attempt_ts:clock,
      main_profile:'V168_PROFIT_5_7',main_status:'OK',exchange:'MEXC',
      health:{status:'OK',fresh_analysis_count:3,fresh_quotes:3,expected_interval_sec:120},
      main_summary:{mode:'PAPER_SEPARATE_ACCOUNT',asof_ts:clock,started_ts:openAt-86400000,initial_deposit:100,balance_usdt:100,equity_usdt:100,trades:0,wins:0,realised_usdt:0},
      manual_control:{mode:'DISABLED'},
      instruments:[{...common,...filled,label:'ORDI',price:1.99,valid:false},
        {...common,symbol:'LINK_USDT',label:'LINK',status:ready?'READY':'WAIT',side:1,entry:100,stop:99.5,tp:102,price:100,rr:4,order_type:'MARKET'},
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
  const q=k=>page.locator('[data-manual-result="'+k+'"]');
  const val=async(k,expected)=>assert.equal(await q(k).textContent(),expected);
  const input=k=>page.locator('[data-manual-input="'+k+'"]');
  await page.goto(origin);
  await page.locator('.ms-manual-calc').waitFor({timeout:15000});
  assert.match(await page.locator('[data-manual-source]').textContent(),/SHORT.*початковий SL.*2\.065/);
  await val('nominal','58.00 USDT');await val('margin','5.80 USDT');await val('sl','−1.00 USDT');await val('tp','+2.49 USDT');await val('rr','2.49');
  assert.ok(await page.locator('.ms-hl-levels + .ms-manual-calc-anchor .ms-manual-calc').count());
  assert.equal(await input('balance').inputValue(),'20.94');
  // Input event only updates local values, no fetch or scanner render.
  await input('risk').evaluate(el=>{const before=window.calcFetchCount;el.value='2';el.dispatchEvent(new Event('input'));if(window.calcFetchCount!==before)throw Error('calculator requested network');});
  await val('nominal','104.70 USDT');await val('sl','−1.81 USDT');
  assert.match(await page.locator('[data-manual-warning]').textContent(),/Обсяг зменшено/);
  await input('risk').fill('');await val('nominal','—');await input('risk').fill('1.00');
  await page.locator('#ms-rows [data-symbol="LINK_USDT"]').click();
  assert.match(await page.locator('[data-manual-source]').textContent(),/LONG.*READY/);
  await val('nominal','104.70 USDT');await val('sl','−0.52 USDT');await val('tp','+2.09 USDT');
  await page.locator('#ms-rows [data-symbol="SOL_USDT"]').click();
  assert.equal(await page.locator('.ms-manual-calc').count(),0);
  await page.locator('#ms-rows [data-symbol="ORDI_USDT"]').click();
  await input('balance').fill('21.00');await input('balance').focus();
  // New committed generation updates geometry, preserves local edits and focus.
  target=1.94;clock=Date.now();
  await page.waitForFunction(()=>document.querySelector('[data-manual-source]')?.textContent.endsWith('TP/орієнтир 1.94'),{},{timeout:20000});
  assert.equal(await input('balance').inputValue(),'21.00');
  await val('tp','+2.57 USDT');
  assert.equal(await input('balance').evaluate(el=>document.activeElement===el),true);
  for(const width of [320,390,768,1280]){
    await page.setViewportSize({width,height:844});
    const overflow=await page.locator('.ms-manual-calc').evaluate(el=>el.scrollWidth-el.clientWidth);
    assert.ok(overflow<=1,'calculator overflow at '+width+': '+overflow);
  }
  await page.reload();
  await page.locator('.ms-manual-calc').waitFor({timeout:15000});
  assert.equal(await input('balance').inputValue(),'21.00');
  assert.equal(await input('risk').inputValue(),'1.00');
  assert.deepEqual(errors,[]);
  console.log('Browser PASS: ORDI protected SHORT, READY LONG, cap, invalid, asset selection, generation + focus preservation, local-only input, reload, 320/390/768/1280px.');
}finally{await browser.close();await new Promise(r=>server.close(r));}
