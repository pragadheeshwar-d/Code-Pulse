import docx

ref_path = r'E:\KCE - BUS MANAGEMENT\College_Bus_Management_System_Report_Final.docx'
doc = docx.Document(ref_path)

for i in range(36, 65):
    p = doc.paragraphs[i]
    if p.text.strip():
        print(f"=== P{i:03d} (align={p.alignment}) ===")
        print(p.text)
