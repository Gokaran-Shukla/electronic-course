"""The component atlas: content/_components.txt -> one page. Every worked number has a 'check:' line that is calculated during the build."""
import html, re

COL = {"ceramic": "#e8dcc4", "resist": "#c65b4a", "metal": "#9fb0c3", "glass": "#cfe8ee", "copper": "#d08a4e", "polymer": "#b9a7d6", "oxide": "#8fd0ea", "nitride": "#79b987", "semi": "#8a97a8",
       "semi2": "#b7d3a8", "poly": "#e79a6c", "ferrite": "#6d6a72", "magnet": "#b5626f", "quartz": "#d9e3f3", "tungsten": "#5b6470", "air": "#ffffff"}
FIELDS = [("how", "How it works"), ("rule", "The formula"), ("design", "Design one"), ("made", "How it's made"), ("choose", "Which one do I take?"), ("fails", "How it fails")]
TITLES = {"mod": None}


def draw(text: str, name: str) -> str:
    out, legend, texts = [], [], []
    parts = [[float(v) for v in p.strip().split(",")[:4]] for p in text.split(";")]
    for k, part in enumerate(text.split(";")):
        x, y, w, h, mat, *lab = [p.strip() for p in part.strip().split(",", 5)]
        x, y, w, h = map(float, (x, y, w, h)); lab = lab[0] if lab else ""
        out.append(f'<rect x="{x:g}" y="{y:g}" width="{w:g}" height="{h:g}" fill="{COL[mat]}" stroke="#4a5563" stroke-width=".25"/>')
        if not lab: continue
        tw, cx, cy = len(lab) * 0.9, x + w / 2, y + h / 2; hidden = any(a < cx + tw and a + c > cx - tw and b < cy + 1.8 and b + d > cy - 1.8 for a, b, c, d in parts[k + 1:])
        if len(lab) * 1.75 < w and h >= 5 and not hidden: texts.append(f'<text x="{x + w / 2:g}" y="{y + h / 2 + 1.1:g}" text-anchor="middle" font-size="3.2" fill="{"#fff" if mat in ("ferrite", "tungsten", "resist", "magnet") else "#1c2733"}">{html.escape(lab)}</text>')
        else: legend.append(f'<span><i style="background:{COL[mat]}"></i>{html.escape(lab)}</span>')
    return f'<figure><svg viewBox="0 0 100 50" role="img" aria-label="{html.escape(name)}: simplified cross-section">{"".join(out + texts)}</svg>' + (f'<figcaption>{"".join(legend)}</figcaption>' if legend else "") + "</figure>"


def parse(text: str, mods: dict) -> list[dict]:
    group, items = "", []
    for block in re.split(r"\n(?=# |== )", "\n" + text):
        block = block.strip("\n")
        if block.startswith("# "): group = block[2:].split("\n")[0].strip(); continue
        if not block.startswith("== "): continue
        lines = block.split("\n"); head = [h.strip() for h in lines[0][3:].split("|")]
        c = {"name": head[0], "tags": head[1] if len(head) > 1 else "", "group": group, "links": dict(h.split("=", 1) for h in head[2:])}
        for l in lines[1:]:
            if l.strip(): k, v = l.split(":", 1); c[k] = v.strip()
        miss = [k for k, _ in FIELDS if k not in c] + [k for k in ("draw", "check") if k not in c]
        if miss: raise SystemExit(f"_components.txt: {c['name']} lacks {miss}")
        a, b = c["check"].rsplit(" = ", 1); v = eval(a, {"__builtins__": {}})
        if abs(v - float(b)) > 0.02 * abs(float(b)): raise SystemExit(f"_components.txt: {c['name']}: {a} is {v}, not {b}")
        for m in c["links"].get("mod", "").split(","):
            if m and int(m) not in mods: raise SystemExit(f"_components.txt: {c['name']}: module {m} doesn't exist")
        items.append(c)
    return items


def page(text: str, mods: dict, extra: dict) -> tuple[str, int]:
    """mods: number -> (id, title); extra: recipe and lab names are checked in the browser test"""
    items, out, group = parse(text, mods), [], None
    groups = list(dict.fromkeys(c["group"] for c in items))
    slug = lambda s: re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")
    for c in items:
        if c["group"] != group:
            group = c["group"]; out.append(f'<h2 id="{slug(group)}">{html.escape(group)}</h2>')
        L, links = c["links"], []
        if "lab" in L: links.append(f'<a class="btn sm" href="component.html?part={L["lab"]}">Design it with your numbers</a>')
        if "field" in L: links.append(f'<a class="btn sm" href="field.html?line={L["field"]}">Solve its field</a>')
        if "fab" in L: links.append(f'<a class="btn sm" href="fab.html?show={html.escape(L["fab"])}">Make it in the Fab Lab</a>')
        for m in L.get("mod", "").split(","):
            if m: links.append(f'<a href="modules/{mods[int(m)][0]}.html">Module {m}: {html.escape(mods[int(m)][1])}</a>')
        rows = []
        for k, t in FIELDS:
            v = html.escape(c[k])
            if k == "made": v = "<ol>" + "".join(f"<li>{s.strip()[0].upper() + s.strip()[1:]}</li>" for s in v.split("&gt;")) + "</ol>"
            rows.append(f'<div class="at-{k}"><h4>{t}</h4>{v if k == "made" else f"<p>{v}</p>"}</div>')
        out.append(f'<details class="at" id="{slug(c["name"])}" data-s="{html.escape((c["name"] + " " + c["tags"] + " " + c["how"]).lower())}"><summary>{html.escape(c["name"])}</summary><div class="at-top">{draw(c["draw"], c["name"])}<div>{rows[0]}{rows[1]}{rows[2]}</div></div>{"".join(rows[3:])}<p class="at-l">{" ".join(links)}</p></details>')
    nav = " · ".join(f'<a href="#{slug(g)}">{html.escape(g)}</a>' for g in groups)
    return f"""<h1>Component Atlas</h1>
<p class="lede">{len(items)} electronic components from the inside: how each one works, how to design it, how the factory makes it, which one to take, and how it dies.</p>
<p><input id="at-q" type="search" placeholder="Search: coil, light, memory, sensor …" aria-label="Search the components"> <button class="btn sm ghost" id="at-all">Open all</button></p>
<p class="small">{nav}</p>{"".join(out)}
<p class="small muted">The drawings are simplified and not to scale. The numbers are typical values; for a real part the data sheet counts. Every worked example is recalculated when this site is built.</p>""", len(items)
