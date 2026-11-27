/** Cached transparent foil material from the production painter; no new illustrations. */
const fs=require('node:fs/promises'),path=require('node:path');
const {chromium}=require('playwright-core'),{browserExecutable}=require('./build-pag-template.cjs');
const {SERIES}=require('../game/js/pack.js'),surface=require('../game/js/packet-surface.js');
const ROOT=path.resolve(__dirname,'..');
async function build(){let browser;
  try{browser=await chromium.launch({executablePath:await browserExecutable(),headless:true});const page=await browser.newPage();
    await page.addScriptTag({content:'globalThis.paintMaterial='+surface.paint.toString()+';'});
    const output=await page.evaluate(({series,width,height})=>series.map(s=>{
      const canvas=document.createElement('canvas');canvas.width=width*2;canvas.height=height*2;const c=canvas.getContext('2d');c.scale(2,2);
      paintMaterial(c,null,{x:0,y:0,w:width,h:height},s,{shadow:false,materialOnly:true,sheen:false});
      const alpha=c.getImageData(width,height,1,1).data[3];if(alpha>64)throw new Error('Foil must remain translucent over the original illustration');
      return {id:s.id,png:canvas.toDataURL('image/png').split(',')[1],centerAlpha:alpha};
    }),{series:SERIES,width:surface.WIDTH,height:surface.HEIGHT});const assets=[];
    for(const item of output){const file='packet-foil-'+item.id+'.png',bytes=Buffer.from(item.png,'base64');await fs.writeFile(path.join(ROOT,'game/assets',file),bytes);assets.push({file,bytes:bytes.length,width:surface.WIDTH*2,height:surface.HEIGHT*2,centerAlpha:item.centerAlpha});}
    console.log(JSON.stringify({material:'slender foil pouch',assets},null,2));return assets;
  }finally{if(browser)await browser.close();}}
if(require.main===module)build().catch(error=>{console.error(error);process.exitCode=1;});module.exports={build};
