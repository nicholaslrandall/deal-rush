# Step 2 of 2 for odds-model.json: fits the small network in odds.js to the snapshots from fit-odds.js (needs numpy).
# Prints how often predictions come true on games it never saw, then writes odds-model.json in the current folder. Arguments: layer sizes, seconds.
import numpy as np,sys,json,time
H=[int(v) for v in sys.argv[1].split(',') if int(v)];T=float(sys.argv[2]);F=62;rng=np.random.default_rng(1)
import glob
fs=sorted(glob.glob('d*.x'));X=np.concatenate([np.fromfile(f,np.float32).reshape(-1,F) for f in fs]);M=np.concatenate([np.fromfile(f[:-1]+'m').reshape(-1,6) for f in fs])
n=M[:,1].astype(int);st=np.zeros(len(n),bool);i=0;nl=n.tolist()
while i<len(nl): st[i]=True;i+=nl[i]
S=np.flatnonzero(st);N=n[S];gid=M[S,0];te=((gid.astype(np.int64)*2654435761>>7)%10==0)
mu=X.mean(0);sd=X.std(0)+1e-6;X-=mu;X/=sd;y=M[:,2]
dims=[F]+H+[1];W=[rng.normal(0,1/np.sqrt(a),(a,b)).astype(np.float32) for a,b in zip(dims,dims[1:])];B=[np.zeros(b,np.float32) for b in dims[1:]];W[-1]*=.1
def fwd(x):
  A=[x]
  for k,(w,b) in enumerate(zip(W,B)):
    z=A[-1]@w+b;A.append(np.maximum(z,0) if k<len(W)-1 else z)
  return A
def soft(s,start):
  m=np.maximum.reduceat(s,start);c=np.diff(np.append(start,len(s)));e=np.exp(s-np.repeat(m,c));return e/np.repeat(np.add.reduceat(e,start),c)
def idx(ss):
  c=N[ss];o=np.repeat(S[ss]-np.concatenate([[0],np.cumsum(c)[:-1]]),c)+np.arange(c.sum());return o,np.concatenate([[0],np.cumsum(c)[:-1]])
tr=np.flatnonzero(~te);P=W+B;m1=[np.zeros_like(p) for p in P];m2=[np.zeros_like(p) for p in P];t=0;t0=time.time();avg=None
while time.time()-t0<T:
  lr=.003*(1-(time.time()-t0)/T)+1e-5;ss=rng.choice(tr,2048);o,s0=idx(ss);A=fwd(X[o]);p=soft(A[-1][:,0],s0);d=((p-y[o])/len(ss)).astype(np.float32)[:,None];G=[None]*len(P)
  for k in range(len(W)-1,-1,-1):
    G[k]=A[k].T@d+2e-5*W[k];G[len(W)+k]=d.sum(0)
    if k: d=(d@W[k].T)*(A[k]>0)
  t+=1
  for q,(p_,g) in enumerate(zip(P,G)):
    m1[q]=.9*m1[q]+.1*g;m2[q]=.999*m2[q]+.001*g*g;p_-=(lr*(m1[q]/(1-.9**t))/(np.sqrt(m2[q]/(1-.999**t))+1e-8)).astype(np.float32)
ss=np.flatnonzero(te);o,s0=idx(ss);p=soft(fwd(X[o])[-1][:,0],s0);Y=y[o]==1;frac=M[o,3]/M[o,4];nn=n[o];ns=N[ss]
ll=lambda q,msk:-np.log(np.maximum(q[Y&msk],1e-9)).mean()
print(H,'steps',t,'test states',len(ss),'log-loss',round(ll(p,frac>=0),4),'| card score on same games',round(ll(M[o,5],frac>=0),4))
for a,b in [(0,.2),(.2,.4),(.4,.6),(.6,.8),(.8,1.01)]:
  k=(frac>=a)&(frac<b);print(f'  game {a:.0%}-{min(b,1):.0%}: state {ll(p,k):.3f} cards(whole deal) {ll(M[o,5],k):.3f} even {np.log(nn[Y&k]).mean():.3f}')
for k in (2,3,4,5):
  print(f'  {k} players said/won '+' '.join(f'{100*p[z].mean():.0f}/{100*Y[z].mean():.0f}' for z in [(nn==k)&(p>=a)&(p<b) for a,b in [(0,.05),(.05,.15),(.15,.3),(.3,.5),(.5,.7),(.7,.85),(.85,.95),(.95,1.01)]] if z.sum()>100))
print('3p test games',len(np.unique(gid[te&(N==3)])));
r=lambda a:[r(x) for x in a] if isinstance(a,list) else float(f'{a:.4g}')
json.dump({k:r(v) for k,v in {'mu':mu.tolist(),'sd':sd.tolist(),'W':[w.tolist() for w in W],'B':[b.tolist() for b in B]}.items()},open('odds-model.json','w'),separators=(',',':'))
