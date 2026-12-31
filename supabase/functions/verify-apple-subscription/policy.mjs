const products=new Set(['online.truelavender.truckload.monthly','online.truelavender.truckload.annual']);
export function isOwnedSubscription(transaction, accountId, environment) {
  return typeof accountId==='string' && accountId.length>0 && ['Sandbox','Production'].includes(environment) && !!transaction && transaction.bundleId==='online.truelavender.truckload'
    && transaction.environment===environment
    && typeof transaction.appAccountToken==='string'
    && transaction.appAccountToken.toLowerCase()===accountId.toLowerCase()
    && products.has(transaction.productId) && transaction.type==='Auto-Renewable Subscription'
    && /^[0-9]{1,30}$/.test(transaction.originalTransactionId??'')
    && /^[0-9]{1,30}$/.test(transaction.transactionId??'');
}
export function isActiveSubscription(transaction, status, renewal, now) {
  if(!transaction||transaction.revocationDate!=null||transaction.isUpgraded===true)return false;
  if(status===1)return Number.isFinite(transaction.expiresDate)&&transaction.expiresDate>now;
  if(status===4)return renewal?.originalTransactionId===transaction.originalTransactionId
    && Number.isFinite(renewal.gracePeriodExpiresDate)&&renewal.gracePeriodExpiresDate>now;
  return false;
}

const ACCESS_TTL_MS=5*60*1000;
export function verifiedSubscription(transaction,status,renewal,accountId,environment,now=Date.now()) {
  if(!Number.isFinite(now)||!isOwnedSubscription(transaction,accountId,environment)
      ||!isActiveSubscription(transaction,status,renewal,now))return null;
  const expiresAtMs=status===4?renewal.gracePeriodExpiresDate:transaction.expiresDate;
  return {accountId,status:status===1&&transaction.offerDiscountType==='FREE_TRIAL'?'trial':'subscribed',
    expiresAtMs,validUntilMs:Math.min(expiresAtMs,now+ACCESS_TTL_MS)};
}
export function inactiveVerification(accountId,now=Date.now()) {
  return {accountId,status:'inactive',expiresAtMs:0,validUntilMs:now+60*1000};
}

