from pathlib import Path
from playwright.sync_api import sync_playwright
import json, base64, time, mimetypes
from reportlab.pdfgen import canvas
root=Path(__file__).resolve().parent.parent/'dist'
out=Path('Truckload-Latest-UI-Raw'); [ (out / name).mkdir(parents=True, exist_ok=True) for name in ('iPhone-6.9-inch','iPad-13-inch') ]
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
const prefix='truckload-account:'+session.user.id+':';

localStorage.setItem('truckload-appearance-v1','light');
window.Capacitor={getPlatform:()=> 'ios',Plugins:{TruckloadNative:{
capabilities:async()=>({appleSignIn:true,subscriptions:true,subscriptionSandboxOnly:true,haptics:true}),
environment:async()=>({environment:'Sandbox'}),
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
            if path=='/cloud-config.js':return r.fulfill(content_type='application/javascript',body="window.TRUCKLOAD_CLOUD={enabled:true,url:'https://fixture.supabase.co',publishableKey:'sb_publishable_fixture',providerAvailability:{apple:true,google:true}}")
            file=root/(path.lstrip('/') or 'index.html')
            if not file.is_file():return r.abort()
            return r.fulfill(path=str(file),content_type={'.mjs':'application/javascript','.js':'application/javascript','.css':'text/css','.html':'text/html','.ttf':'font/ttf'}.get(file.suffix,mimetypes.guess_type(str(file))[0] or 'application/octet-stream'))
        if u.hostname=='fixture.supabase.co':
            if r.request.method=='OPTIONS':return r.fulfill(status=204,headers=headers)
            if path=='/auth/v1/user': body=user
            elif path=='/auth/v1/token':body=session
            elif path=='/auth/v1/settings':body={'external':{'apple':True,'google':True}}
            elif path=='/functions/v1/verify-apple-subscription':
                ms=int(time.time()*1000);body=dict(ready=True,accountId=uid,active=active,environment='Sandbox',verification=dict(accountId=uid,status='subscribed' if active else 'inactive',expiresAtMs=ms+86400000 if active else ms-1000,validUntilMs=ms+240000))
            elif path=='/functions/v1/app-inbox':body={'rows':[]}
            elif path=='/rest/v1/driver_profiles':body={'status':'active','contact_details_completed':True,'first_name':'Demo','last_name':'Driver','display_name':'Demo Driver'}
            elif path=='/rest/v1/driver_sync_records':
                if r.request.method=='GET':body=[dict(record_key='sagi-trips',value=trips,revision=1),dict(record_key='sagi-fuel',value=fuel,revision=1),dict(record_key='sagi-profile',value={'mpg':6.5,'target':1.5},revision=1)]
                else:body=r.request.post_data_json
            elif path=='/rest/v1/driver_backups':body=None
            elif path=='/rest/v1/driver_documents':
                if r.request.method=='GET':body=None if 'id=eq.' in u.query else []
                else:body={}
            elif path.startswith('/storage/v1/object/'):body={'Key':'fixture'}
            else:body=[]
            return r.fulfill(content_type='application/json',body=json.dumps(body),headers=headers)
        return r.abort()
    p.route('**/*',route)
    p.goto('https://truckload-review.test/')
    p.wait_for_function("window.TruckloadWorkspace?.booted && typeof renderRatecons==='function'",timeout=45000)
    if p.locator('#analyticsPromptDecline').is_visible():p.locator('#analyticsPromptDecline').click()
    print('ready',w,active,p.locator('#workspaceStatus').inner_text(),flush=True)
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
        p.on('dialog',lambda d:d.accept())
        p.evaluate("tab('dashboard');document.querySelector('#weekDate').value='2026-12-21';document.querySelector('#endDate').value='2026-12-27';renderDashboard()")
        shot(p,folder,'01-dashboard')
        p.evaluate("tab('plan')")
        p.locator('#uploadPanel>summary').click()
        shot(p,folder,'02-rate-confirmation-scanner')
        p.locator('#rateconFile').set_input_files(str(pdf))
        try:
            p.wait_for_function("!window.truckloadReading && !document.querySelector('#rateconReview').hidden",timeout=35000)
            print('SCAN',p.locator('#extractionNote').inner_text(),p.locator('#pickupAddress').input_value(),p.locator('#deliveryAddress').input_value(),flush=True)
            if p.locator('#pickupAddress').input_value() and p.locator('#deliveryAddress').input_value():
                p.evaluate("document.querySelector('#routeAddresses').open=true")
                shot(p,folder,'03-pickup-delivery-addresses','#tripForm .calculator-card')
            else:raise RuntimeError('Addresses not extracted')
        except Exception as e:
            print('Scan fixture unavailable',str(e),flush=True)
        p.evaluate("""()=>{document.querySelector('#uploadPanel').open=false;document.querySelector('#routeAddresses').open=true;let vals={origin:'Columbus, OH',destination:'Charlotte, NC',pickupAddress:'100 Example Road, Columbus, OH 43215',deliveryAddress:'250 Sample Avenue, Charlotte, NC 28202',pay:1850,miles:430,deadhead:35,days:2,price:3.5,defCost:12,tolls:35,scale:14,parking:10,target:1.5,lumperPayer:'none',lumper:0};for(let [k,v] of Object.entries(vals))document.getElementById(k).value=v;calculate();}""")
        if not (folder/'03-pickup-delivery-addresses.png').exists():shot(p,folder,'03-pickup-delivery-addresses','#tripForm .calculator-card')
        shot(p,folder,'04-estimated-profit','#result')
        p.evaluate("document.querySelector('#tripExpenses').open=true")
        shot(p,folder,'05-trip-expenses','#tripExpenses')
        p.evaluate("tab('saved')")
        shot(p,folder,'06-trips')
        p.evaluate("tab('connections');document.querySelector('#receiptUploadPanel').open=true")
        shot(p,folder,'07-receipt-scanner','#receiptScanner')
        p.evaluate("document.documentElement.dataset.theme='dark';document.querySelector('#receiptUploadPanel').open=false")
        shot(p,folder,'08-fuel-and-def','#fuelTotals',80)
        p.evaluate("document.documentElement.dataset.theme='light';tab('account')")
        shot(p,folder,'09-account')
        p.close()
    b.close()
