import docx

ref_docx = r'E:\KCE - BUS MANAGEMENT\College_Bus_Management_System_Report_Final.docx'
doc = docx.Document(ref_docx)

print(f"Total paragraphs: {len(doc.paragraphs)}")
for i, p in enumerate(doc.paragraphs):
    has_dr = 'w:drawing' in p._p.xml or 'w:pict' in p._p.xml
    text = p.text.strip().replace('\n', ' ')
    print(f"P{i:03d} | dr={has_dr} | text={repr(text[:75])}")
