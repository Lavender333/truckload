const products=new Set(['online.truelavender.truckload.monthly','online.truelavender.truckload.annual']);
export function isOwnedSubscription(transaction, accountId, environment) {
  return !!transaction && transaction.bundleId==='online.truelavender.truckload'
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
