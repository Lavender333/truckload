// Review-only integration primitives. Do not use a device-global backup namespace.
// The server's RLS is authoritative; client checks prevent accidental local leaks.
const keys=new Set(['sagi-profile','sagi-trips','sagi-fuel','sagi-provider','truckload-business-budgets','truckload-business-expenses']);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function scope(accountId,environment){
 if(!uuid.test(accountId??'')||!['Sandbox','Production'].includes(environment))throw Error('Invalid workspace identity');
 return 'truckload-paid-v1:'+environment+':'+accountId.toLowerCase()+':';
}
export function privateWorkspaceStorage(storage,accountId,environment){
 const prefix=scope(accountId,environment);
 const name=key=>{if(!keys.has(key))throw Error('Unsupported workspace record');return prefix+key;};
 return Object.freeze({
  getItem:key=>storage.getItem(name(key)),
  setItem:(key,value)=>storage.setItem(name(key),value),
  removeItem:key=>storage.removeItem(name(key))
 });
}
export function hasPaidLease(verification,accountId,environment,now=Date.now()){
 return Number.isFinite(now)&&verification?.accountId===accountId&&verification.environment===environment&&
  ['trial','subscribed'].includes(verification.status)&&Number.isFinite(verification.expiresAtMs)&&
  Number.isFinite(verification.validUntilMs)&&verification.expiresAtMs>now&&verification.validUntilMs>now&&
  verification.validUntilMs<=verification.expiresAtMs&&verification.validUntilMs<=now+300000;
}
// Require explicit copy from legacy storage; this helper never imports unclaimed
// local data automatically, never copies attachments, never overwrites on conflict.
export function syncPayload(payload,validate){
 validate(payload);
 const records={};
 for(const [key,value] of Object.entries(payload.records)){
  if(!keys.has(key)||typeof value!=='string')throw Error('Unsupported workspace record');
  records[key]=key==='sagi-trips'?JSON.stringify(JSON.parse(value).map(t=>({...t,rateconId:null}))):value;
 }
 const clean={format:'truckload-cloud-backup',version:1,records};
 return validate(clean);
}
export function createPaidWorkspaceSync({client,validate,current,now=Date.now}){
 let generation=0;let busy=false;
 // call on any auth/session/environment change; stale operations cannot update local state
 function invalidate(){generation++;}
 async function run(write,action){
  if(busy)throw Error('Workspace sync already in progress');
  const epoch=generation;const snapshot=current();
  const {accountId,environment}=snapshot??{};scope(accountId,environment);
  function guard(){
   const state=current();
   if(epoch!==generation||state?.accountId!==accountId||state.environment!==environment)throw Error('Workspace account changed');
   if(write&&!hasPaidLease(state.verification,accountId,environment,now()))throw Error('Verify an active subscription before saving');
  }
  busy=true;
  try{
   guard();
   const {data,error}=await client.auth.getUser();
   guard();
   if(error||data?.user?.is_anonymous||data?.user?.id!==accountId)throw Error('Sign in again');
   const output=await action(accountId,environment);
   guard();
   return output;
  }finally{busy=false;}
 }
 function read(){
  return run(false,async(accountId,environment)=>{
   const {data,error}=await client.from('paid_workspace_records').select('payload,revision').eq('user_id',accountId).eq('environment',environment).maybeSingle();
   if(error)throw Error('Workspace could not be loaded');
   return data?{payload:syncPayload(data.payload,validate),revision:data.revision}:null;
  });
 }
 function save(payload,revision){
  const clean=syncPayload(payload,validate);
  if(revision!==null&&(!Number.isSafeInteger(revision)||revision<1))throw Error('Invalid workspace revision');
  return run(true,async(accountId,environment)=>{
   const table=client.from('paid_workspace_records');
   const query=revision===null?table.insert({user_id:accountId,environment,payload:clean}):
    table.update({payload:clean}).eq('user_id',accountId).eq('environment',environment).eq('revision',revision);
   const {data,error}=await query.select('revision').maybeSingle();
   if(error||!Number.isSafeInteger(data?.revision))throw Error('Workspace not saved. Refresh and resolve any conflict before retrying.');
   return data.revision;
  });
 }
 return Object.freeze({read,save,invalidate});
}

