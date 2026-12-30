# -*- coding: utf-8 -*-
"""第五批：江苏（附件3名校优生106 + 附件4乡镇26）＋河南（公告内嵌省直75 + 市直40）。

江苏职位表是 PDF，按 SVG 线段坐标还原行列；河南职位表是官方公告网页内嵌 HTML 表格，
按 rowspan/colspan 展开。两省均保留官方原始条件，并用公告总名额/职位代码连续性校验。
"""
import os
import re
import csv
import json
import tempfile
import subprocess
import shutil
from collections import Counter

SITE = os.environ.get("XD_SITE_DIR") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = os.environ.get("XD_DATA_ROOT") or os.path.dirname(SITE)
RAW = os.environ.get("XD_RAW_DIR") or os.path.join(BASE, "附件", "原始下载")
ARCHIVE = os.environ.get("XD_ARCHIVE_DIR") or os.path.join(BASE, "附件", "核实依据_页面留档")
CAT = os.path.join(SITE, "catalog.js")
PDFTOTEXT = os.environ.get("XD_PDFTOTEXT") or shutil.which("pdftotext") or ""
PDFTOCAIRO = os.environ.get("XD_PDFTOCAIRO") or shutil.which("pdftocairo") or ""

JS3 = os.path.join(RAW, "江苏_附件3_县级以上机关选调（名校优生选调）职位简介表.pdf")
JS4 = os.path.join(RAW, "江苏_附件4_乡镇（街道）选调职位简介表.pdf")
HENAN = os.path.join(ARCHIVE, "河南_2027定向选调公告_教育厅.html")


def compact(value):
    return "".join(str(value or "").split())


def cluster(values, tolerance=1.2):
    """把PDF中几乎重合的单元格边线合并为一个坐标，避免0.5pt双线把一行切两半。"""
    groups = []
    for value in sorted(values):
        if not groups or value - groups[-1][-1] > tolerance:
            groups.append([value])
        else:
            groups[-1].append(value)
    return [sum(group) / len(group) for group in groups]


def pdf_grid(svg_path):
    """返回横线段 (x1,x2,y) 与竖线段 (y1,y2,x)，同时兼容描边和填充条形。"""
    source = open(svg_path, encoding="utf-8", errors="ignore").read()
    surface = source[source.find('<g id="surface1">'):]
    horizontal, vertical = [], []
    for match in re.finditer(
        r'<path style="([^"]*)" d="([^"]*)"(?: transform="matrix\(([^)]+)\)")?[^>]*/>',
        surface,
    ):
        style, path_data, transform = match.groups()
        if "fill:none" not in style and "fill:rgb(0%,0%,0%)" not in style:
            continue
        points = [
            (float(x), float(y))
            for x, y in re.findall(r"[ML] ([0-9.]+) ([0-9.]+)", path_data)
        ]
        if not points:
            continue
        if transform:
            a, b, c, d, e, f = map(float, transform.split(","))
            points = [(a * x + c * y + e, b * x + d * y + f) for x, y in points]
        xs = [p[0] for p in points]
        ys = [p[1] for p in points]
        width, height = max(xs) - min(xs), max(ys) - min(ys)
        if height < 2 and width > 5:
            horizontal.append((min(xs), max(xs), (min(ys) + max(ys)) / 2))
        elif width < 2 and height > 5:
            vertical.append((min(ys), max(ys), (min(xs) + max(xs)) / 2))
    return horizontal, vertical


def extract_jiangsu(pdf, attachment):
    """按每页网格坐标还原；当前两表每页列结构一致。"""
    rows = []
    with tempfile.TemporaryDirectory() as tmp:
        tsv = os.path.join(tmp, "words.tsv")
        subprocess.run(
            [PDFTOTEXT, "-tsv", "-enc", "UTF-8", pdf, tsv],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        words = [
            r for r in csv.DictReader(open(tsv, encoding="utf-8"), delimiter="\t")
            if r["level"] == "5"
        ]
        pages = sorted({int(r["page_num"]) for r in words})
        for page in pages:
            svg = os.path.join(tmp, f"p{page}.svg")
            subprocess.run(
                [
                    PDFTOCAIRO, "-svg",
                    "-f", str(page), "-l", str(page), pdf, svg,
                ],
                check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            )
            horizontal, vertical = pdf_grid(svg)
            y_lines = cluster([line[2] for line in horizontal])
            x_lines = cluster([line[2] for line in vertical])
            page_words = [w for w in words if w["page_num"] == str(page)]
            for i in range(len(y_lines) - 1):
                y1, y2 = y_lines[i], y_lines[i + 1]
                cells = [[] for _ in range(max(0, len(x_lines) - 1))]
                for word in page_words:
                    y = float(word["top"]) + float(word["height"]) / 2
                    x = float(word["left"]) + float(word["width"]) / 2
                    if not y1 < y < y2:
                        continue
                    for j in range(len(cells)):
                        if x_lines[j] < x < x_lines[j + 1]:
                            cells[j].append(
                                (float(word["top"]), float(word["left"]), word["text"])
                            )
                            break
                values = []
                for cell in cells:
                    cell.sort(key=lambda item: (item[0], item[1]))
                    values.append("".join(item[2] for item in cell).strip())
                if attachment == 3 and len(values) >= 7:
                    code = values[1]
                    if re.fullmatch(r"\d{4}", code):
                        rows.append({
                            "page": page, "code": code, "title": values[2],
                            "quota": values[3], "schoolCategory": values[4],
                            "major": values[5],
                        })
                elif attachment == 4 and len(values) >= 5:
                    code = values[1]
                    if re.fullmatch(r"\d{4}", code):
                        rows.append({
                            "page": page, "code": code, "title": values[2],
                            "quota": values[3], "examCategory": values[4],
                        })
    return rows


def expand_html_table(table):
    """展开 rowspan/colspan；合并单元格的文字复制到所覆盖的每个网格。"""
    trs = table.xpath("./tr | ./tbody/tr")
    grid = {}
    width = 0
    for ri, tr in enumerate(trs):
        ci = 0
        for cell in tr.xpath("./th | ./td"):
            while (ri, ci) in grid:
                ci += 1
            text = " ".join("".join(cell.itertext()).split())
            rowspan = int(cell.get("rowspan") or 1)
            colspan = int(cell.get("colspan") or 1)
            for rr in range(ri, ri + rowspan):
                for cc in range(ci, ci + colspan):
                    grid[(rr, cc)] = text
            ci += colspan
            width = max(width, ci)
    return [
        [grid.get((ri, ci), "") for ci in range(width)]
        for ri in range(len(trs))
    ]


def extract_henan():
    from lxml import html
    document = html.fromstring(open(HENAN, encoding="utf-8", errors="ignore").read())
    tables = document.xpath("//table")
    assert len(tables) == 2, f"河南公告应有2张岗位表，实际{len(tables)}"
    result = []
    for table_index, table in enumerate(tables, 1):
        for row_index, row in enumerate(expand_html_table(table), 1):
            if len(row) < 7:
                continue
            code = compact(row[5])
            # 官方志愿代码有 2701-1A、2704-A、2727-1、2728 四种写法。
            if not re.fullmatch(r"\d{4}(?:-(?:\d+)?[AB]?)?", code):
                continue
            result.append({
                "table": table_index, "row": row_index, "serial": row[0],
                "unit": row[1], "quota": compact(row[2]), "major": row[3],
                "education": compact(row[4]), "code": code, "remark": row[6],
            })
    return result


def main():
    js3 = extract_jiangsu(JS3, 3)
    js4 = extract_jiangsu(JS4, 4)
    hn = extract_henan()

    assert len(js3) == 106, len(js3)
    assert [r["code"] for r in js3] == [f"{n:04d}" for n in range(1, 107)]
    assert sum(int(compact(r["quota"])) for r in js3) == 630
    assert all(r["title"] and r["major"] and r["schoolCategory"] for r in js3)

    assert len(js4) == 26, len(js4)
    assert [r["code"] for r in js4] == [str(n) for n in range(1001, 1027)]
    assert sum(int(compact(r["quota"])) for r in js4) == 578
    assert all(r["title"] for r in js4)

    assert len(hn) == 115, len(hn)
    hn1 = [r for r in hn if r["table"] == 1]
    hn2 = [r for r in hn if r["table"] == 2]
    assert len(hn1) == 75 and len(hn2) == 40
    assert sum(int(r["quota"]) for r in hn1) == 106
    assert sum(int(r["quota"]) for r in hn2) == 324
    assert len({r["code"] for r in hn}) == len(hn)

    with open(CAT, encoding="utf-8") as handle:
        raw = handle.read()
    payload = json.loads(
        raw.split("window.SELECTION_CATALOG = ", 1)[1].rsplit(";", 1)[0]
    )
    new_provinces = {"江苏", "河南"}
    payload["jobs"] = [j for j in payload["jobs"] if j["province"] not in new_provinces]
    payload["sources"] = [
        s for s in payload["sources"] if s.get("province") not in new_provinces
    ]
    jobs = payload["jobs"]

    js3_schools = Counter()
    for index, row in enumerate(js3, 1):
        category = compact(row["schoolCategory"])
        js3_schools[category] += 1
        title = compact(row["title"])
        jobs.append({
            "id": f"JS-{index:04d}", "province": "江苏", "region": "华东",
            "sourceType": "官方附件", "dataCompleteness": "全量职位表PDF（网格坐标重建）",
            "levelGroup": "江苏2027名校优生选调｜县级以上机关",
            # 原表只给“职位名称”（名称自带单位），未拆成单位/岗位两列；两栏复录同一原文，避免臆造拆分。
            "unit": title, "title": title, "code": row["code"],
            "nature": "公务员（选调生）", "quotaText": f"{int(row['quota'])}人",
            "quotaNum": int(row["quota"]),
            "education": "本科及以上（公告总条件；职位表未单列）",
            "degree": "见公告",
            "majorUndergrad": compact(row["major"]),
            "majorGrad": "原表未分本硕列示（以职位专业要求和公告为准）",
            "category": "名校优生选调",
            "political": "中共党员（含中共预备党员，入党时间截至报名截止日）",
            "other": "须担任学生干部满1学年并获表彰奖励等；本科生班级排名前50%（详见公告）",
            "remark": "原表只列“职位名称”，未拆分单位与岗位；高校类别按附件1的5类名单判定",
            "schoolScope": f"江苏2027名校优生选调高校名单类别{category}（附件1；中山大学属类别1）",
            "source": f"《江苏_附件3_县级以上机关选调（名校优生选调）职位简介表.pdf》→第{row['page']}页 职位代码{row['code']}",
        })

    js4_schools = Counter()
    for index, row in enumerate(js4, 1):
        title = compact(row["title"])
        title = re.sub(r"类别高校(I{1,2})$", r"类别\1高校", title)
        level = "II" if re.search(r"类别II高校$", title) else "I"
        js4_schools[level] += 1
        city_match = re.match(r"^(.+?)类别", title)
        unit = city_match.group(1) if city_match else title
        jobs.append({
            "id": f"JS-{index + 106:04d}", "province": "江苏", "region": "华东",
            "sourceType": "官方附件", "dataCompleteness": "全量职位表PDF（网格坐标重建）",
            "levelGroup": "江苏2027乡镇（街道）选调",
            "unit": unit, "title": title, "code": row["code"],
            "nature": "公务员（选调生）", "quotaText": f"{int(row['quota'])}人",
            "quotaNum": int(row["quota"]),
            "education": "本科及以上（公告总条件；职位表未单列）",
            "degree": "见公告",
            "majorUndergrad": "原表未列专业要求（以公告为准）",
            "majorGrad": "原表未列专业要求（以公告为准）",
            "category": "乡镇（街道）选调",
            "political": "中共党员（含中共预备党员，入党时间截至报名截止日）",
            "other": "其他资格条件见公告（职位表未单列）",
            "remark": "职位表仅列职位代码、名称、数量和考试类别（A）",
            "schoolScope": f"江苏2027乡镇（街道）选调高校名单类别{level}（附件2；中山大学属类别I）",
            "source": f"《江苏_附件4_乡镇（街道）选调职位简介表.pdf》→第{row['page']}页 职位代码{row['code']}",
        })

    for index, row in enumerate(hn, 1):
        is_provincial = row["table"] == 1
        unit = compact(row["unit"])
        code = row["code"]
        suffix = code[-1] if code[-1] in "AB" else ""
        gender = {
            "A": "A岗仅限男性报考（原表表注）",
            "B": "B岗仅限女性报考（原表表注）",
            "": "男女均可报考（原表表注）",
        }[suffix]
        if is_provincial:
            political = "中共党员（含预备党员）（公告硬性要求）"
            school_scope = (
                "河南2027定向选调高校名单中的省直高校（附件1；"
                "省内8所高校仅可报市直；中山大学在名单内）"
            )
            level = "省直机关"
            source = (
                "《河南省2027年定向选调公告》附件2《省直岗位计划表》"
                f"→HTML表第{row['row']}行（志愿代码{code}）"
            )
        else:
            political = "不限（公告未作硬性要求；党员等同等条件优先）"
            school_scope = (
                "河南2027定向选调高校名单（附件1；含8所省内高校仅报市直；"
                "中山大学在名单内）"
            )
            level = "省辖市市直"
            source = (
                "《河南省2027年定向选调公告》附件3《省辖市市直岗位计划表》"
                f"→HTML表第{row['row']}行（志愿代码{code}）"
            )
        jobs.append({
            "id": f"HN-{index:04d}", "province": "河南", "region": "华中",
            "sourceType": "官方公告网页内嵌表",
            "dataCompleteness": "全量职位表（官方网页HTML表格）",
            "levelGroup": f"河南2027定向选调｜{level}",
            "unit": unit, "title": f"{'省直' if is_provincial else '市直'}志愿岗位{code}",
            "code": code, "nature": "公务员（定向选调）",
            "quotaText": f"{int(row['quota'])}人", "quotaNum": int(row["quota"]),
            "education": row["education"], "degree": "见公告",
            "majorUndergrad": "原表仅列研究生专业（该岗位为硕士/博士）",
            "majorGrad": compact(row["major"]),
            "category": "定向选调", "political": political,
            "other": gender, "remark": row["remark"], "schoolScope": school_scope,
            "source": source,
        })

    payload["sources"].extend([
        {
            "province": "江苏",
            "file": "江苏_附件3_县级以上机关选调（名校优生选调）职位简介表.pdf",
            "officialTitle": "县级以上机关选调（名校优生选调）职位简介表",
            "scope": "全部106个职位；高校类别见附件1",
            "rows": 106, "school": "附件1分5类；中山大学属类别1",
            "status": "全量入库", "url": "https://www.jszzb.gov.cn/tzgg/art/2026/art_06122f61eef24054b136a55aa116fc0d.html",
        },
        {
            "province": "江苏",
            "file": "江苏_附件4_乡镇（街道）选调职位简介表.pdf",
            "officialTitle": "乡镇（街道）选调职位简介表",
            "scope": "全部26个职位；类别I/II高校",
            "rows": 26, "school": "附件2分I/II类；中山大学属类别I",
            "status": "全量入库", "url": "https://www.jszzb.gov.cn/tzgg/art/2026/art_06122f61eef24054b136a55aa116fc0d.html",
        },
        {
            "province": "河南",
            "file": "河南省教育厅官网2027年定向选调公告（内嵌附件2、3）",
            "officialTitle": "河南省2027年定向选调公告",
            "scope": "省直75个志愿 + 省辖市市直40个志愿；共115个志愿",
            "rows": 115, "school": "附件1名单；中山大学在列；8所省内高校仅市直",
            "status": "全量入库", "url": "https://xds.jyt.henan.gov.cn/front/newsDetail?newsId=57336420-db3a-4bc2-aea7-c26ca58f0163",
        },
    ])
    counts = Counter(j["province"] for j in jobs)
    payload["meta"].update({
        "generatedAt": "2026-12-29", "dataYear": 2027,
        "ingestedProvinces": list(counts.keys()),
        "totalRows": len(jobs), "counts": dict(counts),
        "educationCounts": dict(Counter(j.get("education", "") for j in jobs)),
        "status": (
            "已全量入库：上海、广东、北京、天津、安徽、山西、云南、海南、山东（定向）、"
            "宁夏、新疆、浙江、黑龙江、西藏、江苏、河南。其余省份继续逐批接入。"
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
        "江苏", len(js3) + len(js4), "河南", len(hn), dict(counts),
    )
    print("江苏附件3高校类别分布", dict(js3_schools), "附件4类别", dict(js4_schools))
    print("河南名额校验 省直106 / 市直324 / 合计430，代码及来源行全部通过")


if __name__ == "__main__":
    main()
