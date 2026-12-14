"""Builds docs/portfolio/walkthrough.gif, the tour at the top of the README.

Run from the repo root:  python3 docs/portfolio/make_walkthrough.py
Needs Pillow. The screenshots are in docs/portfolio/shots.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = Path(__file__).parent
SHOTS = HERE / "shots"
W, H = 1200, 750
ORANGE = (255, 115, 0)
INK = (25, 25, 25)
MUTED = (102, 102, 102)
BG_TOP, BG_BOTTOM = (246, 248, 251), (232, 237, 243)

SLIDES = [
    ("Describe the app", "An owner says what they need in a sentence. The AI asks the rest.", "describe.png"),
    ("Choose a look", "Six styles, fonts and colours, previewed on a real dashboard.", "design.jpg"),
    ("Approve a costed plan", "The brief becomes build steps, each with a credit budget.", "plan.jpg"),
    ("The AI builds it in a sandbox", "One step at a time, in an isolated pod, against a Test database.", "build.jpg"),
    ("Nine gates check every version", "A step that fails is stopped, explained, and costs nothing.", "stopped.jpg"),
    ("A working app, in Test", "Real sign-in, data and rand totals, ready to try and share.", "app.jpg"),
    ("Publish to Live", "Code checks the release; a person reviews the first one.", "publish.png"),
    ("Run it safely", "Admin console: safety flags, reviews and a tamper-proof audit log.", "safety.jpg"),
]


def font(size, bold=False):
    # Helvetica Neue: index 0 regular, 1 bold on macOS.
    try:
        return ImageFont.truetype("/System/Library/Fonts/HelveticaNeue.ttc", size, index=1 if bold else 0)
    except OSError:
        return ImageFont.load_default()


def background():
    bg = Image.new("RGB", (W, H))
    d = ImageDraw.Draw(bg)
    for y in range(H):
        t = y / H
        d.line([(0, y), (W, y)], fill=tuple(int(a + (b - a) * t) for a, b in zip(BG_TOP, BG_BOTTOM)))
    return bg


def rounded(img, r):
    mask = Image.new("L", img.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, img.size[0] - 1, img.size[1] - 1], r, fill=255)
    out = img.convert("RGBA")
    out.putalpha(mask)
    return out


def slide(i):
    title, sub, name = SLIDES[i]
    canvas = background()
    d = ImageDraw.Draw(canvas)

    # Header: step pill, title, subtitle.
    pill = f"{i + 1} / {len(SLIDES)}"
    pf = font(18, True)
    pw = d.textlength(pill, font=pf) + 28
    d.rounded_rectangle([40, 32, 40 + pw, 64], 16, fill=ORANGE)
    d.text((54, 37), pill, font=pf, fill="white")
    d.text((40 + pw + 16, 29), title, font=font(32, True), fill=INK)
    d.text((40, 76), sub, font=font(20), fill=MUTED)

    # The screenshot, fitted into the stage under the header.
    box_w, box_h, top = W - 80, H - 150, 116
    shot = Image.open(SHOTS / name)
    transparent = shot.mode == "RGBA"
    shot.thumbnail((box_w, box_h), Image.LANCZOS)
    x = (W - shot.width) // 2
    if transparent:
        canvas.paste(shot, (x, top), shot)
    else:
        framed = rounded(shot.convert("RGB"), 12)
        shadow = Image.new("RGBA", (shot.width + 40, shot.height + 40), (0, 0, 0, 0))
        ImageDraw.Draw(shadow).rounded_rectangle([20, 24, shot.width + 20, shot.height + 24], 14, fill=(20, 30, 50, 60))
        shadow = shadow.filter(ImageFilter.GaussianBlur(10))
        canvas.paste(shadow, (x - 20, top - 20), shadow)
        canvas.paste(framed, (x, top), framed)
        ImageDraw.Draw(canvas).rounded_rectangle([x, top, x + shot.width - 1, top + shot.height - 1], 12, outline=(214, 220, 228))

    # Progress: one segment per slide.
    seg, gap = 40, 8
    total = len(SLIDES) * seg + (len(SLIDES) - 1) * gap
    sx = (W - total) // 2
    for k in range(len(SLIDES)):
        d.rounded_rectangle([sx + k * (seg + gap), H - 22, sx + k * (seg + gap) + seg, H - 16], 3,
                            fill=ORANGE if k <= i else (200, 207, 216))
    return canvas


def main():
    slides = [slide(i) for i in range(len(SLIDES))]
    frames, durations = [], []
    hold, fade_steps, fade_ms = 2500, 4, 60  # 8 x (2500 + 240) = about 22 s a loop
    for i, s in enumerate(slides):
        frames.append(s)
        durations.append(hold)
        nxt = slides[(i + 1) % len(slides)]
        for k in range(1, fade_steps + 1):
            frames.append(Image.blend(s, nxt, k / (fade_steps + 1)))
            durations.append(fade_ms)
    pal = [f.quantize(colors=256, method=Image.MEDIANCUT, dither=Image.NONE) for f in frames]
    out = HERE / "walkthrough.gif"
    pal[0].save(out, save_all=True, append_images=pal[1:], duration=durations, loop=0, optimize=True, disposal=1)
    print(out, round(out.stat().st_size / 1e6, 2), "MB", sum(durations) / 1000, "s")


if __name__ == "__main__":
    main()
