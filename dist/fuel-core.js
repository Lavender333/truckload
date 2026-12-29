/* Fuel statements stay in the browser. No account credentials are accepted here. */
(function(root){
'use strict';
const normalizeHeader=h=>String(h??'').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g,'');
const aliases={
 date:[['transactiondate','transdate','purchasedate','purchaseddate','fueldate','saledate','transactiondatetime','transactiondatetimeutc','transdatetime','purchasedatetime'],['date','datetime','postingdate','posteddate','invoicedate','transactiontimestamp','timestamp']],
 station:[['station','stationlocation','stationname','merchant','merchantname','location','locationname','truckstop','truckstopname','sitename','fuelstop','vendor','vendorname','supplier','suppliername','retailer','retailername','travelcenter'],['merchantlocation','site','storename','store','stop']],
 city:[['city','sitecity','merchantcity','locationcity','transactioncity','storecity']],
 state:[['state','st','sitestate','merchantstate','locationstate','transactionstate','stateprovince']],
 gallons:[['dieselgallons','fuelgallons','usgallons','gallons','gal','gals','gallonsus','quantitygallons','qtygal','volumeusgal','fuelquantitygal','quantitygal','qtygallons','totalgallons','gallonsdiesel'],['quantity','qty','volume','fuelquantity','units','fuelqty','productquantity']],
 total:[['dieseltotal','dieselamount','dieselcost','fueltotal','fuelamount','fuelcost','netfuelamount','netfuelcost','netdieselamount','totalfuelcost','fuelnetamount','dieseltotalusd','fuelamountusd','fueltotalusd','dieselcostusd'],['netamount','netcost','nettotal','netpricepaid','amountpaid','paidamount'],['transactiontotal','transactionamount','totalamount','extendedamount','extendedprice','purchaseamount','totalcost','billedamount','billingamount','chargeamount','salesamount','invoiceamount','totalusd','transactionamountusd','netamountusd','amountusd'],['total','amount','cost']],
 price:[['netpricepergallon','netunitprice','actualprice','pricepaidpergal'],['dieselprice','fuelprice','pricepergallon','pricepergal','unitprice','unitpriceusd','unitpriceusdgal','unitpriceusgal','ppg','costpergallon','costpergal','unitcost','price']],
 id:[['transactionid','transid','transactionnumber','transnumber','transno','transactionno','purchaseid'],['invoiceid','invoicenumber','invoiceno','invoice','referencenumber','referenceid','reference','authorizationnumber','authnumber','receiptid','receiptnumber','ticketnumber']],
 currency:[['currency','currencycode','transactioncurrency','billingcurrency','currencytype']],
 product:[['product','productname','fueltype','fuelproduct','fuelgrade'],['productdescription','producttype','fuel','itemdescription','item','description'],['productcode','fuelcode','productcategory']],
 units:[['unitofmeasure','uom','measure','volumeunit','quantityunit','unitsmeasure']],
 provider:[['provider','fuelprovider','cardprovider','fuelcardprovider']]
};
function detectColumns(header){
 const normalized=header.map(normalizeHeader),map={},ambiguous=[];
 for(const [key,tiers] of Object.entries(aliases)){
  for(const tier of tiers){const hits=normalized.flatMap((v,i)=>tier.includes(v)?[i]:[]);
   if(!hits.length)continue;
   if(hits.length===1)map[key]=hits[0];else ambiguous.push(key);
   break;
  }
 }
 const missing=[];if(map.date===undefined)missing.push('purchase date');if(map.gallons===undefined)missing.push('US gallons');if(map.total===undefined&&map.price===undefined)missing.push('diesel total or unit price');
 // Never infer currency, product, or volume when several conflicting columns exist.
 if(ambiguous.some(k=>['currency','product','units'].includes(k)))missing.push('unambiguous currency, product and units');
 return {map,missing,ambiguous,ready:!missing.length};
}
function parseRows(rows){
 rows=rows.map(row=>row.map(v=>String(v??'').trim())).filter(r=>r.some(Boolean));
 if(rows.length<2)throw Error('Include a header row and at least one transaction.');
 const headerIndex=rows.slice(0,30).findIndex(row=>detectColumns(row).ready);
 if(headerIndex<0){
  const best=rows.slice(0,30).map(detectColumns).sort((a,b)=>a.missing.length-b.missing.length||Object.keys(b.map).length-Object.keys(a.map).length)[0];
  throw Error('Could not identify '+best.missing.join(', ')+'. Use the Truck Load template or rename those columns in the source file.');
 }
 const header=rows[headerIndex],data=rows.slice(headerIndex+1);
 if(!data.length)throw Error('No transactions found below the header.');
 if(data.length>5000)throw Error('Import up to 5,000 transactions at a time.');
 return {header,rows:data,firstDataRow:headerIndex+2};
}
function splitCSV(text,delimiter){
 const rows=[];let row=[],cell='',quoted=false;
 for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else if(!quoted&&cell!==''){throw Error('Unexpected quote in CSV. Export a fresh CSV from your provider.');}else quoted=!quoted;}else if(c===delimiter&&!quoted){row.push(cell.trim());cell='';}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell.trim());if(row.some(Boolean))rows.push(row);row=[];cell='';}else cell+=c;}
 if(quoted)throw Error('The CSV has an unclosed quotation mark.');row.push(cell.trim());if(row.some(Boolean))rows.push(row);return rows;
}
function parseCSV(text){
 text=String(text).replace(/^\uFEFF/,'');let firstError;
 for(const delimiter of [',','\t',';']){
  try{return parseRows(splitCSV(text,delimiter));}catch(e){firstError??=e;}
 }
 throw firstError;
}
function numeric(v){const s=String(v??'').trim().replace(/[$,\s]/g,'');return s&&/^\d+(\.\d+)?$/.test(s)?Number(s):NaN;}
function dateOnly(v){let s=String(v??'').trim().replace(/^(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{4})(?:[T ]\d{1,2}:\d{2}.*)$/, '$1'),m;if((m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(s))){}else if((m=/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s))){m=[m[0],m[3],m[1].padStart(2,'0'),m[2].padStart(2,'0')];}else return null;const d=m.slice(1).join('-');const parsed=new Date(d+'T12:00:00Z');return Number.isFinite(+parsed)&&parsed.toISOString().slice(0,10)===d?d:null;}
function normalize(row,header,map,provider){
 const value=k=>map[k]===undefined||map[k]===''?'':row[Number(map[k])]??'';
 if(row.length>header.length||row.length<=Math.max(...Object.values(map).filter(v=>v!==''&&v!==undefined).map(Number).filter(Number.isFinite)))return{error:'Column count does not match the header.'};
 const recognizedProvider={efs:'EFS/WEX',wex:'EFS/WEX',efswex:'EFS/WEX',comdata:'Comdata',rts:'RTS',tcs:'TCS',other:'Other',manual:'Manual'}[normalizeHeader(value('provider'))];if(recognizedProvider)provider=recognizedProvider;
 const date=dateOnly(value('date')),gallons=numeric(value('gallons'));let total=numeric(value('total')),price=numeric(value('price'));const location=[value('city').trim(),value('state').trim()].filter(Boolean).join(', '),name=value('station').trim()||location||'Fuel purchase',transactionId=value('id').trim();
 const currency=value('currency').trim().toUpperCase(),product=value('product').trim().toLowerCase(),units=normalizeHeader(value('units'));
 if(map.currency!==undefined&&map.currency!==''&&!currency)return{error:'Currency is missing.'};
 if(map.product!==undefined&&map.product!==''&&!product)return{error:'Fuel product is missing.'};
 if(map.units!==undefined&&map.units!==''&&!units)return{error:'Volume unit is missing.'};
 if(currency&&!['USD','US DOLLAR','US DOLLARS','US$'].includes(currency))return{error:'Only USD transactions are supported.'};
 if(units&&!['gal','gals','gallon','gallons','usgal','usgallon','usgallons','gallonsus'].includes(units))return{error:'Only US gallons are supported.'};
 if(product&&(!/diesel|ulsd|ultra low sulfur|^dsl$/.test(product)||/def|exhaust|gasoline|reefer|off.?road/.test(product)))return{error:'Not identified as diesel. Review separately.'};
 if(!date)return{error:'Use YYYY-MM-DD or MM/DD/YYYY dates.'};if(!Number.isFinite(gallons)||gallons<=0)return{error:'Gallons must be greater than zero; credits are not supported.'};
 if((map.total===undefined||map.total==='')&&Number.isFinite(price))total=gallons*price;
 if(!Number.isFinite(total)||total<=0)return{error:'Enter a positive diesel-only total or unit price.'};
 price=total/gallons;
 if(name.length>200||transactionId.length>200)return{error:'Station or transaction ID exceeds 200 characters.'};
 return{value:{date,gallons,total:Math.round(total*100)/100,price,station:name,provider,transactionId,key:transactionId?JSON.stringify([provider,transactionId]):JSON.stringify([provider,date,name.toLowerCase(),gallons,Math.round(total*100)])}};
}
function review(parsed,map,provider,existing){const seen=new Set(existing.map(t=>t.key)),valid=[],invalid=[],duplicates=[];parsed.rows.forEach((row,i)=>{const r=normalize(row,parsed.header,map,provider);if(r.error){invalid.push({row:i+(parsed.firstDataRow||2),error:r.error});return}if(seen.has(r.value.key)||existing.some(t=>t.receiptId&&(t.product||'Diesel')==='Diesel'&&t.date===r.value.date&&Math.abs(t.total-r.value.total)<.011&&Math.abs(t.gallons-r.value.gallons)<.011)){duplicates.push(i+(parsed.firstDataRow||2));return}seen.add(r.value.key);valid.push(r.value)});return{valid,invalid,duplicates};}
function totals(transactions){const total=transactions.reduce((s,t)=>s+t.total,0),gallons=transactions.reduce((s,t)=>s+t.gallons,0);return{total,gallons,price:gallons?total/gallons:0};}
const api={parseCSV,parseRows,detectColumns,numeric,dateOnly,normalize,review,totals};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.FuelCore=api;
})(typeof globalThis!=='undefined'?globalThis:this);

