import assert from 'node:assert/strict';
import {readDocument} from '../dist/document-reader.mjs';
import RateconCore from '../dist/ratecon-core.js';
import TripCore from '../dist/trip-core.js';

const pages=32, perPage=8;
const statementPage=i=>[
 'Owner Operator Settlement Summary',
 ...Array.from({length:perPage},(_,j)=>{
   const id=String((i-1)*perPage+j+1000);
   return ['SETTLEMENT LARGE'+id,'CLEVELAND OH DETROIT MI Loaded 180 1000 12/15/2026 12/16/2026 $1,000.00 80% $800.00','ORDER TOTAL'].join('\n');
 }),
 ...Array.from({length:40},()=> 'Synthetic note for regression testing. '.repeat(3))
].join('\n');
function mockPdf(getText,count){
 let cleanups=0, destroyed=false;
 return {lib:{getDocument:()=>({
  promise:Promise.resolve({numPages:count,getPage:async i=>{
   const lines=getText(i).split('\n');
   let read=false;
   return {
    streamTextContent:()=>({getReader:()=>({read:async()=>read?{done:true}:(read=true,{done:false,value:{items:lines.map((str,j)=>({str,transform:[1,0,0,1,10,10000-j*12]}))}}),cancel:async()=>{},releaseLock(){}})}),
    getViewport:({scale})=>({width:600*scale,height:800*scale}),
    render:()=>({promise:Promise.resolve()}),cleanup(){cleanups++}
   };
  }}),destroy:async()=>{destroyed=true}
 })},finished:()=>({cleanups,destroyed})};
}
const mock=mockPdf(statementPage,pages);
const visited=[];
const result=await readDocument(new Uint8Array(),'application/pdf',{pdfLib:mock.lib,onPage:(_,i)=>visited.push(i)});
assert.equal(result.pagesRead,pages);
assert.equal(visited.length,pages);
assert.ok(result.text.length>100000,'text is not truncated');
assert.equal(mock.finished().cleanups,pages);
assert.equal(mock.finished().destroyed,true);
const fields=RateconCore.suggest(result.text);
assert.equal(fields.loads.length,pages*perPage);
const assumptions={days:1,deadhead:0,price:3.5,target:1,tolls:0,scale:0,reefer:0,parking:0,defGallons:0,defCost:0,lumper:null,lumperPayer:'unknown',lumperDeduct:false};
const profile={mpg:6.5,driver:0,art:0,dispatch:0,factoring:0,driverMode:'mile'};
let n=0;const doc={id:'large',fields,createdAt:'2026-12-28'};
const imported=RateconCore.importTrips([],doc,assumptions,profile,TripCore.estimate,()=>String(++n));
assert.equal(imported.added.length,pages*perPage);
assert.equal(imported.added.reduce((sum,t)=>sum+t.pay,0),pages*perPage*1000);
assert.equal(RateconCore.importTrips(imported.next,doc,assumptions,profile,TripCore.estimate,()=>String(++n)).added.length,0);
console.log('PASS: 32-page statement, 256 loads, over 100k characters, no truncation or duplicates.');

const imagePdf=mockPdf(()=>'',9);let scanned=0;
const ocr=await readDocument(new Uint8Array(),'application/pdf',{pdfLib:imagePdf.lib,createCanvas:()=>({getContext:()=>({})}),recognizeImage:async()=>statementPage(++scanned)});
assert.equal(ocr.ocrPages,9);
assert.equal(ocr.pagesRead,9);
assert.equal(scanned,9);
assert.equal(RateconCore.suggest(ocr.text).loads.length,9*perPage);
assert.equal(imagePdf.finished().cleanups,9);
console.log('PASS: all nine image-only pages sent to the OCR engine (mock OCR).');
