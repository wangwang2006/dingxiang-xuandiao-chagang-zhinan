# -*- coding: utf-8 -*-
"""逐行导入已取得官方附件且院校范围覆盖全部985的省份岗位。
本轮完成：上海（235条）、广东（1157条），共1392条。输出 catalog.js，供网站“岗位总库”使用。
不把未取得官方附件的省份伪装为已入库。
"""
import os, re, json, glob
from collections import Counter
from openpyxl import load_workbook

SITE = os.environ.get("XD_SITE_DIR") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = os.environ.get("XD_DATA_ROOT") or os.path.dirname(SITE)
RAW = os.environ.get("XD_RAW_DIR") or os.path.join(BASE, "附件", "原始下载")
OUT_DIR = SITE
OUT = os.path.join(SITE, "catalog.js")

def clean(v):
    if v is None: return ""
    return re.sub(r"\s*\n\s*", "；", str(v).strip()).strip("；")

def int_num(v):
    m = re.search(r"\d+", str(v or ""))
    return int(m.group()) if m else 0

jobs = []
sources = []

# ---------------- 上海：全部235条（市级114 + 区级121） ----------------
p = os.path.join(RAW, "上海_2027年度选调应届优秀大学毕业生职位简章.xlsx")
w = load_workbook(p, read_only=True, data_only=True)
for sn in ["市级机关单位职位", "地区机关单位职位"]:
    s = w[sn]
    for rn, r in enumerate(s.iter_rows(min_row=4, max_col=16, values_only=True), 4):
        if r[0] is None or str(r[0]).strip() == "": continue
        level = "直辖市市级机关" if sn == "市级机关单位职位" else "直辖市区级机关（含部分街道/镇岗位池）"
        jobs.append({
            "id": f"SH-{len(jobs)+1:04d}", "province": "上海", "region": "华东", "levelGroup": level,
            "unit": clean(r[1]) + "｜" + clean(r[2]), "title": clean(r[3]), "code": clean(r[4]),
            "nature": clean(r[5]), "quotaText": clean(r[7]) + "人", "quotaNum": int_num(r[7]),
            "education": clean(r[11]), "degree": clean(r[12]), "majorGrad": clean(r[9]), "majorUndergrad": clean(r[8]),
            "category": clean(r[10]), "political": clean(r[13]), "other": clean(r[14]), "remark": clean(r[15]),
            "schoolScope": "官方高校名单第一类44所覆盖全部39所985；其余类别另见公告",
            "source": f"《上海_2027年度选调应届优秀大学毕业生职位简章.xlsx》→{sn} 第{rn}行",
            "sourceType": "官方附件", "dataCompleteness": "全量职位表"
        })
sources.append({"province":"上海","file":"上海_2027年度选调应届优秀大学毕业生职位简章.xlsx","officialTitle":"上海市2027年度选调应届优秀大学毕业生职位简章","scope":"市级机关单位职位 + 地区机关单位职位","rows":235,"school":"官方高校名单第一类44所含全部39所985","status":"全量入库"})

# ---------------- 广东：全部1157条 ----------------
gp = glob.glob(os.path.join(RAW, "广东_2027附件", "**", "*职位表.xlsx"), recursive=True)[0]
gs = load_workbook(gp, read_only=True, data_only=True).active
before = len(jobs)
for rn, r in enumerate(gs.iter_rows(min_row=4, max_col=11, values_only=True), 4):
    if not r[0]: continue
    code = clean(r[3])
    jobs.append({
        "id": f"GD-{len(jobs)-before+1:04d}", "province": "广东", "region": "华南", "levelGroup": "广东选调职位（以职位表与分配公告为准）",
        "unit": clean(r[0]) + "｜" + clean(r[1]), "title": clean(r[2]), "code": code,
        "nature": "选调生", "quotaText": clean(r[4]) + "人", "quotaNum": int_num(r[4]),
        "education": clean(r[5]), "degree": clean(r[6]), "majorGrad": clean(r[7]), "majorUndergrad": clean(r[8]),
        "category": "定向选调", "political": clean(r[9]), "other": clean(r[9]), "remark": clean(r[10]),
        "schoolScope": clean(r[10]),
        "source": f"《广东_2027年度选调生公告附件.zip》→附件1广东省2027年度选调优秀大学毕业生职位表.xlsx 第{rn}行",
        "sourceType": "官方附件", "dataCompleteness": "全量职位表"
    })
sources.append({"province":"广东","file":"广东_2027年度选调生公告附件.zip → 附件1职位表.xlsx","officialTitle":"广东省2027年度选调优秀大学毕业生职位表","scope":"全表（含研究生、本科；含机关、县乡等全部岗位）","rows":len(jobs)-before,"school":"官方高校范围Ⅰ类覆盖全部39所985，可报所有选调岗位","status":"全量入库"})

assert len(jobs) == 1392
# 质量检查：唯一来源行足以唯一标识岗位（个别代码可能重复，ID以来源顺序生成）
assert len({j["id"] for j in jobs}) == len(jobs)
assert all(j["title"] and j["source"] for j in jobs)
meta = {
    "title": "全国定向选调岗位总库（接入中）",
    "generatedAt": "2026-12-29", "dataYear": 2027,
    "ingestedProvinces": ["上海", "广东"],
    "totalRows": len(jobs),
    "counts": dict(Counter(j["province"] for j in jobs)),
    "educationCounts": dict(Counter(j["education"] for j in jobs)),
    "status": "本轮先导入上海、广东全部官方职位；其余省份继续逐省接入，未入库不等于没有岗位。"
}
with open(OUT, "w", encoding="utf-8") as f:
    f.write("// 由官方职位表逐行导入；供岗位总库展示与后续规则引擎使用。\nwindow.SELECTION_CATALOG = ")
    json.dump({"meta":meta,"sources":sources,"jobs":jobs}, f, ensure_ascii=False, indent=1)
    f.write(";\n")
print("wrote", OUT, os.path.getsize(OUT), "jobs", len(jobs), meta["counts"], "education", meta["educationCounts"])
