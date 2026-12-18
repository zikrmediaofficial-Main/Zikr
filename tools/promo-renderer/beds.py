import subprocess, json, os, sys
D='/tmp/aud3'
SPEC = {
 'tafsir':   (['038029','038030'], 17.8, 4.4, 0.2),
 'adhkar':   (['033041','033042','033043'], 18.9, 4.0, 0.2),
 'hadith':   (['003031','003032'], 21.0, 4.4, 0.2),
 'videos':   (['007204','007205'], 17.0, 4.0, 0.2),
 'articles': (['096001','096002','096003'], 17.8, 4.4, 0.2),
 'app':      (['013028','013029'], 18.9, 4.0, 0.2),
}
def dur(f):
    return float(subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',f],capture_output=True,text=True).stdout)
for name,(ay, total, first_end, gap) in SPEC.items():
    files=[f'{D}/{a}.mp3' for a in ay]
    ins=[]
    for f in files: ins += ['-i', f]
    cat = ''.join(f'[{i}:a]' for i in range(len(files)))
    ds = total - 1.6
    duck_a = first_end + gap
    duck_b = total - 5.2
    filt = (f'{cat}concat=n={len(files)}:v=0:a=1[cat];'
            f'[cat]apad=whole_dur={total}[p];'
            f'[p]atrim=0:{total},asetpts=N/SR/TB,'
            f'afade=t=in:st=0:d=0.7,afade=t=out:st={ds}:d=1.6,'
            f"volume='if(between(t,{duck_a},{duck_b}),0.708,1)':eval=frame[out]")
    tmp=f'{D}/bed-{name}-pre.wav'
    subprocess.run(['ffmpeg','-v','error','-y']+ins+['-filter_complex',filt,'-map','[out]','-ar','48000','-ac','1',tmp],check=True)
    mx = subprocess.run(['ffmpeg','-hide_banner','-nostats','-i',tmp,'-af','volumedetect','-f','null','-'],capture_output=True,text=True).stderr
    peak = float([l for l in mx.splitlines() if 'max_volume' in l][0].split('max_volume:')[1].split('dB')[0])
    gain = -22.0 - peak
    out=f'/tmp/aud3/bed-{name}.m4a'
    subprocess.run(['ffmpeg','-v','error','-y','-i',tmp,'-af',f'volume={gain:.2f}dB','-c:a','aac','-b:a','160k',out],check=True)
    mx2 = subprocess.run(['ffmpeg','-hide_banner','-nostats','-i',out,'-af','volumedetect','-f','null','-'],capture_output=True,text=True).stderr
    pk = [l for l in mx2.splitlines() if 'max_volume' in l][0].split('max_volume:')[1].strip()
    mn = [l for l in mx2.splitlines() if 'mean_volume' in l][0].split('mean_volume:')[1].strip()
    print(f'{name}: ayahs {ay} total {total}s peak {pk} mean {mn} duck {duck_a:.1f}-{duck_b:.1f}')
