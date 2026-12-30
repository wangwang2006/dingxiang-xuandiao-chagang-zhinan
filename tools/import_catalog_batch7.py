# -*- coding: utf-8 -*-
"""第七批：四川2027年度选调优秀大学毕业生到基层工作（有效职位360个/690人）。

该批次并非“定向选调”，而是官方“基层选调”批次，网站以“基层选调”类别明确标注。
原始选调计划表372个职位/705人；官方2026-11-18职位调整公告取消12个职位（14人）、
调减1个职位（1人），最终有效360个职位/690人。本脚本只把有效职位写入岗位总库，
并把调整明细保存在 catalog.meta.adjustments 中以便追溯。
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
PLAN = os.path.join(RAW, "四川_2027基层选调_选调计划表.xlsx")
ADJUSTMENT = os.path.join(RAW, "四川_2027基层选调_职位调整情况表.xlsx")
OFFICIAL_URL = "https://www.scpta.com.cn/front/News/info/d70ea76551094491ac8249c90eaf0040?sv=1"
ADJUSTMENT_URL = "https://www.scpta.com.cn/front/News/info/be03e0aa80a94803b1fd7fc0f94b26d7?t=56"


def clean(value):
    if value is None:
        return ""
    return " ".join(str(value).split())


def split_major(raw):
    text = str(raw or "")
    if clean(text) == "不限":
        return "不限", "不限"
    under = re.search(r"本\s*科\s*[：:]\s*(.*?)(?=\s*研究生\s*[：:]|$)", text, re.S)
    grad = re.search(r"研究生\s*[：:]\s*(.*)", text, re.S)
    under_text = clean(under.group(1)) if under else ""
    grad_text = clean(grad.group(1)) if grad else ""
    assert under_text and grad_text, f"专业格式无法拆分：{text!r}"
    return under_text, grad_text


def read_plan():
    sheet = load_workbook(PLAN, read_only=True, data_only=True)["选调计划表"]
    rows = []
    for row_number, values in enumerate(sheet.iter_rows(values_only=True), 1):
        if row_number < 4:
            continue
        values = list(values[:12])
        serial = clean(values[0])
        if not serial.isdigit():
            continue
        under, grad = split_major(values[7])
        rows.append({
            "row": row_number,
            "serial": int(serial),
            "code": clean(values[1]),
            "city": clean(values[2]),
            "name": clean(values[3]),
            "education": clean(values[4]),
            "degree": clean(values[5]),
            "target": clean(values[6]),
            "rawMajor": str(values[7] or ""),
            "majorUndergrad": under,
            "majorGrad": grad,
            "gender": clean(values[8]),
            "quota": int(clean(values[9])),
            "distribution": clean(values[10]),
            "contact": clean(values[11]),
        })
    return rows


def read_adjustments():
    sheet = load_workbook(ADJUSTMENT, read_only=True, data_only=True)["Sheet1"]
    adjustments = []
    for row_number, values in enumerate(sheet.iter_rows(values_only=True), 1):
        if row_number < 5:
            continue
        values = list(values[:9])
        serial = clean(values[0])
        if not serial.isdigit():
            continue
        before = int(clean(values[5]))
        after = int(clean(values[8]))
        adjustments.append({
            "row": row_number,
            "serial": int(serial),
            "city": clean(values[1]),
            "name": clean(values[2]),
            "code": clean(values[3]),
            "paid": int(clean(values[6])),
            "before": before,
            "after": after,
            "rawNote": clean(values[7]),
            "action": (
                "取消录用计划" if after == 0
                else ("调减名额" if after < before else "仅放宽开考比例")
            ),
        })
    return adjustments


def main():
    plan = read_plan()
    adjustments = read_adjustments()
    assert len(plan) == 372, len(plan)
    assert sum(item["quota"] for item in plan) == 705
    assert len({item["code"] for item in plan}) == 372
    assert len(adjustments) == 22, len(adjustments)
    assert sum(item["before"] for item in adjustments) == 33
    assert sum(item["after"] for item in adjustments) == 18
    assert all(item["education"] == "本科及以上" for item in plan)
    assert all(item["degree"] == "学士及以上" for item in plan)

    adjustment_map = {item["code"]: item for item in adjustments}
    assert all(item["code"] in {p["code"] for p in plan} for item in adjustments)
    canceled = [item for item in adjustments if item["after"] == 0]
    reduced = [item for item in adjustments if 0 < item["after"] < item["before"]]
    ratio_only = [item for item in adjustments if item["after"] == item["before"]]
    assert len(canceled) == 12 and len(reduced) == 1 and len(ratio_only) == 9
    assert sum(item["before"] for item in canceled) == 14
    assert sum(item["before"] - item["after"] for item in adjusted_active(adjustments)) == 1

    active = []
    for item in plan:
        change = adjustment_map.get(item["code"])
        if change:
            item["quota"] = change["after"]
        if change and change["after"] == 0:
            continue
        item["adjustment"] = change
        active.append(item)
    assert len(active) == 360
    assert sum(item["quota"] for item in active) == 690
    assert all(item["target"] == "应届大学毕业生" for item in active)
    assert all(item["quota"] > 0 for item in active)

    with open(CAT, encoding="utf-8") as handle:
        raw = handle.read()
    payload = json.loads(raw.split("window.SELECTION_CATALOG = ", 1)[1].rsplit(";", 1)[0])
    payload["jobs"] = [job for job in payload["jobs"] if job["province"] != "四川"]
    payload["sources"] = [source for source in payload["sources"] if source.get("province") != "四川"]
    jobs = payload["jobs"]

    school_scope = (
        "四川2027基层选调：国家部委属或省属高校及党校、行政学院、科研院所"
        "2027届本科及以上应届毕业生（公告未设具体高校名单；中山大学属教育部直属高校）"
    )
    political = (
        "不限（须符合公告规定的10项资格条件之一：党员、参军入伍、校级荣誉、"
        "学生干部、青马工程、省级综合素质A证、国家级奖学金等）"
    )
    for index, item in enumerate(active, 1):
        change = item.get("adjustment")
        parts = []
        if change:
            if change["after"] < change["before"]:
                parts.append(
                    f"官方2026-11-18调整：名额由{change['before']}人调减为{change['after']}人，"
                    "开考比例放宽至2:1"
                )
            else:
                parts.append("官方2026-11-18调整：开考比例放宽至2:1（名额不变）")
        parts.extend([
            f"选调对象：{item['target']}",
            f"性别：{item['gender']}",
            f"学位：{item['degree']}",
            "名额具体分布：" + (
                f"原计划分布为{item['distribution']}；官方仅明确调减名额，"
                "未公布调整后具体县区分布，以招录机关安排为准"
                if change and change["after"] < change["before"]
                else item["distribution"]
            ),
            f"联系电话：{item['contact']}",
        ])
        quota_text = f"{item['quota']}人"
        if change and change["after"] < change["before"]:
            quota_text += f"（原{change['before']}人，官方调减）"
        source = (
            f"《四川_2027基层选调_选调计划表.xlsx》→选调计划表第{item['row']}行"
            f"（职位编码{item['code']}）"
        )
        if change:
            source += (
                f"；已按《四川_2027基层选调_职位调整情况表.xlsx》"
                f"Sheet1第{change['row']}行调整后导入"
            )
        jobs.append({
            "id": f"SC-{index:04d}", "province": "四川", "region": "西南",
            "sourceType": "官方附件+官方调整公告",
            "dataCompleteness": "全量有效职位（官方xlsx，已应用2026-11-18调整）",
            "levelGroup": f"四川2027基层选调｜{item['city']}",
            "unit": item["city"], "title": item["name"], "code": item["code"],
            "nature": "公务员（选调生）", "quotaText": quota_text,
            "quotaNum": item["quota"], "education": item["education"],
            "degree": item["degree"], "majorUndergrad": item["majorUndergrad"],
            "majorGrad": item["majorGrad"],
            "category": f"基层选调（{item['target']}）", "political": political,
            "other": "；".join(parts), "remark": "",
            "schoolScope": school_scope, "source": source,
        })

    payload["sources"].extend([
        {
            "province": "四川",
            "file": "四川_2027基层选调_选调计划表.xlsx",
            "officialTitle": "四川省2027年度选调优秀大学毕业生到基层工作选调计划表",
            "scope": "原表372个职位/705人；经官方调整后入库有效360个职位/690人",
            "rows": 360,
            "school": "公告高校范围为国家部委属/省属高校及党校、行政学院、科研院所；未设具体高校名单",
            "status": "按调整后有效职位入库", "url": OFFICIAL_URL,
        },
        {
            "province": "四川",
            "file": "四川_2027基层选调_职位调整情况表.xlsx",
            "officialTitle": "四川省2027年度选调优秀大学毕业生到基层工作职位调整情况表",
            "scope": "22个职位调整：12个取消（共14人）、1个调减（1人）、9个仅放宽开考比例",
            "rows": 0, "status": "调整依据，不单独计为岗位",
            "url": ADJUSTMENT_URL,
        },
    ])

    payload.setdefault("meta", {})["adjustments"] = [
        entry for entry in payload["meta"].get("adjustments", [])
        if entry.get("province") != "四川"
    ] + [{
        "province": "四川", "date": "2026-11-18",
        "sourceFile": "四川_2027基层选调_职位调整情况表.xlsx",
        "sourceUrl": ADJUSTMENT_URL,
        "originalPositions": 372, "originalQuota": 705,
        "canceledPositions": len(canceled), "canceledQuota": sum(x["before"] for x in canceled),
        "reducedPositions": len(reduced), "reducedQuota": sum(x["before"] - x["after"] for x in reduced),
        "ratioOnlyPositions": len(ratio_only),
        "activePositions": len(active), "finalQuota": sum(x["quota"] for x in active),
        "details": [
            {"code": x["code"], "before": x["before"], "after": x["after"], "action": x["action"]}
            for x in adjustments
        ],
    }]

    counts = Counter(job["province"] for job in jobs)
    payload["meta"].update({
        "generatedAt": "2026-12-29", "dataYear": 2027,
        "ingestedProvinces": list(counts.keys()),
        "totalRows": len(jobs), "counts": dict(counts),
        "educationCounts": dict(Counter(job.get("education", "") for job in jobs)),
        "status": (
            "已全量入库：上海、广东、北京、天津、安徽、山西、云南、海南、山东（定向）、"
            "宁夏、新疆、浙江、黑龙江、西藏、江苏、河南、湖南、四川（基层选调，调整后有效职位）。"
            "其余省份继续逐批接入。"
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
        "Sichuan active", len(active), "quota", sum(x["quota"] for x in active),
        "province counts", dict(counts),
    )
    print(
        "original 372/705; canceled", len(canceled), "/", sum(x["before"] for x in canceled),
        "reduced", len(reduced), "/", sum(x["before"] - x["after"] for x in reduced),
        "ratio-only", len(ratio_only),
    )


def adjusted_active(items):
    """辅助校验：本次调整中仍保留的职位（含名额不变与调减）。"""
    return [item for item in items if item["after"] > 0]


if __name__ == "__main__":
    main()
