import docx

ref_path = r'E:\KCE - BUS MANAGEMENT\College_Bus_Management_System_Report_Final.docx'
doc = docx.Document(ref_path)

for i in range(25, len(doc.paragraphs)):
    p = doc.paragraphs[i]
    if p.text.strip() or 'w:drawing' in p._p.xml:
        print(f"--- P{i:03d} (align={p.alignment}, style={p.style.name}) ---")
        print(p.text)
