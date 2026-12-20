import test from "node:test";
import assert from "node:assert/strict";
import {ALFA_PUBLIC_SOURCE,ALFA_REF_URL,alfaRuntimeUrl,createHandler,projectPublicRuntime,pullPublicRuntime} from "../worker/handler.js";
const own="https://private.alfa.test/public_state.json";
function runtime(t=Date.now()) {
  return {
    alfa_runtime:{project:"ALFA",mode:"PAPER",schema:1},updated_ts:t,
    main_status:"OK",exchange:"MEXC",health:{status:"OK",fresh_quotes:7,fresh_analysis_count:7,raw_diagnostics:"must_not_leak"},
    manual_control:{mode:"DISABLED"},
    main_summary:{asof_ts:t,mode:"PAPER_SEPARATE_ACCOUNT",initial_deposit:100,started_ts:t-900_000,trades:0,wins:0,balance_usdt:100,equity_usdt:100,quiet_hours_active:false,
      v179_setup_optimizer:{routes:{RETEST_12:{active:1,complete:1,censored:0,A:{fills:1},B:{fills:0},C:{fills:0}}}}},
    cm_slot:{active_positions:[{symbol:"APT_USDT",side:1,phase:"PENDING_LIMIT",placed_ts:t,order_type:"LIMIT",signal_id:"secret_test_id"}]},
    quarantine_monitor:{routes:[{route:"RETEST_12",health:"ACTIVE",reason_ua:"raw_details",shadow_after_n:0,v180_rehabilitation:{state:"COLLECTING",primary_closed:0}}]},
    api_token:"do_not_echo",
  };
}
const response=(s,type="text/plain")=>new Response(JSON.stringify(s),{headers:{"Content-Type":type}});
test("only exact public GitHub read, no client token or redirect, narrow projection",async()=>{
  const raw=runtime();
  const handler=createHandler({}, {fetcher:async(url,init)=>{
    assert.equal(url.split("?")[0],ALFA_PUBLIC_SOURCE); assert.match(new URL(url).search,/^\?alfa_cycle=\d+$/);
    assert.equal(init.method,"GET"); assert.equal(init.cache,undefined); assert.equal(init.redirect,"manual");
    assert.deepEqual(Object.keys(init.headers),["Accept","Cache-Control"]);
    assert.equal(init.headers["Cache-Control"],"no-cache");
    return response(raw);
  }});
  // No forwarding of the caller's URL/headers or access credentials to GitHub.
  const r=await handler.fetch(new Request(own+"?upstream=untrusted",{headers:{Authorization:"Bearer private",Cookie:"private"}}),{});
  assert.equal(r.status,200);
  assert.equal(r.headers.get("X-Alfa-Data-Source"),"public-alfa-runtime");
  assert.match(r.headers.get("X-Alfa-Snapshot-Age-Seconds"),/^\d+$/);
  assert.equal(r.headers.get("Cache-Control"),"private, no-store");
  const body=await r.text(), d=JSON.parse(body);
  assert.equal(d.state_at,new Date(raw.updated_ts).toISOString());
  assert.equal(d.entries[0].phase,"PENDING_LIMIT"); assert.equal(d.entries[0].opened_at,null);
  assert.deepEqual(d.research.fills,{A:1,B:0,C:0}); assert.equal(d.performance.win_rate_pct,null);
  assert.doesNotMatch(body,/must_not_leak|secret_test_id|do_not_echo|raw_details|alfa_runtime|api_token/);
});
test("untrusted BZU, live mode, bad as-of, health and future timestamp are rejected",()=>{
  const raw=runtime();
  for(const d of [
    {...raw,alfa_runtime:{...raw.alfa_runtime,project:"BZU"}},
    {...raw,alfa_runtime:{...raw.alfa_runtime,mode:"LIVE"}},
    {...raw,alfa_runtime:{...raw.alfa_runtime,schema:42}},
    {...raw,main_summary:{...raw.main_summary,asof_ts:0}},
    {...raw,main_status:"ERROR"}, {...raw,health:{status:"ERROR"}},
    {...raw,manual_control:{mode:"OPEN"}}, {...raw,main_summary:{...raw.main_summary,initial_deposit:105}},
    {...raw,health:{...raw.health,fresh_quotes:0}}, {...raw,health:{...raw.health,fresh_analysis_count:0}},
    runtime(Date.now()+125_000),
  ]) assert.throws(()=>projectPublicRuntime(d),/invalid_snapshot/);
});
test("malformed MIME, redirect, wrong final URL and oversize responses fail closed",async()=>{
  const raw=runtime();
  await assert.rejects(pullPublicRuntime(async()=>response(raw,"text/html")),/source_mime/);
  await assert.rejects(pullPublicRuntime(async()=>new Response(null,{status:302,headers:{location:"https://unexpected.invalid"}})),/source_redirect/);
  await assert.rejects(pullPublicRuntime(async()=>({ok:true,redirected:true,headers:new Headers({"Content-Type":"text/plain"})})));
  await assert.rejects(pullPublicRuntime(async()=>({ok:true,url:"https://not-allowlisted.test",headers:new Headers({"Content-Type":"text/plain"})})));
  await assert.rejects(pullPublicRuntime(async()=>new Response("x",{headers:{"Content-Type":"text/plain","Content-Length":"10000000"}})));
});
test("public fetch has abort deadline; source failure cannot return invented data",async()=>{
  await assert.rejects(pullPublicRuntime(async(_url,init)=>new Promise((_,reject)=>
    init.signal.addEventListener("abort",()=>reject(init.signal.reason),{once:true})),5),/fetch_timeout/);
  const handler=createHandler({},{fetcher:async()=>new Response(null,{status:503})});
  assert.equal((await handler.fetch(new Request(own),{})).status,503);
});
test("old result retains original age, no misleading fresh clock",async()=>{
  const older=runtime(Date.now()-1_440_000);
  const handler=createHandler({},{fetcher:async()=>response(older)});
  const r=await handler.fetch(new Request(own),{});
  assert.ok(Number(r.headers.get("X-Alfa-Snapshot-Age-Seconds"))>=1_440);
  assert.equal((await r.json()).state_at,new Date(older.updated_ts).toISOString());
});

test("public bundle hard denies every update method and never touches prior private storage",async()=>{
  const h=createHandler({},{fetcher:async()=>response(runtime())});
  const env=Object.defineProperty({},"ALFA_SNAPSHOTS",{get:()=>assert.fail("public read must not touch private storage")});
  for(const method of ["GET","HEAD","POST","PUT","PATCH","DELETE","OPTIONS"]){
    const r=await h.fetch(new Request("https://alfa.example/api/alfa/snapshot",{method}),env);
    assert.equal(r.status,404);
  }
  for(const method of ["POST","PUT","PATCH","DELETE","OPTIONS"])
    assert.equal((await h.fetch(new Request(own,{method}),env)).status,405);
  assert.equal((await h.fetch(new Request(own),env)).status,200);
});
test("ALFA chart projects closed valid bars, real levels/quote and no synthetic BE target",()=>{
  const t=Date.parse("2026-12-20T06:16:43.771Z"),raw=runtime(t);
  const m1=Math.floor(t/60000)*60;
  raw.instruments=[{symbol:"APT_USDT",tick:.001,quote_valid:true,quote_ts:t-800,price:7.5,
    chart_candles_1m:[
      {t:m1-120,o:7,h:8,l:6,c:7.4,v:800,internal:"never"},
      {t:m1-60,o:7.4,h:8,l:7,c:7.5},
      {t:m1,o:7.5,h:8,l:7,c:7.9},
      {t:m1-240,o:99,h:8,l:7,c:7.5},
    ]}];
  raw.cm_slot.active_positions=[{symbol:"APT_USDT",side:1,phase:"OPEN",opened_ts:t-15_000,placed_ts:t-20_000,
    entry:7.5,initial_stop:7.1,stop:7.22,tp:8.1,be_armed:false,v171_runner:true}];
  const o=projectPublicRuntime(raw,t).visual;
  assert.deepEqual(o.instruments[0].candles.M1,[{t:m1-120,o:7,h:8,l:6,c:7.4},{t:m1-60,o:7.4,h:8,l:7,c:7.5}]);
  assert.equal(o.instruments[0].quote_source,"MEXC_ALFA_SCANNER");
  assert.equal(o.instruments[0].position.stop,7.22);
  assert.equal(o.instruments[0].position.initial_stop,7.1);
  assert.equal(o.instruments[0].position.be_trigger,null);
  assert.equal(o.instruments[0].position.next_target,null);
  assert.doesNotMatch(JSON.stringify(o),/internal|never/);
});
test("Today, two days, current week use Kyiv local boundaries; incomplete means unknown",()=>{
  // Kyiv Monday 00:01:00, distinct from UTC Sunday.
  const t=Date.parse("2026-12-20T22:01:00.000Z"),raw=runtime(t);
  raw.main_summary.started_ts=t-3*86400_000;
  raw.main_summary.trades=2;
  raw.closed_history=[
    {symbol:"APT_USDT",side:1,closed_ts:t-25000,opened_ts:t-170_000,net_usd:2,net_r:.2,trade_id:"not-public"},
    {symbol:"LINK_USDT",side:-1,closed_ts:t-70000,opened_ts:t-180_000,net_usd:-1,net_r:-.1},
  ];
  const d=projectPublicRuntime(raw,t).visual;
  assert.equal(d.periods.today.start_date_kyiv,"2026-12-21");
  assert.equal(d.periods.week.start_date_kyiv,"2026-12-21");
  assert.equal(d.periods.today.net_usdt,2);
  assert.equal(d.periods.week.trades,1);
  assert.equal(d.periods.two_days.net_usdt,1);
  assert.doesNotMatch(JSON.stringify(d),/not-public/);
  raw.main_summary.trades=3;
  const partial=projectPublicRuntime(raw,t).visual;
  assert.equal(partial.history_complete,false);
  assert.equal(partial.periods.today.net_usdt,null);
});

test("upstream has one controlled cache key per 30 seconds, never a client key",()=>{
 const start=Date.parse("2026-12-20T07:30:00Z");
 assert.equal(alfaRuntimeUrl(start),alfaRuntimeUrl(start+29_999));
 assert.notEqual(alfaRuntimeUrl(start),alfaRuntimeUrl(start+30_000));
 const x=new URL(alfaRuntimeUrl(start)); assert.equal(x.origin,"https://raw.githubusercontent.com");
 assert.equal(x.pathname,new URL(ALFA_PUBLIC_SOURCE).pathname);
 assert.deepEqual([...x.searchParams.keys()],["alfa_cycle"]);
});


test("stale branch fallback resolves exact published ALFA commit, never a redirect or arbitrary URL",async()=>{
  const now=Date.now(), stale=runtime(now-330_000), current=runtime(now-15_000);
  const sha="c".repeat(40), seen=[];
  const h=createHandler({}, {fetcher:async(url,opts)=>{
    seen.push(url);
    assert.equal(opts.method,"GET"); assert.equal(opts.redirect,"manual");
    if(url===ALFA_REF_URL) return response({ref:"refs/heads/alfa-runtime",object:{type:"commit",sha}},"application/json");
    if(url.includes(sha)) {assert.equal(url,ALFA_PUBLIC_SOURCE.replace("/refs/heads/alfa-runtime/","/"+sha+"/")); return response(current);}
    return response(stale);
  }});
  const a=await h.fetch(new Request(own+"?upstream=untrusted"));
  assert.equal((await a.json()).state_at,new Date(current.updated_ts).toISOString());
  assert.equal(a.headers.get("X-Alfa-Reader"),"commit-fallback");
  await h.fetch(new Request(own));
  assert.equal(seen.filter(x=>x===ALFA_REF_URL).length,1);
  const unsafe=createHandler({}, {fetcher:async(url)=>url===ALFA_REF_URL?
    response({ref:"refs/heads/main",object:{type:"commit",sha:"https://bad.example/"}},"application/json"):response(stale)});
  assert.equal((await (await unsafe.fetch(new Request(own))).json()).state_at,new Date(stale.updated_ts).toISOString());
});
