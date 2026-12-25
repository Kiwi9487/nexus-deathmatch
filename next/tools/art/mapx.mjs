// 地图几何与贴图：node mapx.mjs <名字>。贴图池 map/hi、map/lo 各图共用，已有的不再重写
import fs from 'node:fs'; import crypto from 'node:crypto'; import path from 'node:path'
import sharp from 'sharp'; sharp.concurrency(2)
import { NodeIO, PropertyType } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { weld, meshopt, prune, unpartition } from '@gltf-transform/functions'; import { MeshoptEncoder } from 'meshoptimizer'
const ID=process.argv[2], POOL='/home/user/nexus-deathmatch/public/next/map', OUT=`${POOL}/${ID}`, H2='/home/user/art/src/h2/'
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder}); await MeshoptEncoder.ready
const d=await io.read(`/home/user/art/out/${ID}_raw.glb`), root=d.getRoot(), meta=JSON.parse(fs.readFileSync(`/home/user/art/out/${ID}_meta.json`))
const BIG=/^(cobblestone_floor_08|asphalt_04|modular_factory_facade_brick|modular_urban_apartments_facade_plaster)_(diff|nor)$/
const ARCH=/facade_(brick|plaster|trim_01|trim_02|windows|doors|garage)|tex_|concrete|cobble|asphalt|hangar|plaster|crate|barrier|container|rusty_painted|rollershutter|covered_car|paving|bricks|medieval|roof_tiles|planks/
const OPA={exterior_aircon_unit_02:'exterior_aircon_unit/textures',exterior_aircon_unit_rusted_02:'exterior_aircon_unit/textures'}, PM='/home/user/art/src/ph/m/'
const byHash=new Map(), used=new Set(); let bytes=0, fresh=0
const find=(dir,re)=>{const l=fs.readdirSync(dir).filter(f=>re.test(f));return l[0]&&path.join(dir,l[0])}
async function put(tex,kind,mat){
  if(!tex) return null
  let buf=Buffer.from(tex.getImage()), h=crypto.createHash('md5').update(buf).digest('hex')+kind+(OPA[mat]&&kind==='diff'?mat:''); if(byHash.has(h)) return byHash.get(h)
  let n=tex.getName().replace(/_1k$/,'').replace(/_nor_gl$/,'_nor'); if(/^(Diffuse|arm|nor_gl)/.test(n)) n=meta.texs[mat]+'_'+kind; if(!n.endsWith(kind)&&!n.startsWith('tex_')) n=mat+'_'+kind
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
const mats={}
for(const m of root.listMaterials()){
  const n=m.getName(), e=m.getEmissiveFactor(), es=m.getExtension('KHR_materials_emissive_strength')?.getEmissiveStrength()||1, t=meta.tints[n]||m.getBaseColorFactor().slice(0,3)
  mats[n]={diff:await put(m.getBaseColorTexture(),'diff',n),nor:await put(m.getNormalTexture(),'nor',n),arm:await put(m.getMetallicRoughnessTexture(),'arm',n),c:t.map(x=>+x.toFixed(4)),m:m.getMetallicFactor(),r:+m.getRoughnessFactor().toFixed(3),e:e.some(x=>x)?e.map(x=>+(x*es).toFixed(3)):undefined,alpha:OPA[n]?'MASK':m.getAlphaMode()}
  for(const k in mats[n]) if(mats[n][k]==null) delete mats[n][k]
}
// 换成另做的贴图（painttex.py）：不影响烘焙，不用重算光照
for(const [n,k] of [['paint_crane','crane']]) if(mats[n]){
  for(const [key,f] of [['diff','tex_'+k],['nor',k+'_nor'],['arm',k+'_arm']]){ mats[n][key]=f; for(const [t,w] of [['hi',key==='arm'?512:1024],['lo',key==='arm'?256:512]]) if(!fs.existsSync(`${POOL}/${t}/${f}.webp`)||process.argv.includes('force')) await sharp(`/home/user/art/out/${f}.png`).resize({width:w,kernel:'lanczos3'}).webp({quality:key==='arm'?70:78,effort:5}).toFile(`${POOL}/${t}/${f}.webp`) }
  mats[n].c=[1,1,1]
}
fs.writeFileSync(OUT+'/materials.json',JSON.stringify(mats))
for(const m of root.listMaterials()){m.setBaseColorTexture(null).setNormalTexture(null).setMetallicRoughnessTexture(null).setEmissiveTexture(null); m.listExtensions().forEach(e=>m.setExtension(e.extensionName,null))}
for(const t of root.listTextures()) t.dispose(); for(const x of root.listExtensionsUsed()) x.dispose()
await d.transform(weld(),prune({keepAttributes:true,propertyTypes:[PropertyType.ACCESSOR,PropertyType.TEXTURE]}),meshopt({encoder:MeshoptEncoder,level:'high',quantizePosition:16,quantizeNormal:10,quantizeTexcoord:14,quantizeColor:8}),unpartition())
await io.write(OUT+'/map.glb',d)
let v=0,t=0,g=0; for(const m of root.listMeshes())for(const p of m.listPrimitives()){v+=p.getAttribute('POSITION').getCount();t+=p.getIndices().getCount()/3;g++}
console.log(ID,'材质',Object.keys(mats).length,'新贴图',fresh,(bytes/1e6).toFixed(1)+'MB','glb',(fs.statSync(OUT+'/map.glb').size/1e6).toFixed(1)+'MB','verts',v,'tris',t,'meshes',g)
