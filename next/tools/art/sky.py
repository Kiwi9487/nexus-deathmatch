# 天空：4k HDR → 按 Blender 场景的朝向重采样为以 -Z 为中心的 equirect（three 坐标），sqrt 编码
import bpy,numpy as np; from PIL import Image
im=bpy.data.images.load('/home/user/art/src/ph/h/kloofendal_48d_partly_cloudy_puresky_4k.hdr'); w,h=im.size; a=np.empty(w*h*4,np.float32); im.pixels.foreach_get(a); a=a.reshape(h,w,4)[:,:,:3]
print(w,h,np.percentile(a,[50,90,99,99.9]),a.max()); yy,xx=np.unravel_index(a.sum(2).argmax(),(h,w)); print('sun px',xx/w,yy/h)
a=np.clip(a,0,4)
up=a[h//2-int(h*.06):]                       # 只留地平线以上（下方少许）
e=(np.sqrt(up/4)*255+.5).astype('uint8')[::-1]; Image.fromarray(e).save('/home/user/nexus-deathmatch/public/next/sky.hi.webp',quality=95,method=6); Image.fromarray(e).resize((2048,e.shape[0]//2),Image.LANCZOS).save('/home/user/nexus-deathmatch/public/next/sky.lo.webp',quality=93,method=6); print(e.shape)
