// Presentation only: use persisted ALFA PAPER amounts, never browser sizing.
const finite=(x,min=0)=>typeof x==='number'&&Number.isFinite(x)&&x>=min;
const money=x=>finite(x)?x.toFixed(2)+' USDT':'—';
const positive=x=>finite(x)&&x>0;
const ratio=x=>positive(x)?x.toFixed(2):'—';
const plus=x=>finite(x)?'+'+money(x):'—';
const minus=x=>finite(x)?'−'+money(x):'—';

export function paperSizingView(item,policy={},portfolio={}){
  const a=item?.sizing||{};
  const newPolicy=policy?.allocation_mode==='PRIMARY_ADAPTIVE_FUNDED_COLLATERAL_V1';
  return {
    nominal:money(a.position_usdt),
    contracts:positive(a.contracts)?String(a.contracts):'—',
    leverage:positive(a.v168_leverage)?String(a.v168_leverage)+'×':'—',
    margin:money(a.v168_margin_usd),
    reservedMargin:money(a.v168_reserved_margin_usd),
    admissionCeiling:money(a.primary_margin_ceiling_usdt),
    admissionFreeCollateral:money(a.primary_funded_free_collateral_usdt),
    plannedLoss:minus(a.portfolio_reserved_risk_usd),
    grossLoss:minus(a.risk_usd),
    lossCost:money(a.v168_planned_loss_cost_usd),
    netTp:plus(a.v168_net_tp_usd),
    grossTp:plus(a.target_profit_usd),
    tpCost:money(a.v168_planned_tp_cost_usd),
    netRR:ratio(a.v168_net_rr_usd),
    grossRR:ratio(item?.rr),
    currentPortfolioRisk:money(portfolio?.used_risk_usd),
    portfolioRiskLimit:money(portfolio?.risk_usd),
    newPolicy,
    policyMarginCeiling:newPolicy?money(policy?.position_margin_usdt):'—',
    policyMinTP:money(policy?.actual_min_net_tp_usd),
    policyMinRR:policy?.actual_min_net_rr===null?'без фіксованого мінімуму':ratio(policy?.actual_min_net_rr),
    policyMinGrossRR:ratio(policy?.actual_min_gross_rr),
    policyMaxNetRR:ratio(policy?.actual_max_net_rr)
  };
}
