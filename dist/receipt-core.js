/* Receipt OCR parsing and accounting; never infer amounts from card numbers or tender/change. */
(function(root,factory){const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else root.TruckloadReceiptCore=api;})(globalThis,root=>{
'use strict';
const categories=['Diesel','DEF','Tolls','Parking','Maintenance','Repairs','Truck wash','Meals','Scale','Lumper','Reefer fuel','Gasoline','Fees','Insurance','Other'];
const tripOnly=new Set(['Tolls','Parking','Scale','Lumper','Reefer fuel','Gasoline','Other']);
const budgetKey={Maintenance:'maintenance',Repairs:'repairs',Meals:'meals',Fees:'fees',Insurance:'insurance','Truck wash':'maintenance'};
const money=v=>{const n=Number(String(v??'').replace(/[$,\s]/g,''));return Number.isFinite(n)&&n>0?Math.round(n*100)/100:null;};
const unique=a=>[...new Set(a.filter(Boolean))];
function date(v){let m=String(v||'').match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);if(!m){const a=String(v||'').match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/);if(!a)return '';m=[a[0],a[3].length===2?'20'+a[3]:a[3],a[1],a[2]];}const d=m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0'),t=new Date(d+'T00:00:00Z');return Number.isFinite(+t)&&t.toISOString().slice(0,10)===d?d:'';}
function classify(text){for(const [label,re] of [['Reefer fuel',/\breefer\b/i],['Truck wash',/truck\s*wash|blue beacon|vehicle wash/i],['Tolls',/\btoll\b|turnpike|e-?zpass|sunpass/i],['Parking',/\bparking\b/i],['Scale',/\bcat scale\b|weigh station|scale fee/i],['Lumper',/\blumper\b/i],['Repairs',/\brepair[s]?\b|roadside service|tire replacement/i],['Maintenance',/\bmaintenance\b|oil change|service labor|lube service/i],['Meals',/restaurant|food|meal|diner|cafe|coffee|pizza|burger/i],['Insurance',/\binsurance\b/i],['Gasoline',/\bgasoline\b|unleaded/i],['Fees',/service fee|processing fee|\bpermit\b/i]])if(re.test(text))return label;return 'Other';}
function parse(raw){
 const text=String(raw||''),lines=text.split(/\r?\n/).map(v=>v.trim()).filter(Boolean),warnings=[];
 const dates=unique([...text.matchAll(/\b(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/-]\d{1,2}[/-](?:\d{4}|\d{2}))\b/g)].map(m=>date(m[0])));
 const labeled=unique(lines.filter(l=>/^(?:transaction|purchase|sale|receipt)?\s*date\b/i.test(l)).flatMap(l=>[...l.matchAll(/\b(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/-]\d{1,2}[/-](?:\d{4}|\d{2}))\b/g)].map(m=>date(m[0]))));
 const day=labeled.length===1?labeled[0]:dates.length===1?dates[0]:'';
 const merchant=lines.map(l=>l.match(/^(?:merchant|vendor|station|store name|business)\s*[:#-]\s*(.+)$/i)?.[1]).find(Boolean)||lines.slice(0,5).find(l=>/[a-z]{3}/i.test(l)&&!/(?:receipt|transaction|invoice|welcome|customer|copy|date|total|pump|thank|order|\d{4}|\$)/i.test(l))||'';
 const totals=unique(lines.flatMap(l=>{const m=l.match(/^(?:grand total|amount paid|total paid|total sale|sale total|total amount|total due|amount due|total)\s*[:=]?\s*(?:USD\s*)?\$?\s*([\d,]+\.\d{2})\s*(?:USD)?$/i);return m?[money(m[1])]:[];}));
 const total=totals.length===1?totals[0]:null;
 const products=unique([/\b(?:diesel|ulsd|dsl|#2 diesel)\b/i.test(text)?'Diesel':null,/\bDEF\b|diesel exhaust fluid/i.test(text)?'DEF':null]);
 // "Diesel exhaust fluid" alone is DEF, not diesel.
 if(products.length===2&&!/\b(?:diesel|ulsd|dsl)\b(?!\s+exhaust)/i.test(text))products.splice(products.indexOf('Diesel'),1);
 let items=[];
 if(products.length){
  for(const category of products){
   const tag=category==='Diesel'?/\b(?:diesel|ulsd|dsl)\b(?!\s+exhaust)/i:/\bDEF\b|diesel exhaust fluid/i;
   const rows=lines.filter(l=>tag.test(l)),candidates=[];
   for(const line of rows){
    const m=line.match(/([\d,]+(?:\.\d+)?)\s*(?:gal(?:lons?)?\b)\s*(?:@|x|at)\s*\$?\s*([\d,]+(?:\.\d+)?)\s*(?:\/\s*gal)?\s+\$?\s*([\d,]+\.\d{2})\s*$/i);
    if(m){const gallons=Number(m[1].replace(/,/g,'')),price=Number(m[2].replace(/,/g,'')),amount=money(m[3]);if(gallons>0&&amount&&Math.abs(gallons*price-amount)<=.05)candidates.push({category,gallons,total:amount});}
   }
   if(candidates.length===1){items.push(candidates[0]);continue;}
   if(products.length===1){
    const g=unique(lines.flatMap(l=>{const m=l.match(/^(?:fuel\s*)?(?:gallons|gal|quantity|volume)\s*[:=]?\s*([\d,]+(?:\.\d+)?)\s*(?:gal(?:lons?)?)?$/i);return m?[Number(m[1].replace(/,/g,''))]:[];}));
    const prices=unique(lines.flatMap(l=>{const m=l.match(/^(?:price per gal(?:lon)?|unit price|price\/gal|ppg)\s*[:=]?\s*\$?\s*([\d,]+(?:\.\d+)?)$/i);return m?[Number(m[1].replace(/,/g,''))]:[];}));
    if(g.length===1&&g[0]>0&&total&&prices.length===1&&Math.abs(g[0]*prices[0]-total)<=.05)items.push({category,gallons:g[0],total});
    else items.push({category,gallons:g.length===1?g[0]:null,total});
   }else items.push({category,gallons:null,total:null});
  }
 }else items=[{category:classify(text),total,gallons:null}];
 if(products.length&&/\breefer\b/i.test(text))warnings.push('Verify whether the diesel was purchased for the truck or reefer.');
 if(!day)warnings.push('Purchase date needs review.');
 if(!merchant)warnings.push('Vendor needs review.');
 if(!total)warnings.push('Receipt total needs review.');
 if(items.some(i=>!i.total||(['Diesel','DEF'].includes(i.category)&&!(i.gallons>0))))warnings.push('One or more amounts or fuel gallons need review.');
 if(products.length===1&&items.length===1&&items[0].total&&total){
  const explicit=lines.some(l=>/\b(?:gallons?|gal)\s*(?:@|x|at)\s*\$?\s*\d/i.test(l));
  const price=lines.some(l=>/^(?:price per gal(?:lon)?|unit price|price\/gal|ppg)\s*[:=]?\s*\$?\s*\d/i.test(l));
  if(!explicit&&!price)warnings.push('Fuel rate could not be verified.');
  if(price&&!explicit){const p=lines.find(l=>/^(?:price per gal(?:lon)?|unit price|price\/gal|ppg)\s*[:=]?\s*\$?\s*\d/i.test(l));const n=Number(p?.match(/([\d.]+)\s*$/)?.[1]);if(!n||Math.abs(items[0].gallons*n-total)>.05)warnings.push('Fuel amount does not match gallons and rate.');}
 }
 if(total&&items.every(i=>i.total)&&Math.abs(items.reduce((n,i)=>n+i.total,0)-total)>.011)warnings.push('Product costs do not match the receipt total.');
 if(/\bCAD\b|Canadian dollars|\blit(?:er|re)s?\b|\brefund\b|\bvoid\b/i.test(text))warnings.push('Check currency, volume units or refund status.');
 return {date:day,vendor:merchant.slice(0,150),items,total,warnings};
}
function validate(fields){
 if(!date(fields.date)||!fields.vendor?.trim()||!Array.isArray(fields.items)||!fields.items.length)throw Error('Enter the purchase date and vendor.');
 for(const i of fields.items){if(!categories.includes(i.category)||!(Number.isFinite(i.total)&&i.total>0))throw Error('Enter a valid category and amount.');if(['Diesel','DEF'].includes(i.category)&&!(Number.isFinite(i.gallons)&&i.gallons>0))throw Error('Enter US gallons for fuel.');}
 if(fields.total&&Math.abs(fields.items.reduce((n,i)=>n+i.total,0)-fields.total)>.011)throw Error('Item amounts must match the receipt total.');
 return fields;
}
function ready(f){try{validate(f);return !f.warnings?.length;}catch{return false;}}
const sameMoney=(a,b)=>Math.abs(a-b)<.011;
function records(fields,receiptId,transactions,expenses){
 validate(fields);const fuel=[...transactions],costs=[...expenses];let added=0,linked=0;
 for(const [index,item] of fields.items.entries()){
  const id=receiptId+':'+index,category=item.category;
  if(['Diesel','DEF'].includes(category)){
   const exact=fuel.find(t=>t.receiptId===receiptId&&t.receiptLine===index);
   if(!exact&&fuel.some(t=>t.receiptId&&t.receiptId!==receiptId&&t.date===fields.date&&(t.product||'Diesel')===category&&sameMoney(t.total,item.total)&&Math.abs(t.gallons-item.gallons)<.011))throw Error('A saved receipt has matching fuel details. No duplicate was added.');
   if(costs.some(t=>t.receiptId===receiptId&&t.receiptLine===index))throw Error('This receipt item was already recorded as an expense.');
   const matches=fuel.filter(t=>!t.receiptId&&t.date===fields.date&&(t.product||'Diesel')===category&&sameMoney(t.total,item.total)&&Math.abs(t.gallons-item.gallons)<.011);
   if(!exact&&matches.length>1)throw Error('Several existing fuel purchases match. Review the receipt before saving.');
   const previous=exact||matches[0];
   const value={...(previous||{}),id:previous?.id||id,date:fields.date,product:category,station:fields.vendor,gallons:item.gallons,total:item.total,price:item.total/item.gallons,provider:previous?.provider||'Receipt',transactionId:previous?.transactionId||'',tripId:previous?.tripId||'',receiptId,receiptLine:index};
   if(previous){fuel[fuel.indexOf(previous)]=value;linked++;}else{fuel.push(value);added++;}
  }else{
   const exact=costs.find(t=>t.receiptId===receiptId&&t.receiptLine===index);
   if(!exact&&costs.some(t=>t.receiptId&&t.receiptId!==receiptId&&t.date===fields.date&&t.category===category&&sameMoney(t.amount,item.total)&&String(t.vendor||'').toLowerCase()===fields.vendor.toLowerCase()))throw Error('A saved receipt has matching expense details. No duplicate was added.');
   if(fuel.some(t=>t.receiptId===receiptId&&t.receiptLine===index))throw Error('This receipt item was already recorded as fuel.');
   const matches=costs.filter(t=>!t.receiptId&&t.date===fields.date&&t.category===category&&sameMoney(t.amount,item.total));
   if(!exact&&matches.length>1)throw Error('Several existing expenses match. Review before saving.');
   const previous=exact||matches[0],value={...(previous||{}),id:previous?.id||id,date:fields.date,category,amount:item.total,vendor:fields.vendor,receiptId,receiptLine:index,receiptOnly:tripOnly.has(category)};
   if(previous){costs[costs.indexOf(previous)]=value;linked++;}else{costs.push(value);added++;}
  }
 }
 return {fuel,costs,added,linked};
}
function dashboardCosts(expenses,start,end,days,budgets,budgetFor){
 const rows=expenses.filter(x=>x.date>=start&&x.date<=end),manual=rows.filter(x=>!x.receiptId).reduce((n,x)=>n+x.amount,0),group={};let actual=0;
 for(const x of rows.filter(x=>x.receiptId&&!x.receiptOnly)){const key=budgetKey[x.category];if(key)group[key]=(group[key]||0)+x.amount;else actual+=x.amount;}
 for(const [key,value] of Object.entries(group)){const allocated=budgetFor(days,budgets.map(b=>({from:b.from,[key]:b[key]||0})));actual+=Math.max(0,value-allocated);}
 return manual+actual;
}
async function compressPhoto(file){
 let bitmap,objectURL;
 try{
  if(root.createImageBitmap)try{bitmap=await root.createImageBitmap(file);}catch{}
  if(!bitmap){objectURL=root.URL.createObjectURL(file);bitmap=await new Promise((resolve,reject)=>{const image=new root.Image();image.onload=()=>resolve(image);image.onerror=()=>reject(Error('Could not read this photo. Try JPEG or PNG.'));image.src=objectURL;});}
  const width=bitmap.width||bitmap.naturalWidth,height=bitmap.height||bitmap.naturalHeight;if(!width||!height)throw Error('Invalid receipt image.');
  const scale=Math.min(1,3200/Math.max(width,height),Math.sqrt(8000000/(width*height))),canvas=root.document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
  let result;for(const quality of [.90,.82,.74]){result=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Could not compress receipt.')),'image/jpeg',quality));if(result.size<=500*1024)break;}
  canvas.width=canvas.height=1;
  if(['image/jpeg','image/png','image/webp'].includes(file.type)&&file.size<=result.size)return file;
  return result;
 }finally{bitmap?.close?.();if(objectURL)root.URL.revokeObjectURL(objectURL);}
}
return {categories,parse,validate,ready,records,dashboardCosts,compressPhoto};
});
