import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try {
 const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1});
 await page.goto('http://127.0.0.1:8765/editorial/');
 const result=await page.evaluate(async()=>{
  const {renderGraphic}=await import('/editorial/graphics.mjs');
  const fixtures=[
   ['rankings',{type:'rankings',title:'TOP 5 TO WATCH',date:'2026-12-18',rows:['LAL @ MIN','NYK @ WAS','OKC @ CHA','GSW @ TOR','HOU @ MEM'].map((matchup,i)=>({matchup,score:79.3-i*2.7,time:'8:00 PM ET'}))}],
   ['featured',{type:'featured',title:'GAME OF THE NIGHT',date:'2026-12-18',matchup:'LAL @ MIN',clock:'8:00 PM ET',score:79.3,headline:'Projected Close Matchup',detail:'Injury Report: Luka Doncic: Questionable'}],
   ['watch',{type:'milestone',title:'MILESTONE WATCH',subtitle:'Example Player With An Exceptionally Long Name',matchup:'DAL @ PHI',clock:'Q4 7:24',score:92.1,headline:'46 POINTS',statline:'46 PTS · 8 REB · 6 AST',detail:'4 More for 50 Points'}],
   ['achieved',{type:'milestone',title:'MILESTONE ACHIEVED',subtitle:'Example Player',matchup:'DAL @ PHI',clock:'Q4 2:10',score:97.8,headline:'QUADRUPLE-DOUBLE',statline:'25 PTS · 12 REB · 11 AST · 10 STL · 10 BLK',detail:'Milestone Reached'}],
   ['player',{type:'player',title:'LIVE PLAYER SPOTLIGHT',subtitle:'Example Player With An Exceptionally Long Name',matchup:'DAL @ PHI',clock:'Q4 7:24',score:94.2,headline:'46 POINTS',statline:'46 PTS · 10 REB · 9 AST',detail:'4 points away from 50'}],
   ['heating',{type:'heating',title:'HEATING UP',matchup:'DAL @ PHI',clock:'Q4 2:15',score:94.2,headline:'104 – 102',detail:'One-Possession Game'}]
  ];
  const out=[];
  for(const [name,g] of fixtures){
   const canvas=await renderGraphic(g);const ctx=canvas.getContext('2d');
   const blob=await new Promise(r=>canvas.toBlob(r,'image/png'));
   const url=canvas.toDataURL('image/png');
   const img=new Image();img.src=url;await img.decode();
   const pixel=[...ctx.getImageData(5,5,1,1).data];
   out.push({name,width:img.naturalWidth,height:img.naturalHeight,bytes:blob.size,pixel,url});
  }
  let rejected=false;try{await renderGraphic({type:'featured',score:101})}catch{rejected=true}
  if(!rejected)throw Error('invalid score accepted');
  return out;
 });
 await fs.mkdir('graphic-previews',{recursive:true});
 for(const r of result){assert.equal(r.width,1080);assert.equal(r.height,1080);assert.ok(r.bytes>15000);assert.deepEqual(r.pixel,[255,104,45,255]);await fs.writeFile('graphic-previews/'+r.name+'.png',Buffer.from(r.url.split(',')[1],'base64'));console.log(r.name,r.width,r.height,r.bytes);}
 await page.setContent('<html><body style="margin:0;background:#101116"></body></html>');
 for(const r of result){await page.evaluate(({url,name})=>{const img=document.createElement('img');img.src=url;img.alt=name;img.style.cssText='display:block;width:100%;height:auto;margin-bottom:12px';document.body.append(img)},{url:r.url,name:r.name});}
 await page.locator('img').last().evaluate(img=>img.decode());
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
 await page.screenshot({path:'graphic-previews/mobile-contact-sheet.png',fullPage:true});
}finally{await browser.close()}
