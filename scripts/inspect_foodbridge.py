import docx

ref_path = r'D:\FoodBridge-Final\FoodBridge_College_Project_Report.docx'
doc = docx.Document(ref_path)

print(f"Total paragraphs: {len(doc.paragraphs)}")
print(f"Total tables: {len(doc.tables)}")

# Analyze paragraph styles, font names, font sizes across the document
font_stats = {}
for i, p in enumerate(doc.paragraphs):
    text = p.text.strip()
    if not text:
        continue
    p_format = p.paragraph_format
    runs_info = []
    for r in p.runs:
        fn = r.font.name
        fs = r.font.size.pt if r.font.size else "Default"
        b = r.bold
        it = r.italic
        runs_info.append((fn, fs, b, it))
        key = (fn, fs, b)
        font_stats[key] = font_stats.get(key, 0) + 1
    
    if i < 40 or "CHAPTER" in text or "1." in text or "2." in text or "3." in text or "4." in text or "5." in text:
        print(f"P{i:03d} [style={p.style.name}, align={p.alignment}, sb={p_format.space_before.pt if p_format.space_before else None}, sa={p_format.space_after.pt if p_format.space_after else None}, ls={p_format.line_spacing}]:")
        print(f"   text: {repr(text[:80])}")
        print(f"   runs: {runs_info[:4]}")

print("\n=== FONT USAGE SUMMARY ===")
for k, count in sorted(font_stats.items(), key=lambda x: x[1], reverse=True):
    print(f"Font: {k[0]}, Size: {k[1]}, Bold: {k[2]} -> Used in {count} runs")
