'use strict';
(()=>{
 const $=id=>document.getElementById(id), key='truckload-driver-documents';
 let sync=null,client=null,userId=null,booted=false,documentsPending=0,adoptLegacy=false;
 const scripts=['fuel-core.js?v=20261229-receipts','trip-core.js?v=20261228-auto-earnings','app.js?v=20261229-settings-return','navigation.js?v=20261222-motion','motion.js?v=20261222-motion','report-pdf.js?v=20261229','report-xlsx.js?v=20261229','file-export.js?v=20261229-share','receipt-core.js?v=20261229-receipts','connections.js?v=20261229-actions','ratecon-core.js?v=20261229-auto-fuel','document-storage.js?v=20261229-documents','ratecons.js?v=20261229-scanners','receipts.js?v=20261229-scanners','account-privacy.js?v=20261107-requests','launch-tools.js?v=20261229-replies'];
 function status(message){const ok=/^Your (trip records|trips and documents) are securely saved\.$/.test(message);const working=/^(Securely loading|Saving your changes)/.test(message);$('workspaceStatus').textContent=ok?'All changes saved':working?'Syncing…':message;$('workspaceRetry').hidden=ok||working;const indicator=$('workspaceStatus').parentElement;if(indicator?.dataset)indicator.dataset.sync=ok?'saved':working?'working':'attention';}
 function load(src){return new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=src;s.async=false;s.onload=resolve;s.onerror=()=>reject(Error('App could not load. Refresh to retry.'));document.body.appendChild(s);});}
 function showGate(){document.body.classList.add('account-required');document.querySelectorAll('.page').forEach(p=>p.hidden=p.id!=='account');}
 showGate();
 async function open(c,u){
  if(booted)return;
  client=c;userId=u.id;status('Securely loading your account…');
  $('workspaceRetry').onclick=()=>{if(!booted)void open(c,u).catch(e=>status(e.message));else void retry();};
  sync=window.TruckloadAccountSync.create({client,userId,storage:localStorage,notify:m=>status(documentsPending?m+' Documents awaiting sync: '+documentsPending:m)});
  const remoteCount=await sync.hydrate();
  if(!remoteCount&&!sync.hasLocal()){
   const legacy=window.TruckloadBackup;
   const owner=localStorage.getItem(legacy.ownerKey);
   const hasRecords=legacy.keys.some(k=>localStorage.getItem(k)!==null);
   const backup=await client.from('driver_backups').select('payload').eq('user_id',userId).maybeSingle();
   if(backup.error)throw Error('Could not check previous backups. Refresh to retry.');
   if(hasRecords&&(!owner||owner===userId)&&confirm('Import existing trips and settings on this device into your signed-in account? Only continue if these records belong to you. '+(backup.data?'This will use your device records instead of the older manual backup. Cancel to restore that backup.':''))){
    localStorage.setItem(legacy.ownerKey,userId);adoptLegacy=true;
    for(const k of legacy.keys){const v=localStorage.getItem(k);if(v!==null)sync.write(k,JSON.parse(v));}
   } else if(backup.data?.payload){
    const payload=legacy.validate(backup.data.payload);
    for(const [k,v] of Object.entries(payload.records))sync.write(k,JSON.parse(v));
    if(owner===userId)adoptLegacy=true;
   }
  }
  window.TruckloadData=sync;
  window.TruckloadAccountId=userId;
  await Promise.allSettled([sync.flush()]);
  for(const script of scripts)await load(script);
  booted=true;document.body.classList.remove('account-required');tab('dashboard');
  window.dispatchEvent(new Event('truckload:workspace-ready'));
  if(adoptLegacy)try{await window.importLegacyTruckloadDocuments?.();}catch{status('Older local documents could not be imported. They are preserved in original device storage.');}
  void window.restoreTruckloadDocuments?.();
  window.addEventListener('online',retry);$('workspaceRetry').onclick=retry;
  if(sync.pending)status('Changes saved on this device. Cloud sync pending.');
 }
 async function retry(){try{await sync?.flush();await window.restoreTruckloadDocuments?.();}catch(e){status(e.message);}}
 async function close(){
  if(window.truckloadReading||window.truckloadReceiptReading)throw Error('Wait for the current document to finish before signing out.');
  try{if(sync?.pending)await sync.flush();if(window.retryTruckloadDocuments)await window.retryTruckloadDocuments();}
  catch{if(!confirm('Some changes are not synced. They remain isolated on this device under your account. Sign out anyway?'))throw Error('Stay signed in to retry sync.');}
 }
 const bucket=()=>client.storage.from(key);
 async function getDocument(id){
  const {data,error}=await client.from('driver_documents').select('id,metadata,deleted').eq('user_id',userId).eq('id',id).eq('deleted',false).maybeSingle();
  if(error)throw Error('Cloud document unavailable.');
  return data||null;
 }
 async function findDocument(fingerprint){
  const {data,error}=await client.from('driver_documents').select('id,metadata,deleted').eq('user_id',userId).eq('deleted',false).contains('metadata',{fingerprint}).order('id').limit(1);
  if(error)throw Error('Could not check existing cloud documents.');
  return data?.[0]||null;
 }
 async function uploadDocument(doc){
  const core=window.TruckloadDocumentStorage,metadata=core.metadata(doc),path=userId+'/'+doc.id;
  const {data:existing,error}=await client.from('driver_documents').select('id,metadata,deleted').eq('user_id',userId).eq('id',doc.id).maybeSingle();
  if(error)throw Error('Could not check document sync.');
  if(existing&&!existing.deleted&&doc.kind==='receipt'&&existing.metadata.kind==='receipt'&&existing.metadata.sourceFingerprint===doc.sourceFingerprint&&existing.metadata.receiptState==='posted')return;
  // An existing active row with this fingerprint means the original was already uploaded.
  if(!existing||existing.deleted||existing.metadata.fingerprint!==doc.fingerprint){
   const blob=await core.original(doc);if(!blob)throw Error('Original file not available for cloud sync.');
   const a=await bucket().upload(path,blob,{contentType:doc.type,upsert:true});if(a.error)throw Error('Original file not synced.');
  }else if(core.reusable(existing.metadata)&&!core.reusable(doc)){
   // A simultaneous upload on another device must not replace completed scan data with pending/error data.
   return;
  }else if(JSON.stringify(existing.metadata)===JSON.stringify(metadata))return;
  const b=await client.from('driver_documents').upsert({user_id:userId,id:doc.id,metadata,deleted:false,updated_at:new Date().toISOString()});if(b.error)throw Error('Document details not synced.');
 }
 async function removeDocument(id){
  const a=await client.from('driver_documents').upsert({user_id:userId,id,metadata:{},deleted:true,updated_at:new Date().toISOString()});if(a.error)throw Error('Document removal not synced.');
  const b=await bucket().remove([userId+'/'+id]);if(b.error)throw Error('Original file removal not synced.');
 }
 async function listDocuments(){
  const rows=[];for(let offset=0;;offset+=100){
   const {data,error}=await client.from('driver_documents').select('id,metadata,deleted').eq('user_id',userId).order('id').range(offset,offset+99);
   if(error)throw Error('Cloud documents unavailable.');
   rows.push(...data);if(data.length<100)break;
  }return rows;
 }
 async function downloadDocument(row){const {data,error}=await bucket().download(userId+'/'+row.id);if(error)throw Error('Original document unavailable.');return {...row.metadata,id:row.id,blob:data};}
 function resume(){if(booted&&document.body.classList.contains('account-required')){document.body.classList.remove('account-required');tab('dashboard');}}
 window.TruckloadWorkspace={open,close,showGate,resume,uploadDocument,getDocument,findDocument,removeDocument,listDocuments,downloadDocument,documentStatus:n=>{documentsPending=n;if(n)status('Documents saved locally; '+n+' awaiting cloud sync.');else if(!sync?.pending)status('Your trips and documents are securely saved.');},get booted(){return booted}};
})();

