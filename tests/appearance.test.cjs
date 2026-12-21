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
  choose:v=>{select.value=v;selectChange()},system:v=>{media.matches=v;systemChange()}};
}
test('appearance follows system, supports explicit selection, and persists choice',()=>{
 const p=setup(null,true);assert.equal(p.theme(),'dark');assert.equal(p.choice(),'system');
 p.choose('light');assert.equal(p.theme(),'light');assert.equal(p.stored(),'light');
 p.system(false);p.system(true);assert.equal(p.theme(),'light');
 p.choose('system');assert.equal(p.theme(),'dark');p.system(false);assert.equal(p.theme(),'light');
 assert.equal(setup('dark',false).theme(),'dark');
});
test('appearance continues working if storage is unavailable or invalid',()=>{
 const p=setup('bad',false,true);assert.equal(p.theme(),'light');p.choose('dark');assert.equal(p.theme(),'dark');
 assert.equal(setup('invalid',true).choice(),'system');
});
