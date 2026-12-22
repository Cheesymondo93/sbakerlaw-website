"""Step 3 of 3. Trains the reader and writes cost-model.js for the site, with each weight held in one byte.
The reader on the site was not trained in one go: it began from the version before it and had two more goes of
three rounds each, on 500,000 new pictures a time."""
import jax,jax.numpy as jnp,numpy as np,time,sys
z=np.load('work/aug.npz');X=z['x'];Y=z['y'].astype(np.int32);Xt=jnp.asarray(z['xt'],jnp.float32)[...,None]/255;Yt=z['yt']
S=[(1,16),(16,32),(32,48)]
def init(k):
    p={};ks=jax.random.split(k,5)
    for i,(a,b) in enumerate(S): p[f'c{i}']=jax.random.normal(ks[i],(3,3,a,b))*np.sqrt(2/(9*a)); p[f'cb{i}']=jnp.zeros(b)
    p['f']=jax.random.normal(ks[3],(432,64))*np.sqrt(2/432);p['fb']=jnp.zeros(64);p['o']=jax.random.normal(ks[4],(64,13))*.1;p['ob']=jnp.zeros(13);return p
def pool(x): return jax.lax.reduce_window(x,-jnp.inf,jax.lax.max,(1,2,2,1),(1,2,2,1),'VALID')
def feat(p,x):
    for i in range(3): x=pool(jax.nn.relu(jax.lax.conv_general_dilated(x,p[f'c{i}'],(1,1),'SAME',dimension_numbers=('NHWC','HWIO','NHWC'))+p[f'cb{i}']))
    return x.reshape(len(x),-1)     # 3x3x48, row, column, channel
def fwd(p,x,k=None):
    h=feat(p,x)
    if k is not None: h=h*jax.random.bernoulli(k,.8,h.shape)/.8
    h=jax.nn.relu(h@p['f']+p['fb']); return h@p['o']+p['ob']
def loss(p,x,y,k):
    l=jax.nn.log_softmax(fwd(p,x,k)); t=jax.nn.one_hot(y,13)*.96+.04/13; return -(l*t).sum(1).mean()+1e-5*sum((v**2).sum() for v in p.values())
E,B=4,256;N=len(X);T=E*(N//B)
@jax.jit
def step(p,m,v,i,x,y,k):
    x=x[...,None].astype(jnp.float32)/255; l,g=jax.value_and_grad(loss)(p,x,y,k); u=jnp.maximum(0,4*i/T-3); lr=jnp.where(u>0,1.6e-3,2.5e-3)*jnp.minimum(1,i/300)*(0.5+0.5*jnp.cos(jnp.pi*u))+1e-6  # steady for three rounds, then easing to nothing
    m=jax.tree.map(lambda a,b:.9*a+.1*b,m,g);v=jax.tree.map(lambda a,b:.999*a+.001*b*b,v,g)
    p=jax.tree.map(lambda a,b,c:a-lr*(b/(1-.9**i))/(jnp.sqrt(c/(1-.999**i))+1e-8),p,m,v);return p,m,v,l
p=init(jax.random.PRNGKey(0));m=jax.tree.map(jnp.zeros_like,p);v=m;i=0;r=np.random.RandomState(0);t=time.time();ev=jax.jit(lambda p,x:fwd(p,x))
for e in range(E):
    o=r.permutation(N)
    for b in range(N//B): i+=1; j=o[b*B:b*B+B]; p,m,v,l=step(p,m,v,float(i),X[j],Y[j],jax.random.PRNGKey(i))
    q=np.concatenate([np.array(ev(p,Xt[a:a+2000])) for a in range(0,len(Xt),2000)]).argmax(1);d=Yt<10
    print(e,round(time.time()-t),float(l),'all',(q==Yt).mean(),'digits',(q[d]==Yt[d]).mean(),'pound',(q[Yt==10]==10).mean(),'junk',(q[Yt==11]==11).mean(),'00',(q[Yt==12]==12).mean(),flush=True)
    np.savez('work/model.npz',**{k:np.array(a) for k,a in p.items()})

import base64,json
p=np.load('work/model.npz');parts=[];b=b''
for k in ['c0','cb0','c1','cb1','c2','cb2','f','fb','o','ob']:
    a=p[k].reshape(-1); s=float(np.abs(a).max()/127) or 1e-9; parts.append({'k':k,'n':a.size,'s':float('%.6g'%s)}); b+=np.clip(np.round(a/s),-127,127).astype(np.int8).tobytes()
open('../../cost-model.js','w').write('''/* Cost Sheet Checker: the trained figure reader.
   A small network (about %d,000 numbers) trained for this site on handwritten figures from
   NIST Special Database 19, a public collection from the US National Institute of Standards
   and Technology. It holds weights only, no handwriting. Rebuilt by tools/cost-model/. */
window.SBL_COST_MODEL = %s;
'''%(round(len(b)/1000),json.dumps({'parts':parts,'data':base64.b64encode(b).decode()})))
