# -*- coding: utf-8 -*-
"""第六批：湖南2027年定向选调A类（省直43个岗位/100人）与B类（市州直141个岗位/300人）。

官方来源：红星网公告附件3、附件4（xlsx）。A类要求硕士研究生，B类含本科及以上
与硕士研究生及以上。原表没有职位代码，网站使用“A类序号/B类序号＋官方岗位序号”
作为检索定位，并在README中说明。
"""
import os
import re
import json
from collections import Counter

from openpyxl import load_workbook

SITE = os.environ.get("XD_SITE_DIR") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = os.environ.get("XD_DATA_ROOT") or os.path.dirname(SITE)
RAW = os.environ.get("XD_RAW_DIR") or os.path.join(BASE, "附件", "原始下载")
CAT = os.path.join(SITE, "catalog.js")
OFFICIAL_URL = "https://www.hxw.gov.cn/content/2026/09/19/14936134.html"


def clean(value):
    return " ".join(str(value or "").split())


def compact(value):
    return "".join(str(value or "").split())


def read_positions(kind):
    path = os.path.join(RAW, f"湖南_湖南省2027年{kind}类定向选调岗位计划表.xlsx")
    workbook = load_workbook(path, read_only=True, data_only=True)
    sheet = workbook[workbook.sheetnames[0]]
    rows = []
    for row_number, values in enumerate(sheet.iter_rows(values_only=True), 1):
        if row_number < 4:
            continue
        serial = clean(values[0])
        if not serial.isdigit():
            continue
        rows.append({
            "row": row_number,
            "serial": int(serial),
            "name": clean(values[1]),
            "level": clean(values[2]),
            "quota": int(clean(values[3])),
            "gender": clean(values[4]),
            "education": clean(values[5]),
            "major": clean(values[6]),
            "certificate": clean(values[7]),
            "ratio": clean(values[8]) if len(values) > 8 else "",
            "remark": clean(values[9]) if kind == "A" and len(values) > 9 else "",
            "contact": clean(values[9]) if kind == "B" and len(values) > 9 else "",
            "sheet": sheet.title,
        })
    return rows


def main():
    a_rows = read_positions("A")
    b_rows = read_positions("B")
    assert len(a_rows) == 43, len(a_rows)
    assert len(b_rows) == 141, len(b_rows)
    assert [r["serial"] for r in a_rows] == list(range(1, 44))
    assert [r["serial"] for r in b_rows] == list(range(1, 142))
    assert sum(r["quota"] for r in a_rows) == 100
    assert sum(r["quota"] for r in b_rows) == 300
    assert all(r["name"] and r["major"] for r in a_rows + b_rows)
    assert all(r["level"] == "省直单位" and r["education"] == "硕士研究生" for r in a_rows)

    # B类的咨询电话只出现在每个地市第一行，按岗位名称中的地市向前复制给该市后续岗位。
    city_phone = {}
    for row in b_rows:
        match = re.match(r"^(.+?)(?:市直|州直)岗位\d+$", row["name"])
        if match:
            row["city"] = match.group(1)
            if row["contact"]:
                city_phone[row["city"]] = row["contact"]
    for row in b_rows:
        row["contact"] = city_phone.get(row.get("city", ""), "")

    with open(CAT, encoding="utf-8") as handle:
        raw = handle.read()
    payload = json.loads(raw.split("window.SELECTION_CATALOG = ", 1)[1].rsplit(";", 1)[0])
    payload["jobs"] = [job for job in payload["jobs"] if job["province"] != "湖南"]
    payload["sources"] = [source for source in payload["sources"] if source.get("province") != "湖南"]
    jobs = payload["jobs"]

    school_notes = {
        "A": "湖南2027定向选调高校范围一（45所，附件1；中山大学在列）",
        "B": "湖南2027定向选调高校范围二（147所，附件2；中山大学在列）",
    }
    political_notes = {
        "A": "中共党员（含预备党员，截止日期为公告发布日）",
        "B": "中共党员（含预备党员，截止公告发布日）；或符合公告规定的学生干部经历（任职满1学年，截止2027年7月31日）",
    }
    numeric_index = 0
    for kind, rows in (("A", a_rows), ("B", b_rows)):
        for row in rows:
            numeric_index += 1
            education = compact(row["education"])
            is_bachelor_row = kind == "B" and "本科" in education
            other_parts = [
                f"性别：{row['gender']}",
                f"职业资格证书等要求：{row['certificate']}",
                f"笔试最低开考比例：{row['ratio']}",
            ]
            jobs.append({
                "id": f"HUN-{numeric_index:04d}",
                "province": "湖南", "region": "华中",
                "sourceType": "官方附件", "dataCompleteness": "全量职位表（官方xlsx）",
                "levelGroup": f"湖南2027定向选调{kind}类｜{row['level']}",
                # 原表只列“岗位名称”，没有单列单位；单位栏复录岗位名称，页面自动避免重复显示。
                "unit": row["name"], "title": row["name"],
                # 原表无职位代码，使用类别＋官方岗位序号作为检索定位。
                "code": f"{kind}类序号{row['serial']}",
                "nature": "公务员（选调生）", "quotaText": f"{row['quota']}人",
                "quotaNum": row["quota"],
                "education": education, "degree": "与最高学历相对应学位（见公告）",
                "majorUndergrad": (
                    row["major"] if is_bachelor_row
                    else "原表仅列研究生专业（该岗位为硕士研究生）"
                ),
                "majorGrad": row["major"],
                "category": f"定向选调{kind}类",
                "political": political_notes[kind],
                "other": "；".join(other_parts),
                "remark": row["remark"],
                "contact": row.get("contact", ""),
                "schoolScope": school_notes[kind],
                "source": (
                    f"《湖南_湖南省2027年{kind}类定向选调岗位计划表.xlsx》"
                    f"→{row['sheet']} 第{row['row']}行（{row['name']}）"
                ),
            })

    payload["sources"].extend([
        {
            "province": "湖南",
            "file": "湖南_湖南省2027年A类定向选调岗位计划表.xlsx",
            "officialTitle": "湖南省2027年A类定向选调岗位计划表",
            "scope": "A类全部43个岗位，省直单位，限额100人；全部要求硕士研究生",
            "rows": 43,
            "school": "高校范围一45所；中山大学在列",
            "status": "全量入库", "url": OFFICIAL_URL,
        },
        {
            "province": "湖南",
            "file": "湖南_湖南省2027年B类定向选调岗位计划表.xlsx",
            "officialTitle": "湖南省2027年B类定向选调岗位计划表",
            "scope": "B类全部141个岗位，市州直单位，限额300人",
            "rows": 141,
            "school": "高校范围二147所；中山大学在列",
            "status": "全量入库", "url": OFFICIAL_URL,
        },
    ])
    counts = Counter(job["province"] for job in jobs)
    payload["meta"].update({
        "generatedAt": "2026-12-29", "dataYear": 2027,
        "ingestedProvinces": list(counts.keys()),
        "totalRows": len(jobs), "counts": dict(counts),
        "educationCounts": dict(Counter(job.get("education", "") for job in jobs)),
        "status": (
            "已全量入库：上海、广东、北京、天津、安徽、山西、云南、海南、山东（定向）、"
            "宁夏、新疆、浙江、黑龙江、西藏、江苏、河南、湖南。其余省份继续逐批接入。"
        ),
    })
    with open(CAT, "w", encoding="utf-8") as handle:
        handle.write(
            "// 由官方职位表逐行导入；供岗位总库展示与后续规则引擎使用。\n"
            "window.SELECTION_CATALOG = "
        )
        json.dump(payload, handle, ensure_ascii=False, indent=1)
        handle.write(";\n")
    print(
        "wrote", CAT, os.path.getsize(CAT), "total", len(jobs),
        "Hunan A", len(a_rows), "B", len(b_rows), "counts", dict(counts),
    )
    print("A类岗位限额", sum(r["quota"] for r in a_rows), "B类岗位限额", sum(r["quota"] for r in b_rows))
    print("B类本科及以上岗位", sum("本科" in compact(r["education"]) for r in b_rows))


if __name__ == "__main__":
    main()
