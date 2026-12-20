"""Erzeugt ein Fake-Kamera-Video (y4m) mit einem EAN-13-Barcode für den Scanner-Test.
Aufruf: python3 e2e/make_barcode_video.py 400606708425 /tmp/barcode.y4m  (12 Ziffern, Prüfziffer wird berechnet)"""
import subprocess, sys, tempfile, os
from PIL import Image, ImageDraw, ImageFont

L = ["0001101","0011001","0010011","0111101","0100011","0110001","0101111","0111011","0110111","0001011"]
G = ["0100111","0110011","0011011","0100001","0011101","0111001","0000101","0010001","0001001","0010111"]
R = ["1110010","1100110","1101100","1000010","1011100","1001110","1010000","1000100","1001000","1110100"]
PARITY = ["LLLLLL","LLGLGG","LLGGLG","LLGGGL","LGLLGG","LGGLLG","LGGGLL","LGLGLG","LGLGGL","LGGLGL"]

def ean13(d12):
    s = sum(int(c) * (3 if i % 2 else 1) for i, c in enumerate(d12))
    code = d12 + str((10 - s % 10) % 10)
    bits = "101"
    for i, c in enumerate(code[1:7]):
        bits += (L if PARITY[int(code[0])][i] == "L" else G)[int(c)]
    bits += "01010"
    for c in code[7:]:
        bits += R[int(c)]
    return code, bits + "101"

code, bits = ean13(sys.argv[1])
out = sys.argv[2]
W, H, module = 1280, 720, 7
img = Image.new("RGB", (W, H), "white")
d = ImageDraw.Draw(img)
x0 = (W - len(bits) * module) // 2
for i, b in enumerate(bits):
    if b == "1":
        d.rectangle([x0 + i * module, 220, x0 + (i + 1) * module - 1, 500], fill="black")
d.text((x0, 520), code, fill="black")
with tempfile.TemporaryDirectory() as t:
    png = os.path.join(t, "f.png")
    img.save(png)
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-loop", "1", "-i", png, "-t", "3", "-r", "10", "-pix_fmt", "yuv420p", out], check=True)
print(code)
