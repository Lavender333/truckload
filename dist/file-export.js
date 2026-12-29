/* Save branded files directly on mobile without sharing the hosting URL. */
(function(root,factory){const api=factory(root);if(typeof module==='object')module.exports=api;else root.TruckloadFileExport=api;})(globalThis,root=>{
 'use strict';
 const mobile=()=>/iPhone|iPad|iPod|Android/i.test(root.navigator?.userAgent||'')||!!(root.navigator?.maxTouchPoints&&(/Macintosh/i.test(root.navigator?.userAgent||'')||root.matchMedia?.('(pointer: coarse)').matches));
 function download(name,blob){const url=root.URL.createObjectURL(blob),a=root.document.createElement('a');a.href=url;a.download=name;root.document.body.appendChild(a);a.click();a.remove();root.setTimeout(()=>root.URL.revokeObjectURL(url),30000);return 'download-started';}
 function fallback(name,blob){const d=root.document.getElementById('fileExportFallback');if(!d||typeof d.showModal!=='function')return Promise.resolve(download(name,blob));return new Promise((resolve,reject)=>{const save=root.document.getElementById('fileExportDownload'),cancel=root.document.getElementById('fileExportCancel'),filename=root.document.getElementById('fileExportName');filename.textContent=name;let finished=false;function finish(result,error){if(finished)return;finished=true;save.onclick=null;cancel.onclick=null;d.oncancel=null;d.onclose=null;if(d.open)d.close();if(error)reject(error);else resolve(result);}save.onclick=()=>{try{finish(download(name,blob));}catch(e){finish('cancelled',e);}};cancel.onclick=()=>finish('cancelled');d.oncancel=e=>{e.preventDefault();finish('cancelled');};d.onclose=()=>finish('cancelled');if(d.open)d.close();d.showModal();});}
 // Call synchronously from the export button; native share needs transient user activation.
 function save(name,blob){if(!mobile())return Promise.resolve(download(name,blob));const nav=root.navigator;let file;try{file=new root.File([blob],name,{type:blob.type});if(typeof nav.share!=='function'||typeof nav.canShare!=='function'||!nav.canShare({files:[file]}))return fallback(name,blob);}catch{return fallback(name,blob);}
  try{return Promise.resolve(nav.share({files:[file]})).then(()=> 'share-finished',e=>e?.name==='AbortError'?'cancelled':fallback(name,blob));}catch(e){return e?.name==='AbortError'?Promise.resolve('cancelled'):fallback(name,blob);}
 }
 return {save};
});
