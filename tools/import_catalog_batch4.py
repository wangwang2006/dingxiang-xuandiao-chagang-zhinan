# -*- coding: utf-8 -*-
"""第四批：使用 pdftotext(tsv) + pdftocairo(svg) 根据PDF表格网格线还原西藏50个职位，加入总库。"""
import os,re,json,csv,subprocess,tempfile,shutil
from collections import Counter
SITE = os.environ.get("XD_SITE_DIR") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = os.environ.get("XD_DATA_ROOT") or os.path.dirname(SITE)
RAW = os.environ.get("XD_RAW_DIR") or os.path.join(BASE, "附件", "原始下载")
CAT = os.path.join(SITE, "catalog.js")
PDF = os.path.join(RAW, "西藏_2027定向选调_附件2职位计划表.pdf")
pdftotext = shutil.which("pdftotext") or os.environ.get("XD_PDFTOTEXT") or ""
pdftocairo = shutil.which("pdftocairo") or os.environ.get("XD_PDFTOCAIRO") or ""
assert os.path.exists(pdftotext) and os.path.exists(pdftocairo) and os.path.exists(PDF)
with tempfile.TemporaryDirectory() as td:
    tsv=os.path.join(td,"tibet.tsv")
    subprocess.run([pdftotext,"-tsv","-enc","UTF-8",PDF,tsv],check=True)
    rows=list(csv.DictReader(open(tsv,encoding="utf-8"),delimiter="\t")); words=[r for r in rows if r["level"]=="5"]
    parsed={}
    for pg in range(1,6):
        svg=os.path.join(td,f"p{pg}.svg")
        subprocess.run([pdftocairo,"-svg","-f",str(pg),"-l",str(pg),PDF,svg],check=True)
        s=open(svg,encoding="utf-8",errors="ignore").read(); part=s[s.find('<g id="surface1">'):]
        hs=[];vs=[]
        for m in re.finditer(r'<path style=" stroke:none;fill-rule:evenodd;fill:rgb\(0%,0%,0%\);fill-opacity:1;" d="M ([0-9.]+) ([0-9.]+) L ([0-9.]+) ([0-9.]+) L ([0-9.]+) ([0-9.]+) L ([0-9.]+) ([0-9.]+) Z',part):
            x1,y1,x2,y2,x3,y3,x4,y4=map(float,m.groups());w=abs(x2-x1);h=abs(y3-y1)
            if w>400 and h<2: hs.append((min(y1,y3)+max(y1,y3))/2)
            elif h>8 and w<2: vs.append((min(x1,x2)+max(x1,x2))/2)
        hs=sorted(set(round(x,2) for x in hs));vs=sorted(set(round(x,2) for x in vs))
        ws=[r for r in words if r["page_num"]==str(pg)]
        for i in range(len(hs)-1):
            y1,y2=hs[i],hs[i+1];cells=[[] for _ in range(len(vs)-1)]
            for r in ws:
                y=float(r["top"])+float(r["height"])/2;x=float(r["left"])+float(r["width"])/2
                if not(y1<y<y2):continue
                for j in range(len(vs)-1):
                    if vs[j]<x<vs[j+1]:cells[j].append((float(r["top"]),float(r["left"]),r["text"]));break
            vals=[]
            for cell in cells:
                cell.sort(key=lambda t:(t[0],t[1]));vals.append("".join(t for _,_,t in cell).strip())
            if vals[0].isdigit() and 101<=int(vals[0])<=150:parsed[int(vals[0])]=(pg,vals)
assert len(parsed)==50 and sorted(parsed)==list(range(101,151))
with open(CAT,encoding="utf-8") as f:raw=f.read()
payload=json.loads(raw.split("window.SELECTION_CATALOG = ",1)[1].rsplit(";",1)[0])
payload["jobs"]=[j for j in payload["jobs"] if j["province"]!="西藏"];payload["sources"]=[s for s in payload["sources"] if s.get("province")!="西藏"]
jobs=payload["jobs"]
for idx,code in enumerate(range(101,151),1):
    pg,v=parsed[code];_,dept,pos,num,nature,major,edu,other,remark=v
    political=other if "党员" in other else "不限（未在该栏单列）"
    jobs.append({"id":f"XZ-{idx:04d}","province":"西藏","region":"西南","sourceType":"官方附件","dataCompleteness":"全量职位表PDF（网格坐标重建）","levelGroup":f"西藏2027定向选调｜{dept}","unit":dept,"title":pos,"code":str(code),"nature":nature,"quotaText":num+"人","quotaNum":int(num or 0),"education":edu,"degree":"见学历要求","majorUndergrad":major,"majorGrad":major,"category":"定向选调","political":political,"other":other,"remark":remark,"schoolScope":"西藏2027面向全国40所重点高校（详见附件1；中山大学以官方名单为准）","source":f"《西藏_2027定向选调_附件2职位计划表.pdf》→第{pg}页 职位代码{code}"})
payload["sources"].append({"province":"西藏","file":"西藏_2027定向选调_附件2职位计划表.pdf","scope":"全部50个职位（从PDF表格网格精确还原）","rows":50,"status":"全量入库"})
cnt=Counter(j["province"] for j in jobs)
payload["meta"].update({"generatedAt":"2026-12-29","dataYear":2027,"ingestedProvinces":list(cnt.keys()),"totalRows":len(jobs),"counts":dict(cnt),"educationCounts":dict(Counter(j.get("education","") for j in jobs)),"status":"已全量入库：上海、广东、北京、天津、安徽、山西、云南、海南、山东（定向）、宁夏、新疆、浙江、黑龙江、西藏。其余省份继续逐批接入。"})
with open(CAT,"w",encoding="utf-8") as f:
    f.write("// 由官方职位表逐行导入；供岗位总库展示与后续规则引擎使用。\nwindow.SELECTION_CATALOG = ");json.dump(payload,f,ensure_ascii=False,indent=1);f.write(";\n")
print("wrote",CAT,os.path.getsize(CAT),"total",len(jobs),dict(cnt))
