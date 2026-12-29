import TripCore from '../dist/trip-core.js';
const el=(tag,text='',action)=>{const x=document.createElement(tag);x.textContent=text;if(action){x.type='button';x.onclick=action;}return x;};
const group=(cls,...items)=>{const x=el('div');x.className=cls;x.append(...items);return x;};
const money=n=>Number.isFinite(n)?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n):'—';
const val=x=>x===undefined||x===null||x===''?'—':String(x);
const valid=n=>Number.isFinite(n)&&n>=0;
const sum=(rows,key)=>rows.reduce((n,r)=>n+(valid(r[key])?r[key]:0),0);
const date=x=>typeof x==='string'?x.slice(0,10):'—';
const pageSize=25;
const budgetKeys={insurance:'Insurance',truckNote:'Truck payment',tags:'Tags',other:'Other',fees:'Fees',maintenance:'Maintenance',repairs:'Repairs',meals:'Meals'};
const profileKeys={mpg:'Miles / gallon',driver:'Driver pay',driverMode:'Driver pay method',art:'Company %',dispatch:'Dispatch %',factoring:'Factoring %',target:'Target $/mile'};
export function workspaceData(records){
 const by=Object.fromEntries((records||[]).map(r=>[r.record_key,r.value]));
 const arr=k=>Array.isArray(by[k])?by[k].filter(x=>x&&typeof x==='object'):[];
 const trips=arr('sagi-trips').map(t=>{
  let final;try{final=TripCore.actual(t.actual)}catch{}
  const pay=final?final.pay:valid(t.pay)?t.pay:null,cost=final?final.cost:valid(t.cost)?t.cost:null;
  const status=final?'Completed':t.approved===true||(t.importedFromScan&&t.approved!==false&&valid(t.loadedMiles)&&t.loadedMiles>0)?'Approved':t.importedFromScan?'Needs details':'Estimate';
  return {...t,reportDate:TripCore.reportingDate(t)||'—',pay,cost,net:pay!==null&&cost!==null?pay-cost:null,status,final:!!final};
 }).sort((a,b)=>b.reportDate.localeCompare(a.reportDate));
 const fuel=arr('sagi-fuel').sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
 const expenses=arr('truckload-business-expenses').sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
 const budgets=arr('truckload-business-budgets').sort((a,b)=>String(b.from||'').localeCompare(String(a.from||'')));
 const incomplete=trips.filter(t=>t.pay===null||t.cost===null).length;
 const gross=trips.some(t=>t.pay===null)?null:sum(trips,'pay'),cost=incomplete?null:sum(trips,'cost');
 return {trips,fuel,expenses,budgets,profile:by['sagi-profile']||{},provider:by['sagi-provider'],gross,cost,net:gross===null||cost===null?null:gross-cost,incomplete,estimated:trips.filter(t=>!t.final).length,fuelTotal:sum(fuel,'total'),expenseTotal:sum(expenses,'amount')};
}
function rowButton(label,action){const button=el('button',label,action);button.className='secondary-action workspace-button';return button;}
function disable(button,on){button.dataset.workspaceDisabled=String(on);button.disabled=on;}
function table(columns,rows){
 const t=el('table');t.className='workspace-table';const head=el('thead'),h=el('tr');
 for(const c of columns){const th=el('th',c[0]);th.scope='col';if(c[2])th.className='number';h.append(th);}head.append(h);t.append(head);
 const body=el('tbody');for(const row of rows){const tr=el('tr');for(const c of columns){const cell=el('td');if(c[2])cell.className='number';const v=c[1](row);if(v instanceof Node)cell.append(v);else cell.textContent=val(v);tr.append(cell);}body.append(tr);}t.append(body);
 return group('workspace-table-wrap',t);
}
function metric(label,value,detail){return group('workspace-metric',el('span',label),el('strong',value),el('small',detail));}
function status(text){const s=el('span',text);s.className='workspace-status '+(text==='Completed'||text==='Posted'?'positive':'');return s;}
function detailRow(title,lines){const d=el('details');d.className='workspace-row-detail';d.append(el('summary',title),...lines.filter(([_,v])=>v!==null&&v!==undefined&&v!=='').map(([k,v])=>el('p',k+': '+val(v))));return d;}
function listSection(rows,columns,searchValues,placeholder,filters=[]){
 const section=el('section'),search=el('input');search.type='search';search.placeholder=placeholder;search.setAttribute('aria-label',placeholder);
 const filter=el('select');filter.setAttribute('aria-label','Filter records');for(const [v,t] of [['all','All records'],...filters]){const opt=el('option',t);opt.value=v;filter.append(opt);}
 const toolbar=group('workspace-toolbar',search,...(filters.length?[filter]:[])),list=el('div'),caption=el('p');caption.className='workspace-count';caption.setAttribute('role','status');
 let offset=0;
 const prev=rowButton('Previous',()=>{offset=Math.max(0,offset-pageSize);render();}),next=rowButton('Next',()=>{offset+=pageSize;render();});
 function render(){
  const q=search.value.trim().toLowerCase(),matched=rows.filter(r=>(filter.value==='all'||!filters.length||r.filterKey===filter.value)&&searchValues(r).join(' ').toLowerCase().includes(q));
  offset=Math.min(offset,Math.max(0,Math.floor((matched.length-1)/pageSize)*pageSize));const visible=matched.slice(offset,offset+pageSize);
  list.replaceChildren(visible.length?table(columns,visible):el('p','No matching records.'));
  caption.textContent=matched.length?(offset+1)+'–'+(offset+visible.length)+' of '+matched.length+' records':'0 records';
  disable(prev,!offset);disable(next,offset+pageSize>=matched.length);
 }
 search.oninput=filter.onchange=()=>{offset=0;render();};section.append(toolbar,list,group('workspace-pagination',caption,prev,next));render();return section;
}
export function customerWorkspace(customer,initial,{call,run,config}){
 const root=group('customer-workspace'),data=workspaceData(initial.records),panel=el('div');
 const updated=(initial.records||[]).map(r=>r.updated_at).filter(Boolean).sort().at(-1);
 const header=group('workspace-heading',el('div','Customer records'),el('small',updated?'Last record sync: '+new Date(updated).toLocaleString():'No synced records'));
 const metrics=group('workspace-metrics',metric('Gross load pay',money(data.gross),data.trips.length+' saved loads'),metric('Trip expenses',money(data.cost),data.incomplete?data.incomplete+' load(s) missing cost or pay':'Final or estimated costs'),metric('Trip earnings',money(data.net),data.incomplete?'Incomplete figures':data.estimated?'Includes estimates · before business costs':'Before business costs'),metric('Fuel & DEF purchases',money(data.fuelTotal),'Separate purchases · not deducted twice'),metric('Recorded expenses',money(data.expenseTotal),'Business and non-fuel receipt expenses'),...(initial.documentsAllowed===false?[]:[metric('Uploaded documents',String(initial.documentCount??0),'Synced files')]));
 root.append(header,metrics);
 const route=r=>[r.origin,r.destination].filter(Boolean).join(' → ')||'Route not entered';
 const tripRows=data.trips.map(r=>({...r,filterKey:r.status}));
 const fuelRows=data.fuel.map(r=>({...r,filterKey:r.product||'Diesel'}));
 const expRows=data.expenses.map(r=>({...r,filterKey:r.receiptId?'receipt':'manual'}));
 const tabs=[['Trips',tripRows.length,()=>listSection(tripRows,[['Date',r=>r.reportDate],['Route / reference',r=>detailRow(route(r),[['Load #',r.loadNumber],['Broker',r.broker],['Pickup',r.pickupAddress],['Delivery',r.deliveryAddress],['Notes',r.notes],['Loaded miles',r.loadedMiles],['Deadhead',r.deadhead]])],['Status',r=>status(r.status)],['Gross',r=>money(r.pay),true],['Cost',r=>money(r.cost),true],['Net',r=>money(r.net),true]],r=>[r.reportDate,r.origin,r.destination,r.loadNumber,r.broker,r.status,r.pickupAddress,r.deliveryAddress],'Search route, reference or broker',[['Completed','Completed'],['Approved','Approved'],['Estimate','Estimate'],['Needs details','Needs details']])],
 ['Fuel & DEF',fuelRows.length,()=>listSection(fuelRows,[['Date',r=>date(r.date)],['Station / provider',r=>detailRow(r.station||'Unknown station',[['Provider',r.provider],['Transaction',r.transactionId],['Linked trip',r.tripId],['Receipt',r.receiptId]])],['Product',r=>r.product||'Diesel'],['Gallons',r=>valid(r.gallons)?r.gallons.toFixed(2):'—',true],['Price / gal',r=>money(r.price),true],['Total',r=>money(r.total),true]],r=>[r.date,r.station,r.provider,r.product,r.transactionId],'Search station, provider or date',[['Diesel','Diesel'],['DEF','DEF']])],
 ['Expenses',expRows.length,()=>listSection(expRows,[['Date',r=>date(r.date)],['Category',r=>r.category],['Vendor',r=>r.vendor],['Source',r=>r.receiptId?'Receipt':'Manual'],['Treatment',r=>r.receiptOnly?'Recorded separately':'Business expense'],['Amount',r=>money(r.amount),true]],r=>[r.date,r.category,r.vendor,r.amount],'Search vendor, category or amount',[['receipt','Receipt'],['manual','Manual']])],
 ...(initial.documentsAllowed===false?[]:[['Documents',initial.documentCount??0,()=>documentsSection(customer,initial,{call,run,config})]]),
 ['Truck & budgets',null,()=>{const s=el('section');s.append(el('h4','Truck settings'),table([['Setting',x=>x[0]],['Value',x=>x[1]]],Object.entries(profileKeys).filter(([k])=>data.profile[k]!==undefined).map(([k,n])=>[n,data.profile[k]])),el('p','Fuel provider: '+val(data.provider)),el('h4','Recurring budgets'),listSection(data.budgets,[['Effective from',r=>r.from],['Monthly breakdown',r=>detailRow('View amounts',Object.entries(budgetKeys).map(([k,v])=>[v,money(r[k])]))],['Monthly total',r=>money(Object.keys(budgetKeys).reduce((n,k)=>n+(valid(r[k])?r[k]:0),0)),true]],r=>[r.from,...Object.keys(budgetKeys).map(k=>r[k])],'Search effective date or amount'));return s;}]];
 const nav=group('workspace-tabs');nav.setAttribute('aria-label','Customer record sections');const buttons=[];
 function open(i){buttons.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));panel.replaceChildren(tabs[i][2]());}
 tabs.forEach(([name,count],i)=>{const b=el('button',name+(count===null?'':' · '+count),()=>open(i));b.type='button';buttons.push(b);nav.append(b);});
 root.append(nav,panel);open(0);return root;
}
function documentsSection(customer,initial,{call,run,config}){
 let offset=initial.documentOffset||0,count=initial.documentCount||0,docs=initial.documents||[],query='',kind='all';
 const section=el('section'),form=el('form');form.className='workspace-toolbar';
 const search=el('input');search.type='search';search.maxLength=200;search.placeholder='Search document filename';search.setAttribute('aria-label','Search document filename');
 const filter=el('select');filter.setAttribute('aria-label','Document type');for(const [v,t] of [['all','All documents'],['receipt','Receipts'],['ratecon','Rate confirmations']]){const opt=el('option',t);opt.value=v;filter.append(opt);}
 const submit=el('button','Search');submit.type='submit';form.append(search,filter,submit);
 const list=el('div'),preview=group('workspace-preview'),caption=el('p');caption.className='workspace-count';caption.setAttribute('role','status');
 async function load(newOffset,newQuery=query,newKind=kind){
  const response=await call({action:'customer_documents',id:customer.id,documentOffset:newOffset,documentSearch:newQuery,documentKind:newKind});
  if(newOffset>0&&response.documentCount>0&&!(response.documents||[]).length)return load(Math.floor((response.documentCount-1)/pageSize)*pageSize,newQuery,newKind);
  offset=newOffset;query=newQuery;kind=newKind;docs=response.documents||[];count=response.documentCount||0;preview.replaceChildren();render();
 }
 form.onsubmit=e=>{e.preventDefault();run(()=>load(0,search.value.trim(),filter.value));};
 filter.onchange=()=>run(()=>load(0,search.value.trim(),filter.value));
 const prev=rowButton('Previous',()=>run(()=>load(Math.max(0,offset-pageSize)))),next=rowButton('Next',()=>run(()=>load(offset+pageSize)));
 function previewBtn(d){return rowButton('Preview',()=>run(async()=>{
  const result=await call({action:'customer_document',id:customer.id,documentId:d.id});
  const url=new URL(result.url);if(url.protocol!=='https:'||url.origin!==new URL(config.url).origin)throw Error('Could not verify the secure document link.');
  const title=el('h4',d.name||'Uploaded document'),close=rowButton('Close',()=>preview.replaceChildren()),link=el('a','Open original ↗');link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';link.referrerPolicy='no-referrer';
  preview.replaceChildren(group('workspace-preview-heading',title,close));
  if(['image/jpeg','image/png','image/webp'].includes(d.type)){const img=el('img');img.alt=d.name||'Document preview';img.referrerPolicy='no-referrer';img.src=url.href;preview.append(img);}
  else if(d.type==='application/pdf'){const frame=el('iframe');frame.title=d.name||'PDF preview';frame.setAttribute('sandbox','allow-same-origin');frame.referrerPolicy='no-referrer';frame.src=url.href;preview.append(frame);}
  preview.append(group('workspace-preview-heading',link,el('small','Secure link expires after 60 seconds. Select Preview again to refresh.')));preview.scrollIntoView({block:'nearest'});
 }));}
 function render(){
  list.replaceChildren(docs.length?table([['Document',r=>detailRow(r.name||'Uploaded document',[['Vendor',r.vendor],['Load #',r.loadNumber],['Status',r.state]])],['Type',r=>r.kind==='receipt'?'Receipt':'Rate confirmation'],['Uploaded',r=>date(r.created_at||r.updated_at)],['Size',r=>valid(r.size)?Math.max(1,Math.round(r.size/1024))+' KB':'—'],['',previewBtn]],docs):el('p','No matching documents.'));
  caption.textContent=count?(offset+1)+'–'+(offset+docs.length)+' of '+count+' documents':'0 documents';
  disable(prev,!offset);disable(next,offset+pageSize>=count);
 }
 section.append(form,list,group('workspace-pagination',caption,prev,next),preview);render();return section;
}
