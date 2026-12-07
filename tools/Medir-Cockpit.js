const fs=require('fs'), path=require('path');
const [root, folder, step, name] = process.argv.slice(2);
if (!root || !folder || !name || !(Number(step) >= 16)) throw new Error('Uso: node tools/Medir-Cockpit.js CHECKOUT CARPETA PASO_MS NOMBRE');
const repo = path.resolve(root), out = path.resolve(folder);
fs.mkdirSync(out, { recursive: true });
const moduleAt = name => require(path.join(repo,'native','javi-carlab',name));
const { createMapPreview } = moduleAt('cockpit-map-preview');
const { geo, world } = moduleAt('navigation-map');
const { Canvas } = moduleAt('vendor/kit_canvas');
const origin = {latitude:40,longitude:-3};
const [x,y]=world(origin,16.5);
const kinds=['local','collector','arterial','highway'];
const roads = Array.from({length:240},(_,i) => {
 const col = i%24, row = Math.floor(i/24);
 const ox = (col - 12) * 55, oy = (row - 5) * 60;
 return {kind:kinds[i%4],points:[geo(x+ox,y+oy,16.5),geo(x+ox+40,y+oy+32,16.5),geo(x+ox+57,y+oy+50,16.5)]};
});
const source = {roads:()=>roads,update(){},revision:()=>1};
for (const mode of ['stopped','moving']) {
 for (let r=0;r<4;r++) {
  const view = createMapPreview(1025,712,799,702,source);
  const costs=[], times=[];
  let previous,total=0;
  for(let second=0;second<21;second++) {
   const at=1000+second*1000;
   const point = mode==='stopped'? origin : {latitude:40+second*.00009,longitude:-3+Math.max(0,second-9)*.00007};
   let key = view.update(mode==='stopped'?0:second<7?28:second<14?62:93,at,point,true);
   const draw=(at)=>{if(key===previous)return;
     const begin=process.hrtime.bigint(); view.render(key); const ms=Number(process.hrtime.bigint()-begin)/1e6;
     previous=key; costs.push(ms); times.push(at); total+=ms; };
   draw(at);
   for(let elapsed=+step;elapsed<1000&&view.animating();elapsed+=+step){ key=view.advance(at+elapsed); draw(at+elapsed); }
   if(second===0 && r===3 && mode==='stopped') fs.writeFileSync(path.join(out,name+'-sample.png'),view.render(key).png(5));
  }
  const stat = list => { const v=list.slice().sort((a,b)=>a-b); return [.5,.95,1].map(q=> v.length ? +v[Math.ceil(q*v.length)-1].toFixed(1) : null); };
  if(r)console.log(JSON.stringify({name,mode,frames:costs.length,drawMs:stat(costs),gapsMs:stat(times.slice(1).map((t,i)=>t-times[i])),totalCpuMs:+total.toFixed(1)}));
 }
}
