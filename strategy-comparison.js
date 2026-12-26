/* Read-only, aggregate-only Atlas comparison. Never derive fills from signals. */
const groups = ['adaptive_paper','legacy_shadow'];
const kinds = ['MARKET','LIMIT'];
const counts = ['orders','filled','unfilled','closed','wins'];
const metrics = [...counts,'fill_pct','win_pct','net_usdt','net_r','profit_factor',
  'avg_win_usdt','avg_loss_usdt','realized_mdd_usdt'];
const object = x => !!x && typeof x==='object' && !Array.isArray(x);
const finite = x => typeof x==='number' && Number.isFinite(x) && Math.abs(x)<=1e15;
const count = x => Number.isSafeInteger(x)&&x>=0&&x<=1e8;
const clock = x => Number.isSafeInteger(x)&&x>=1577836800000&&x<4102444800000;
const unknown = () => ({status:'UNKNOWN',...Object.fromEntries(metrics.map(k=>[k,null]))});
function cohort(x,kind){
  if(!object(x)||x.status!=='OBSERVED_RETAINED')return unknown();
  if(!counts.every(k=>count(x[k]))||x.filled>x.orders||x.closed>x.filled||
     x.wins>x.closed||x.filled+x.unfilled>x.orders||
     (kind==='MARKET'&&(x.unfilled!==0||x.filled!==x.orders))||
     !metrics.slice(counts.length).every(k=>x[k]===null||finite(x[k])) ||
     !finite(x.net_usdt))return unknown();
  const ratio=(num,den,v)=>den===0?v===null:finite(v)&&Math.abs(v-100*num/den)<=0.00501;
  if(!ratio(x.filled,x.orders,x.fill_pct)||!ratio(x.wins,x.closed,x.win_pct)||
     (x.profit_factor!==null&&x.profit_factor<0)||
     (x.avg_win_usdt!==null&&x.avg_win_usdt<=0)||
     (x.avg_loss_usdt!==null&&x.avg_loss_usdt>=0)||
     (x.wins===0&&x.avg_win_usdt!==null)||
     (x.wins>0&&x.avg_win_usdt===null)||
     (x.wins===x.closed&&(x.avg_loss_usdt!==null||x.profit_factor!==null))||
     (x.closed>0&&(!finite(x.realized_mdd_usdt)||x.realized_mdd_usdt<0))||
     (x.closed===0&&(x.net_usdt!==0||x.net_r!==0||x.profit_factor!==null||
       x.avg_win_usdt!==null||x.avg_loss_usdt!==null||x.realized_mdd_usdt!==null)))return unknown();
  return {status:'OBSERVED_RETAINED',...Object.fromEntries(metrics.map(k=>[k,x[k]]))};
}
export function projectStrategyComparison(raw,asof){
  if(!object(raw)||raw.status!=='PAIRED'||raw.stats_version!==2||
     raw.window!=='RETAINED_SINCE_SWITCH'||raw.shadow_policy!=='A'||raw.same_feed!==true||
     raw.drawdown_basis!=='REALIZED_CLOSED_TIMESTAMP_BATCH'||
     !clock(asof)||raw.asof_ms!==asof||!clock(raw.since_ms)||raw.since_ms>asof||
     !count(raw.paired_cycles)||raw.paired_cycles<1||
     !groups.every(g=>typeof raw[g+'_retention_limited']==='boolean'))return null;
  const projected={status:'PAIRED',stats_version:2,window:'RETAINED_SINCE_SWITCH',
    drawdown_basis:'REALIZED_CLOSED_TIMESTAMP_BATCH',shadow_policy:'A',same_feed:true,
    asof_ms:asof,since_ms:raw.since_ms,paired_cycles:raw.paired_cycles};
  for(const g of groups){
    projected[g+'_retention_limited']=raw[g+'_retention_limited'];
    projected[g]=Object.fromEntries(kinds.map(k=>[k,cohort(raw[g]?.[k],k)]));
  }
  return projected;
}

const labels = [
  ['orders','Заявки'],['filled','Виконані'],['closed','Закриті'],
  ['win_pct','Win Rate'],['net_usdt','Net P&L'],['profit_factor','Profit Factor'],
  ['avg_win_usdt','Сер. прибуток'],['avg_loss_usdt','Сер. збиток'],
  ['realized_mdd_usdt','Макс. просадка (закриті)'],
];
function value(key,x){
  if(!finite(x))return 'UNKNOWN';
  if(counts.includes(key))return String(x);
  if(key==='win_pct')return x.toFixed(2)+'%';
  if(key==='profit_factor')return x.toFixed(3);
  return x.toFixed(4)+' USDT';
}
// All DOM data uses textContent; malformed/missing snapshots clear stale values.
export function renderStrategyComparison(raw,asof,doc=document){
  const c=projectStrategyComparison(raw,asof);
  const meta=doc.getElementById('ms-strategy-comparison-meta');
  if(meta)meta.textContent=c
    ? 'Зіставні цикли: '+c.paired_cycles+' · від '+new Date(c.since_ms).toLocaleString('uk-UA',{timeZone:'Europe/Kyiv'})+
      ' (Київ) · збережені заявки після перемикання; Legacy Shadow — лише модель, без капіталу PAPER. Просадка за закритими угодами, не поточна equity.'
    : 'UNKNOWN · немає перевіреного зіставного зрізу нового формату.';
  for(const g of groups)for(const k of kinds){
    const root=doc.getElementById('ms-comparison-'+g+'-'+k.toLowerCase());
    if(!root)continue;
    const m=c?.[g]?.[k];
    const status=root.querySelector('[data-comparison-status]');
    if(status)status.textContent=m?.status==='OBSERVED_RETAINED'
      ? (c[g+'_retention_limited']?'Неповна збережена вибірка':'Збережена вибірка')
      : 'UNKNOWN';
    for(const [key,label] of labels){
      const node=root.querySelector('[data-metric="'+key+'"]');
      if(node)node.textContent=label+': '+value(key,m?.[key]);
    }
  }
}
