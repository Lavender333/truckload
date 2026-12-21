const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
test('five-tab navigation highlights current pages and related secondary screens',()=>{
 const buttons=['plan','saved','dashboard','connections','account'].map(tab=>{
  const attrs={},classes=new Set();
  return {dataset:{tab},attrs,classes,classList:{toggle:(v,on)=>on?classes.add(v):classes.delete(v)},setAttribute:(k,v)=>attrs[k]=v,removeAttribute:k=>delete attrs[k]};
 });
 const window={},document={querySelectorAll:()=>buttons,querySelector:()=>({id:'plan'})};
 vm.runInNewContext(fs.readFileSync('dist/navigation.js','utf8'),{window,document});
 assert.equal(buttons[0].attrs['aria-current'],'page');
 for(const [screen,parent] of [['plan','plan'],['saved','saved'],['dashboard','dashboard'],['connections','connections'],['account','account'],['business','dashboard'],['settings','account']]){
  window.updateNavigation(screen);
  assert.equal(buttons.filter(b=>b.classes.has('active')).length,1);
  const active=buttons.find(b=>b.classes.has('active'));
  assert.equal(active.dataset.tab,parent);
  assert.equal(active.attrs['aria-current'],screen===parent?'page':'location');
  for(const b of buttons.filter(b=>b!==active))assert.equal(b.attrs['aria-current'],undefined);
 }
});
