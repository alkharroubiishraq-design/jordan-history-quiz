# python3 sfx.py out/mix.wav [voice.wav]  -- synthesises every effect; no third-party samples
import json,sys,wave,numpy as np
SR=48000;rng=np.random.default_rng(3);sc=json.load(open("scenes.json"));T=0
for s in sc:s["t0"]=T;T+=s["dur"]
N=int(T*SR);mix=np.zeros(N+SR*3)
def put(t,x,g):
    i=int(t*SR)
    if i<0:return
    n=min(len(x),len(mix)-i);mix[i:i+n]+=x[:n]*g
def noise(d,lo,hi):
    n=int(d*SR);f=np.fft.rfft(rng.standard_normal(n));q=np.fft.rfftfreq(n,1/SR);f*=1/(1+(lo/np.maximum(q,1))**4)/(1+(q/hi)**4);x=np.fft.irfft(f,n);return x/np.abs(x).max()
def env(d,a=.05,r=.3):
    t=np.arange(int(d*SR))/SR;return np.clip(t/a,0,1)*np.clip((d-t)/r,0,1)
def bed(t,d,lo,hi,g,a=.4,r=.6):put(t,noise(d,lo,hi)*env(d,a,r),g)
def tone(fs,d,k):
    t=np.arange(int(d*SR))/SR;return sum(np.sin(6.2832*f*t)/(i+1) for i,f in enumerate(fs))*np.exp(-t*k)*np.clip(t/.002,0,1)
thud=lambda f=150:tone([f,f*1.7],.18,32);click=lambda:tone([2100,3300],.09,60);clank=lambda:tone([620,1470,2360],.5,11)
def motor(t,d,f0,f1,g):
    n=int(d*SR);k=np.linspace(0,1,n);f=f0+(f1-f0)*np.minimum(1,k*1.7)**1.3;ph=np.cumsum(f)/SR*6.2832;put(t,(np.sin(ph)+.5*np.sin(2*ph)+.25*np.sin(3*ph))*env(d,.4,.6),g)
def whoosh(t):
    d=1.1;put(t-d/2,noise(d,250,1500)*np.sin(np.linspace(0,np.pi,int(d*SR)))**2,.16)
S=[s["t0"] for s in sc];Dd=[s["dur"] for s in sc]
for t in S[1:]:whoosh(t)
for i in range(60):put(S[0]+.6+i/60*Dd[0]*.7,thud(130+rng.random()*160),.07)
bed(S[1]+.1,1.4,500,3000,.05);bed(S[1]+1.3,3,2500,8000,.09)
for i in range(32):put(S[1]+2.4+rng.random()*2.6,thud(110+rng.random()*80),.08)
for i in range(6):put(S[2]+.15+i*.08,click(),.06)
bed(S[2]+.4,Dd[2]-.3,180,1100,.13,1);bed(S[3]+.3,Dd[3]-.2,1500,9000,.09)
for i in range(5):put(S[3]+.05+i*.13,click(),.05)
motor(S[4]+.1,Dd[4],38,95,.07);bed(S[4]+1.6,Dd[4]-1.8,200,2600,.12);put(S[4]+.95,thud(240),.25)
motor(S[5]+.1,Dd[5],42,42,.05);bed(S[5]+.2,Dd[5]-.2,60,380,.1)
for i in range(16):put(S[5]+1.8+i*.19,tone([420+rng.random()*500],.12,38),.06)
for i in range(21):put(S[6]+.5+i*.025,click(),.025)
for i in range(18):put(S[6]+1.3+2.3*(i/18),click(),.035)
put(S[6]+3.5,clank(),.1)
motor(S[7]+.1,Dd[7],50,210,.06);bed(S[7]+.4,Dd[7]-.4,300,1800,.05,1.5)
for i in range(3):put(S[7]+3.8+i*.35,tone([660+i*110],.3,14),.08)
for i in range(4):put(S[8]+.55*(i+1),tone([900+i*60],.15,28),.08)
put(S[8]+4.2,tone([1760,2640],1.4,4),.09)
bed(S[9]+.2,2.4,350,1700,.09,.1,.3);put(S[9]+3.4,clank(),.13);put(S[9]+4.15,tone([520],.2,22),.12);put(S[9]+5.2,tone([392,494,587,784],2.6,1.5),.07)
mix=mix[:N];mix/=max(1,np.abs(mix).max()/.5)
if len(sys.argv)>2:
    w=wave.open(sys.argv[2]);v=np.frombuffer(w.readframes(w.getnframes()),"<i2").reshape(-1,w.getnchannels()).mean(1)/32768;v=np.interp(np.arange(int(len(v)*SR/w.getframerate()))*w.getframerate()/SR,np.arange(len(v)),v);v=np.pad(v,(0,max(0,N-len(v))))[:N];v*=.8/np.abs(v).max()
    e=np.convolve(np.abs(v),np.ones(4800)/4800,"same");mix=mix*(1-.55*np.clip(e*12,0,1))+v
o=wave.open(sys.argv[1],"wb");o.setnchannels(1);o.setsampwidth(2);o.setframerate(SR);o.writeframes((np.clip(mix,-.98,.98)*32767).astype("<i2").tobytes());o.close();print("audio",T,"s")
