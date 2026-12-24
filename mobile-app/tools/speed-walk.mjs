// How long the app is busy after each tap around To-Pay, in the hidden browser with the
// processor slowed 4 times (2026-12-23). For comparing before and after a change on the same
// computer; a phone's times are different.
//   EXPO_PUBLIC_WALK_BIG=1 npm run browser:build:fixture     (a busy made-up household)
//   npm run speed                                            (or: node tools/speed-walk.mjs <folder>)
// "longest" is the longest single pause of each round, "total" all of them, in milliseconds.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
const root=path.resolve(process.argv[2]||'web-build');
const s=http.createServer((q,r)=>{let p=path.join(root,decodeURI(q.url.split('?')[0]));if(!fs.existsSync(p)||fs.statSync(p).isDirectory())p=path.join(root,'index.html');if(p.endsWith('.html'))r.setHeader('content-type','text/html');r.end(fs.readFileSync(p))}).listen(0);
const b=await chromium.launch({...(fs.existsSync(chromium.executablePath())?{}:{executablePath:'/opt/pw-browsers/chromium'})});
const page=await b.newPage({viewport:{width:390,height:844},hasTouch:true});
await page.route('**/cdn.jsdelivr.net/**',r=>r.abort());await page.route('**/open.er-api.com/**',r=>r.abort());
await page.addInitScript(()=>{localStorage.setItem('colorModePreference','light');window.__lt=[];new PerformanceObserver(l=>l.getEntries().forEach(e=>window.__lt.push([e.startTime,e.duration]))).observe({type:'longtask'})});
await page.goto(`http://localhost:${s.address().port}/`);
const text=x=>page.getByText(x,{exact:true}).last();
await text('Get started').click({timeout:20000});await page.getByPlaceholder('e.g. Cath').fill('Cath');
for(let i=0;i<3;i++){await text('Continue').click();await page.waitForTimeout(500)}
await text('No, just me').click();await text('See my Home').click();await page.getByText('Left to Spend').first().waitFor({timeout:20000});// A phone keeps a covered page's size; the browser sets it to 0, which redraws every row and
// made earlier timings (H-76) point at the wrong thing. This makes it behave like the phone.
await page.addStyleTag({content:'[hidden],[style*="display: none"],.r-display-krxsd3{display:flex!important;visibility:hidden}'});await page.waitForTimeout(6000);
const c=await page.context().newCDPSession(page);await c.send('Emulation.setCPUThrottlingRate',{rate:4});

const res={};
async function step(name,fn,wait=1800){await page.evaluate(()=>{window.__lt=[]});
 try{await fn()}catch(e){console.log('MISS',name,e.message.split('\n')[0])}
 await page.waitForTimeout(wait);const lt=await page.evaluate(()=>window.__lt);
 (res[name]??=[]).push([Math.round(Math.max(0,...lt.map(x=>x[1]))),Math.round(lt.reduce((a,x)=>a+x[1],0))]);}
const tab=n=>page.getByRole('tab',{name:n}).first().click({timeout:5000});
const id=x=>page.getByTestId(x).last();
for(let r=0;r<3;r++){
 await step('Home>To-Pay',()=>tab('To-Pay'));
 await step('Bills>Debts',()=>id('topay-tab-debts').click({timeout:5000}));
 await step('Debts>Loans',()=>id('topay-tab-loans').click({timeout:5000}));
 await step('Loans>Bills',()=>id('topay-tab-bills').click({timeout:5000}));
 await step('open bill',()=>id('bill-row-b2').click({timeout:5000}));
 await step('bill back',()=>page.locator('[aria-label^="Back"]').last().click({timeout:5000}));
 await step('add bill form',()=>page.getByTestId('add-transaction-fab').last().click({timeout:5000}));
 await step('cancel form',()=>text('Cancel').click({timeout:5000}));
 // Cath, 2026-12-24: the one list, and Pay on its rows.
 await step('Bills>All',()=>id('topay-tab-all').click({timeout:3000}));
 await step('Pay on a row',()=>page.getByTestId(/^pay-now-/).first().click({timeout:3000}));
 await step('cancel Pay',()=>text('Cancel').click({timeout:3000}));
 await step('add form on All',()=>page.getByTestId('add-transaction-fab').last().click({timeout:3000}));
 await step('cancel add',()=>text('Cancel').click({timeout:3000}));
 await step('To-Pay>Home',()=>tab('Home'));
}
for(const k in res)console.log(k.padEnd(16),'longest',res[k].map(x=>x[0]).join('/').padEnd(16),'total',res[k].map(x=>x[1]).join('/'));
await b.close();s.close();
