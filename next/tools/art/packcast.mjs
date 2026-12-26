// 其他敌人外形：out/<id>_raw.glb → public/next/cast/<id>.{hi,lo}.glb
import fs from 'node:fs'; import sharp from 'sharp'; import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { weld, meshopt, prune, textureCompress } from '@gltf-transform/functions'; import { MeshoptEncoder } from 'meshoptimizer'; await MeshoptEncoder.ready
const OUT='/home/user/nexus-deathmatch/public/next/cast/'; fs.mkdirSync(OUT,{recursive:true}); const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder})
for(const id of process.argv.slice(2))for(const [t,B,S] of [['hi',1536,768],['lo',768,384]]){
  const d=await io.read(`/home/user/art/out/${id}_raw.glb`)
  for(const m of d.getRoot().listMeshes())for(const p of m.listPrimitives())for(const a of ['COLOR_0','COLOR_1'])p.setAttribute(a,null)
  const go=(re,s,q)=>textureCompress({encoder:sharp,targetFormat:'webp',pattern:re,resize:[s,s],quality:q,effort:5})
  await d.transform(weld(),go(/body_(col|nrm)/,B,84),go(/body_orm/,B/2,78),go(/head_(col|nrm)/,t==='hi'?1024:S,86),go(/(helmet|equipment)_(col|nrm)/,S,84),go(/gear_(col|nrm)/,t==='hi'?1024:512,84),go(/gear_orm/,S/2,78),go(/hood_(col|nrm)/,t==='hi'?512:256,88),go(/hood_orm/,128,78),go(/(head|helmet|equipment)_orm/,S/2,78),go(/pistol|opacity|knife/,256,80),prune({keepAttributes:true}),meshopt({encoder:MeshoptEncoder,level:'medium',quantizePosition:14,quantizeNormal:10,quantizeTexcoord:12}))
  await io.write(`${OUT}${id}.${t}.glb`,d); console.log(id,t,(fs.statSync(`${OUT}${id}.${t}.glb`).size/1e6).toFixed(2))
}
