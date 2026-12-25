import sharp from 'sharp'; import fs from 'node:fs'; import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { weld, meshopt, prune, textureCompress } from '@gltf-transform/functions'; import { MeshoptEncoder } from 'meshoptimizer'; await MeshoptEncoder.ready
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder}), OUT='/home/user/nexus-deathmatch/public/next/bush.glb'
const d=await io.read('/home/user/art/out/bush_raw.glb'); for(const m of d.getRoot().listMaterials())console.log(m.getName(),m.getAlphaMode(),!!m.getNormalTexture()); 
await d.transform(weld(),textureCompress({encoder:sharp,targetFormat:'webp',resize:[512,512],quality:82}),prune(),meshopt({encoder:MeshoptEncoder,level:'medium'})); await io.write(OUT,d); console.log(fs.statSync(OUT).size)
