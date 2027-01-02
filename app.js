import { readPageData } from "./pages-reader.js?v=20270102-capital-adjustment-1";
"use strict";
(() => {
  const $=id=>document.getElementById(id);
  const create=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==null&&text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
  const text=(id,v,cls)=>{const e=$(id);e.textContent=v;if(cls!==undefined)e.className=cls;};
  const fin=n=>typeof n==="number"&&Number.isFinite(n);
  const pos=n=>fin(n)&&n>0;
  const ts=v=>fin(v)?v:typeof v==="string"?Date.parse(v):NaN;
  const wrap=v=>Array.isArray(v)?v:[];
  const key=v=>String(v??"").slice(0,160);
  const symbol=v=>typeof v==="string"&&/^[A-Z0-9]{1,18}_USDT$/.test(v);
  const uk=new Intl.NumberFormat("uk-UA",{minimumFractionDigits:2,maximumFractionDigits:2});
  const signed=(v,suffix="")=>fin(v)?(v>0?"+":"")+uk.format(Object.is(v,-0)?0:v)+(suffix?" "+suffix:""):"—";
  const kyiv=new Intl.DateTimeFormat("uk-UA",{timeZone:"Europe/Kyiv",dateStyle:"short",timeStyle:"medium"});
  const datefmt=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Kyiv",year:"numeric",month:"2-digit",day:"2-digit"});
  const timefmt=new Intl.DateTimeFormat("uk-UA",{timeZone:"Europe/Kyiv",hour:"2-digit",minute:"2-digit"});
  const h4fmt=new Intl.DateTimeFormat("uk-UA",{timeZone:"Europe/Kyiv",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
  const fmtTs=v=>fin(ts(v))&&ts(v)>0?kyiv.format(new Date(ts(v))):"—";
  const shortDate=s=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)?s.split("-").reverse().join("."):"";
  const tone=v=>!fin(v)||v===0?"":v>0?"positive":"negative";
  const states={ACTIVE:"Активний",SHADOW_QUARANTINE:"У карантині",PROBATION_STRICT:"На випробуванні",PROBATION_REHABILITATED:"Реабілітований",COLLECTING:"Збір даних",EVIDENCE_READY:"Готовий до PAPER-випробування"};
  const names={today:"Сьогодні",two_days:"За 2 дні",week:"Поточний тиждень"};
  const periods={M1:60,M5:300,M15:900,H4:14400};
  const colors={entry:"#f97316",stop:"#ef4444",target:"#22c55e",be:"#eab308",quote:"#94a3b8"};
  let data=null, chosen=null, tf="M15", period="today", busy=false, fallback=false, pointer=null, expanded=false;
  function current(){return wrap(data?.visual?.instruments).find(x=>x?.symbol===chosen);}
  function sizeFor(i){const tick=pos(i?.tick)?i.tick:.01;return Math.max(0,Math.min(8,Math.ceil(-Math.log10(tick)-1e-10)));}
  function nprice(v,i){return pos(v)?v.toFixed(sizeFor(i)):"—";}
  function barsFor(i){
    const step=periods[tf], asof=ts(data?.state_at);
    if(!fin(asof))return [];
    const uniq=new Map();
    for(const b of wrap(i?.candles?.[tf]).slice(0,200)){
      if(!b||!Number.isSafeInteger(b.t)||b.t<=0||b.t%step!==0||(b.t+step)*1000>asof||![b.o,b.h,b.l,b.c].every(pos)||b.h<Math.max(b.o,b.c)||b.l>Math.min(b.o,b.c)||b.h<b.l)continue;
      uniq.set(b.t,b);
    }
    return [...uniq.values()].sort((a,b)=>a.t-b.t);
  }
  function levels(i){
    const result=[];
    const p=i?.position;
    if(p&&["OPEN","PENDING_LIMIT","READY"].includes(p.phase)){
      const push=(v,c,label,priority=0)=>{if(pos(v))result.push({v,c,label,priority});};
      push(p.entry,colors.entry,"Вхід",4);push(p.stop,colors.stop,"SL",5);
      const reached=p.v171_runner&&p.initial_target_reached===true;
      push(p.tp,reached?colors.quote:colors.target,reached?"Досягнуто":p.v171_runner?"Runner":"TP",2);
      const z=p.next_target;
      if(reached&&z&&z.projected===false){for(const v of new Set([z.low,z.high]))push(v,colors.target,"Ціль",2);}
      push(p.be_trigger,colors.be,p.be_armed?"Б/У":"Поріг Б/У",3);
    }
    const asof=ts(data?.state_at);
    if(pos(i?.price)&&fin(i?.quote_ts)&&fin(asof)&&i.quote_ts<=asof+1000&&asof-i.quote_ts<=120000)result.push({v:i.price,c:colors.quote,label:"MEXC",priority:1});
    return result;
  }
  function draw(){
    const c=$("candles"), plot=$("plot"), rect=plot.getBoundingClientRect();
    if(!rect.width||!rect.height)return;
    const i=current(), all=barsFor(i), ratio=Math.min(window.devicePixelRatio||1,3);
    $("empty-chart").hidden=all.length>0;
    c.width=Math.round(rect.width*ratio);c.height=Math.round(rect.height*ratio);
    const ctx=c.getContext("2d");
    if(!ctx)return;
    ctx.scale(ratio,ratio);ctx.clearRect(0,0,rect.width,rect.height);
    if(!all.length)return;
    const w=rect.width,h=rect.height, right=w<500?58:85, left=6, top=12, bottom=h-27, last=w-right, iw=last-left;
    const count=Math.min(all.length,Math.max(24,Math.floor(iw/(w<500?5:8))));
    const bs=all.slice(-count), lv=levels(i);
    let low=Math.min(...bs.map(b=>b.l),...lv.map(l=>l.v)), high=Math.max(...bs.map(b=>b.h),...lv.map(l=>l.v));
    const span=Math.max(high-low,high/1000,pos(i?.tick)?i.tick*4:0);
    low-=span*.08;high+=span*.08;
    const y=v=>top+(high-v)/(high-low)*(bottom-top);
    const step=iw/(bs.length+3), x=k=>left+(k+0.7)*step, rightLabel=w-right+5;
    ctx.font="11px system-ui";ctx.textBaseline="middle";
    ctx.strokeStyle="#263548";ctx.fillStyle="#8fa1b8";ctx.lineWidth=1;
    for(let k=0;k<=5;k++){const yy=top+(bottom-top)*k/5;
      ctx.beginPath();ctx.moveTo(left,yy+.5);ctx.lineTo(last,yy+.5);ctx.stroke();ctx.fillText(nprice(high-(high-low)*k/5,i),rightLabel,yy);
    }
    const tickEvery=Math.max(1,Math.round(bs.length/(w<500?4:7)));
    for(let k=tickEvery-1;k<bs.length;k+=tickEvery){const xx=x(k);ctx.beginPath();ctx.moveTo(xx,top);ctx.lineTo(xx,bottom);ctx.stroke();
      ctx.save();ctx.textAlign="center";ctx.fillText((tf==="H4"?h4fmt:timefmt).format(new Date(bs[k].t*1000)),xx,bottom+14);ctx.restore();
    }
    ctx.beginPath();ctx.moveTo(left,bottom+.5);ctx.lineTo(w,bottom+.5);ctx.moveTo(last+.5,top-6);ctx.lineTo(last+.5,bottom);ctx.stroke();
    const body=Math.max(1,Math.min(12,step*.58));
    bs.forEach((b,k)=>{const xx=x(k),up=b.c>=b.o;ctx.strokeStyle=ctx.fillStyle=up?"#2bbe9d":"#ed6b72";
      ctx.beginPath();ctx.moveTo(xx,y(b.h));ctx.lineTo(xx,y(b.l));ctx.stroke();
      ctx.fillRect(xx-body/2,Math.min(y(b.o),y(b.c)),body,Math.max(1,Math.abs(y(b.o)-y(b.c))));
    });
    const plotted=[];
    for(const l of [...lv].sort((a,b)=>b.priority-a.priority)){
      const yy=y(l.v);ctx.strokeStyle=l.c;ctx.globalAlpha=.65;ctx.setLineDash(l.label==="MEXC"||l.label.includes("Б/У")?[2,4]:[7,4]);
      ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(last,yy);ctx.stroke();ctx.setLineDash([]);ctx.globalAlpha=1;
      let labelY=yy;
      for(let offset=0;offset<=36;offset+=14){
        const found=[yy+offset,yy-offset].find(z=>z>top-2&&z<bottom-3&&!plotted.some(prev=>Math.abs(prev-z)<14));
        if(found!==undefined){labelY=found;break;}
      }
      plotted.push(labelY);ctx.fillStyle=l.c;ctx.globalAlpha=.16;ctx.fillRect(last+1,labelY-7,right-2,14);ctx.globalAlpha=1;
      ctx.fillStyle=l.c;ctx.fillText(nprice(l.v,i),rightLabel,labelY);
    }
    const opened=i?.position?.opened_ts;
    if(fin(opened)&&i.position.phase==="OPEN"){
      const k=bs.findIndex(b=>b.t*1000<=opened&&opened<(b.t+periods[tf])*1000);
      if(k>=0){const side=i.position.side===-1||i.position.side==="SHORT",xx=x(k),yy=y(side?bs[k].h:bs[k].l)+(side?-7:7);
        ctx.fillStyle=colors.entry;ctx.beginPath();ctx.moveTo(xx,yy+(side?4:-4));ctx.lineTo(xx-4,yy+(side?-3:3));ctx.lineTo(xx+4,yy+(side?-3:3));ctx.fill();}
    }
    if(pointer&&pointer.x>left&&pointer.x<last&&pointer.y>top&&pointer.y<bottom){
      const k=Math.max(0,Math.min(bs.length-1,Math.round((pointer.x-left)/step-.7))), b=bs[k],xx=x(k);
      ctx.strokeStyle="#96a4b4";ctx.setLineDash([2,4]);ctx.beginPath();ctx.moveTo(xx,top);ctx.lineTo(xx,bottom);ctx.moveTo(left,pointer.y);ctx.lineTo(last,pointer.y);ctx.stroke();ctx.setLineDash([]);
      const label=[["O",b.o],["H",b.h],["L",b.l],["C",b.c]].map(([a,v])=>a+" "+nprice(v,i)).join("  ");
      ctx.fillStyle="#c9d7e8";ctx.fillText(label,left+3,top+5);
    }
  }
  function paintChart(){
    const i=current(), p=i?.position, b=barsFor(i), q=levels(i).some(l=>l.label==="MEXC");
    text("chart-title",(i?.symbol||"Графік активу")+" · "+tf);
    const short=p&&(p.side===-1||p.side==="SHORT"), direction=p?(short?"SHORT":"LONG"):"";
    text("position",p?(p.phase==="OPEN"?"Відкрита PAPER-позиція":p.phase==="PENDING_LIMIT"?"PAPER-ліміт очікує виконання":"Сигнал PAPER")+" · "+direction+" · "+nprice(p.entry,i):"");
    text("target-key",p?.v171_runner?"● Орієнтир Runner":"● TP");
    text("be-key",pos(p?.be_trigger)?(p.be_armed?"● Б/У":"● Поріг Б/У"):"● Б/У не задано");
    text("price-key",q?"● Ціна MEXC · сканер":"● Ціна MEXC недоступна");
    let n=b.length?"Київ · закриті свічки до "+fmtTs((b.at(-1).t+periods[tf])*1000)+".":"Київ · підтверджені свічки цього таймфрейму недоступні.";
    if(p?.phase==="OPEN"&&fin(p.opened_ts))n+=" Вхід "+fmtTs(p.opened_ts)+".";
    if(q)n+=" Сіра лінія — ціна MEXC із перевіреного скану.";
    text("chart-note",n);
    for(const btn of document.querySelectorAll("[data-tf]"))btn.setAttribute("aria-pressed",String(btn.dataset.tf===tf));
    draw();
  }
  function assetButtons(){
    const all=wrap(data?.visual?.instruments).filter(x=>symbol(x?.symbol));
    if(!all.some(x=>x.symbol===chosen))chosen=(all.find(x=>x.position?.phase==="OPEN")||all.find(x=>x.position?.phase==="PENDING_LIMIT")||all[0])?.symbol??null;
    const parent=$("symbols"), focused=document.activeElement?.dataset?.asset;
    const b=all.map(i=>{const v=create("button",i.symbol.replace("_USDT","")+(i.position?.phase==="OPEN"?" · OPEN":i.position?.phase==="PENDING_LIMIT"?" · LIMIT":""),i.position?.phase==="OPEN"?"open":"");v.dataset.asset=i.symbol;v.type="button";v.setAttribute("aria-pressed",String(i.symbol===chosen));return v;});
    parent.replaceChildren(...b);
    if(!b.length)parent.append(create("span","Очікуємо активи ALFA","muted"));
    if(focused)b.find(x=>x.dataset.asset===focused)?.focus();
  }
  function rowsFor(id){
    const reference=ts(data?.state_at);if(!fin(reference))return [];
    const ordinal=v=>{
      const t=ts(v);
      if(!fin(t)||t<=0)return NaN;
      const p=Object.fromEntries(datefmt.formatToParts(new Date(t)).map(q=>[q.type,q.value]));
      return Date.UTC(+p.year,+p.month-1,+p.day)/86400000;
    };
    const today=ordinal(reference), weekday=new Date(today*86400000).getUTCDay();
    const start=id==="week"?today-(weekday+6)%7:id==="two_days"?today-1:today;
    return wrap(data?.visual?.closed_history||data?.closed).filter(x=>{
      const close=ts(x.closed_ts??x.closed_at),day=ordinal(close);
      return fin(close)&&close<=reference&&day>=start&&day<=today;
    }).sort((a,b)=>ts(b.closed_ts??b.closed_at)-ts(a.closed_ts??a.closed_at));
  }
  function cardRows(){
    const p=data?.visual?.periods;
    for(const id of Object.keys(names)){
      const n=p?.[id], ok=n?.complete===true&&fin(n.net_usdt)&&Number.isSafeInteger(n.trades)&&n.trades>=0;
      text(id+"-total",ok?n.trades+" уг. · "+signed(n.net_usdt,"USDT"):"Недоступно",ok?tone(n.net_usdt):"");
      const date=shortDate(n?.start_date_kyiv), end=fin(ts(data?.state_at))?[...datefmt.formatToParts(new Date(ts(data.state_at)))].filter(x=>x.type!=="literal").reduce((a,x)=>(a[x.type]=x.value,a),{}):null;
      const until=end?[end.day,end.month,end.year].join("."):"";
      const label=date&&until&&date!==until?date+" – "+until:date||until;
      text(id+"-meta",ok?[label,(n.wins??"—")+" + / "+(n.losses??"—")+" −",signed(n.net_r,"R")].filter(Boolean).join(" · "):"Повноту ALFA-історії не підтверджено");
    }
    const q=data?.visual?.quarantine?.summary;
    const count=q&&["active_count","total_count","quarantined_count"].every(k=>Number.isInteger(q[k])&&q[k]>=0);
    text("q-total",count?"Активних: "+q.active_count+"/"+q.total_count+" · Карантин: "+q.quarantined_count:"Очікуємо дані",count&&q.quarantined_count>0?"negative":"");
    text("q-meta",count?(q.probation_count?"На випробуванні: "+q.probation_count:q.quarantined_count===0?"Карантин порожній":"Переглянути причини та журнал переходів"):"Стан сетапів недоступний");
  }
  function tableRow(values){
    const tr=create("tr");
    for(const v of values)tr.append(Array.isArray(v)?create("td",v[0],v[1]):create("td",v));
    return tr;
  }
  function emptyRow(message,count){const tr=create("tr"),cell=create("td",message,"empty");cell.colSpan=count;tr.append(cell);return tr;}
  function fillTable(id,list,empty,num,render){
    $(id).replaceChildren(...(list.length?list.map(render):[emptyRow(empty,num)]));
  }
  function kpis(id,list){$(id).replaceChildren(...list.map(x=>create("span",x,"kpi")));}
  function renderHistory(){
    const p=data?.visual?.periods?.[period], actual=rowsFor(period);
    const known=p?.complete===true&&fin(p?.net_usdt), partial=known&&Number.isInteger(p.trades)&&actual.length!==p.trades;
    text("history-title","Історія угод · "+names[period]);
    text("history-detail","ALFA PAPER · Київ"+(partial?" · у таблиці лише доступні записи, підсумок із повного зрізу":""));
    kpis("history-kpis",known?[p.trades+" угод",signed(p.net_usdt,"USDT"),signed(p.net_r,"R")]:["Точний підсумок недоступний"]);
    fillTable("history-rows",actual,known&&p.trades===0?"За цей період закритих угод немає.":"Придатних записів у поточному зрізі немає.",5,x=>{
      const n=x.net_usdt??x.net_usd;
      return tableRow([key(x.symbol)||"—",key(x.setup||x.route||x.v167_route)||"—",fmtTs(x.closed_ts??x.closed_at),key(x.reason||x.close_origin)||"—",[signed(n,"USDT"),tone(n)]]);
    });
    for(const btn of document.querySelectorAll("[data-dialog-period]"))btn.setAttribute("aria-pressed",String(btn.dataset.dialogPeriod===period));
  }
  function renderJournal(){
    const q=data?.visual?.quarantine, s=q?.summary, counts=s&&["active_count","total_count","quarantined_count"].every(k=>Number.isInteger(s[k]));
    kpis("journal-kpis",counts?["Активних: "+s.active_count+"/"+s.total_count,"Карантин: "+s.quarantined_count,"Випробування: "+(s.probation_count??"—")]:["Стан карантину недоступний"]);
    fillTable("journal-events",wrap(q?.events).slice(0,100),counts?"Переходів у карантин або виходів із нього ще не зафіксовано.":"Журнал недоступний.",4,x=>tableRow([key(x.kyiv)||fmtTs(x.ts??x.time??x.at_ms),key(x.route??x.setup)||"—",key(x.event_ua??x.event)||"—",key(x.detail_ua??x.detail)||"—"]));
    const order={SHADOW_QUARANTINE:0,PROBATION_STRICT:1,PROBATION_REHABILITATED:2,ACTIVE:3};
    const routes=wrap(q?.routes).slice(0,80).sort((a,b)=>(order[a.legacy_status??a.health]??9)-(order[b.legacy_status??b.health]??9));
    fillTable("journal-routes",routes,"У цьому зрізі немає даних по сетапах.",4,x=>tableRow([key(x.setup??x.route)||"—",states[x.legacy_status??x.health]||"—",x.legacy_shadow_count??x.shadow_after_n??"—",states[x.abc_status??x.v180_rehabilitation?.state]||"—"]));
  }
  function show(){
    const as=ts(data.state_at), age=Date.now()-as, stale=age>6*60000||age<-60000;
    text("asof","Зріз: "+fmtTs(as)+" · Київ");
    text("health",stale||fallback?"Останній доступний зріз ALFA":data.scan_health==="OK"?"ALFA PAPER · дані підтверджено":"ALFA PAPER · обмежені дані",stale||fallback||data.scan_health!=="OK"?"warn":"");
    const n=$("notice");n.hidden=!(fallback||stale);
    n.textContent=fallback?"Збережений зріз ALFA: розширені дані графіка й періодів можуть бути недоступні.":"Показано останній перевірений зріз. Це не поточна ринкова ціна.";
    const b=data.performance??{};
    text("balance",signed(b.balance_usdt,"USDT").replace(/^\+/,""));
    text("equity",signed(b.equity_usdt,"USDT").replace(/^\+/,""));
    text("paper-start",fin(data.visual?.started_ts)?"Початок відліку ALFA PAPER: "+fmtTs(data.visual.started_ts)+" (Київ). Підсумки враховують лише закриті угоди ALFA.":"Початок відліку ALFA PAPER: немає підтвердженого часу в цьому зрізі.");
    assetButtons();paintChart();cardRows();
    if($("history").open)renderHistory();
    if($("journal").open)renderJournal();
  }
  async function refresh(){
    if(busy)return;busy=true;
    const ctl=new AbortController(), deadline=setTimeout(()=>ctl.abort(),10000);
    try{
      const res=await readPageData("./public_state.json",{cache:"no-store",credentials:"same-origin",signal:ctl.signal});
      if(!res.ok)throw new Error();
      const d=await res.json(), as=ts(d?.state_at);
      if(d?.project!=="ALFA"||d?.mode!=="PAPER"||d?.schema_version!==1||!fin(as)||as>Date.now()+60000||data&&as<ts(data.state_at))throw new Error();
      data=d;fallback=res.headers.get("X-Alfa-Data-Source")==="private-alfa-fallback";show();
    }catch{
      text("health",data?"Останній доступний зріз ALFA":"Немає перевіреного зрізу ALFA","warn");
      const n=$("notice");n.hidden=false;n.textContent=data?"Оновлення недоступне. Показано раніше підтверджені дані ALFA.":"Джерело тимчасово недоступне. Дані не підставляються.";
    }finally{clearTimeout(deadline);busy=false;}
  }
  $("symbols").addEventListener("click",e=>{const a=e.target.closest("[data-asset]");if(a){chosen=a.dataset.asset;assetButtons();paintChart();}});
  for(const b of document.querySelectorAll("[data-tf]"))b.addEventListener("click",()=>{tf=b.dataset.tf;pointer=null;paintChart();});
  for(const b of document.querySelectorAll("[data-period]"))b.addEventListener("click",()=>{period=b.dataset.period;renderHistory();$("history").showModal();});
  for(const b of document.querySelectorAll("[data-dialog-period]"))b.addEventListener("click",()=>{period=b.dataset.dialogPeriod;renderHistory();});
  for(const b of document.querySelectorAll("[data-close]"))b.addEventListener("click",()=>$((b.dataset.close)).close());
  $("journal-open").addEventListener("click",()=>{renderJournal();$("journal").showModal();});
  $("plot").addEventListener("pointermove",e=>{if(e.pointerType==="touch")return;const r=$("plot").getBoundingClientRect();pointer={x:e.clientX-r.left,y:e.clientY-r.top};draw();});
  $("plot").addEventListener("pointerleave",()=>{pointer=null;draw();});
  function mode(v){expanded=v;$("chart-panel").classList.toggle("expanded",v);document.body.classList.toggle("chart-scroll-lock",v);$("fullscreen").setAttribute("aria-pressed",String(v));text("fullscreen-label",v?"Згорнути":"Повний екран");draw();}
  $("fullscreen").addEventListener("click",async()=>{if(expanded){if(document.fullscreenElement)await document.exitFullscreen().catch(()=>{});mode(false);return;}const p=$("chart-panel");if(p.requestFullscreen){try{await p.requestFullscreen();mode(true);return;}catch{}}mode(true);});
  document.addEventListener("fullscreenchange",()=>{if(!document.fullscreenElement&&expanded)mode(false);});
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&expanded&&!document.fullscreenElement&&!$("history").open&&!$("journal").open)mode(false);});
  new ResizeObserver(draw).observe($("plot"));
  refresh();
  setInterval(()=>{if(document.visibilityState==="visible")refresh();},15000);
  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")refresh();});
})();
