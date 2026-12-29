const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const css=fs.readFileSync('dist/style.css','utf8');
function luminance(hex){
 return [0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)/255)
  .map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4)
  .reduce((sum,c,i)=>sum+c*[.2126,.7152,.0722][i],0);
}
function ratio(a,b){const [lo,hi]=[luminance(a),luminance(b)].sort((a,b)=>a-b);return (hi+.05)/(lo+.05)}
test('Truckload key text and outcome status colors meet AA contrast targets',()=>{
 const pairs=[
  ['main text','17232e','ffffff'],['primary button','17232e','ffbd45'],
  ['helper text','52616d','f2f4f6'],['placeholder','63717d','fbfcfe'],
  ['navigation','dfe7ee','17232e'],['profit','18553a','d9f4e5'],
  ['loss','8d271d','fce5e2'],['pending','674200','fff0d2'],
  ['estimate/break-even','354858','e5ebf0'],['result warning','533607','fff0d2'],
  ['profit amount','a9f2c9','213547'],['loss amount','ffc2bc','213547'],
  ['result helper','c3d1dd','213547'],['result eyebrow','e1bf80','213547']
 ];
 for(const [label,fg,bg] of pairs){
  assert.ok(css.includes('#'+fg),label+' foreground must exist');
  assert.ok(css.includes('#'+bg)||bg==='ffffff',label+' background must exist');
  assert.ok(ratio(fg,bg)>=4.5,label+' requires 4.5:1');
 }
});
test('field outline contrasts with interior and surrounding backgrounds',()=>{
 const border=css.match(/--control-border:#([0-9a-f]{6})/)?.[1];
 assert.ok(border);
 for(const bg of ['fbfcfe','f2f4f6','ffffff'])assert.ok(ratio(border,bg)>=3);
 assert.match(css,/border:1px solid var\(--control-border\)/);
 assert.match(css,/\.text-button\{min-height:44px\}/);
});
test('modern navigation retains readable text, meaningful icons, and the same destinations',()=>{
 const html=fs.readFileSync('dist/index.html','utf8');
 for(const [id,icon,label] of [['plan','calculate','Calculate'],['saved','trips','Trips'],['dashboard','earnings','Dashboard'],['connections','fuel','Fuel'],['account','account','Account']]){
  assert.match(html,new RegExp('data-tab="'+id+'"[^>]*><span aria-hidden="true" class="nav-icon nav-'+icon+'"></span>'));
  assert.ok(html.includes('<span class="mobile-label">'+label+'</span>'));
 }
 assert.doesNotMatch(html,/id="moreNavigation"|id="extraNavigation"/);
 assert.match(html,/data-go="settings"/);assert.match(fs.readFileSync('dist/connections.js','utf8'),/data-go="business"/);
 assert.match(css,/grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/);
 assert.match(css,/nav>button\{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;font-size:\.8125rem;min-height:60px/);
 assert.ok(ratio('52616d','ffffff')>=4.5,'inactive bottom navigation');
 assert.ok(ratio('17232e','fff0d2')>=4.5,'active bottom navigation');
 assert.ok(ratio('c3d1dd','2e4355')>=4.5,'metric card helper text');
 assert.ok(ratio('ffffff','2e4355')>=4.5,'metric card heading');
 assert.ok(ratio('17232e','ffbd45')>=4.5,'brand icon');
 for(const [fg,bg] of [['edf3f8','1c2934'],['c1ced9','1c2934'],['b2c2cf','14212c'],['ffcb67','4a3820'],['fff0d2','3d3020']])assert.ok(ratio(fg,bg)>=4.5,'dark appearance text contrast');
 assert.ok(ratio('8295a4','14212c')>=3,'dark field border contrast');
});

