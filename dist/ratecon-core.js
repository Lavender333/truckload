(function(root){

// Street addresses are accepted only inside an explicitly identified stop.
// Keep city/state in route fields and street/unit in the separate address fields.
function suggestStopAddresses(lines,result){
 const headings={
  origin:/^(?:(?:pick\s*up|shipper|ship\s*from|origin)(?:\s+(?:location|address|stop))?(?:\s*#?\d+)?|PU\s*\d+)\s*(?:[:\-]\s*(.*)|\s+(?=Name\s*:)(.*)|$)/i,
  destination:/^(?:(?:delivery|deliver\s*to|consignee|receiver|ship\s*to|destination)(?:\s+(?:location|address|stop))?(?:\s*#?\d+)?|(?:SO|DEL)\s*\d+)\s*(?:[:\-]\s*(.*)|\s+(?=Name\s*:)(.*)|$)/i
 };
 const region='(?:AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|AB|BC|MB|NB|NL|NS|NT|NU|ON|PE|QC|SK|YT|PR)';
 const postal='(?:\\d{5}(?:-\\d{4})?|[A-Z]\\d[A-Z]\\s?\\d[A-Z]\\d)';
 const cityPattern=new RegExp("^([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ .'’-]{0,79}?)(?:,\\s*|\\s+)("+region+")(?:\\s+("+postal+"))?$","i");
 const streetPattern=/^\d{1,7}[A-Za-z]?\s+[\wÀ-ÿ .#'’/-]{1,110}\b(?:street|st|avenue|ave|road|rd|drive|dr|boulevard|blvd|lane|ln|court|ct|circle|cir|way|parkway|pkwy|highway|hwy|trail|trl|terrace|ter|place|pl|route|rte|pike)\.?(?:\s+(?:N|S|E|W|NE|NW|SE|SW))?(?:\s*,?\s*(?:suite|ste|apt|unit|bldg|building|#)\s*[\w-]+)?$/i;
 const unitPattern=/^(?:suite|ste|apt|unit|bldg|building|#)\s*[\w-]+$/i;
 const boundary=/^(?:broker|carrier|billing|bill\s*to|remit\s*to|shipper|consignee|pickup|pick up|delivery|ship from|ship to|destination|origin|receiver|PU\s*\d+|SO\s*\d+|DEL\s*\d+|load|total|rate|weight|equipment|commodity|mileage|miles|notes|instructions|terms|payment)\b/i;
 const clean=v=>v.replace(/^\s*(?:street(?: address)?|address(?:\s*1)?|location)\s*:\s*/i,'').split(/\s{2,}|\s+(?=(?:Contact|Phone|Date|Appointment|Driver Load)\s*:)|\s+(?=\d{1,2}\/\d{1,2}\/\d{2,4}\b)/i)[0].trim();
 const normalizeCity=v=>{const m=v.match(cityPattern);return m?m[1].trim()+', '+m[2].toUpperCase()+(m[3]?' '+m[3].toUpperCase():''):'';};
 const unique=a=>[...new Set(a.filter(Boolean))];
 for(const [key,heading] of Object.entries(headings)){
  const blocks=[];
  for(let i=0;i<lines.length;i++){
   const m=lines[i].match(heading);if(!m)continue;
   const parts=[m[1]||m[2]||''];
   for(let j=i+1;j<Math.min(i+7,lines.length);j++){
    if(boundary.test(lines[j])||/^(?:\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{2}-\d{2})/.test(lines[j]))break;
    parts.push(lines[j]);
   }
   const streets=[],cities=[];
   for(const part of parts){
    const value=clean(part);if(!value||/^(?:name|phone|contact|date|appointment|hours)\s*:/i.test(value))continue;
    if(streetPattern.test(value)){streets.push(value);continue;}
    const city=normalizeCity(value);if(city){cities.push(city);continue;}
    if(unitPattern.test(value)&&streets.length) {streets[streets.length-1]+=', '+value;continue;}
    // A one-line postal address uses commas between street, optional unit, and city.
    const segments=value.split(/\s*,\s*/);
    for(let n=1;n<segments.length;n++){
     const street=segments.slice(0,n).join(', '),route=normalizeCity(segments.slice(n).join(', '));
     if(streetPattern.test(street)&&route){streets.push(street);cities.push(route);break;}
    }
   }
   blocks.push({streets:unique(streets),cities:unique(cities)});
  }
  const addressKey=key==='origin'?'pickupAddress':'deliveryAddress';
  if(!blocks.length)continue;
  const streets=unique(blocks.flatMap(b=>b.streets)),cities=unique(blocks.flatMap(b=>b.cities));
  if(streets.length>1||cities.length>1||(blocks.length>1&&blocks.some(b=>!b.streets.length)&&streets.length)){
   result[key]='';result[addressKey]='';
   const warning='Multiple or incomplete '+(key==='origin'?'pickup':'delivery')+' stops found. Confirm the correct address.';
   if(!result.warnings.includes(warning))result.warnings.push(warning);
   continue;
  }
  if(streets.length===1){
   result[addressKey]=streets[0];
   if(cities.length===0)result[key]='';
  }
  if(cities.length===1)result[key]=cities[0];
 }
}

// Settlement statements can contain multiple loads; never mistake statement totals for a load rate.
function suggestSettlement(text){
 const result={documentKind:'settlement',origin:'',destination:'',pay:'',miles:'',loadNumber:'',loads:[],warnings:[]};
 const states='AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY';
 const city="[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ .’'-]{0,70}?";
 const date='(\\d{1,2}/\\d{1,2}/(?:\\d{4}|\\d{2}))';
 const amount='\\$?\\s*([\\d,]+(?:\\.\\d{1,2})?)';
 const row=new RegExp('^('+city+')\\s*,?\\s+('+states+')\\s+('+city+')\\s*,?\\s+('+states+')\\s+Loaded\\s+([\\d,]+(?:\\.\\d{1,2})?)\\s+[A-Z0-9-]+\\s+'+date+'\\s+'+date+'\\s+'+amount+'\\s+([\\d.]+)\\s*%\\s+'+amount+'\\s*$','i');
 const numeric=s=>Number(s.replace(/,/g,''));
 const iso=s=>{const [m,d,y]=s.split('/').map(Number),year=y<100?2000+y:y;const value=new Date(Date.UTC(year,m-1,d));return value.getUTCFullYear()===year&&value.getUTCMonth()===m-1&&value.getUTCDate()===d?value.toISOString().slice(0,10):'';};
 const byId=new Map(),conflicts=new Set();let id='',unread=0;
 for(const line of text.split(/\r?\n/).map(s=>s.trim())){
  const marker=line.match(/^SETTLEMENT\s+([A-Z0-9][A-Z0-9_-]{1,59})\s*$/i);
  if(marker){id=marker[1];continue;}
  // A row must match the complete settlement table and have a preceding order number.
  if(!id)continue;
  if(/^(?:ORDER TOTAL|Driver Deductions|RECURRING DEDUCTIONS|DEDUCTIONS|PAY SUMMARY|DISPATCH SUMMARY|ESCROW ACTIVITY|YTD SUMMARY|\d{1,2}\/\d{1,2}\/\d{4}\s)/i.test(line)){id='';continue;}
  const match=line.match(row);
  if(!match){if(/\bLoaded\s+[\d,]/i.test(line))unread++;continue;}
  const [,from,fromState,to,toState,mileText,pickupDate,deliveryDate,grossText,percentText,driverText]=match;
  const miles=numeric(mileText),pay=numeric(grossText),driverPay=numeric(driverText),driverPercent=numeric(percentText);
  const shipDate=iso(pickupDate),deliveredDate=iso(deliveryDate);
  if(!shipDate||!deliveredDate||shipDate>deliveredDate||!Number.isFinite(miles)||miles<=0||!Number.isFinite(pay)||pay<=0||!Number.isFinite(driverPay)||driverPay<0||driverPay>pay||!Number.isFinite(driverPercent)||driverPercent<0||driverPercent>100||Math.abs(pay*driverPercent/100-driverPay)>0.02){unread++;continue;}
  const load={loadNumber:id,origin:from.trim()+', '+fromState.toUpperCase(),destination:to.trim()+', '+toState.toUpperCase(),miles,pay,shipDate,deliveredDate,driverPay,driverPercent,notes:'Settlement load '+id+' · Ship date '+shipDate+' · Delivery date '+deliveredDate+' · Driver pay $'+driverPay.toFixed(2)+' ('+driverPercent+'% of gross), before other statement deductions. Confirm company deductions, days and empty miles.'};
  if(byId.has(id)&&JSON.stringify(byId.get(id))!==JSON.stringify(load)){conflicts.add(id);byId.delete(id);}
  else if(!conflicts.has(id))byId.set(id,load);
  id='';
 }
 result.loads=[...byId.values()];
 if(unread||conflicts.size)result.warnings.push('Some load rows could not be verified. Check the original statement for missing or conflicting loads.');
 if(!result.loads.length)result.warnings.push('No individual load rows could be safely extracted. Enter load details manually from the original statement.');
 if(/\bCAD\b|C\$|Canadian dollars/i.test(text)){result.loads=[];result.warnings.push('Possible Canadian-dollar amount. This calculator requires USD.');}
 return result;
}

function suggestSingle(raw){
 const text=String(raw).replace(/\u00a0/g,' ').replace(/[–—]/g,'-');
 if(/\b(?:owner[ -]?operator\s+settlement|settlement\s+summary|settlement\s+statement)\b/i.test(text))return suggestSettlement(text);
 // Split common inline labels without treating arbitrary numbers as rates.
 const normalized=text.replace(/\s{2,}(?=(?:total(?: carrier)? (?:pay|rate)|pickup|pick up|delivery|destination|loaded miles|load #)\s*[:#])/gi,'\n');
 const lines=normalized.split(/\r?\n/).map(s=>s.trim()).filter(Boolean),result={origin:'',destination:'',pay:'',miles:'',loadNumber:'',warnings:[]};
 const unique=a=>[...new Set(a.filter(v=>v!==''&&v!==undefined))];
 const number=s=>{const t=String(s).replace(/,/g,'').trim();return /^\d+(?:\.\d{1,2})?$/.test(t)?Number(t):null;};
 const labels={origin:/^(?:pick\s*up(?: location| address)?(?:\s*#?\d+)?|origin|shipper(?: location| address)?)\s*(?:[:\-]\s*(.*))?$/i,destination:/^(?:delivery(?: location| address)?(?:\s*#?\d+)?|deliver to|destination|consignee(?: location| address)?|receiver(?: location| address)?)\s*(?:[:\-]\s*(.*))?$/i};
 const stop=/^(?:pickup|pick up|delivery|shipper|consignee|receiver|origin|destination|load|rate|total|weight|equipment|commodity|appointment|contact|phone|date|notes|instructions|broker)\b/i;
 for(const [key,re] of Object.entries(labels)){const candidates=[];lines.forEach((line,i)=>{const m=line.match(re);if(!m)return;const block=[];if(m[1]?.trim())block.push(m[1].trim());for(let j=i+1;j<Math.min(lines.length,i+5);j++){if(stop.test(lines[j])||/^(?:\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{2}-\d{2})/.test(lines[j]))break;block.push(lines[j]);}const city=block.find(s=>/\b[A-Za-z][A-Za-z .'-]+,\s*[A-Z]{2}(?:\s+\d{5}(?:-\d{4})?)?\s*$/i.test(s));const candidate=city||m[1]?.trim();if(candidate&&candidate.length<=150&&!/\b(?:appointment|phone|date|time)\b/i.test(candidate))candidates.push(candidate);});const values=unique(candidates);if(values.length===1)result[key]=values[0];else if(values.length>1)result.warnings.push(`Multiple ${key==='origin'?'pickup':'delivery'} locations found. Choose the correct stop.`);}
 const load=[];lines.forEach((line,i)=>{const m=line.match(/^(?:load(?:\s*(?:number|no\.?|#|id))?|reference(?: number)?|confirmation(?: number)?)\s*[:#-]?\s*([A-Za-z0-9][A-Za-z0-9_-]{1,59})?\s*$/i);if(m){const v=m[1]||lines[i+1];if(v&&/^[A-Za-z0-9][A-Za-z0-9_-]{1,59}$/.test(v))load.push(v)}});if(unique(load).length===1)result.loadNumber=load[0];
 const totalLabel=/^(?:total(?: carrier)? (?:pay(?:ment)?|rate|amount|compensation)|carrier (?:pay|rate|total)|all[ -]?in(?: rate| total)?|agreed rate|total)\s*[:\-]?\s*(.*)$/i;
 const mileageLabel=/^(?:loaded miles|total miles|trip miles|mileage|miles)\s*[:\-]?\s*(.*)$/i;
 const pay=[],miles=[];
 lines.forEach((line,i)=>{let m=line.match(totalLabel);if(m){const v=(m[1]||lines[i+1]||'').trim();const match=v.match(/^(?:USD\s*)?\$?\s*([\d,]+(?:\.\d{1,2})?)\s*(?:USD)?$/i);if(match){const n=number(match[1]);if(n>0)pay.push(n)}}m=line.match(mileageLabel);if(m){const v=(m[1]||lines[i+1]||'').trim();const match=v.match(/^([\d,]+(?:\.\d{1,2})?)\s*(?:mi|miles)?$/i);if(match){const n=number(match[1]);if(n>0)miles.push(n)}}});
 // Tabular broker forms: isolate labeled columns, never infer pay from penalties.
 for(const m of text.matchAll(/\bMiles:\s*([\d,]+(?:\.\d+)?)\b/gi)){const n=number(m[1]);if(n>0)miles.push(n)}
 const orderIds=unique([...text.matchAll(/\b(?:Load Confirmation|Order:)\s+(\d{4,})\b/gi)].map(m=>m[1]));
 if(orderIds.length===1)result.loadNumber=orderIds[0];
 for(const [key,marker] of [['origin',/^(?:PU|Pick\s*up)\s*\d+\b/i],['destination',/^(?:SO|DEL|Delivery)\s*\d+\b/i]]){
 const stops=[];
 lines.forEach((line,i)=>{if(!marker.test(line))return;for(let j=i+1;j<Math.min(i+5,lines.length);j++){const left=lines[j].split(/\s+(?:Contact|Phone|Date|Driver Load)\s*:/i)[0].trim();const city=left.match(/^([A-Za-z][A-Za-z .'-]+?)\s*,?\s+([A-Z]{2})\s+(\d{5}(?:-\d{4})?)$/);if(city){stops.push(`${city[1].trim()}, ${city[2]} ${city[3]}`);break;}}});
 const values=unique(stops);if(values.length===1)result[key]=values[0];else if(values.length>1){result[key]='';result.warnings.push('Multiple stops found. Confirm the complete route and mileage.');}
 }
 const dateTime=s=>{const m=s.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{2}):?(\d{2})\b/);if(!m)return '';const [_,mo,day,year,hour,min]=m;if(+mo>12||+day>31||+hour>23||+min>59)return '';return `${year}-${mo.padStart(2,'0')}-${day.padStart(2,'0')}T${hour}:${min}`;};
 for(const [prefix,marker] of [['pickup',/^(?:PU|Pick\s*up)\s*\d+\b/i],['delivery',/^(?:SO|DEL|Delivery)\s*\d+\b/i]]){const blocks=lines.map((line,i)=>({line,i})).filter(x=>marker.test(x.line));if(blocks.length===1){const {line,i}=blocks[0];result[prefix+'At']=dateTime(line);const address=lines.slice(i+1,i+4).find(l=>/^Address:/i.test(l));if(address)result[prefix+'Address']=address.replace(/^Address:\s*/i,'').split(/\s{2,}|\s+\d{1,2}\/\d{1,2}\/\d{4}/)[0].trim();}}
 suggestStopAddresses(lines,result);
 const weights=unique([...text.matchAll(/\bWeight:\s*([\d,]+(?:\.\d+)?)/gi)].map(m=>number(m[1])));if(weights.length===1&&weights[0]>0)result.weight=weights[0];
 const trailers=unique([...text.matchAll(/\bTrailer:\s*([A-Za-z][A-Za-z -]{0,30}?)(?=\s{2,}|\n|$)/g)].map(m=>m[1].trim()));if(trailers.length===1)result.equipment=trailers[0];
 const rates=unique(pay),distances=unique(miles);if(rates.length===1)result.pay=rates[0];else if(rates.length>1)result.warnings.push('Different totals found. Confirm the final carrier payment.');if(distances.length===1)result.miles=distances[0];else if(distances.length>1)result.warnings.push('Different mileage values found. Confirm loaded miles.');
 if(/\bCAD\b|C\$|Canadian dollars/i.test(text)){result.pay='';result.warnings.push('Possible Canadian-dollar amount. This calculator requires USD.');}
 if(/\b(?:km|kilomet(?:er|re)s)\b/i.test(text)){result.miles='';result.warnings.push('Possible kilometres found. Enter distance in miles.');}
 return result;
}
// Combined rate-confirmation PDFs can have separate loads on one or many pages.
function suggest(raw){
 const text=String(raw);
 if(/\b(?:owner[ -]?operator\s+settlement|settlement\s+summary|settlement\s+statement)\b/i.test(text))return suggestSettlement(text);
 const marker=/^\s*(?:load\s*(?:number|no\.?|#|id)|load confirmation(?:\s*(?:number|no\.?|#))?|order(?:\s+order)?\s*(?:number|no\.?|#)?)\s*[:#-]?\s*((?=[A-Z0-9_-]*\d)[A-Z0-9][A-Z0-9_-]{1,59})(?=\s*$|\s{2,}|\s+Commodity:)/i;
 const sections=[];let current=null,preamble=[];
 function start(id){if(current?.id===id)return;current={id,lines:preamble};preamble=[];sections.push(current);}
 for(const page of text.split('\f')){
  const lines=page.split(/\r?\n/),markers=lines.map((line,i)=>({i,id:line.match(marker)?.[1]})).filter(m=>m.id);
  // A new load at the beginning of a page owns the page header too.
  if(markers.length&&markers[0].i<8&&markers[0].id!==current?.id)start(markers[0].id);
  for(const line of lines){const id=line.match(marker)?.[1];if(id)start(id);if(current)current.lines.push(line);else preamble.push(line);}
 }
 const distinct=new Set(sections.map(s=>s.id.toUpperCase()));
 if(distinct.size<2)return suggestSingle(text);
 const byId=new Map(),conflicts=new Set(),warnings=[];let incomplete=0;
 for(const section of sections){
  const f=suggestSingle(section.lines.join('\n'));if(f.loadNumber&&f.loadNumber.toUpperCase()!==section.id.toUpperCase()){incomplete++;continue;}
  f.loadNumber=section.id;
  if(!importableLoads(f).length){incomplete++;continue;}
  const key=section.id.toUpperCase(),old=byId.get(key);
  if(old&&(routeKey(old.origin)!==routeKey(f.origin)||routeKey(old.destination)!==routeKey(f.destination)||old.pay!==f.pay||old.miles&&f.miles&&old.miles!==f.miles)){conflicts.add(key);byId.delete(key);}
  else if(!conflicts.has(key)&&(!old||!old.miles&&f.miles))byId.set(key,f);
 }
 if(incomplete||conflicts.size)warnings.push('Some individual rate confirmations could not be verified. Review the original for missing or conflicting loads.');
 return {documentKind:'multi-ratecon',origin:'',destination:'',pay:'',miles:'',loadNumber:'',loads:[...byId.values()],warnings};
}
function detectType(bytes){const a=Array.from(bytes.slice(0,12)),str=String.fromCharCode(...a);if(str.startsWith('%PDF-'))return'application/pdf';if(a[0]===255&&a[1]===216&&a[2]===255)return'image/jpeg';if(a.slice(0,8).join(',')==='137,80,78,71,13,10,26,10')return'image/png';if(str.startsWith('RIFF')&&str.slice(8,12)==='WEBP')return'image/webp';return null;}

// Only import unambiguous routes with a positive gross rate. Missing mileage remains unknown.
function importableLoads(fields){
 const list=Array.isArray(fields.loads)?fields.loads:[fields];
 return list.filter(f=>typeof f.origin==='string'&&f.origin.trim()&&typeof f.destination==='string'&&f.destination.trim()&&Number.isFinite(f.pay)&&f.pay>0&&!((f.warnings||fields.warnings||[]).some(w=>/multiple.*(?:stop|location)|incomplete.*stop/i.test(w))));
}
const routeKey=v=>String(v||'').toUpperCase().replace(/\s+\d{5}(?:-\d{4})?$/,'').replace(/[^A-Z0-9]/g,'');
function sourceLoadKey(f){return String(f.loadNumber||'').trim().toUpperCase()||[routeKey(f.origin),routeKey(f.destination),f.pay].join('|');}
function matchingTrip(trips,f,doc){
 const ref=String(f.loadNumber||'').trim().toUpperCase();
 return trips.find(t=>{
  if(t.scanLoadKey===sourceLoadKey(f)&&(t.rateconId===doc.id||(doc.fingerprint&&t.scanFingerprint===doc.fingerprint)))return true;
  if(routeKey(t.origin)!==routeKey(f.origin)||routeKey(t.destination)!==routeKey(f.destination))return false;
  const old=String(t.loadNumber||'').trim().toUpperCase();
  if(ref&&old)return ref===old;
  return !ref&&!old&&(t.rateconId===doc.id||Boolean(doc.fingerprint&&t.scanFingerprint===doc.fingerprint));
 });
}
function importTrips(trips,doc,assumptions,profile,estimate,newId){
 const next=[...trips],ids=[],added=[];let changed=false;
 for(const f of importableLoads(doc.fields)){
  const existing=matchingTrip(next,f,doc);
  if(existing){ids.push(existing.id);if(!existing.rateconId){next[next.indexOf(existing)]={...existing,rateconId:doc.id,scanFingerprint:doc.fingerprint||existing.scanFingerprint,scanLoadKey:sourceLoadKey(f)};changed=true;}continue;}
  const t={...assumptions,...f,origin:f.origin.trim(),destination:f.destination.trim(),pay:f.pay,miles:Number.isFinite(f.miles)&&f.miles>0?f.miles:null};
  let math={net:null,cost:null,lumperPending:true};
  if(t.miles!==null){try{math=estimate(t,profile)}catch{}}
  const trip={...t,...math,loadedMiles:t.miles,profile:{...profile},date:doc.createdAt,version:2,id:newId(),rateconId:doc.id,scanFingerprint:doc.fingerprint||null,importedFromScan:true,scanLoadKey:sourceLoadKey(f),approved: t.miles!==null,scanDate:f.deliveredDate||f.deliveryAt?.slice(0,10)||null};
  next.unshift(trip);ids.push(trip.id);added.push(trip);changed=true;
 }
 return {next,ids,added,changed};
}
const api={suggest,detectType,importableLoads,matchingTrip,importTrips,sourceLoadKey};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.RateconCore=api;
})(typeof globalThis!=='undefined'?globalThis:this);

