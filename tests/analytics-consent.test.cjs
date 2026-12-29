const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const code=fs.readFileSync('dist/analytics-consent.js','utf8');
function storage(initial={}){const s=new Map(Object.entries(initial));return{getItem:k=>s.get(k)??null,setItem:(k,v)=>s.set(k,v),removeItem:k=>s.delete(k)}}
function setup({saved={},native=false,localStorage=storage(saved),sessionStorage=storage()}={}){
 const nodes=new Map(),events={},calls=[],tags=[];let reloads=0;
 const node=id=>{if(!nodes.has(id))nodes.set(id,{hidden:false,textContent:'',listeners:{},attrs:{},addEventListener(n,f){this.listeners[n]=f},setAttribute(n,v){this.attrs[n]=v},scrollIntoView(){}});return nodes.get(id)};
 const window={Capacitor:{isNativePlatform:()=>native},TRUCKLOAD_CLOUD:{enabled:true,url:'https://example.test',publishableKey:'public'},addEventListener(n,f){events[n]=f}};
 const document={getElementById:node,addEventListener(n,f){events[n]=f},head:{appendChild:n=>tags.push(n)},createElement:()=>({})};
 const context={window,document,localStorage,sessionStorage,crypto,location:{protocol:'https:',reload(){reloads++}},fetch:(url,req)=>{calls.push(JSON.parse(req.body));return Promise.resolve({})},Date,encodeURIComponent};
 vm.runInNewContext(code,context);events.DOMContentLoaded();
 return {node,ready:()=>events['truckload:workspace-ready'](),click:id=>node(id).listeners.click(),calls,tags,localStorage,sessionStorage,reloads:()=>reloads};
}
test('first authorized website visit prompts once, never tracks before affirmative choice',()=>{
 const a=setup();assert(a.node('analyticsPrompt').hidden);a.ready();assert(!a.node('analyticsPrompt').hidden);assert.equal(a.calls.length,0);assert.equal(a.tags.length,0);
 a.click('analyticsPromptDecline');assert(a.node('analyticsPrompt').hidden);assert.equal(a.calls.length,0);assert.match(a.node('analyticsStatus').textContent,/off/);
 const b=setup({localStorage:a.localStorage});b.ready();assert(b.node('analyticsPrompt').hidden);assert.equal(b.calls.length,0);
});
test('consenting browser counts visits automatically after sign-in, and revocation stops future tracking',()=>{
 const a=setup();a.ready();a.click('analyticsPromptAllow');assert(a.node('analyticsPrompt').hidden);assert.equal(a.calls.length,1);assert.equal(a.tags.length,1);assert.match(a.node('analyticsStatus').textContent,/on/);
 const b=setup({localStorage:a.localStorage,sessionStorage:a.sessionStorage});assert.equal(b.calls.length,0);b.ready();assert.equal(b.calls.length,1);assert.equal(b.calls[0].session_id,a.calls[0].session_id);assert(b.node('analyticsPrompt').hidden);
 b.click('analyticsDecline');assert.equal(b.reloads(),1);assert.equal(b.localStorage.getItem('truckload-analytics-visitor'),null);
 const c=setup({localStorage:b.localStorage});c.ready();assert.equal(c.calls.length,0);assert(c.node('analyticsPrompt').hidden);
});
test('native never prompts or tracks even when website consent is present',()=>{
 const a=setup({saved:{'truckload-analytics-consent-v1':'granted'},native:true});a.ready();assert(a.node('analyticsPrompt').hidden);assert(a.node('analyticsAllow').hidden);assert.equal(a.calls.length,0);assert.equal(a.tags.length,0);
});
test('signed-out analytics preference opens without dashboard code',()=>{const a=setup();a.click('analyticsPreferences');assert.equal(a.node('accountPrivacy').open,true);assert.equal(a.calls.length,0)});
