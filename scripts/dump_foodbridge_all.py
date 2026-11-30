import docx

doc = docx.Document(r'D:\FoodBridge-Final\FoodBridge_College_Project_Report.docx')
print(f"Total paragraphs: {len(doc.paragraphs)}")

for i in range(len(doc.paragraphs)):
    p = doc.paragraphs[i]
    has_dr = 'w:drawing' in p._p.xml or 'w:pict' in p._p.xml
    txt = p.text.strip().replace('\n', ' ')
    if txt or has_dr:
        print(f"P{i:03d} [dr={has_dr}]: {repr(txt[:70])}")
