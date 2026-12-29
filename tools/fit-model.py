# Step 2 of 2 for odds-model.json: fits a small network to the snapshots from tools/self-play.js (needs numpy).
#   python3 tools/fit-model.py i|o <file prefixes, comma separated> 64,32 <seconds> <out.json> [network to start from]
# i: what one player can see -> do they win ("own" in odds-model.json). o: everything open -> who wins ("all", adds up to 1 over the players).
# Stops when games it never trained on stop improving. Prints how often its predictions come true on those games.
import numpy as np,sys,json,time,glob
kind,pre,H,T,out=sys.argv[1],sys.argv[2].split(','),[int(v) for v in sys.argv[3].split(',')],float(sys.argv[4]),sys.argv[5];F=131;rng=np.random.default_rng(1)
fs=[f for p in pre for f in sorted(glob.glob(p+'[0-9].'+kind))];M=np.concatenate([np.fromfile(f+'m').reshape(-1,4) for f in fs]);X=np.empty((len(M),F),np.float32);k=0
for f in fs:
  a=np.fromfile(f,np.float32).reshape(-1,F);X[k:k+len(a)]=a;k+=len(a)
s=X[rng.choice(len(X),min(len(X),400000),replace=False)].astype(np.float64);mu=s.mean(0).astype(np.float32);sd=(s.std(0)+1e-2).astype(np.float32);X-=mu;X/=sd;np.clip(X,-8,8,X);y=M[:,2].astype(np.float32);gid=M[:,0].astype(np.int64);te=((gid*2654435761>>7)%12==0);n=M[:,1].astype(int)
if kind=='o':
  st=np.zeros(len(n),bool);i=0;nl=n.tolist()
  while i<len(nl): st[i]=True;i+=nl[i]
  S=np.flatnonzero(st);N=n[S];tr=np.flatnonzero(~te[S]);ts=np.flatnonzero(te[S])
else: tr=np.flatnonzero(~te);ts=np.flatnonzero(te)
d=[F]+H+[1];W=[rng.normal(0,np.sqrt(2/a),(a,b)).astype(np.float32) for a,b in zip(d,d[1:])];Bb=[np.zeros(b,np.float32) for b in d[1:]];W[-1]*=.1
if len(sys.argv)>6:
  j=json.load(open(sys.argv[6]));m0=np.array(j['mu'],np.float32);s0=np.array(j['sd'],np.float32);W=[np.array(w,np.float32) for w in j['W']];Bb=[np.array(b,np.float32) for b in j['B']]
  Bb[0]=Bb[0]+((mu-m0)/s0)@W[0];W[0]=W[0]*(sd/s0)[:,None]
def fwd(x):
  A=[x]
  for k,(w,b) in enumerate(zip(W,Bb)):
    z=A[-1]@w+b;A.append(np.maximum(z,0) if k<len(W)-1 else z)
  return A
def soft(s,start):
  m=np.maximum.reduceat(s,start);c=np.diff(np.append(start,len(s)));e=np.exp(s-np.repeat(m,c));return e/np.repeat(np.add.reduceat(e,start),c)
def idx(ss):
  if kind=='i': return ss,None
  c=N[ss];z=np.concatenate([[0],np.cumsum(c)[:-1]]);return np.repeat(S[ss]-z,c)+np.arange(c.sum()),z
prob=lambda s,z: soft(s,z) if kind=='o' else 1/(1+np.exp(-s))
P=W+Bb;m1=[np.zeros_like(p) for p in P];m2=[np.zeros_like(p) for p in P];t=0;t0=time.time();bs=3072 if kind=='i' else 1536;lr0=.002 if len(sys.argv)<7 else .0004
o_,z_=idx(ts[rng.permutation(len(ts))[:60000 if kind=='i' else 20000]]);best=9;keep=None;bad=0
def held():
  p=np.clip(prob(fwd(X[o_])[-1][:,0],z_),1e-6,1-1e-6);Y=y[o_];return float(-np.log(p[Y==1]).mean() if kind=='o' else -(Y*np.log(p)+(1-Y)*np.log(1-p)).mean())
print('start loss',round(held(),4))
while time.time()-t0<T and bad<8:
  if t%250==0:
    q=held()
    if q<best-1e-5: best=q;keep=[p.copy() for p in P];bad=0
    else: bad+=1
  lr=lr0*(1-(time.time()-t0)/T)+1e-5;ss=rng.choice(tr,bs);o,z=idx(ss);A=fwd(X[o]);p=prob(A[-1][:,0],z);g=((p-y[o])/bs).astype(np.float32)[:,None];G=[None]*len(P)
  for k in range(len(W)-1,-1,-1):
    G[k]=A[k].T@g+1e-4*W[k];G[len(W)+k]=g.sum(0)
    if k: g=(g@W[k].T)*(A[k]>0)
  t+=1
  for q,(p_,g_) in enumerate(zip(P,G)):
    m1[q]=.9*m1[q]+.1*g_;m2[q]=.999*m2[q]+.001*g_*g_;p_-=(lr*(m1[q]/(1-.9**t))/(np.sqrt(m2[q]/(1-.999**t))+1e-8)).astype(np.float32)
for p_,q_ in zip(P,keep): p_[...]=q_
o,z=idx(ts);p=np.concatenate([fwd(X[o[a:a+200000]])[-1][:,0] for a in range(0,len(o),200000)]);p=np.clip(prob(p,z),1e-6,1-1e-6);Y=y[o];nn=n[o]
ll=-np.log(p[Y==1]).mean() if kind=='o' else -(Y*np.log(p)+(1-Y)*np.log(1-p)).mean();print(kind,H,'steps',t,'rows',len(X),'held-out loss',round(float(ll),4))
for k in (2,3,4,5): print(f'  {k}p said/won '+' '.join(f'{100*p[q].mean():.0f}/{100*Y[q].mean():.0f}' for q in [(nn==k)&(p>=a)&(p<b) for a,b in [(0,.05),(.05,.15),(.15,.3),(.3,.5),(.5,.7),(.7,.85),(.85,.95),(.95,1.01)]] if q.sum()>200))
r=lambda a:[r(x) for x in a] if isinstance(a,list) else float(f'{a:.4g}')
json.dump({k:r(v) for k,v in {'mu':mu.tolist(),'sd':sd.tolist(),'W':[w.tolist() for w in W],'B':[b.tolist() for b in Bb]}.items()},open(out,'w'),separators=(',',':'))
