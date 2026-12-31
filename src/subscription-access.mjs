import {hasPaidLease} from './paid-workspace-sync.mjs';
// Free manual estimates remain usable without an account. Server RLS enforces
// paid sync independently; this function only determines UI access.
export function subscriptionAccess({accountId,environment,verification,nowMs=Date.now()}={}){
 const signedIn=typeof accountId==='string'&&accountId.length>0;
 const base={
  canUseCalculator:true,canScanDocuments:false,canCreateTrips:false,
  canEditRecords:false,canTrackFuel:false,canTrackBusinessCosts:false,
  canViewRecords:signedIn,canExportRecords:signedIn,canDeleteAccount:signedIn,
  canManageSubscription:signedIn,canRestorePurchases:signedIn
 };
 if(!signedIn)return {...base,screen:'sign-in'};
 if(!verification||verification.accountId!==accountId||verification.environment!==environment||
    !['Sandbox','Production'].includes(environment)||!Number.isFinite(verification.validUntilMs)||
    verification.validUntilMs<=nowMs)return {...base,screen:'checking-access'};
 if(verification.status==='inactive'||(['trial','subscribed'].includes(verification.status)&&
    Number.isFinite(verification.expiresAtMs)&&verification.expiresAtMs<=nowMs))return {...base,screen:'choose-plan'};
 if(!hasPaidLease(verification,accountId,environment,nowMs))return {...base,screen:'checking-access'};
 return {...base,screen:'app',canScanDocuments:true,canCreateTrips:true,
   canEditRecords:true,canTrackFuel:true,canTrackBusinessCosts:true};
}

