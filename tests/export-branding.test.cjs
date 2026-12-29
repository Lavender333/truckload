const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('all existing CSV exports and the blank template use Truck Load naming',()=>{
 const html=fs.readFileSync('dist/index.html','utf8'), js=fs.readFileSync('dist/connections.js','utf8');
 assert.match(html,/id="blankFuelTemplate"/);
 assert.match(js,/downloadCSV\('Truck Load - Blank Fuel Spreadsheet\.csv'/);
 assert.doesNotMatch(html,/lavender333|github\.io|href="fuel-statement-template\.csv"/i);
 assert.doesNotMatch(html,/registeredDriverCount|public-stats\.js/);
 assert.match(js,/downloadCSV\('Truck Load - Fuel Purchases\.csv'/);
 assert.match(js,/downloadCSV\('Truck Load - Saved Trips\.csv'/);
 assert.match(js,/downloadCSV\('Truck Load - Earnings - '\+w\.start\+' to '\+w\.end\+'\.csv'/);
 assert.equal([...js.matchAll(/downloadCSV\('/g)].length,4);
});
test('retired public stats endpoint never returns a count and disables caching',async()=>{
 let handler;
 const source=fs.readFileSync('supabase/functions/public-stats/index.ts','utf8').replace('req: Request','req');
 vm.runInNewContext(source,{Deno:{serve:fn=>{handler=fn}},Response});
 for(const method of ['GET','POST','OPTIONS']){
  const response=handler({method});
  assert.equal(response.status,method==='OPTIONS'?204:410);
  assert.equal(response.headers.get('Cache-Control'),'no-store');
  if(method!=='OPTIONS') assert.deepEqual(await response.json(),{error:'Registration statistics are administrator-only'});
 }
});

