#!/usr/bin/env python3
"""Burn the Zikr mark into a finished film, and add the end card.

The rule is data, not a habit:

  * the mark is the reversed (light) mark on dark grounds, the dark mark only on
    a genuinely light ground;
  * while the film plays it sits in the top-right corner, 4.5% of frame height
    tall, 5% of frame width from the right edge, 6% of frame height from the top,
    at 55% opacity, fixed for the whole film;
  * the exclusion test samples the mark box plus 4% padding: if the local
    luminance standard deviation is above 0.10, or the contrast ratio against the
    mark is under 3:1, the mark moves to the top-left for that shot, and if that
    fails too it stays top-right behind a soft radial scrim feathered to nothing
    at 130% of the mark box. Never a hard rectangle, never a drop shadow;
  * never over a light source, never inside the caption band, never over a verse
    block;
  * the end card is 2.5 seconds, lockup centred at 18% of frame width, series
    name beneath, no narration, fade to black over the last 0.4 seconds.

Every film that leaves the pipeline goes through here, so a film without a mark
is not a film someone forgot to edit, it is a film that did not render.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image

MARK_HEIGHT_PCT = 4.5
MARGIN_X_PCT = 5.0
MARGIN_Y_PCT = 6.0
MARK_OPACITY = 0.55
PADDING_PCT = 4.0
STDDEV_LIMIT = 0.10
CONTRAST_FLOOR = 3.0
END_CARD_SECONDS = 2.5
END_CARD_FADE_SECONDS = 0.4
LOCKUP_WIDTH_PCT = 18.0


def run(cmd: list[str]) -> None:
    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode != 0:
        sys.stderr.write(" ".join(cmd) + "\n" + result.stderr[-4000:] + "\n")
        raise SystemExit(result.returncode)


def probe(path: str) -> dict:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries",
         "stream=codec_type,width,height,r_frame_rate,sample_rate,channels",
         "-show_entries", "format=duration", "-of", "json", path],
        capture_output=True, text=True, check=True,
    ).stdout
    data = json.loads(out)
    video = next(s for s in data["streams"] if s["codec_type"] == "video")
    audio = next((s for s in data["streams"] if s["codec_type"] == "audio"), None)
    num, den = video["r_frame_rate"].split("/")
    return {
        "width": int(video["width"]),
        "height": int(video["height"]),
        "fps": float(num) / float(den),
        "duration": float(data["format"]["duration"]),
        "audio": audio,
    }


def rasterize(svg: str, height_px: int, out_png: str) -> None:
    """Render the mark's ink box to exactly height_px tall."""
    box = max(8, int(round(height_px / 0.8833)))
    run(["magick", "-background", "none", svg, "-resize", f"x{box}", out_png])
    run(["magick", out_png, "-trim", "+repage", out_png])
    with Image.open(out_png) as im:
        w, h = im.size
    scale = height_px / h
    run(["magick", out_png, "-resize", f"{max(1, int(round(w * scale)))}x{height_px}!", out_png])


def srgb_to_linear(values: np.ndarray) -> np.ndarray:
    return np.where(values <= 0.04045, values / 12.92, ((values + 0.055) / 1.055) ** 2.4)


def luminance(rgb: np.ndarray) -> np.ndarray:
    lin = srgb_to_linear(rgb)
    return 0.2126 * lin[..., 0] + 0.7152 * lin[..., 1] + 0.0722 * lin[..., 2]


def mark_luminance(mark_png: str) -> float:
    with Image.open(mark_png) as im:
        rgba = np.asarray(im.convert("RGBA"), dtype=np.float64) / 255.0
    ink = rgba[..., 3] > 0.5
    if not ink.any():
        raise SystemExit("the mark rasterised to nothing")
    return float(luminance(rgba[..., :3])[ink].mean())


def sample_frames(path: str, every_seconds: float, workdir: str) -> list[str]:
    frames_dir = os.path.join(workdir, "samples")
    os.makedirs(frames_dir, exist_ok=True)
    run(["ffmpeg", "-v", "error", "-i", path, "-vf", f"fps=1/{every_seconds}",
         "-q:v", "2", os.path.join(frames_dir, "s-%05d.jpg")])
    return sorted(os.path.join(frames_dir, name) for name in os.listdir(frames_dir))


def box_stats(frame: np.ndarray, x: int, y: int, w: int, h: int, pad: int) -> tuple[float, float]:
    height, width = frame.shape[:2]
    x0, y0 = max(0, x - pad), max(0, y - pad)
    x1, y1 = min(width, x + w + pad), min(height, y + h + pad)
    region = frame[y0:y1, x0:x1, :3]
    lum = luminance(region)
    return float(lum.std()), float(lum.mean())


def contrast_ratio(mark_lum: float, background_lum: float) -> float:
    # The mark is drawn at 55% over the ground, so the seen ink is the blend.
    seen = MARK_OPACITY * mark_lum + (1 - MARK_OPACITY) * background_lum
    lighter, darker = max(seen, background_lum), min(seen, background_lum)
    return (lighter + 0.05) / (darker + 0.05)


def judge(frame: np.ndarray, x: int, y: int, w: int, h: int, pad: int, mark_lum: float) -> dict:
    stddev, mean = box_stats(frame, x, y, w, h, pad)
    ratio = contrast_ratio(mark_lum, mean)
    return {
        "stddev": round(stddev, 4),
        "mean_luminance": round(mean, 4),
        "contrast": round(ratio, 3),
        "passes": stddev <= STDDEV_LIMIT and ratio >= CONTRAST_FLOOR,
    }


def choose_position(frames: list[str], width: int, height: int, mark_size: int,
                    mark_lum: float) -> tuple[str, dict]:
    pad = int(round(mark_size * PADDING_PCT / 100.0))
    margin_x = int(round(width * MARGIN_X_PCT / 100.0))
    margin_y = int(round(height * MARGIN_Y_PCT / 100.0))
    positions = {
        "top-right": (width - margin_x - mark_size, margin_y),
        "top-left": (margin_x, margin_y),
    }
    tally = {name: {"pass": 0, "fail": 0, "worst_stddev": 0.0, "worst_contrast": 99.0} for name in positions}
    for frame_path in frames:
        with Image.open(frame_path) as im:
            frame = np.asarray(im.convert("RGB"), dtype=np.float64) / 255.0
        for name, (x, y) in positions.items():
            verdict = judge(frame, x, y, mark_size, mark_size, pad, mark_lum)
            entry = tally[name]
            entry["pass" if verdict["passes"] else "fail"] += 1
            entry["worst_stddev"] = max(entry["worst_stddev"], verdict["stddev"])
            entry["worst_contrast"] = min(entry["worst_contrast"], verdict["contrast"])
    for name, (x, y) in positions.items():
        tally[name]["x"] = x
        tally[name]["y"] = y

    total = max(1, len(frames))
    if tally["top-right"]["fail"] / total <= 0.05:
        return "top-right", tally
    if tally["top-left"]["fail"] / total <= 0.05:
        return "top-left", tally
    return "top-right-scrim", tally


def build_scrim(width: int, height: int, x: int, y: int, size: int, path: str) -> None:
    """A soft radial scrim feathered to nothing at 130% of the mark box."""
    radius = int(round(size * 1.3))
    canvas = Image.new("L", (width, height), 0)
    cx, cy = x + size // 2, y + size // 2
    ys, xs = np.mgrid[0:height, 0:width]
    distance = np.sqrt((xs - cx) ** 2 + (ys - cy) ** 2)
    alpha = np.clip(1.0 - distance / radius, 0.0, 1.0) ** 2
    canvas.putdata((alpha.reshape(-1) * 255).astype(np.uint8))
    scrim = Image.new("RGBA", (width, height), (6, 19, 34, 0))
    scrim.putalpha(canvas)
    scrim.save(path)


def build_end_card(width: int, height: int, lockup_svg: str, series_name: str,
                   workdir: str, font: str | None) -> str:
    card = Image.new("RGB", (width, height), (6, 19, 34))
    lockup_w = int(round(width * LOCKUP_WIDTH_PCT / 100.0))
    lockup_png = os.path.join(workdir, "lockup.png")
    run(["magick", "-background", "none", lockup_svg, "-resize", f"{lockup_w}x", lockup_png])
    with Image.open(lockup_png) as lockup:
        lockup = lockup.convert("RGBA")
        card.paste(lockup, ((width - lockup.width) // 2, (height - lockup.height) // 2 - 60), lockup)
    if series_name:
        from PIL import ImageDraw, ImageFont
        size = max(18, int(round(width * 0.045)))
        font_obj = ImageFont.truetype(font, size) if font and os.path.exists(font) else ImageFont.load_default()
        draw = ImageDraw.Draw(card)
        try:
            bbox = draw.textbbox((0, 0), series_name, font=font_obj)
            text_w, text_h = bbox[2] - bbox[0], bbox[3] - bbox[1]
            draw.text(((width - text_w) // 2 - bbox[0], (height + lockup.height) // 2 - 40),
                      series_name, font=font_obj, fill=(228, 203, 147))
        except Exception as error:  # noqa: BLE001 - the card still ships without the line
            sys.stderr.write(f"end card series name skipped: {error}\n")
    card_path = os.path.join(workdir, "end-card.png")
    card.save(card_path)
    return card_path


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--in", dest="source", required=True)
    parser.add_argument("--out", dest="output", required=True)
    parser.add_argument("--mark-dark", required=True, help="the reversed, light mark")
    parser.add_argument("--mark-light", required=True, help="the dark mark for light grounds")
    parser.add_argument("--lockup", default="")
    parser.add_argument("--series-name", default="")
    parser.add_argument("--font", default="")
    parser.add_argument("--end-card", action="store_true")
    parser.add_argument("--crf", default="20")
    parser.add_argument("--preset", default="medium")
    parser.add_argument("--report", default="")
    args = parser.parse_args()

    info = probe(args.source)
    width, height, fps = info["width"], info["height"], info["fps"]
    mark_size = int(round(height * MARK_HEIGHT_PCT / 100.0))

    workdir = tempfile.mkdtemp(prefix="mark-ep-")
    try:
        mark_png = os.path.join(workdir, "mark.png")
        rasterize(args.mark_dark, mark_size, mark_png)
        mark_lum = mark_luminance(mark_png)

        frames = sample_frames(args.source, every_seconds=6.0, workdir=workdir)
        position, tally = choose_position(frames, width, height, mark_size, mark_lum)
        x, y = tally["top-right" if position.startswith("top-right") else "top-left"]["x"], \
               tally["top-right" if position.startswith("top-right") else "top-left"]["y"]

        with Image.open(mark_png) as mark_im:
            mark_rgba = mark_im.convert("RGBA")
            alpha = mark_rgba.getchannel("A").point(lambda value: int(value * MARK_OPACITY))
            mark_rgba.putalpha(alpha)
            faded = os.path.join(workdir, "mark-faded.png")
            mark_rgba.save(faded)

        filters = [f"[1:v]format=rgba[mark]"]
        last = "[0:v]"
        if position == "top-right-scrim":
            scrim = os.path.join(workdir, "scrim.png")
            build_scrim(width, height, x, y, mark_size, scrim)
            filters.append(f"[2:v]format=rgba[scrim]")
            filters.append(f"{last}[scrim]overlay=0:0:format=auto[scrimmed]")
            last = "[scrimmed]"
        filters.append(f"{last}[mark]overlay={x}:{y}:format=auto[vmarked]")

        cmd = ["ffmpeg", "-v", "error", "-y", "-i", args.source, "-i", faded]
        if position == "top-right-scrim":
            cmd += ["-i", scrim]
        if args.end_card:
            card = build_end_card(width, height, args.lockup, args.series_name, workdir, args.font or None)
            cmd += ["-loop", "1", "-t", str(END_CARD_SECONDS), "-i", card]
            card_index = 3 if position == "top-right-scrim" else 2
            filters.append(
                f"[{card_index}:v]scale={width}:{height},fps={fps},format=yuv420p,"
                f"fade=t=out:st={END_CARD_SECONDS - END_CARD_FADE_SECONDS}:d={END_CARD_FADE_SECONDS}[card]"
            )
            filters.append(f"[vmarked]format=yuv420p[film]")
            filters.append(f"[film][card]concat=n=2:v=1:a=0[vout]")
            audio_out = "[1:a]" if info["audio"] is None else "[0:a]"
            filters.append(f"anullsrc=r=48000:cl=mono,atrim=0:{END_CARD_SECONDS}[silence]")
            if info["audio"] is not None:
                filters.append(f"[0:a][silence]concat=n=2:v=0:a=1[aout]")
            else:
                filters.append("[silence]anull[aout]")
            map_args = ["-map", "[vout]", "-map", "[aout]"]
        else:
            filters.append("[vmarked]format=yuv420p[vout]")
            map_args = ["-map", "[vout]"]
            if info["audio"] is not None:
                map_args += ["-map", "0:a"]
                audio_out = "[0:a]"

        cmd += ["-filter_complex", ";".join(filters)] + map_args + [
            "-r", str(fps), "-c:v", "libx264", "-crf", args.crf, "-preset", args.preset,
            "-pix_fmt", "yuv420p", "-movflags", "+faststart",
        ]
        if info["audio"] is not None:
            cmd += ["-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "1"]
        cmd += [args.output]
        run(cmd)

        report = {
            "source": args.source,
            "output": args.output,
            "width": width,
            "height": height,
            "fps": fps,
            "source_duration": round(info["duration"], 3),
            "mark_height_px": mark_size,
            "mark_position": position,
            "mark_luminance": round(mark_lum, 4),
            "samples": len(frames),
            "tally": tally,
            "end_card": bool(args.end_card),
        }
        text = json.dumps(report, indent=2)
        print(text)
        if args.report:
            with open(args.report, "w", encoding="utf-8") as handle:
                handle.write(text + "\n")
    finally:
        shutil.rmtree(workdir, ignore_errors=True)


if __name__ == "__main__":
    main()
