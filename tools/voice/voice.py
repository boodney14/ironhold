#!/usr/bin/env python3
"""Spoken lines and creature sounds of the game (ElevenLabs), and their mastering.
  voice.py gen [who[:event]] [--redo KEY,..]   raw takes for lines.txt into RAW (existing takes are kept; costs credits)
  voice.py fx                                  creature sounds (sound-generation endpoint)
  voice.py master                              RAW -> sfx/<lang>/*.mp3, sfx/fx/*.mp3 (trim, voice effect, level, mono mp3), prints measurements
  voice.py stt [KEY,..]                        transcribes the mastered lines and compares them with lines.txt (costs credits)
  voice.py sampler OUTDIR                      one mp3 per language with every line in order, and the list
KEY = hu/captain_start_1. The key is read from ~/marveen/store/.elevenlabs-key and never printed. RAW = $NKG_RAW."""
import difflib, json, os, re, subprocess, sys, urllib.request, urllib.error, uuid
import numpy as np
HERE=os.path.dirname(os.path.abspath(__file__)); SFX=os.path.normpath(os.path.join(HERE,'../../sfx'))
RAW=os.environ.get('NKG_RAW','/mnt/e/zoe/ironhold-art/heroes/voice_raw'); API='https://api.elevenlabs.io'; SR=44100
VOICES={ 'captain':'pNInz6obpgDQGcFmaJgB','archer':'FGY2WhTYpPnrIDTdsKH5','mage':'pqHfZKP75CvOlQylNhV4',   # Adam, Laura, Bill
  'warlord':'SOYHLrjzK2X1ezoPC6cr','jarl':'N2lVS1w4EtoT3dr4eOWO','nightking':'nPczCjzI2devNBz1zQrb' }       # Harry, Callum, Brian (all premade)
TAG={ 'ability':'[shouts] ','fall':'[weakly] ','death':'[dying] ' }
# pitch factor (< 1: deeper, and a little slower) and extra filters: the bosses sound bigger than a man
FX={ 'warlord':(0.72,''),'jarl':(0.78,'aecho=0.8:0.7:45|80:0.22|0.12'),'nightking':(0.84,'aecho=0.8:0.75:70|140:0.32|0.2') }
CREATURES={ # name: (seconds, prompt)
 'ogre_in':(1.6,'huge ogre monster roar, deep, guttural, short, game creature sound'),
 'ogre_out':(1.5,'huge ogre monster dying groan, deep falling grunt, then a heavy body thud'),
 'golem_in':(1.7,'stone golem awakening, grinding rocks and a deep stone rumble growl, short'),
 'golem_out':(1.6,'stone golem collapsing into rubble and sand, rocks crumbling, short'),
 'ram_in':(1.7,'heavy wooden siege ram rolling, creaking wood and iron chains, short'),
 'ram_out':(1.4,'big wooden siege engine breaking apart, wood splintering crash, short'),
 'wraith_in':(1.6,'icy ghost wraith eerie shriek with frozen wind, short, game creature'),
 'wraith_out':(1.5,'ghost wraith dissolving, fading icy wail and shattering ice, short') }

def lines():
    out=[]; n={}
    for l in open(os.path.join(HERE,'lines.txt'),encoding='utf-8'):
        if l.startswith('#') or not l.strip(): continue
        who,ev,mood,hu,en=l.rstrip('\n').split('|'); n[who,ev]=n.get((who,ev),0)+1
        out.append(dict(who=who,ev=ev,mood=mood,hu=hu,en=en,f=f'{who}_{ev}_{n[who,ev]}'))
    return out
def call(path,data,ctype='application/json'):
    key=open(os.path.expanduser('~/marveen/store/.elevenlabs-key')).read().strip()
    r=urllib.request.Request(API+path,data=data,headers={'xi-api-key':key,'Content-Type':ctype},method='POST')
    try:
        with urllib.request.urlopen(r,timeout=180) as f: return f.read()
    except urllib.error.HTTPError as e: sys.exit(f'HTTP {e.code}: '+e.read()[:300].decode(errors='replace'))
def save(f,b):
    os.makedirs(os.path.dirname(f),exist_ok=True)
    with open(f,'wb') as o: o.write(b)
def decode(f,af=None):
    p=subprocess.run(['ffmpeg','-v','error','-i',f]+(['-af',af] if af else [])+['-ac','1','-ar',str(SR),'-f','f32le','-'],capture_output=True,check=True)
    return np.frombuffer(p.stdout,np.float32).copy()
def rms(x,win=0.02):
    w=int(SR*win); m=len(x)//w; return np.sqrt((x[:m*w].reshape(m,w)**2).mean(1)+1e-12)
def db(v): return 20*np.log10(max(v,1e-9))
def active(x): e=rms(x); return e>max(e.max()*0.035,10**(-50/20))
def level(x): return np.sqrt((rms(x)[active(x)]**2).mean())

def master(x,fade=0.05,maxs=None):
    a=np.flatnonzero(active(x)); w=int(SR*0.02); x=x[max(0,a[0]*w-int(SR*0.03)):min(len(x),(a[-1]+1)*w+int(SR*0.10))]
    if maxs: x=x[:int(SR*maxs)]
    else: # a pause inside a line is at most 0.44 s
        act=active(x); keep=np.ones(len(act),bool); r=0
        for i,q in enumerate(act):
            r=0 if q else r+1
            if r>22: keep[i-11]=False
        x=np.concatenate([x[:len(act)*w].reshape(-1,w)[keep].ravel(),x[len(act)*w:]])
    x=x*(10**(-17/20)/level(x))
    t,c=0.5,0.85; h=np.abs(x)>t; x[h]=np.sign(x[h])*(t+(c-t)*np.tanh((np.abs(x[h])-t)/(c-t))) # soft knee, ceiling -1.4 dBFS
    k=int(SR*fade); x[-k:]*=np.linspace(1,0,k); k=int(SR*0.004); x[:k]*=np.linspace(0,1,k); return x
def encode(x,out,br='48k'):
    os.makedirs(os.path.dirname(out),exist_ok=True)
    subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(SR),'-ac','1','-i','-','-ac','1','-ar','32000','-c:a','libmp3lame','-b:a',br,
      '-map_metadata','-1','-id3v2_version','0',out],input=x.astype(np.float32).tobytes(),check=True)
def longest(v):
    m=r=0
    for q in v: r=0 if q else r+1; m=max(m,r)
    return m*0.02
def report(name,f):
    x=decode(f); e=active(x); on=np.flatnonzero(e); lead=on[0]*0.02; mid=longest(e[on[0]:on[-1]+1]); lv=db(level(x)); pk=db(np.abs(x).max()); d=len(x)/SR
    warn=' '.join(w for w,b in [('LONG',d>5),('SHORT',d<0.5),('QUIET',lv<-20),('CLIP',pk>-0.3),('PAUSE',mid>0.8),('LEAD',lead>0.12)] if b)
    print(f'{name:28s} {d:5.2f}s  level {lv:6.1f} dB  peak {pk:5.1f} dB  longest pause {mid:4.2f}s  {os.path.getsize(f):6d} B  {warn}')

def gen(sel,redo):
    for l in lines():
        for lang in ('hu','en'):
            key=f'{lang}/{l["f"]}'; f=f'{RAW}/{key}.mp3'
            if redo and key not in redo: continue
            if sel and not (l['who']+':'+l['ev']).startswith(sel): continue
            if os.path.exists(f) and not redo: continue
            b=call(f'/v1/text-to-speech/{VOICES[l["who"]]}?output_format=mp3_44100_128',json.dumps({ 'text':TAG.get(l['ev'],'')+l[lang],
              'model_id':'eleven_v3','language_code':lang,'voice_settings':{ 'stability':0.5,'similarity_boost':0.8,'use_speaker_boost':True } }).encode())
            save(f,b); print(key,len(b),flush=True)
def fx():
    for k,(s,p) in CREATURES.items():
        f=f'{RAW}/fx/{k}.mp3'
        if not os.path.exists(f): save(f,call('/v1/sound-generation',json.dumps({ 'text':p,'duration_seconds':s,'prompt_influence':0.5 }).encode())); print(k,flush=True)
def do_master():
    tot=0
    for lang in ('hu','en'):
        for l in lines():
            r=f'{RAW}/{lang}/{l["f"]}.mp3'
            if not os.path.exists(r): print('MISSING',r); continue
            p,ex=FX.get(l['who'],(1,'')); af=','.join(x for x in [f'asetrate={int(SR*p)},aresample={SR},atempo={p**-0.7:.3f}' if p!=1 else '','highpass=f=70',ex] if x)
            o=f'{SFX}/{lang}/{l["f"]}.mp3'; encode(master(decode(r,af),0.12 if ex else 0.05),o); report(f'{lang}/{l["f"]}',o); tot+=os.path.getsize(o)
    for k in CREATURES:
        r=f'{RAW}/fx/{k}.mp3'
        if os.path.exists(r): o=f'{SFX}/fx/{k}.mp3'; encode(master(decode(r,'highpass=f=45'),0.25,1.8),o); report('fx/'+k,o); tot+=os.path.getsize(o)
    print('total bytes',tot)
def stt(only):
    norm=lambda s:re.sub(r'[^\w]+',' ',re.sub(r'[\[(][^\])]*[\])]','',s).lower()).strip(); bad=0
    for lang in ('hu','en'):
        for l in lines():
            key=f'{lang}/{l["f"]}'
            if only and key not in only: continue
            b=uuid.uuid4().hex; body=b''.join(f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode() for k,v in [('model_id','scribe_v1'),('language_code',lang),('tag_audio_events','false')])
            with open(f'{SFX}/{key}.mp3','rb') as f: au=f.read()
            body+=f'--{b}\r\nContent-Disposition: form-data; name="file"; filename="a.mp3"\r\nContent-Type: audio/mpeg\r\n\r\n'.encode()+au+f'\r\n--{b}--\r\n'.encode()
            t=json.loads(call('/v1/speech-to-text',body,'multipart/form-data; boundary='+b))['text']; q=difflib.SequenceMatcher(None,norm(l[lang]),norm(t)).ratio()
            bad+=q<0.9; print(f'{q:.2f} {"  " if q>=0.9 else "??"} {key:26s} {l[lang]}   <- {t}',flush=True)
    print('below 0.9:',bad)
def sampler(out):
    EV={ 'start':'választás / csata kezdete','move':'küldés az útra','ability':'képesség','level':'szintlépés','fall':'elesik','arrive':'megérkezik','death':'halála' }
    WHO={ 'captain':'KAPITÁNY (Vasvári Szilárd)','archer':'VADÁSZNŐ (Sólymos Boróka)','mage':'GARABONCIÁS (Dérvári Ambrus)','warlord':'HADVEZÉR','jarl':'JÉGJARL','nightking':'ÉJKIRÁLY' }
    for lang in ('hu','en'):
        parts=[]; t=0; txt=[]; last=lev=None
        for l in lines():
            x=decode(f'{SFX}/{lang}/{l["f"]}.mp3'); gap=1.4 if last!=l['who'] else 0.55
            if last: parts.append(np.zeros(int(SR*gap),np.float32)); t+=gap
            if last!=l['who']: txt.append('\n== '+WHO[l['who']]+' =='); lev=None
            if lev!=l['ev']: txt.append(EV[l['ev']]+':'); lev=l['ev']
            txt.append(f'  {int(t//60)}:{int(t%60):02d}  [{"komoly" if l["mood"]=="s" else "vicces"}]  {l[lang]}'); parts.append(x); t+=len(x)/SR; last=l['who']
        subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(SR),'-ac','1','-i','-','-c:a','libmp3lame','-b:a','96k',f'{out}/hangok-{lang}.mp3'],input=np.concatenate(parts).tobytes(),check=True)
        with open(f'{out}/hangok-{lang}.txt','w',encoding='utf-8') as f:
            f.write(f'Minden mondat sorrendben ({lang.upper()}), összesen {int(t//60)}:{int(t%60):02d}. Az idő a hangfájlban a mondat kezdete.\n'+'\n'.join(txt)+'\n')

if __name__=='__main__':
    cmd,a=sys.argv[1],sys.argv[2:]
    if cmd=='gen': gen(a[0] if a and a[0]!='--redo' else '',a[a.index('--redo')+1].split(',') if '--redo' in a else [])
    elif cmd=='fx': fx()
    elif cmd=='master': do_master()
    elif cmd=='stt': stt(a[0].split(',') if a else None)
    elif cmd=='sampler': sampler(a[0])
