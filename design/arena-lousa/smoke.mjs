// Isolated browser prototype smoke test. Uses the repository's existing Playwright.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const require=createRequire(new URL('../../frontend/package.json',import.meta.url));
const { chromium,webkit }=require('@playwright/test');
const html=await readFile(new URL('index.html',import.meta.url));
const server=createServer((req,res)=>{res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html)});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url='http://127.0.0.1:'+server.address().port;
try{
 for(const [name,engine] of [['Chromium',chromium],['WebKit',webkit]]){
  const browser=await engine.launch({headless:true});
  try {
   const ctx=await browser.newContext({viewport:{width:1200,height:900}});
   const teacher=await ctx.newPage();
   const errors=[];teacher.on('pageerror',err=>errors.push(err.message));
   await teacher.goto(url);
   const student=await ctx.newPage(),projector=await ctx.newPage();
   for (const [page,link] of [[student,'#student-link'],[projector,'#projector-link']]){
    page.on('pageerror',err=>errors.push(err.message));
    await page.goto(await teacher.locator(link).getAttribute('href'));
    await page.locator('#status').filter({hasText:'revisão 0'}).waitFor();
    assert.equal(await page.getByRole('button',{name:'Caneta'}).count(),0);
   }
   const board=teacher.locator('#board');
   const box=await board.boundingBox();
   await teacher.mouse.move(box.x+50,box.y+50);await teacher.mouse.down();await teacher.mouse.move(box.x+160,box.y+110,{steps:12});await teacher.mouse.up();
   await student.locator('#objects polyline').waitFor();await projector.locator('#objects polyline').waitFor();
   await teacher.getByRole('button',{name:'Texto',exact:true}).click();
   await teacher.locator('#text-entry').fill('Fluxo de dados <teste>');
   await board.click({position:{x:200,y:120}});
   await student.locator('#objects text').filter({hasText:'Fluxo de dados <teste>'}).waitFor();
   await teacher.locator('#notes-input').fill('Descrição de exemplo');await teacher.locator('#notes-input').blur();
   await student.locator('#notes-reader').filter({hasText:'Descrição de exemplo'}).waitFor();
   await teacher.getByRole('button',{name:'Desfazer'}).click();
   await student.locator('#notes-reader').filter({hasText:'Sem descrição publicada'}).waitFor();
   await teacher.getByRole('button',{name:'Refazer'}).click();
   await student.locator('#notes-reader').filter({hasText:'Descrição de exemplo'}).waitFor();
   await teacher.getByRole('button',{name:'Retângulo'}).click();
   await teacher.mouse.move(box.x+300,box.y+150);await teacher.mouse.down();await teacher.mouse.move(box.x+420,box.y+260,{steps:8});await teacher.mouse.up();
   await projector.locator('#objects rect').waitFor();
   await teacher.getByRole('button',{name:'Borracha'}).click();
   await teacher.locator('#objects rect').click({position:{x:2,y:2}});
   await projector.locator('#objects rect').waitFor({state:'detached'});
   const dl=teacher.waitForEvent('download');await teacher.getByRole('button',{name:'Exportar SVG'}).click();assert.equal((await dl).suggestedFilename(),'ramuvi-lousa.svg');
   await student.reload();await student.locator('#objects text').waitFor();
   await student.locator('#board').click({position:{x:30,y:30}});assert.equal(await student.locator('#objects > *').count(),2);
   for(const width of [320,390,768]){
     await teacher.setViewportSize({width,height:850});
     assert.equal(await teacher.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'overflow '+width);
   }
   await teacher.setViewportSize({width:390,height:844});await teacher.emulateMedia({colorScheme:'dark'});
   assert.equal(await teacher.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   teacher.once('dialog',d=>d.accept());await teacher.getByRole('button',{name:'Limpar'}).click();
   await projector.locator('#status').filter({hasText:'0 elemento(s)'}).waitFor();
   assert.deepEqual(errors,[]);
   console.log(name+': desenho, texto, formas, leitura, reconexão, desfazer/refazer, exportação, limpeza, mobile e tema escuro OK');
  }finally{await browser.close()}
 }
}finally{server.close()}
