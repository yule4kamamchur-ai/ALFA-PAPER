// Display-only risk title. No orders, capital changes, fetches or lifecycle authority.
const TITLES=Object.freeze({
  NORMAL:'Звичайний відкат',
  WEAKENING:'Ослаблення структури',
  HIGH_RISK:'Високий ризик SL',
  CRITICAL:'Критично: біля SL',
  UNKNOWN:'Оцінка ризику недоступна'
});
const STATUSES=Object.freeze(['NORMAL','WEAKENING','HIGH_RISK','CRITICAL']);
const STEPS=Object.freeze({M1:60000,M5:300000});
const PRICE_MAX_AGE=30000, ATR_PERIOD=14, EPS=1e-12;
const CURRENT_SOURCES=Object.freeze({WS_KLINE:5000,REST_KLINE:30000,WS_OBSERVED_SEGMENT:30000});

const positive=v=>typeof v==='number'&&Number.isFinite(v)&&v>0;
const stamp=v=>Number.isSafeInteger(v)&&v>0;
const validSymbol=v=>typeof v==='string'&&/^[A-Z0-9]{1,24}_USDT$/.test(v);
const has=(obj,key)=>Object.prototype.hasOwnProperty.call(obj,key);

function unknown(reason) {
  return {status:'UNKNOWN',level:null,title:TITLES.UNKNOWN,reason,currentR:null,
    adverseFraction:null,currentStopAdverseFraction:null,stopGapPct:null,
    protectedStop:null,stopCrossed:null,escalated:false,impulseSource:null,impulseTf:null};
}

function validBar(row,step) {
  return row&&stamp(row.t)&&row.t%step===0&&[row.o,row.h,row.l,row.c].every(positive)&&
    row.l<=Math.min(row.o,row.c)&&Math.max(row.o,row.c)<=row.h;
}

function adverseImpulse(pos,quote,series,now,tick) {
  if(!Array.isArray(series)||!positive(tick)) return null;
  for(const feed of series) {
    if(!feed||feed.symbol!==pos.symbol||feed.verified!==true||!has(STEPS,feed.tf)) continue;
    const step=STEPS[feed.tf], c=feed.current;
    if(!c||!has(CURRENT_SOURCES,c.source)||!validBar(c,step)||
       c.t!==Math.floor(now/step)*step||!stamp(c.ts)||c.ts<c.t||
       c.ts>=c.t+step||c.ts>now||now-c.ts>CURRENT_SOURCES[c.source]||
       c.ts>quote.ts||!Array.isArray(feed.closed))continue;
    if(c.source==='WS_OBSERVED_SEGMENT') {
      // Observed movement from first/latest real tick is not exchange OHLC.
      if(!stamp(c.fromTs)||c.fromTs<c.t||c.fromTs<pos.opened_ts||c.fromTs>=c.ts||
         !Number.isSafeInteger(c.samples)||c.samples<2)continue;
    }else if(c.t<pos.opened_ts)continue; // do not label pre-entry candle movement
    // Fifteen authoritative prior closed bars => ATR14 true ranges; last
    // three define local structure. Never promote a cached forming bar here.
    const wanted=new Set(Array.from({length:ATR_PERIOD+1},(_,i)=>c.t-(i+1)*step));
    const rows=new Map();
    let invalid=false;
    for(const b of feed.closed) {
      if(!b||!wanted.has(b.t))continue;
      if(rows.has(b.t)||!validBar(b,step)||b.t+step>c.t){invalid=true;break;}
      rows.set(b.t,b);
    }
    if(invalid||rows.size!==wanted.size)continue;
    const prev=[...rows.values()].sort((a,b)=>a.t-b.t);
    let tr=0;
    for(let i=1;i<prev.length;i++){
      const b=prev[i],a=prev[i-1];
      tr+=Math.max(b.h-b.l,Math.abs(b.h-a.c),Math.abs(b.l-a.c));
    }
    const atr=tr/ATR_PERIOD,body=pos.side*(c.o-c.c);
    if(!positive(atr)||!positive(body)||body+EPS*atr<.5*atr)continue;
    const local=prev.slice(-3);
    const extreme=pos.side===1?Math.min(...local.map(b=>b.l)):Math.max(...local.map(b=>b.h));
    // A rebound in the newer verified quote must not be presented as an
    // ongoing adverse structural break from an older candle update.
    if(pos.side*(extreme-c.c)+EPS*tick<tick||
       pos.side*(extreme-quote.price)+EPS*tick<tick)continue;
    return {source:c.source,tf:feed.tf};
  }
  return null;
}

/**
 * Compute a title from matched actual position geometry and a fresh quote.
 * verified means the caller checked the same-symbol exchange/scan source,
 * not a fallback price or an inferred timestamp. A caller must also reject a
 * stale/failed native position snapshot before invoking this observer.
 * For a WS quote positionTs is the native position snapshot time; a verified
 * scanner quote may precede scan completion but never opening/SL-effect time.
 */
export function positionRisk(position,quote,nowMs,{positionTs,series=[],tick}={}) {
  const p=position,q=quote;
  if(!stamp(nowMs)||!p||!validSymbol(p.symbol)||![1,-1].includes(p.side)||
     p.phase==='PENDING_LIMIT'||!stamp(p.opened_ts)||p.opened_ts>nowMs||
     ![p.entry,p.stop,p.initial_stop].every(positive))
    return unknown('POSITION_GEOMETRY_UNKNOWN');
  if(p.stop_effective_ts!=null&&(!stamp(p.stop_effective_ts)||p.stop_effective_ts>nowMs))
    return unknown('STOP_CLOCK_UNKNOWN');
  if(positionTs!=null&&(!stamp(positionTs)||positionTs>nowMs||positionTs<p.opened_ts||
      positionTs<(p.stop_effective_ts??0)))return unknown('POSITION_CLOCK_UNKNOWN');
  if(!q||q.verified!==true||q.symbol!==p.symbol||!positive(q.price)||
     !['WS','SCANNER'].includes(q.source)||!stamp(q.ts)||q.ts>nowMs||
     nowMs-q.ts>PRICE_MAX_AGE||q.ts<p.opened_ts||q.ts<(p.stop_effective_ts??0)||
     (q.source==='WS'&&positionTs!=null&&q.ts<positionTs)||
     (q.source==='SCANNER'&&positionTs!=null&&q.ts>positionTs))
    return unknown('QUOTE_UNAVAILABLE_OR_STALE');

  const initialRisk=p.side*(p.entry-p.initial_stop);
  if(!positive(initialRisk))return unknown('INITIAL_RISK_UNKNOWN');
  const currentR=p.side*(q.price-p.entry)/initialRisk;
  const lossDistance=p.side*(p.entry-p.stop);
  const gap=p.side*(q.price-p.stop);
  const stopGapPct=100*(gap/q.price);
  const protectedStop=lossDistance<=0,stopCrossed=gap<=0;
  const currentStopAdverseFraction=protectedStop?null:Math.max(0,p.side*(p.entry-q.price))/lossDistance;
  // Do not imply initial loss exposure for a BE/profit stop. If a loss-side
  // stop was moved outward, original-R deterioration is still shown.
  const adverseFraction=protectedStop?null:Math.max(currentStopAdverseFraction,Math.max(0,-currentR));
  if(!Number.isFinite(currentR)||!Number.isFinite(stopGapPct)||
     (adverseFraction!==null&&!Number.isFinite(adverseFraction)))
    return unknown('NUMERIC_GEOMETRY_UNKNOWN');
  let level=1;
  if(adverseFraction!==null){
    // EPS only compensates binary-float display boundaries, not trade rules.
    if(adverseFraction>=.85-EPS)level=4;
    else if(adverseFraction>=.65-EPS)level=3;
    else if(adverseFraction>=.35-EPS)level=2;
  }
  if(stopCrossed||stopGapPct<.15-EPS)level=4;
  const prior=level;
  const impulse=adverseImpulse(p,q,series,nowMs,positive(tick)?tick:p.tick);
  if(impulse)level=Math.min(4,level+1);
  const status=STATUSES[level-1];
  return {status,level,title:TITLES[status],reason:null,currentR,adverseFraction,
    currentStopAdverseFraction,stopGapPct,protectedStop,stopCrossed,
    escalated:level>prior,impulseSource:impulse?.source??null,impulseTf:impulse?.tf??null};
}
