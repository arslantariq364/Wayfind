# Regenerates the README diagrams: python3 scripts/readme-diagrams.py docs/readme/diagrams
# Keep the weights below in sync with CATEGORY_WEIGHTS in src/lib/engine/types.ts.
import sys
O = sys.argv[1]
FONT = "font-family=\"-apple-system,'Segoe UI',Helvetica,Arial,sans-serif\""
INK, MUT, LINE, BG, CARD = "#16181c", "#5b6470", "#dfe7e2", "#f6faf7", "#ffffff"
G9, G7, G5, G3, G1 = "#14532d", "#15803d", "#22c55e", "#86efac", "#e8f7ee"

def wrap(w, h, body, title):
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" role="img" aria-label="{title}" {FONT}>
<defs>
  <marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="{G7}"/></marker>
  <filter id="sh" x="-10%" y="-10%" width="120%" height="140%"><feDropShadow dx="0" dy="3" stdDeviation="5" flood-color="#14532d" flood-opacity="0.08"/></filter>
  <pattern id="dots" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="1.5" cy="1.5" r="1.1" fill="#d7e5dc"/></pattern>
</defs>
<rect width="{w}" height="{h}" rx="22" fill="{BG}"/>
<rect width="{w}" height="{h}" rx="22" fill="url(#dots)"/>
<rect x="0.5" y="0.5" width="{w-1}" height="{h-1}" rx="21.5" fill="none" stroke="{LINE}"/>
{body}
</svg>'''

def box(x, y, w, h, title, sub="", fill=CARD, stroke=LINE, tc=INK, sc=MUT, r=14, ts=15, tag=None):
    s = f'<g filter="url(#sh)"><rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill}" stroke="{stroke}"/></g>'
    cy = y + h/2 + (-(8) if sub else 5)
    s += f'<text x="{x+w/2}" y="{cy}" text-anchor="middle" font-size="{ts}" font-weight="650" fill="{tc}">{title}</text>'
    if sub:
        for i, line in enumerate(sub.split("|")):
            s += f'<text x="{x+w/2}" y="{cy+19+i*16}" text-anchor="middle" font-size="12" fill="{sc}">{line}</text>'
    return s

def arrow(x1, y1, x2, y2, dash=False):
    d = ' stroke-dasharray="5 5"' if dash else ""
    return f'<path d="M{x1} {y1} L{x2} {y2}" stroke="{G7}" stroke-width="2" fill="none" marker-end="url(#ar)"{d}/>'

def path(d, dash=False):
    dd = ' stroke-dasharray="5 5"' if dash else ""
    return f'<path d="{d}" stroke="{G7}" stroke-width="2" fill="none" marker-end="url(#ar)"{dd}/>'

def heading(x, y, t, sub=None):
    s = f'<text x="{x}" y="{y}" font-size="22" font-weight="750" fill="{INK}">{t}</text>'
    if sub: s += f'<text x="{x}" y="{y+22}" font-size="13" fill="{MUT}">{sub}</text>'
    return s

def pill(x, y, t, fill=G1, color=G9):
    w = len(t)*6.6 + 22
    return f'<rect x="{x}" y="{y}" width="{w}" height="22" rx="11" fill="{fill}"/><text x="{x+w/2}" y="{y+15}" text-anchor="middle" font-size="11.5" font-weight="600" fill="{color}">{t}</text>', w

# ---------------- 1. Architecture ----------------
W, H = 1200, 600
b = heading(40, 56, "System architecture", "From trusted sources to a ranked, personal feed")
# Sources column
b += f'<text x="40" y="118" font-size="11" font-weight="700" letter-spacing="1.5" fill="{G7}">SOURCES</text>'
srcs = [("Official APIs", "Remotive · Arbeitnow · Codeforces|Kaggle · MS Learn · CLIST"),
        ("Polite crawler", "Devpost · MLH · Unstop · GDG|robots.txt + rate limits"),
        ("Hand-checked list", "HEC · Chevening · PIAIC|ICPC · SOFTEC · ~100 entries")]
for i, (t, s) in enumerate(srcs):
    y = 132 + i*112
    b += box(40, y, 250, 92, t, s)
    b += path(f"M290 {y+46} C 330 {y+46}, 330 270, 362 270")
# Sync
b += box(366, 216, 190, 108, "Sync job", "GitHub Actions + Vercel Cron|every 6 h · 20+ sources|in parallel", fill=G1, stroke=G3)
b += arrow(556, 270, 600, 270)
b += box(604, 216, 180, 108, "Clean + trust", "dedupe by canonical URL|free / paid · deadline state|open to Pakistan")
b += arrow(784, 270, 828, 270)
# DB
b += f'''<g filter="url(#sh)"><path d="M832 232 a76 18 0 0 1 152 0 v78 a76 18 0 0 1 -152 0z" fill="{G7}"/><ellipse cx="908" cy="232" rx="76" ry="18" fill="{G5}"/></g>
<text x="908" y="282" text-anchor="middle" font-size="15" font-weight="700" fill="#fff">Supabase</text>
<text x="908" y="300" text-anchor="middle" font-size="12" fill="#dcfce7">Postgres · RLS · Auth</text>'''
# Engine
b += arrow(908, 330, 908, 384)
b += box(800, 388, 216, 92, "Matching engine", "5 layers · eligibility first|0–100 score + reasons", fill=INK, stroke=INK, tc="#fff", sc="#b8c2bd")
# Resume -> gemini -> profile
b += f'<text x="40" y="478" font-size="11" font-weight="700" letter-spacing="1.5" fill="{G7}">USER</text>'
b += box(40, 492, 170, 72, "Resume", "PDF / DOC / DOCX|read in memory")
b += arrow(210, 528, 254, 528)
b += box(258, 492, 190, 72, "Gemini parser", "strict JSON schema|cached by text hash", fill=G1, stroke=G3)
b += arrow(448, 528, 492, 528)
b += box(496, 492, 170, 72, "Profile", "skills · goals|education · location")
b += path("M666 528 C 740 528, 740 434, 796 434")
# Outputs
b += f'<path d="M1016 434 H1032" stroke="{G7}" stroke-width="2"/><path d="M1032 367 V547" stroke="{G7}" stroke-width="2" fill="none"/>'
outs = [("Ranked feed", 344), ("Alerts", 404), ("AI insight", 464), ("Assistant", 524)]
b += f'<text x="1054" y="330" font-size="11" font-weight="700" letter-spacing="1.5" fill="{G7}">FOR THE USER</text>'
for t, y in outs:
    b += arrow(1032, y+23, 1052, y+23)
    b += f'<g filter="url(#sh)"><rect x="1054" y="{y}" width="124" height="46" rx="12" fill="{CARD}" stroke="{LINE}"/></g><circle cx="1072" cy="{y+23}" r="4" fill="{G5}"/><text x="1084" y="{y+28}" font-size="13.5" font-weight="650" fill="{INK}">{t}</text>'
b += f'<path d="M1050 434 L1050 434" />'
open(f"{O}/architecture.svg", "w").write(wrap(W, H, b, "Wayfind system architecture"))

# ---------------- 2. User flow ----------------
W, H = 1200, 300
b = heading(40, 56, "How a student uses Wayfind", "Four steps, about two minutes")
steps = [("1", "Upload resume", "Gemini fills your skills,|education and goals"),
         ("2", "Get your feed", "Every listing scored|0–100 with reasons"),
         ("3", "Ask the AI", "Why it fits, what's missing,|chat with the Assistant"),
         ("4", "Never miss it", "Alerts, saved list and|one-click calendar")]
for i, (n, t, s) in enumerate(steps):
    x = 40 + i*286
    b += f'<g filter="url(#sh)"><rect x="{x}" y="100" width="250" height="160" rx="18" fill="{CARD}" stroke="{LINE}"/></g>'
    b += f'<circle cx="{x+40}" cy="140" r="20" fill="{G7 if i==0 else G1}"/><text x="{x+40}" y="146" text-anchor="middle" font-size="16" font-weight="750" fill="{"#fff" if i==0 else G9}">{n}</text>'
    b += f'<text x="{x+24}" y="196" font-size="18" font-weight="700" fill="{INK}">{t}</text>'
    for j, line in enumerate(s.split("|")):
        b += f'<text x="{x+24}" y="{220+j*18}" font-size="13" fill="{MUT}">{line}</text>'
    if i < 3:
        b += arrow(x+254, 180, x+282, 180)
open(f"{O}/user-flow.svg", "w").write(wrap(W, H, b, "How a student uses Wayfind"))

# ---------------- 3. Matching engine ----------------
W, H = 1200, 520
b = heading(40, 56, "The matching engine", "Every user × listing pair goes through six layers")
layers = [("0", "Normalize", "“ReactJS” → React,|skills graph", None),
          ("1", "Eligibility gate", "education · location|dates · hard rules", "gate"),
          ("2", "Skills", "match depth, or gap-|closing for courses", None),
          ("3", "Domain + goals", "field, role and|career goals", None),
          ("4", "Experience", "seniority, years,|education fit", None),
          ("5", "Geography", "remote / on-site,|city, cost", None)]
x0, y0, bw, gap = 40, 110, 168, 16
for i, (n, t, s, kind) in enumerate(layers):
    x = x0 + i*(bw+gap)
    dark = kind == "gate"
    b += f'<g filter="url(#sh)"><rect x="{x}" y="{y0}" width="{bw}" height="150" rx="16" fill="{INK if dark else CARD}" stroke="{INK if dark else LINE}"/></g>'
    b += f'<text x="{x+18}" y="{y0+32}" font-size="11" font-weight="700" letter-spacing="1.5" fill="{G3 if dark else G7}">LAYER {n}</text>'
    b += f'<text x="{x+18}" y="{y0+62}" font-size="17" font-weight="700" fill="{"#fff" if dark else INK}">{t}</text>'
    for j, line in enumerate(s.split("|")):
        b += f'<text x="{x+18}" y="{y0+90+j*18}" font-size="12.5" fill="{"#b8c2bd" if dark else MUT}">{line}</text>'
    if i < 5:
        b += arrow(x+bw+1, y0+75, x+bw+gap-1, y0+75)
# gate outcomes
gx = x0 + (bw+gap)
for k, (lab, f, c) in enumerate([("eligible", G1, G9), ("conditional", "#fef3c7", "#92400e"), ("ineligible", "#fee2e2", "#991b1b")]):
    p, w = pill(gx + 6 + [0, 0, 0][k], 276 + k*28, lab, f, c); b += p
b += f'<text x="{gx}" y="372" font-size="12" fill="{MUT}">ineligible listings are dropped</text>'
# Score output
b += f'<path d="M{x0+2*(bw+gap)+bw/2} 300 H {x0+5*(bw+gap)+bw/2}" stroke="{G3}" stroke-width="2"/>'
for i in range(2, 6):
    xx = x0 + i*(bw+gap) + bw/2
    b += f'<path d="M{xx} 262 V 300" stroke="{G3}" stroke-width="2"/>'
mid = x0 + 4*(bw+gap) - gap/2
b += arrow(mid, 300, mid, 352)
b += f'<text x="{x0+2*(bw+gap)}" y="324" font-size="11" fill="{MUT}">weighted by category (see next chart)</text>'
b += f'<g filter="url(#sh)"><rect x="{mid-210}" y="356" width="420" height="124" rx="18" fill="{CARD}" stroke="{G3}"/></g>'
# score ring
cx, cy, r = mid-140, 418, 40
import math
frac = 0.88
ang = 2*math.pi*frac
ex, ey = cx + r*math.sin(ang), cy - r*math.cos(ang)
b += f'<circle cx="{cx}" cy="{cy}" r="{r}" stroke="{G1}" stroke-width="8" fill="none"/>'
b += f'<path d="M{cx} {cy-r} A{r} {r} 0 1 1 {ex:.1f} {ey:.1f}" stroke="{G5}" stroke-width="8" fill="none" stroke-linecap="round"/>'
b += f'<text x="{cx}" y="{cy+8}" text-anchor="middle" font-size="22" font-weight="800" fill="{G9}">88</text>'
b += f'<text x="{mid-78}" y="398" font-size="17" font-weight="700" fill="{INK}">Match score 0–100</text>'
b += f'<text x="{mid-78}" y="422" font-size="12.5" fill="{MUT}">+ plain-language reasons:</text>'
b += f'<text x="{mid-78}" y="442" font-size="12.5" fill="{G7}">✓ Matches 5/5 required skills</text>'
b += f'<text x="{mid-78}" y="461" font-size="12.5" fill="{G7}">✓ Open in Pakistan · Remote</text>'
open(f"{O}/matching-engine.svg", "w").write(wrap(W, H, b, "Wayfind matching engine layers"))

# ---------------- 4. Category weights ----------------
W = {"jobs": (60,12,20,8), "internships": (55,15,22,8), "research": (45,25,22,8), "hackathons": (55,30,5,10),
     "scholarships": (20,30,40,10), "competitions": (65,25,10,0), "courses": (70,15,15,0), "events": (20,45,5,30)}
names = {"competitions": "Coding contests"}
cols = [("Skills", G7, "#fff"), ("Domain", G5, "#fff"), ("Experience", G3, G9), ("Geography", "#d6e4dc", INK)]
Wd, Hd = 1200, 120 + len(W)*46 + 70
b = heading(40, 56, "What matters, per category", "Layer weights (out of 100) used by the matching engine")
lx = 40
for t, c, _ in cols:
    b += f'<rect x="{Wd-560+lx-40}" y="44" width="14" height="14" rx="4" fill="{c}"/><text x="{Wd-560+lx-20}" y="56" font-size="13" fill="{INK}">{t}</text>'
    lx += 125
bx, bwid = 200, 950
for i, (k, ws) in enumerate(W.items()):
    y = 110 + i*46
    b += f'<text x="40" y="{y+21}" font-size="14.5" font-weight="650" fill="{INK}">{names.get(k, k.capitalize())}</text>'
    x = bx
    for j, v in enumerate(ws):
        w = bwid*v/100
        if v == 0: continue
        c, tc = cols[j][1], cols[j][2]
        rx = ' rx="8"' if False else ""
        b += f'<rect x="{x:.1f}" y="{y}" width="{w-3:.1f}" height="30" rx="7" fill="{c}"/>'
        if w > 34:
            b += f'<text x="{x+(w-3)/2:.1f}" y="{y+20}" text-anchor="middle" font-size="12.5" font-weight="700" fill="{tc}">{v}</text>'
        x += w
b += f'<text x="40" y="{Hd-30}" font-size="12.5" fill="{MUT}">Skills lead for jobs, contests and courses; scholarships weigh education and experience; events weigh location; online contests and courses ignore it.</text>'
open(f"{O}/category-weights.svg", "w").write(wrap(Wd, Hd, b, "Matching weights per category"))
print("ok")

# ---------------- 5. LangGraph agent (src/lib/agent/graph.ts) ----------------
BLUE, BLUE1, AMB, AMB1, AMB9 = "#2563eb", "#e8f0fe", "#d97706", "#fef3e2", "#92400e"
Wl, Hl = 1200, 666
b = heading(40, 56, "Wayfind Assistant: LangGraph flow", "A ReAct agent: Gemini decides when to call database tools, then answers")
cy = 200
# START
b += f'<circle cx="78" cy="{cy}" r="30" fill="{INK}"/><text x="78" y="{cy+5}" text-anchor="middle" font-size="12" font-weight="750" fill="#fff">START</text>'
b += arrow(108, cy, 146, cy)
# load_context
b += f'<g filter="url(#sh)"><rect x="150" y="{cy-56}" width="200" height="112" rx="16" fill="{BLUE1}" stroke="#bfd3fb"/></g>'
b += f'<text x="170" y="{cy-26}" font-size="11" font-weight="700" letter-spacing="1.4" fill="{BLUE}">NODE</text>'
b += f'<text x="170" y="{cy}" font-size="17" font-weight="700" fill="{INK}" font-family="ui-monospace,Menlo,Consolas,monospace">load_context</text>'
b += f'<text x="170" y="{cy+22}" font-size="12.5" fill="{MUT}">profile, skills, goals +</text>'
b += f'<text x="170" y="{cy+39}" font-size="12.5" fill="{MUT}">the attached listing</text>'
b += arrow(350, cy, 396, cy)
# assistant_agent
b += f'<g filter="url(#sh)"><rect x="400" y="{cy-56}" width="230" height="112" rx="16" fill="{G7}"/></g>'
b += f'<text x="420" y="{cy-26}" font-size="11" font-weight="700" letter-spacing="1.4" fill="{G3}">NODE · LLM</text>'
b += f'<text x="420" y="{cy}" font-size="17" font-weight="700" fill="#fff" font-family="ui-monospace,Menlo,Consolas,monospace">assistant_agent</text>'
b += f'<text x="420" y="{cy+22}" font-size="12.5" fill="#dcfce7">Gemini with 7 tools bound,</text>'
b += f'<text x="420" y="{cy+39}" font-size="12.5" fill="#dcfce7">temperature 0.3, streaming</text>'
b += arrow(630, cy, 686, cy)
# decision diamond
dx = 760
b += f'<g filter="url(#sh)"><path d="M{dx} {cy-70} L{dx+70} {cy} L{dx} {cy+70} L{dx-70} {cy}z" fill="{CARD}" stroke="{INK}" stroke-width="1.5"/></g>'
b += f'<text x="{dx}" y="{cy-6}" text-anchor="middle" font-size="12.5" font-weight="700" fill="{INK}">tool calls and</text>'
b += f'<text x="{dx}" y="{cy+12}" text-anchor="middle" font-size="12.5" font-weight="700" fill="{INK}">steps &lt; 4 ?</text>'
# no -> END
b += arrow(dx+70, cy, 906, cy)
b += f'<text x="{dx+86}" y="{cy-10}" font-size="12" font-weight="700" fill="{MUT}">no</text>'
b += f'<circle cx="940" cy="{cy}" r="30" fill="{INK}"/><text x="940" y="{cy+5}" text-anchor="middle" font-size="12" font-weight="750" fill="#fff">END</text>'
b += arrow(970, cy, 1006, cy)
b += f'<g filter="url(#sh)"><rect x="1010" y="{cy-40}" width="150" height="80" rx="14" fill="{G1}" stroke="{G3}"/></g>'
b += f'<text x="1085" y="{cy-6}" text-anchor="middle" font-size="14" font-weight="700" fill="{G9}">Answer streamed</text>'
b += f'<text x="1085" y="{cy+14}" text-anchor="middle" font-size="12" fill="{G7}">token by token</text>'
# yes -> tool_node
ty = 340
b += arrow(dx, cy+70, dx, ty-4)
b += f'<text x="{dx+10}" y="{cy+100}" font-size="12" font-weight="700" fill="{MUT}">yes</text>'
b += f'<g filter="url(#sh)"><rect x="560" y="{ty}" width="600" height="174" rx="16" fill="{AMB1}" stroke="#f6d39b"/></g>'
b += f'<text x="580" y="{ty+30}" font-size="11" font-weight="700" letter-spacing="1.4" fill="{AMB}">NODE · TOOLS</text>'
b += f'<text x="580" y="{ty+56}" font-size="17" font-weight="700" fill="{INK}" font-family="ui-monospace,Menlo,Consolas,monospace">tool_node</text>'
b += f'<text x="690" y="{ty+56}" font-size="12.5" fill="{MUT}">runs the requested tools on Supabase, scoped to the signed-in user</text>'
tools = ["search_opportunities", "get_opportunity_details", "get_top_matches", "get_user_profile", "get_saved_opportunities", "save_opportunity", "get_recent_notifications"]
tx, tyy = 580, ty + 76
for t in tools:
    w = len(t) * 7.4 + 22
    if tx + w > 1144:
        tx, tyy = 580, tyy + 32
    b += f'<rect x="{tx}" y="{tyy}" width="{w:.0f}" height="24" rx="12" fill="#fff" stroke="#f3c77f"/><text x="{tx + w/2:.0f}" y="{tyy+16}" text-anchor="middle" font-size="12" fill="{AMB9}" font-family="ui-monospace,Menlo,Consolas,monospace">{t}</text>'
    tx += w + 8
# loop back
b += path(f"M560 {ty+75} H515 V{cy+60}")
b += f'<text x="440" y="{ty+70}" font-size="12" fill="{MUT}">tool results</text>'
b += f'<text x="440" y="{ty+86}" font-size="12" fill="{MUT}">go back to</text>'
b += f'<text x="440" y="{ty+102}" font-size="12" fill="{MUT}">the model</text>'
# State card
b += f'<g filter="url(#sh)"><rect x="40" y="{ty}" width="340" height="174" rx="16" fill="{CARD}" stroke="{LINE}"/></g>'
b += f'<text x="60" y="{ty+30}" font-size="11" font-weight="700" letter-spacing="1.4" fill="{G7}">GRAPH STATE</text>'
for i, (k, v) in enumerate([("messages", "chat + tool calls/results"), ("contextSummary", "compact user context"), ("toolSteps", "loop counter, max 4")]):
    yy = ty + 60 + i * 28
    b += f'<text x="60" y="{yy}" font-size="13" font-weight="700" fill="{INK}" font-family="ui-monospace,Menlo,Consolas,monospace">{k}</text>'
    b += f'<text x="200" y="{yy}" font-size="12.5" fill="{MUT}">{v}</text>'
# Footer chips
fx = 40
for t in ["Memory: last 14 messages", "Fallback: every Gemini model × API key", "30 s limit per attempt", "Chat history saved in Supabase"]:
    p_, w = pill(fx, 556, t)
    b += p_
    fx += w + 10
b += f'<text x="40" y="616" font-size="12.5" fill="{MUT}">Only the final answer is streamed to the browser; tool-call chunks are skipped. If a model fails before any text is sent, the next model or key is tried.</text>'
open(f"{O}/langgraph-agent.svg", "w").write(wrap(Wl, Hl - 20, b, "Wayfind Assistant LangGraph flow"))
print("agent ok")

# ---------------- 6. Features grid ----------------
def icon(kind, x, y, c):
    """24x24 line icons, drawn at (x, y)."""
    st = f'stroke="{c}" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"'
    t = f'transform="translate({x} {y})"'
    shapes = {
        "target": f'<circle cx="12" cy="12" r="9" {st}/><circle cx="12" cy="12" r="5" {st}/><circle cx="12" cy="12" r="1.5" fill="{c}"/>',
        "sparkle": f'<path d="M12 3 L13.8 10.2 L21 12 L13.8 13.8 L12 21 L10.2 13.8 L3 12 L10.2 10.2Z" {st}/>',
        "chat": f'<path d="M4 5h16v11H9l-5 4z" {st}/><path d="M8 10h8M8 13h5" {st}/>',
        "doc": f'<path d="M6 3h8l4 4v14H6z" {st}/><path d="M14 3v4h4M9 12h6M9 16h6" {st}/>',
        "grid": f'<rect x="4" y="4" width="7" height="7" rx="1.5" {st}/><rect x="13" y="4" width="7" height="7" rx="1.5" {st}/><rect x="4" y="13" width="7" height="7" rx="1.5" {st}/><rect x="13" y="13" width="7" height="7" rx="1.5" {st}/>',
        "bell": f'<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z" {st}/><path d="M10 21h4" {st}/>',
        "calendar": f'<rect x="4" y="5" width="16" height="15" rx="2" {st}/><path d="M4 10h16M8 3v4M16 3v4M12 13v4M10 15h4" {st}/>',
        "share": f'<circle cx="6" cy="12" r="2.5" {st}/><circle cx="18" cy="6" r="2.5" {st}/><circle cx="18" cy="18" r="2.5" {st}/><path d="M8.2 10.8l7.6-3.6M8.2 13.2l7.6 3.6" {st}/>',
        "bookmark": f'<path d="M7 3h10v18l-5-4-5 4z" {st}/>',
        "shield": f'<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" {st}/><path d="M8.5 12l2.5 2.5 4.5-5" {st}/>',
        "phone": f'<rect x="7" y="2.5" width="10" height="19" rx="2.5" {st}/><path d="M11 18h2" {st}/>',
        "trend": f'<path d="M4 18l5-6 4 3 7-8" {st}/><path d="M15 7h5v5" {st}/>',
        "filter": f'<path d="M4 5h16l-6 7.5V19l-4 1.5v-8z" {st}/>',
        "list": f'<path d="M9 6h11M9 12h11M9 18h11" {st}/><path d="M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2" {st}/>',
        "mail": f'<rect x="3" y="5" width="18" height="14" rx="2" {st}/><path d="M3.5 6.5L12 13l8.5-6.5" {st}/>',
        "moon": f'<path d="M19 14.5A8 8 0 0 1 9.5 5 8 8 0 1 0 19 14.5z" {st}/>',
    }
    return f'<g {t}>{shapes[kind]}</g>'

FEATS = [
    ("target", "Resume-based matching", "5-layer engine scores every listing|0–100, eligibility checked first", "hero"),
    ("sparkle", "AI fit insight", "Gemini explains why it fits you|and what's missing", "blue"),
    ("chat", "Wayfind Assistant", "LangGraph agent that searches,|explains and saves listings", "ink"),
    ("doc", "Resume autofill", "PDF, DOC or DOCX fills your profile.|Read in memory, never stored", "green"),
    ("grid", "8 categories, one feed", "Internships, jobs, research, hackathons,|scholarships, courses, contests, events", "green"),
    ("mail", "Email + in-app alerts", "New 70+ matches in the app,|plus a daily email digest", "amber"),
    ("calendar", "Add to calendar", "Google Calendar or .ics, with|a reminder the day before", "green"),
    ("share", "Share anywhere", "Phone share sheet, WhatsApp|or copy link", "green"),
    ("bookmark", "Deadline reminders", "Save a listing and get an email|3 days before it closes", "green"),
    ("shield", "Trust signals", "Deduped, free or paid labelled,|deadline state, Pakistan eligibility", "blue"),
    ("phone", "Installable app", "PWA for Android and iOS|with home-screen shortcuts", "amber"),
    ("trend", "Missing skills finder", "AI lists the skills your goal|needs next, then finds courses", "blue"),
    ("list", "Precise job scoring", "Reads real skills from titles; 3+|matched skills beat 1-tag stubs", "green"),
    ("filter", "Clean course picks", "Skips vendor ads and stacks you|don't use; rewards your gaps", "amber"),
    ("moon", "Light and dark mode", "Fully responsive, from|phones to wide screens", "ink"),
]
TONES = {  # card fill, card stroke, chip fill, icon color, title, text
    "hero":  (G7, G7, "#ffffff22", "#ffffff", "#ffffff", "#dcfce7"),
    "ink":   (INK, INK, "#ffffff18", G3, "#ffffff", "#b8c2bd"),
    "green": (CARD, LINE, G1, G7, INK, MUT),
    "blue":  (CARD, LINE, "#e8f0fe", "#2563eb", INK, MUT),
    "amber": (CARD, LINE, "#fef3e2", "#d97706", INK, MUT),
}
cols, cw, ch, gx, gy, top = 3, 360, 124, 20, 20, 104
Wf = 40 * 2 + cols * cw + (cols - 1) * gx
rows_n = -(-len(FEATS) // cols)
Hf = top + rows_n * ch + (rows_n - 1) * gy + 40
b = heading(40, 56, "Features", "Everything a student needs to find, judge and never miss an opportunity")
for i, (ic, t, d, tone) in enumerate(FEATS):
    x = 40 + (i % cols) * (cw + gx)
    y = top + (i // cols) * (ch + gy)
    f, s_, chip, icol, tc, dc = TONES[tone]
    b += f'<g filter="url(#sh)"><rect x="{x}" y="{y}" width="{cw}" height="{ch}" rx="18" fill="{f}" stroke="{s_}"/></g>'
    b += f'<rect x="{x+20}" y="{y+22}" width="46" height="46" rx="13" fill="{chip}"/>'
    b += icon(ic, x + 31, y + 33, icol)
    b += f'<text x="{x+84}" y="{y+44}" font-size="16.5" font-weight="700" fill="{tc}">{t}</text>'
    for j, line in enumerate(d.split("|")):
        b += f'<text x="{x+84}" y="{y+68+j*19}" font-size="13" fill="{dc}">{line}</text>'
open(f"{O}/features.svg", "w").write(wrap(Wf, Hf, b, "Wayfind features"))
print("features ok")

# ---------------- 7. Coloured tables ----------------
TINTS = [("#e8f7ee", "#15803d"), ("#e8f0fe", "#2563eb"), ("#fef3e2", "#b45309"), ("#e6f6f4", "#0f766e"),
         ("#fdecef", "#be123c"), ("#efeefe", "#4f46e5"), ("#f1f3f2", "#3f4a45"), ("#fdf6dc", "#a16207")]
MONO = "ui-monospace,Menlo,Consolas,monospace"

def wrap_text(text, width_px, size, mono=False):
    cw = size * (0.62 if mono else 0.54)
    maxc = max(4, int(width_px / cw))
    out, line = [], ""
    for word in text.split(" "):
        if len(line) + len(word) + (1 if line else 0) <= maxc:
            line = f"{line} {word}" if line else word
        else:
            out.append(line); line = word
    if line: out.append(line)
    return out

def esc(t): return t.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")

def table_svg(name, title, sub, headers, widths, rows, first="pill", mono_cols=(), badge_col=None, aria=""):
    Wt = 40 * 2 + sum(widths)
    size, lh, pad = 13.5, 20, 16
    # measure rows
    layouts = []
    for r in rows:
        cells = []
        for ci, cell in enumerate(r):
            w = widths[ci] - 2 * pad - (12 if ci == 0 and first == "pill" else 0)
            cells.append(wrap_text(cell, w, size, ci in mono_cols) if cell else [""])
        layouts.append(cells)
    heights = [max(len(c) for c in cells) * lh + 2 * pad for cells in layouts]
    top = 104
    Ht = top + 46 + sum(heights) + 40
    b = heading(40, 56, title, sub)
    x0 = 40
    tw = sum(widths)
    # table body background + clip
    b += f'<defs><clipPath id="clip-{name}"><rect x="{x0}" y="{top}" width="{tw}" height="{46 + sum(heights)}" rx="16"/></clipPath></defs>'
    b += f'<g filter="url(#sh)"><rect x="{x0}" y="{top}" width="{tw}" height="{46 + sum(heights)}" rx="16" fill="{CARD}" stroke="{LINE}"/></g>'
    b += f'<g clip-path="url(#clip-{name})">'
    b += f'<rect x="{x0}" y="{top}" width="{tw}" height="46" fill="{G7}"/>'
    x = x0
    for h, w in zip(headers, widths):
        b += f'<text x="{x+pad}" y="{top+29}" font-size="12" font-weight="700" letter-spacing="1.2" fill="#ffffff">{esc(h.upper())}</text>'
        x += w
    y = top + 46
    for ri, (cells, h) in enumerate(zip(layouts, heights)):
        if ri % 2 == 1:
            b += f'<rect x="{x0}" y="{y}" width="{tw}" height="{h}" fill="#f7fbf8"/>'
        if ri > 0:
            b += f'<path d="M{x0} {y} H{x0+tw}" stroke="{LINE}"/>'
        x = x0
        tint, ink = TINTS[ri % len(TINTS)]
        for ci, lines in enumerate(cells):
            mono = ci in mono_cols
            ff = f' font-family="{MONO}"' if mono else ""
            if ci == 0 and first == "pill":
                n = len(lines)
                ph = n * lh + 8
                pw = min(widths[0] - 2 * pad, max(len(l) for l in lines) * size * (0.62 if mono else 0.56) + 24)
                b += f'<rect x="{x+pad}" y="{y+pad-4}" width="{pw:.0f}" height="{ph}" rx="{min(ph/2, 13)}" fill="{tint}"/>'
                for li, l in enumerate(lines):
                    b += f'<text x="{x+pad+12}" y="{y+pad+14+li*lh}" font-size="{size}" font-weight="700" fill="{ink}"{ff}>{esc(l)}</text>'
            elif ci == badge_col:
                val = lines[0]
                if val:
                    b += f'<rect x="{x+pad}" y="{y+pad-3}" width="64" height="24" rx="12" fill="{G1}"/><text x="{x+pad+32}" y="{y+pad+13}" text-anchor="middle" font-size="12" font-weight="700" fill="{G9}">Required</text>'
                else:
                    b += f'<rect x="{x+pad}" y="{y+pad-3}" width="64" height="24" rx="12" fill="#f1f3f2"/><text x="{x+pad+32}" y="{y+pad+13}" text-anchor="middle" font-size="12" font-weight="600" fill="{MUT}">Optional</text>'
            else:
                bold = ci == 1 and first == "pill" and len(headers) > 2 and not mono_cols
                for li, l in enumerate(lines):
                    b += f'<text x="{x+pad}" y="{y+pad+14+li*lh}" font-size="{size}" fill="{INK if (bold or mono) else MUT}" font-weight="{650 if bold else 400}"{ff}>{esc(l)}</text>'
            x += widths[ci]
        y += h
    b += "</g>"
    open(f"{O}/{name}.svg", "w").write(wrap(Wt, Ht, b, aria or title))

table_svg("table-sources", "Where opportunities come from", "20+ sources, refreshed several times a day",
    ["Category", "Sources", "Method"], [270, 500, 350], [
    ["Jobs, internships, research roles", "Remotive, Arbeitnow, Himalayas, Jobicy, RemoteOK, We Work Remotely, Working Nomads", "Official public APIs and feeds"],
    ["Hackathons", "Devpost, MLH, Unstop", "Public listing data, filtered for Pakistan or worldwide eligibility"],
    ["Events", "Google Developer Groups (7 Pakistani cities + GDG on Campus), CNCF", "Chapter sitemaps and public pages"],
    ["Coding contests", "Codeforces, AtCoder, LeetCode, CodeChef (via CLIST), Kaggle", "Official APIs"],
    ["Courses", "Microsoft Learn", "Official Catalog API (free learning paths)"],
    ["Scholarships and programs", "HEC, Chevening, Commonwealth, PIAIC, NAVTTC, ICPC Asia Topi, SOFTEC and more", "Hand-checked official pages (around 100 entries)"],
])
table_svg("table-layers", "Matching layers in detail", "What each layer of the engine checks",
    ["Layer", "Name", "What it checks"], [130, 250, 740], [
    ["Layer 0", "Normalization", "Cleans skills (“ReactJS” becomes “React”) and maps them onto a skills graph"],
    ["Layer 1", "Eligibility gate", "Hard rules such as education level, location and dates. Result: eligible, conditional or ineligible"],
    ["Layer 2", "Skills and depth", "Concrete tools read from the listing vs your skills; 3+ matches beat one-tag stubs. Courses use gap-closing mode"],
    ["Layer 3", "Domain and goals", "Whether the role or field matches your interests and career goals"],
    ["Layer 4", "Experience and level", "Seniority, years of experience and education fit"],
    ["Layer 5", "Geography and access", "Remote or on-site, your city and country, and cost"],
])
table_svg("table-stack", "Tech stack", "What Wayfind is built with",
    ["Layer", "Technology"], [240, 880], [
    ["Framework", "Next.js 16: App Router, React Server Components, Route Handlers"],
    ["Language", "TypeScript"],
    ["Database and auth", "Supabase: Postgres with Row Level Security, Auth (email, Google, GitHub), Storage"],
    ["AI", "Google Gemini with key rotation and model fallbacks; LangChain + LangGraph for the agent"],
    ["Styling", "Tailwind CSS v4, Motion (animations), Phosphor icons"],
    ["Validation", "Zod"],
    ["Hosting", "Vercel (Sydney region, next to the database), Vercel Analytics and Speed Insights"],
    ["CI/CD", "GitHub Actions: deploy, database migrations and scheduled sync"],
])
table_svg("table-env", "Environment variables", "Copy .env.example to .env.local and fill these in",
    ["Variable", "Status", "Purpose"], [460, 120, 540], [
    ["NEXT_PUBLIC_SUPABASE_URL", "y", "Supabase project URL"],
    ["NEXT_PUBLIC_SUPABASE_ANON_KEY", "y", "Public anon key"],
    ["SUPABASE_SERVICE_ROLE_KEY", "y", "Server-only key for sync and matching"],
    ["GEMINI_API_KEY", "y", "Resume parsing, insights and the assistant"],
    ["CRON_SECRET", "y", "Protects /api/sync"],
    ["GEMINI_API_KEYS", "", "Extra keys to rotate between, comma separated"],
    ["CLIST_USERNAME, CLIST_API_KEY", "", "LeetCode, CodeChef and AtCoder contests"],
    ["KAGGLE_API_TOKEN", "", "Kaggle competitions"],
    ["SMTP_USER, SMTP_PASS", "", "Email alerts: Gmail address + App Password (emails are skipped until set)"],
    ["SMTP_HOST, SMTP_PORT, EMAIL_FROM", "", "Other SMTP providers and sender name (default: Gmail)"],
    ["NEXT_PUBLIC_SITE_URL", "", "Your site URL, used for SEO and links"],
    ["NEXT_PUBLIC_WEB3FORMS_ACCESS_KEY", "", "Landing page contact form"],
], mono_cols=(0,), badge_col=1)
table_svg("table-scripts", "Scripts", "Run these from the project folder",
    ["Command", "Description"], [360, 760], [
    ["npm run dev", "Start the dev server"],
    ["npm run build", "Production build"],
    ["npm start", "Run the production build"],
    ["npm test", "Unit tests"],
    ["npm run test:e2e", "End-to-end tests"],
    ["npm run lint", "ESLint"],
], mono_cols=(0,))
print("tables ok")
