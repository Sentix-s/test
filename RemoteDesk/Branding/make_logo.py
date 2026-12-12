"""Generates the RemoteDesk logo (PNG + ICO) used by the Windows host and the iOS app.
Run: python3 Branding/make_logo.py   (requires Pillow)"""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).parent
S = 2048  # supersampled canvas


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def logo(opaque_bg=False):
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    # diagonal gradient #3D6BFF -> #8A5CFF
    grad = Image.new("RGBA", (S, S))
    gp = grad.load()
    c1, c2 = (61, 107, 255), (138, 92, 255)
    for y in range(S):
        for x in range(0, S, 4):
            c = lerp(c1, c2, (x + y) / (2 * S))
            for dx in range(4):
                gp[x + dx, y] = c + (255,)
    mask = Image.new("L", (S, S), 0)
    r = int(S * 0.225)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], radius=r, fill=255)
    if opaque_bg:
        img = grad.copy()
    else:
        img.paste(grad, (0, 0), mask)
    d = ImageDraw.Draw(img)
    white = (255, 255, 255, 255)
    # monitor outline
    m = [int(S * 0.20), int(S * 0.24), int(S * 0.80), int(S * 0.66)]
    d.rounded_rectangle(m, radius=int(S * 0.05), outline=white, width=int(S * 0.055))
    # stand
    d.rounded_rectangle([int(S * 0.43), int(S * 0.66), int(S * 0.57), int(S * 0.74)], radius=int(S * 0.01), fill=white)
    d.rounded_rectangle([int(S * 0.33), int(S * 0.73), int(S * 0.67), int(S * 0.785)], radius=int(S * 0.027), fill=white)
    # cursor arrow (remote pointer) bottom-right overlapping the screen
    ox, oy, k = S * 0.47, S * 0.31, S * 0.0052
    pts = [(0, 0), (0, 52), (13, 40), (22, 60), (31, 56), (22, 37), (39, 37)]
    arrow = [(ox + x * k, oy + y * k) for x, y in pts]
    shadow = [(x + S * 0.012, y + S * 0.012) for x, y in arrow]
    d.polygon(shadow, fill=(30, 20, 90, 140))
    d.polygon(arrow, fill=white)
    return img


main = logo()
main.resize((1024, 1024), Image.LANCZOS).save(OUT / "logo-1024.png")
main.resize((256, 256), Image.LANCZOS).save(OUT / "logo-256.png")
ico_sizes = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
main.resize((256, 256), Image.LANCZOS).save(OUT / "remotedesk.ico", sizes=ico_sizes)
# iOS app icon: square, no transparency (iOS applies its own mask)
logo(opaque_bg=True).convert("RGB").resize((1024, 1024), Image.LANCZOS).save(OUT / "app-icon-ios-1024.png")
print("ok")
