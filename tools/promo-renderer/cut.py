"""Render one promo, mix its bed, and write the mixed file and the silent master.

Everything this reads lives inside this directory: the scene code next to it and
the ten beds in beds/. Everything it writes goes to the promo directory, which
defaults to public/promos in this repository and can be moved with
PROMO_OUT_DIR.

The beds are committed audio, not build products. Each one is cut from the
bundled CC0 chapter recording named in the item's entry in
src/features/promos/data/promo-library.json; see README.md.
"""
import os, shutil, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import render

REPO = os.path.dirname(os.path.dirname(HERE))
OUT = os.environ.get('PROMO_OUT_DIR') or os.path.join(REPO, 'public', 'promos')
BEDS = os.path.join(HERE, 'beds')


def cut(nm, out=OUT):
    bed = os.path.join(BEDS, f'bed-{nm}.m4a')
    if not os.path.exists(bed):
        raise SystemExit(f'no bed for {nm!r}: {bed} is missing')
    os.makedirs(out, exist_ok=True)
    work = tempfile.mkdtemp(prefix='promo-cut-')
    try:
        tmp = os.path.join(work, f'zikr-promo-{nm}.mp4')
        render.build(nm, tmp)
        silent = os.path.join(out, f'zikr-promo-{nm}-silent.mp4')
        mixed = os.path.join(out, f'zikr-promo-{nm}.mp4')
        shutil.copyfile(tmp, silent)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', tmp, '-i', bed,
                        '-map', '0:v:0', '-map', '1:a:0',
                        '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000',
                        '-shortest', mixed], check=True)
        d = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration',
                            '-of', 'csv=p=0', mixed],
                           capture_output=True, text=True).stdout.strip()
        print(f'{nm}: mixed {d}s {os.path.getsize(mixed)} bytes -> {mixed}')
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == '__main__':
    for nm in sys.argv[1:]:
        cut(nm)
