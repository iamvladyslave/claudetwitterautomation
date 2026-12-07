# Карта звука видео: темп, сильные удары (время), громкость по секундам. Нужен numpy.
#   python3 tools/audio-map.py <путь без .mp4> [...]
import sys,subprocess,numpy as np
for n in sys.argv[1:]:
    raw=subprocess.run(['ffmpeg','-v','error','-i',n+'.mp4','-ac','1','-ar','22050','-f','f32le','-'],capture_output=True).stdout
    x=np.frombuffer(raw,dtype=np.float32); sr=22050
    if len(x)==0 or np.abs(x).max()<1e-4: print(n,'SILENT, peak',float(np.abs(x).max()) if len(x) else 0); continue
    hop=512; win=1024
    fr=np.lib.stride_tricks.sliding_window_view(x,win)[::hop]*np.hanning(win)
    S=np.abs(np.fft.rfft(fr,axis=1))
    flux=np.maximum(S[1:]-S[:-1],0).sum(1); flux=flux/ (flux.max()+1e-9)
    t=np.arange(len(flux))*hop/sr
    # onsets: local peaks above adaptive threshold
    on=[]
    for i in range(3,len(flux)-3):
        loc=flux[max(0,i-20):i+20]
        if flux[i]==loc.max() and flux[i]>loc.mean()*2.5 and flux[i]>0.12:
            if not on or t[i]-on[-1][0]>0.18: on.append((t[i],flux[i]))
    # tempo via autocorrelation of flux
    f=flux-flux.mean(); ac=np.correlate(f,f,'full')[len(f)-1:]
    lo=int(60/180*sr/hop); hi=int(60/70*sr/hop); lag=lo+np.argmax(ac[lo:hi]); bpm=60/(lag*hop/sr)
    rms=np.sqrt((fr**2).mean(1)); db=20*np.log10(rms+1e-9)
    lowE=S[:, :int(150/(sr/win))].sum()/S.sum(); hiE=S[:, int(4000/(sr/win)):].sum()/S.sum()
    print(f"== {n}: dur {len(x)/sr:.2f}s peak {np.abs(x).max():.2f} bpm~{bpm:.0f} low<150Hz {lowE:.2f} high>4k {hiE:.2f}")
    print('  strong onsets:',' '.join(f"{a:.2f}{'!' if b>0.5 else ''}" for a,b in on))
    sec=[f"{db[int(s*sr/hop):int((s+1)*sr/hop)].mean():.0f}" for s in range(int(len(x)/sr))]
    print('  dB per sec:',' '.join(sec))
