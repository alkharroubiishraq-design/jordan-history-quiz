"""Original score, synthesised from scratch (maqam Hijaz on D). python music.py out.wav"""
import numpy as np, sys, wave
SR=44100; BT=14/24; N=int(SR*41*BT); L=np.zeros(N+SR*4); Rr=np.zeros_like(L); rng=np.random.default_rng(3)
def put(x,beat,g=1,pan=0):
    i=int(beat*BT*SR); L[i:i+len(x)]+=x[:len(L)-i]*g*(1-max(0,pan)); Rr[i:i+len(x)]+=x[:len(L)-i]*g*(1+min(0,pan))
T=lambda d:np.arange(int(d*SR))/SR
hz=lambda m:440*2**((m-69)/12)
def oud(m,d=1.6):
    p=int(SR/hz(m)); n=int(d*SR); b=np.convolve(rng.uniform(-1,1,p),np.ones(5)/5,'same'); y=np.zeros(n); y[:p]=b
    for s in range(p,n,p):
        e=min(p,n-s); pr=y[s-p:s]; y[s:s+e]=(.996*(.55*pr+.45*np.roll(pr,1)))[:e]
    return y*np.minimum(1,T(d)*400)
def dum(): t=T(.7); return np.sin(2*np.pi*(62*t+9*(1-np.exp(-t*28))))*np.exp(-t*6.5)
def tak(): t=T(.16); return np.diff(rng.normal(size=len(t)+1))*np.exp(-t*42)*.4+np.sin(2*np.pi*390*t)*np.exp(-t*48)*.5
def boom(): t=T(2.6); return np.tanh(1.6*np.sin(2*np.pi*(38*t+14*(1-np.exp(-t*9))))*np.exp(-t*1.7))
def rise(beats):
    t=T(beats*BT); k=t/t[-1]; n=np.cumsum(rng.normal(size=len(t))); n=np.diff(n-np.convolve(n,np.ones(200)/200,'same'),append=0); return n/np.abs(n).max()*k**3
def bell(m,d=1.8): t=T(d); return sum(np.sin(2*np.pi*hz(m)*r*t)*np.exp(-t*(3+2*r))/r for r in (1,2.01,3.02))
def pad(m,beats):
    d=beats*BT+.8; t=T(d); e=np.minimum(1,t/.9)*np.minimum(1,(d-t)/.8)
    return sum(np.sin(2*np.pi*hz(m)*q*h*t+h)/h**1.7 for q in (.997,1,1.004) for h in (1,2,3,4))*e*.3
for st,ln,ch in ((0,8,(38,45,50)),(8,6,(38,45,54)),(14,6,(43,50,55)),(20,9,(38,45,51)),(29,4,(38,50,54)),(33,8,(38,45,50,54))):
    for i,m in enumerate(ch): put(pad(m,ln),st,.17,(-.3,.3,0,.2)[i])
mel=[(0,62),(.5,63),(1,66),(2,67),(2.5,66),(3,63),(4,62),(5.5,69),(6,70),(6.5,69),(7,66)]
m2=[(8,69),(8.5,70),(9,69),(9.5,67),(10,66),(11,67),(11.5,66),(12,63),(13,62)]
m3=[(14,67),(14.5,69),(15,70),(15.5,72),(16,74),(17,72),(17.5,70),(18,69),(19,66)]
m5=[(33,74),(33.5,72),(34,70),(34.5,69),(35,66),(35.5,67),(36,69),(37,66),(37.5,63),(38,62)]
for b,m in mel+m2+m3+m5: put(oud(m),b,.62,.15); put(oud(m-12),b,.34,-.2)
def groove(a,b,g=1):
    for k in range(a,b):
        q=(k-a)%4
        for off,f,v in {0:((0,dum,.8),(.5,tak,.5)),1:((.5,tak,.6),),2:((0,dum,.7),),3:((0,tak,.6),(.5,tak,.25),(.75,tak,.25))}[q]: put(f(),k+off,v*g,0 if f is dum else .25)
groove(8,20); groove(33,40)
for b in (0,8,14,20,33): put(boom(),b,.8)
for b,l in ((5,3),(18,2),(27,2),(31,2)): put(rise(l),b,.5)
for b in range(23,29): put(tak(),b,.9 if b%2 else .45); put(dum(),b,.55 if b%2 else .25)
for i,m in enumerate((74,78,81,86)): put(bell(m),29+i*.17,.28,(-.4,.4,-.2,.2)[i])
put(dum(),29,.9); put(boom(),40,.6); put(oud(50,2.5),40,.7)
x=np.stack([L,Rr],1)
for d,g in ((.031,.22),(.047,.2),(.083,.17),(.131,.13),(.211,.1),(.317,.07)):   # room
    k=int(d*SR); w=np.zeros_like(x); w[k:]=x[:-k,::-1]; x=x+w*g
x=x[:N]; f=int(.5*SR); x[-f:]*=np.linspace(1,0,f)[:,None]
x=np.tanh(x/np.percentile(np.abs(x),99.7)*.95)*.89
w=wave.open(sys.argv[1],'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x*32767).astype('<i2').tobytes())
