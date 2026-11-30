import docx
import os

doc = docx.Document(r"e:\Progress Tracker\PROJECT_REPORT.docx")

md_lines = []
md_lines.append("# KARPAGAM COLLEGE OF ENGINEERING")
md_lines.append("**(Autonomous | Affiliated to Anna University, Chennai)**")
md_lines.append("**Accredited by NAAC with 'A+' Grade | An ISO 9001:2015 and ISO 14001:2015 Certified Institution**")
md_lines.append("**Coimbatore – 641 032, Tamil Nadu, India**\n")
md_lines.append("---\n")

figure_img_map = {
    "Figure 1.1: CodePulse Multi-Platform Ingestion Ecosystem Overview": "file:///e:/Progress%20Tracker/docs/diagrams/fig1_1_ecosystem.png",
    "Figure 1.2: System Modular Functional Architecture": "file:///e:/Progress%20Tracker/docs/diagrams/fig1_2_modular.png",
    "Figure 2.1: Operational Workflow: Existing Siloed vs Proposed Unified System": "file:///e:/Progress%20Tracker/docs/diagrams/fig2_1_workflow.png",
    "Figure 3.1: Three-Tier System Architecture (React 18 + Node.js 22 + SQLite WAL)": "file:///e:/Progress%20Tracker/docs/diagrams/fig3_1_architecture.png",
    "Figure 3.2: Level 0 and Level 1 Data Flow Diagram (DFD)": "file:///e:/Progress%20Tracker/docs/diagrams/fig3_2_dfd.png",
    "Figure 3.3: Database Entity-Relationship (ER) Schema (11 Tables)": "file:///e:/Progress%20Tracker/docs/diagrams/fig3_3_er_schema.png",
    "Figure 4.1: Unified Authentication & Platform Connection Interface": "file:///e:/Progress%20Tracker/screenshots/mobile_375_drawer.png",
    "Figure 4.2: CodePulse Comprehensive Analytics Overview Dashboard": "file:///e:/Progress%20Tracker/screenshots/desktop_1440_dashboard.png",
    "Figure 4.3: Real-Time Telemetry & 52-Week Activity Heatmap": "file:///e:/Progress%20Tracker/screenshots/tablet_768_dashboard.png",
    "Figure 4.4: Unified Problem Catalog with Difficulty & Topic Filtering": "file:///e:/Progress%20Tracker/screenshots/desktop_1440_problems.png",
    "Figure 4.5: Mobile Responsive Telemetry & Quick Stats View": "file:///e:/Progress%20Tracker/screenshots/mobile_dashboard_375.png",
    "Figure 4.6: Live Cloudflare Edge Production Web View and Mobile Layout": "file:///e:/Progress%20Tracker/screenshots/live_cloudflare_deployment.png",
}

for i, p in enumerate(doc.paragraphs):
    text = p.text.strip()
    
    if text == "TABLE OF CONTENTS":
        md_lines.append("\n---\n\n# TABLE OF CONTENTS\n")
        t0 = doc.tables[0]
        md_lines.append("| " + " | ".join(c.text.strip().replace('\n', ' ') for c in t0.rows[0].cells) + " |")
        md_lines.append("| :---: | :--- | :---: |")
        for r in t0.rows[1:]:
            md_lines.append("| " + " | ".join(c.text.strip().replace('\n', ' ') for c in r.cells) + " |")
        md_lines.append("\n---\n")
        continue

    if text == "LIST OF FIGURES":
        md_lines.append("\n---\n\n# LIST OF FIGURES\n")
        t1 = doc.tables[1]
        md_lines.append("| " + " | ".join(c.text.strip().replace('\n', ' ') for c in t1.rows[0].cells) + " |")
        md_lines.append("| :---: | :--- | :---: |")
        for r in t1.rows[1:]:
            md_lines.append("| " + " | ".join(c.text.strip().replace('\n', ' ') for c in r.cells) + " |")
        md_lines.append("\n---\n")
        continue

    if text.startswith("Figure 4.") or text.startswith("Figure 1.") or text.startswith("Figure 2.") or text.startswith("Figure 3."):
        img_url = figure_img_map.get(text, "")
        if img_url:
            md_lines.append(f"\n<div align=\"center\">\n\n![{text}]({img_url})\n\n**{text}**\n\n</div>\n")
        else:
            md_lines.append(f"\n### {text}\n")
        continue

    if not text:
        continue

    if text.startswith("CHAPTER ") or text in ["CERTIFICATE", "ACKNOWLEDGEMENT", "ABSTRACT", "REFERENCES", "APPENDICES"]:
        md_lines.append(f"\n---\n\n# {text}\n")
    elif text.startswith("1.") or text.startswith("2.") or text.startswith("3.") or text.startswith("4.") or text.startswith("5."):
        if len(text.split("\n")[0]) < 60 and not text.startswith("1. Database") and not text.startswith("1. LeetCode") and not text.startswith("1. Geodesic") and not text.startswith("1. Core Transport"):
            first_line = text.split("\n")[0]
            rest = "\n".join(text.split("\n")[1:])
            md_lines.append(f"\n## {first_line}\n")
            if rest:
                md_lines.append(rest + "\n")
        else:
            md_lines.append(f"\n### {text}\n")
    elif text.startswith("export class") or text.startswith("calculateStreaks") or text.startswith("PRAGMA") or text.startswith("CREATE"):
        md_lines.append(f"\n```typescript\n{text}\n```\n")
    else:
        md_lines.append(f"{text}\n")

with open(r"e:\Progress Tracker\docs\PROJECT_REPORT.md", "w", encoding="utf-8") as f:
    f.write("\n".join(md_lines))

with open(r"e:\Progress Tracker\PROJECT_REPORT.md", "w", encoding="utf-8") as f:
    f.write("\n".join(md_lines))

with open(r"C:\Users\praga\.gemini\antigravity\brain\ab109cf2-2285-4a69-9da7-d89f6e546534\CodePulse_Project_Report.md", "w", encoding="utf-8") as f:
    f.write("\n".join(md_lines))

print("Successfully synced all markdown files!")
