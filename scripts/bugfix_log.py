# -*- coding: utf-8 -*-
"""BUG 修复记录生成器

用法：
  python scripts/bugfix_log.py build        # 根据 JSON 记录重新生成 Word 文档
  python scripts/bugfix_log.py add --module 模块 --symptom 现象 --cause 原因 \
      --fix 修复方案 --files 涉及文件 --verify 验证结果   # 追加一条记录并重新生成

数据源：scripts/bugfix_log.json
输出：  <项目根目录>/BUG修复记录.docx
"""
import argparse
import datetime
import json
import sys
from pathlib import Path

from docx import Document
from docx.enum.section import WD_ORIENT
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

ROOT = Path(__file__).resolve().parent.parent
DATA_FILE = ROOT / "scripts" / "bugfix_log.json"
OUT_FILE = ROOT / "BUG修复记录.docx"

FONT_CN = "微软雅黑"
FONT_BODY = "等线"
BRAND = "3F51B5"        # 靛蓝
BRAND_DARK = "283593"
HEADER_FILL = "3F51B5"
STRIPE_FILL = "EEF1FB"
GRID_COLOR = "C5CAE9"


def set_run_font(run, name=FONT_BODY, size=10, bold=False, color=None):
    run.font.name = name
    run._element.rPr.rFonts.set(qn("w:eastAsia"), name)
    run.font.size = Pt(size)
    run.bold = bold
    if color:
        run.font.color.rgb = RGBColor.from_string(color)


def shade_cell(cell, fill):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), fill)
    tc_pr.append(shd)


def set_cell_margins(cell, top=60, start=80, bottom=60, end=80):
    tc_pr = cell._tc.get_or_add_tcPr()
    mar = OxmlElement("w:tcMar")
    for tag, val in (("top", top), ("start", start), ("bottom", bottom), ("end", end)):
        node = OxmlElement(f"w:{tag}")
        node.set(qn("w:w"), str(val))
        node.set(qn("w:type"), "dxa")
        mar.append(node)
    tc_pr.append(mar)


def set_table_borders(table, color=GRID_COLOR, size=4):
    tbl = table._tbl
    tbl_pr = tbl.tblPr
    borders = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        el = OxmlElement(f"w:{edge}")
        el.set(qn("w:val"), "single")
        el.set(qn("w:sz"), str(size))
        el.set(qn("w:space"), "0")
        el.set(qn("w:color"), color)
        borders.append(el)
    tbl_pr.append(borders)


def set_repeat_header(row):
    tr_pr = row._tr.get_or_add_trPr()
    header = OxmlElement("w:tblHeader")
    header.set(qn("w:val"), "true")
    tr_pr.append(header)


def add_page_number_footer(section):
    footer_p = section.footer.paragraphs[0]
    footer_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = footer_p.add_run("BUG 修复记录  ·  第 ")
    set_run_font(r, size=8.5, color="888888")
    run = footer_p.add_run()
    set_run_font(run, size=8.5, color="888888")
    fld_begin = OxmlElement("w:fldChar")
    fld_begin.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = "PAGE"
    fld_end = OxmlElement("w:fldChar")
    fld_end.set(qn("w:fldCharType"), "end")
    run._r.append(fld_begin)
    run._r.append(instr)
    run._r.append(fld_end)
    r2 = footer_p.add_run(" 页")
    set_run_font(r2, size=8.5, color="888888")


def build_doc(data):
    doc = Document()

    # 页面：A4 横向，便于展示宽表格
    section = doc.sections[0]
    section.orientation = WD_ORIENT.LANDSCAPE
    section.page_width, section.page_height = Cm(29.7), Cm(21.0)
    section.left_margin = section.right_margin = Cm(1.4)
    section.top_margin = Cm(1.5)
    section.bottom_margin = Cm(1.4)

    # 默认字体
    normal = doc.styles["Normal"]
    normal.font.name = FONT_BODY
    normal.font.size = Pt(10)
    normal._element.rPr.rFonts.set(qn("w:eastAsia"), FONT_BODY)

    # 标题
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(6)
    p.paragraph_format.space_after = Pt(2)
    r = p.add_run("你说的队 · 团队项目协作平台")
    set_run_font(r, name=FONT_CN, size=13, color=BRAND)
    r.bold = True

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_after = Pt(4)
    r = p.add_run("BUG 修复记录")
    set_run_font(r, name=FONT_CN, size=22, color=BRAND_DARK)
    r.bold = True

    # 分隔线
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_after = Pt(8)
    pPr = p._p.get_or_add_pPr()
    p_bdr = OxmlElement("w:pBdr")
    bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"), "single")
    bottom.set(qn("w:sz"), "12")
    bottom.set(qn("w:space"), "1")
    bottom.set(qn("w:color"), BRAND)
    p_bdr.append(bottom)
    pPr.append(p_bdr)

    entries = data.get("entries", [])
    first_date = min((e.get("date", "") for e in entries if e.get("date")), default="—")
    last_date = max((e.get("date", "") for e in entries if e.get("date")), default="—")

    # 概要信息
    info = doc.add_paragraph()
    info.alignment = WD_ALIGN_PARAGRAPH.CENTER
    info.paragraph_format.space_after = Pt(10)
    r = info.add_run(
        f"记录创建：{data.get('created', '—')}    共 {len(entries)} 条修复记录    "
        f"时间范围：{first_date} ~ {last_date}"
    )
    set_run_font(r, size=9, color="666666")

    headers = ["编号", "日期", "模块 / 页面", "BUG 描述", "原因分析", "修复方案", "涉及文件", "验证结果"]
    widths = [Cm(1.1), Cm(2.0), Cm(2.5), Cm(5.0), Cm(4.4), Cm(5.2), Cm(3.6), Cm(2.4)]

    table = doc.add_table(rows=1, cols=len(headers))
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    set_table_borders(table)

    hdr = table.rows[0]
    set_repeat_header(hdr)
    for i, (h, w) in enumerate(zip(headers, widths)):
        cell = hdr.cells[i]
        cell.width = w
        shade_cell(cell, HEADER_FILL)
        set_cell_margins(cell)
        p = cell.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        r = p.add_run(h)
        set_run_font(r, name=FONT_CN, size=9.5, bold=True, color="FFFFFF")

    if entries:
        for idx, e in enumerate(entries, 1):
            row = table.add_row()
            values = [
                f"{idx:02d}",
                e.get("date", ""),
                e.get("module", ""),
                e.get("symptom", ""),
                e.get("cause", ""),
                e.get("fix", ""),
                e.get("files", ""),
                e.get("verify", ""),
            ]
            for i, (val, w) in enumerate(zip(values, widths)):
                cell = row.cells[i]
                cell.width = w
                set_cell_margins(cell)
                if idx % 2 == 0:
                    shade_cell(cell, STRIPE_FILL)
                p = cell.paragraphs[0]
                p.alignment = WD_ALIGN_PARAGRAPH.CENTER if i in (0, 1, 7) else WD_ALIGN_PARAGRAPH.LEFT
                p.paragraph_format.line_spacing = 1.15
                r = p.add_run(str(val))
                set_run_font(r, size=9)
    else:
        row = table.add_row()
        merged = row.cells[0].merge(row.cells[-1])
        set_cell_margins(merged, top=180, bottom=180)
        p = merged.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        r = p.add_run("暂无记录 —— 修复 BUG 后在此自动追加")
        set_run_font(r, size=10, color="999999")

    # 结尾说明
    doc.add_paragraph()
    note = doc.add_paragraph()
    note.paragraph_format.space_before = Pt(4)
    r = note.add_run("说明：本记录随项目 BUG 修复实时更新，每条记录包含问题现象、原因分析、修复方案、涉及文件与验证结果，用于回溯问题与验收。本次修复完成后已重新执行 npm run build 生成生产构建；后续如修改源码，请先运行 npm run build 再重启网站服务，避免继续使用旧构建。")
    set_run_font(r, size=8.5, color="777777")

    add_page_number_footer(section)

    doc.save(OUT_FILE)
    return len(entries)


def load_data():
    if DATA_FILE.exists():
        return json.loads(DATA_FILE.read_text(encoding="utf-8"))
    return {"project": "你说的队 · 团队项目协作平台", "created": datetime.date.today().isoformat(), "entries": []}


def save_data(data):
    DATA_FILE.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

    parser = argparse.ArgumentParser(description="BUG 修复记录工具")
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("build", help="根据 JSON 重新生成 Word 文档")

    add = sub.add_parser("add", help="追加一条修复记录")
    add.add_argument("--date", default=datetime.date.today().isoformat())
    add.add_argument("--module", required=True)
    add.add_argument("--symptom", required=True)
    add.add_argument("--cause", required=True)
    add.add_argument("--fix", required=True)
    add.add_argument("--files", default="")
    add.add_argument("--verify", default="")

    args = parser.parse_args()
    data = load_data()

    if args.cmd == "add":
        data["entries"].append({
            "date": args.date,
            "module": args.module,
            "symptom": args.symptom,
            "cause": args.cause,
            "fix": args.fix,
            "files": args.files,
            "verify": args.verify,
        })
        save_data(data)

    count = build_doc(data)
    print(f"OK: {OUT_FILE}  (共 {count} 条记录)")


if __name__ == "__main__":
    main()
