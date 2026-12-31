// Environment selection is not authorization: the Apple verifier must still
// verify the JWS and current status in exactly the selected environment.
export function selectEnvironment(configured, requested, allowReviewSandbox=false){
 if(!['Sandbox','Production'].includes(configured))throw Error('Invalid configured environment');
 const env=requested??configured;
 if(env!==configured && !(configured==='Production' && env==='Sandbox' && allowReviewSandbox===true))throw Error('Disallowed environment');
 return env;
}
export function entitlementParams(verification,accountId,env,startedAt,now=Date.now()){
 if(!['Sandbox','Production'].includes(env)||verification?.accountId!==accountId||!['trial','subscribed','inactive'].includes(verification.status)||!Number.isFinite(startedAt)||!Number.isFinite(now)||startedAt>now||now-startedAt>=300000)throw Error('Invalid verification');
 const active=verification.status!=='inactive';
 if(active && (!Number.isFinite(verification.expiresAtMs)||!Number.isFinite(verification.validUntilMs)))throw Error('Invalid verification dates');
 const expires=active?verification.expiresAtMs:startedAt;
 const until=active?Math.min(verification.validUntilMs,expires,startedAt+300000):Math.min(startedAt+60000,now+60000);
 if(active && (expires<=now||until<=now))throw Error('Verification expired');
 return {p_user_id:accountId,p_environment:env,p_status:verification.status,p_verified_at:new Date(startedAt).toISOString(),p_expires_at:new Date(expires).toISOString(),p_valid_until:new Date(until).toISOString()};
}

