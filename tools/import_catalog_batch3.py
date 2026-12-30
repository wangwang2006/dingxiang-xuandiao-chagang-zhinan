# -*- coding: utf-8 -*-
"""第三批：浙江（5张职位计划表）＋黑龙江（省直/市地直/县市区直3张表）全部岗位追加进总库。"""
import os,re,json
from collections import Counter
from openpyxl import load_workbook
SITE = os.environ.get("XD_SITE_DIR") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = os.environ.get("XD_DATA_ROOT") or os.path.dirname(SITE)
RAW = os.environ.get("XD_RAW_DIR") or os.path.join(BASE, "附件", "原始下载")
CAT = os.path.join(SITE, "catalog.js")
with open(CAT,encoding="utf-8") as f:raw=f.read()
payload=json.loads(raw.split("window.SELECTION_CATALOG = ",1)[1].rsplit(";",1)[0])
newprovs={"浙江","黑龙江"}
payload["jobs"]=[j for j in payload["jobs"] if j["province"] not in newprovs]
payload["sources"]=[s for s in payload["sources"] if s.get("province") not in newprovs]
jobs=payload["jobs"]; sources=payload["sources"]
regions={"浙江":"华东","黑龙江":"东北"}
def c(v,sep="；"):
    if v is None:return ""
    return sep.join(x.strip() for x in re.split(r"[\r\n]+",str(v)) if x.strip()).strip("；")
def n(v):
    m=re.search(r"\d+",str(v or ""));return int(m.group()) if m else 0
def add(prov,prefix,fields,source,completeness="全量职位表"):
    idx=sum(1 for j in jobs if j["province"]==prov)+1
    d={"id":f"{prefix}-{idx:04d}","province":prov,"region":regions[prov],"sourceType":"官方附件","dataCompleteness":completeness};d.update(fields);d["source"]=source;jobs.append(d)

# ---------------- Zhejiang ----------------
zjfiles=[
 ("浙江_附件2_2027年度浙江省常规选调职位计划表_省市机关.xls","浙江_附件2_2027年度浙江省常规选调职位计划表_省市机关.xls","2027年度浙江省常规选调职位计划表（省市机关）","省市机关（省级机关/设区市直）","浙江省2027常规选调高校范围（36所双一流+3科研型+5政法+15省内重点，详见附件1）"),
 ("浙江_附件3_常规选调职位计划表_市直机关同时面向15所省内高校.xls","浙江_附件3_常规选调职位计划表_市直机关同时面向15所省内高校.xls","市直机关同时面向15所省内高校","市直机关（同时面向浙江省内15所重点建设高校）","浙江省内15所重点建设高校；其他可报范围以省公告为准"),
 ("浙江_附件4_常规选调职位计划表_县乡机关.xls","浙江_附件4_常规选调职位计划表_县乡机关.xls","县乡机关","县乡机关","浙江省2027常规选调高校范围（详见附件1）"),
 ("浙江_附件5_常规选调职位计划表_同时面向5所政法大学.xls","浙江_附件5_常规选调职位计划表_同时面向5所政法大学.xls","同时面向5所政法大学","同时面向5所政法大学岗位","同时面向中国政法大学等5所政法大学（具体见公告）"),
 ("浙江_附件7_2027年度浙江省定向紧缺专业选调职位计划表.xls","浙江_附件7_2027年度浙江省定向紧缺专业选调职位计划表.xls","2027年度浙江省定向紧缺专业选调职位计划表","定向紧缺专业选调","见每行“定向选调高校”字段")
]
zsummary=[];totalz=0
for orig,readable,label,level,scope in zjfiles:
    p=os.path.join(RAW,"可读副本",readable+".xlsx") if readable.startswith("浙江_附件") and readable!="浙江_附件2_2027年度浙江省常规选调职位计划表_省市机关.xls" else os.path.join(RAW,"可读副本","浙江_附件2_省市机关职位计划表_可读副本.xlsx")
    # fix paths explicitly
    if orig.startswith("浙江_附件2"):
        p=os.path.join(RAW,"可读副本","浙江_附件2_省市机关职位计划表_可读副本.xlsx")
    else:
        p=os.path.join(RAW,"可读副本",orig+".xlsx")
    w=load_workbook(p,read_only=True,data_only=True);s=w.active;cnt=0
    for rn,r in enumerate(s.iter_rows(min_row=5,max_col=15,values_only=True),5):
        if not r[0] or not str(r[0]).strip():continue
        if str(r[5]).strip()=="√":edu="本科及以上"
        elif str(r[4]).strip()=="√":edu="硕士研究生及以上"
        elif str(r[3]).strip()=="√":edu="博士研究生"
        else:edu="见职位计划表"
        if str(r[8]).strip()=="√":degree="学士及以上"
        elif str(r[7]).strip()=="√":degree="硕士及以上"
        elif str(r[6]).strip()=="√":degree="博士"
        else:degree="见计划表"
        if orig.startswith("浙江_附件7"):
            major=f"专业代码：{c(r[10])}；专业名称：{c(r[11])}";rowscope=c(r[12]);remark=c(r[14]);other="；".join(x for x in [f"政治面貌：{'中共党员' if str(r[9]).strip()=='√' else '不限'}",f"备注：{remark}"] if not x.endswith("："))
        else:
            major=c(r[10]);rowscope=scope;remark=c(r[12]);other="；".join(x for x in [f"政治面貌：{'中共党员' if str(r[9]).strip()=='√' else '不限'}",f"备注：{remark}"] if not x.endswith("："))
        add("浙江","ZJ",{"levelGroup":level,"unit":c(r[0]),"title":c(r[1]),"code":"见原始表","nature":"选调生（公务员）","quotaText":c(r[2])+"人","quotaNum":n(r[2]),"education":edu,"degree":degree,"majorUndergrad":major,"majorGrad":major,"category":label,"political":"中共党员" if str(r[9]).strip()=="√" else "不限","other":other,"remark":remark,"schoolScope":rowscope},f"《{orig}》→{s.title} 第{rn}行（可读副本）")
        cnt+=1
    totalz+=cnt;zsummary.append(f"{label} {cnt}条");sources.append({"province":"浙江","file":orig,"scope":label,"rows":cnt,"status":"全量入库"})
print("浙江",totalz,zsummary)

# ---------------- Heilongjiang ----------------
hjroot=os.path.join(RAW,"黑龙江_2027附件","黑龙江省2027年度定向选调应届优秀毕业生公告附件")
hjfiles=[("02.（发布）黑龙江省2027年度定向招录选调生岗位计划表（省直）.xlsx","省直",0),("03.（发布）黑龙江省2027年度定向招录选调生岗位计划表（市地直）.xlsx","市地直",0),("04.（发布）黑龙江省2027年度定向招录选调生岗位计划表（县市区直）.xlsx","县市区直",1)]
hjtotal=0
for fn,label,county in hjfiles:
    s=load_workbook(os.path.join(hjroot,fn),read_only=True,data_only=True).active;last_unit="";last_city="";cnt=0
    for rn,r in enumerate(s.iter_rows(min_row=4,max_col=12,values_only=True),4):
        code=c(r[4+county]) if county else c(r[4])
        if not code:continue
        if county:
            if r[0]:last_city=c(r[0])
            if r[1]:last_unit=c(r[1])
            unit=last_unit; title=c(r[3]);num=str(r[4] or "");scope=r[6];grad=r[7];under=r[8];edu=c(r[9]);pol=c(r[10]);remark=c(r[11])
        else:
            if r[0]:last_unit=c(r[0])
            unit=last_unit;title=c(r[2]);num=str(r[3] or "");scope=r[5];grad=r[6];under=r[7];edu=c(r[8]);pol=c(r[9]);remark=c(r[10])
        other="；".join(x for x in [f"政治面貌：{pol}",f"备注：{remark}"] if not x.endswith("："))
        add("黑龙江","HLJ",{"levelGroup":label+"机关","unit":(last_city+"｜" if county and last_city else "")+unit,"title":title,"code":code,"nature":"选调生（公务员/参公见公告）","quotaText":num+"人","quotaNum":n(num),"education":edu,"degree":"见公告（本科/研究生分列）","majorUndergrad":under,"majorGrad":grad,"category":"定向选调", "political":pol,"other":other,"remark":remark,"schoolScope":scope+"（黑龙江高校名单1/2；中山大学在范围）"},f"《黑龙江_2027定向选调公告附件.zip》→{fn} 第{rn}行")
        cnt+=1
    hjtotal+=cnt;sources.append({"province":"黑龙江","file":fn,"scope":label,"rows":cnt,"status":"全量入库"})
print("黑龙江",hjtotal)

cnt=Counter(j["province"] for j in jobs)
payload["sources"]=sources
payload["meta"].update({"generatedAt":"2026-12-29","dataYear":2027,"ingestedProvinces":list(cnt.keys()),"totalRows":len(jobs),"counts":dict(cnt),"educationCounts":dict(Counter(j.get("education","") for j in jobs)),"status":"已全量入库：上海、广东、北京、天津、安徽、山西、云南、海南、山东（定向）、宁夏、新疆、浙江、黑龙江。西藏PDF等待结构化；其余省份继续逐批接入。"})
with open(CAT,"w",encoding="utf-8") as f:
    f.write("// 由官方职位表逐行导入；供岗位总库展示与后续规则引擎使用。\nwindow.SELECTION_CATALOG = ");json.dump(payload,f,ensure_ascii=False,indent=1);f.write(";\n")
print("wrote",CAT,os.path.getsize(CAT),"total",len(jobs),dict(cnt))
