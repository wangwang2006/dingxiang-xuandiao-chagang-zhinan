# -*- coding: utf-8 -*-
"""第二批：把已下载且可明确逐岗读取的官方职位表追加进全国岗位总库。
本轮追加：北京、天津、安徽、山西、云南、海南、山东（第二批定向）、宁夏、新疆（自治区+兵团）。
读取旧 catalog.js 后追加，统一保留原始字段和精确来源；不改变智能推荐种子库。
"""
import os, re, json, glob
from collections import Counter
from openpyxl import load_workbook

SITE = os.environ.get("XD_SITE_DIR") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = os.environ.get("XD_DATA_ROOT") or os.path.dirname(SITE)
RAW = os.environ.get("XD_RAW_DIR") or os.path.join(BASE, "附件", "原始下载")
CAT = os.path.join(SITE, "catalog.js")

with open(CAT, encoding="utf-8") as f:
    rawjs = f.read()
payload = json.loads(rawjs.split("window.SELECTION_CATALOG = ",1)[1].rsplit(";",1)[0])
regions={"北京":"华北","天津":"华北","安徽":"华东","山西":"华北","云南":"西南","海南":"华南","山东":"华东","宁夏":"西北","新疆":"西北","广东":"华南","上海":"华东"}
# 新批次开始前只保留已有上海/广东，重复运行也幂等
keep={"上海","广东"}
payload["jobs"]=[j for j in payload["jobs"] if j["province"] in keep]
payload["sources"]=[s for s in payload["sources"] if s["province"] in keep]
jobs=payload["jobs"]; sources=payload["sources"]

def c(v, sep="；"):
    if v is None:return ""
    return sep.join(x.strip() for x in re.split(r"[\r\n]+",str(v)) if x.strip()).strip("；")
def n(v):
    m=re.search(r"\d+",str(v or "")); return int(m.group()) if m else 0
def add(prov,prefix,fields,source,sourceType="官方附件",completeness="全量职位表"):
    idx=sum(1 for j in jobs if j["province"]==prov)+1
    d={"id":f"{prefix}-{idx:04d}","province":prov,"region":regions[prov],"sourceType":sourceType,"dataCompleteness":completeness}
    d.update(fields); d["source"]=source; jobs.append(d)

# 北京 317
p=os.path.join(RAW,"可读副本","北京_2027年度定向选调职位表_可读副本.xlsx"); s=load_workbook(p,read_only=True,data_only=True).active
bcount=0
for rn,r in enumerate(s.iter_rows(min_row=4,max_col=16,values_only=True),4):
    if not r[0] or not str(r[0]).strip().isdigit(): continue
    major=c(r[9]); parts=re.split(r"研究生[：:]",major,1)
    under=parts[0].replace("本科：","").strip(); grad=parts[1] if len(parts)>1 else ""
    other="；".join(x for x in [c(r[11]),c(r[15])] if x)
    add("北京","BJ",{"levelGroup":"北京市定向选调职位","unit":c(r[2]),"title":c(r[3]),"code":c(r[1]),"nature":"参照公务员法管理事业单位" if str(r[13]).strip()=="是" else "公务员","quotaText":c(r[5])+"人","quotaNum":n(r[5]),"education":c(r[7]),"degree":c(r[8]),"majorUndergrad":under,"majorGrad":grad,"category":"定向选调","political":c(r[10]),"other":other,"remark":c(r[4]),"schoolScope":"北京2027定向选调面向部分高校；具体高校范围以当年公告为准"},f"《北京_2027年度定向选调应届优秀大学毕业生简章.xls》→定向选调 第{rn}行（可读副本）")
    bcount+=1
sources.append({"province":"北京","file":"北京_2027年度定向选调应届优秀大学毕业生简章.xls","scope":"定向选调（317个职位）","rows":bcount,"status":"全量入库"})

# 天津 实际数据行（职位编码数字开头）
p=os.path.join(RAW,"天津_2027年度定向招录选调生职位表.xlsx"); s=load_workbook(p,read_only=True,data_only=True).active
tcount=0
for rn,r in enumerate(s.iter_rows(min_row=3,max_col=17,values_only=True),3):
    if not r[0] or not re.fullmatch(r"\d+",str(r[0]).strip()): continue
    other="；".join(x for x in [f"性别要求：{c(r[7])}",f"年龄要求：{c(r[9])}",f"选调对象：{c(r[10])}",f"外语：{c(r[11])}",f"资格证书：{c(r[12])}",f"工作经历：{c(r[13])}",f"其他：{c(r[14])}",f"是否体测：{c(r[15])}"] if not x.endswith("：无要求"))
    add("天津","TJ",{"levelGroup":"天津市定向招录职位","unit":c(r[1]),"title":c(r[3]),"code":c(r[0]),"nature":"选调生（公务员）","quotaText":c(r[4])+"人","quotaNum":n(r[4]),"education":c(r[6]),"degree":"","majorUndergrad":c(r[5]),"majorGrad":c(r[5]),"category":"定向招录","political":c(r[8]),"other":other,"remark":f"选调单位招考总数：{c(r[2])}","schoolScope":c(r[10])},f"《天津_2027年度定向招录选调生职位表.xlsx》→职位表 第{rn}行")
    tcount+=1
sources.append({"province":"天津","file":"天津_2027年度定向招录选调生职位表.xlsx","scope":"全部职位表","rows":tcount,"status":"全量入库"})

# 安徽 206（含T类汇总行）
p=os.path.join(RAW,"安徽_2027年度定向选调职位表.xlsx"); s=load_workbook(p,read_only=True,data_only=True).active
acount=0
for rn,r in enumerate(s.iter_rows(min_row=4,max_col=7,values_only=True),4):
    if not r[0]: continue
    add("安徽","AH",{"levelGroup":"安徽省定向选调（A/B/C/T类，具体到省直或省辖市）","unit":c(r[1]),"title":c(r[5])+"类选调生职位","code":c(r[0]),"nature":"公务员","quotaText":c(r[2])+"人","quotaNum":n(r[2]),"education":c(r[3]),"degree":"","majorUndergrad":c(r[4]),"majorGrad":c(r[4]),"category":c(r[5]),"political":"见职位要求（通常为党员/学生干部/表彰三选一，T类另有规定）","other":c(r[6]),"remark":"T类为指标到校/详见名额分配表" if str(r[5]).strip()=="T类" else "","schoolScope":"安徽2027定向选调部分重点高校；A/B/C类资格条件以公告为准"},f"《安徽_2027年度定向选调职位表.xlsx》→职位表 第{rn}行")
    acount+=1
sources.append({"province":"安徽","file":"安徽_2027年度定向选调职位表.xlsx","scope":"全部职位表","rows":acount,"status":"全量入库（T类为汇总行）"})

# 山西 288
p=os.path.join(RAW,"可读副本","山西_2027年定向选调职位表_可读副本.xlsx"); s=load_workbook(p,read_only=True,data_only=True).active
unit=""; scount=0
for rn,r in enumerate(s.iter_rows(min_row=3,values_only=True),3):
    if not r[0] or not str(r[0]).strip(): continue
    if r[1]: unit=c(r[1])
    major=c(r[4]); edu="本科可报（按本科专业栏）" if "本科：" in major else "研究生（专业栏未列本科）"
    add("山西","SX",{"levelGroup":f"山西省直/市直（{c(r[7])}）","unit":unit,"title":c(r[2]),"code":c(r[0]),"nature":"公务员（选调生）","quotaText":c(r[3])+"人","quotaNum":n(r[3]),"education":edu,"degree":"","majorUndergrad":major,"majorGrad":major,"category":"定向选调","political":c(r[5]),"other":c(r[6]),"remark":"","schoolScope":"山西2027面向部分高校分专场公告；职位表按高校原件发布，其他985范围待结构化"},f"《山西_2027年定向选调职位表.xls》→汇总全 第{rn}行（可读副本）")
    scount+=1
sources.append({"province":"山西","file":"山西_2027年定向选调职位表.xls","scope":"汇总全（三批次全部职位）","rows":scount,"status":"全量入库"})

# 云南 824
p=os.path.join(RAW,"云南_附件1.2027年面向选定高校招录优秀毕业生计划.xlsx"); s=load_workbook(p,read_only=True,data_only=True).active
ycount=0
for rn,r in enumerate(s.iter_rows(min_row=4,max_col=13,values_only=True),4):
    if not r[0]: continue
    other="；".join(x for x in [f"性别条件：{c(r[7])}",f"其他条件：{c(r[9])}",f"备注：{c(r[10])}"] if not x.endswith("："))
    add("云南","YN",{"levelGroup":c(r[1]),"unit":c(r[0]),"title":f"{c(r[11])}类职位","code":c(r[2]),"nature":"选调生（公务员）","quotaText":c(r[3])+"人","quotaNum":n(r[3]),"education":c(r[4]),"degree":c(r[5]),"majorUndergrad":c(r[6]),"majorGrad":c(r[6]),"category":c(r[11]),"political":c(r[8]),"other":other,"remark":c(r[10]),"schoolScope":"云南2027面向选定高校；本表为面向中山大学版计划，其他高校按其对应计划"},f"《云南_附件1.2027年面向选定高校招录优秀毕业生计划.xlsx》→职位表 第{rn}行（面向中山大学版）")
    ycount+=1
sources.append({"province":"云南","file":"云南_附件1.2027年面向选定高校招录优秀毕业生计划.xlsx","scope":"面向中山大学版全部职位（824条）","rows":ycount,"status":"已入库（单校版本）"})

# 海南 270
p=os.path.join(RAW,"海南_2027选调_附件1职位表.xlsx"); s=load_workbook(p,read_only=True,data_only=True).active
hcount=0
for rn,r in enumerate(s.iter_rows(min_row=4,max_col=20,values_only=True),4):
    if r[0] is None or str(r[0]).strip()=="": continue
    other="；".join(x for x in [f"性别：{c(r[12])}",f"选调职位：{c(r[7])}",f"备注：{c(r[18])}"] if not x.endswith("："))
    add("海南","HI",{"levelGroup":c(r[4]),"unit":c(r[2]),"title":c(r[7]),"code":f"{c(r[3])}-{c(r[8])}","nature":c(r[6]),"quotaText":c(r[10])+"人","quotaNum":n(r[10]),"education":c(r[13]),"degree":c(r[14]),"majorUndergrad":c(r[16]),"majorGrad":c(r[15]),"category":"定向选调","political":c(r[11]),"other":other,"remark":c(r[18]),"schoolScope":c(r[17])+"；官方Ⅰ类覆盖全部39所985"},f"《海南_2027选调_附件1职位表.xlsx》→职位表 第{rn}行")
    hcount+=1
sources.append({"province":"海南","file":"海南_2027选调_附件1职位表.xlsx","scope":"全部270职位","rows":hcount,"status":"全量入库"})

# 山东定向 238条记录（合并单元格按序号归并）
p=os.path.join(RAW,"山东_2027选拔录用选调生职位及计划_定向.xlsx"); s=load_workbook(p,read_only=True,data_only=True).active
recs=[]; cur=None
for r in s.iter_rows(min_row=4,max_col=10,values_only=True):
    if r[0] not in (None,""):
        if cur: recs.append(cur)
        cur=[str(r[0]).strip(),c(r[1]),c(r[2]),str(r[3] or "").strip(),str(r[4] or "").strip(),str(r[5] or "").strip(),str(r[6] or "").strip(),str(r[7] or "").strip(),str(r[8] or "").strip(),str(r[9] or "").strip()]
    elif cur:
        if r[1] or r[2]:
            recs.append(cur); cur=["",c(r[1]),c(r[2]),str(r[3] or "").strip(),str(r[4] or "").strip(),str(r[5] or "").strip(),str(r[6] or "").strip(),str(r[7] or "").strip(),str(r[8] or "").strip(),str(r[9] or "").strip()]
        elif r[4]: cur[4]+="\n"+str(r[4]).strip()
if cur: recs.append(cur)
# 补全因合并为空的行（B岗学历/专业常与A岗共用）
for i in range(1,len(recs)):
    if not recs[i][4]: recs[i][4]=recs[i-1][4]
    if not recs[i][5]: recs[i][5]=recs[i-1][5]
    if not recs[i][6]: recs[i][6]=recs[i-1][6]
    if not recs[i][7]: recs[i][7]=recs[i-1][7]
for rec in recs:
    other="；".join(x for x in [f"政治面貌：{rec[7]}",f"其他：{rec[8]}",f"备注：{rec[9]}"] if not x.endswith("："))
    add("山东","SD",{"levelGroup":"山东第二批定向选调（含市直/区县/乡镇）","unit":rec[1],"title":rec[2],"code":"序号"+rec[0],"nature":"公务员/参公（见备注）","quotaText":rec[3]+"人","quotaNum":n(rec[3]),"education":rec[5],"degree":rec[6],"majorUndergrad":rec[4],"majorGrad":rec[4],"category":"定向选调","political":rec[7] or "见备注","other":other,"remark":rec[9],"schoolScope":"山东第二批定向高校范围（约50所+一流学科；具体以公告为准）"},f"《山东_2027选拔录用选调生职位及计划_定向.xlsx》→序号{rec[0]}")
sources.append({"province":"山东","file":"山东_2027选拔录用选调生职位及计划_定向.xlsx","scope":"第二批定向全部238条记录","rows":len(recs),"status":"全量入库（不含常规选调，常规仅名额汇总）"})

# 宁夏 190
p=os.path.join(RAW,"宁夏_2027选调_附件2.xlsx"); s=load_workbook(p,read_only=True,data_only=True).active
ncount=0
for rn,r in enumerate(s.iter_rows(min_row=5,max_col=15,values_only=True),5):
    if not r[0] or not str(r[0]).strip(): continue
    other="；".join(x for x in [f"序号：{c(r[0])}",f"其他条件：{c(r[11])}",f"高校范围：{c(r[12])}",f"备注：{c(r[14])}"] if not x.endswith("："))
    add("宁夏","NX",{"levelGroup":"宁夏选调职位（区直/市直/县乡按职位表）","unit":c(r[1]),"title":c(r[2]),"code":c(r[3]),"nature":c(r[4]),"quotaText":c(r[6])+"人","quotaNum":n(r[6]),"education":c(r[8]),"degree":c(r[9]),"majorUndergrad":c(r[7]),"majorGrad":c(r[7]),"category":"定向选调","political":c(r[10]),"other":other,"remark":c(r[14]),"schoolScope":c(r[12])},f"《宁夏_2027选调_附件2.xlsx》→职位表 第{rn}行")
    ncount+=1
sources.append({"province":"宁夏","file":"宁夏_2027选调_附件2.xlsx","scope":"全部职位表","rows":ncount,"status":"全量入库"})

# 新疆自治区（15个工作表）
provrows=0
w=load_workbook(os.path.join(RAW,"新疆_2027选调_附件3新疆自治区职位表.xlsx"),read_only=True,data_only=True)
for sn in w.sheetnames:
    s=w[sn]
    for rn,r in enumerate(s.iter_rows(min_row=3,max_col=20,values_only=True),3):
        if not r[1] or not str(r[1]).strip(): continue
        other="；".join(x for x in [f"性别：{c(r[9])}",f"资格证书：{c(r[14])}",f"专业测试：{c(r[15])}",f"面试比例：{c(r[16])}",f"备注：{c(r[19])}"] if not x.endswith("："))
        add("新疆","XJ",{"levelGroup":c(r[4]),"unit":c(r[2]),"title":c(r[6]),"code":c(r[1]),"nature":c(r[5]),"quotaText":c(r[8])+"人","quotaNum":n(r[8]),"education":c(r[11]),"degree":c(r[12]),"majorUndergrad":c(r[13]),"majorGrad":c(r[13]),"category":"自治区选调","political":c(r[10]),"other":other,"remark":c(r[7]),"schoolScope":"新疆2027选调高校范围分A/B/C/D类（详见附件1）"},f"《新疆_2027选调_附件3新疆自治区职位表.xlsx》→{sn} 第{rn}行")
        provrows+=1
# 兵团
w2=load_workbook(os.path.join(RAW,"新疆_2027选调_附件4兵团职位表.xlsx"),read_only=True,data_only=True)
s=w2.active; brow=0
for rn,r in enumerate(s.iter_rows(min_row=3,max_col=21,values_only=True),3):
    if not r[1] or not str(r[1]).strip(): continue
    other="；".join(x for x in [f"性别：{c(r[9])}",f"资格证书：{c(r[14])}",f"专业测试：{c(r[15])}",f"面试比例：{c(r[16])}",f"备注：{c(r[20]) if len(r)>20 else ''}"] if x and not x.endswith("："))
    add("新疆","XJ",{"levelGroup":c(r[4]),"unit":c(r[2]),"title":c(r[6]),"code":c(r[1]),"nature":c(r[5]),"quotaText":c(r[8])+"人","quotaNum":n(r[8]),"education":c(r[11]),"degree":c(r[12]),"majorUndergrad":c(r[13]),"majorGrad":c(r[13]),"category":"兵团选调","political":c(r[10]),"other":other,"remark":c(r[7]),"schoolScope":"新疆兵团2027选调高校范围（详见附件1）"},f"《新疆_2027选调_附件4兵团职位表.xlsx》→{s.title} 第{rn}行")
    brow+=1
sources.append({"province":"新疆","file":"新疆_2027选调_附件3新疆自治区职位表.xlsx；附件4兵团职位表.xlsx","scope":"自治区15个工作表 + 兵团","rows":provrows+brow,"status":"全量入库"})

# summary
cnt=Counter(j["province"] for j in jobs)
payload["meta"].update({"generatedAt":"2026-12-29","dataYear":2027,"ingestedProvinces":list(cnt.keys()),"totalRows":len(jobs),"counts":dict(cnt),"educationCounts":dict(Counter(j.get("education","") for j in jobs)),"status":"已全量入库：上海、广东、北京、天津、安徽、山西、云南、海南、山东（定向）、宁夏、新疆。其余省份继续逐批接入；未入库不等于没有岗位。"})
payload["sources"]=sources
with open(CAT,"w",encoding="utf-8") as f:
    f.write("// 由官方职位表逐行导入；供岗位总库展示与后续规则引擎使用。\nwindow.SELECTION_CATALOG = ")
    json.dump(payload,f,ensure_ascii=False,indent=1); f.write(";\n")
print("wrote",CAT,os.path.getsize(CAT),"total",len(jobs),"counts",dict(cnt))
