import fs from 'node:fs'; import crypto from 'node:crypto'; import path from 'node:path'
import sharp from 'sharp'; sharp.concurrency(3)
import { NodeIO, PropertyType } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { weld, meshopt, prune, dedup, unpartition } from '@gltf-transform/functions'; import { MeshoptEncoder } from 'meshoptimizer'
const OUT='/home/user/nexus-deathmatch/public/next/map', H2='/home/user/art/src/h2/', PM='/home/user/art/src/ph/m/'
fs.mkdirSync(OUT+'/hi',{recursive:true}); fs.mkdirSync(OUT+'/lo',{recursive:true})
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder}); await MeshoptEncoder.ready
const d=await io.read('/home/user/art/out/map_raw.glb'), root=d.getRoot()
const TINT={plaster_worn:[1.25,1.2,1.1],floor_hangar:[3.2,3,2.8],container_paint2:null}
const NAME={ground_cobble:'cobblestone_floor_08',ground_asphalt:'asphalt_04',concrete:'concrete_pavement',concrete_wall:'concrete_floor_02',plaster_teal:'blue_plaster_weathered',plaster_worn:'worn_plaster_wall',floor_hangar:'hangar_concrete_floor',container_paint2:'rusty_painted_metal',canopy_iron:'worn_corrugated_iron'}
// 重点贴图用 2k 源；其余 1k / 512
const BIG={cobblestone_floor_08_diff:2048,cobblestone_floor_08_nor:2048,asphalt_04_diff:2048,asphalt_04_nor:2048,modular_factory_facade_brick_diff:2048,modular_factory_facade_brick_nor:2048,modular_urban_apartments_facade_plaster_diff:2048,modular_urban_apartments_facade_plaster_nor:2048}
const ARCH=/facade_(brick|plaster|trim_01|trim_02|windows|doors|garage)|tex_|concrete|cobble|asphalt|hangar|plaster|crate|barrier|container|rusty_painted|rollershutter|covered_car/
const done=new Map(), byHash=new Map(); let bytes={hi:0,lo:0}
const OPA={plastic_crate_02:'plastic_crate_02/textures',exterior_aircon_unit_02:'exterior_aircon_unit/textures',exterior_aircon_unit_rusted_02:'exterior_aircon_unit/textures'}
function find(dir,re){const l=fs.readdirSync(dir).filter(f=>re.test(f));return l[0]&&path.join(dir,l[0])}
async function put(tex,kind,mat){
  if(!tex) return null
  let buf=Buffer.from(tex.getImage()), h=crypto.createHash('md5').update(buf).digest('hex')+kind
  if(OPA[mat]&&kind==='diff') h+=mat
  if(byHash.has(h)) return byHash.get(h)
  let n=tex.getName().replace(/_1k$/,'').replace(/_nor_gl$/,'_nor'); if(/^(Diffuse|arm|nor_gl)/.test(n)) n=NAME[mat]+'_'+kind
  if(!n.endsWith(kind)&&!n.startsWith('tex_')) n=mat+'_'+kind
  while(done.has(n)) n+='x'; done.set(n,1)
  const p2=[H2+n+'.jpg',H2+n.replace(/_nor$/,'_nor_gl')+'_2k.jpg'].find(f=>fs.existsSync(f))
  const src=p2?fs.readFileSync(p2):buf; let alpha=null
  if(OPA[mat]&&kind==='diff'){const dir=PM+OPA[mat]; const o=find(dir,new RegExp(mat+'_(alpha|opacity)'))||find(dir,/opacity|alpha/), c=find(dir,new RegExp(mat+'_diff')); if(o&&c){buf=fs.readFileSync(c); alpha=o}}
  const has=(await sharp(buf).metadata()).hasAlpha||alpha
  const hi=BIG[n]||(ARCH.test(n)?(kind==='arm'?512:1024):(kind==='diff'?1024:512)), lo=BIG[n]?1024:ARCH.test(n)?(kind==='arm'?256:512):(kind==='diff'?512:256)
  for(const [t,s] of [['hi',hi],['lo',lo]]){
    let im=sharp(alpha||(hi<=1024&&!p2)?buf:src); if(alpha) im=sharp(await im.removeAlpha().joinChannel(await sharp(alpha).greyscale().raw().toBuffer(),{raw:{width:1024,height:1024,channels:1}}).png().toBuffer())
    const m=await im.metadata(); const w=Math.min(s,m.width)
    const o=await im.resize({width:w,kernel:'lanczos3'}).webp({quality:kind==='nor'?80:kind==='arm'?72:t==='hi'?80:74,alphaQuality:90,effort:5,smartSubsample:kind!=='diff'}).toBuffer()
    fs.writeFileSync(`${OUT}/${t}/${n}.webp`,o); bytes[t]+=o.length; if(o.length>7e5) console.log(t,n,w,(o.length/1e6).toFixed(2))
  }
  byHash.set(h,n); return n
}
const mats={}
for(const m of root.listMaterials()){
  const n=m.getName(), t=TINT[n]||m.getBaseColorFactor().slice(0,3)
  const e=m.getEmissiveFactor(), es=m.getExtension('KHR_materials_emissive_strength')?.getEmissiveStrength()||1
  mats[n]={diff:await put(m.getBaseColorTexture(),'diff',n),nor:await put(m.getNormalTexture(),'nor',n),arm:await put(m.getMetallicRoughnessTexture(),'arm',n),em:await put(m.getEmissiveTexture(),'em',n),
    c:t.map(x=>+x.toFixed(4)),m:m.getMetallicFactor(),r:m.getRoughnessFactor(),e:e.some(x=>x)?e.map(x=>+(x*es).toFixed(3)):undefined,side:m.getDoubleSided()?2:0,alpha:OPA[n]?'MASK':m.getAlphaMode()}
  for(const k in mats[n]) if(mats[n][k]==null) delete mats[n][k]
}
fs.writeFileSync(OUT+'/materials.json',JSON.stringify(mats))
for(const m of root.listMaterials()){m.setBaseColorTexture(null).setNormalTexture(null).setMetallicRoughnessTexture(null).setEmissiveTexture(null); m.listExtensions().forEach(e=>m.setExtension(e.extensionName,null))}
for(const t of root.listTextures()) t.dispose()
for(const x of root.listExtensionsUsed()) x.dispose()
await d.transform(weld(),prune({keepAttributes:true,propertyTypes:[PropertyType.ACCESSOR,PropertyType.TEXTURE]}),meshopt({encoder:MeshoptEncoder,level:'high',quantizePosition:16,quantizeNormal:10,quantizeTexcoord:14,quantizeColor:8}),unpartition())
await io.write(OUT+'/map.glb',d)
let v=0,t=0; for(const m of root.listMeshes())for(const p of m.listPrimitives()){v+=p.getAttribute('POSITION').getCount();t+=p.getIndices().getCount()/3}
console.log('hi',(bytes.hi/1e6).toFixed(1),'lo',(bytes.lo/1e6).toFixed(1),'glb',(fs.statSync(OUT+'/map.glb').size/1e6).toFixed(1),'verts',v,'tris',t,'tex',done.size)
