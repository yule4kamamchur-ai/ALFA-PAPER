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
// Bounded native detail codes only. Never expose arbitrary error strings,
// anchor, signal identifiers, candle prices or raw diagnostic objects.
const details = Object.freeze({
  AWAIT_FULL_POST_FILL_M15:'Очікуємо першу повну закриту M15-свічку після входу.',
  PRIOR_RECEIPT_INVALID:'Немає узгодженого попереднього запису.',
  ORIGIN_IDENTITY_CHANGED:'Не збігається зафіксована структура входу.',
  SOURCE_IDENTITY_MISMATCH:'Не збігаються ідентифікатори позиції в джерелі.',
  SOURCE_NOT_OPEN:'Джерело не підтвердило відкриту позицію.',
  SOURCE_TICK_UNKNOWN:'Немає підтвердженого структурного кроку ціни.',
  SOURCE_ANALYSIS_STALE:'Структурний аналіз несвіжий.',
  SOURCE_DATA_GAP:'У даних зафіксована прогалина.',
  SOURCE_LIFECYCLE_QUALITY:'Якість супроводу не підтверджена.',
  SOURCE_GEOMETRY_MISMATCH:'Геометрія позиції не збігається.',
  SOURCE_CURSOR_STALE:'Курсор супроводу відстає.',
  SOURCE_OPENED_FUTURE:'Час відкриття в майбутньому відносно зрізу.',
  CROSS_FRAME_OHLC_CONFLICT:'Свічки різних таймфреймів не узгоджуються.',
  SOURCE_BAR_REVISION:'Раніше отримана свічка змінилася.',
  INPUT_INVALID:'Вхідні дані неповні або некоректні.',
  INVALID_POSITION:'Позицію не вдалося підтвердити.',
  BAR_REVISION:'Раніше отримана свічка змінилася.',
  CLOCK_REWIND:'Часове спостереження відкотилося назад.',
  INVALID_CHECKPOINT:'Контрольний запис не підтверджено.',
  NO_CLOSED_M1:'Немає підтверджених закритих M1-свічок.',
  INVALID_BAR_TIME:'Некоректний час свічки.',
  INVALID_RECEIPT_TIME:'Некоректний час отримання свічки.',
  BAR_IDENTITY:'Не збігається ідентифікатор свічки.',
  INVALID_OHLC:'Некоректні OHLC свічки.',
  MISSING_START:'Бракує початку історії після входу.',
  STALE_END:'Кінець історії несвіжий.',
  GAP:'Прогалина у свічках.',
  INVALID_RISK:'Початковий ризик не підтверджено.',
  NUMERIC_ERROR:'Некоректні числові дані.',
  INVALID_OR_MISSING_INPUT:'Вхідні дані відсутні або некоректні.',
  BAD_SWEEP:'Не підтверджено sweep.',
  BAD_ZONE:'Не підтверджено структурну зону.',
  MISSING_ORIGIN_ZONE:'Відсутня зафіксована зона входу.',
  ORIGIN_NOT_KNOWN:'Початкову структуру не підтверджено на час входу.',
  INVALID_ORIGIN_GEOMETRY:'Початкова геометрія не підтверджена.',
  BAR_CLOCK:'Некоректний час свічки.',
  BAR_RECEIPT:'Некоректний час отримання свічки.',
  WRONG_SYMBOL:'Свічка не належить потрібному активу.',
  DUPLICATE_OR_MISALIGNED:'Дубль або неправильна межа свічки.',
  BAD_OHLC:'Некоректні OHLC свічки.',
  GAP_OR_STALE:'Прогалина або несвіжі свічки.',
  BAD_CLOCK:'Час позиції не підтверджено.',
  BAD_POSITION:'Запис позиції не підтверджено.',
  BAD_CURSOR:'Курсор структури не підтверджено.',
  BAD_BREAK:'Запис пробою не підтверджено.',
  BAD_RETEST:'Запис ретесту не підтверджено.',
  CONFLICTING_CLOSE:'Ціни закриття різних таймфреймів не збігаються.',
  INCOMPLETE_RECORD:'Запис неповний.',
});
const clockFields=Object.freeze([['last_m1_close_ms','M1',60000],['last_m5_close_ms','M5',300000],
  ['last_m15_close_ms','M15',900000]]);
function closedClock(value,step,ts) {
  return Number.isSafeInteger(value)&&value>=1577836800000&&value<4102444800000&&
    value%step===0&&Number.isSafeInteger(ts)&&value<=ts;
}
function nativeDetails(row,item,ts,legacyClock=false) {
  const out={};
  if(row.reason==='DATA_UNKNOWN'&&typeof row.detail_reason==='string'&&Object.hasOwn(details,row.detail_reason))
    out.detail_reason=row.detail_reason;
  for(const [key,,step] of clockFields)if(closedClock(row[key],step,ts))out[key]=row[key];
  // Earlier producer versions kept the last verified M1 close in the
  // observed incremental clock, not as a separate root field.
  const clock=row.clock;
  if(legacyClock&&!Object.hasOwn(row,'last_m1_close_ms')&&row.clock_status==='OBSERVED'&&clock?.status==='OBSERVED'&&
      closedClock(clock.last_close_ms,60000,ts))out.last_m1_close_ms=clock.last_close_ms;
  const first=row.first_full_post_fill_m15_ms,opened=item.opened_ts;
  if(out.detail_reason==='AWAIT_FULL_POST_FILL_M15'&&Number.isSafeInteger(opened)&&
    Number.isSafeInteger(first)&&first===Math.ceil(opened/900000)*900000+900000&&
    first>ts&&first<4102444800000)out.first_full_post_fill_m15_ms=first;
  return out;
}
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
    item.p1={asof_ms:ts,status,reason,clock_status,...nativeDetails(row,item,ts,true)};
  }
}

// The native structural receipt remains projected for read-only provenance.
// It can never override the live-price risk title, and no stale structural
// assessment is displayed as if current.
const liveTitles=Object.freeze({
  NORMAL:['Звичайний відкат',1], WEAKENING:['Ослаблення структури',2],
  HIGH_RISK:['Високий ризик SL',3], CRITICAL:['Критично: біля SL',4],
  UNKNOWN:['Оцінка ризику недоступна',null]
});
export function advisoryView(item,ts,now=Date.now(),risk=null) {
  if(!open(item))return null;
  const fresh=Number.isSafeInteger(ts)&&ts>0&&Number.isSafeInteger(now)&&now>=ts&&now-ts<=300000;
  const status=fresh&&risk&&typeof risk.status==='string'&&Object.hasOwn(liveTitles,risk.status)&&
    risk.level===liveTitles[risk.status][1]?risk.status:'UNKNOWN';
  return {status,title:liveTitles[status][0]};
}

// Title only; textContent never interprets a native string or HTML.
export const advisoryCard='<section class="p1-panel" role="status" aria-label="Оцінка ризику угоди">'+
  '<strong class="p1-title"></strong></section>';
export function renderAdvisory(el,item,ts,now=Date.now(),compact=false,risk=null) {
  if(!el)return;
  const view=advisoryView(item,ts,now,risk);
  el.hidden=!view;
  if(!view)return;
  el.dataset.p1=view.status;
  const node=compact?el:el.querySelector('.p1-title');
  if(node&&node.textContent!==view.title)node.textContent=view.title;
}
