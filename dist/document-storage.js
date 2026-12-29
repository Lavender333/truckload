/* Lossless local document cache and stable IDs for identical originals. */
(function(root,factory){const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else root.TruckloadDocumentStorage=api;})(globalThis,root=>{
 'use strict';
 const fingerprint=async bytes=>Array.from(new Uint8Array(await root.crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 function idFor(hash){
  if(!/^[a-f0-9]{64}$/.test(hash))throw Error('Invalid document fingerprint.');
  // UUID v8, derived from SHA-256; storage paths and database keys are scoped by user.
  return hash.slice(0,8)+'-'+hash.slice(8,12)+'-8'+hash.slice(13,16)+'-'+((parseInt(hash[16],16)&3)|8).toString(16)+hash.slice(17,20)+'-'+hash.slice(20,32);
 }
 function metadata(doc){const {blob,compressedBlob,cloudCached,...info}=doc;return info;}
 const hasOriginal=doc=>Boolean(doc?.blob||doc?.compressedBlob);
 const reusable=doc=>doc?.readStatus==='read'&&typeof doc.text==='string'&&!!doc.text.trim()&&doc.fields&&typeof doc.fields==='object';
 async function cache(doc){
  if(doc.compressedBlob){const {blob,...rest}=doc;return rest;}
  if(doc.type!=='application/pdf'||!doc.blob||doc.blob.size<1024*1024||!root.CompressionStream||!root.DecompressionStream)return doc;
  try{
   const compressedBlob=await new Response(doc.blob.stream().pipeThrough(new root.CompressionStream('gzip'))).blob();
   // Do not waste disk or CPU on PDFs that are already compressed.
   if(compressedBlob.size>doc.blob.size*.9)return doc;
   const {blob,...rest}=doc;return {...rest,compressedBlob};
  }catch{return doc;}
 }
 async function original(doc){
  if(doc?.blob)return doc.blob;
  if(!doc?.compressedBlob)return null;
  if(!root.DecompressionStream)throw Error('Local file needs a newer browser. Reconnect to open the cloud original.');
  const bytes=await new Response(doc.compressedBlob.stream().pipeThrough(new root.DecompressionStream('gzip'))).arrayBuffer();
  if(await fingerprint(bytes)!==doc.fingerprint)throw Error('Local file verification failed. Reconnect to open the cloud original.');
  return new Blob([bytes],{type:doc.type});
 }
 function mergeRemote(row,local){
  const remote={...row.metadata,id:row.id,cloudCached:true};
  if(local?.fingerprint===remote.fingerprint){
   if(local.blob)remote.blob=local.blob;
   if(local.compressedBlob)remote.compressedBlob=local.compressedBlob;
  }
  return remote;
 }
 return {fingerprint,idFor,metadata,hasOriginal,reusable,cache,original,mergeRemote};
});
