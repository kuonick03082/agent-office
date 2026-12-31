"""Build the Agent Office demo as one self-contained HTML file.

    python build.py --portfolio   English demo with fictional data -> dist/portfolio/index.html (+ og.png)
    python build.py               Development edition (Chinese interface, same fictional data) -> dist/agent-office.html
    python build.py --check-leaks FILE   Run only the private-word check on a file

The build first packs the KayKit characters and furniture (CC0) into dist/kaykit-assets.js as base64,
then inlines every local <script src> of prototype/index.html. The demo edition is scanned against
tools/leak_words.txt and is not written if a listed word appears or the data is not marked fictional.
"""
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).parent
SRC = ROOT / "prototype" / "index.html"
OUT = ROOT / "dist" / "agent-office.html"
OUT_PORTFOLIO = ROOT / "dist" / "portfolio" / "index.html"
LEAK_WORDS = ROOT / "tools" / "leak_words.txt"
OG_SRC = ROOT / "assets" / "portfolio" / "og.png"          # 作品集分享圖（1200×630，headless Edge 截的；指令在 PROJECT.md）

# 作品集版：畫面上的預設（build 注入 window.AO_BUILD，網址參數仍可蓋過）
PORTFOLIO_BUILD = {"lang": "en", "intro": True, "clock": 10.2, "weekday": True, "edition": "portfolio"}
PORTFOLIO_TITLE = "Agent Office — Nick Kuo"
PORTFOLIO_DESC = ("A live 3D office for an AI life-office: each desk is a project read from its STATUS.md, "
                  "each person is a department agent, and the city outside changes daily. All data is fictional.")
FAVICON = ("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%231b2230'/%3E"
           "%3Crect x='12' y='30' width='40' height='6' rx='2' fill='%23f5e6c8'/%3E%3Crect x='16' y='36' width='4' height='14' fill='%23f5e6c8'/%3E"
           "%3Crect x='44' y='36' width='4' height='14' fill='%23f5e6c8'/%3E%3Crect x='22' y='14' width='20' height='13' rx='2' fill='%235b8def'/%3E%3C/svg%3E")


# ---------- 外洩字詞檢查（作品集版必跑） ----------
def load_leak_words():
    words = []
    for line in LEAK_WORDS.read_text(encoding="utf-8").splitlines():
        w = line.strip()
        if w and not w.startswith("#"):
            words.append(w)
    return words


def leak_scan(text: str):
    """Return the listed words found in the text. Base64 data (models, textures, data: URIs) is removed first,
    because random base64 always spells out some short words. Short alphanumeric words (4 characters or fewer)
    must match as whole words; everything else matches anywhere, case-insensitively."""
    scrub = re.sub(r"data:[a-z/+.-]+;base64,[A-Za-z0-9+/=]+", " ", text)
    scrub = re.sub(r"[A-Za-z0-9+/=]{200,}", " ", scrub)
    found = []
    for w in load_leak_words():
        variants = {w, w.replace("\\", "\\\\"), w.replace("\\", "/")}
        for v in variants:
            if re.fullmatch(r"[A-Za-z0-9]{1,4}", v):
                hit = re.search(r"(?<![A-Za-z0-9])" + re.escape(v) + r"(?![A-Za-z0-9])", scrub, re.I)
            else:
                hit = re.search(re.escape(v), scrub, re.I)
            if hit:
                a = max(0, hit.start() - 40)
                found.append((w, scrub[a:hit.end() + 40].replace("\n", " ")))
                break
    return found


def portfolio_asserts(html: str):
    """作品集版必須是虛構資料：資料物件的 source 是 'portfolio'，而且只有一份資料。"""
    problems = []
    if not re.search(r"window\.OFFICE_STATE\s*=\s*\{\s*source:\s*'portfolio'", html):
        problems.append("window.OFFICE_STATE.source 不是 'portfolio'")
    if len(re.findall(r"window\.OFFICE_STATE\s*=\s*\{\s*source:", html)) != 1:
        problems.append("OFFICE_STATE 資料不只一份")
    for bad in ("source: 'sample'", "source: 'real'"):
        if bad in html:
            problems.append(f"出現 {bad}")
    return problems


# ---------- KayKit（CC0，Kay Lousberg）：角色、家具、馬克杯 → dist/kaykit-assets.js ----------
KAY = ROOT / "assets" / "kaykit"
KAY_BODIES = ["Knight", "Mage", "Rogue", "Barbarian"]          # Rogue_Hooded 沒用到（不打包、不進 git）
# 辦公室用到的動畫（全部角色共用騎士檔的這幾段；五個檔的骨架與動畫資料相同）
KAY_CLIPS = ["Idle", "Walking_A", "Walking_B", "Sit_Chair_Idle", "Cheer", "Interact", "Use_Item", "PickUp"]
# 家具：只打包辦公室裡真的擺出來的
KAY_FURNITURE = ["chair_A", "chair_B", "chair_C", "couch_pillows", "armchair_pillows", "table_low", "table_medium_long",
                 "shelf_B_large_decorated", "shelf_B_small_decorated", "cabinet_medium_decorated", "cabinet_small_decorated",
                 "lamp_standing", "lamp_table", "rug_oval_A", "pictureframe_large_A", "pictureframe_medium",
                 "pictureframe_small_A", "pictureframe_small_B", "pictureframe_standing_A", "cactus_medium_A", "cactus_medium_B",
                 "cactus_small_A", "cactus_small_B", "book_set"]


def _glb_parts(glb: bytes):
    import json
    import struct
    jlen = struct.unpack("<I", glb[12:16])[0]
    doc = json.loads(glb[20:20 + jlen])
    off = 20 + jlen
    blen = struct.unpack("<I", glb[off:off + 4])[0]
    return doc, glb[off + 8:off + 8 + blen]


COMP_SIZE = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}
TYPE_N = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def _accessor_bytes(doc, binary, i):
    a = doc["accessors"][i]
    bv = doc["bufferViews"][a["bufferView"]]
    n = a["count"] * COMP_SIZE[a["componentType"]] * TYPE_N[a["type"]]
    start = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    assert not bv.get("byteStride"), "interleaved buffers are not expected in KayKit files"
    return binary[start:start + n]


def compact_character(glb: bytes, keep_clips) -> bytes:
    """只留：身體＋帽子／頭盔／披風（換裝時用來判斷頭上哪些色格是裝備）、指定的動畫（只留骨頭的軌道）；拿掉貼圖與沒用到的資料。
    原檔 3.6 MB 大多是 76 段動畫的 JSON 索引，壓完一個身體約 0.3 MB。"""
    import json
    import re
    import struct
    doc, binary = _glb_parts(glb)
    joints = set(doc["skins"][0]["joints"])
    for n in doc["nodes"]:
        if "mesh" in n and "skin" not in n and not re.search(r"(Hat|Helmet|Cape)$", n.get("name", "")):
            del n["mesh"]
    used_meshes = sorted({n["mesh"] for n in doc["nodes"] if "mesh" in n})
    mesh_map = {old: new for new, old in enumerate(used_meshes)}
    doc["meshes"] = [doc["meshes"][i] for i in used_meshes]
    for n in doc["nodes"]:
        if "mesh" in n:
            n["mesh"] = mesh_map[n["mesh"]]
    anims = []
    for an in doc.get("animations", []):
        if an["name"] not in keep_clips:
            continue
        chans = []
        for c in an["channels"]:
            if c["target"]["node"] not in joints:
                continue                                    # IK／控制器節點不會讓網格變形
            s = an["samplers"][c["sampler"]]
            if c["target"]["path"] == "scale":
                vals = struct.unpack(f"<{len(_accessor_bytes(doc, binary, s['output'])) // 4}f", _accessor_bytes(doc, binary, s["output"]))
                if all(abs(v - 1) < 1e-4 for v in vals):
                    continue                                # 一直是 1 的縮放軌道
            chans.append(c)
        samplers, smap = [], {}
        for c in chans:
            if c["sampler"] not in smap:
                smap[c["sampler"]] = len(samplers)
                samplers.append(an["samplers"][c["sampler"]])
            c["sampler"] = smap[c["sampler"]]
        an["channels"], an["samplers"] = chans, samplers
        anims.append(an)
    doc["animations"] = anims
    if not anims:
        doc.pop("animations")
    for k in ("images", "textures", "samplers"):
        doc.pop(k, None)
    for m in doc.get("materials", []):
        m.get("pbrMetallicRoughness", {}).pop("baseColorTexture", None)
    # 重新打包用到的 accessor
    used = []
    def use(i):
        if i not in used:
            used.append(i)
        return i
    for m in doc["meshes"]:
        for p in m["primitives"]:
            for k in p["attributes"]:
                use(p["attributes"][k])
            if "indices" in p:
                use(p["indices"])
    for s in doc["skins"]:
        use(s["inverseBindMatrices"])
    for an in doc.get("animations", []):
        for s in an["samplers"]:
            use(s["input"]); use(s["output"])
    acc_map, accessors, views, out = {}, [], [], bytearray()
    for old in used:
        data = _accessor_bytes(doc, binary, old)
        while len(out) % 4:
            out.append(0)
        a = dict(doc["accessors"][old]); a.pop("byteOffset", None)
        a["bufferView"] = len(views)
        views.append({"buffer": 0, "byteOffset": len(out), "byteLength": len(data)})
        out += data
        acc_map[old] = len(accessors); accessors.append(a)
    for m in doc["meshes"]:
        for p in m["primitives"]:
            p["attributes"] = {k: acc_map[v] for k, v in p["attributes"].items()}
            if "indices" in p:
                p["indices"] = acc_map[p["indices"]]
    for s in doc["skins"]:
        s["inverseBindMatrices"] = acc_map[s["inverseBindMatrices"]]
    for an in doc.get("animations", []):
        for s in an["samplers"]:
            s["input"] = acc_map[s["input"]]; s["output"] = acc_map[s["output"]]
    doc["accessors"], doc["bufferViews"] = accessors, views
    while len(out) % 4:
        out.append(0)
    doc["buffers"] = [{"byteLength": len(out)}]
    js = json.dumps(doc, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    body = struct.pack("<I4s", len(js), b"JSON") + js + struct.pack("<I4s", len(out), b"BIN\x00") + bytes(out)
    return struct.pack("<4sII", b"glTF", 2, 12 + len(body)) + body


def static_mesh(gltf_path: Path):
    """家具／馬克杯（單一 mesh、單一 primitive）→ {p, n, uv, i}（base64 的 Float32／Uint16 陣列），頁面上同步組成 BufferGeometry。"""
    import base64
    import json
    doc = json.loads(gltf_path.read_text(encoding="utf-8"))
    binary = gltf_path.with_suffix(".bin").read_bytes()
    assert len(doc["meshes"]) == 1 and len(doc["meshes"][0]["primitives"]) == 1 and len(doc["nodes"]) == 1
    node = doc["nodes"][0]
    assert not any(k in node for k in ("translation", "rotation", "scale", "matrix")), gltf_path
    p = doc["meshes"][0]["primitives"][0]
    b64 = lambda i: base64.b64encode(_accessor_bytes(doc, binary, i)).decode()
    idx = doc["accessors"][p["indices"]]
    return {"p": b64(p["attributes"]["POSITION"]), "n": b64(p["attributes"]["NORMAL"]), "uv": b64(p["attributes"]["TEXCOORD_0"]),
            "i": b64(p["indices"]), "i32": idx["componentType"] == 5125}


def pack_kaykit():
    import base64
    import json
    png = lambda path: "data:image/png;base64," + base64.b64encode(path.read_bytes()).decode()
    assets = {"chars": {}, "tex": {}, "furn": {}, "clips": KAY_CLIPS}
    for i, name in enumerate(KAY_BODIES):
        glb = compact_character((KAY / "characters" / f"{name}.glb").read_bytes(), KAY_CLIPS if i == 0 else [])
        assets["chars"][name] = base64.b64encode(glb).decode()
        assets["tex"][name] = png(KAY / "characters" / f"{name.lower()}_texture.png")
    assets["tex"]["furniture"] = png(KAY / "furniture" / "furniturebits_texture.png")
    for name in KAY_FURNITURE:
        assets["furn"][name] = static_mesh(KAY / "furniture" / f"{name}.gltf")
    assets["furn"]["mug_full"] = static_mesh(KAY / "props" / "mug_full.gltf")     # 貼圖是野蠻人的色票
    out = ROOT / "dist" / "kaykit-assets.js"
    out.parent.mkdir(exist_ok=True)
    text = ("// KayKit Adventurers + Furniture Bits (CC0, Kay Lousberg, www.kaylousberg.com) — generated by build.py\n"
            "window.KAYKIT_ASSETS = " + json.dumps(assets, separators=(",", ":")) + ";\n")
    out.write_text(text, encoding="utf-8")
    return len(text), {k: sum(len(json.dumps(v)) for v in assets[k].values()) for k in ("chars", "tex", "furn")}


def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8")   # Windows 主控台預設不是 UTF-8
    except (AttributeError, ValueError):
        pass
    if "--check-leaks" in sys.argv:                  # 驗證用：python build.py --check-leaks 某個檔案
        target = Path(sys.argv[sys.argv.index("--check-leaks") + 1])
        text = target.read_text(encoding="utf-8")
        found, problems = leak_scan(text), portfolio_asserts(text)
        for w, ctx in found:
            print(f"外洩字詞：{w!r} …{ctx}…")
        for p in problems:
            print(f"資料檢查失敗：{p}")
        sys.exit(1 if found or problems else 0)
    portfolio = "--portfolio" in sys.argv
    size, parts = pack_kaykit()
    print(f"kaykit-assets.js {size / 1e6:.2f} MB（角色 {parts['chars'] / 1e6:.2f}、貼圖 {parts['tex'] / 1e6:.2f}、家具 {parts['furn'] / 1e6:.2f}）")
    html = SRC.read_text(encoding="utf-8")
    if portfolio and not (ROOT / "data" / "portfolio" / "office-state.js").exists():
        sys.exit("沒有 data/portfolio/office-state.js（作品集版的虛構資料）")

    def inline(m):
        src = m.group(1)
        if src.startswith("http"):
            return m.group(0)
        path = (SRC.parent / src).resolve()
        return "<script>\n" + path.read_text(encoding="utf-8") + "\n</script>"

    html = re.sub(r'<script src="([^"]+)"></script>', inline, html)
    if portfolio:
        import json
        from html import escape
        head = (f'<html lang="en">\n<meta charset="utf-8">\n<title>{escape(PORTFOLIO_TITLE)}</title>\n'
                '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n'
                f'<meta name="description" content="{escape(PORTFOLIO_DESC)}">\n'
                f'<meta property="og:type" content="website">\n<meta property="og:title" content="{escape(PORTFOLIO_TITLE)}">\n'
                f'<meta property="og:description" content="{escape(PORTFOLIO_DESC)}">\n'
                '<meta property="og:image" content="og.png">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n'
                '<meta name="twitter:card" content="summary_large_image">\n'
                f'<meta name="twitter:title" content="{escape(PORTFOLIO_TITLE)}">\n<meta name="twitter:description" content="{escape(PORTFOLIO_DESC)}">\n'
                '<meta name="twitter:image" content="og.png">\n'
                f'<link rel="icon" href="{FAVICON}">\n')
        DEV_HEAD = '<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n<title>Agent Office</title>\n'
        assert html.startswith(DEV_HEAD), "index.html 開頭變了，更新 build.py 的作品集 head"
        html = head + html[len(DEV_HEAD):]
        # 英文版不需要思源黑體（省流量；中文字元只剩註解）
        html = html.replace("&family=Noto+Sans+TC:wght@400;500;700", "")
        # build 預設（語言、說明卡、示範時鐘）放在第一段本機 script 前面
        build_js = "<script>window.AO_BUILD = " + json.dumps(PORTFOLIO_BUILD) + ";</script>\n"
        i = html.index("<script>\n")
        html = html[:i] + build_js + html[i:]
    out = OUT_PORTFOLIO if portfolio else OUT
    out.parent.mkdir(parents=True, exist_ok=True)
    if portfolio:
        found, problems = leak_scan(html), portfolio_asserts(html)
        if found or problems:
            for w, ctx in found:
                print(f"外洩字詞：{w!r} …{ctx}…")
            for p in problems:
                print(f"資料檢查失敗：{p}")
            if out.exists():
                out.unlink()
            print("作品集版沒有寫出：輸出裡有真實字詞或不是虛構資料（見上面）")
            sys.exit(1)
    out.write_text(html, encoding="utf-8")
    if portfolio:
        if OG_SRC.exists():
            shutil.copy2(OG_SRC, out.parent / "og.png")
        else:
            print(f"警告：沒有 {OG_SRC.relative_to(ROOT)}，dist/portfolio/ 沒有 og.png")
        print(f"wrote {out} ({len(html):,} chars, portfolio (fictional, English) — leak check passed: {len(load_leak_words())} words)")
        return
    print(f"wrote {out} ({len(html):,} chars, development edition)")


if __name__ == "__main__":
    main()
