import docx

ref_path = r'E:\KCE - BUS MANAGEMENT\College_Bus_Management_System_Report_Final.docx'
doc = docx.Document(ref_path)

print(f"Total paragraphs in reference: {len(doc.paragraphs)}")
for i, p in enumerate(doc.paragraphs):
    has_drawing = 'w:drawing' in p._p.xml or 'graphic' in p._p.xml or 'w:pict' in p._p.xml
    text = p.text.strip()
    if has_drawing or "Figure" in text or "FIG" in text.upper():
        print(f"P{i:03d} [drawing={has_drawing}]: {repr(text)}")
        # also print 1 paragraph before and 1 after
        if i > 0 and doc.paragraphs[i-1].text.strip():
            print(f"   BEFORE P{i-1:03d}: {repr(doc.paragraphs[i-1].text.strip()[:70])}")
        if i < len(doc.paragraphs)-1 and doc.paragraphs[i+1].text.strip():
            print(f"   AFTER  P{i+1:03d}: {repr(doc.paragraphs[i+1].text.strip()[:70])}")
