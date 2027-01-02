// npm run blender:jet -- hornet [--glb-only] or --fleet for unscaled sources.
// Generate the same high-detail geometry as the hangar in a clean browser.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const [id='hornet', mode]=process.argv.slice(2);
const fleet=id==='--fleet';
if((!fleet&&!/^[a-z]+$/.test(id))||mode&&mode!=='--glb-only')throw Error('Expected a jet ID, --fleet or a jet ID with --glb-only');
const root=resolve('.assets','blender');
mkdirSync(root,{recursive:true});
const dir=mkdtempSync(join(root,(fleet?'fleet':id)+'-'));
const server=await createServer({configFile:false,server:{host:'127.0.0.1',port:0},logLevel:'error'});
let browser;
try{
  await server.listen();
  browser=await chromium.launch({channel:'chrome'}).catch(()=>chromium.launch({channel:'msedge'}));
  const page=await browser.newPage();
  await page.route('**/jet-export',route=>route.fulfill({contentType:'text/html',body:'<canvas></canvas>'}));
  await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/jet-export');
  const ids=fleet?await page.evaluate(async()=>(await import('/src/data.ts')).JETS.map(j=>j.id)):[id];
  for(const name of ids){
    const model=await page.evaluate(async ({id,fleet})=>{
      const {JETS}=await import('/src/data.ts');
      const spec=JETS.find(j=>j.id===id);
      if(!spec)throw Error('Unknown jet. Choose '+JETS.map(j=>j.id).join(', '));
      const {makeJet}=await import('/src/jet.ts');
      const {GLTFExporter}=await import('/node_modules/three/examples/jsm/exporters/GLTFExporter.js');
      const {layouts}=await import('/src/airframes.ts');
      const jet=makeJet(spec,undefined,!fleet);
      await jet.userData.detailReady;
      if(fleet)jet.scale.setScalar(1);
      jet.traverse(node=>{
        // Omit transient exhaust and the runtime-only flight and LOD state.
        node.userData={};
        if(node.material?.isShaderMaterial)node.visible=false;
      });
      jet.userData={aircraft:spec.name};
      if(id==='fulcrum')jet.userData.source='FlightGear MiG-29, GPL-2.0. See public/aircraft/NOTICE.txt';
      const glb=await new GLTFExporter().parseAsync(jet,{binary:true,onlyVisible:true});
      const data=await new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result.split(',')[1]);
        reader.onerror=()=>reject(reader.error);
        reader.readAsDataURL(new Blob([glb]));
      });
      return {data,layout:layouts[id],spec};
    },{id:name,fleet});
    const source=join(dir,name+'.glb');
    writeFileSync(source,Buffer.from(model.data,'base64'));
    if(fleet)writeFileSync(join(dir,name+'.json'),JSON.stringify({spec:model.spec,layout:model.layout}));
    console.log('Game model',source);
  }
}finally{
  await browser?.close();
  await server.close();
}
const source=join(dir,id+'.glb');
if(!fleet&&mode!=='--glb-only'){
  const result=spawnSync(process.env.BLENDER_PATH||'blender',[
    '--background','--factory-startup','--python-exit-code','1','--python',
    resolve('scripts/blender-jet.py'),'--',source
  ],{stdio:'inherit'});
  if(result.error)throw result.error;
  if(result.status!==0)throw Error('Blender failed to import the aircraft');
}
