import docx

ref_path = r'E:\KCE - BUS MANAGEMENT\College_Bus_Management_System_Report_Final.docx'
doc = docx.Document(ref_path)

print(f"Total paragraphs: {len(doc.paragraphs)}")
for i, p in enumerate(doc.paragraphs):
    print(f"P{i:03d} | align={p.alignment} | text={repr(p.text[:80])}")
