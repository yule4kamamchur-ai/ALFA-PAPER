// Read-only evaluation view. Canonical V3 financial summary, ledger and positions
// remain untouched; absence preserves the established financial-session display.
export const EVALUATION_EPOCH_VERSION = 'ALFA_EVALUATION_EPOCH_V1';
const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const number = x => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 1e14;
const nonnegative = x => number(x) && x >= 0;
const count = x => Number.isSafeInteger(x) && x >= 0 && x <= 1e9;
const closeEnough = (a,b,tol=0.031) => number(a) && number(b) && Math.abs(a-b)<=tol;
const clock = x => Number.isSafeInteger(x) && x >= 1577836800000 && x < 4102444800000;
// undefined = not yet introduced by native source. null = introduced but invalid;
// callers must not silently represent the old cohort as the new one.
export function projectEvaluationEpoch(summary, asof) {
  if (!record(summary) || !Object.hasOwn(summary, 'evaluation_epoch')) return undefined;
  const e = summary.evaluation_epoch;
  // An owner cash withdrawal is not a trading loss. Require the matching
  // native receipt, not a residual inferred from an inconsistent balance.
  const receipt=summary.alfa_owner_capital_adjustment_400;
  const hasCash=record(e)&&Object.hasOwn(e,'capital_adjustment_usdt');
  let cash=0;
  if(hasCash||receipt!==undefined){
    if(!hasCash||!record(receipt)||receipt.operation!=='OWNER_20270102_PAPER_BALANCE_400'||
       receipt.epoch_id!==e.id||receipt.session_ts!==summary.financial_session?.started_ts||
       !clock(receipt.applied_ts)||receipt.applied_ts<e.started_ts||receipt.applied_ts>asof||
       !nonnegative(receipt.balance_before_usdt)||receipt.balance_after_usdt!==400||
       receipt.balance_before_usdt<400||!number(e.capital_adjustment_usdt)||
       !closeEnough(receipt.adjustment_usdt,400-receipt.balance_before_usdt,0.001)||
       !closeEnough(e.capital_adjustment_usdt,receipt.adjustment_usdt,0.001))return null;
    cash=e.capital_adjustment_usdt;
  }
  if (!record(e) || e.version !== EVALUATION_EPOCH_VERSION || e.status !== 'OBSERVED' ||
    typeof e.id !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(e.id) ||
    !clock(asof) || !clock(summary.started_ts) || !clock(e.started_ts) ||
    e.started_ts < summary.started_ts || e.started_ts > asof ||
    !nonnegative(e.starting_balance_usdt) || !nonnegative(e.balance_usdt) ||
    !nonnegative(e.equity_usdt) || !number(e.realised_usdt) || !nonnegative(e.scan_mdd_usdt) ||
    ![e.trades,e.wins,e.losses,e.cycles,e.admissions].every(count) ||
    e.wins + e.losses > e.trades ||
    !number(summary.balance_usdt) || Math.abs(e.balance_usdt-summary.balance_usdt)>0.011 ||
    !number(summary.equity_usdt) || Math.abs(e.equity_usdt-summary.equity_usdt)>0.011 ||
    !(e.wr_pct === null || (nonnegative(e.wr_pct) && e.wr_pct <= 100)) ||
    !(e.pf === null || nonnegative(e.pf)) ||
    (e.trades === 0 && (e.wr_pct !== null || e.pf !== null || !closeEnough(e.realised_usdt,0,0.005))) ||
    !closeEnough(e.balance_usdt-e.starting_balance_usdt-cash,e.realised_usdt,0.02) ||
    (e.wins===0 && e.pf!==null && e.pf!==0) ||
    (e.trades > 0 && (!number(e.wr_pct) || Math.abs(e.wr_pct - 100*e.wins/e.trades) > 0.011)) ||
    (e.losses === 0 && e.pf !== null)) return null;
  const out = Object.fromEntries(['version','status','id','started_ts','starting_balance_usdt','balance_usdt',
    'equity_usdt','realised_usdt','scan_mdd_usdt','trades','wins','losses','wr_pct','pf',
    'cycles','admissions'].map(k => [k, e[k]]));
  if(hasCash)out.capital_adjustment_usdt=cash;
  const stats = r => {
    if (!record(r) || ![r.trades,r.wins,r.losses].every(count) ||
      r.wins+r.losses>r.trades || !number(r.net_usd) ||
      !nonnegative(r.gross_profit) || !nonnegative(r.gross_loss) ||
      !(r.wr_pct===null||(nonnegative(r.wr_pct)&&r.wr_pct<=100)) ||
      !(r.pf===null||nonnegative(r.pf)) ||
      !closeEnough(r.net_usd,r.gross_profit-r.gross_loss,0.02) ||
      (r.trades===0&&(r.wr_pct!==null||r.pf!==null||r.gross_profit!==0||r.gross_loss!==0)) ||
      (r.trades>0&&(!number(r.wr_pct)||Math.abs(r.wr_pct-100*r.wins/r.trades)>0.011)) ||
      (r.gross_loss===0?r.pf!==null:(!nonnegative(r.pf)||Math.abs(r.pf-r.gross_profit/r.gross_loss)>0.021)) ||
      (r.wins===0?r.gross_profit!==0:r.gross_profit<=0) || (r.losses===0?r.gross_loss!==0:r.gross_loss<=0)) return null;
    return Object.fromEntries(['trades','wins','losses','net_usd','gross_profit','gross_loss','wr_pct','pf'].map(k=>[k,r[k]]));
  };
  const buckets = ['GROSS_LT2','GROSS_2_TO_LT3','GROSS_3_TO_5','GROSS_GT5','UNKNOWN'];
  const origins = ['BOT','MANUAL','UNKNOWN'];
  const sumsMatch=(group,target)=>Object.values(group).every(Boolean)&&
    ['trades','wins','losses'].every(k=>Object.values(group).reduce((s,r)=>s+r[k],0)===target[k])&&
    closeEnough(Object.values(group).reduce((s,r)=>s+r.net_usd,0),target.net_usd);
  if(record(e.origins)){
    const group=Object.fromEntries(origins.map(k=>[k,stats(e.origins[k])]));
    if(sumsMatch(group,{...e,net_usd:e.realised_usdt})){
      const gp=Object.values(group).reduce((s,r)=>s+r.gross_profit,0),gl=Object.values(group).reduce((s,r)=>s+r.gross_loss,0);
      const expected=gl>1e-7?gp/gl:null; // identical native epoch PF threshold
      if(expected===null?e.pf!==null:(!nonnegative(e.pf)||!closeEnough(e.pf,expected,0.021)))return null;
      out.origins=group;
    }
  }
  if(e.losses>0&&!out.origins){if(e.pf===null)return null;out.pf=null;}
  const rrGroup=(input,keys)=>Object.fromEntries(keys.map(k=>{
    const r=input[k], v=stats(r);
    if(!v)return [k,null];
    for(const key of ['planned_net_rr','planned_gross_rr','planned_net_tp','planned_loss']) {
      const n=r[key+'_n'], keyValue=key.endsWith('_rr')?key+'_mean':key+'_sum_usdt';
      if(count(n)&&n<=r.trades&&(r[keyValue]===null||nonnegative(r[keyValue]))) {
        v[key+'_n']=n;v[keyValue]=r[keyValue];
      }
    }
    return [k,v];
  }));
  const rrSumsMatch=(group,target)=>sumsMatch(group,target)&&['gross_profit','gross_loss'].every(k=>
    closeEnough(Object.values(group).reduce((sum,r)=>sum+r[k],0),target[k]));
  if(record(e.rr_buckets)&&out.origins){
    const group=rrGroup(e.rr_buckets,buckets);
    if(rrSumsMatch(group,out.origins.BOT))out.rr_buckets=group;
  }
  // Native additive floor bands are not inferred from old GROSS_LT2. The
  // pre-upgrade residual has its own row; all rows reconcile against the
  // original signed BOT-only aggregate before the split can be displayed.
  const floorKeys=['GROSS_1_70_TO_LT2','GROSS_GE2','GROSS_LT1_70','UNKNOWN','LEGACY_LT2_UNSPLIT'];
  if(record(e.rr_floor_bands)&&out.origins&&out.rr_buckets){
    const group=rrGroup(e.rr_floor_bands,floorKeys), prior=out.rr_buckets;
    const combine=(keys,src)=>Object.fromEntries(['trades','wins','losses','net_usd','gross_profit','gross_loss']
      .map(k=>[k,keys.reduce((sum,key)=>sum+src[key][k],0)]));
    const floorWitness=(k,r)=>{
      if(!r)return false;
      const n=r.planned_gross_rr_n, mean=r.planned_gross_rr_mean;
      if(!count(n)||n>r.trades)return false;
      if(k==='UNKNOWN')return n===0&&mean===null;
      // Every known group, including the native legacy unsplit residual,
      // carries one frozen gross witness per closed record.
      if(n!==r.trades)return false;
      if(n===0)return mean===null;
      if(!number(mean)||mean<=0)return false;
      // Decimal exact classification is native; allow only insignificant
      // conversion error around the two boundaries, not display rounding.
      const eps=1e-12;
      if(k==='GROSS_1_70_TO_LT2')return mean>=1.70-eps&&mean<2+eps;
      if(k==='GROSS_GE2')return mean>=2-eps;
      if(k==='GROSS_LT1_70')return mean<1.70+eps;
      return mean<2+eps; // LEGACY_LT2_UNSPLIT
    };
    if(rrSumsMatch(group,out.origins.BOT)&&floorKeys.every(k=>floorWitness(k,group[k]))&&
      rrSumsMatch({a:group.GROSS_1_70_TO_LT2,b:group.GROSS_LT1_70,c:group.LEGACY_LT2_UNSPLIT},prior.GROSS_LT2)&&
      rrSumsMatch({all:group.GROSS_GE2},combine(['GROSS_2_TO_LT3','GROSS_3_TO_5','GROSS_GT5'],prior))&&
      rrSumsMatch({unknown:group.UNKNOWN},prior.UNKNOWN))out.rr_floor_bands=group;
  }

  return out;
}
export function evaluationRows(rows, epoch, asof) {
  if (epoch === undefined) return rows;
  if (!epoch || !clock(asof)) return [];
  return rows.filter(r => clock(r?.opened_ts) && clock(r?.closed_ts) &&
    r.opened_ts > epoch.started_ts && r.closed_ts > epoch.started_ts &&
    r.closed_ts >= r.opened_ts && r.closed_ts <= asof);
}
export function evaluationNotices(rows, epoch, asof) {
  if (epoch === undefined) return rows;
  if (!epoch || !clock(asof)) return [];
  return rows.filter(r => clock(r?.when) && r.when > epoch.started_ts && r.when <= asof);
}
export function evaluationLabel(epoch) {
  if (epoch === undefined) return undefined;
  if (!epoch) return 'Нова оцінювальна сесія PAPER · підтверджений зріз відсутній';
  const stamp = new Intl.DateTimeFormat('uk-UA',{timeZone:'Europe/Kyiv',
    year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',
    second:'2-digit',hourCycle:'h23'}).format(new Date(epoch.started_ts));
  const money = v => v.toFixed(2)+' USDT';
  const ratio = (v,s='') => v===null?'—':v.toFixed(2)+s;
  return 'Оцінювальна сесія ALFA PAPER · початок: '+stamp+' Київ · старт: '+money(epoch.starting_balance_usdt)+
    ' · баланс: '+money(epoch.balance_usdt)+' · equity: '+money(epoch.equity_usdt)+
    (number(epoch.capital_adjustment_usdt)?' · Коригування капіталу: '+money(epoch.capital_adjustment_usdt):'')+
    ' · P&L: '+money(epoch.realised_usdt)+' · закрито: '+epoch.trades+
    ' · WR: '+ratio(epoch.wr_pct,'%')+' · PF: '+ratio(epoch.pf)+
    ' · MDD за сканами: '+money(epoch.scan_mdd_usdt)+' · попередня історія збережена окремо від поточного відліку';
}

export function evaluationRrLabel(epoch) {
  if(epoch===undefined)return undefined;
  const fmt = (key,label,group=epoch?.rr_buckets) => {
    const r=group?.[key];
    if(!r)return label+': невідомо';
    const sign=r.net_usd>0?'+':'';
    const net=typeof r.planned_net_rr_mean==='number'&&r.planned_net_rr_n>0?' · сер. плановий net RR '+r.planned_net_rr_mean.toFixed(2):' · плановий net RR —';
    return label+': '+r.trades+' уг. · '+sign+r.net_usd.toFixed(2)+' USDT'+net;
  };
  const floor=epoch?.rr_floor_bands??null;
  const floorLabel=[
    fmt('GROSS_1_70_TO_LT2','1.70–<2',floor),fmt('GROSS_GE2','≥2',floor),
    fmt('GROSS_LT1_70','<1.70',floor),fmt('UNKNOWN','невідомий RR',floor),
    fmt('LEGACY_LT2_UNSPLIT','старий <2 (не розділено)',floor)
  ].join(' | ');
  const detailed=[
    fmt('GROSS_2_TO_LT3','2–<3'),fmt('GROSS_3_TO_5','3–5'),
    fmt('GROSS_LT2','<2'),fmt('GROSS_GT5','>5'),fmt('UNKNOWN','невідомий')
  ].join(' | ');
  return 'Валовий RR (лише закриття ботом) · '+floorLabel+
    (floor?'':' · Попередні групи (без розподілу <2): '+detailed);
}
