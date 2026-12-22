// StoreKit supplies display prices and eligibility. These IDs and durations are
// the Truckload product contract, never hard-coded storefront prices.
export const monthlyId='online.truelavender.truckload.monthly';
export const annualId='online.truelavender.truckload.annual';
export function subscriptionPlans(products) {
  if (!Array.isArray(products)) return [];
  const ids = new Set();
  const result = [];
  for (const plan of products) {
    const monthly=plan?.id===monthlyId;
    const annual=plan?.id===annualId;
    if (!monthly && !annual) continue;
    if (ids.has(plan.id)) return []; // Ambiguous catalogue: fail closed.
    ids.add(plan.id);
    if (plan.period!==(monthly?'month':'year') ||
        typeof plan.price!=='string' || !plan.price.trim() ||
        plan.offerConfigured !== monthly || typeof plan.trial!=='boolean' ||
        (annual && plan.trial)) return [];
    const trial=monthly&&plan.trial;
    result.push({
      id:plan.id,period:plan.period,
      title:monthly?'Monthly':'Annual',price:plan.price,
      button:trial?'Start 1-month free trial':monthly?'Subscribe monthly':'Subscribe annually',
      disclosure:trial?'1 month free, then '+plan.price+'/month. Renews automatically unless canceled.':
        plan.price+'/'+plan.period+'. Renews automatically unless canceled.'
    });
  }
  // Require both plans before allowing a purchase so the customer has the choice.
  return result.length===2?result.sort((a,b)=>a.period==='month'?-1:b.period==='month'?1:0):[];
}
