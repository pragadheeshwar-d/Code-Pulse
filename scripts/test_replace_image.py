import docx
from docx.shared import Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH
import os

ref_docx = r'E:\KCE - BUS MANAGEMENT\College_Bus_Management_System_Report_Final.docx'
doc = docx.Document(ref_docx)

# Test replacing P033 with fig1_1_ecosystem.png
p033 = doc.paragraphs[33]
img_path = r"e:\Progress Tracker\docs\diagrams\fig1_1_ecosystem.png"

pPr = p033._p.pPr
p033._p.clear()
if pPr is not None:
    p033._p.append(pPr)
p033.alignment = WD_ALIGN_PARAGRAPH.CENTER
run = p033.add_run()
run.add_picture(img_path, width=Inches(5.8))

test_out = r"e:\Progress Tracker\docs\test_img_replace.docx"
doc.save(test_out)

# Check if valid
doc_check = docx.Document(test_out)
p_check = doc_check.paragraphs[33]
print("P033 has drawing:", 'w:drawing' in p_check._p.xml)
print("P034 text:", doc_check.paragraphs[34].text)
print("Test successful!")
