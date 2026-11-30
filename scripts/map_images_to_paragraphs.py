import docx
from docx.oxml import parse_xml
import xml.etree.ElementTree as ET

ref_docx = r'E:\KCE - BUS MANAGEMENT\College_Bus_Management_System_Report_Final.docx'
doc = docx.Document(ref_docx)

# Load document.xml.rels to map rId to image filename
import zipfile
with zipfile.ZipFile(ref_docx, 'r') as z:
    rels_xml = z.read('word/_rels/document.xml.rels')
    root = ET.fromstring(rels_xml)
    rid_map = {}
    for rel in root:
        rid = rel.attrib.get('Id')
        target = rel.attrib.get('Target')
        if 'media/' in target:
            rid_map[rid] = target.replace('media/', '')
    print('rId map:', rid_map)

# Scan paragraphs for blip r:embed
for i, p in enumerate(doc.paragraphs):
    xml_str = p._p.xml
    if 'blip' in xml_str:
        # find r:embed
        import re
        embeds = re.findall(r'r:embed="(rId\d+)"', xml_str)
        imgs = [rid_map.get(e, e) for e in embeds]
        caption = ""
        # Look around for caption
        for offset in [-2, -1, 0, 1, 2]:
            idx = i + offset
            if 0 <= idx < len(doc.paragraphs):
                txt = doc.paragraphs[idx].text.strip()
                if "Figure" in txt or "FIG" in txt.upper() or "1." in txt or "2." in txt or "3." in txt or "4." in txt:
                    caption = txt
        print(f"P{i:03d} -> Images: {imgs} | Caption nearby: {repr(caption[:75])}")
