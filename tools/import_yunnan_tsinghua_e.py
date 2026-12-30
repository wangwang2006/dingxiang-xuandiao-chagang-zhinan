# -*- coding: utf-8 -*-
"""把清华大学官方版云南计划中独有的36条E类职位增量并入总库。

官方文件：选调\附件\原始下载\云南_2027_清华大学版附件1.xlsx
核对口径：
- 中山大学版824条与清华版共有的824条逐行一致；
- 清华版另有E类36条、合计43个计划；
- E类对其他高校是否适用保留待核，仅在院校初筛中对清华大学判定为可报。
"""
import collections
import json
import os
import sys

from openpyxl import load_workbook

SITE = os.environ.get("XD_SITE_DIR") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = os.environ.get("XD_DATA_ROOT") or os.path.dirname(SITE)
RAW = os.environ.get("XD_RAW_DIR") or os.path.join(BASE, "附件", "原始下载")
CATALOG_JS = os.path.join(SITE, "catalog.js")
SOURCE_XLSX = os.path.join(RAW, "云南_2027_清华大学版附件1.xlsx")
ZHONGDA_XLSX = os.path.join(RAW, "云南_附件1.2027年面向选定高校招录优秀毕业生计划.xlsx")
SOURCE_FILE = "云南_2027_清华大学版附件1.xlsx"
ZHONGDA_SCOPE = "云南2027面向选定高校；本表为面向中山大学版计划，其他高校按其对应计划"
OLD_TSINGHUA_SCOPE = "云南2027面向选定高校；本表为中山大学版计划（清华大学官方版含相同824条，另有E类36条）；其他高校按其对应计划"
NEW_ZHONGDA_SCOPE = "云南2027面向选定高校；本表为中山大学版计划（清华大学、吉林大学官方版含相同824条，清华大学版另有E类36条）；其他高校按其对应计划"


def clean(value):
    return "" if value is None else str(value).strip()


def read_rows(path):
    sheet = load_workbook(path, read_only=True, data_only=True).active
    all_rows = list(sheet.iter_rows(values_only=True))
    header = next(i for i, row in enumerate(all_rows) if row and clean(row[0]) == "单位全称")
    return [
        (excel_row, tuple(clean(x) for x in row[:13]))
        for excel_row, row in enumerate(all_rows[header + 1:], start=header + 2)
        if row and clean(row[0])
    ]


def other_text(row):
    parts = [
        f"性别条件：{row[7]}",
        f"其他条件：{row[9]}",
        f"备注：{row[10]}",
    ]
    return "；".join(x for x in parts if not x.endswith("："))


catalog_text = open(CATALOG_JS, encoding="utf-8").read()
prefix = "window.SELECTION_CATALOG = "
data = json.loads(catalog_text.split(prefix, 1)[1].rsplit(";", 1)[0])
jobs = data["jobs"]

# 幂等：先移除上一次由本脚本生成的E类增量与来源条目。
jobs[:] = [job for job in jobs if not (job.get("province") == "云南" and str(job.get("id", "")).startswith("YN-E"))]
data["sources"] = [s for s in data["sources"] if s.get("file") != SOURCE_FILE]

base_yunnan = [job for job in jobs if job.get("province") == "云南"]
if len(base_yunnan) != 824:
    raise SystemExit(f"云南基础记录应为824条，实际{len(base_yunnan)}条")
base_by_code = {job["code"]: job for job in base_yunnan}
if len(base_by_code) != 824:
    raise SystemExit("云南基础记录岗位代码不唯一")

source_entries = read_rows(SOURCE_XLSX)
zhongda_entries = read_rows(ZHONGDA_XLSX)
source_rows = [row for _, row in source_entries]
zhongda_rows = [row for _, row in zhongda_entries]
if len(zhongda_rows) != 824:
    raise SystemExit(f"中山大学版应为824条，实际{len(zhongda_rows)}条")

non_e = [(excel_row, row) for excel_row, row in source_entries if row[11] != "E"]
extra = [(excel_row, row) for excel_row, row in source_entries if row[11] == "E"]
zhongda_by_code = {row[2]: row for row in zhongda_rows}
if len(non_e) != 824 or any(zhongda_by_code.get(row[2]) != row for _, row in non_e):
    raise SystemExit("清华版非E类824条与中山大学版不一致，停止导入")
if len(extra) != 36 or sum(int(row[3]) for _, row in extra) != 43:
    raise SystemExit("清华版增量应为36条E类、合计43个计划")
if sum(int(row[3]) for row in source_rows) != 1400:
    raise SystemExit("清华版合计计划应为1400")

for job in base_yunnan:
    if job["schoolScope"] not in (ZHONGDA_SCOPE, OLD_TSINGHUA_SCOPE, NEW_ZHONGDA_SCOPE):
        raise SystemExit(f"云南基础记录学校范围出现未知口径：{job['id']} {job['schoolScope']}")
    job["schoolScope"] = NEW_ZHONGDA_SCOPE

new_rows = []
for excel_row, row in extra:
    new_rows.append({
        "id": f"YN-E{len(new_rows) + 1:03d}",
        "province": "云南",
        "region": "西南",
        "sourceType": "官方附件",
        "dataCompleteness": "官方职位表",
        "levelGroup": row[1],
        "unit": row[0],
        "title": f"{row[11]}类职位",
        "code": row[2],
        "nature": "选调生（公务员）",
        "quotaText": f"{row[3]}人",
        "quotaNum": int(row[3]),
        "education": row[4],
        "degree": row[5],
        "majorUndergrad": row[6],
        "majorGrad": row[6],
        "category": row[11],
        "political": row[8],
        "other": other_text(row),
        "remark": row[10],
        "schoolScope": "云南2027面向选定高校E类；清华大学官方版含此36条（合计43个计划）；其他高校按其对应计划",
        "source": f"《{SOURCE_FILE}》→职位表 第{excel_row}行（清华大学官方版）",
    })

last_yunnan_index = max(i for i, job in enumerate(jobs) if job.get("province") == "云南")
jobs[last_yunnan_index + 1:last_yunnan_index + 1] = new_rows

new_source = {
    "province": "云南",
    "file": SOURCE_FILE,
    "officialTitle": "云南省2027年面向清华大学选调优秀毕业生公告附件1",
    "scope": "清华大学官方版全表860条/1400个计划；与中山大学版共有的824条一致，另增量入库E类36条/43个计划",
    "rows": 36,
    "school": "清华大学",
    "url": "https://career.cic.tsinghua.edu.cn/xsglxt/f/jyxt/anony/showZwxx?zpxxid=585426154",
    "status": "E类增量入库",
}
source_index = max(i for i, s in enumerate(data["sources"]) if s.get("province") == "云南")
data["sources"].insert(source_index + 1, new_source)

meta = data["meta"]
meta["totalRows"] = len(jobs)
counts = collections.Counter(job["province"] for job in jobs)
meta["counts"] = {province: counts[province] for province in meta["ingestedProvinces"]}
meta["educationCounts"] = dict(collections.Counter(str(job.get("education", "")) for job in jobs))
meta["fieldNotes"]["yunnanTsinghuaE"] = (
    "云南总库含中山大学版824条与清华大学官方版增量E类36条（合计43个计划）；"
    "清华大学官方版另含与中山大学版相同的824条。E类对其他高校是否适用保留待核。"
)
meta["status"] = (
    "已全量入库：上海、广东、北京、天津、安徽、山西、云南（中山大学版824条＋清华大学版E类36条增量）、"
    "海南、山东（定向）、宁夏、新疆、浙江、黑龙江、西藏、江苏、河南、湖南、四川（基层选调，调整后有效职位）。"
    "其余省份继续逐批接入。"
)

if len(jobs) != 6522 or sum(int(job["quotaNum"]) for job in jobs) != 10797:
    raise SystemExit("总库口径异常：应为6,522条/10,797个计划")

output = (
    "// 由官方职位表逐行导入；供岗位总库展示与后续规则引擎使用。\n"
    + prefix
    + json.dumps(data, ensure_ascii=False, indent=1)
    + ";\n"
)
with open(CATALOG_JS, "w", encoding="utf-8", newline="\n") as f:
    f.write(output)

print(f"rows={len(jobs)} plans={sum(int(job['quotaNum']) for job in jobs)}")
print(f"yunnan={counts['云南']} tsinghua_e={len(new_rows)} tsinghua_e_plans={sum(int(job['quotaNum']) for job in new_rows)}")
print(f"wrote {CATALOG_JS} {os.path.getsize(CATALOG_JS)}")
