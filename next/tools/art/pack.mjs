import fs from 'node:fs'; import sharp from 'sharp'; import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { weld, meshopt, prune, textureCompress } from '@gltf-transform/functions'; import { MeshoptEncoder } from 'meshoptimizer'; await MeshoptEncoder.ready
const OUT='/home/user/nexus-deathmatch/public/next/'; const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder})
const S={enemy:{hi:[1536,1024],lo:[1024,512]},arms:{hi:[2048,2048],lo:[1024,1024]},rifle:{hi:[2048,2048],lo:[1024,1024]}}
await Promise.all(Object.keys(S).flatMap(f=>['hi','lo'].map(async t=>{
  const d=await io.read(`/home/user/art/out/${f}_raw.glb`), r=d.getRoot()
  for(const m of r.listMeshes())for(const p of m.listPrimitives()){p.setAttribute('COLOR_0',null);p.setAttribute('COLOR_1',null)}
  const [big,small]=S[f][t]
  const go=(re,s,q)=>textureCompress({encoder:sharp,targetFormat:'webp',pattern:re,resize:[s,s],quality:q,effort:5})
  await d.transform(weld(),go(/body_(col|nrm)|arms_(col|nrm)|rifle_(col|nrm)/,big,84),go(/body_orm|arms_orm|rifle_orm/,big/2,78),go(/(head|helmet|equipment)_(col|nrm)/,small,84),go(/(head|helmet|equipment)_orm/,small/2,78),go(/pistol|opacity/,256,80),prune({keepAttributes:true}),meshopt({encoder:MeshoptEncoder,level:'medium',quantizePosition:14,quantizeNormal:10,quantizeTexcoord:12}))
  await io.write(`${OUT}${f}.${t}.glb`,d); console.log(f,t,(fs.statSync(`${OUT}${f}.${t}.glb`).size/1e6).toFixed(2))
})))
fs.copyFileSync('/home/user/art/out/clips.json',OUT+'clips.json')
