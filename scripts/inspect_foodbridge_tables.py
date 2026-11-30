import docx

ref_path = r'D:\FoodBridge-Final\FoodBridge_College_Project_Report.docx'
doc = docx.Document(ref_path)

print(f"Total tables: {len(doc.tables)}")
for i, t in enumerate(doc.tables):
    print(f"\n--- TABLE {i} ({len(t.rows)} rows x {len(t.columns)} cols) ---")
    for r_idx in range(min(5, len(t.rows))):
        row = t.rows[r_idx]
        cells_info = []
        for c in row.cells:
            p = c.paragraphs[0] if c.paragraphs else None
            r = p.runs[0] if p and p.runs else None
            fn = r.font.name if r else None
            fs = r.font.size.pt if r and r.font.size else None
            b = r.bold if r else None
            cells_info.append(f"{c.text.strip().replace(chr(10), ' ')[:25]} ({fn}, {fs}pt, b={b})")
        print(f"  Row {r_idx}: {cells_info}")
