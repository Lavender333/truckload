const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync('dist/appearance.js','utf8');
function setup(initial=null,systemDark=false,storageFails=false){
 let stored=initial,ready,systemChange,selectChange;
 const media={matches:systemDark,addEventListener:(_,cb)=>systemChange=cb};
 const select={value:'',addEventListener:(_,cb)=>selectChange=cb};
 const doc={documentElement:{dataset:{}},getElementById:()=>select,addEventListener:(_,cb)=>ready=cb};
 const store={getItem:()=>{if(storageFails)throw Error();return stored},setItem:(_,v)=>{if(storageFails)throw Error();stored=v}};
 vm.runInNewContext(source,{window:{matchMedia:()=>media},document:doc,localStorage:store});
 ready();
 return {theme:()=>doc.documentElement.dataset.theme,choice:()=>select.value,stored:()=>stored,
  choose:v=>{select.value=v;selectChange()},system:v=>{media.matches=v;systemChange?.()}};
}
test('appearance offers only Light and Dark, defaults to Light, and persists choice',()=>{
 const p=setup(null,true);assert.equal(p.theme(),'light');assert.equal(p.choice(),'light');
 p.choose('dark');assert.equal(p.theme(),'dark');assert.equal(p.stored(),'dark');
 p.system(false);p.system(true);assert.equal(p.theme(),'dark');
 p.choose('system');assert.equal(p.theme(),'dark');assert.equal(p.choice(),'dark');
 p.choose('light');assert.equal(p.theme(),'light');assert.equal(p.stored(),'light');
 assert.equal(setup('dark',false).theme(),'dark');
 const html=fs.readFileSync('dist/index.html','utf8');
 assert.match(html,/<select id="appearanceChoice"><option value="light">Light<\/option><option value="dark">Dark<\/option><\/select>/);
});
test('old System choice is converted once to its current appearance',()=>{
 for(const systemDark of [false,true]){
  const p=setup('system',systemDark),expected=systemDark?'dark':'light';
  assert.equal(p.choice(),expected);assert.equal(p.theme(),expected);assert.equal(p.stored(),expected);
  p.system(!systemDark);assert.equal(p.theme(),expected);
 }
});
test('appearance continues working if storage is unavailable or invalid',()=>{
 const p=setup('bad',false,true);assert.equal(p.theme(),'light');p.choose('dark');assert.equal(p.theme(),'dark');
 assert.equal(setup('invalid',true).choice(),'light');
});
