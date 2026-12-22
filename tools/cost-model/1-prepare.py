"""Step 1 of 3. Reads the figures from NIST Special Database 19 and labels each with its writer.

Download these two public files into tools/cost-model/work first:
  https://s3.amazonaws.com/nist-srd/SD19/by_write.zip
  https://s3.amazonaws.com/nist-srd/SD19/by_field.zip
The first says who wrote each figure, the second what it is; the same picture is matched across both.
Needs numpy, scipy, pillow and jax. Run the three steps in order from this folder.
"""
import zipfile,re,io,collections,numpy as np
from PIL import Image
from concurrent.futures import ProcessPoolExecutor
W='work/by_write.zip';F='work/by_field.zip'
def main():
    zf=zipfile.ZipFile(F); lab={}; amb=0
    for i in zf.infolist():
        m=re.search(r'/digit/(3[0-9])/',i.filename)
        if m and i.filename.endswith('.png'):
            k=(i.CRC,i.file_size); l=int(m[1])-30
            if k in lab and lab[k]!=l: lab[k]=-1; amb+=1
            else: lab[k]=l
    print('labels',len(lab),'amb',amb)
    zw=zipfile.ZipFile(W); by=collections.defaultdict(list); miss=0
    for i in zw.infolist():
        m=re.search(r'/d(\d+)_\d+/d[^/]+\.png$',i.filename)
        if m:
            l=lab.get((i.CRC,i.file_size),-1)
            if l<0: miss+=1; continue
            by[int(m[1])].append((i.filename,l))
    print('writers',len(by),'missing',miss)
    rng=np.random.RandomState(1); ws=sorted(by); jobs=[]
    for w in ws:
        its=by[w]; 
        for n,l in its: jobs.append((n,l,w))
    print(len(jobs))
    ch=[jobs[i::4] for i in range(4)]
    with ProcessPoolExecutor(4) as ex: r=list(ex.map(work,ch))
    np.savez('work/digits.npz',x=np.concatenate([a for a,_,_ in r]),y=np.concatenate([a for _,a,_ in r]),w=np.concatenate([a for _,_,a in r]))
def work(js):
    z=zipfile.ZipFile(W); X=np.zeros((len(js),64,64),np.uint8)
    for k,(n,l,w) in enumerate(js):
        im=255-np.array(Image.open(io.BytesIO(z.read(n))).convert('L'))
        im=Image.fromarray(im).resize((64,64),Image.BOX); X[k]=np.array(im)
    return X,np.array([j[1] for j in js],np.uint8),np.array([j[2] for j in js],np.int32)
if __name__=='__main__': main()
