# -*- coding: utf-8 -*-
"""按官方原表语义补齐空缺字段，不把空白伪装成“无要求”。

- 浙江附件7第73行起的38条：原表最后一组岗位把“定向选调高校”与专业要求
  合并成说明“在定向选调院校就读且所学专业与定向选调院校对应、符合选调
  资格条件的考生均可报名”，未逐行列出院校/专业；用原表说明回填。
- 原表没有学位列的天津、安徽、山西：标注“见公告（原表未列学位）”。
- 广东原表没有独立政治面貌列、且“其他要求”为空的岗位：标注
  “原表未单列政治面貌（见公告）”，不推断为不限或必须党员。
"""
import json
import os
from collections import Counter

SITE = os.environ.get("XD_SITE_DIR") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CAT = os.path.join(SITE, "catalog.js")
SCHOOL_NOTE = (
    "浙江2027定向紧缺专业选调：考生须在定向选调院校就读、所学专业与定向选调院校对应"
    "并符合选调资格条件（原表合并说明；具体名单见公告）"
)
MAJOR_NOTE = (
    "以定向选调院校对应专业目录为准（原表说明：在定向选调院校就读且所学专业"
    "与定向选调院校对应、符合选调资格条件的考生均可报名）"
)


def main():
    with open(CAT, encoding="utf-8") as handle:
        raw = handle.read()
    payload = json.loads(raw.split("window.SELECTION_CATALOG = ", 1)[1].rsplit(";", 1)[0])
    jobs = payload["jobs"]

    count = Counter()
    for job in jobs:
        if job["province"] == "浙江" and not str(job.get("schoolScope", "")).strip():
            assert job["id"] in {f"ZJ-{n:04d}" for n in range(690, 728)}
            job["schoolScope"] = SCHOOL_NOTE
            job["majorUndergrad"] = MAJOR_NOTE
            job["majorGrad"] = MAJOR_NOTE
            count["浙江定向紧缺高校/专业说明"] += 1
        if not str(job.get("degree", "")).strip():
            job["degree"] = "见公告（原表未列学位）"
            count["学位"] += 1
        if not str(job.get("political", "")).strip():
            job["political"] = "原表未单列政治面貌（见公告）"
            count["政治面貌"] += 1

    assert sum(1 for job in jobs if not str(job.get("schoolScope", "")).strip()) == 0
    assert sum(1 for job in jobs if not str(job.get("degree", "")).strip()) == 0
    assert sum(1 for job in jobs if not str(job.get("political", "")).strip()) == 0
    assert count["浙江定向紧缺高校/专业说明"] in (0, 38)
    assert count["学位"] in (0, 592)
    assert count["政治面貌"] in (0, 784)

    payload["meta"]["fieldNotes"] = {
        "degree": "原表未列学位时统一写为“见公告（原表未列学位）”，不代表无学位要求。",
        "political": "原表未单列政治面貌时统一写为“原表未单列政治面貌（见公告）”，不代表不限或必须党员。",
        "zhejiangSenior": "浙江附件7第73行起38条山区海岛县岗位，高校范围与专业要求按原表合并说明回填，原表未逐行列院校/专业名单。"
    }
    with open(CAT, "w", encoding="utf-8") as handle:
        handle.write("// 由官方职位表逐行导入；供岗位总库展示与后续规则引擎使用。\n")
        handle.write("window.SELECTION_CATALOG = ")
        json.dump(payload, handle, ensure_ascii=False, indent=1)
        handle.write(";\n")
    print("wrote", CAT, os.path.getsize(CAT), "filled", dict(count))


if __name__ == "__main__":
    main()
