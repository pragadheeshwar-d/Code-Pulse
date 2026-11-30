import docx

ref_path = r'E:\KCE - BUS MANAGEMENT\College_Bus_Management_System_Report_Final.docx'
doc = docx.Document(ref_path)

print('=== PARAGRAPHS ===')
for i, p in enumerate(doc.paragraphs):
    has_drawing = 'w:drawing' in p._p.xml
    text = p.text.strip()
    if text or has_drawing:
        print(f'P{i:03d} [align={p.alignment}, drawing={has_drawing}]: {repr(text)}')

print('\n=== TABLES ===')
for ti, t in enumerate(doc.tables):
    print(f'Table {ti}: {len(t.rows)} rows x {len(t.columns)} cols')
    for ri, r in enumerate(t.rows):
        row_vals = [c.text.strip().replace('\n', ' ') for c in r.cells]
        print(f'  R{ri:02d}: {row_vals}')

print('\n=== SECTIONS ===')
for si, s in enumerate(doc.sections):
    print(f'Section {si}: page_width={s.page_width}, page_height={s.page_height}, top={s.top_margin}, bottom={s.bottom_margin}, left={s.left_margin}, right={s.right_margin}')
