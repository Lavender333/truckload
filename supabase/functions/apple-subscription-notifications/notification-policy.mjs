export const bundle='online.truelavender.truckload';
const products=new Set([bundle+'.monthly',bundle+'.annual']);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function acceptedNotification(notification,transaction,environment,appId){
  if(!['Production','Sandbox'].includes(environment)||notification?.version!=='2.0'||
     !uuid.test(notification.notificationUUID??''))throw Error('Invalid notification');
  const data=notification.data;
  if(data&&(data.bundleId!==bundle||data.environment!==environment||
      (environment==='Production'&&data.appAppleId!==appId)))throw Error('Wrong notification app');
  if(data?.signedTransactionInfo&&!transaction)throw Error('Missing verified transaction');
  let original=null;
  if(transaction){
    if(!data?.signedTransactionInfo||transaction.bundleId!==bundle||transaction.environment!==environment)
      throw Error('Wrong transaction app');
    if(products.has(transaction.productId)){
      if(transaction.type!=='Auto-Renewable Subscription'||!/^\d{1,30}$/.test(transaction.originalTransactionId??''))
        throw Error('Wrong transaction type');
      original=transaction.originalTransactionId;
    }
  }
  return {p_environment:environment,p_notification_uuid:notification.notificationUUID,p_original_transaction_id:original};
}

