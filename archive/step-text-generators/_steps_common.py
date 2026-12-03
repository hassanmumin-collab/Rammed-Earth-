import json

q = lambda s: json.dumps(s, ensure_ascii=False)

NM, PE = "nmac-14-7-4", "peru-e080"
PAID = "Paid sources not yet obtained: BRE EP 62, Keable and Keable, NZS 4297 to 4299, ASTM E2392."
G_NMAC = "The NMAC wording and numbers were read through a paraphrase of a reprint (Cornell LII). Confirm them against the official text before relying on them."
G_E080 = "E.080 was read from a reproduction of the gazette text inside a Ministry of Culture guide. Confirm it against the official ministry copy."


def src(ref, source, section, note):
    return dict(ref=ref, source=source, section=section, note=note)


def st(text, *cites, cmp=None, chk=None):
    d = {"text": text, "cites": list(cites)}
    if cmp:
        d["compare"] = [{"cite": c, "value": v} for c, v in cmp]
    if chk:
        d["needs_check"] = chk
    return d


SECTIONS = ["overview", "tools", "instructions", "checks", "mistakes"]


def emit(slug, title, order, structural, purpose, sources, gaps, content):
    out = ["---", f"title: {q(title)}", f"order: {order}", "status: draft", f"structural: {'true' if structural else 'false'}", f"purpose: {q(purpose)}", "sources:"]
    for s in sources:
        out += [f"  - ref: {s['ref']}", f"    source: {s['source']}", f"    section: {q(s['section'])}", f"    note: {q(s['note'])}"]
    out.append("gaps:" if gaps else "gaps: []")
    for g in gaps:
        out.append(f"  - {q(g)}")
    out.append("content:")
    used = set()
    for sec in SECTIONS:
        items = content.get(sec, [])
        out.append(f"  {sec}:" if items else f"  {sec}: []")
        for it in items:
            out.append(f"    - text: {q(it['text'])}")
            out.append(f"      cites: [{', '.join(it['cites'])}]")
            used.update(it["cites"])
            if "compare" in it:
                out.append("      compare:")
                for c in it["compare"]:
                    out += [f"        - cite: {c['cite']}", f"          value: {q(c['value'])}"]
                    used.add(c["cite"])
            if "needs_check" in it:
                out.append(f"      needs_check: {q(it['needs_check'])}")
    out += ["---", ""]
    refs = {s["ref"] for s in sources}
    assert used <= refs, f"{slug}: unknown refs {used - refs}"
    unused = refs - used
    assert not unused, f"{slug}: sources never cited by any statement: {sorted(unused)}"
    with open(f"content/guidelines/{slug}.md", "w", encoding="utf8", newline="\n") as f:
        f.write("\n".join(out))
    n = sum(len(v) for v in content.values())
    print(f"{slug}: {n} statements, {len(sources)} sources")
