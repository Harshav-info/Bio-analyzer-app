"""BioAnalyzer - Streamlit version.

Run with:  streamlit run app.py
"""
import json
import math
import os
import re

import pandas as pd
import requests
import streamlit as st
import streamlit.components.v1 as components

st.set_page_config(page_title="BioAnalyzer", page_icon="🧬", layout="wide")

# ───────────────────────── CONSTANTS ─────────────────────────
CODON_TABLE = {
    "TTT": "Phe", "TTC": "Phe", "TTA": "Leu", "TTG": "Leu", "CTT": "Leu", "CTC": "Leu", "CTA": "Leu", "CTG": "Leu",
    "ATT": "Ile", "ATC": "Ile", "ATA": "Ile", "ATG": "Met", "GTT": "Val", "GTC": "Val", "GTA": "Val", "GTG": "Val",
    "TCT": "Ser", "TCC": "Ser", "TCA": "Ser", "TCG": "Ser", "CCT": "Pro", "CCC": "Pro", "CCA": "Pro", "CCG": "Pro",
    "ACT": "Thr", "ACC": "Thr", "ACA": "Thr", "ACG": "Thr", "GCT": "Ala", "GCC": "Ala", "GCA": "Ala", "GCG": "Ala",
    "TAT": "Tyr", "TAC": "Tyr", "TAA": "Stop", "TAG": "Stop", "CAT": "His", "CAC": "His", "CAA": "Gln", "CAG": "Gln",
    "AAT": "Asn", "AAC": "Asn", "AAA": "Lys", "AAG": "Lys", "GAT": "Asp", "GAC": "Asp", "GAA": "Glu", "GAG": "Glu",
    "TGT": "Cys", "TGC": "Cys", "TGA": "Stop", "TGG": "Trp", "CGT": "Arg", "CGC": "Arg", "CGA": "Arg", "CGG": "Arg",
    "AGT": "Ser", "AGC": "Ser", "AGA": "Arg", "AGG": "Arg", "GGT": "Gly", "GGC": "Gly", "GGA": "Gly", "GGG": "Gly",
}
ENZYMES = [
    ("EcoRI", "GAATTC", "G↓AATTC"), ("BamHI", "GGATCC", "G↓GATCC"), ("HindIII", "AAGCTT", "A↓AGCTT"),
    ("NotI", "GCGGCCGC", "GC↓GGCCGC"), ("XhoI", "CTCGAG", "C↓TCGAG"), ("SalI", "GTCGAC", "G↓TCGAC"),
    ("ClaI", "ATCGAT", "AT↓CGAT"), ("SmaI", "CCCGGG", "CCC↓GGG"), ("KpnI", "GGTACC", "GGTAC↓C"),
    ("XbaI", "TCTAGA", "T↓CTAGA"), ("NcoI", "CCATGG", "C↓CATGG"), ("NheI", "GCTAGC", "G↓CTAGC"),
    ("PstI", "CTGCAG", "CTGCA↓G"), ("SphI", "GCATGC", "G↓CATGC"), ("MluI", "ACGCGT", "A↓CGCGT"),
]
MW_TABLE = {"A": 313.21, "T": 304.19, "G": 329.21, "C": 289.18}
COMP = {"A": "T", "T": "A", "G": "C", "C": "G"}
COMMON_MOTIFS = [
    ("TATA Box", "TATAAA", "Core promoter element"),
    ("Kozak", "GCCACCATG", "Translation start signal"),
    ("Shine-Dalgarno", "AGGAGG", "Prokaryotic ribosome binding"),
    ("CpG Island", "CG", "Methylation site"),
    ("Pribnow Box", "TATAAT", "Prokaryotic -10 element"),
    ("Poly-A Signal", "AATAAA", "mRNA 3' processing signal"),
    ("EcoRI Site", "GAATTC", "Restriction enzyme site"),
    ("BamHI Site", "GGATCC", "Restriction enzyme site"),
    ("SP1 Site", "GGGCGG", "Transcription factor binding"),
    ("AP1 Site", "TGACTCA", "Transcription factor binding"),
]
AA_CODES = {
    "ALA": "A", "ARG": "R", "ASN": "N", "ASP": "D", "CYS": "C", "GLN": "Q", "GLU": "E", "GLY": "G", "HIS": "H",
    "ILE": "I", "LEU": "L", "LYS": "K", "MET": "M", "PHE": "F", "PRO": "P", "SER": "S", "THR": "T", "TRP": "W",
    "TYR": "Y", "VAL": "V",
}
RESIDUE_BULK = {
    "GLY": 0.3, "ALA": 0.4, "VAL": 0.6, "LEU": 0.8, "ILE": 0.8, "PRO": 0.7, "PHE": 1.2, "TRP": 1.5, "MET": 1.0,
    "SER": 0.5, "THR": 0.6, "CYS": 0.6, "TYR": 1.3, "HIS": 1.1, "ASP": 0.7, "GLU": 0.9, "ASN": 0.8, "GLN": 1.0,
    "LYS": 1.1, "ARG": 1.4,
}

SYS_PROMPT = (
    "You are HelixBot, an expert AI bioinformatics assistant inside BioAnalyzer. Help users understand GC content, "
    "alignments, protein translation, restriction enzymes, ORFs, primers, codon usage, molecular weight, FASTA "
    "analysis, motif finding, phylogenetic trees, and 3D protein structures. Be concise, scientifically accurate, "
    "friendly. Use emojis sparingly. No markdown headers or asterisks."
)


# ───────────────────────── HELPERS ─────────────────────────
def clean_seq(s: str) -> str:
    return re.sub(r"[^ATGC]", "", s.upper())


def is_valid(s: str) -> bool:
    return bool(re.fullmatch(r"[ATGCatgc\s]*", s))


def revcomp(s: str) -> str:
    return "".join(COMP[b] for b in s)[::-1]


def gc_pct(s: str) -> float:
    return (s.count("G") + s.count("C")) / len(s) * 100 if s else 0.0


def seq_input(label="DNA Sequence", key=None, height=110):
    """Text box + optional file upload. Returns the cleaned sequence or None."""
    raw = st.text_area(label, key=key, height=height, placeholder="e.g. ATGCGCATTAGC…")
    if raw and not is_valid(raw):
        st.error("Only A, T, G, C characters allowed")
        return None
    return clean_seq(raw) if raw.strip() else None


def download_df(df: pd.DataFrame, filename: str, label="⬇ Export CSV"):
    st.download_button(label, df.to_csv(index=False).encode(), file_name=filename, mime="text/csv")


def download_txt(text: str, filename: str, label="⬇ Export TXT"):
    st.download_button(label, text.encode(), file_name=filename, mime="text/plain")


def read_upload(f) -> str:
    return f.getvalue().decode("utf-8", errors="replace").replace("\r\n", "\n").replace("\r", "\n")


def mol_viewer(models, style_js: str, height=480, extra_js=""):
    """Render a 3Dmol.js viewer. models = [(text, format), ...]"""
    adds = "\n".join(f"viewer.addModel({json.dumps(t)}, {json.dumps(fmt)});" for t, fmt in models)
    html = f"""
<div id="v" style="width:100%;height:{height}px;position:relative;border:1px solid #1a5a7a;border-radius:10px;"></div>
<script src="https://cdnjs.cloudflare.com/ajax/libs/3Dmol/2.1.0/3Dmol-min.js"></script>
<script>
  var viewer = $3Dmol.createViewer('v', {{backgroundColor:'#020b12'}});
  {adds}
  {style_js}
  {extra_js}
  viewer.zoomTo(); viewer.render();
</script>"""
    components.html(html, height=height + 10)


# ───────────────────────── ALGORITHMS ─────────────────────────
def align_seqs(s1: str, s2: str, gap=-2, match=1, mismatch=-1):
    m, n = len(s1), len(s2)
    dp = [[0] * (n + 1) for _ in range(m + 1)]
    for i in range(m + 1):
        dp[i][0] = i * gap
    for j in range(n + 1):
        dp[0][j] = j * gap
    for i in range(1, m + 1):
        for j in range(1, n + 1):
            sc = match if s1[i - 1] == s2[j - 1] else mismatch
            dp[i][j] = max(dp[i - 1][j - 1] + sc, dp[i - 1][j] + gap, dp[i][j - 1] + gap)
    a1, a2, mid = [], [], []
    i, j = m, n
    while i > 0 or j > 0:
        if i > 0 and j > 0 and dp[i][j] == dp[i - 1][j - 1] + (match if s1[i - 1] == s2[j - 1] else mismatch):
            a1.append(s1[i - 1]); a2.append(s2[j - 1]); mid.append("|" if s1[i - 1] == s2[j - 1] else ".")
            i -= 1; j -= 1
        elif i > 0 and dp[i][j] == dp[i - 1][j] + gap:
            a1.append(s1[i - 1]); a2.append("-"); mid.append(" "); i -= 1
        else:
            a1.append("-"); a2.append(s2[j - 1]); mid.append(" "); j -= 1
    a1, a2, mid = "".join(reversed(a1)), "".join(reversed(a2)), "".join(reversed(mid))
    matches = mid.count("|")
    return dict(a1=a1, a2=a2, mid=mid, score=dp[m][n], matches=matches,
                identity=round(matches / max(len(a1), 1) * 100, 1))


def show_alignment(res, name1="Seq1", name2="Seq2"):
    c1, c2, c3 = st.columns(3)
    c1.metric("Identity", f"{res['identity']}%")
    c2.metric("Matches", res["matches"])
    c3.metric("Score", res["score"])
    w = max(len(name1), len(name2)) + 2
    text = f"{name1:<{w}}{res['a1']}\n{'':<{w}}{res['mid']}\n{name2:<{w}}{res['a2']}"
    st.code(text, language=None)
    st.caption("| match   . mismatch   - gap")
    download_txt(
        f"Global Alignment (Needleman-Wunsch)\nIdentity: {res['identity']}%  Matches: {res['matches']}  "
        f"Score: {res['score']}\n\n{text}", "alignment.txt")


def parse_fasta(text: str):
    seqs = []
    dna = set("ATGCNRYSWKMBDHV"); rna = set("AUGCN"); pro = set("ACDEFGHIKLMNPQRSTVWYX*")
    for block in re.split(r"^>", text, flags=re.M):
        if not block.strip():
            continue
        lines = block.strip().split("\n")
        header = lines[0].strip()
        sid, _, desc = header.partition(" ")
        seq = "".join(lines[1:]).replace(" ", "").upper()
        if not seq:
            continue
        chars = set(seq)
        if chars <= dna:
            typ = "DNA"
        elif chars <= rna and "U" in chars:
            typ = "RNA"
        elif chars <= pro:
            typ = "Protein"
        else:
            typ = "DNA"
        gc = (seq.count("G") + seq.count("C")) / len(seq) * 100 if typ in ("DNA", "RNA") else 0.0
        seqs.append(dict(id=sid, description=desc, sequence=seq, length=len(seq), gc=gc, type=typ))
    return seqs


def hamming(a: str, b: str) -> float:
    n = min(len(a), len(b))
    return sum(a[i] != b[i] for i in range(n)) / max(n, 1)


def build_upgma(entries):
    """entries = [(id, seq)]. Returns nested dict tree."""
    n = len(entries)
    if n == 1:
        return dict(id=entries[0][0], dist=0.0, leaf=True)
    seqs = [clean_seq(s)[:300] for _, s in entries]
    dist = [[0.0 if i == j else hamming(seqs[i], seqs[j]) for j in range(n)] for i in range(n)]
    nodes = [dict(id=e[0], dist=0.0, leaf=True) for e in entries]
    sizes = [1] * n
    active = set(range(n))
    while len(active) > 1:
        arr = sorted(active)
        best = (float("inf"), -1, -1)
        for a in range(len(arr)):
            for b in range(a + 1, len(arr)):
                if dist[arr[a]][arr[b]] < best[0]:
                    best = (dist[arr[a]][arr[b]], arr[a], arr[b])
        d, i, j = best
        new = dict(id=f"({nodes[i]['id']},{nodes[j]['id']})", left=nodes[i], right=nodes[j], dist=d / 2, leaf=False)
        ns = sizes[i] + sizes[j]
        for k in active:
            if k in (i, j):
                continue
            dist[i][k] = dist[k][i] = (dist[i][k] * sizes[i] + dist[j][k] * sizes[j]) / ns
        nodes[i] = new; sizes[i] = ns; active.discard(j)
    return nodes[next(iter(active))]


def tree_lines(node, prefix="", is_last=True):
    out = [prefix + ("└── " if is_last else "├── ") + (node["id"] if node["leaf"] else f"[{node['dist']:.3f}]")]
    if not node["leaf"]:
        cp = prefix + ("    " if is_last else "│   ")
        out += tree_lines(node["left"], cp, False)
        out += tree_lines(node["right"], cp, True)
    return out


def parse_pdb_residues(text: str):
    res, seen = [], set()
    for line in text.split("\n"):
        if not line.startswith("ATOM"):
            continue
        if line[12:16].strip() != "CA":
            continue
        alt = line[16:17]
        if alt not in ("", " ", "A"):
            continue
        name = line[17:20].strip().upper()
        chain = (line[21:22] or " ").strip()
        try:
            num = int(line[22:26].strip())
        except ValueError:
            continue
        if name not in AA_CODES:
            continue
        key = (chain, num, name)
        if key in seen:
            continue
        seen.add(key)
        res.append(dict(chain=chain, resSeq=num, resName=name))
    return res


def apply_mutation(pdb: str, res, to_aa: str, t: float) -> str:
    if t == 0:
        return pdb
    bulk = RESIDUE_BULK.get(to_aa, 0.8) - RESIDUE_BULK.get(res["resName"], 0.8)
    out = []
    for line in pdb.split("\n"):
        if not line.startswith("ATOM") or len(line) < 54:
            out.append(line); continue
        chain = line[21:22].strip()
        try:
            num = int(line[22:26].strip())
        except ValueError:
            out.append(line); continue
        if chain != res["chain"] or num != res["resSeq"]:
            out.append(line); continue
        atom = line[12:16].strip()
        factor = 0.05 if atom in ("N", "CA", "C", "O") else 0.4
        seed = (num * 13 + ord(line[12])) % 100
        dx = math.sin(seed * 0.37) * bulk * factor * t * 2.5
        dy = math.cos(seed * 0.57) * bulk * factor * t * 1.8
        dz = math.sin(seed * 0.73) * bulk * factor * t * 2.0
        x, y, z = float(line[30:38]) + dx, float(line[38:46]) + dy, float(line[46:54]) + dz
        out.append(f"{line[:30]}{x:8.3f}{y:8.3f}{z:8.3f}{line[54:]}")
    return "\n".join(out)


def parse_sdf_atoms(text: str):
    lines = text.split("\n")
    if len(lines) < 4:
        return []
    try:
        n = int(lines[3][:3].strip())
    except ValueError:
        return []
    atoms = []
    for i in range(n):
        l = lines[4 + i] if 4 + i < len(lines) else ""
        try:
            atoms.append((float(l[0:10]), float(l[10:20]), float(l[20:30]), l[31:34].strip() or "C"))
        except ValueError:
            pass
    return atoms


def shift_sdf(text: str, dx: float, dy: float, dz: float) -> str:
    lines = text.split("\n")
    try:
        n = int(lines[3][:3].strip())
    except (ValueError, IndexError):
        return text
    for i in range(n):
        l = lines[4 + i]
        try:
            x, y, z = float(l[0:10]) + dx, float(l[10:20]) + dy, float(l[20:30]) + dz
        except ValueError:
            continue
        lines[4 + i] = f"{x:10.4f}{y:10.4f}{z:10.4f}{l[30:]}"
    return "\n".join(lines)


def dock_score(prot_pdb: str, lig_atoms):
    ca = []
    for line in prot_pdb.split("\n"):
        if line.startswith("ATOM") and line[12:16].strip() == "CA":
            try:
                ca.append((float(line[30:38]), float(line[38:46]), float(line[46:54])))
            except ValueError:
                pass
    min_d, contacts = 999.0, 0
    for (lx, ly, lz, _) in lig_atoms[:50]:
        for (px, py, pz) in ca[:200]:
            d = math.sqrt((lx - px) ** 2 + (ly - py) ** 2 + (lz - pz) ** 2)
            min_d = min(min_d, d)
            if d < 5.0:
                contacts += 1
    score = -(contacts * 0.4) - (20 / max(min_d, 1))
    return max(-15.0, min(0.0, score)), contacts, min_d


# ───────────────────────── PAGES ─────────────────────────
def page_gc():
    st.header("◎ GC Content Calculator")
    st.caption("Percentage of G & C bases — key indicator of DNA stability and Tm.")
    s = seq_input(key="gc")
    if st.button("Calculate", key="gc_btn", type="primary") and s:
        G, C, A, T = (s.count(b) for b in "GCAT")
        gc = gc_pct(s)
        label = "AT-rich" if gc < 40 else "GC-rich" if gc > 60 else "Balanced"
        c1, c2, c3, c4 = st.columns(4)
        c1.metric("GC%", f"{gc:.2f}%"); c2.metric("AT%", f"{100 - gc:.2f}%")
        c3.metric("Length", len(s)); c4.metric("Class", label)
        st.progress(min(gc / 100, 1.0), text=f"GC {gc:.1f}%  |  AT {100 - gc:.1f}%")
        st.subheader("Base Composition")
        df = pd.DataFrame({"Base": list("ATGC"), "Count": [A, T, G, C]})
        df["%"] = (df["Count"] / len(s) * 100).round(1)
        st.bar_chart(df.set_index("Base")["Count"])
        st.dataframe(df, hide_index=True)
        if len(s) < 14:
            tm, note = (A + T) * 2 + (G + C) * 4, "Wallace rule (short oligo)"
        else:
            tm, note = round(64.9 + 41 * (G + C - 16.4) / len(s), 1), "Marmur–Doty formula"
        st.metric("Estimated Tm", f"{tm} °C", help=note)
        download_df(pd.DataFrame([["GC%", f"{gc:.2f}"], ["AT%", f"{100 - gc:.2f}"], ["Length", len(s)],
                                  ["A", A], ["T", T], ["G", G], ["C", C]], columns=["Metric", "Value"]),
                    "gc_content.csv")


def page_rc():
    st.header("⇄ Reverse Complement")
    s = seq_input(key="rc")
    if st.button("Compute", key="rc_btn", type="primary") and s:
        comp = "".join(COMP[b] for b in s)
        rev = s[::-1]
        rc = comp[::-1]
        st.text("5'→3' Original"); st.code(s, language=None)
        st.text("Complement (3'→5')"); st.code(comp, language=None)
        st.text("Reverse (3'→5')"); st.code(rev, language=None)
        st.text("Reverse Complement"); st.code(rc, language=None)
        download_txt(f"Original:\n{s}\n\nComplement:\n{comp}\n\nReverse:\n{rev}\n\nReverse Complement:\n{rc}",
                     "reverse_complement.txt")


def page_translate():
    st.header("⬡ DNA → Protein")
    s = seq_input(key="tr")
    if st.button("Translate", key="tr_btn", type="primary") and s:
        if len(s) < 3:
            st.error("Need at least 3 bases"); return
        rows = []
        for i in range(0, len(s) - 2, 3):
            cod = s[i:i + 3]
            aa = CODON_TABLE.get(cod, "???")
            rows.append((len(rows) + 1, cod, aa))
            if aa == "Stop":
                break
        df = pd.DataFrame(rows, columns=["Position", "Codon", "Amino Acid"])
        st.metric("Amino acids", int((df["Amino Acid"] != "Stop").sum()))
        st.code("-".join(df["Amino Acid"]), language=None)
        st.dataframe(df, hide_index=True)
        download_df(df, "translation.csv")


def page_align():
    st.header("≡ Global Alignment")
    st.caption("Needleman–Wunsch. Match +1 · Mismatch −1 · Gap −2. Max 200 bp.")
    s1 = seq_input("Sequence 1", key="al1", height=80)
    s2 = seq_input("Sequence 2", key="al2", height=80)
    if st.button("Align", type="primary"):
        if not s1 or not s2:
            st.error("Enter both sequences"); return
        if len(s1) > 200 or len(s2) > 200:
            st.error("Max 200 bp each"); return
        show_alignment(align_seqs(s1, s2))


def page_re():
    st.header("✂ Restriction Enzyme Cut Sites")
    s = seq_input(key="re")
    if st.button("Find Sites", type="primary") and s:
        rows = []
        for name, site, cut in ENZYMES:
            pos = [m.start() + 1 for m in re.finditer(f"(?={site})", s)]
            if pos:
                rows.append((name, site, cut, ";".join(map(str, pos)), len(pos)))
        if not rows:
            st.info("No recognition sites found."); return
        df = pd.DataFrame(rows, columns=["Enzyme", "Recognition Site", "Cut", "Positions", "Count"])
        st.success(f"{len(df)} enzyme(s) cut this sequence")
        st.dataframe(df, hide_index=True)
        download_df(df, "restriction_sites.csv")


def page_orf():
    st.header("▶ ORF Finder")
    s = seq_input(key="orf")
    if st.button("Find ORFs", type="primary") and s:
        if len(s) < 6:
            st.error("Sequence too short"); return
        found = []
        for frame in range(3):
            in_orf, start = False, 0
            for i in range(frame, len(s) - 2, 3):
                aa = CODON_TABLE.get(s[i:i + 3], "???")
                if not in_orf and aa == "Met":
                    in_orf, start = True, i
                elif in_orf and aa == "Stop":
                    found.append((frame + 1, start + 1, i + 3, i + 3 - start, (i + 3 - start) // 3 - 1))
                    in_orf = False
        found.sort(key=lambda r: -r[3])
        if not found:
            st.info("No ORFs found."); return
        df = pd.DataFrame(found, columns=["Frame", "Start", "End", "Length (bp)", "Length (aa)"])
        st.success(f"{len(df)} ORF(s) found")
        st.dataframe(df, hide_index=True)
        download_df(df, "orfs.csv")


def page_primer():
    st.header("⫶ Primer Designer")
    st.caption("Auto-designs 20 bp forward and reverse primers (sequence ≥ 40 bp).")
    s = seq_input(key="pr")

    def tm(x):
        if len(x) < 14:
            return (x.count("A") + x.count("T")) * 2 + (x.count("G") + x.count("C")) * 4
        return 64.9 + 41 * (x.count("G") + x.count("C") - 16.4) / len(x)

    def dimer(x):
        return bool(re.search(r"(.{4,}).*\1", x))

    if st.button("Design Primers", type="primary") and s:
        if len(s) < 40:
            st.error("Need at least 40 bp"); return
        fwd, rev = s[:20], revcomp(s[-20:])
        st.metric("Amplicon", f"{len(s)} bp")
        df = pd.DataFrame([
            ["Forward", fwd, round(gc_pct(fwd), 1), round(tm(fwd), 1), 20, "Yes" if dimer(fwd) else "No"],
            ["Reverse", rev, round(gc_pct(rev), 1), round(tm(rev), 1), 20, "Yes" if dimer(rev) else "No"],
        ], columns=["Primer", "Sequence", "GC%", "Tm (°C)", "Length", "Dimer Risk"])
        st.dataframe(df, hide_index=True)
        dtm = abs(tm(fwd) - tm(rev))
        (st.warning if dtm > 5 else st.success)(f"ΔTm = {dtm:.1f} °C " + ("⚠ > 5 °C" if dtm > 5 else "✓ good balance"))
        download_df(df, "primers.csv")


def page_codon():
    st.header("⊞ Codon Usage")
    s = seq_input(key="cu")
    if st.button("Analyze", type="primary") and s:
        if len(s) < 3:
            st.error("Need at least 3 bases"); return
        counts = {}
        for i in range(0, len(s) - 2, 3):
            counts[s[i:i + 3]] = counts.get(s[i:i + 3], 0) + 1
        total = sum(counts.values())
        df = pd.DataFrame([(c, CODON_TABLE.get(c, "???"), n, round(n / total * 100, 1)) for c, n in counts.items()],
                          columns=["Codon", "Amino Acid", "Count", "Frequency (%)"]).sort_values("Count", ascending=False)
        st.metric("Total codons", total)
        st.bar_chart(df.set_index("Codon")["Count"])
        st.dataframe(df, hide_index=True)
        download_df(df, "codon_usage.csv")


def page_mw():
    st.header("⚖ Molecular Weight")
    s = seq_input(key="mw")
    if st.button("Calculate MW", type="primary") and s:
        cnt = {b: s.count(b) for b in "ATGC"}
        ss = sum(cnt[b] * MW_TABLE[b] for b in cnt) - 61.96
        ds = ss * 2
        c1, c2, c3 = st.columns(3)
        c1.metric("Length", f"{len(s)} bp"); c2.metric("ssDNA", f"{ss / 1000:.2f} kDa"); c3.metric("dsDNA", f"{ds / 1000:.2f} kDa")
        df = pd.DataFrame([(b, cnt[b], round(cnt[b] * MW_TABLE[b], 1)) for b in "ATGC"], columns=["Base", "Residues", "Mass (Da)"])
        st.dataframe(df, hide_index=True)
        download_df(pd.DataFrame([["Length (bp)", len(s)], ["ssDNA MW (Da)", round(ss, 1)], ["dsDNA MW (Da)", round(ds, 1)]],
                                 columns=["Property", "Value"]), "molecular_weight.csv")


def page_fasta():
    st.header("📂 FASTA Parser")
    f = st.file_uploader("Upload FASTA", type=["fasta", "fa", "fna", "faa", "txt"], key="fasta_up")
    if not f:
        st.info("Upload a .fasta / .fa / .fna / .faa file to parse, browse, align and export sequences."); return
    seqs = parse_fasta(read_upload(f))
    if not seqs:
        st.error("No valid FASTA sequences found."); return
    st.success(f"Parsed {len(seqs)} sequence(s) from {f.name}")
    view = st.radio("View", ["📋 List", "📊 Stats", "🔗 Align"], horizontal=True)
    df = pd.DataFrame([{k: v for k, v in s.items() if k != "sequence"} for s in seqs])
    df["gc"] = df["gc"].round(2)

    if view == "📋 List":
        q = st.text_input("Search by ID or description").lower()
        shown = df[df["id"].str.lower().str.contains(q, regex=False) | df["description"].str.lower().str.contains(q, regex=False)]
        st.dataframe(shown, hide_index=True)
        download_df(df, "fasta_stats.csv")
        pick = st.selectbox("Inspect sequence", [s["id"] for s in seqs])
        sel = next(s for s in seqs if s["id"] == pick)
        st.write(f"**{sel['id']}** · {sel['type']} · {sel['length']:,} bp" + (f" · GC {sel['gc']:.2f}%" if sel["gc"] else ""))
        if sel["description"]:
            st.caption(sel["description"])
        st.code(sel["sequence"][:200] + ("…" if sel["length"] > 200 else ""), language=None)
        download_txt(f">{sel['id']} {sel['description']}\n{sel['sequence']}", f"{sel['id']}.fasta", "⬇ Export FASTA")
    elif view == "📊 Stats":
        gcs = df[df["gc"] > 0]["gc"]
        c1, c2, c3, c4 = st.columns(4)
        c1.metric("Total", len(df)); c2.metric("Avg length", f"{df['length'].mean():.0f} bp")
        c3.metric("Avg GC%", f"{gcs.mean():.1f}%" if len(gcs) else "n/a"); c4.metric("Max / Min", f"{df['length'].max():,} / {df['length'].min():,}")
        st.write("Types:", df["type"].value_counts().to_dict())
        buckets = [f"{i * 20}-{i * 20 + 20}%" for i in range(5)]
        counts = [int(((df["gc"] >= i * 20) & (df["gc"] < (i + 1) * 20)).sum()) for i in range(5)]
        st.subheader("GC% distribution")
        st.bar_chart(pd.DataFrame({"count": counts}, index=buckets))
        lo, hi = df.loc[df["length"].idxmin()], df.loc[df["length"].idxmax()]
        st.write(f"Longest: **{hi['id']}** ({hi['length']:,} bp) · Shortest: **{lo['id']}** ({lo['length']:,} bp)")
        download_df(df, "fasta_stats.csv")
    else:
        dna = [s for s in seqs if s["type"] == "DNA"]
        if len(dna) < 2:
            st.warning("Need at least two DNA sequences."); return
        ids = [s["id"] for s in dna]
        a = st.selectbox("Sequence 1", ids, index=0)
        b = st.selectbox("Sequence 2", ids, index=1)
        if st.button("Run Alignment", type="primary"):
            sa = clean_seq(next(s for s in dna if s["id"] == a)["sequence"])[:200]
            sb = clean_seq(next(s for s in dna if s["id"] == b)["sequence"])[:200]
            if not sa or not sb:
                st.error("Selected sequences must be DNA/RNA."); return
            st.caption("First 200 bp of each sequence are aligned.")
            show_alignment(align_seqs(sa, sb), a[:8], b[:8])


def page_pdb():
    st.header("🔬 3D PDB Viewer")
    f = st.file_uploader("Upload .pdb file (from rcsb.org)", type=["pdb", "ent", "txt"], key="pdb_up")
    if not f:
        st.info("Real ribbon / surface / stick rendering via 3Dmol.js. Get free PDB files at rcsb.org."); return
    text = read_upload(f)
    atoms = [l for l in text.split("\n") if l.startswith(("ATOM", "HETATM"))]
    if not atoms:
        st.error("No ATOM records found."); return
    c1, c2, c3 = st.columns(3)
    c1.metric("Chains", len({l[21:22] for l in atoms})); c2.metric("Residues", len({l[22:26].strip() + l[21:22] for l in atoms}))
    c3.metric("Atoms", f"{len(atoms):,}")
    style = st.radio("Display style", ["Ribbon", "Surface", "Stick", "Wire"], horizontal=True)
    scheme = st.radio("Color scheme", ["Rainbow", "By Chain", "Secondary", "Element"], horizontal=True)
    cs = {"Rainbow": "spectrum", "By Chain": "chainHetatm", "Secondary": "ssJmol", "Element": "elementColors"}[scheme]
    if style == "Ribbon":
        js = f"viewer.setStyle({{}}, {{cartoon:{{colorscheme:'{cs}'}}}});"
    elif style == "Surface":
        js = (f"viewer.setStyle({{}}, {{cartoon:{{colorscheme:'{cs}',opacity:0.4}}}});"
              f"viewer.addSurface($3Dmol.SurfaceType.MS, {{opacity:0.85, colorscheme:'{cs}'}});")
    elif style == "Stick":
        js = f"viewer.setStyle({{}}, {{stick:{{colorscheme:'{cs}',radius:0.1}}}});"
    else:
        js = f"viewer.setStyle({{}}, {{line:{{colorscheme:'{cs}'}}}});"
    mol_viewer([(text, "pdb")], js, 520)
    st.caption("Drag to rotate · Scroll to zoom · Right-drag to pan")


def page_mutant():
    st.header("🧬 Protein Mutation Timeline")
    f = st.file_uploader("Upload .pdb file", type=["pdb", "ent", "txt"], key="mut_up")
    if not f:
        st.info("Upload a PDB, pick a residue, choose the target amino acid, and slide through the morph."); return
    pdb = read_upload(f).lstrip("\ufeff")
    residues = parse_pdb_residues(pdb)
    if not residues:
        st.error("No standard protein residues (CA atoms) found."); return
    st.success(f"Detected {len(residues)} residues.")
    labels = [f"{r['resName']} {r['chain']}{r['resSeq']}" for r in residues]
    idx = st.selectbox("Residue to mutate", range(len(residues)), format_func=lambda i: labels[i])
    res = residues[idx]
    target = st.selectbox("Mutate to", [a for a in AA_CODES if a != res["resName"]])
    st.info(f"Mutation: **{res['resName']}{res['resSeq']}{AA_CODES[target]}** · Chain {res['chain'] or 'A'} · Position {res['resSeq']}")
    t = st.select_slider("Morph progress", options=[0, 25, 50, 75, 100], value=0, format_func=lambda v: f"{v}%") / 100
    mutated = apply_mutation(pdb, res, target, t)
    sel = f"{{chain:'{res['chain']}', resi:{res['resSeq']}}}" if res["chain"] else f"{{resi:{res['resSeq']}}}"
    js = (f"viewer.setStyle({{}}, {{cartoon:{{color:'spectrum',opacity:0.7}}}});"
          f"viewer.setStyle({sel}, {{stick:{{color:'#f9a825',radius:0.3}}, sphere:{{color:'#f9a825',radius:0.4}}}});")
    mol_viewer([(mutated, "pdb")], js, 480)
    c1, c2, c3 = st.columns(3)
    c1.metric("Sidechain Δ", f"{t * RESIDUE_BULK.get(target, 0.8) * 2.5:.2f} Å")
    c2.metric("Polarity", "Changed" if t > 0.5 else "Same"); c3.metric("Progress", f"{t * 100:.0f}%")
    st.warning("Visual morph only. Real energy minimisation needs PyMOL/Rosetta.")
    st.download_button("⬇ Download mutated PDB", mutated.encode(), file_name="mutant.pdb")


def page_dock():
    st.header("⚓ Interactive Docking Viewer")
    c1, c2 = st.columns(2)
    pf = c1.file_uploader("Protein (.pdb)", type=["pdb", "ent", "txt"], key="dock_p")
    lf = c2.file_uploader("Ligand (.sdf)", type=["sdf", "mol", "txt"], key="dock_l")
    if not (pf and lf):
        st.info("Upload both a protein PDB and a ligand SDF (e.g. from PubChem)."); return
    prot, lig = read_upload(pf), read_upload(lf)
    if "ATOM" not in prot:
        st.error("No ATOM records found in protein."); return
    atoms = parse_sdf_atoms(lig)
    if not atoms:
        st.error("No atoms found in SDF."); return
    st.subheader("Move ligand (Å)")
    s1, s2, s3 = st.columns(3)
    dx = s1.slider("X", -30.0, 30.0, 0.0, 0.5); dy = s2.slider("Y", -30.0, 30.0, 0.0, 0.5); dz = s3.slider("Z", -30.0, 30.0, 0.0, 0.5)
    lig_shifted = shift_sdf(lig, dx, dy, dz)
    moved = parse_sdf_atoms(lig_shifted)
    score, contacts, mind = dock_score(prot, moved)
    label = "Strong ✅" if score < -8 else "Moderate ⚠" if score < -4 else "Weak ❌"
    m1, m2, m3 = st.columns(3)
    m1.metric("Score", f"{score:.1f} kcal/mol", label); m2.metric("Contacts", contacts); m3.metric("Nearest", f"{mind:.1f} Å")
    js = ("viewer.setStyle({model:0}, {cartoon:{color:'spectrum',opacity:0.85}});"
          "viewer.setStyle({model:1}, {stick:{colorscheme:'elementColors',radius:0.2}});"
          "viewer.addSurface($3Dmol.SurfaceType.VDW, {opacity:0.55,colorscheme:'elementColors'}, {model:1});")
    mol_viewer([(prot, "pdb"), (lig_shifted, "sdf")], js, 520)
    st.caption(f"Ligand atoms: {len(atoms)} · Heuristic score only, not a real docking calculation.")


def page_motif():
    st.header("🔍 Motif & Pattern Search")
    s = seq_input(key="mo")
    custom = st.text_input("Custom pattern (optional, IUPAC allowed)", placeholder="e.g. ATGCCC").upper().strip()
    fuzzy = st.checkbox("Allow 1 mismatch (patterns ≥ 6 bp)")
    with st.expander("Common motifs reference"):
        st.dataframe(pd.DataFrame(COMMON_MOTIFS, columns=["Name", "Pattern", "Description"]), hide_index=True)

    def find(seq, pat):
        hits = []
        for i in range(len(seq) - len(pat) + 1):
            sub = seq[i:i + len(pat)]
            if sub == pat:
                hits.append((i + 1, sub, 0))
            elif fuzzy and len(pat) >= 6 and sum(a != b for a, b in zip(sub, pat)) == 1:
                hits.append((i + 1, sub, 1))
        return hits

    if st.button("Search Motifs", type="primary") and s:
        if len(s) < 4:
            st.error("Sequence too short"); return
        motifs = list(COMMON_MOTIFS)
        if custom:
            if not re.fullmatch(r"[ATGCNRYMKSWHBVD]+", custom):
                st.error("Invalid pattern characters"); return
            motifs.append(("Custom Pattern", custom, "User-defined motif"))
        rc = revcomp(s)
        rows = []
        for name, pat, desc in motifs:
            for pos, m, mm in find(s, pat):
                rows.append((name, pat, desc, "+", pos, m, mm))
            for pos, m, mm in find(rc, pat):
                rows.append((name, pat, desc, "-", pos, m, mm))
        if not rows:
            st.info("No motifs found in this sequence."); return
        df = pd.DataFrame(rows, columns=["Motif", "Pattern", "Description", "Strand", "Position", "Match", "Mismatches"])
        st.success(f"{df['Motif'].nunique()} motif(s), {len(df)} hit(s)")
        st.dataframe(df, hide_index=True)
        download_df(df, "motif_results.csv")


def page_phylo():
    st.header("🌿 Phylogenetic Tree Builder")
    st.caption("UPGMA with Hamming distance. Min 2, max 20 sequences (first 300 bp used).")
    if "phylo" not in st.session_state:
        st.session_state.phylo = []
    entries = st.session_state.phylo

    f = st.file_uploader("Upload FASTA", type=["fasta", "fa", "fna", "txt"], key="ph_up")
    if f and st.button("Load FASTA sequences"):
        seqs = parse_fasta(read_upload(f))
        if len(seqs) < 2:
            st.error(f"Need at least 2 sequences. Found: {len(seqs)}")
        else:
            st.session_state.phylo = [(s["id"], s["sequence"]) for s in seqs[:20]]
            st.rerun()

    with st.form("add_seq", clear_on_submit=True):
        sid = st.text_input("Label", placeholder="Species_A")
        seq = st.text_area("Sequence", height=80)
        if st.form_submit_button("Add Sequence"):
            if not seq.strip():
                st.error("Enter a sequence")
            elif not is_valid(seq):
                st.error("Only A, T, G, C")
            else:
                entries.append((sid.strip() or f"Seq{len(entries) + 1}", clean_seq(seq)))
                st.rerun()

    if entries:
        st.subheader(f"Sequences ({len(entries)}/20)")
        for i, (eid, es) in enumerate(entries):
            c1, c2 = st.columns([5, 1])
            c1.write(f"**{eid}** · {len(es)} bp")
            if c2.button("✕", key=f"rm{i}"):
                entries.pop(i); st.rerun()
        if st.button("Clear all"):
            st.session_state.phylo = []; st.rerun()

    if len(entries) >= 2 and st.button("🌿 Build Tree", type="primary"):
        tree = build_upgma(entries)
        lines = tree_lines(tree)
        st.subheader("Tree")
        st.code("\n".join(lines), language=None)
        cs = [clean_seq(s)[:300] for _, s in entries]
        mat = pd.DataFrame([[round(hamming(a, b), 4) for b in cs] for a in cs],
                           index=[e[0] for e in entries], columns=[e[0] for e in entries])
        st.subheader("Distance matrix")
        st.dataframe(mat)
        download_txt(f"Phylogenetic Tree (UPGMA, Hamming distance)\nBuilt from {len(entries)} sequences\n\nTree:\n"
                     + "\n".join(lines) + "\n\nDistance Matrix:\n" + mat.to_string(), "phylo_tree.txt")


def get_groq_key():
    try:
        k = st.secrets.get("GROQ_API_KEY", "")
    except Exception:
        k = ""
    return k or os.environ.get("GROQ_API_KEY", "")


def page_ai():
    st.header("🤖 HelixBot")
    st.caption("Powered by Groq · Llama 3.3 70B")
    if "chat" not in st.session_state:
        st.session_state.chat = [
            {
                "role": "assistant",
                "content": "Hi! I'm HelixBot 🧬 — your AI bioinformatics assistant. Ask me anything!",
            }
        ]
    for m in st.session_state.chat:
        with st.chat_message(m["role"]):
            st.write(m["content"])

    prompt = st.chat_input("Ask about your results…")
    if prompt:
        st.session_state.chat.append({"role": "user", "content": prompt})
        with st.chat_message("user"):
            st.write(prompt)

        key = get_groq_key().strip()
        with st.chat_message("assistant"):
            if not key:
                reply = "AI assistant is not configured. Set GROQ_API_KEY in .streamlit/secrets.toml or as an environment variable."
            else:
                try:
                    sys_msg = globals().get("SYS_PROMPT", "You are HelixBot, a helpful bioinformatics assistant.")
                    with st.spinner("Thinking…"):
                        r = requests.post(
                            "https://api.groq.com/openai/v1/chat/completions",
                            headers={
                                "Authorization": f"Bearer {key}",
                                "Content-Type": "application/json",
                            },
                            json={
                                "model": "llama-3.3-70b-versatile",
                                "max_tokens": 1000,
                                "temperature": 0.7,
                                "messages": [{"role": "system", "content": sys_msg}] + st.session_state.chat,
                            },
                            timeout=60,
                        )
                    data = r.json()
                    if "choices" in data and data["choices"]:
                        reply = data["choices"][0].get("message", {}).get("content", "Sorry, no response.")
                    elif "error" in data:
                        err_msg = data["error"].get("message", str(data["error"]))
                        reply = f"Groq API error ({r.status_code}): {err_msg}"
                    else:
                        reply = f"Unexpected response ({r.status_code}): {data}"
                except Exception as e:
                    reply = f"Network error: {e}"
            st.write(reply)
        st.session_state.chat.append({"role": "assistant", "content": reply})


# ───────────────────────── NAVIGATION ─────────────────────────
PAGES = {
    "Core tools": {
        "◎ GC Content": page_gc, "⇄ Reverse Complement": page_rc, "⬡ Protein Translation": page_translate,
        "≡ Alignment": page_align, "✂ Enzymes": page_re, "▶ ORF Finder": page_orf, "⫶ Primer Design": page_primer,
        "⊞ Codon Usage": page_codon, "⚖ Molecular Weight": page_mw,
    },
    "Structure": {"🧬 Mutant Viewer": page_mutant, "⚓ Docking": page_dock, "🔬 3D PDB Viewer": page_pdb},
    "Advanced": {"📂 FASTA Parser": page_fasta, "🔍 Motif Finder": page_motif, "🌿 Phylogenetic Tree": page_phylo},
    "Assistant": {"🤖 HelixBot": page_ai},
}

st.sidebar.title("⬡ BioAnalyzer")
st.sidebar.caption("DNA · FASTA · MOTIF · PHYLO · 3D STRUCTURE")
group = st.sidebar.radio("Category", list(PAGES))
choice = st.sidebar.radio("Tool", list(PAGES[group]))
PAGES[group][choice]()
