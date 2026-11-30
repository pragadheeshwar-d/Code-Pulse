import docx

ref_path = r'E:\KCE - BUS MANAGEMENT\College_Bus_Management_System_Report_Final.docx'
doc = docx.Document(ref_path)

print('=== ALL DRAWINGS IN REFERENCE ===')
for i, p in enumerate(doc.paragraphs):
    if 'w:drawing' in p._p.xml or 'graphic' in p._p.xml or 'w:pict' in p._p.xml:
        prev_text = doc.paragraphs[i-1].text[:80] if i > 0 else "NONE"
        print(f"P{i:03d} has drawing! Preceding: {repr(prev_text)} | Current: {repr(p.text[:60])}")

print('\n=== CHECKING TABLES FOR DRAWINGS ===')
for ti, t in enumerate(doc.tables):
    for ri, r in enumerate(t.rows):
        for ci, c in enumerate(r.cells):
            for pi, p in enumerate(c.paragraphs):
                if 'w:drawing' in p._p.xml or 'graphic' in p._p.xml or 'w:pict' in p._p.xml:
                    print(f"Table {ti} R{ri} C{ci} P{pi} has drawing!")
