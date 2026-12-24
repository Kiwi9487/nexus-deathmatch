import sys,glob,os
import bpy
bpy.ops.wm.read_factory_settings(use_empty=True)
s=bpy.context.scene;s.view_settings.view_transform='AgX'
import numpy as np
from PIL import Image,ImageDraw
fs=sorted(glob.glob('/home/user/art/src/ph/h/*puresky_1k.hdr')); W=[]
for f in fs:
    im=bpy.data.images.load(f); a=np.empty(im.size[0]*im.size[1]*4,np.float32); im.pixels.foreach_get(a); a=a.reshape(im.size[1],im.size[0],4)[::-1,:,:3][::2,::2]
    m=a/np.percentile(a,60)*.4; m=m*(2.51*m+.03)/(m*(2.43*m+.59)+.14); m=np.clip(m,0,1)**(1/2.2)
    i=Image.fromarray((m*255).astype('uint8')).resize((500,250)); ImageDraw.Draw(i).text((5,5),os.path.basename(f)+' max%.0f'%a.max(),fill=(255,0,0)); W.append(i)
o=Image.new('RGB',(1500,250*((len(W)+2)//3)))
for k,i in enumerate(W):o.paste(i,(k%3*500,k//3*250))
o.save('/home/user/art/shots/hdr.jpg')
