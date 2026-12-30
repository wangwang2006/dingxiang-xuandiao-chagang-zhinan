# -*- coding: utf-8 -*-
"""按吉林大学官方附件回填云南、山西岗位的院校范围说明。

- 吉林大学官方版云南附件与中山大学版SHA256完全一致（824条/1357个计划，无E类）；
- 吉林大学官方版山西职位表与本地288条/318个计划逐行一致；
- 不新增或删除岗位，仅更新院校范围说明与元数据。
"""
import json
import os

SITE = os.environ.get("XD_SITE_DIR") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CATALOG_JS = os.path.join(SITE, "catalog.js")
PREFIX = "window.SELECTION_CATALOG = "
YN_SCOPE = "云南2027面向选定高校；本表为中山大学版计划（清华大学、吉林大学官方版含相同824条，清华大学版另有E类36条）；其他高校按其对应计划"
SX_SCOPE = "山西2027面向部分高校分专场公告；职位表按高校原件发布，中山大学、清华大学、吉林大学官方版数据行一致；其他985范围待结构化"

text = open(CATALOG_JS, encoding="utf-8").read()
data = json.loads(text.split(PREFIX, 1)[1].rsplit(";", 1)[0])
jobs = data["jobs"]
yunnan_base = [job for job in jobs if job.get("province") == "云南" and job.get("category") != "E"]
shanxi = [job for job in jobs if job.get("province") == "山西"]
if len(yunnan_base) != 824 or len(shanxi) != 288:
    raise SystemExit(f"云南基础/山西记录数异常：{len(yunnan_base)}/{len(shanxi)}")
if sum(int(job["quotaNum"]) for job in yunnan_base) != 1357:
    raise SystemExit("云南基础记录计划数应为1357")
if sum(int(job["quotaNum"]) for job in shanxi) != 318:
    raise SystemExit("山西记录计划数应为318")

for job in yunnan_base:
    job["schoolScope"] = YN_SCOPE
for job in shanxi:
    job["schoolScope"] = SX_SCOPE

data["meta"]["fieldNotes"]["jilinYunnanShanxi"] = (
    "吉林大学官方版云南附件与中山大学版SHA256完全一致（824条/1357个计划，无E类）；"
    "吉林大学官方版山西职位表与本地288条/318个计划逐行一致（与清华版文件哈希不同，但数据行相同）。"
)

output = (
    "// 由官方职位表逐行导入；供岗位总库展示与后续规则引擎使用。\n"
    + PREFIX
    + json.dumps(data, ensure_ascii=False, indent=1)
    + ";\n"
)
with open(CATALOG_JS, "w", encoding="utf-8", newline="\n") as f:
    f.write(output)

print(f"yunnan_base={len(yunnan_base)} shanxi={len(shanxi)}")
print("schoolScope updated for Yunnan base 824 and Shanxi 288")
print(f"wrote {CATALOG_JS} {os.path.getsize(CATALOG_JS)}")
