"""Step 2 of 3. Makes 800,000 varied 28 x 28 training pictures: slanted, stretched, thick, thin and broken
figures, crossed sevens and flagged ones as written in Britain, drawn pound signs, and scraps that are
not one figure (two together, or part of one). 350 writers are held back to test on.
"""
import numpy as np, sys
from PIL import Image, ImageDraw, ImageFilter
from concurrent.futures import ProcessPoolExecutor
POUND,JUNK=10,11
def curve(pts,n=24):
    t=np.linspace(0,1,n)[:,None]; q=[np.repeat(np.array(a,float)[None],n,0) for a in pts]
    while len(q)>1: q=[q[i]*(1-t)+q[i+1]*t for i in range(len(q)-1)]
    return q[0]
def pound(r):
    im=Image.new('L',(128,128),0);d=ImageDraw.Draw(im);w=r.randint(5,13);j=lambda a:a+r.randn(2)*5
    top=curve([j((92,30)),j((84,2)),j((44,6)),j((46,44))]); st=curve([j((46,44)),j((56,72)),j((54,98)),j((28,110))])
    base=curve([j((28,110)),j((48,94)),j((70,120)),j((98,104))]); y=r.randint(52,72); bar=curve([j((24,y)),j((56,y-3)),j((82,y))])
    d.line([tuple(p) for p in np.concatenate([top,st,base])],fill=255,width=w,joint='curve'); d.line([tuple(p) for p in bar],fill=255,width=w)
    if r.rand()<.25: d.line([tuple(p+[0,12]) for p in bar],fill=255,width=w)
    return np.array(im.resize((64,64),Image.BOX))
def tidy(a,r=None,aug=True):
    """a: 2d uint8 ink; returns 28x28"""
    im=Image.fromarray(a)
    if aug:
        W,H=im.size; pad=Image.new('L',(W+40,H+40),0); pad.paste(im,(20,20)); im=pad; W,H=im.size
        th=r.uniform(-14,14)*np.pi/180; sh=r.uniform(-.35,.35); sx=r.uniform(.75,1.35); sy=r.uniform(.85,1.15)
        M=np.array([[np.cos(th),-np.sin(th)],[np.sin(th),np.cos(th)]])@np.array([[1,sh],[0,1]])@np.diag([sx,sy])
        c=np.array([W/2,H/2]); o=c-M@c
        im=im.transform((W,H),Image.AFFINE,(M[0,0],M[0,1],o[0],M[1,0],M[1,1],o[1]),Image.BILINEAR)
        u=r.rand()
        if u<.25: im=im.filter(ImageFilter.MaxFilter(3))
        elif u<.4: im=im.filter(ImageFilter.GaussianBlur(1.1))
        b=np.array(im)>(r.uniform(60,190) if u<.4 or u>.6 else r.uniform(150,225))
        if r.rand()<.12:  # broken or nicked strokes
            y,x=r.randint(20,H-19),r.randint(20,W-19); b[y:y+r.randint(1,4),x:x+r.randint(3,20)]=0
        if r.rand()<.05:
            b[r.randint(20,H-19)]|=np.arange(W)%97<r.randint(10,40)
    else: b=np.array(im)>127
    ys,xs=np.where(b)
    if len(ys)<8: return None
    g=b[ys.min():ys.max()+1,xs.min():xs.max()+1]; h,w=g.shape; k=20/max(h,w); nh,nw=max(1,round(h*k)),max(1,round(w*k))
    g=np.array(Image.fromarray((g*255).astype(np.uint8)).resize((nw,nh),Image.BOX)); o=np.zeros((28,28),np.uint8)
    o[(28-nh)//2:(28-nh)//2+nh,(28-nw)//2:(28-nw)//2+nw]=g; return o
def crop(a):
    ys,xs=np.where(a>100); return a[ys.min():ys.max()+1,xs.min():xs.max()+1] if len(ys) else a[:1,:1]
def cross7(a,r):
    im=Image.fromarray(a);d=ImageDraw.Draw(im);ys,xs=np.where(a>120)
    if len(ys)<20:return a
    y=ys.min()+(ys.max()-ys.min())*r.uniform(.42,.62);x=xs[np.abs(ys-y)<3].mean() if (np.abs(ys-y)<3).any() else xs.mean()
    l=r.uniform(6,13);d.line([(x-l,y+r.uniform(-2,3)),(x+l,y+r.uniform(-3,2))],fill=255,width=r.randint(2,5));return np.array(im)
def flag1(a,r):
    im=Image.fromarray(a);d=ImageDraw.Draw(im);ys,xs=np.where(a>120)
    if len(ys)<20:return a
    t=ys.min();x=xs[ys<t+4].mean();l=r.uniform(6,15);w=r.randint(2,5);d.line([(x,t+1),(x-l,t+l*r.uniform(.5,1.3))],fill=255,width=w)
    if r.rand()<.4:
        b=ys.max();x=xs[ys>b-4].mean();l=r.uniform(5,12);d.line([(x-l,b),(x+l,b+r.uniform(-2,2))],fill=255,width=w)
    return np.array(im)
def junk(x,y,ix,r):
    k=r.rand(); i=ix[r.randint(len(ix))]
    if k<.5:  # two figures together
        a,b=crop(x[i]),crop(x[ix[r.randint(len(ix))]]); g=r.randint(-5,4); H=max(len(a),len(b))+r.randint(0,6); W=a.shape[1]+b.shape[1]+g
        if W<8:return None
        W=max(W,a.shape[1]); o=np.zeros((H,W+1),np.uint8); ya,yb=r.randint(0,H-len(a)+1),r.randint(0,H-len(b)+1)
        o[ya:ya+len(a),:a.shape[1]]=a; s=o[yb:yb+len(b),max(0,a.shape[1]+g):max(0,a.shape[1]+g)+b.shape[1]]; np.maximum(s,b[:,:s.shape[1]],out=s); return o
    if k<.85:  # part of a figure
        if y[i] in (1,7): return None
        a=crop(x[i]);h,w=a.shape
        if w<14:return None
        c=int(w*r.uniform(.35,.65)); 
        if y[i] in (4,9): return a[:,:c]
        if r.rand()<.7: return a[:,:c] if r.rand()<.5 else a[:,c:]
        c=int(h*r.uniform(.3,.6)); return a[:c] if y[i] not in (0,6,9,8,2,3) else a[c:] if y[i] in(0,3,2,5) else None
    im=Image.new('L',(64,64),0);d=ImageDraw.Draw(im)
    if k<.95: # bars, ticks
        y0=r.randint(20,44);d.line([(6,y0),(58,y0+r.randint(-7,8))],fill=255,width=r.randint(2,8))
    else:
        for _ in range(r.randint(2,5)): d.line([tuple(r.randint(6,58,2)) for _ in range(3)],fill=255,width=r.randint(2,6))
    return np.array(im)
def job(a):
    seed,n,train=a; r=np.random.RandomState(seed); D=np.load('work/d.npy',mmap_mode='r'); m=np.load('work/m.npz')
    y,w,te=m['y'],m['w'],m['te']; pool=np.where(te!=train)[0]; X=np.zeros((n,28,28),np.uint8);Y=np.zeros(n,np.uint8);i=0
    byc=[pool[y[pool]==c] for c in range(10)]; loc=np.sort(r.choice(pool,20000,replace=False)); LX=np.array(D[loc]);Ly=y[loc]; lc=[np.where(Ly==c)[0] for c in range(10)]
    while i<n:
        u=r.rand()
        if u<.03: o=tidy(pound(r),r); c=POUND
        elif u<.17:
            q=junk(LX,Ly,np.arange(len(LX)),r); o=tidy(q,r) if q is not None and q.size>60 else None; c=JUNK
        else:
            c=r.randint(10); p=byc[c]; s=np.array(D[p[r.randint(len(p))]]) if train else np.array(D[p[r.randint(len(p))]])
            if c==7 and r.rand()<.35:s=cross7(s,r)
            if c==1 and r.rand()<.35:s=flag1(s,r)
            o=tidy(s,r)
        if o is None: continue
        X[i]=o;Y[i]=c;i+=1
    return X,Y
if __name__=='__main__':
    import os
    if not os.path.exists('work/d.npy'):
        z=np.load('work/digits.npz'); np.save('work/d.npy',z['x']); w=z['w']; u=np.unique(w); t=np.random.RandomState(7).choice(u,350,replace=False); np.savez('work/m.npz',y=z['y'],w=w,te=np.isin(w,t).astype(np.uint8))
    with ProcessPoolExecutor(4) as ex:
        R=list(ex.map(job,[(s,50000,1) for s in range(16)]+[(1000,30000,0)]))
    np.savez('work/aug.npz',x=np.concatenate([a for a,_ in R[:-1]]),y=np.concatenate([b for _,b in R[:-1]]),xt=R[-1][0],yt=R[-1][1])
