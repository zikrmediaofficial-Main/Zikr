import subprocess, sys, os, shutil
sys.path.insert(0,'/tmp/zikr_promo')
import render
LIB='/downloads/zikr-promo-library'
def cut(nm):
    tmp=f'/tmp/render-out/zikr-promo-{nm}.mp4'
    os.makedirs('/tmp/render-out',exist_ok=True)
    render.build(nm,tmp)
    silent=f'/downloads/zikr-promo-{nm}-silent.mp4'
    mixed=f'/downloads/zikr-promo-{nm}.mp4'
    shutil.copyfile(tmp,silent)
    bed=f'/tmp/aud4/bed-{nm}.m4a'
    subprocess.run(['ffmpeg','-v','error','-y','-i',tmp,'-i',bed,'-map','0:v:0','-map','1:a:0',
                    '-c:v','copy','-c:a','aac','-b:a','160k','-ar','48000','-shortest',mixed],check=True)
    for f in (silent,mixed):
        shutil.copyfile(f, os.path.join(LIB, os.path.basename(f)))
    d=subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',mixed],capture_output=True,text=True).stdout.strip()
    print(f'{nm}: mixed {d}s {os.path.getsize(mixed)} bytes')
if __name__=='__main__':
    for nm in sys.argv[1:]: cut(nm)
