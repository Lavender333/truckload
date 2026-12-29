/* Read basic Excel workbooks locally. Never execute formulas, macros or external links. */
const MAX_XML=12*1024*1024,MAX_ROWS=5031,MAX_COLUMNS=256;
const decoder=new TextDecoder();
const all=(node,name)=>Array.from(node.getElementsByTagNameNS('*',name));
function xml(bytes,Parser){
 const text=decoder.decode(bytes);
 if(/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('Unsupported workbook XML.');
 const doc=new Parser().parseFromString(text,'application/xml');
 if(all(doc,'parsererror').length)throw Error('Invalid workbook XML.');
 return doc;
}
function zipIndex(bytes){
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);let end=-1;
 for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--){if(d.getUint32(i,true)===0x06054b50&&i+22+d.getUint16(i+20,true)===bytes.length){end=i;break;}}
 if(end<0)throw Error('Choose a valid .xlsx workbook.');
 const count=d.getUint16(end+10,true),offset=d.getUint32(end+16,true),length=d.getUint32(end+12,true);
 if(d.getUint16(end+4,true)||d.getUint16(end+6,true)||count>1000||offset+length>end)throw Error('Unsupported workbook archive.');
 const entries=new Map();let p=offset;
 for(let i=0;i<count;i++){
  if(p+46>end||d.getUint32(p,true)!==0x02014b50)throw Error('Invalid workbook archive.');
  const flags=d.getUint16(p+8,true),method=d.getUint16(p+10,true),size=d.getUint32(p+20,true),rawSize=d.getUint32(p+24,true),n=d.getUint16(p+28,true),extra=d.getUint16(p+30,true),comment=d.getUint16(p+32,true),local=d.getUint32(p+42,true);
  if(p+46+n+extra+comment>end)throw Error('Invalid workbook archive.');
  const name=decoder.decode(bytes.subarray(p+46,p+46+n));
  if(entries.has(name))throw Error('Duplicate workbook entry.');
  entries.set(name,{flags,method,size,rawSize,local});p+=46+n+extra+comment;
 }
 return {entries,d};
}
async function unzip(bytes,index,name){
 const entry=index.entries.get(name);if(!entry)return null;
 const {flags,method,size,rawSize,local}=entry,{d}=index;
 if(flags&1||rawSize>MAX_XML||local+30>bytes.length||d.getUint32(local,true)!==0x04034b50)throw Error('Encrypted or oversized workbook sheet.');
 const start=local+30+d.getUint16(local+26,true)+d.getUint16(local+28,true);
 if(start+size>bytes.length)throw Error('Invalid workbook entry.');
 const compressed=bytes.subarray(start,start+size);
 if(method===0){if(size!==rawSize)throw Error('Invalid workbook entry.');return compressed;}
 if(method!==8||typeof DecompressionStream!=='function')throw Error('This browser cannot read compressed Excel files. Save as CSV and upload again.');
 let stream;try{stream=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw'));}catch{throw Error('This browser cannot read compressed Excel files. Save as CSV and upload again.');}
 const reader=stream.getReader(),parts=[];let total=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>rawSize||total>MAX_XML){await reader.cancel();throw Error('Workbook expands beyond the allowed size.');}parts.push(value);}}finally{reader.releaseLock();}
 if(total!==rawSize)throw Error('Invalid workbook entry length.');
 const out=new Uint8Array(total);let offset=0;for(const part of parts){out.set(part,offset);offset+=part.length;}return out;
}
function columnIndex(ref){const m=/^([A-Z]+)\d+$/.exec(ref||'');if(!m)return -1;let n=0;for(const c of m[1])n=n*26+c.charCodeAt(0)-64;return n-1;}
function readRows(doc,strings){
 const rows=[];for(const row of all(doc,'row')){
  if(rows.length>=MAX_ROWS)throw Error('Import up to 5,000 transactions at a time.');
  const values=[];for(const cell of all(row,'c')){
   const col=columnIndex(cell.getAttribute('r'));if(col<0||col>=MAX_COLUMNS)continue;
   const type=cell.getAttribute('t'),raw=all(cell,'v')[0]?.textContent??'';
   if(type==='s'){const i=Number(raw);if(!Number.isInteger(i)||i<0||i>=strings.length)throw Error('Invalid workbook string.');values[col]=strings[i];}
   else if(type==='inlineStr')values[col]=all(cell,'t').map(t=>t.textContent).join('');
   else if(type==='e'||type==='b')values[col]='';
   else values[col]=raw;
  }
  if(values.some(v=>v!==''&&v!=null))rows.push(Array.from(values,v=>v??''));
 }
 return rows;
}
function excelDate(value,uses1904){
 if(!/^\d+(?:\.\d+)?$/.test(value))return value;
 const serial=Math.floor(Number(value));
 if(serial<1||serial>2958465||(!uses1904&&serial===60))return value;
 const epoch=Date.UTC(uses1904?1904:1899,uses1904?0:11,uses1904?1:31),corrected=serial-(!uses1904&&serial>60?1:0);
 const date=new Date(epoch+corrected*86400000).toISOString().slice(0,10);
 return /^\d{4}-\d{2}-\d{2}$/.test(date)?date:value;
}
export async function readFuelWorkbook(buffer,core,Parser=globalThis.DOMParser){
 if(!Parser)throw Error('Excel files are unavailable in this browser. Use CSV.');
 const bytes=new Uint8Array(buffer),index=zipIndex(bytes),workbook=await unzip(bytes,index,'xl/workbook.xml');
 if(!workbook)throw Error('Choose a valid .xlsx workbook.');
 const book=xml(workbook,Parser),uses1904=['1','true'].includes(all(book,'workbookPr')[0]?.getAttribute('date1904'));
 const ss=await unzip(bytes,index,'xl/sharedStrings.xml');
 const strings=ss?all(xml(ss,Parser),'si').map(si=>all(si,'t').map(t=>t.textContent).join('')):[];
 const sheets=[...index.entries.keys()].filter(name=>/^xl\/worksheets\/sheet\d+\.xml$/.test(name)).sort();
 if(!sheets.length||sheets.length>30)throw Error('Choose a workbook with one diesel transaction sheet.');
 const candidates=[];let firstError;
 for(const name of sheets){
  try{const parsed=core.parseRows(readRows(xml(await unzip(bytes,index,name),Parser),strings));const map=core.detectColumns(parsed.header).map;
   // Spreadsheet dates may be stored as serial numbers; only convert the detected date column.
   for(const row of parsed.rows){while(row.length<parsed.header.length)row.push('');if(row[map.date])row[map.date]=excelDate(row[map.date],uses1904);}
   candidates.push(parsed);
  }catch(e){firstError??=e;}
 }
 if(candidates.length!==1)throw Error(candidates.length?'Multiple transaction sheets found. Upload one detailed transaction sheet to avoid double counting.':firstError?.message||'No diesel transactions found.');
 return candidates[0];
}
