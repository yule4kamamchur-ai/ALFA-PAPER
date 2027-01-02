// Independent gross estimate for manual MEXC PAPER observation. Never reads/writes trading state or requests a quote.
const DEFAULTS=Object.freeze({balance:'20.94',risk:'1.00',leverage:'10'});
const STORAGE_KEY='alfa.manual-position-calculator.v1';
const number=v=>typeof v==='number'&&Number.isFinite(v)&&v>0;
// Display-only numeric bound: amounts beyond one billion USDT are deliberately
// unavailable rather than losing cent precision (not an exchange or PAPER rule).
const safeMoney=v=>number(v)&&v<=1_000_000_000;
const decimal=v=>{
  if(typeof v!=='string'||!/^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(v.trim()))return null;
  const n=Number(v.trim().replace(',','.'));return number(n)?n:null;
};
const geometry=p=>{
  if(!p||![p.entry,p.stop,p.tp].every(number))return null;
  const side=p.stop<p.entry&&p.tp>p.entry?1:p.stop>p.entry&&p.tp<p.entry?-1:0;
  return side&&side===p.side?side:null;
};

export function calculateManualPosition(plan,settings){
  const side=geometry(plan);
  const balance=decimal(settings?.balance),risk=decimal(settings?.risk),leverage=decimal(settings?.leverage);
  if(!side||!balance||!risk||!leverage||leverage<1)return null;
  const slPct=Math.abs(plan.entry-plan.stop)/plan.entry,tpPct=Math.abs(plan.tp-plan.entry)/plan.entry;
  const marginCap=balance/2,cap=marginCap*leverage,wanted=risk/slPct;
  const nominal=Math.min(wanted,cap),margin=nominal/leverage,sl=nominal*slPct,tp=nominal*tpPct,rr=tpPct/slPct;
  if(![slPct,tpPct,marginCap,cap,wanted,nominal,margin,sl,tp,rr].every(number)||
    ![balance,risk,nominal,margin,sl,tp].every(safeMoney))return null;
  return {side,slPct,tpPct,marginCap,nominal,margin,sl,tp,rr,capped:wanted>cap};
}

// Use current scanner snapshot only; never infer direction from a moved
// protective stop. For an OPEN record the caller has verified position identity
// using riskPositionFor; recheck economics and opening timestamp here.
export function manualPlan(item,data,decision,stale,active,now){
  if(!item||item.phase==='PENDING_LIMIT'||stale||data?.main_status!=='OK'||!['OK','DEGRADED'].includes(data.health?.status)||
    !Number.isSafeInteger(data.updated_ts)||data.updated_ts<=0||data.updated_ts>now||
    !data.instruments?.includes(item)||!decision?.actionable||!decision.showLevels||
    item.analysis_fresh!==true||item.quote_valid!==true||item.research_variant)return null;
  if(item.status==='IN_TRADE'&&item.phase==='OPEN'){
    if(!active||active.phase!=='OPEN'||active.symbol!==item.symbol||active.side!==item.side||
      active.entry!==item.entry||active.stop!==item.stop||active.tp!==item.tp||
      !Number.isSafeInteger(active.opened_ts)||active.opened_ts<=0||active.opened_ts>data.updated_ts||
      active.opened_ts!==item.opened_ts||
      (item.initial_stop!=null&&active.initial_stop!==item.initial_stop))return null;
    const plan={entry:active.entry,stop:active.initial_stop,tp:active.tp,side:active.side,initial:true,kind:'OPEN'};
    return geometry(plan)?plan:null;
  }
  if(item.status!=='READY'||item.valid===false)return null; // A pending LIMIT is not a confirmed fill.
  const plan={entry:item.entry,stop:item.stop,tp:item.tp,side:item.side,initial:false,kind:'READY'};
  return geometry(plan)?plan:null;
}

const money=v=>v<.005&&v>0?'<0.01':v.toFixed(2);
export function formatManualNotional(v){
  if(!safeMoney(v))return '—';
  if(v<.01)return '<0.01';
  // Floors rather than rounds a displayed suggested size above the exact cap.
  // The unrounded value is retained for all arithmetic.
  const scaled=v*100, nearest=Math.round(scaled);
  // Ignore only binary floating-point noise at an exact cent.
  const cents=Math.abs(scaled-nearest)<=Math.min(1e-7,64*Number.EPSILON*Math.abs(scaled))?nearest:Math.floor(scaled);
  return Number.isSafeInteger(cents)?(cents/100).toFixed(2):'—';
}

let panel,source=null,values,focusBefore=null;
const LABELS={balance:'Баланс, USDT',risk:'Ризик, USDT',leverage:'Плече ×'};
function loadSettings(){
  const result={...DEFAULTS};
  try{
    const raw=JSON.parse(localStorage.getItem(STORAGE_KEY)||'null');
    for(const key of Object.keys(DEFAULTS))if(typeof raw?.[key]==='string'&&raw[key].length<=64)result[key]=raw[key];
  }catch{/* Private browsing or disabled storage: retain session-local values. */}
  return result;
}
function createPanel(){
  values=loadSettings();
  const el=document.createElement('section');
  el.className='ms-manual-calc';
  el.setAttribute('aria-label','Локальний калькулятор MEXC');
  el.innerHTML=`<div class="ms-manual-heading"><strong>Калькулятор MEXC · вручну</strong><small>2 слоти · локально</small></div>
    <div class="ms-manual-inputs">${Object.entries(LABELS).map(([k,label])=>`<label>${label}<input type="text" inputmode="decimal" maxlength="64" autocomplete="off" spellcheck="false" data-manual-input="${k}"></label>`).join('')}</div>
    <p class="ms-manual-source" data-manual-source></p>
    <div class="ms-manual-results" role="status" aria-live="polite">
      <span>Номінал <strong data-manual-result="nominal">—</strong></span>
      <span>Маржа <strong data-manual-result="margin">—</strong></span>
      <span>SL (валовий) <strong class="ms-dn" data-manual-result="sl">—</strong></span>
      <span>TP (валовий) <strong class="ms-up" data-manual-result="tp">—</strong></span>
      <span>R:R (валовий) <strong data-manual-result="rr">—</strong></span>
    </div>
    <p class="ms-manual-warning" data-manual-warning role="status" aria-live="polite"></p>
    <p class="ms-manual-note">Оцінка до комісій, фандингу, прослизання і кроку контракту. Номінал у USDT, не кількість контрактів. Не враховано ліквідацію/режим маржі; не ордер і не гарантія виплати.</p>`;
  for(const input of el.querySelectorAll('[data-manual-input]')){
    const key=input.dataset.manualInput;
    input.value=values[key];
    input.addEventListener('input',()=>{
      values[key]=input.value;
      try{localStorage.setItem(STORAGE_KEY,JSON.stringify(values));}catch{}
      paint();
    });
  }
  return el;
}
function paint(){
  if(!panel)return;
  const src=panel.querySelector('[data-manual-source]');
  const warning=panel.querySelector('[data-manual-warning]');
  // User inputs are never interpolated into HTML.
  src.textContent=source?`${source.side===1?'LONG':'SHORT'} · ${source.kind==='OPEN'?'Модель від початкового входу, початковий SL':'План READY (не виконано)'} · Вхід ${source.entry} · SL ${source.stop} · TP/орієнтир ${source.tp}`:'Немає підтверджених актуальних рівнів для розрахунку.';
  const r=calculateManualPosition(source,values);
  const output=r?{nominal:formatManualNotional(r.nominal)+' USDT',margin:formatManualNotional(r.margin)+' USDT',
    sl:'−'+money(r.sl)+' USDT',tp:'+'+money(r.tp)+' USDT',rr:r.rr.toFixed(2)}:{};
  for(const node of panel.querySelectorAll('[data-manual-result]'))node.textContent=output[node.dataset.manualResult]||'—';
  const inputsValid=decimal(values.balance)&&decimal(values.risk)&&decimal(values.leverage)>=1;
  warning.textContent=!inputsValid?'Введіть додатні суми та плече від 1×.':!r&&source?'Розрахунок недоступний: перевірте рівні й параметри.':r?.capped?'Обсяг зменшено: ліміт маржі = ½ балансу. Фактичний валовий ризик нижчий за заданий.':'';
  warning.hidden=!warning.textContent;
}

// Retain local input element identity (including any in-progress edit) across
// 2-minute scanner renders. This panel never invokes the scanner renderer.
export function captureManualCalculatorFocus(){
  const input=panel?.contains(document.activeElement)?document.activeElement:null;
  focusBefore=input?.dataset.manualInput?{input,start:input.selectionStart,end:input.selectionEnd}:null;
}

export function renderManualCalculator(anchor,plan){
  if(!anchor){source=null;focusBefore=null;return;}
  if(!panel)panel=createPanel();
  source=plan;
  if(panel.parentNode!==anchor)anchor.appendChild(panel);
  paint();
  if(focusBefore){const {input,start,end}=focusBefore;input.focus({preventScroll:true});
    if(start!=null&&end!=null)input.setSelectionRange(start,end);}
  focusBefore=null;
}
