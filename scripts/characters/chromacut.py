import sys, numpy as np
from PIL import Image, ImageFilter

def cut(src, dst, thresh=110.0, floor=16.0, feather=0.6, verbose=True):
    im = Image.open(src).convert('RGB')
    a = np.asarray(im).astype(np.float32)
    # estimate the flat ground colour from the top-left corner patch
    patch = a[2:22, 2:22].reshape(-1, 3)
    bg = np.median(patch, axis=0)
    d = np.sqrt(((a - bg) ** 2).sum(axis=-1))
    alpha = np.clip((d - floor) / thresh, 0.0, 1.0)
    R, G, B = a[..., 0], a[..., 1], a[..., 2]
    band = (alpha > 0.02) & (alpha < 0.98)
    # despill: pull magenta out of the semi-transparent rim only
    cap = G * 1.2 + 45.0
    R2 = np.where(band & (R > cap), cap, R)
    B2 = np.where(band & (B > cap), cap, B)
    out = np.stack([R2, G, B2, alpha * 255.0], axis=-1).astype(np.uint8)
    img = Image.fromarray(out, 'RGBA')
    if feather:
        img.putalpha(img.getchannel('A').filter(ImageFilter.GaussianBlur(feather)))
    img.save(dst, 'PNG')
    if verbose:
        arr = np.asarray(img)
        op = arr[..., 3] > 8
        rows = np.where(op.any(axis=1))[0]; cols = np.where(op.any(axis=0))[0]
        print(dst, img.size, 'bg', bg.round(1), 'bbox rows', rows.min(), rows.max(), 'cols', cols.min(), cols.max(),
              'corner alpha', arr[2,2,3], arr[-2,-2,3])

if __name__ == '__main__':
    cut(sys.argv[1], sys.argv[2])
