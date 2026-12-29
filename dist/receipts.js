'use strict';
(()=>{
 const core=window.TruckloadReceiptCore,storage=window.TruckloadDocumentStorage;
 let busy=false,selected=null,reviewItems=[];
 const say=m=>$('receiptStatus').textContent=m;
 const setBusy=v=>{busy=v;window.truckloadReceiptReading=v;$('receiptFile').disabled=v;$('receiptScanner').setAttribute('aria-busy',String(v));const submit=$('receiptReview').querySelector('button[type=submit]');if(submit)submit.disabled=v;$('businessScanReceipt').disabled=v;};
 function renderReview(doc){
  selected=doc;const fields=doc.fields||{};reviewItems=(fields.items?.length?fields.items:[{category:'Other',total:null,gallons:null}]).map(x=>({...x}));
  $('receiptReview').hidden=false;$('receiptDate').value=fields.date||'';$('receiptVendor').value=fields.vendor||'';$('receiptWarnings').textContent=(fields.warnings||[]).join(' ');
  paintItems();
 }
 function paintItems(){
  $('receiptItems').innerHTML=reviewItems.map((x,i)=>`<div class="grid receipt-item"><label>Category<select data-receipt-category="${i}">${core.categories.map(c=>`<option ${c===x.category?'selected':''}>${esc(c)}</option>`).join('')}</select></label><label>Amount ($)<input data-receipt-amount="${i}" type="number" min=".01" step=".01" value="${x.total??''}" required></label>${['Diesel','DEF'].includes(x.category)?`<label>US gallons<input data-receipt-gallons="${i}" type="number" min=".001" step=".001" value="${x.gallons??''}" required></label>`:''}${reviewItems.length>1?`<button type="button" data-receipt-remove="${i}">Remove item</button>`:''}</div>`).join('');
  for(const e of $('receiptItems').querySelectorAll('[data-receipt-category]'))e.onchange=()=>{reviewItems[+e.dataset.receiptCategory].category=e.value;paintItems();};
  for(const e of $('receiptItems').querySelectorAll('[data-receipt-amount]'))e.oninput=()=>reviewItems[+e.dataset.receiptAmount].total=Number(e.value)||null;
  for(const e of $('receiptItems').querySelectorAll('[data-receipt-gallons]'))e.oninput=()=>reviewItems[+e.dataset.receiptGallons].gallons=Number(e.value)||null;
  for(const e of $('receiptItems').querySelectorAll('[data-receipt-remove]'))e.onclick=()=>{reviewItems.splice(+e.dataset.receiptRemove,1);paintItems();};
 }
 $('receiptAddItem').onclick=()=>{reviewItems.push({category:'Other',total:null,gallons:null});paintItems();};
 $('receiptCancel').onclick=()=>{$('receiptReview').hidden=true;selected=null;};
 async function post(doc,fields){
  const result=core.records(fields,doc.id,transactions,businessExpenses);
  // Both record sets use existing per-account sync. If one write fails, retry uses receipt line IDs.
  if(JSON.stringify(result.fuel)!==JSON.stringify(transactions)){if(!persist('sagi-fuel',result.fuel))throw Error('Receipt saved, but fuel record could not be saved.');transactions=result.fuel;}
  if(JSON.stringify(result.costs)!==JSON.stringify(businessExpenses)){if(!persist('truckload-business-expenses',result.costs))throw Error('Receipt saved, but expense record could not be saved.');businessExpenses=result.costs;}
  await saveSyncedDoc({...doc,fields,receiptState:'posted',readStatus:'read',note:'Receipt saved and categorized.'});
  renderFuel();renderBusinessExpenses();renderDashboard();$('receiptReview').hidden=true;selected=null;
  say('Receipt saved · '+fields.items.length+' categorized item'+(fields.items.length===1?'':'s')+'. Dashboard updated.');
  await renderReceipts();
 }
 async function scan(doc){
  let fields;try{
   const {readDocument}=await import('./document-reader.mjs?v=20261229-auto-fuel');
   const blob=await originalFor(doc);const r=await readDocument(await blob.arrayBuffer(),doc.type,{onProgress:say});
   fields=core.parse(r.text);if(r.note?.includes('low confidence'))fields.warnings.push('Check the low-confidence scanned text.');
   doc={...doc,fields,readStatus:'read',receiptState:'review',note:'Receipt image saved.'};
   // Store structured fields, not raw OCR text which could include card numbers.
   await saveSyncedDoc(doc);
   if(core.ready(fields)){try{await post(doc,fields);return;}catch(e){fields.warnings=[...fields.warnings,e.message];}}
  }catch(e){fields=fields?{...fields,warnings:[...(fields.warnings||[]),e.message]}:{date:'',vendor:'',items:[],warnings:[e.message]};doc={...doc,fields,receiptState:'review',readStatus:'error'};await saveSyncedDoc(doc);}
  renderReview({...doc,fields});say('Receipt photo saved. Check the missing or uncertain details.');await renderReceipts();
 }
 async function getReceipt(id){
  let doc=await docOp('readonly',s=>s.get(id));if(!doc&&window.TruckloadAccountId){let row=null;try{row=await window.TruckloadWorkspace.getDocument(id);}catch{/* Offline receipt still saves on this device. */}if(row){await storeRemoteMetadata(row);doc=await docOp('readonly',s=>s.get(id));}}return doc?.kind==='receipt'?doc:null;
 }
 $('receiptFile').onchange=async()=>{
  const file=$('receiptFile').files[0];if(!file||busy)return;if(window.truckloadReading){say('Wait for the current rate confirmation scan.');$('receiptFile').value='';return;}
  setBusy(true);$('receiptReview').hidden=true;say('Checking and compressing receipt…');
  try{
   const source=await storage.fingerprint(await file.arrayBuffer()),id=storage.idFor(await storage.fingerprint(new TextEncoder().encode('receipt:'+source)));
   const existing=await getReceipt(id);
   if(existing){if(existing.receiptState==='posted'){say('This receipt was already saved. No duplicate expense was added.');await renderReceipts();return;}if(existing.fields?.items?.length){renderReview(existing);say('Receipt already saved; review the remaining details.');return;}await scan(existing);return;}
   const blob=await core.compressPhoto(file),fingerprint=await storage.fingerprint(await blob.arrayBuffer());
   const doc={id,kind:'receipt',sourceFingerprint:source,fingerprint,name:'Truck Load Receipt '+new Date().toISOString().slice(0,10)+(blob.type==='image/png'?'.png':blob.type==='image/webp'?'.webp':'.jpg'),size:blob.size,originalSize:file.size,type:blob.type,blob,createdAt:new Date().toISOString(),fields:{},receiptState:'pending',readStatus:'pending',note:'Receipt photo saved.'};
   await saveSyncedDoc(doc);await scan(doc);
  }catch(e){say(e.message||'Could not save receipt.');}
  finally{$('receiptFile').value='';setBusy(false);}
 };
 $('receiptReview').onsubmit=async e=>{e.preventDefault();if(!selected||busy)return;setBusy(true);
  try{const fields={date:$('receiptDate').value,vendor:$('receiptVendor').value.trim(),items:reviewItems.map(x=>({...x})),total:reviewItems.reduce((n,x)=>n+(x.total||0),0),warnings:[]};await post(selected,fields);}
  catch(e){say(e.message);}finally{setBusy(false);}
 };
 async function renderReceipts(){
  try{
   const docs=(await docOp('readonly',s=>s.getAll())).filter(d=>d.kind==='receipt').sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
   $('receiptList').innerHTML=docs.map(d=>{const fields=d.fields||{},posted=d.receiptState==='posted',sum=fields.items?.reduce((n,x)=>n+(x.total||0),0)||0;return `<article class="transaction"><header><div><b>${esc(fields.vendor||'Receipt photo')}</b><br><small>${esc(fields.date||d.createdAt.slice(0,10))} · ${esc(fields.items?.map(x=>x.category).join(', ')||'Uncategorized')} · ${Math.round(d.size/1024)} KB</small></div><b>${sum?money(sum):'—'}</b></header><div class="actions"><button type="button" class="${posted?'primary':'secondary-action'}" data-receipt-open="${esc(d.id)}">Open receipt ↗</button>${posted?'':'<button type="button" class="primary" data-receipt-review="'+esc(d.id)+'">Review</button>'}<details class="action-menu record-menu"><summary>More actions</summary><div class="action-menu-items"><button type="button" class="danger-action" data-receipt-delete="${esc(d.id)}">Remove photo</button></div></details></div><small>${posted?'Saved and categorized':'Details need review'}</small></article>`;}).join('')||'<p class="hint">No receipt photos uploaded yet.</p>';
   for(const b of $('receiptList').querySelectorAll('[data-receipt-open]'))b.onclick=()=>openDocument(docs.find(d=>d.id===b.dataset.receiptOpen));
   for(const b of $('receiptList').querySelectorAll('[data-receipt-review]'))b.onclick=async()=>{if(busy)return;const d=docs.find(d=>d.id===b.dataset.receiptReview);if(d.fields?.items?.length)renderReview(d);else{setBusy(true);try{await scan(d);}catch(e){say(e.message);}finally{setBusy(false);}}};
   for(const b of $('receiptList').querySelectorAll('[data-receipt-delete]'))b.onclick=async()=>{if(busy||!confirm('Remove this photo? Saved purchase and expense amounts will remain.'))return;try{await deleteSyncedDoc(b.dataset.receiptDelete);await renderReceipts();}catch(e){say(e.message);}};
  }catch(e){say(e.message);}
 }
 window.renderReceipts=renderReceipts;
 void renderReceipts();
})();
