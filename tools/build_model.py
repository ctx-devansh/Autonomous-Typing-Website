"""Turn a Webots animation export into the static 3D model in the hero.

Webots writes <name>.w3d (scene), <name>.json (animation) and meshes/
when a supervisor calls animationStartRecording("<name>.html").
This script keeps only the rover (with the arm) and the keyboard, freezes
every joint at one moment of the recording, replaces textures with their
average colour (the viewer restyles colours to the site palette anyway)
and writes meshes as small quantized binary files.

Usage:
  python3 tools/build_model.py <export dir> [pose time in seconds]

The default pose time, 4.0 s, is the arm pressing a key.
Output: assets/model/{scene.w3d, meshes/*.bin}
"""

import hashlib
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import urllib.request
import xml.etree.ElementTree as ET

KEEP_NAMES = {"Sojourner", "keyboard"}          # top-level nodes to keep
CACHE = os.path.expanduser("~/Library/Caches/Cyberbotics/Webots/assets")

src = sys.argv[1]
pose_ms = float(sys.argv[2]) * 1000 if len(sys.argv) > 2 else 4000
site = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
out = os.path.join(site, "assets", "model")
dl = os.path.join(src, "_downloads")
for d in (os.path.join(out, "meshes"), dl):
    os.makedirs(d, exist_ok=True)


def fetch(url):
    """Path of a Webots asset: the local cache, or a download."""
    dest = os.path.join(dl, url.rsplit("/", 1)[1])
    if not os.path.exists(dest):
        cached = os.path.join(CACHE, hashlib.sha1(url.encode()).hexdigest())
        if os.path.exists(cached):
            shutil.copy(cached, dest)
        else:
            with urllib.request.urlopen(url, timeout=60) as r:
                open(dest, "wb").write(r.read())
    return dest


def nums(text):
    return [float(v) for v in text.split()]


def find(ext):
    return os.path.join(src, next(f for f in sorted(os.listdir(src))
                                  if f.endswith(ext)))


# ------------------------------------------------------------ binary meshes
# File layout: uint32 header length, JSON header, padding to 4 bytes,
# then per part: uint16 positions (quantized to the part's box),
# int8 normals, padding, uint16 triangle indices (uint32 if "wide").

def write_mesh(path, parts):
    header, blob = {"parts": []}, bytearray()
    for part in parts:
        pos, nor, index = part["pos"], part["nor"], part["index"]
        count = len(pos) // 3
        lo = [min(pos[i::3]) for i in range(3)]
        hi = [max(pos[i::3]) for i in range(3)]
        info = {"count": count, "indices": len(index), "min": lo, "max": hi,
                "pos": len(blob)}
        if "color" in part:
            info["color"] = part["color"]
        for i in range(count):
            for a in range(3):
                span = (hi[a] - lo[a]) or 1.0
                blob += struct.pack(
                    "<H", round((pos[3 * i + a] - lo[a]) / span * 65535))
        info["nor"] = len(blob)
        for v in nor:
            blob += struct.pack("<b", max(-127, min(127, round(v * 127))))
        while len(blob) % 4:
            blob += b"\0"
        info["idx"] = len(blob)
        info["wide"] = count > 65535
        blob += struct.pack("<%d%s" % (len(index), "I" if info["wide"] else "H"),
                            *index)
        while len(blob) % 4:
            blob += b"\0"
        header["parts"].append(info)
    head = json.dumps(header, separators=(",", ":")).encode()
    head += b" " * (-(len(head) + 4) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<I", len(head)) + head + blob)


def unit(n):
    ln = max(sum(v * v for v in n) ** 0.5, 1e-12)
    return [v / ln for v in n]


def obj_to_bin(obj_path, bin_path):
    V, N, pos, nor, index, seen = [], [], [], [], [], {}
    for line in open(obj_path):
        t = line.split()
        if not t:
            continue
        if t[0] == "v":
            V.append([float(x) for x in t[1:4]])
        elif t[0] == "vn":
            N.append(unit([float(x) for x in t[1:4]]))
        elif t[0] == "f":
            corners = []
            for c in t[1:]:
                s = c.split("/")
                vi = int(s[0]) - 1
                ni = int(s[2]) - 1 if len(s) > 2 and s[2] else -1
                key = (vi, ni)
                if key not in seen:
                    seen[key] = len(seen)
                    pos += V[vi]
                    nor += N[ni] if ni >= 0 else [0, 0, 0]
                corners.append(seen[key])
            for k in range(1, len(corners) - 1):
                index += [corners[0], corners[k], corners[k + 1]]
    write_mesh(bin_path, [{"pos": pos, "nor": nor, "index": index}])


def dae_to_bin(dae_path, bin_path):
    NS = "{http://www.collada.org/2005/11/COLLADASchema}"
    root = ET.parse(dae_path).getroot()

    def floats(text):
        return [float(v) for v in text.split()]

    def matmul(a, b):
        return [[sum(a[i][k] * b[k][j] for k in range(4)) for j in range(4)]
                for i in range(4)]

    geometries = {g.get("id"): g for g in root.iter(NS + "geometry")}
    effects = {}
    for e in root.iter(NS + "effect"):
        d = e.find(".//" + NS + "diffuse/" + NS + "color")
        effects[e.get("id")] = floats(d.text)[:3] if d is not None else [1] * 3
    materials = {
        m.get("id"): effects[m.find(NS + "instance_effect").get("url")[1:]]
        for m in root.iter(NS + "material")}

    found = []

    def visit(node, m):
        mx = node.find(NS + "matrix")
        if mx is not None:
            v = floats(mx.text)
            m = matmul(m, [v[0:4], v[4:8], v[8:12], v[12:16]])
        for ig in node.findall(NS + "instance_geometry"):
            im = ig.find(".//" + NS + "instance_material")
            color = materials[im.get("target")[1:]] if im is not None else [1] * 3
            found.append((geometries[ig.get("url")[1:]], m, color))
        for n in node.findall(NS + "node"):
            visit(n, m)

    ident = [[float(i == j) for j in range(4)] for i in range(4)]
    up = root.find(NS + "asset/" + NS + "up_axis")
    if up is None or up.text.strip() == "Y_UP":
        # Webots turns Y-up Collada files Z-up: (x, y, z) -> (x, -z, y).
        ident = [[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0], [0, 0, 0, 1]]
    for vs in root.iter(NS + "visual_scene"):
        for n in vs.findall(NS + "node"):
            visit(n, ident)

    parts = []
    for g, m, color in found:
        mesh = g.find(NS + "mesh")
        arrays = {s.get("id"): floats(s.find(NS + "float_array").text)
                  for s in mesh.findall(NS + "source")}
        P = arrays[mesh.find(NS + "vertices/" + NS + "input[@semantic='POSITION']")
                   .get("source")[1:]]
        tri = mesh.find(NS + "triangles")
        inputs = {i.get("semantic"): i for i in tri.findall(NS + "input")}
        stride = max(int(i.get("offset")) for i in inputs.values()) + 1
        p = [int(v) for v in tri.find(NS + "p").text.split()]
        v_off = int(inputs["VERTEX"].get("offset"))
        N = arrays[inputs["NORMAL"].get("source")[1:]]
        n_off = int(inputs["NORMAL"].get("offset"))
        pos, nor, index, seen = [], [], [], {}
        for k in range(0, len(p), stride):
            key = (p[k + v_off], p[k + n_off])
            if key not in seen:
                seen[key] = len(seen)
                x, y, z = P[3 * key[0]:3 * key[0] + 3]
                pos += [m[r][0] * x + m[r][1] * y + m[r][2] * z + m[r][3]
                        for r in range(3)]
                a, b, c = N[3 * key[1]:3 * key[1] + 3]
                nor += unit([m[r][0] * a + m[r][1] * b + m[r][2] * c
                             for r in range(3)])
            index.append(seen[key])
        parts.append({"pos": pos, "nor": nor, "index": index, "color": color})
    write_mesh(bin_path, parts)


# ------------------------------------------------------------ scene
tree = ET.parse(find(".w3d"))
scene = tree.getroot().find("Scene")
for child in list(scene):
    if child.get("name") not in KEEP_NAMES:
        scene.remove(child)


def strip(el):
    for child in list(el):
        if child.get("role") == "boundingObject" or child.tag in (
                "Receiver", "Emitter", "TouchSensor"):
            el.remove(child)
        else:
            strip(child)
    el.attrib.pop("docUrl", None)


strip(scene)

def average_color(path):
    """Mean colour of an image, via a 1x1 BMP made by macOS sips."""
    tmp = os.path.join(dl, "_avg.bmp")
    subprocess.run(["sips", "-z", "1", "1", "-s", "format", "bmp", path,
                    "--out", tmp], check=True, capture_output=True)
    data = open(tmp, "rb").read()
    start = struct.unpack("<I", data[10:14])[0]
    b, g, r = data[start:start + 3]
    return [r / 255, g / 255, b / 255]


for app in scene.iter("PBRAppearance"):
    for tex in list(app):
        if tex.tag == "ImageTexture" and tex.get("role") == "baseColorMap":
            url = tex.get("url").strip().strip('"')
            tint = nums(app.get("baseColor", "1 1 1"))
            avg = average_color(fetch(url))
            app.set("baseColor", " ".join("%.3f" % (a * t) for a, t in zip(avg, tint)))
        if tex.tag in ("ImageTexture", "TextureTransform"):
            app.remove(tex)

for el in scene.iter():
    if el.tag == "Mesh":
        url = el.get("url").strip().strip('"')
        name = os.path.splitext(url.rsplit("/", 1)[1])[0] + ".bin"
        dest = os.path.join(out, "meshes", name)
        if not os.path.exists(dest):
            obj_to_bin(fetch(url), dest)
        el.set("url", "meshes/" + name)
    elif el.tag == "CadShape":
        url = el.get("url").strip().strip('"')
        name = os.path.splitext(os.path.basename(url))[0] + ".bin"
        dae_to_bin(os.path.join(src, url), os.path.join(out, "meshes", name))
        el.set("url", "meshes/" + name)

# ------------------------------------------------------------ pose
# Frames only list the fields that changed, so replay them up to the
# chosen time and write the result into the scene.
by_id = {int(el.get("id")[1:]): el for el in scene.iter()
         if el.get("id", "").startswith("n")}
for f in json.load(open(find(".json")))["frames"]:
    if f["time"] > pose_ms:
        break
    for u in f.get("updates", []):
        el = by_id.get(u["id"])
        if el is None:
            continue
        for field in ("translation", "rotation"):
            if field in u:
                el.set(field, u[field])

tree.write(os.path.join(out, "scene.w3d"), encoding="UTF-8",
           xml_declaration=True)

total = sum(os.path.getsize(os.path.join(d, f))
            for d, _, fs in os.walk(out) for f in fs)
print("wrote %s (%.2f MB), pose at %.1f s" % (out, total / 1e6, pose_ms / 1000))
