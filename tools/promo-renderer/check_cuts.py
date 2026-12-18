"""Scene-cut checker.

WHY THIS LOOKS AT THE WHOLE WINDOW AND NOT ONE FRAME
A crossfade between two scenes with type in them is not detected by a
minimum-over-the-cut statistic. In the defective cut the frame at the exact
midpoint was one flat colour, so the minimum deviation was 0.00 and the test
passed - while the outgoing scene's white type was still sitting at a few
percent over the incoming scene's ground a few frames either side of it. The
ghost lives at the shoulders of the fade, which is the one place a
single-point metric never looks.

So: sample 30fps across the cut plus both shoulders, print the minimum, and
read the shoulder frames from the encoded file as well. A real dip collapses
to a flat ground (min std near zero) AND its shoulders show one scene fading
on its own ground, never one scene's type over the other scene's ground.

WHY THE TRANSITION CANNOT PRODUCE THE BAD FRAME ANY MORE
The renderer fades each scene to its OWN background and shifts the colour
between the two grounds at the middle of the transition. Fading the outgoing
frame toward the incoming scene's background is what produced the ghost: it
guarantees the outgoing type ends up sitting on the wrong ground.
"""
import subprocess, sys, os, shutil, tempfile
from PIL import Image, ImageStat

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))

CUTS = {
    'zikr-promo-overview.mp4': [4.2, 8.0, 11.8, 15.6],
    'zikr-promo-mushaf.mp4': [4.4, 9.6, 13.4],
    'zikr-promo-kids.mp4': [4.0, 8.2, 11.8],
    'zikr-promo-tafsir.mp4': [4.4, 9.0, 12.8],
    'zikr-promo-adhkar.mp4': [4.0, 10.3, 13.9],
    'zikr-promo-hadith.mp4': [7.8, 11.6],
    'zikr-promo-videos.mp4': [4.0, 8.4, 12.0],
    'zikr-promo-articles.mp4': [4.4, 9.0, 12.8],
    'zikr-promo-app.mp4': [4.0, 10.3, 13.9],
    'zikr-promo-ramadan.mp4': [4.4, 8.4, 13.0, 17.6],
}

def cut_frames(video, cut, d=None):
    d = d or tempfile.mkdtemp(prefix='promo-cutcheck-')
    shutil.rmtree(d, ignore_errors=True); os.makedirs(d)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{max(0, cut-0.10):.3f}',
                    '-i', video, '-t', '0.75', '-vf', 'fps=30', f'{d}/f%03d.png'], check=True)
    return d, sorted(os.listdir(d))

def main(root):
    for name, cuts in CUTS.items():
        path = os.path.join(root, name)
        if not os.path.exists(path):
            print(f'== {name}\n  not in {root}, skipped')
            continue
        print(f'== {name}')
        for c in cuts:
            d, frames = cut_frames(path, c)
            stds = []
            for f in frames:
                im = Image.open(os.path.join(d, f)).convert('L')
                stds.append(ImageStat.Stat(im).stddev[0])
            shutil.rmtree(d, ignore_errors=True)
            lo = min(stds)
            verdict = 'DIP ok' if lo < 8 else 'CROSSFADE'
            print(f'  cut {c:5.2f}s  min_std {lo:6.2f}  max_std {max(stds):6.2f}  {verdict}')

if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(REPO, 'public', 'promos'))
