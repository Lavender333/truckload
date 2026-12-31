// Deployment stays disabled until the App Store credentials and sandbox tests are ready.
import { createClient } from 'npm:@supabase/supabase-js@2.119.0';
import { AppStoreServerAPIClient, Environment, SignedDataVerifier } from 'npm:@apple/app-store-server-library@3.1.0';
import { Buffer } from 'node:buffer';
import { isOwnedSubscription, verifiedSubscription, inactiveVerification } from './policy.mjs';
import { selectEnvironment, entitlementParams } from './entitlement-storage.mjs';

const headers = {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Content-Type':'application/json','Cache-Control':'no-store'};
const reply = (status:number, body:object) => new Response(JSON.stringify(body),{status,headers});
const bundle = 'online.truelavender.truckload';
const required = (key:string) => { const value=Deno.env.get(key); if(!value)throw Error('Missing configuration');return value; };
function appleServices(requested?:string) {
  if(required('APPLE_SUBSCRIPTIONS_ENABLED')!=='true')throw Error('Disabled');
  const env=selectEnvironment(required('APPLE_STORE_ENVIRONMENT'),requested,Deno.env.get('APPLE_ALLOW_REVIEW_SANDBOX')==='true');
  const environment=env==='Sandbox'?Environment.SANDBOX:Environment.PRODUCTION;
  const appId=Number(required('APPLE_APP_ID'));
  if(!Number.isSafeInteger(appId)||appId<=0)throw Error('Invalid app ID');
  const roots=JSON.parse(required('APPLE_ROOT_CA_BASE64_JSON')).map((value:string)=>Buffer.from(value,'base64'));
  if(!roots.length)throw Error('Missing roots');
  return {
    env, verifier:new SignedDataVerifier(roots,true,environment,bundle,appId),
    api:new AppStoreServerAPIClient(required('APPLE_IAP_PRIVATE_KEY'),required('APPLE_IAP_KEY_ID'),required('APPLE_IAP_ISSUER_ID'),bundle,environment)
  };
}
Deno.serve(async(req:Request)=>{
  if(req.method==='OPTIONS')return new Response('ok',{headers});
  if(req.method!=='POST')return reply(405,{error:'Method not allowed'});
  const token=req.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1];
  if(!token)return reply(401,{error:'Sign in first'});
  try{
    const admin=createClient(required('SUPABASE_URL'),required('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false,autoRefreshToken:false}});
    const {data:{user},error}=await admin.auth.getUser(token);
    if(error||!user||user.is_anonymous)return reply(401,{error:'Sign in again'});
    const raw=await req.text();
    if(raw.length>40000)return reply(413,{error:'Request too large'});
    const body=JSON.parse(raw);
    if(!['status','verify'].includes(body.action))return reply(400,{error:'Invalid action'});
    const startedAt=Date.now();
    const {env,verifier,api}=appleServices(body.environment);
    async function verificationFor(originalId:string) {
      const response=await api.getAllSubscriptionStatuses(originalId);
      if(response.bundleId!==bundle || response.environment!==env)throw Error('Invalid Apple response');
      for(const group of response.data??[])for(const item of group.lastTransactions??[]){
        if(item.originalTransactionId!==originalId||!item.signedTransactionInfo)continue;
        const transaction=await verifier.verifyAndDecodeTransaction(item.signedTransactionInfo);
        if(!isOwnedSubscription(transaction,user!.id,env)||transaction.originalTransactionId!==originalId)continue;
        // Billing grace is allowed only when Apple signs the future grace expiry.
        const renewal=item.status===4&&item.signedRenewalInfo?await verifier.verifyAndDecodeRenewalInfo(item.signedRenewalInfo):undefined;
        const verification=verifiedSubscription(transaction,item.status,renewal,user!.id,env);
        if(verification)return verification;
      }
      return null;
    }
    async function refreshEntitlement() {
      const {data:links,error:linkError}=await admin.from('apple_subscription_links').select('original_transaction_id').eq('environment',env).eq('user_id',user!.id).limit(21);
      if(linkError||!links||links.length>20)throw Error('Could not safely check subscriptions');
      let verification=inactiveVerification(user!.id);
      for(const link of links){
        const current=await verificationFor(link.original_transaction_id);
        if(current){verification=current;break;}
      }
      const params=entitlementParams(verification,user!.id,env,startedAt);
      const {data:applied,error:grantError}=await admin.rpc('record_apple_paid_entitlement',params);
      if(grantError||applied!==true)throw Error('Subscription verification could not be stored');
      return {...verification,validUntilMs:Date.parse(params.p_valid_until)};
    }
    if(body.action==='verify'){
      if(typeof body.signedTransaction!=='string'||body.signedTransaction.length>32000)return reply(400,{error:'Missing Apple transaction'});
      const transaction=await verifier.verifyAndDecodeTransaction(body.signedTransaction);
      if(!isOwnedSubscription(transaction,user.id,env))return reply(403,{error:'Transaction belongs to a different account or product'});
      const originalId=transaction.originalTransactionId!;
      // Link only an Apple-verified transaction owned by the authenticated account.
      const {error:writeError}=await admin.from('apple_subscription_links').upsert({environment:env,original_transaction_id:originalId,user_id:user.id},{onConflict:'environment,original_transaction_id',ignoreDuplicates:true});
      if(writeError)throw Error('Could not save subscription');
      const {data:owner,error:ownerError}=await admin.from('apple_subscription_links').select('user_id').eq('environment',env).eq('original_transaction_id',originalId).single();
      if(ownerError||owner?.user_id!==user.id)return reply(403,{error:'Transaction linked elsewhere'});
      const verification=await refreshEntitlement();
      return reply(200,{ready:true,environment:env,accountId:user.id,accepted:true,transactionId:transaction.transactionId,active:verification.status!=='inactive',verification});
    }
    const verification=await refreshEntitlement();
    return reply(200,{ready:true,environment:env,accountId:user.id,active:verification.status!=='inactive',verification});
  }catch{
    // Never log credentials, JWS, private keys, or tokens.
    return reply(503,{error:'Subscription verification unavailable'});
  }
});

