# -*- coding: utf-8 -*-
"""按西藏官方附件1《定向招录西藏自治区2027年度选调生高校名单》回填院校范围说明。

官方名单40所，其中29所985在名单内；
北京师范大学、中央民族大学、大连理工大学、东北大学、吉林大学、华东师范大学、
中国海洋大学、中山大学、华南理工大学、国防科技大学10所985不在名单内。
本脚本只更新50条西藏岗位的 schoolScope 与元数据说明，不改变岗位数量与计划数。
"""
import json
import os

SITE = os.environ.get("XD_SITE_DIR") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CATALOG_JS = os.path.join(SITE, "catalog.js")
PREFIX = "window.SELECTION_CATALOG = "
SCOPE = "西藏2027面向全国40所重点高校（官方附件1名单40所，含29所985；中山大学等10所985不在名单内）"
EXCLUDED = [
    "北京师范大学", "中央民族大学", "大连理工大学", "东北大学", "吉林大学",
    "华东师范大学", "中国海洋大学", "中山大学", "华南理工大学", "国防科技大学",
]

text = open(CATALOG_JS, encoding="utf-8").read()
data = json.loads(text.split(PREFIX, 1)[1].rsplit(";", 1)[0])
jobs = data["jobs"]
tibet = [job for job in jobs if job.get("province") == "西藏"]
if len(tibet) != 50:
    raise SystemExit(f"西藏岗位应为50条，实际{len(tibet)}条")
if sum(int(job["quotaNum"]) for job in tibet) != 50:
    raise SystemExit("西藏计划数应为50个")

for job in tibet:
    job["schoolScope"] = SCOPE

data["meta"]["fieldNotes"]["tibetSchools"] = (
    "西藏官方附件1《定向招录西藏自治区2027年度选调生高校名单》共40所，含29所985；"
    + "、".join(EXCLUDED)
    + "10所985不在名单内。50条西藏岗位按该名单判定。"
)

output = (
    "// 由官方职位表逐行导入；供岗位总库展示与后续规则引擎使用。\n"
    + PREFIX
    + json.dumps(data, ensure_ascii=False, indent=1)
    + ";\n"
)
with open(CATALOG_JS, "w", encoding="utf-8", newline="\n") as f:
    f.write(output)

print(f"tibet={len(tibet)} plans={sum(int(job['quotaNum']) for job in tibet)}")
print("schoolScope updated for all 50 Tibet jobs")
print(f"wrote {CATALOG_JS} {os.path.getsize(CATALOG_JS)}")
