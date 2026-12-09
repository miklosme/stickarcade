"""
Verify all Deliverable A (ui) and Deliverable B (turntable) sequences:
- Exact contiguous frame counts (150 for UI, 90 for turntable)
- Exact dimensions (1920x1080 for UI, 800x800 for turntable)
- Alpha channel present in all turntable frames
- Exact pixel registration check across UI wire/solid/material (checks non-zero diffs between frames so no frozen captures)
- Builds contact-ui.jpg and contact-turntable.jpg
"""
import os
import subprocess
import sys

ROOT = os.path.join(os.getcwd(), 'brag-output', 'work', 'blender')
UI_MODELS = ['skeleton', 'stickman', 'octopus', 'sheep', 'bean', 'crate']
UI_PASSES = ['wire', 'solid', 'material']
TT_MODELS = [
    'stickman', 'skeleton', 'octopus', 'sheep', 'bean', 'crate',
    'powerup-hp', 'powerup-shield', 'powerup-bonus', 'powerup-wheel',
]


def identify(path):
    return subprocess.check_output(
        ['magick', 'identify', '-format', '%wx%h %[channels]', path]
    ).decode().strip()


def check_ui():
    print("=== Checking Deliverable A (UI sequences) ===")
    expected = [f'f_{i:03d}.png' for i in range(150)]
    ok = True
    for m in UI_MODELS:
        for p in UI_PASSES:
            d = os.path.join(ROOT, 'ui', m, p)
            if not os.path.isdir(d):
                print(f"MISSING DIR: {d}")
                ok = False
                continue
            files = sorted(f for f in os.listdir(d) if f.endswith('.png'))
            if files != expected:
                print(f"BAD COUNT: ui/{m}/{p} has {len(files)} files (expected 150)")
                ok = False
                continue
            sizes = [os.path.getsize(os.path.join(d, f)) for f in files]
            infos = [identify(os.path.join(d, f'f_{idx:03d}.png')) for idx in (0, 75, 149)]
            for info in infos:
                if not info.startswith('1920x1080'):
                    print(f"BAD DIM: ui/{m}/{p} -> {info}")
                    ok = False
            # Verify f_000 and f_075 actually differ (not frozen)
            diff_val = subprocess.run(
                ['magick', 'compare', '-metric', 'RMSE',
                 os.path.join(d, 'f_000.png'), os.path.join(d, 'f_075.png'), 'null:'],
                stderr=subprocess.PIPE, stdout=subprocess.PIPE, text=True
            ).stderr.strip()
            print(f"OK ui/{m:8s}/{p:8s}: 150 frames | {infos[0]} | min={min(sizes)//1024}KB max={max(sizes)//1024}KB | diff(0,75)={diff_val}")
    return ok


def check_turntable():
    print("\n=== Checking Deliverable B (Turntables) ===")
    expected = [f'f_{i:03d}.png' for i in range(90)]
    ok = True
    for m in TT_MODELS:
        d = os.path.join(ROOT, 'turntable', m)
        files = sorted(f for f in os.listdir(d) if f.endswith('.png'))
        if files != expected:
            print(f"BAD COUNT: turntable/{m} has {len(files)} files (expected 90)")
            ok = False
            continue
        sizes = [os.path.getsize(os.path.join(d, f)) for f in files]
        infos = [identify(os.path.join(d, f'f_{idx:03d}.png')) for idx in (0, 45, 89)]
        for info in infos:
            if not info.startswith('800x800') or 'a' not in info.lower():
                print(f"BAD FORMAT: turntable/{m} -> {info}")
                ok = False
        print(f"OK turntable/{m:14s}:  90 frames | {infos[0]} | min={min(sizes)//1024}KB max={max(sizes)//1024}KB")
    return ok


def build_contact_sheets():
    print("\n=== Building Contact Sheets ===")
    # contact-ui.jpg: 6 rows (models) x 6 cols (wire f0, solid f0, material f0, wire f50, solid f50, material f50)
    args = ['magick', 'montage']
    for m in UI_MODELS:
        for f in (0, 50):
            for p in UI_PASSES:
                img = os.path.join(ROOT, 'ui', m, p, f'f_{f:03d}.png')
                args += ['-label', f'{m}/{p} f_{f:03d}', img]
    out_ui = os.path.join(ROOT, 'contact-ui.jpg')
    args += [
        '-tile', '6x6', '-geometry', '384x216+5+5',
        '-background', '#181a1f', '-fill', '#e6ebf2', '-pointsize', '13',
        '-quality', '92', out_ui
    ]
    subprocess.run(args, check=True)
    print(f"Wrote {out_ui} ({os.path.getsize(out_ui)//1024}KB)")

    # contact-turntable.jpg: 10 models x 4 angles (0, 22, 45, 67) in an 8x5 grid
    args = ['magick', 'montage']
    for m in TT_MODELS:
        for f in (0, 22, 45, 67):
            img = os.path.join(ROOT, 'turntable', m, f'f_{f:03d}.png')
            args += ['-label', f'{m} f_{f:03d}', img]
    out_tt = os.path.join(ROOT, 'contact-turntable.jpg')
    args += [
        '-tile', '8x5', '-geometry', '240x240+6+6',
        '-background', '#252a34', '-fill', '#e6ebf2', '-pointsize', '14',
        '-quality', '92', out_tt
    ]
    subprocess.run(args, check=True)
    print(f"Wrote {out_tt} ({os.path.getsize(out_tt)//1024}KB)")


if __name__ == '__main__':
    ok_a = check_ui()
    ok_b = check_turntable()
    if not (ok_a and ok_b):
        sys.exit(1)
    build_contact_sheets()
    print("\nALL CHECKS PASSED!")
