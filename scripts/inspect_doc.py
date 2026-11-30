import docx

doc = docx.Document(r'C:\Users\praga\.gemini\antigravity\brain\ab109cf2-2285-4a69-9da7-d89f6e546534\.user_uploaded\media_1793539795945_92664282.docx')
for i, p in enumerate(doc.paragraphs):
    has_drawing = 'w:drawing' in p._p.xml
    if p.text.strip() or has_drawing:
        print(f"P{i:03d}: text={repr(p.text[:60])} | drawing={has_drawing}")
