#!/usr/bin/env python3
"""把佰磁功率产品目录 xlsx 清洗为磁芯库 JSON。

用法:
  python3 scripts/import_core_catalog.py --sheets EE,PQ1,PQ2 --out scripts/sample-output/coreCatalog.sample.json
  python3 scripts/import_core_catalog.py --all --out src/data/coreCatalog.json
"""
import argparse
import json
import re
import sys

import openpyxl

XLSX = "/Users/blitz/磁件/佰磁-功率产品目录.xlsx"
SKIP_SHEETS = {"封面", "材质对照表 (en)", "I型条", "磁芯配套磁柱", "U型条", "L型条", "US型板", "C型条 ", "ES型板", "S型板"}
NUM_RE = re.compile(r"^\s*(\d+(?:\.\d+)?)")
BAD_TYPE_RE = re.compile(r"^(注|以上|备注|说明|Fig|规格)")


def parse_num(v):
    if v is None:
        return None
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v).strip()
    if s in ("-", "—", "*", ""):
        return None
    m = NUM_RE.match(s)
    return float(m.group(1)) if m else None


def dim_key(label):
    m = re.match(r"^([A-Z]\d?)", label.strip())
    return m.group(1) if m else None


def parse_sheet(ws, warnings):
    rows = list(ws.iter_rows(values_only=True))
    header_idx = None
    for i, row in enumerate(rows):
        cells = [str(c) if c is not None else "" for c in row]
        if any(c.startswith("Ae") for c in cells) and any(c.startswith(("Le", "Ve")) for c in cells):
            header_idx = i
            break
    if header_idx is None:
        warnings.append(f"{ws.title}: 未找到表头，跳过")
        return []
    header = [str(c).strip() if c is not None else "" for c in rows[header_idx]]
    col = {}
    al_cols = {}
    dims = []
    for j, h in enumerate(header):
        if h.startswith("Ae"):
            col["ae"] = j
        elif h.startswith("Le"):
            col["le"] = j
        elif h.startswith("Ve"):
            col["ve"] = j
        elif h.startswith("C1"):
            col["c1"] = j
        elif re.match(r"^BP\d", h):
            label = "BP44" if h == "BP4A" else h
            al_cols[label] = j
        elif h.startswith(("Weight", "Weigth")):
            col["weight"] = j
        elif dim_key(h) and j >= 2:
            dims.append((dim_key(h), h, j))
    if "ae" not in col:
        warnings.append(f"{ws.title}: 表头缺 Ae 列，跳过")
        return []
    max_col = max(list(col.values()) + list(al_cols.values()) + [j for _, _, j in dims]) + 1
    out = []
    for i in range(header_idx + 1, len(rows)):
        row = rows[i]
        cells = [str(c).strip() if c is not None else "" for c in row[:max_col]]
        ae = parse_num(row[col["ae"]] if col["ae"] < len(row) else None)
        if ae is None or ae <= 0:
            continue
        type_name = cells[0] if cells else ""
        if not type_name or BAD_TYPE_RE.match(type_name):
            warnings.append(f"{ws.title} 第{i+1}行: Ae={ae} 但型号缺失/异常({type_name!r})，跳过")
            continue
        rec = {
            "series": ws.title.strip(),
            "type": type_name,
            "ae_mm2": ae,
            "le_mm": parse_num(row[col["le"]]) if "le" in col else None,
            "ve_mm3": parse_num(row[col["ve"]]) if "ve" in col else None,
            "c1_mm_inv": parse_num(row[col["c1"]]) if "c1" in col else None,
            "al_nH_per_N2": {
                "BP44": parse_num(row[al_cols["BP44"]]) if "BP44" in al_cols else None,
                "BP95": parse_num(row[al_cols["BP95"]]) if "BP95" in al_cols else None,
                **{k: parse_num(row[j]) for k, j in al_cols.items() if k not in ("BP44", "BP95")},
            },
            "weight_g_per_set": parse_num(row[col["weight"]]) if "weight" in col else None,
            "dims_mm": {},
        }
        for key, label, j in dims:
            raw = str(row[j]).strip() if j < len(row) and row[j] is not None else ""
            nom = parse_num(raw)
            if nom is not None:
                rec["dims_mm"][key] = nom
        out.append(rec)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sheets", help="逗号分隔的工作表名")
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    wb = openpyxl.load_workbook(XLSX, read_only=True, data_only=True)
    names = [ws.title for ws in wb.worksheets if ws.title not in SKIP_SHEETS]
    if args.sheets:
        wanted = [s.strip() for s in args.sheets.split(",")]
        names = [n for n in names if n in wanted]
    elif not args.all:
        sys.exit("需要 --sheets 或 --all")

    warnings, records = [], []
    for name in names:
        recs = parse_sheet(wb[name], warnings)
        print(f"{name:12s} {len(recs)} 条")
        records.extend(recs)

    seen = {}
    for r in records:
        key = (r["series"], r["type"])
        seen[key] = seen.get(key, 0) + 1
        r["id"] = f"{r['series']}/{r['type']}"
        if seen[key] > 1:
            r["variant"] = seen[key]
            r["id"] += f"#{seen[key]}"
            warnings.append(f"同名型号第{seen[key]}次出现，标记为 variant: {key}")
        if r["le_mm"] is None and r["c1_mm_inv"] and r["ae_mm2"]:
            r["le_mm"] = round(r["c1_mm_inv"] * r["ae_mm2"], 3)
            r.setdefault("corrections", []).append(f"le_mm 由 C1·Ae 推得 {r['le_mm']}")
        if r["ve_mm3"] is None and r["le_mm"] and r["ae_mm2"]:
            r["ve_mm3"] = round(r["ae_mm2"] * r["le_mm"], 2)
            r.setdefault("corrections", []).append(f"ve_mm3 由 Ae·Le 推得 {r['ve_mm3']}")
        if r["le_mm"] and r["ae_mm2"] and r["ve_mm3"]:
            expect = r["ae_mm2"] * r["le_mm"]
            if abs(expect - r["ve_mm3"]) / r["ve_mm3"] > 0.05:
                le_corr = r["ve_mm3"] / r["ae_mm2"]
                if 5 < le_corr < 500:
                    warnings.append(f"{r['type']}: Le={r['le_mm']} 与 Ve/Ae={le_corr:.3f} 不符，按 Ve/Ae 修正（疑似源表笔误）")
                    r.setdefault("corrections", []).append(f"le_mm {r['le_mm']} -> {round(le_corr, 3)} (Ve/Ae)")
                    r["le_mm"] = round(le_corr, 3)
                else:
                    warnings.append(f"{r['type']}: Ve≠Ae·Le ({r['ve_mm3']} vs {expect:.1f})，无法自动修正")

    with open(args.out, "w", encoding="utf-8") as f:
        json.dump({"source": "佰磁-功率产品目录.xlsx", "count": len(records), "cores": records}, f, ensure_ascii=False, indent=1)
    print(f"\n合计 {len(records)} 条 → {args.out}")
    if warnings:
        print(f"\n警告 {len(warnings)} 条:")
        for w in warnings:
            print(" -", w)


if __name__ == "__main__":
    main()