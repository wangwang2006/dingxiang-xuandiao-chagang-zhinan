# -*- coding: utf-8 -*-
"""为 catalog.js 的全部来源记录生成官方附件 SHA256 校验清单。

输出：
- 来源校验清单.csv（UTF-8 BOM，便于Excel查看）
- source-manifest.json（结构化版本，供后续自动核验）
"""
import os
import re
import json
import glob
import hashlib
import csv
from datetime import date

SITE = os.environ.get("XD_SITE_DIR") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = os.environ.get("XD_DATA_ROOT") or os.path.dirname(SITE)
RAW = os.environ.get("XD_RAW_DIR") or os.path.join(BASE, "附件", "原始下载")
ARCHIVE = os.environ.get("XD_ARCHIVE_DIR") or os.path.join(BASE, "附件", "核实依据_页面留档")
CAT = os.path.join(SITE, "catalog.js")


def sha256(path):
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def resolve_files(source):
    province, label = source["province"], source["file"]
    if province == "广东" and "附件1职位表" in label:
        matches = glob.glob(os.path.join(RAW, "广东_2027附件", "**", "*职位表.xlsx"), recursive=True)
        assert len(matches) == 1, matches
        return matches
    if province == "河南" and "内嵌附件" in label:
        path = os.path.join(ARCHIVE, "河南_2027定向选调公告_教育厅.html")
        assert os.path.exists(path), path
        return [path]
    if province == "新疆":
        first = glob.glob(os.path.join(RAW, "新疆_2027选调_附件3*.xlsx"))
        second = glob.glob(os.path.join(RAW, "新疆_2027选调_附件4*.xlsx"))
        assert len(first) == len(second) == 1, (first, second)
        return [first[0], second[0]]
    files = []
    for name in re.split(r"\s*[；;]\s*", label):
        path = os.path.join(RAW, name)
        if not os.path.exists(path):
            matches = glob.glob(os.path.join(RAW, "**", os.path.basename(name)), recursive=True)
            assert len(matches) == 1, (name, matches)
            path = matches[0]
        files.append(path)
    return files


def main():
    with open(CAT, encoding="utf-8") as handle:
        raw = handle.read()
    payload = json.loads(raw.split("window.SELECTION_CATALOG = ", 1)[1].rsplit(";", 1)[0])
    records = []
    for source_no, source in enumerate(payload["sources"], 1):
        files = []
        for path in resolve_files(source):
            files.append({
                "fileName": os.path.basename(path),
                "relativePath": os.path.relpath(path, BASE),
                "bytes": os.path.getsize(path),
                "sha256": sha256(path),
            })
        records.append({
            "sourceNo": source_no,
            "province": source["province"],
            "officialTitle": source.get("officialTitle", ""),
            "fileLabel": source["file"],
            "rows": source.get("rows", 0),
            "status": source.get("status", ""),
            "url": source.get("url", ""),
            "localFiles": files,
        })

    manifest = {
        "generatedAt": date.today().isoformat(),
        "note": "SHA-256针对本地留档的官方附件/网页快照；官方URL与来源说明见catalog.js的sources。",
        "sourceCount": len(records),
        "fileCount": sum(len(record["localFiles"]) for record in records),
        "sources": records,
    }
    with open(os.path.join(SITE, "source-manifest.json"), "w", encoding="utf-8") as handle:
        json.dump(manifest, handle, ensure_ascii=False, indent=2)

    headers = [
        "来源序号", "省份", "官方标题", "原表/来源标签", "岗位数", "状态", "官方URL",
        "本地留档文件", "相对路径", "字节数", "SHA256",
    ]
    with open(os.path.join(SITE, "来源校验清单.csv"), "w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(headers)
        for record in records:
            for local in record["localFiles"]:
                writer.writerow([
                    record["sourceNo"], record["province"], record["officialTitle"],
                    record["fileLabel"], record["rows"], record["status"], record["url"],
                    local["fileName"], local["relativePath"], local["bytes"], local["sha256"],
                ])
    print(
        "wrote source-manifest.json and 来源校验清单.csv:",
        manifest["sourceCount"], "sources,", manifest["fileCount"], "files",
    )
    for record in records:
        for local in record["localFiles"]:
            print(record["sourceNo"], record["province"], local["fileName"], local["bytes"], local["sha256"][:16])


if __name__ == "__main__":
    main()
