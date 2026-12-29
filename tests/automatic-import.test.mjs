import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {deflateRawSync} from 'node:zlib';
import vm from 'node:vm';
import {DOMParser} from '@xmldom/xmldom';
import Fuel from '../dist/fuel-core.js';
import Ratecon from '../dist/ratecon-core.js';
import Trip from '../dist/trip-core.js';
import XLSX from '../dist/report-xlsx.js';
import {readFuelWorkbook} from '../dist/fuel-xlsx.mjs';
const sample=[
 'Fuel transaction report',
 'Transaction Date,Merchant Name,Product,Qty,Net Amount,Unit Price,Invoice,Trans ID,Currency,Card Number,UOM',
 '12/29/2026 09:10,Truck Stop,ULSD,100,340,3.40,INV1,T1,USD,123456789,gal',
 '12/29/2026,Truck Stop,DEF,10,40,4,INV2,T2,USD,123456789,gal',
 '12/29/2026,Truck Stop,Diesel,50,200,4,INV3,T3,CAD,123456789,gal',
 '12/29/2026,Truck Stop,Diesel,20,80,4,INV4,T4,USD,123456789,litres',
 '12/29/2026,Truck Stop,ULSD,100,340,3.40,INV1,T1,USD,123456789,gal'
].join('\n');
test('detect headers after a title and recognize fuel-card aliases; reject DEF, CAD, litres, and duplicates',()=>{
 const parsed=Fuel.parseCSV(sample),d=Fuel.detectColumns(parsed.header);assert.equal(d.ready,true);assert.equal(d.map.id,7);assert.equal(d.map.total,4);
 const r=Fuel.review(parsed,d.map,'EFS/WEX',[]);assert.equal(r.valid.length,1);assert.equal(r.valid[0].station,'Truck Stop');assert.equal(r.valid[0].date,'2026-12-29');assert.equal(r.valid[0].total,340);assert.equal(r.valid[0].transactionId,'T1');assert.equal(r.invalid.length,3);assert.equal(r.duplicates.length,1);assert.doesNotMatch(JSON.stringify(r),/123456789/);
});
test('automatically recognizes TSV and semicolon files, price-only statements, and ambiguous columns are stopped',()=>{
 for(const delimiter of ['\t',';']){
  const p=Fuel.parseCSV([['Purchased Date','Quantity','Unit Price'],['12/29/2026','10','3.50']].map(r=>r.join(delimiter)).join('\n').replace('Purchased Date','Purchase Date'));
  const d=Fuel.detectColumns(p.header);assert.ok(d.ready);assert.equal(Fuel.review(p,d.map,'Other',[]).valid[0].total,35);
 }
 assert.throws(()=>Fuel.parseCSV('Date,Gallons,Qty,Amount,Product,Fuel Type\n2026-12-29,10,10,35,Diesel,DEF'),/Could not identify/);
 assert.throws(()=>Fuel.parseCSV('Date,Litres,Amount\n2026-12-29,10,35'),/US gallons/);
});
test('real Truckload .xlsx export reimports Excel dates, header after styled title, and excludes DEF',async()=>{
 const rows=[{date:'2026-12-29',station:'Truck Stop',product:'Diesel',gallons:100,total:340,price:3.4,transactionId:'T1',provider:'EFS/WEX'},{date:'2026-12-29',station:'Truck Stop',product:'DEF',gallons:10,total:40,price:4,transactionId:'T2',provider:'EFS/WEX'}];
 const bytes=XLSX.fuel(rows,Fuel);
 const p=await readFuelWorkbook(bytes,Fuel,DOMParser),d=Fuel.detectColumns(p.header),r=Fuel.review(p,d.map,'EFS/WEX',[]);
 assert.ok(d.ready);assert.equal(r.valid.length,1);assert.equal(r.valid[0].date,'2026-12-29');assert.equal(r.valid[0].total,340);assert.equal(r.valid[0].station,'Truck Stop');assert.ok(r.invalid.some(x=>/Not identified as diesel/.test(x.error)));
});
test('a combined PDF automatically imports three separate rate confirmations with original addresses and one document link',()=>{
 const form=(id,from,to,pay)=>['Rate Confirmation','Load # '+id,'Pickup:','100 Main Street',from,'Delivery:','200 Oak Road',to,'Total Carrier Pay: $'+pay,'Loaded Miles: 320'].join('\n');
 const forms=[form('1001','Atlanta, GA','Orlando, FL',1900),form('1002','Cleveland, OH','Detroit, MI',800),form('1003','Miami, FL','Tampa, FL',1200)];
 for(const separator of ['\n\f\n','\n']){
  const fields=Ratecon.suggest(forms.join(separator));assert.equal(fields.documentKind,'multi-ratecon');assert.equal(fields.loads.length,3);assert.equal(fields.loads[0].pickupAddress,'100 Main Street');assert.equal(fields.loads[1].deliveryAddress,'200 Oak Road');
  const defaults={days:1,deadhead:0,price:3.5,target:1,tolls:0,scale:0,reefer:0,parking:0,defGallons:0,defCost:0,lumper:null,lumperPayer:'unknown',lumperDeduct:false},profile={mpg:6.5,driver:0,art:0,dispatch:0,factoring:0,driverMode:'mile'};let n=0;const doc={id:'one-document',fingerprint:'same-file',createdAt:'2026-12-29',fields};const imported=Ratecon.importTrips([],doc,defaults,profile,Trip.estimate,()=>String(++n));assert.equal(imported.added.length,3);assert.equal(imported.added.reduce((sum,t)=>sum+t.pay,0),3900);assert.ok(imported.added.every(t=>t.rateconId==='one-document'));assert.equal(Ratecon.importTrips(imported.next,doc,defaults,profile,Trip.estimate,()=>String(++n)).added.length,0);
 }
});
test('fuel UI previews detected columns on upload, no mapping form, and one click saves purchases',async()=>{
 const html=fs.readFileSync('dist/index.html','utf8'),source=fs.readFileSync('dist/connections.js','utf8');
 assert.doesNotMatch(html,/id="mappingForm"|id="mappingFields"|Match your columns/);
 const nodes=new Map(),calls=[];const $=id=>{if(!nodes.has(id))nodes.set(id,{value:'',innerHTML:'',textContent:'',options:[]});return nodes.get(id);};$('provider').value='EFS/WEX';$('provider').options=[{value:'EFS/WEX'}];
 $('fuelFile').files=[{name:'fuel.csv',size:sample.length,text:async()=>sample}];
 const context=vm.createContext({$,FuelCore:Fuel,read:(_,fallback)=>fallback,persist:(key,value)=>{calls.push([key,value]);return true;},esc:String,money:n=>'$'+n.toFixed(2),crypto:globalThis.crypto,renderFuel(){},renderDashboard(){},toast(){},Date});
 vm.runInContext(source.slice(0,source.indexOf('function exportResult')),context);
 await $('fuelFile').onchange();assert.match($('importStatus').textContent,/automatically/);assert.match($('importPreview').innerHTML,/Import 1 diesel purchase/);assert.equal(calls.length,0);
 $('commitImport').onclick();assert.equal(calls.length,1);assert.equal(calls[0][0],'sagi-fuel');assert.equal(calls[0][1][0].product,'Diesel');assert.equal(calls[0][1][0].total,340);
});

function zipCompressed(entries){
 const locals=[],centrals=[];let offset=0,centralSize=0;
 const crc32=b=>{let c=0xffffffff;for(const v of b){c^=v;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;};
 for(const [name,xml] of Object.entries(entries)){
  const n=Buffer.from(name),raw=Buffer.from(xml),data=deflateRawSync(raw),crc=crc32(raw),local=Buffer.alloc(30),central=Buffer.alloc(46);
  local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt16LE(8,8);local.writeUInt32LE(crc,14);local.writeUInt32LE(data.length,18);local.writeUInt32LE(raw.length,22);local.writeUInt16LE(n.length,26);
  central.writeUInt32LE(0x02014b50,0);central.writeUInt16LE(20,4);central.writeUInt16LE(20,6);central.writeUInt16LE(8,10);central.writeUInt32LE(crc,16);central.writeUInt32LE(data.length,20);central.writeUInt32LE(raw.length,24);central.writeUInt16LE(n.length,28);central.writeUInt32LE(offset,42);
  locals.push(local,n,data);centrals.push(central,n);offset+=local.length+n.length+data.length;centralSize+=central.length+n.length;
 }
 const end=Buffer.alloc(22),count=Object.keys(entries).length;end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(count,8);end.writeUInt16LE(count,10);end.writeUInt32LE(centralSize,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...locals,...centrals,end]);
}
test('compressed Excel workbook with shared strings and native dates imports without column selection',async()=>{
 const namespace='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
 const strings=['Transaction Date','Qty','Net Amount','Product','Trans ID','Diesel','00012'];
 const bytes=zipCompressed({
  'xl/workbook.xml':`<workbook xmlns="${namespace}"><workbookPr date1904="0"/></workbook>`,
  'xl/sharedStrings.xml':`<sst xmlns="${namespace}">${strings.map(v=>`<si><t>${v}</t></si>`).join('')}</sst>`,
  'xl/worksheets/sheet1.xml':`<worksheet xmlns="${namespace}"><sheetData><row r="1">${strings.slice(0,5).map((v,i)=>`<c r="${String.fromCharCode(65+i)}1" t="s"><v>${i}</v></c>`).join('')}</row><row r="2"><c r="A2"><v>${(Date.UTC(2026,11,29)-Date.UTC(1899,11,30))/86400000}</v></c><c r="B2"><v>20</v></c><c r="C2"><f>20*3.5</f><v>70</v></c><c r="D2" t="s"><v>5</v></c><c r="E2" t="s"><v>6</v></c></row></sheetData></worksheet>`
 });
 const p=await readFuelWorkbook(bytes,Fuel,DOMParser),r=Fuel.review(p,Fuel.detectColumns(p.header).map,'EFS/WEX',[]);
 assert.equal(r.valid.length,1);assert.equal(r.valid[0].date,'2026-12-29');assert.equal(r.valid[0].total,70);assert.equal(r.valid[0].transactionId,'00012');
});
