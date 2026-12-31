from pathlib import Path
from playwright.sync_api import sync_playwright
import json, base64, time, mimetypes
from reportlab.pdfgen import canvas
root=Path(__file__).resolve().parent.parent/'dist'
out=Path('Truckload-Updated-App-Store'); [ (out / name).mkdir(parents=True, exist_ok=True) for name in ('iPhone-6.9-inch','iPad-13-inch','Subscription-Review') ]
pdf=Path(__file__).parent/'sample-rate.pdf'
c=canvas.Canvas(str(pdf))
for i,line in enumerate(['SAMPLE RATE CONFIRMATION - DEMO ONLY','Load #: DEMO-2048','Pickup:','100 Example Road','Columbus, OH 43215','Delivery:','250 Sample Avenue','Charlotte, NC 28202','Total carrier pay: $1,850.00','Loaded miles: 430','Trailer: Dry Van','Weight: 34,000','Fictional addresses and load details for demonstration only.']):
    c.drawString(72,750-i*21,line)
c.save()
uid='11111111-1111-4111-8111-111111111111'
user={'id':uid,'email':'driver@example.com','aud':'authenticated','role':'authenticated','email_confirmed_at':'2026-12-20T12:00:00Z','app_metadata':{},'user_metadata':{}}
def enc(x):return base64.urlsafe_b64encode((json.dumps(x) if not isinstance(x,str) else x).encode()).decode().rstrip('=')
now=int(time.time())
jwt='.'.join(map(enc,[{'alg':'HS256','typ':'JWT'},{'sub':uid,'role':'authenticated','exp':now+3600},'fixture']))
session={'access_token':jwt,'refresh_token':'fixture-not-real','expires_in':3600,'expires_at':now+3600,'token_type':'bearer','user':user}
def make_trip(n,origin,destination,pay,miles,deadhead,date=None):
    cost=(miles+deadhead)/6.5*3.5+71
    t=dict(id=f'demo-{n}',origin=origin,destination=destination,loadNumber=f'DEMO-{n}',pay=pay,miles=miles+deadhead,loadedMiles=miles,deadhead=deadhead,days=2,price=3.5,tolls=35,scale=14,parking=10,defCost=12,defGallons=0,reefer=0,lumper=0,lumperPayer='none',lumperDeduct=False,lumperPending=False,driver=0,deductions=0,cost=cost,net=pay-cost,version=2,target=1.5,rateconId=None)
    if date:t['actual']=dict(completedAt=date,pay=pay,fuel=round((miles+deadhead)/6.5*3.5,2),fuelGallons=round((miles+deadhead)/6.5,2),defGallons=3,defCost=12,tolls=35,scale=14,reefer=0,parking=10,other=85,lumper=0,lumperPayer='none',lumperDeduct=False)
    return t
trips=[make_trip(2048,'Columbus, OH','Charlotte, NC',1850,430,35),make_trip(2047,'Atlanta, GA','Orlando, FL',1950,450,30,'2026-12-27'),make_trip(2046,'Dallas, TX','Memphis, TN',2200,490,25,'2026-12-26'),make_trip(2045,'Nashville, TN','St. Louis, MO',1360,310,20,'2026-12-24')]
fuel=[dict(id='fuel1',date='2026-12-27',product='Diesel',station='Example Travel Stop · Columbus',gallons=85,total=297.5,price=3.5,provider='Manual',tripId=''),dict(id='fuel2',date='2026-12-26',product='Diesel',station='Sample Travel Center · Atlanta',gallons=70,total=242.9,price=3.47,provider='Manual',tripId=''),dict(id='fuel3',date='2026-12-24',product='DEF',station='Example Travel Stop · Memphis',gallons=7,total=28,price=4,provider='Manual',tripId='')]
init="""({session,active,eligible,trips,fuel})=>{
const storage=new Map([['truckload-native-auth-v1',JSON.stringify(session)]]);
const prefix='truckload-paid-v1:Production:'+session.user.id+':';
if(active){localStorage.setItem(prefix+'sagi-trips',JSON.stringify(trips));localStorage.setItem(prefix+'sagi-fuel',JSON.stringify(fuel));}
localStorage.setItem('truckload-appearance-v1','light');
window.Capacitor={getPlatform:()=> 'ios',Plugins:{TruckloadNative:{
capabilities:async()=>({appleSignIn:true,subscriptions:true,subscriptionSandboxOnly:false,haptics:true}),
environment:async()=>({environment:'Production'}),
sessionGet:async({key})=>({value:storage.get(key)||null}),sessionSet:async({key,value})=>{storage.set(key,value);},sessionRemove:async({key})=>{storage.delete(key);},
restore:async()=>({transactions:[],otherAccount:false}),products:async()=>({products:[
{id:'online.truelavender.truckload.monthly',period:'month',price:'$4.99',offerConfigured:true,trial:eligible},
{id:'online.truelavender.truckload.annual',period:'year',price:'$49.99',offerConfigured:false,trial:false}]}),
haptic:async()=>({}),manage:async()=>({}),purchase:async()=>{throw Error('Fixture; purchases disabled');}
}}};
}"""
def open_page(browser,w,h,scale,active=True,eligible=True):
    p=browser.new_page(viewport={'width':w,'height':h},device_scale_factor=scale,is_mobile=w<700,has_touch=True,color_scheme='light',reduced_motion='reduce')
    p.set_default_timeout(12000)
    p.on('pageerror',lambda e:print('PAGEERROR',str(e),flush=True))
    p.add_init_script('('+init+')('+json.dumps(dict(session=session,active=active,eligible=eligible,trips=trips,fuel=fuel))+')')
    def route(r):
        from urllib.parse import urlsplit
        u=urlsplit(r.request.url); path=u.path
        headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}
        if u.hostname=='truckload-review.test':
            if path=='/cloud-config.js':return r.fulfill(content_type='application/javascript',body="window.TRUCKLOAD_CLOUD={enabled:true,url:'https://fixture.supabase.co',publishableKey:'sb_publishable_fixture',billingMode:'Production'}")
            file=root/(path.lstrip('/') or 'index.html')
            if not file.is_file():return r.abort()
            return r.fulfill(path=str(file),content_type={'.mjs':'application/javascript','.js':'application/javascript','.css':'text/css','.html':'text/html','.ttf':'font/ttf'}.get(file.suffix,mimetypes.guess_type(str(file))[0] or 'application/octet-stream'))
        if u.hostname=='fixture.supabase.co':
            if r.request.method=='OPTIONS':return r.fulfill(status=204,headers=headers)
            if path=='/auth/v1/user': body=user
            elif path=='/auth/v1/token':body=session
            elif path=='/functions/v1/verify-apple-subscription':
                ms=int(time.time()*1000);body=dict(ready=True,accountId=uid,active=active,environment='Production',verification=dict(accountId=uid,status='subscribed' if active else 'inactive',expiresAtMs=ms+86400000 if active else ms-1000,validUntilMs=ms+240000))
            elif path=='/functions/v1/app-inbox':body={'rows':[]}
            elif path=='/rest/v1/driver_profiles':body={'status':'active','contact_details_completed':True,'first_name':'Demo','last_name':'Driver','display_name':'Demo Driver'}
            elif path=='/rest/v1/paid_workspace_records':body=None
            else:body=[]
            return r.fulfill(content_type='application/json',body=json.dumps(body),headers=headers)
        return r.abort()
    p.route('**/*',route)
    p.goto('https://truckload-review.test/')
    p.wait_for_function("typeof tab==='function' && typeof renderRatecons==='function' && window.TruckloadAccess.get().accountId!==null")
    print('ready',w,active,p.evaluate('window.TruckloadAccess.access()'),flush=True)
    return p
def shot(p,folder,name,selector=None,offset=12):
    p.evaluate("document.activeElement?.blur()")
    if selector:p.evaluate("([sel,offset])=>{let e=document.querySelector(sel);window.scrollTo(0,e.getBoundingClientRect().top+scrollY-offset)}",[selector,offset])
    else:p.evaluate('window.scrollTo(0,0)')
    p.wait_for_timeout(180)
    p.screenshot(path=str(folder/(name+'.png')),animations='disabled')
    print('captured',folder.name,name,flush=True)
with sync_playwright() as pw:
    b=pw.chromium.launch(headless=True,args=['--no-sandbox'])
    for w,h,s,device in [(440,956,3,'iPhone-6.9-inch'),(1032,1376,2,'iPad-13-inch')]:
        folder=out/device
        p=open_page(b,w,h,s)
        assert p.evaluate("window.TruckloadAccess.permitted('canEditRecords')")
        # scan a real text PDF locally; don't simulate extraction
        p.locator('#uploadPanel>summary').click()
        p.locator('#rateconFile').set_input_files(str(pdf))
        p.wait_for_function("!window.truckloadReading && !document.querySelector('#rateconReview').hidden",timeout=30000)
        print('SCAN',p.locator('#extractionNote').inner_text(),p.locator('#pickupAddress').input_value(),p.locator('#deliveryAddress').input_value(),flush=True)
        assert p.locator('#pickupAddress').input_value() and p.locator('#deliveryAddress').input_value()
        p.evaluate("document.querySelector('#rateconText').parentElement.open=true")
        shot(p,folder,'02-scan-rate-confirmation','#rateconReview')
        shot(p,folder,'03-pickup-delivery-addresses','#tripForm .calculator-card')
        p.evaluate("document.querySelector('#uploadPanel').open=false")
        p.evaluate("""()=>{let vals={origin:'Columbus, OH',destination:'Charlotte, NC',pay:1850,miles:430,deadhead:35,days:2,price:3.5,defCost:12,tolls:35,scale:14,parking:10,target:1.5,lumperPayer:'none',lumper:0};for(let [k,v] of Object.entries(vals))document.getElementById(k).value=v;calculate();}""")
        shot(p,folder,'01-estimated-profit','#result')
        p.evaluate("document.querySelector('#tripExpenses').open=true")
        shot(p,folder,'04-trip-expenses','#tripExpenses')
        p.evaluate("tab('saved')")
        shot(p,folder,'05-saved-trips')
        p.evaluate("tab('dashboard');document.querySelector('#weekDate').value='2026-12-21';document.querySelector('#endDate').value='2026-12-27';renderDashboard()")
        shot(p,folder,'06-weekly-earnings')
        p.evaluate("tab('connections');document.documentElement.dataset.theme='dark'")
        shot(p,folder,'07-fuel-and-def','#fuelTotals',80)
        p.close()
        p=open_page(b,w,h,s,False,True)
        p.evaluate("tab('account')")
        p.locator('#nativePlans button').first.wait_for(state='visible')
        assert p.locator('#nativePlans button').count()==2
        print('PLANS',p.locator('#nativeSubscription').inner_text(),flush=True)
        shot(p,folder,'08-subscription-plans','#nativeSubscription',24)
        if w==440:shot(p,out/'Subscription-Review','Monthly-4.99-one-month-trial','#nativeSubscription',24)
        p.close()
    p=open_page(b,440,956,3,False,False);p.evaluate("tab('account')")
    p.locator('#nativePlans button').first.wait_for(state='visible')
    shot(p,out/'Subscription-Review','Annual-49.99','#nativeSubscription',24)
    p.close(); b.close()
