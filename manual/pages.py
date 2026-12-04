import pdfplumber, re, json, sys, logging
logging.disable(logging.WARNING)
T = [('1','Before you start'),('2','Getting started with CoreCAM'),('3','Safety on the router'),('4','Know the router'),('5','Quick-start checklist'),('6','Part A: Set up the job in CoreCAM'),('7','Part B: Run the job on the router'),('8','Jobs with more than one tool'),('9','More machine tools'),('10','Using Candle, UGS or gSender instead'),('11','Troubleshooting'),('12','Reference: feeds, speeds and settings'),('13','Care of the router'),('14','Safety on the mill'),('15','Know the mill'),('16','Quick-start checklist'),('17','Part A: Set up the job in CoreCAM'),('18','Part B: Run the job on the mill'),('19','Jobs with more than one tool'),('20','Troubleshooting'),('21','Reference: feeds, speeds and settings'),('22','Care of the mill'),('23','Glossary')]
with pdfplumber.open(sys.argv[1]) as pdf:
    txt = [(p.extract_text() or '').replace('\ue092', ':') for p in pdf.pages]
print('pages', len(txt))
out, start = {}, 2
for k, t in T:
    pat = re.compile(r'(^|\n)' + k + r'\s*' + r'\s+'.join(map(re.escape, t.split())))
    for i in range(start, len(txt)):
        if re.match(r'\s*section [12]', txt[i], re.I): continue
        if pat.search(txt[i]): out[k] = i + 1; start = i; break
    else: out[k] = None
print(out)
json.dump(out, open('/tmp/toc2.json', 'w'))
