import docx

ref_path = r'E:\KCE - BUS MANAGEMENT\College_Bus_Management_System_Report_Final.docx'
doc = docx.Document(ref_path)

print("Number of paragraphs:", len(doc.paragraphs))
for i in [0, 1, 3, 4, 5, 6, 7, 10, 12, 15, 16, 25, 26, 29, 30, 32, 33, 35, 36, 38, 39, 40, 42, 44, 47, 48, 50, 52, 54, 57, 58, 60, 61, 62, 65, 68, 69, 71, 74, 75, 86, 87, 88, 89, 92, 93]:
    if i < len(doc.paragraphs):
        p = doc.paragraphs[i]
        font_names = set(r.font.name for r in p.runs if r.font.name)
        font_sizes = set(r.font.size.pt for r in p.runs if r.font.size)
        bolds = set(r.bold for r in p.runs)
        print(f"P{i:03d}: align={p.alignment}, fonts={font_names}, sizes={font_sizes}, bold={bolds}, text={repr(p.text[:60])}")
