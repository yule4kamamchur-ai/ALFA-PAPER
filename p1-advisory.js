// Display only. Keep the source IDs inside the raw-to-public projection.
const labels = {
  ORIGIN_HELD: ['CURRENT','Угода актуальна','Ціна утримує ключовий рівень.'],
  NORMAL_PULLBACK: ['PULLBACK','Звичайний відкат','Структура угоди зберігається.'],
  WEAKENING: ['WATCH','Потрібна увага','Ціна перетнула ключовий рівень на M5.'],
  AT_RISK: ['WATCH','Потрібна увага','Пробій на M15 очікує підтвердження на M5.'],
  STALLED: ['WATCH','Потрібна увага','Рух у бік цілі зупинився, а структура слабшає.'],
  CONFIRMED_BREAK: ['EXIT_RECOMMENDED','Рекомендовано вийти','Після пробою на M15 ціна не повернула рівень на M5.'],
  DATA_UNKNOWN: ['UNKNOWN','Оцінка недоступна','Бракує підтверджених даних.']
};
function valid(row) {
  return typeof row?.reason==='string' && Object.hasOwn(labels,row.reason)
    && labels[row.reason][0]===row.status && ['OBSERVED','DATA_UNKNOWN'].includes(row.clock_status)
    && (row.reason!=='STALLED' || row.clock_status==='OBSERVED');
}
const open = i => i?.status==='IN_TRADE' && i.phase==='OPEN';
export function projectAdvisories(raw, atlas) {
  const batch=raw.p1_advisory, ts=atlas.updated_ts;
  if (batch?.version!==1 || batch.asof_ms!==ts || !Array.isArray(batch.positions)
      || batch.positions.length>atlas.instruments.length || !Array.isArray(raw.instruments)) return;
  const slots=['cm_slot','oil_slot','metal_slot'].flatMap(key=>{
    const s=raw[key];
    return Array.isArray(s?.active_positions)?s.active_positions:[s?.active];
  });
  for(const item of atlas.instruments.filter(open)){
    const same=x=>x?.symbol===item.symbol;
    const pos=slots.filter(same), records=raw.instruments.filter(same), matches=batch.positions.filter(same);
    if(pos.length!==1 || records.length!==1 || matches.length!==1) continue;
    const row=matches[0];
    if(row.asof_ms!==ts || row.opened_ts!==item.opened_ts || !valid(row)
        || typeof row.signal_id!=='string' || !row.signal_id.trim() || row.signal_id.length>512) continue;
    if(![pos[0],records[0]].every(x=>x.phase==='OPEN' && x.signal_id===row.signal_id
        && x.opened_ts===item.opened_ts && x.side===item.side && x.entry===item.entry
        && !x.data_gap && x.lifecycle_quality!=='DATA_GAP' && x.quality!=='DATA_GAP')) continue;
    const {status,reason,clock_status}=row;
    item.p1={asof_ms:ts,status,reason,clock_status};
  }
}

const kyiv=new Intl.DateTimeFormat('uk-UA',{timeZone:'Europe/Kyiv',day:'2-digit',month:'2-digit',
  hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
export function advisoryView(item, ts, now=Date.now()) {
  if(!open(item)) return null;
  const row=item.p1;
  const dated=Number.isSafeInteger(ts) && ts>0 && ts<4102444800000;
  const stale=!dated || now<ts || now-ts>300000;
  const [status,title,reason]=!stale && valid(row) && row.asof_ms===ts
    ? labels[row.reason] : labels.DATA_UNKNOWN;
  return {status,title,time:dated?kyiv.format(ts)+' · Київ':'Час невідомий',
    reason:stale?'Очікуємо свіжих даних сканера.':reason,
    note:status!=='UNKNOWN' && row.clock_status==='DATA_UNKNOWN'
      ?'Лише структура · неповна історія M1 від входу':''};
}

// Static markup, textContent only. Never insert a server message or raw ID.
export const advisoryCard='<section class="p1-panel" role="status" aria-label="Оцінка угоди">'+
  '<div><strong class="p1-title"></strong><span class="p1-time"></span></div>'+
  '<div class="p1-reason"></div><div class="p1-note"></div>'+
  '<div class="p1-policy">Оцінка не закриває угоду автоматично.</div></section>';

export function renderAdvisory(el,item,ts,now=Date.now(),compact=false) {
  if(!el) return;
  const view=advisoryView(item,ts,now);
  el.hidden=!view;
  if(!view) return;
  el.dataset.p1=view.status;
  if(compact){el.textContent=view.title;return;}
  for(const key of ['title','time','reason','note']){
    const node=el.querySelector('.p1-'+key);
    if(node.textContent!==view[key]) node.textContent=view[key];
  }
}
