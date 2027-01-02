// node render.js <outdir> [f0 f1 step]  – screenshots every frame of ad.html
const {chromium}=require('playwright'),fs=require('fs');
(async()=>{const [o,a=0,b=1e9,s=1]=process.argv.slice(2);fs.mkdirSync(o,{recursive:true});
const br=await chromium.launch({args:['--allow-file-access-from-files']}),p=await br.newPage({viewport:{width:1080,height:1920}});
p.on('pageerror',e=>console.log('ERR',e.message));await p.goto('file://'+__dirname+'/ad.html');const end=await p.evaluate(()=>END);
await p.evaluate(()=>Promise.all([...document.fonts].map(f=>f.load())));
for(let f=+a;f<Math.min(+b,end);f+=+s){try{await p.evaluate(f=>draw(f),f)}catch(e){console.log(f,e.message.split('\n')[0]);continue}
await p.screenshot({path:`${o}/${String(f).padStart(4,'0')}.jpg`,type:'jpeg',quality:96})}await br.close()})();
