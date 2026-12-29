'use strict';
let rateconDBPromise=null,rateconDocs=[],reviewingRatecon=null,rateconURLs=[];
window.activeRateconId=null;
function rateconDB(){if(!rateconDBPromise)rateconDBPromise=new Promise((resolve,reject)=>{if(!window.indexedDB){reject(Error('Document storage is unavailable in this browser.'));return}const r=indexedDB.open('sagisolar-documents',1);r.onupgradeneeded=()=>r.result.createObjectStore('ratecons',{keyPath:'id'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(Error('Could not open document storage.'));r.onblocked=()=>reject(Error('Close other Truckload tabs and retry.'));});return rateconDBPromise;}
async function docOp(mode,action){const db=await rateconDB();return new Promise((resolve,reject)=>{const tx=db.transaction('ratecons',mode),request=action(tx.objectStore('ratecons'));let result;request.onsuccess=()=>result=request.result;tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(Error('Could not save or read the document. Browser storage may be full.'));tx.onabort=()=>reject(Error('Document storage was interrupted.'));});}
window.closeTruckloadDocumentStorage=async function(){
 if(rateconDBPromise){
  const db=await rateconDBPromise;
  db.close();
  rateconDBPromise=null;
 }
 for(const url of rateconURLs)URL.revokeObjectURL(url);
 rateconURLs=[];
};
function fileURL(doc){const u=URL.createObjectURL(doc.blob);rateconURLs.push(u);return u;}
// Open the original in the app, avoiding asynchronous popup blocking on mobile.
let viewerToken=0,viewerTask=null,viewerPDF=null,viewerPage=1,viewerRender=null,viewerURL=null,viewerBusy=false;
function closeDocumentViewer(){
 viewerToken++;if(viewerRender)try{viewerRender.cancel()}catch{} viewerRender=null;
 if(viewerTask)viewerTask.destroy().catch(()=>{});viewerTask=null;viewerPDF=null;viewerBusy=false;
 if(viewerURL)URL.revokeObjectURL(viewerURL);viewerURL=null;
 $('viewerPhoto').removeAttribute('src');$('viewerOpenOriginal').removeAttribute('href');$('viewerDownload').removeAttribute('href');
 const dialog=$('documentViewer');if(dialog.open){if(dialog.close)dialog.close();else dialog.removeAttribute('open');}
}
$('closeDocumentViewer').onclick=closeDocumentViewer;
$('documentViewer').addEventListener('cancel',e=>{e.preventDefault();closeDocumentViewer()});
async function renderDocumentPage(token){
 if(!viewerPDF||viewerBusy||token!==viewerToken)return;
 viewerBusy=true;const pdf=viewerPDF,pageNumber=viewerPage;
 $('viewerPrevious').disabled=true;$('viewerNext').disabled=true;
 $('viewerStatus').textContent='Loading page…';
 try{const page=await pdf.getPage(pageNumber);if(token!==viewerToken)return;
 const base=page.getViewport({scale:1}),scale=Math.min(2,1600/Math.max(base.width,base.height)),viewport=page.getViewport({scale});
 const canvas=$('viewerCanvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
 const r=page.render({canvasContext:canvas.getContext('2d'),viewport});viewerRender=r;await r.promise;
 if(token!==viewerToken)return;canvas.hidden=false;$('viewerStatus').textContent='';
 $('viewerPageNumber').textContent='Page '+pageNumber+' of '+pdf.numPages;$('viewerPagination').hidden=pdf.numPages<2;
 }catch(e){if(token===viewerToken)$('viewerStatus').textContent='Preview unavailable. Open or download the original using the links above.';}
 finally{if(token===viewerToken){viewerBusy=false;viewerRender=null;$('viewerPrevious').disabled=viewerPage<=1;$('viewerNext').disabled=viewerPage>=pdf.numPages;}}
}
$('viewerPrevious').onclick=()=>{if(viewerPDF&&!viewerBusy&&viewerPage>1){viewerPage--;renderDocumentPage(viewerToken)}};
$('viewerNext').onclick=()=>{if(viewerPDF&&!viewerBusy&&viewerPage<viewerPDF.numPages){viewerPage++;renderDocumentPage(viewerToken)}};
async function openDocument(doc){
 if(!doc?.blob){toast('Original document not found on this device. Upload it again.');return;}
 closeDocumentViewer();const token=++viewerToken;const dialog=$('documentViewer');
 viewerURL=URL.createObjectURL(doc.blob);$('documentViewerName').textContent=doc.name;
 $('viewerOpenOriginal').href=viewerURL;$('viewerDownload').href=viewerURL;$('viewerDownload').download=doc.name;
 $('viewerCanvas').hidden=true;$('viewerPhoto').hidden=true;$('viewerPagination').hidden=true;$('viewerStatus').textContent='Loading original…';
 if(dialog.showModal)dialog.showModal();else dialog.setAttribute('open','');
 if(doc.type.startsWith('image/')){$('viewerPhoto').src=viewerURL;$('viewerPhoto').hidden=false;$('viewerStatus').textContent='';return;}
 try{const lib=await import('./vendor/pdf.min.mjs');if(token!==viewerToken)return;
 lib.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdf.worker.min.mjs',document.baseURI).href;
 const bytes=await doc.blob.arrayBuffer();if(token!==viewerToken)return;
 viewerTask=lib.getDocument({data:new Uint8Array(bytes),isEvalSupported:false,useSystemFonts:true});
 const pdf=await viewerTask.promise;if(token!==viewerToken)return;viewerPDF=pdf;viewerPage=1;await renderDocumentPage(token);
 }catch(e){if(token===viewerToken)$('viewerStatus').textContent='Preview unavailable. Open or download the original using the links above.';}
}
window.setActiveRatecon=function(id,name){window.activeRateconId=id;$('attachedRatecon').hidden=!id;$('activeRateconLabel').textContent=id?`Attached: ${name||rateconDocs.find(d=>d.id===id)?.name||'Rate confirmation'}`:'PDF or photo · attach it to your estimate';$('detachRatecon').hidden=!id;};$('detachRatecon').onclick=()=>{window.setActiveRatecon(null);markFormChanged($('tripForm'));if(last)calculate();};
let readingController=null,failedRatecon=null;
function clearScanRecovery(){failedRatecon=null;$('rateconRecovery').hidden=true;}
function scanFailed(message,doc=null){failedRatecon=doc;$('rateconStatus').textContent=message;$('rateconRecovery').hidden=false;}
$('retryFailedScan').onclick=()=>{if(window.truckloadReading)return;if(failedRatecon){if(canReplaceForm($('tripForm')))readSavedDoc(failedRatecon,true);}else $('rateconFile').click();};
$('manualAfterScan').onclick=()=>{if(window.truckloadReading)return;$('manualEntry').click();};
function setReading(active){window.truckloadReading=active;$('rateconProgress').hidden=!active;if(active){clearScanRecovery();clearEstimate();$('rateconStatus').textContent='';}else calculate({live:true});$('manualEntry').disabled=active;$('rateconFile').disabled=active;$('cancelRateconRead').hidden=!active;$('retryRateconRead').disabled=active;$('tripForm').querySelector('button[type="submit"]').disabled=active;}
$('cancelRateconRead').onclick=()=>readingController?.abort();
async function readSavedDoc(doc,forceOCR=false){
 const fuelPrice=$('price').value;$('tripForm').reset();$('price').value=fuelPrice;last=null;window.activeImportedTripId=null;const defaults={};tripNumbers.forEach(k=>defaults[k]=Number($(k).value));Object.assign(defaults,{lumper:null,lumperPayer:'unknown',lumperDeduct:false});
 readingController=new AbortController();setReading(true);let updated={...doc,readStatus:'pending'};showRatecon({...doc,readStatus:'pending',note:'Reading your document. Fields fill as each page is scanned…'});
 try{const {readDocument}=await import('./document-reader.mjs?v=20261018-3');const r=await readDocument(await doc.blob.arrayBuffer(),doc.type,{signal:readingController.signal,forceOCR,onPage:text=>{updated={...updated,text,fields:RateconCore.suggest(text),note:'Scanning remaining pages… '};showRatecon(updated);},onProgress:message=>$('rateconStatus').textContent=message});const fields=RateconCore.suggest(r.text),count=['pay','miles','origin','destination','loadNumber'].filter(k=>fields[k]!==''&&fields[k]!==undefined).length;
 const summary=fields.documentKind==='settlement'?(fields.loads.length?fields.loads.length+' individual load'+(fields.loads.length===1?'':'s')+' found. '+(fields.loads.length===1?'Load details filled below.':'Loads will be saved automatically.'):'Settlement detected. No reliable individual load rows found.'):count?'Read '+count+' of 5 load fields'+(r.ocrPages?' using scanning where needed':'')+'. ':'Readable text found, but no reliable load fields were recognized. Enter details manually.';
 updated={...updated,text:r.text,fields,readStatus:r.text.trim()?'read':'empty',note:(r.text.trim()?summary+' ':'No readable text found. Try a clearer PDF or photo, or enter details manually. ')+(fields.warnings||[]).join(' ')+' '+r.note};
 }catch(e){updated={...updated,readStatus:'error',note:'Reading did not finish: '+e.message+' You can retry scanning or enter details manually.'};}
 try{await docOp('readwrite',store=>store.put(updated));showRatecon(updated);updateAssumptions();if(updated.readStatus==='read'){
 const f=updated.fields||{};
 const imported=RateconCore.importTrips(saved,updated,defaults,profile,TripCore.estimate,()=>crypto.randomUUID());
 if(imported.changed&&!persist('sagi-trips',imported.next))throw Error('Could not save trips on this device.');
 saved=imported.next;
 // Select the first recognized load, and remember its saved trip so edits update rather than create a duplicate.
 showRatecon(updated);
 if(imported.ids.length){markFormSaved($('tripForm'));renderDashboard();if(!$('saved').hidden)renderSaved();}
 else markFormChanged($('tripForm'));
 const count=imported.added.length,existing=imported.ids.length-count;
 $('rateconStatus').textContent=imported.ids.length?'Document read. '+count+' load'+(count===1?'':'s')+' automatically saved'+(existing?' · '+existing+' already saved':'')+'. Dashboard updated. Review the route and missing expenses.':'Document read, but no complete route and rate could be safely saved. Review or enter missing details.';
 (imported.ids.length&&f.documentKind!=='settlement'?$('tripForm'):$('rateconReview')).scrollIntoView({behavior:motionScrollBehavior(),block:'start'});
 }else{scanFailed(updated.note,updated);$('rateconReview').scrollIntoView({behavior:motionScrollBehavior(),block:'start'});}await renderRatecons();}catch(e){if(updated.readStatus==='read')$('rateconStatus').textContent='Your extracted fields are available below, but saving failed: '+e.message;else scanFailed(updated.note+' Your document update could not be saved: '+e.message,updated);}finally{readingController=null;setReading(false);}return updated;
}
$('retryRateconRead').onclick=()=>{if(reviewingRatecon&&!readingController&&canReplaceForm($('tripForm')))readSavedDoc(reviewingRatecon,true)};
$('rateconFile').onchange=async()=>{const file=$('rateconFile').files[0];if(!file)return;if(!canReplaceForm($('tripForm'))){$('rateconFile').value='';return}if(file.size>10*1024*1024){scanFailed('Choose a file no larger than 10 MB.');$('rateconFile').value='';return}$('rateconReview').hidden=true;setReading(true);$('rateconStatus').textContent='Checking and saving your document…';
 try{const all=await docOp('readonly',store=>store.getAll());const bytes=await file.arrayBuffer(),type=RateconCore.detectType(new Uint8Array(bytes));if(!type)throw Error('Choose a valid PDF, JPG, PNG or WebP file. Export HEIC photos as JPG or PDF first.');const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');const same=all.find(d=>d.fingerprint===fingerprint);if(same){await readSavedDoc(same);return;}if(all.reduce((n,d)=>n+d.size,0)+file.size>50*1024*1024)throw Error('This app limits documents to 50 MB on this device. Remove an older document first.');const doc={fingerprint,id:crypto.randomUUID(),name:file.name.slice(0,200),size:file.size,type,blob:new Blob([bytes],{type}),createdAt:new Date().toISOString(),text:'',note:'Document saved. Reading has not completed.',fields:{},readStatus:'pending'};await docOp('readwrite',store=>store.put(doc));await readSavedDoc(doc);
 }catch(e){scanFailed(e.message);}finally{setReading(false);$('rateconFile').value='';}};
function showRatecon(doc,selectedIndex){
 reviewingRatecon=doc;
 const isSettlement=doc.fields.documentKind==='settlement',loads=isSettlement?(doc.fields.loads||[]):[];
 const selected=selectedIndex!==undefined?selectedIndex:loads.length&&doc.readStatus==='read'?0:-1;
 const fields=isSettlement?(loads[selected]||{}):doc.fields;
 const picker=$('settlementPicker'),select=$('settlementLoad');
 picker.hidden=!isSettlement||!loads.length;
 const escapeOption=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 select.innerHTML='<option value="">Select a load</option>'+loads.map((load,index)=>`<option value="${index}">${escapeOption(load.origin)} → ${escapeOption(load.destination)} · $${load.pay.toFixed(2)} · #${escapeOption(load.loadNumber)}</option>`).join('');
 select.value=selected>=0?String(selected):'';
 select.disabled=doc.readStatus!=='read';
 $('settlementSelection').textContent=loads[selected]?`Selected #${fields.loadNumber} · ${fields.miles} loaded miles · Driver pay before other deductions: $${fields.driverPay.toFixed(2)}. Ship ${fields.shipDate}; delivery ${fields.deliveredDate}. The route and gross rate are filled below.`:`${loads.length} loads found. Select one to automatically fill the route, gross rate, loaded miles and load number.`;
 select.onchange=()=>{
  if(window.truckloadReading)return;
  const next=select.value===''?-1:Number(select.value);
  if(next===selected)return;
  if(selected>=0&&!canReplaceForm($('tripForm'))){select.value=String(selected);return;}
  const fuelPrice=$('price').value;$('tripForm').reset();$('price').value=fuelPrice;
  showRatecon(doc,next);if(window.activeImportedTripId)markFormSaved($('tripForm'));else markFormChanged($('tripForm'));updateAssumptions();calculate({live:true});
  if(next>=0){$('rateconStatus').textContent='Selected saved load. Review or update its details.';$('tripForm').scrollIntoView({behavior:motionScrollBehavior(),block:'start'});}
 };
 for(const k of ['pay','miles','origin','destination','loadNumber','pickupAt','deliveryAt','pickupAddress','deliveryAddress','broker','equipment','weight','notes'])$(k).value=fields[k]??'';
 window.setActiveRatecon(doc.id,doc.name);
 if(typeof saved!=='undefined'&&doc.readStatus==='read'){
  const linked=RateconCore.matchingTrip(saved,fields,doc);window.activeImportedTripId=linked?.id||null;
  if(linked){for(const k of [...tripText,...tripNumbers,'lumper','lumperPayer'])if(linked[k]!=null)$(k).value=k==='miles'?(linked.loadedMiles??linked.miles):linked[k];$('lumperDeduct').checked=!!linked.lumperDeduct;}
 }
 if(isSettlement&&loads[selected])$('activeRateconLabel').textContent='Settlement #'+fields.loadNumber+' · Gross rate filled. Statement driver pay $'+fields.driverPay.toFixed(2)+' before other deductions. Confirm days, empty miles and company/driver deductions.';
 clearEstimate();
 $('loadDetails').open=false;
 $('routeAddresses').open=Boolean($('pickupAddress').value||$('deliveryAddress').value);
 $('extractionNote').textContent=doc.note;
 $('rateconText').textContent=doc.text||'No text extracted. View the original document.';
 $('rateconImage').innerHTML=doc.type.startsWith('image/')?`<img src="${fileURL(doc)}" alt="Uploaded rate confirmation for review">`:'';
 $('rateconReview').hidden=false;
 $('openCurrentRatecon').onclick=()=>openDocument(doc);
}
async function renderRatecons(){try{rateconDocs=(await docOp('readonly',s=>s.getAll())).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));$('rateconList').innerHTML=rateconDocs.map(d=>`<article class="trip-card document-item"><h3 class="document-title">${esc(d.name)}</h3><small>${new Date(d.createdAt).toLocaleDateString()} · ${(d.size/1024/1024).toFixed(2)} MB · ${d.type==='application/pdf'?'PDF':'Photo'}${d.fields.loadNumber?' · Load '+esc(d.fields.loadNumber):''}</small><div class="actions"><button data-review="${d.id}">Review & use</button><button data-open="${d.id}">Open original ↗</button><a href="${fileURL(d)}" download="${esc(d.name)}">Download</a><button class="text-button" data-delete="${d.id}">Remove document</button></div><label>Attach to an existing saved trip<select data-attach="${d.id}"><option value="">Choose a saved trip</option>${saved.map(s=>`<option value="${s.id}">${esc(tripLabel(s))}${s.rateconId===d.id?' · Attached':''}</option>`).join('')}</select></label><small>${saved.filter(s=>s.rateconId===d.id).length} saved trip(s) linked</small></article>`).join('')||'<div class="card">No rate confirmations uploaded yet.</div>';
 for(const b of $('rateconList').querySelectorAll('[data-review]'))b.onclick=async()=>{if(readingController||!canReplaceForm($('tripForm'))||!canDiscardActualForms())return;let doc=rateconDocs.find(d=>d.id===b.dataset.review);if(!doc.reviewedAt){if(!doc.text?.trim()){tab('plan');$('uploadPanel').open=true;await readSavedDoc(doc);return;}doc={...doc,fields:RateconCore.suggest(doc.text),readStatus:'read',note:'Details refreshed from the document text.'};}clearScanRecovery();if(RateconCore.importableLoads(doc.fields).some(f=>!RateconCore.matchingTrip(saved,f,doc))){tab('plan');$('uploadPanel').open=true;await readSavedDoc(doc);return;}showRatecon(doc);if(window.activeImportedTripId)markFormSaved($('tripForm'));else markFormChanged($('tripForm'));updateAssumptions();calculate();tab('plan');$('uploadPanel').open=true;$('rateconReview').scrollIntoView({behavior:motionScrollBehavior(),block:'start'});};for(const b of $('rateconList').querySelectorAll('[data-open]'))b.onclick=()=>openDocument(rateconDocs.find(d=>d.id===b.dataset.open));
 for(const select of $('rateconList').querySelectorAll('[data-attach]'))select.onchange=()=>{if(!select.value)return;const trip=saved.find(s=>String(s.id)===select.value);if(trip.rateconId&&trip.rateconId!==select.dataset.attach&&!confirm('Replace the document attached to this saved trip?')){select.value='';return}const next=saved.map(s=>String(s.id)===select.value?{...s,rateconId:select.dataset.attach}:s);if(persist('sagi-trips',next)){saved=next;renderRatecons();toast('Rate confirmation attached to saved trip.');}};
 for(const b of $('rateconList').querySelectorAll('[data-delete]'))b.onclick=async()=>{if(!confirm('Remove this document from this browser? Your trip estimates will remain.'))return;const id=b.dataset.delete,next=saved.map(s=>s.rateconId===id?{...s,rateconId:null}:s);if(!persist('sagi-trips',next))return;saved=next;try{await docOp('readwrite',s=>s.delete(id));if(window.activeRateconId===id)window.setActiveRatecon(null);if(reviewingRatecon?.id===id){reviewingRatecon=null;$('rateconReview').hidden=true;}renderRatecons();toast('Document removed.');}catch(e){toast(e.message)}};
 }catch(e){$('rateconList').textContent=e.message;}}
window.renderRatecons=renderRatecons;
const renderSavedWithoutRatecon=renderSaved;
renderSaved=function(){renderSavedWithoutRatecon();renderRatecons();$('savedList').querySelectorAll('.trip-card').forEach((card,i)=>{const trip=saved[i];if(!trip?.rateconId)return;const b=document.createElement('button');b.textContent='Open rate confirmation ↗';b.onclick=async()=>{try{const doc=await docOp('readonly',s=>s.get(trip.rateconId));if(!doc){toast('Document not found on this device. Upload it again.');return}openDocument(doc);}catch(e){toast(e.message)}};card.querySelector('.actions').prepend(b);});};
window.addEventListener('pagehide',()=>{rateconURLs.forEach(u=>URL.revokeObjectURL(u));rateconURLs=[];});

