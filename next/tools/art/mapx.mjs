// 地图几何与贴图：node mapx.mjs <名字>。贴图池 map/hi、map/lo 各图共用，已有的不再重写
import fs from 'node:fs'; import crypto from 'node:crypto'; import path from 'node:path'
import sharp from 'sharp'; sharp.concurrency(2)
import { NodeIO, PropertyType } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { weld, meshopt, prune, unpartition } from '@gltf-transform/functions'; import { MeshoptEncoder } from 'meshoptimizer'
const ID=process.argv[2], POOL='/home/user/nexus-deathmatch/public/next/map', OUT=`${POOL}/${ID}`, H2='/home/user/art/src/h2/'
const only=process.argv.includes('swap')      // 只换 materials.json 里的贴图，不动几何（旧厂院用这个）
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder}); await MeshoptEncoder.ready
const d=only?null:await io.read(`/home/user/art/out/${ID}_raw.glb`), root=d?.getRoot(), meta=only?{}:JSON.parse(fs.readFileSync(`/home/user/art/out/${ID}_meta.json`))
const BIG=/^(cobblestone_floor_08|asphalt_04|modular_factory_facade_brick|modular_urban_apartments_facade_plaster)_(diff|nor)$/
const ARCH=/facade_(brick|plaster|trim_01|trim_02|windows|doors|garage)|tex_|concrete|cobble|asphalt|hangar|plaster|crate|barrier|container|rusty_painted|rollershutter|covered_car|paving|bricks|medieval|roof_tiles|planks|rock_face|cliff_0|mountainside|namaqualand|boulder|box_profile|corrugated/
const OPA={exterior_aircon_unit_02:'exterior_aircon_unit/textures',exterior_aircon_unit_rusted_02:'exterior_aircon_unit/textures'}, PM='/home/user/art/src/ph/m/'
const byHash=new Map(), used=new Set(); let bytes=0, fresh=0
const find=(dir,re)=>{const l=fs.readdirSync(dir).filter(f=>re.test(f));return l[0]&&path.join(dir,l[0])}
async function put(tex,kind,mat){
  if(!tex) return null
  let buf=Buffer.from(tex.getImage()), h=crypto.createHash('md5').update(buf).digest('hex')+kind+(OPA[mat]&&kind==='diff'?mat:''); if(byHash.has(h)) return byHash.get(h)
  let n=tex.getName().replace(/_1k$/,'').replace(/_nor_gl$/,'_nor'); if(/^(Diffuse|arm|nor_gl)/.test(n)) n=meta.texs[mat]+'_'+kind; if(!n.endsWith(kind)&&!n.startsWith('tex_')) n=mat+'_'+kind
  if(ID==='snow'&&n.startsWith('tex_')&&!n.startsWith('tex_decal')) n='sn_'+n.slice(4)      // 雪山自己调过色的底色，不和别的图同名
  if(n.startsWith('tex_decal')) n=n.replace('tex_decal','tex_'+ID+'_decal')
  if(/^tex_(decal|paint|awning|plaster|trim)/.test(n)&&used.has(n)) throw new Error('重名 '+n); while(used.has(n)) n+='x'; used.add(n); byHash.set(h,n)
  if(fs.existsSync(`${POOL}/hi/${n}.webp`)&&!process.argv.includes('force')) return n
  const p2=[H2+n+'.jpg',H2+n.replace(/_nor$/,'_nor_gl')+'_2k.jpg'].find(f=>fs.existsSync(f)); let alpha=null, src=p2?fs.readFileSync(p2):buf
  if(OPA[mat]&&kind==='diff'){const dir=PM+OPA[mat]; const o=find(dir,new RegExp(mat+'_(alpha|opacity)'))||find(dir,/opacity|alpha/), c=find(dir,new RegExp(mat+'_diff')); if(o&&c){buf=fs.readFileSync(c); alpha=o}}
  const hi=BIG.test(n)?2048:(ARCH.test(n)?(kind==='arm'?512:1024):(kind==='diff'?1024:512)), lo=BIG.test(n)?1024:ARCH.test(n)?(kind==='arm'?256:512):(kind==='diff'?512:256); fresh++
  for(const [t,s] of [['hi',hi],['lo',lo]]){
    let im=sharp(alpha||(hi<=1024&&!p2)?buf:src); if(alpha) im=sharp(await im.removeAlpha().joinChannel(await sharp(alpha).greyscale().raw().toBuffer(),{raw:{width:1024,height:1024,channels:1}}).png().toBuffer())
    const m=await im.metadata(), o=await im.resize({width:Math.min(s,m.width),kernel:'lanczos3'}).webp({quality:kind==='nor'?78:kind==='arm'?70:t==='hi'?78:72,alphaQuality:90,effort:5,smartSubsample:kind!=='diff'}).toBuffer()
    fs.writeFileSync(`${POOL}/${t}/${n}.webp`,o); if(t==='hi') bytes+=o.length
  }
  return n
}
const mats=only?JSON.parse(fs.readFileSync(OUT+'/materials.json')):{}
if(!only) for(const m of root.listMaterials()){
  const n=m.getName(), e=m.getEmissiveFactor(), es=m.getExtension('KHR_materials_emissive_strength')?.getEmissiveStrength()||1, t=meta.tints[n]||m.getBaseColorFactor().slice(0,3)
  mats[n]={diff:await put(m.getBaseColorTexture(),'diff',n),nor:await put(m.getNormalTexture(),'nor',n),arm:await put(m.getMetallicRoughnessTexture(),'arm',n),c:t.map(x=>+x.toFixed(4)),m:m.getMetallicFactor(),r:+m.getRoughnessFactor().toFixed(3),e:e.some(x=>x)?e.map(x=>+(x*es).toFixed(3)):undefined,alpha:OPA[n]?'MASK':m.getAlphaMode()}
  for(const k in mats[n]) if(mats[n][k]==null) delete mats[n][k]
}
// 换贴图（自己画的在 out/，见 painttex.py；其余是 Poly Haven）：不影响烘焙，不用重算光照
const TEX='/home/user/art/src/ph/t/', MADE='/home/user/art/out/', PHT=a=>({diff:TEX+a+'/Diffuse.jpg',nor:TEX+a+'/nor_gl.jpg',arm:TEX+a+'/arm.jpg'}), OWN=(k,...w)=>Object.fromEntries((w.length?w:['diff','nor','arm']).map(x=>[x,MADE+(x==='diff'?'tex_'+k:k+'_'+x)+'.png']))
const SWAP={paint_crane:['crane',OWN('crane'),[1,1,1]], stone_carved:['worn_rock_natural_01',PHT('worn_rock_natural_01'),[1.0,1.08,1.28]], kiosk_paint:['green_metal_rust',PHT('green_metal_rust'),[1,1.05,1.15]], posters:['posters',OWN('posters','diff'),[1,1,1],0.8],
  copper:['verdigris',OWN('verdigris'),[1,1,1]], wood_green:['green_rough_planks',PHT('green_rough_planks'),[0.62,0.78,0.72]],
  ...Object.fromEntries(['red','blue','teal','ochre','grey'].map(k=>['paint_'+k,['cont_'+k,{diff:MADE+`tex_cont_${k}.png`,nor:MADE+'cont_nor.png',arm:MADE+'cont_arm.png'},[1,1,1]]])),
  ...Object.fromEntries([['steel_painted','steel'],['safety_yellow','yellow'],['shutter_green','shutter']].map(([n,k])=>[n,[k,{diff:MADE+`tex_${k}.png`,nor:MADE+'steel_nor.png',arm:MADE+'steel_arm.png'},[1,1,1]]]))}
for(const [n,[k,src,c,r]] of Object.entries(SWAP)) if(mats[n]&&!(ID==='snow'&&/^(paint_|safety)/.test(n))){
  const o=mats[n]={...mats[n],c,m:src.arm?1:0,r:r||1}; delete o.nor; delete o.arm
  for(const key in src){ const f=o[key]=src[key].startsWith(MADE)?path.basename(src[key],'.png'):k+'_'+key
    for(const [t,w] of [['hi',key==='arm'?512:1024],['lo',key==='arm'?256:512]]) if(!fs.existsSync(`${POOL}/${t}/${f}.webp`)||process.argv.includes('force')) await sharp(src[key]).resize({width:w,kernel:'lanczos3'}).webp({quality:key==='arm'?70:78,effort:5}).toFile(`${POOL}/${t}/${f}.webp`) }
}
for(const [n,c] of Object.entries({stone_old:[0.86,0.92,0.96],awning_red:[0.74,0.86,0.9],awning_green:[0.92,0.94,0.96],plaster_yellow:[0.95,0.92,0.9]})) if(mats[n]) mats[n].c=c
fs.writeFileSync(OUT+'/materials.json',JSON.stringify(mats)); if(only) process.exit(0)
for(const m of root.listMaterials()){m.setBaseColorTexture(null).setNormalTexture(null).setMetallicRoughnessTexture(null).setEmissiveTexture(null); m.listExtensions().forEach(e=>m.setExtension(e.extensionName,null))}
for(const t of root.listTextures()) t.dispose(); for(const x of root.listExtensionsUsed()) x.dispose()
await d.transform(weld(),prune({keepAttributes:true,propertyTypes:[PropertyType.ACCESSOR,PropertyType.TEXTURE]}),meshopt({encoder:MeshoptEncoder,level:'high',quantizePosition:16,quantizeNormal:10,quantizeTexcoord:14,quantizeColor:8}),unpartition())
await io.write(OUT+'/map.glb',d)
let v=0,t=0,g=0; for(const m of root.listMeshes())for(const p of m.listPrimitives()){v+=p.getAttribute('POSITION').getCount();t+=p.getIndices().getCount()/3;g++}
console.log(ID,'材质',Object.keys(mats).length,'新贴图',fresh,(bytes/1e6).toFixed(1)+'MB','glb',(fs.statSync(OUT+'/map.glb').size/1e6).toFixed(1)+'MB','verts',v,'tris',t,'meshes',g)
