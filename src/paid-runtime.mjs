import {subscriptionAccess} from './subscription-access.mjs';
import {privateWorkspaceStorage,createPaidWorkspaceSync,syncPayload} from './paid-workspace-sync.mjs';
const validEnvironments=['Sandbox','Production'];
// One account/environment per page lifetime. Authentication changes require
// locking the page and reloading, so old in-memory records cannot be re-used.
export function createPaidRuntime({enabled,storage,now=Date.now,onLock=()=>{},onChange=()=>{},onWrite=()=>{}}){
 let accountId=null,environment=null,verification=null,locked=false,started=false;
 const guest={getItem:()=>null,setItem:()=>{throw Error('Sign in to save');},removeItem:()=>{throw Error('Sign in to save');}};
 let workspace=enabled?guest:storage;
 const get=()=>({accountId:locked?null:accountId,environment,verification:locked?null:verification});
 function access(){
  if(!enabled)return {canUseCalculator:true,canScanDocuments:true,canCreateTrips:true,canEditRecords:true,canTrackFuel:true,canTrackBusinessCosts:true,canViewRecords:true,canExportRecords:true};
  return subscriptionAccess({...get(),nowMs:now()});
 }
 function lock(){locked=true;verification=null;onLock();onChange();}
 function identity(id,env){
  if(!enabled)return true;
  if(id!==null&&(!id||!validEnvironments.includes(env)))throw Error('Invalid workspace identity');
  if(locked)return false;
  if(started&&(id!==accountId||env!==environment)){lock();return false;}
  if(id!==accountId||env!==environment)verification=null;
  accountId=id;environment=env;
  workspace=id?privateWorkspaceStorage(storage,id,env):guest;onChange();return true;
 }
 function setVerification(data){
  if(!enabled||locked)return;
  verification=data?.accountId===accountId&&data.environment===environment&&data.verification?.accountId===accountId?{...data.verification,environment:data.environment}:null;
  onChange();
 }
 function permitted(action){return !enabled||(!locked&&access()[action]===true);}
 function read(key){return locked?null:workspace.getItem(key);}
 function write(key,value){if(!permitted('canEditRecords'))throw Error('Active subscription required');workspace.setItem(key,value);onWrite();onChange();}
 function documentName(){if(!enabled)return 'sagisolar-documents';if(!accountId||locked)throw Error('Sign in to view documents');return 'truckload-documents:'+environment+':'+accountId;}
 return {enabled,get,access,identity,setVerification,lock,markStarted:()=>{started=true;},permitted,read,write,documentName,get storage(){return workspace;}};
}
// Revision is persisted per scoped account, not shared between environments.
export function createWorkspaceCoordinator({runtime,client,core,storage,onStatus=()=>{}}){
 const sync=createPaidWorkspaceSync({client,validate:core.validate,current:runtime.get});
 let revision=null,ready=false,conflict=false,busy=false,dirty=false;
 function key(){const {accountId,environment}=runtime.get();return 'truckload-paid-revision:'+environment+':'+accountId;}
 const marshal=()=>syncPayload(core.capture(runtime.storage),core.validate);
 const canonical=p=>JSON.stringify(Object.fromEntries(Object.entries(p.records).sort(([a],[b])=>a.localeCompare(b))));
 function stop(){sync.invalidate();ready=false;conflict=true;}
 async function initialize(){
  const state=runtime.get();if(!state.accountId)return;
  try{
   const remote=await sync.read();
   const local=marshal(),localEmpty=Object.keys(local.records).length===0;
   const known=storage.getItem(key());
   revision=remote?.revision??null;
   if(remote&&localEmpty){
    for(const [k,v] of Object.entries(remote.payload.records))runtime.storage.setItem(k,v);
   }else if(remote&&!localEmpty&&canonical(remote.payload)!==canonical(local)&&known!==String(revision)){
    conflict=true;onStatus('Records differ on another device. Local copies are preserved; export or contact support before resolving.');return;
   }else if(!remote&&known!==null&&!localEmpty){
    conflict=true;onStatus('Cloud copy is missing. Local records are preserved; contact support before syncing.');return;
   }
   if(remote)storage.setItem(key(),String(revision));
   ready=true;dirty=(!remote&&!localEmpty)||(remote&&!localEmpty&&canonical(remote.payload)!==canonical(local));
   onStatus('Private workspace ready. PDFs and photos stay on this device.');
  }catch{ready=false;onStatus('Workspace sync unavailable. Your account-scoped local records are preserved.');}
 }
 async function flush(){
  if(!ready||conflict||busy||!dirty||!runtime.permitted('canEditRecords'))return;
  busy=true;dirty=false;
  try{revision=await sync.save(marshal(),revision);storage.setItem(key(),String(revision));onStatus('Workspace synced. Documents stay on this device.');}
  catch{dirty=true;conflict=true;onStatus('Sync not confirmed. Local records are preserved; refresh before retrying.');}
  finally{busy=false;}
 }
 return {initialize,flush,markDirty:()=>{dirty=true;},stop};
}
export function applyAccessUI(runtime,doc=document){
 if(!runtime.enabled)return;
 const allowed=runtime.access();
 const show=(id,value)=>{const el=doc.getElementById(id);if(el)el.hidden=!value;};
 show('uploadPanel',allowed.canScanDocuments);
 show('paidScanNotice',!allowed.canScanDocuments);
 show('paidReadOnlyNotice',allowed.canViewRecords&&!allowed.canEditRecords);
 show('saveTrip',allowed.canCreateTrips);
 show('paidSaveNotice',!allowed.canCreateTrips);
 for(const control of doc.querySelectorAll('#savedList button:not(#export),#savedList form input,#savedList form select,#savedList form textarea,#transactionList button,#transactionList select,#businessHistory button,#businessExpenseList button,#rateconList [data-review],#rateconList [data-delete],#rateconList [data-attach]')){if(control.textContent?.trim()==='Open rate confirmation ↗')continue;control.disabled=!allowed.canEditRecords;}
 const reads=['saved','dashboard','connections','business','settings'];
 for(const el of doc.querySelectorAll('[data-tab]'))if(reads.includes(el.dataset.tab))el.disabled=!allowed.canViewRecords;
 for(const id of ['manualFuelForm','businessForm','businessExpenseForm','settingsForm','mappingForm','fuelFile','clearFuel','usePaidPrice']){
  const el=doc.getElementById(id);if(!el)continue;
  if(el.matches('form')){for(const control of el.querySelectorAll('input,select,button,textarea'))control.disabled=!allowed.canEditRecords;}
  else el.disabled=!allowed.canEditRecords;
 }
}
