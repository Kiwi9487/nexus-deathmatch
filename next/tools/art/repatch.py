# 基本款 enemy 打包之后跑一次：chartex.py 画的橙色臂章换成警方的蓝色盾牌（直接改成品 GLB 里的 body_col，另外四款警方在 cast.py 里就画好了）
import sys,io,json,struct; sys.path.insert(0,'/home/user/nexus-deathmatch/next/tools/art')
import numpy as np; from PIL import Image
src=open(''+__import__('os').path.dirname(__import__('os').path.abspath(__file__))+'/cast.py').read(); ns={'np':np}
exec(src[src.index('def smooth('):src.index('def head(')],ns); exec(src[src.index('def shield'):src.index('def textures')],ns)
for t in ('hi','lo'):
    f=f'/home/user/nexus-deathmatch/public/next/enemy.{t}.glb'; b=open(f,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+n]); bl=b[20+n+8:]; V=j['bufferViews']
    i=[k for k in j['images'] if k['name']=='body_col'][0]; v=V[i['bufferView']]; o=v.get('byteOffset',0); im=Image.open(io.BytesIO(bl[o:o+v['byteLength']])).convert('RGB'); c=np.asarray(im).astype(np.float32)/255; S=c.shape[0]
    for x0 in (.108,.822):
        X0,Y0,X1,Y1=[int(q*S) for q in (x0-.004,.499,x0+.070,.588)]; r=c[Y0:Y1,X0:X1]; m=np.clip((r[...,0]-r[...,2]-.22)/.12,0,1)[...,None]; print(t,m.mean()); g=r.mean(2,keepdims=True); k=np.clip(g/np.median(g),.85,1.15); y,x=np.mgrid[Y0:Y1,X0:X1]; yy=(y-Y0)/(Y1-Y0)*2-1; xx=(x-X0)/(X1-X0)*2-1; s=ns['shield'](xx*1.3,yy*1.08)[...,None]
        c[Y0:Y1,X0:X1]=r*(1-m)+m*k*(np.array((.022,.155,.34))*(1-s)+np.array((.62,.64,.66))*s)
    q=io.BytesIO(); Image.fromarray((c*255+.5).astype('uint8')).save(q,'WEBP',quality=88,method=6); q=q.getvalue()
    # 重排：替换这一段，其余整体平移
    parts=[]; off=0; idx={V.index(v):q}; order=sorted(range(len(V)),key=lambda a:V[a].get('byteOffset',0))
    assert all(V[a].get('buffer',0)==0 for a in idx)
    # 只有真实数据段（meshopt 的回退缓冲不在文件里）
    new=bytearray()
    for a in order:
        w=V[a]; e=w.get('extensions',{}).get('EXT_meshopt_compression'); d=e or w; 
        if d.get('buffer',0)!=0: continue
        s0=d.get('byteOffset',0); data=idx.get(a, bl[s0:s0+d['byteLength']]); 
        while len(new)%8: new.append(0)
        d['byteOffset']=len(new); d['byteLength']=len(data); new+=data
    while len(new)%4: new.append(0)
    j['buffers'][0]['byteLength']=len(new); J=json.dumps(j,separators=(',',':')).encode(); J+=b' '*(-len(J)%4); out=struct.pack('<III',0x46546C67,2,12+8+len(J)+8+len(new))+struct.pack('<II',len(J),0x4E4F534A)+J+struct.pack('<II',len(new),0x004E4942)+bytes(new); open(f,'wb').write(out); print(t,len(b),len(out),j['buffers'])
