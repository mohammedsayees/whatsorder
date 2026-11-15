from __future__ import annotations

from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_ALIGN_VERTICAL, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "sales-materials"
LOGO = ROOT / "public" / "icons" / "icon-192.png"

PINE = "0B3D2E"
EMERALD = "0FA36B"
KARAK = "E8912D"
INK = "1A2420"
MUTED = "58635E"
PALE = "EAF6F0"
CREAM = "FFF8EE"
LINE = "DDE8E1"
WHITE = "FFFFFF"
RED = "9B1C1C"


def rgb(hex_color: str) -> RGBColor:
    return RGBColor.from_string(hex_color)


def set_cell_shading(cell, fill: str) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = tc_pr.find(qn("w:shd"))
    if shd is None:
        shd = OxmlElement("w:shd")
        tc_pr.append(shd)
    shd.set(qn("w:fill"), fill)
    shd.set(qn("w:val"), "clear")


def set_cell_margins(cell, top=80, start=120, bottom=80, end=120) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    tc_mar = tc_pr.first_child_found_in("w:tcMar")
    if tc_mar is None:
        tc_mar = OxmlElement("w:tcMar")
        tc_pr.append(tc_mar)
    for tag, value in (("top", top), ("start", start), ("bottom", bottom), ("end", end)):
        node = tc_mar.find(qn(f"w:{tag}"))
        if node is None:
            node = OxmlElement(f"w:{tag}")
            tc_mar.append(node)
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")


def set_cell_border(cell, color=LINE, size=5, **edges) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    borders = tc_pr.first_child_found_in("w:tcBorders")
    if borders is None:
        borders = OxmlElement("w:tcBorders")
        tc_pr.append(borders)
    requested = edges or {"top": {}, "start": {}, "bottom": {}, "end": {}, "insideH": {}, "insideV": {}}
    for edge in requested:
        edge_tag = f"w:{edge}"
        element = borders.find(qn(edge_tag))
        if element is None:
            element = OxmlElement(edge_tag)
            borders.append(element)
        element.set(qn("w:val"), "single")
        element.set(qn("w:sz"), str(size))
        element.set(qn("w:space"), "0")
        element.set(qn("w:color"), color)


def set_table_geometry(table, widths_dxa: list[int], indent_dxa: int = 120) -> None:
    total = sum(widths_dxa)
    table.alignment = WD_TABLE_ALIGNMENT.LEFT
    table.autofit = False
    tbl_pr = table._tbl.tblPr
    tbl_w = tbl_pr.find(qn("w:tblW"))
    if tbl_w is None:
        tbl_w = OxmlElement("w:tblW")
        tbl_pr.append(tbl_w)
    tbl_w.set(qn("w:w"), str(total))
    tbl_w.set(qn("w:type"), "dxa")
    tbl_ind = tbl_pr.find(qn("w:tblInd"))
    if tbl_ind is None:
        tbl_ind = OxmlElement("w:tblInd")
        tbl_pr.append(tbl_ind)
    tbl_ind.set(qn("w:w"), str(indent_dxa))
    tbl_ind.set(qn("w:type"), "dxa")
    grid = table._tbl.tblGrid
    for child in list(grid):
        grid.remove(child)
    for width in widths_dxa:
        col = OxmlElement("w:gridCol")
        col.set(qn("w:w"), str(width))
        grid.append(col)
    for row in table.rows:
        for idx, cell in enumerate(row.cells):
            width = widths_dxa[idx]
            tc_pr = cell._tc.get_or_add_tcPr()
            tc_w = tc_pr.find(qn("w:tcW"))
            if tc_w is None:
                tc_w = OxmlElement("w:tcW")
                tc_pr.append(tc_w)
            tc_w.set(qn("w:w"), str(width))
            tc_w.set(qn("w:type"), "dxa")
            cell.width = Inches(width / 1440)
            set_cell_margins(cell)


def set_repeat_table_header(row) -> None:
    tr_pr = row._tr.get_or_add_trPr()
    tbl_header = OxmlElement("w:tblHeader")
    tbl_header.set(qn("w:val"), "true")
    tr_pr.append(tbl_header)


def set_row_cant_split(row) -> None:
    tr_pr = row._tr.get_or_add_trPr()
    cant_split = tr_pr.find(qn("w:cantSplit"))
    if cant_split is None:
        cant_split = OxmlElement("w:cantSplit")
        tr_pr.append(cant_split)


def patch_list_numbering(doc: Document) -> None:
    """Apply the compact-reference list geometry to every level-zero definition."""
    numbering = doc.part.numbering_part.element
    for abstract in numbering.findall(qn("w:abstractNum")):
        lvl = abstract.find(qn("w:lvl"))
        if lvl is None or lvl.get(qn("w:ilvl"), "0") != "0":
            continue
        suff = lvl.find(qn("w:suff"))
        if suff is None:
            suff = OxmlElement("w:suff")
            lvl.append(suff)
        suff.set(qn("w:val"), "tab")
        p_pr = lvl.find(qn("w:pPr"))
        if p_pr is None:
            p_pr = OxmlElement("w:pPr")
            lvl.append(p_pr)
        tabs = p_pr.find(qn("w:tabs"))
        if tabs is None:
            tabs = OxmlElement("w:tabs")
            p_pr.append(tabs)
        for old_tab in list(tabs):
            tabs.remove(old_tab)
        tab = OxmlElement("w:tab")
        tab.set(qn("w:val"), "num")
        tab.set(qn("w:pos"), "540")
        tabs.append(tab)
        ind = p_pr.find(qn("w:ind"))
        if ind is None:
            ind = OxmlElement("w:ind")
            p_pr.append(ind)
        ind.set(qn("w:left"), "540")
        ind.set(qn("w:hanging"), "270")


def set_run_font(run, *, size=None, bold=None, color=INK, italic=None, font="Calibri") -> None:
    run.font.name = font
    run._element.get_or_add_rPr().get_or_add_rFonts().set(qn("w:ascii"), font)
    run._element.get_or_add_rPr().get_or_add_rFonts().set(qn("w:hAnsi"), font)
    if size is not None:
        run.font.size = Pt(size)
    if bold is not None:
        run.bold = bold
    if italic is not None:
        run.italic = italic
    run.font.color.rgb = rgb(color)


def set_picture_alt(inline_shape, *, title: str, description: str) -> None:
    doc_pr = inline_shape._inline.docPr
    doc_pr.set("title", title)
    doc_pr.set("descr", description)


def configure_styles(doc: Document, *, compact=False) -> None:
    sec = doc.sections[0]
    sec.page_width = Inches(8.5)
    sec.page_height = Inches(11)
    sec.top_margin = Inches(1)
    sec.right_margin = Inches(1)
    sec.bottom_margin = Inches(1)
    sec.left_margin = Inches(1)
    sec.header_distance = Inches(0.492)
    sec.footer_distance = Inches(0.492)

    normal = doc.styles["Normal"]
    normal.font.name = "Calibri"
    normal._element.rPr.rFonts.set(qn("w:ascii"), "Calibri")
    normal._element.rPr.rFonts.set(qn("w:hAnsi"), "Calibri")
    normal.font.size = Pt(11)
    normal.font.color.rgb = rgb(INK)
    normal.paragraph_format.space_before = Pt(0)
    normal.paragraph_format.space_after = Pt(6)
    normal.paragraph_format.line_spacing = 1.25

    heading_tokens = {
        "Heading 1": (16, 18, 10, PINE),
        "Heading 2": (13, 14, 7, PINE),
        "Heading 3": (12, 10, 5, EMERALD),
    }
    for name, (size, before, after, color) in heading_tokens.items():
        style = doc.styles[name]
        style.font.name = "Calibri"
        style._element.rPr.rFonts.set(qn("w:ascii"), "Calibri")
        style._element.rPr.rFonts.set(qn("w:hAnsi"), "Calibri")
        style.font.size = Pt(size)
        style.font.bold = True
        style.font.color.rgb = rgb(color)
        style.paragraph_format.space_before = Pt(before)
        style.paragraph_format.space_after = Pt(after)
        style.paragraph_format.keep_with_next = True

    for name in ("List Bullet", "List Number"):
        style = doc.styles[name]
        style.font.name = "Calibri"
        style._element.rPr.rFonts.set(qn("w:ascii"), "Calibri")
        style._element.rPr.rFonts.set(qn("w:hAnsi"), "Calibri")
        style.font.size = Pt(11)
        style.paragraph_format.left_indent = Inches(0.375)
        style.paragraph_format.first_line_indent = Inches(-0.188)
        style.paragraph_format.space_after = Pt(4)
        style.paragraph_format.line_spacing = 1.25

    for name in ("Caption",):
        style = doc.styles[name]
        style.font.name = "Calibri"
        style.font.size = Pt(9)
        style.font.italic = True
        style.font.color.rgb = rgb(MUTED)


def add_hyperlink(paragraph, text: str, url: str, color=EMERALD, bold=False) -> None:
    part = paragraph.part
    rel_id = part.relate_to(url, "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink", is_external=True)
    hyperlink = OxmlElement("w:hyperlink")
    hyperlink.set(qn("r:id"), rel_id)
    run = OxmlElement("w:r")
    r_pr = OxmlElement("w:rPr")
    r_fonts = OxmlElement("w:rFonts")
    r_fonts.set(qn("w:ascii"), "Calibri")
    r_fonts.set(qn("w:hAnsi"), "Calibri")
    r_pr.append(r_fonts)
    color_el = OxmlElement("w:color")
    color_el.set(qn("w:val"), color)
    r_pr.append(color_el)
    if bold:
        r_pr.append(OxmlElement("w:b"))
    underline = OxmlElement("w:u")
    underline.set(qn("w:val"), "single")
    r_pr.append(underline)
    run.append(r_pr)
    text_el = OxmlElement("w:t")
    text_el.text = text
    run.append(text_el)
    hyperlink.append(run)
    paragraph._p.append(hyperlink)


def add_page_number(paragraph) -> None:
    paragraph.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    run = paragraph.add_run("Page ")
    set_run_font(run, size=9, color=MUTED)
    fld_char1 = OxmlElement("w:fldChar")
    fld_char1.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = "PAGE"
    fld_char2 = OxmlElement("w:fldChar")
    fld_char2.set(qn("w:fldCharType"), "end")
    run._r.extend([fld_char1, instr, fld_char2])


def set_running_furniture(doc: Document, label: str) -> None:
    for section in doc.sections:
        header = section.header
        hp = header.paragraphs[0]
        hp.alignment = WD_ALIGN_PARAGRAPH.LEFT
        r = hp.add_run(label)
        set_run_font(r, size=8.5, bold=True, color=PINE)
        footer = section.footer
        fp = footer.paragraphs[0]
        add_page_number(fp)


def add_title_block(doc, kicker: str, title: str, subtitle: str, internal=False) -> None:
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(16)
    p.paragraph_format.space_after = Pt(16)
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    logo = p.add_run().add_picture(str(LOGO), width=Inches(0.78))
    set_picture_alt(logo, title="WhatsOrder logo", description="WhatsOrder receipt and chat logo")

    kp = doc.add_paragraph()
    kp.paragraph_format.space_after = Pt(6)
    kr = kp.add_run(kicker.upper())
    set_run_font(kr, size=9, bold=True, color=KARAK)

    tp = doc.add_paragraph()
    tp.paragraph_format.space_after = Pt(8)
    tr = tp.add_run(title)
    set_run_font(tr, size=30, bold=True, color=PINE)

    sp = doc.add_paragraph()
    sp.paragraph_format.space_after = Pt(18)
    sr = sp.add_run(subtitle)
    set_run_font(sr, size=14, color=MUTED)

    meta = doc.add_table(rows=2, cols=2)
    set_table_geometry(meta, [4680, 4680], indent_dxa=120)
    values = [
        ("Audience", "Sales staff and founders" if internal else "Independent restaurant and cafe owners"),
        ("Market", "UAE"),
        ("Use", "Training, discovery, demos and follow-up" if internal else "Owner leave-behind"),
        ("Version", "July 2026"),
    ]
    for cell, (label, value) in zip([c for row in meta.rows for c in row.cells], values):
        set_cell_shading(cell, PALE)
        set_cell_border(cell, color=LINE)
        p = cell.paragraphs[0]
        p.paragraph_format.space_after = Pt(0)
        lr = p.add_run(f"{label}: ")
        set_run_font(lr, size=9, bold=True, color=PINE)
        vr = p.add_run(value)
        set_run_font(vr, size=9, color=INK)


def add_para(doc, text: str, *, bold_lead: str | None = None, italic=False, after=6, keep=False):
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(after)
    p.paragraph_format.keep_together = keep
    if bold_lead and text.startswith(bold_lead):
        lead = p.add_run(bold_lead)
        set_run_font(lead, bold=True)
        rest = p.add_run(text[len(bold_lead):])
        set_run_font(rest, italic=italic)
    else:
        r = p.add_run(text)
        set_run_font(r, italic=italic)
    return p


def add_bullets(doc, items: list[str], *, numbered=False, keep=False):
    style = "List Number" if numbered else "List Bullet"
    for item in items:
        p = doc.add_paragraph(style=style)
        p.paragraph_format.keep_together = keep
        r = p.add_run(item)
        set_run_font(r)


def add_callout(doc, label: str, text: str, *, fill=PALE, accent=EMERALD) -> None:
    table = doc.add_table(rows=1, cols=1)
    set_row_cant_split(table.rows[0])
    set_table_geometry(table, [9360], indent_dxa=120)
    cell = table.cell(0, 0)
    set_cell_shading(cell, fill)
    set_cell_border(cell, color=accent, size=9)
    p = cell.paragraphs[0]
    p.paragraph_format.space_after = Pt(0)
    lr = p.add_run(f"{label.upper()}  ")
    set_run_font(lr, size=9, bold=True, color=accent)
    tr = p.add_run(text)
    set_run_font(tr, size=10.5, bold=True if len(text) < 145 else False, color=INK)
    spacer = doc.add_paragraph()
    spacer.paragraph_format.space_after = Pt(2)


def add_script(doc, title: str, text: str, note: str | None = None) -> None:
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(7)
    p.paragraph_format.space_after = Pt(3)
    p.paragraph_format.keep_with_next = True
    r = p.add_run(title)
    set_run_font(r, size=11, bold=True, color=PINE)
    table = doc.add_table(rows=1, cols=1)
    set_row_cant_split(table.rows[0])
    set_table_geometry(table, [9360], indent_dxa=120)
    cell = table.cell(0, 0)
    set_cell_shading(cell, CREAM)
    set_cell_border(cell, color=KARAK, size=7)
    cp = cell.paragraphs[0]
    cp.paragraph_format.space_after = Pt(0 if not note else 4)
    cr = cp.add_run(text)
    set_run_font(cr, size=10.5, color=INK)
    if note:
        np = cell.add_paragraph()
        np.paragraph_format.space_after = Pt(0)
        nr = np.add_run(note)
        set_run_font(nr, size=9, italic=True, color=MUTED)


def add_section_break(doc, title: str, subtitle: str) -> None:
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(28)
    p.paragraph_format.space_after = Pt(8)
    p.paragraph_format.keep_with_next = True
    r = p.add_run(title)
    set_run_font(r, size=26, bold=True, color=PINE)
    sp = doc.add_paragraph()
    sp.paragraph_format.space_after = Pt(18)
    sp.paragraph_format.keep_with_next = True
    sr = sp.add_run(subtitle)
    set_run_font(sr, size=13, color=MUTED)
    rule = doc.add_paragraph()
    rule.paragraph_format.space_after = Pt(18)
    rule.paragraph_format.keep_with_next = True
    p_pr = rule._p.get_or_add_pPr()
    p_bdr = OxmlElement("w:pBdr")
    bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"), "single")
    bottom.set(qn("w:sz"), "18")
    bottom.set(qn("w:space"), "1")
    bottom.set(qn("w:color"), EMERALD)
    p_bdr.append(bottom)
    p_pr.append(p_bdr)


def build_playbook() -> Path:
    doc = Document()
    configure_styles(doc, compact=True)
    set_running_furniture(doc, "WhatsOrder | Sales Playbook | Internal")
    add_title_block(
        doc,
        "Staff Enablement Pack",
        "WhatsOrder Sales Playbook",
        "A practical field guide for converting independent restaurant and cafe owners.",
        internal=True,
    )
    add_callout(
        doc,
        "North star",
        "Do not sell a long feature list. Help the owner see a simpler direct-ordering operation: clearer WhatsApp orders, customer relationships they control, and day-to-day visibility without marketplace commission.",
    )
    add_para(doc, "Use this playbook before outreach, beside you during calls, and after demos when planning follow-up. Adapt the words to sound natural; keep the product claims and qualification rules unchanged.")

    doc.add_page_break()
    doc.add_heading("1. The message everyone must know", level=1)
    add_callout(doc, "One-line positioning", "WhatsOrder is WhatsApp-first direct ordering and lightweight restaurant operations for UAE cafeterias, cafes and small restaurants.")
    doc.add_heading("The simple promise", level=2)
    add_bullets(doc, [
        "Customers browse a menu link or scan a QR code; no customer app or account is required.",
        "Their items, quantities, fulfilment details, notes and payment preference arrive as one structured WhatsApp message.",
        "The same order is available in a live dashboard for tracking, customer history and reporting.",
        "The restaurant pays a flat launch price instead of giving WhatsOrder a percentage of each sale.",
        "WhatsOrder runs on the phone or tablet the restaurant already has; no special terminal is required.",
    ])
    doc.add_heading("The emotional outcome", level=2)
    add_para(doc, "The owner feels in control: fewer messy chats, fewer repeated questions, a more professional ordering experience, and a direct relationship with regular customers.")
    doc.add_heading("The 30-second pitch", level=2)
    add_script(doc, "Use when an owner asks, “What is WhatsOrder?”", "WhatsOrder turns the WhatsApp orders you already receive into a simple ordering system. Customers open your menu link or scan a QR, choose their items and send one clear order to your WhatsApp. You also get a live order board, customer history, sales insights, menu management and shift tools. There is no customer app and no commission on your sales.")
    doc.add_heading("The 90-second pitch", level=2)
    add_script(doc, "Use after the owner shows interest", "Most restaurants already have customers asking for a menu and ordering on WhatsApp. The problem is that the order arrives across many messages: items here, an address later, then the payment choice. WhatsOrder gives each restaurant its own mobile menu and QR code. The customer checks out in the browser and WhatsApp opens with one structured message. At the counter, the team sees the order in a dashboard, can move it through the workflow, print it for the kitchen, and keep customer and sales history. The owner can also manage the menu, review daily insights, track loyalty and reconcile shifts and cash. It works alongside WhatsApp, uses the devices you already have, and starts at the current founding offer shown on our website.")

    doc.add_heading("What not to say", level=2)
    add_bullets(doc, [
        "Do not say WhatsOrder replaces a full enterprise POS, accounting, inventory, tax invoicing or delivery fleet system.",
        "Do not promise online payment processing, automatic dispatch, silent printing, multi-branch management or bulk WhatsApp campaigns today.",
        "Do not guarantee revenue, savings, delivery speed or a specific conversion lift.",
        "Do not imply the restaurant can market to customers without consent. Customer data is tenant-specific and consent must be respected.",
        "Do not quote marketplace commission as a universal fact. Ask the owner for their real rate, or clearly label any example as illustrative.",
    ])

    add_section_break(doc, "2. Who to sell to", "Fast qualification protects everyone’s time and creates better pilot customers.")
    doc.add_heading("Best-fit customer", level=1)
    add_bullets(doc, [
        "An independent cafeteria, cafe, bakery, juice shop, cloud kitchen or small restaurant in the UAE.",
        "Already receives direct orders, menu requests or customer questions through WhatsApp.",
        "Has regular customers and wants more repeat direct orders.",
        "Owner or manager is involved in daily operations and can make a decision quickly.",
        "Uses a phone, tablet or laptop at the counter and can keep the order dashboard open.",
        "Wants a simple system, not a long IT project.",
    ])
    doc.add_heading("Strong buying signals", level=2)
    add_bullets(doc, [
        "“Customers keep asking me to send the menu.”",
        "“Orders come in many messages and staff miss details.”",
        "“Marketplace commission is too high.”",
        "“I do not know which customers are regulars.”",
        "“My menu changes often and old PDFs keep circulating.”",
        "“Cash at the end of a shift is hard to reconcile.”",
    ])
    doc.add_heading("Poor fit or future fit", level=2)
    add_bullets(doc, [
        "The owner requires integrated card payments before considering any system.",
        "The operation needs inventory depletion, recipe costing, payroll, accounting or VAT invoices in one product.",
        "The business requires a managed driver fleet, route optimization or live driver tracking.",
        "A large chain needs centralized multi-branch controls, franchise reporting or complex procurement approval.",
        "The owner wants WhatsOrder to generate demand like a marketplace. WhatsOrder improves their direct channel; it does not supply marketplace traffic.",
    ])
    add_callout(doc, "Qualification rule", "If WhatsOrder cannot solve one urgent problem in the owner’s current workflow, do not force the sale. Record the need and keep the relationship for a future product release.", fill=CREAM, accent=KARAK)

    doc.add_heading("Five-minute qualification scorecard", level=2)
    table = doc.add_table(rows=1, cols=3)
    set_table_geometry(table, [4860, 1260, 3240], indent_dxa=120)
    headers = ["Question", "Score", "What good sounds like"]
    for idx, text in enumerate(headers):
        cell = table.rows[0].cells[idx]
        set_cell_shading(cell, PINE)
        set_cell_border(cell, color=PINE)
        p = cell.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER if idx == 1 else WD_ALIGN_PARAGRAPH.LEFT
        r = p.add_run(text)
        set_run_font(r, size=9, bold=True, color=WHITE)
    set_repeat_table_header(table.rows[0])
    rows = [
        ("Do you already receive WhatsApp orders or menu requests?", "0-2", "Daily or several times a week"),
        ("Are order mistakes, missing details or repeated questions a problem?", "0-2", "Pain is frequent and specific"),
        ("Do you want to grow repeat direct orders?", "0-2", "Owner values regular customers"),
        ("Can a phone/tablet stay open at the counter?", "0-2", "Yes, during service"),
        ("Can the decision-maker join a 15-minute demo?", "0-2", "Owner/manager can attend"),
    ]
    for q, score, good in rows:
        cells = table.add_row().cells
        for idx, text in enumerate((q, score, good)):
            set_cell_border(cells[idx], color=LINE)
            cells[idx].vertical_alignment = WD_ALIGN_VERTICAL.CENTER
            p = cells[idx].paragraphs[0]
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER if idx == 1 else WD_ALIGN_PARAGRAPH.LEFT
            p.paragraph_format.space_after = Pt(0)
            r = p.add_run(text)
            set_run_font(r, size=9.5, bold=(idx == 1), color=PINE if idx == 1 else INK)
    add_para(doc, "8-10: prioritize now. 5-7: nurture and demonstrate the relevant pain. 0-4: disqualify politely or revisit when the product fit changes.", italic=True, after=0)

    add_section_break(doc, "3. Run the conversation", "The best call feels like an operational consultation, not a software presentation.")
    doc.add_heading("The discovery framework", level=1)
    add_callout(doc, "Ratio", "Listen for roughly 70% of the conversation. The owner should describe the current workflow, pain and desired result in their own words.")
    questions = [
        "How do customers order from you today: phone, WhatsApp, marketplace, walk-in or a mix?",
        "When someone asks for your menu on WhatsApp, what does your staff do next?",
        "What information is most often missing from an order?",
        "How does the kitchen know a new order has arrived, and how do you track its status?",
        "How often do mistakes, duplicate messages or address questions happen in a busy shift?",
        "Roughly how many direct WhatsApp orders or menu enquiries do you receive in a normal week?",
        "What do you currently know about repeat customers and what they normally buy?",
        "How do you update prices, unavailable items and offers today?",
        "How do you close a shift and check cash or supplier payouts?",
        "If this workflow improved, which result matters most: fewer mistakes, faster service, more direct orders, customer retention or better visibility?",
        "Who besides you would use the system or approve the decision?",
        "What would need to be true for you to try it with real customers?",
    ]
    add_bullets(doc, questions, numbered=True)
    doc.add_heading("Turn answers into a business case", level=2)
    add_script(doc, "Summarize before showing the product", "Let me check that I understood. You already receive direct orders on WhatsApp, but your team spends time sending the menu, collecting missing details and copying the order for the kitchen. You also want a clearer record of regular customers. If we can show one flow that makes those orders structured and keeps the customer history in one place, would that be worth testing?")
    add_para(doc, "Replace the pain points in the script with the owner’s exact words. When they confirm the summary, you have permission to demonstrate only what matters.")

    doc.add_heading("Value bridges", level=2)
    bridges = [
        ("Loose chat and missing details", "One structured checkout and WhatsApp order"),
        ("Sending the same menu repeatedly", "One shareable live menu link and QR code"),
        ("Unknown regular customers", "Tenant-specific customer history, segments and loyalty"),
        ("Old prices and unavailable items", "Owner-controlled menu updates and availability"),
        ("No view of what is happening", "Live order board and sales insights"),
        ("Manual cash notes", "Shift, cash and vendor payout reconciliation"),
    ]
    for pain, value in bridges:
        add_para(doc, f"{pain} -> {value}", bold_lead=f"{pain} -> ", after=4)

    add_section_break(doc, "4. Deliver a 12-minute demo", "Show the owner’s future workflow from customer tap to restaurant action.")
    doc.add_heading("Before the demo", level=1)
    add_bullets(doc, [
        "Confirm the restaurant type, main order problem and decision-maker.",
        "Whenever possible, use the two-minute demo builder to turn a photo of their menu into a personalized trial.",
        "Open the customer menu and staff dashboard before the call; test internet, audio and screen sharing.",
        "Prepare one realistic order containing an item, quantity, fulfilment detail, note and payment preference.",
        "Know the latest price and pilot terms. The website currently shows a founding offer starting at AED 2/day (about AED 60/month) with free setup; confirm it before quoting.",
    ])
    doc.add_heading("Demo flow and narration", level=2)
    steps = [
        ("0:00-1:00 | Reconfirm the problem", "You said the team loses time collecting missing details. I’ll show you the exact customer-to-counter flow, then we can decide if a live trial makes sense."),
        ("1:00-3:00 | Customer menu", "This is your restaurant link. Customers can open it from WhatsApp, Instagram or a QR code. They browse on their phone; no app or account is required."),
        ("3:00-5:00 | Build an order", "Choose items, show photos/categories, select delivery, pickup, dine-in or schedule where configured, and add notes. Keep the cart realistic."),
        ("5:00-6:30 | WhatsApp handoff", "At checkout, WhatsApp opens with one clean order. Point out items, quantities, address/location details, notes and payment preference. Say that the restaurant still confirms the order in WhatsApp."),
        ("6:30-8:30 | Live order board", "Show the saved order, status workflow, alerting and kitchen/receipt print actions. Connect each screen to the owner’s current process."),
        ("8:30-10:00 | Owner controls", "Show menu editing, availability and the customer record. Add insights, loyalty, feedback, shifts or cash only if discovery made them relevant."),
        ("10:00-11:00 | Confirm value", "Ask: Which part would save your team the most time or reduce the most mistakes? Let the owner sell the value back to you."),
        ("11:00-12:00 | Close", "Agree on one next step with a date: build their trial menu, invite the decision-maker, or schedule staff onboarding."),
    ]
    for title, text in steps:
        add_script(doc, title, text)

    doc.add_heading("Demo rules", level=2)
    add_bullets(doc, [
        "Never begin in the admin dashboard. Start where the customer starts.",
        "Do not show every feature. Demonstrate the three capabilities linked to discovery.",
        "Use the restaurant’s menu or a similar local menu whenever possible.",
        "Pause after each outcome and ask, “How do you handle this today?”",
        "If something fails, stay calm: describe the intended flow, note the issue and schedule a clean follow-up. Do not improvise a false promise.",
    ])

    add_section_break(doc, "5. Handle objections", "Acknowledge the concern, diagnose what sits behind it, answer briefly, then ask for a next step.")
    objection_blocks = [
        ("“We already use WhatsApp.”", "That is exactly why WhatsOrder fits. It does not replace WhatsApp. It gives customers a structured menu and checkout before the order reaches the WhatsApp number they already know. How often does your team currently ask follow-up questions for missing details?"),
        ("“My customers will not download another app.”", "They do not need to. They open a link or scan a QR code in the browser and then send the order through WhatsApp."),
        ("“I already use a marketplace.”", "Marketplaces can still be useful for discovery. WhatsOrder is for growing your direct channel, keeping the customer relationship and avoiding commission on orders you bring yourself. What percentage of your customers already contact you directly?"),
        ("“I already have a POS.”", "WhatsOrder can be positioned as the WhatsApp-first direct-ordering layer and lightweight operating tool. We should check your exact workflow and whether a second system creates value or duplication. Which part of WhatsApp ordering is your current POS not solving?"),
        ("“It is too expensive.”", "Let’s compare it with the cost of the current problem. The website’s founding offer is roughly AED 60 per month, subject to current terms. How much staff time or how many mistaken orders would cover that?"),
        ("“Will it bring me new customers?”", "WhatsOrder is not a marketplace and does not promise new demand. It helps convert and retain customers you already reach through WhatsApp, social media, QR codes and your own marketing."),
        ("“I need online payments.”", "Online payment processing is not part of the current offer. If it is essential before you can trial, we should not overstate the fit. If cash/card-on-delivery or in-store payment works for your current direct orders, we can still test the rest of the workflow."),
        ("“What if the internet goes down?”", "The menu and dashboard require internet access, just as WhatsApp does. Staff should keep the existing phone fallback for outages. We can include that fallback in onboarding."),
        ("“Who owns the customer data?”", "Each restaurant’s customer information is separated by restaurant. It is used for that restaurant’s ordering and consent-aware relationship; it is not shared across tenants. Marketing outreach must follow the customer’s consent."),
        ("“I need to think about it.”", "Of course. Which part needs more confidence: staff adoption, customer adoption, price, or a missing feature? Let’s resolve that one question and agree when to speak again."),
        ("“Send me information.”", "I will. So I send only what is useful: are you more interested in clearer WhatsApp orders, reducing commission on direct sales, or managing repeat customers?"),
    ]
    for title, answer in objection_blocks:
        add_script(doc, title, answer)

    add_section_break(doc, "6. Close and follow up", "Every conversation ends with one agreed action, owner and date.")
    doc.add_heading("Three low-friction closes", level=1)
    add_script(doc, "Trial close", "The fastest way to judge this is with your own menu. Send me a clear photo of it today and I’ll prepare the demo flow. Can we review it together tomorrow at 3 PM?")
    add_script(doc, "Decision-maker close", "This looks operationally useful, but we should include the person who approves it. Can we book a 15-minute session with them while the workflow is fresh?")
    add_script(doc, "Pilot close", "You identified clearer orders and customer history as the priorities. If we set up the menu and train the counter team, are you comfortable testing it with a small group of regular customers this week?")

    doc.add_heading("Follow-up cadence", level=2)
    cadence = [
        ("Immediately", "Send a recap in the owner’s words, the agreed next step and date."),
        ("Day 1", "Share the personalized menu/demo or answer the outstanding fit question."),
        ("Day 3", "Send one relevant proof point or a 30-second screen recording; ask one simple question."),
        ("Day 7", "Offer a final short working session or menu build. Do not send a generic ‘just checking in’."),
        ("Day 14", "Close the loop politely and ask permission to revisit when the timing or missing feature changes."),
    ]
    for when, action in cadence:
        add_para(doc, f"{when}: {action}", bold_lead=f"{when}: ", after=4)

    doc.add_heading("Copy-and-paste WhatsApp messages", level=2)
    add_script(doc, "Cold opener", "Hi [Name], I’m [Rep] from WhatsOrder in the UAE. We help cafes and restaurants turn WhatsApp enquiries into clear menu orders without asking customers to download an app. I noticed [specific observation]. Do you currently take direct orders on WhatsApp?")
    add_script(doc, "Referral opener", "Hi [Name], [Referrer] suggested I contact you. WhatsOrder gives restaurants a menu link and QR code that sends one structured order to their existing WhatsApp, with a simple order dashboard and no sales commission. Would a 10-minute look at your current ordering flow be useful?")
    add_script(doc, "After discovery", "Thanks for your time today. You mentioned [pain 1] and [pain 2]. I’ll show you how WhatsOrder handles those using [restaurant]’s menu. Our next step is [action] on [day/time]. Here is the live example in the meantime: https://whatsorder-taupe.vercel.app/r/chaixpress")
    add_script(doc, "After demo", "Thanks, [Name]. The strongest fit we saw was [owner’s stated value]. To test it properly, the next step is [menu photo / staff session / pilot start] by [date]. Please reply YES and I’ll prepare it.")
    add_script(doc, "No-response follow-up", "Hi [Name], one useful question before I close the loop: if your WhatsApp orders arrived with items, quantities, address, notes and payment choice in one message, would that remove enough work to test a menu link for one week?")
    add_script(doc, "Polite close", "I’ll close this for now so I don’t keep messaging you. If direct WhatsApp ordering becomes a priority, send me ‘MENU’ and I’ll build a quick demo from a photo of yours. Wishing [restaurant] a strong week.")

    doc.add_heading("Email follow-up", level=2)
    add_script(doc, "Subject: A cleaner WhatsApp order flow for [Restaurant]", "Hi [Name],\n\nThank you for explaining how [Restaurant] currently handles direct orders. The two issues you highlighted were [pain 1] and [pain 2].\n\nWhatsOrder would give customers one mobile menu link or QR code, then send the complete order to your existing WhatsApp while saving it to the restaurant dashboard. No customer download is required, and WhatsOrder does not take a percentage of sales.\n\nAgreed next step: [action] on [date/time].\n\nLive restaurant example: https://whatsorder-taupe.vercel.app/r/chaixpress\nBuild a free menu demo: https://whatsorder-taupe.vercel.app/try\n\nRegards,\n[Rep]\nWhatsOrder | +971 55 115 0068")

    add_section_break(doc, "7. Manage the pipeline", "Good follow-up starts with disciplined notes, clear stages and honest forecasting.")
    doc.add_heading("Required CRM fields", level=1)
    add_bullets(doc, [
        "Restaurant name, location, cuisine and number of outlets",
        "Owner/decision-maker, role, preferred language and contact details",
        "Current channels: WhatsApp, calls, marketplace, dine-in, website",
        "Approximate direct-order volume and owner-provided marketplace commission rate, if any",
        "Top three pains in the owner’s words",
        "Required feature, desired feature and disqualifying feature",
        "Decision process, users, target start date and next action",
        "Marketing consent status and source for any customer-facing activity discussed",
        "Lost reason or nurture reason if not proceeding",
    ])
    doc.add_heading("Pipeline stages", level=2)
    stages = [
        ("1. Target", "Matches the best-fit profile; no conversation yet."),
        ("2. Connected", "Two-way contact established; WhatsApp ordering confirmed."),
        ("3. Qualified", "Pain, fit, decision-maker and realistic timing confirmed."),
        ("4. Demo scheduled", "Calendar date and attendee names agreed."),
        ("5. Trial/menu built", "Owner can test a personalized ordering flow."),
        ("6. Pilot agreed", "Scope, staff owner, start date and success checks agreed."),
        ("7. Live", "Restaurant is accepting real orders and has completed onboarding."),
        ("8. Nurture/lost", "Reason and date to revisit recorded."),
    ]
    for stage, definition in stages:
        add_para(doc, f"{stage}: {definition}", bold_lead=f"{stage}: ", after=4)
    add_callout(doc, "Forecast rule", "A friendly conversation is not a qualified opportunity. Do not forecast a sale without a clear problem, decision-maker, next action and date.", fill=CREAM, accent=KARAK)

    doc.add_heading("Pilot success checks", level=2)
    add_bullets(doc, [
        "The menu is accurate and usable on the owner’s phone.",
        "At least one staff member can receive, find and update a test order.",
        "The restaurant knows its WhatsApp confirmation and internet-outage fallback.",
        "The owner can edit availability or request support.",
        "A simple baseline is recorded: direct orders, missing-detail questions, order errors and owner confidence before the pilot.",
        "A review date is booked to compare the experience and decide whether to continue.",
    ])

    add_section_break(doc, "8. Train and certify staff", "Repetition turns the playbook into a natural conversation.")
    doc.add_heading("Five-session onboarding plan", level=1)
    sessions = [
        ("Session 1 | Product truth", "Learn the positioning, current capabilities, exclusions and one-line pitch. Pass mark: explain WhatsOrder in under 30 seconds without unsupported claims."),
        ("Session 2 | Discovery", "Role-play a cafe owner with messy WhatsApp orders. Pass mark: ask at least seven useful questions and summarize the pain accurately."),
        ("Session 3 | Demo", "Deliver the 12-minute customer-to-counter flow. Pass mark: start with the customer, show only relevant features and recover calmly from one staged interruption."),
        ("Session 4 | Objections and close", "Handle five objections, then ask for a dated next step. Pass mark: no arguing, discounting or vague ‘follow-up soon’."),
        ("Session 5 | Live certification", "Run a complete mock call while a manager scores the checklist below. Pass mark: 80% overall and zero critical claim violations."),
    ]
    for title, desc in sessions:
        add_para(doc, f"{title}: {desc}", bold_lead=f"{title}: ", after=6)

    doc.add_heading("Role-play scorecard", level=2)
    score_table = doc.add_table(rows=1, cols=3)
    set_table_geometry(score_table, [5040, 1440, 2880], indent_dxa=120)
    for idx, text in enumerate(("Skill", "Points", "Pass standard")):
        cell = score_table.rows[0].cells[idx]
        set_cell_shading(cell, PINE)
        set_cell_border(cell, color=PINE)
        p = cell.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER if idx == 1 else WD_ALIGN_PARAGRAPH.LEFT
        r = p.add_run(text)
        set_run_font(r, size=9, bold=True, color=WHITE)
    set_repeat_table_header(score_table.rows[0])
    score_rows = [
        ("Opening and relevance", "10", "Specific, respectful, permission-based"),
        ("Discovery and listening", "25", "Finds pain, impact, fit and decision process"),
        ("Value summary", "10", "Uses the owner’s own words"),
        ("Demo quality", "25", "Customer-first, concise, operationally relevant"),
        ("Objection handling", "15", "Acknowledges, diagnoses, answers and advances"),
        ("Close and next action", "10", "Named owner, action and date"),
        ("Accurate claims and consent", "5", "No unsupported promises or data shortcuts"),
    ]
    for skill, pts, standard in score_rows:
        cells = score_table.add_row().cells
        for idx, text in enumerate((skill, pts, standard)):
            set_cell_border(cells[idx], color=LINE)
            p = cells[idx].paragraphs[0]
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER if idx == 1 else WD_ALIGN_PARAGRAPH.LEFT
            p.paragraph_format.space_after = Pt(0)
            r = p.add_run(text)
            set_run_font(r, size=9.5, bold=(idx == 1), color=PINE if idx == 1 else INK)
    add_para(doc, "Critical fail: claiming a currently unavailable feature, promising guaranteed results, ignoring marketing consent, or misrepresenting how order confirmation works.", bold_lead="Critical fail: ", after=0)

    doc.add_heading("Manager coaching prompts", level=2)
    add_bullets(doc, [
        "What did the owner say that proved urgency?",
        "Which question unlocked the real problem?",
        "Where did the representative speak too much?",
        "Which feature was shown without a discovery reason?",
        "Did the owner state the value in their own words?",
        "Was the next action specific, mutual and dated?",
        "Was any claim too broad or dependent on a future capability?",
    ])

    doc.add_heading("Final quick-reference checklist", level=1)
    add_bullets(doc, [
        "Research one specific fact about the restaurant.",
        "Open with a problem, not a product monologue.",
        "Confirm direct WhatsApp use and one urgent operational pain.",
        "Summarize the owner’s words before demonstrating.",
        "Show customer menu -> structured WhatsApp order -> dashboard.",
        "Show only the owner-relevant operational features.",
        "State what WhatsOrder does not replace when relevant.",
        "Confirm the current price before quoting.",
        "Ask for one dated next step.",
        "Send the recap immediately and log the opportunity.",
    ])

    doc.add_heading("Approved links and contact", level=2)
    p = doc.add_paragraph()
    p.add_run("Live Chai Xpress example: ")
    add_hyperlink(p, "whatsorder-taupe.vercel.app/r/chaixpress", "https://whatsorder-taupe.vercel.app/r/chaixpress")
    p = doc.add_paragraph()
    p.add_run("Two-minute menu demo: ")
    add_hyperlink(p, "whatsorder-taupe.vercel.app/try", "https://whatsorder-taupe.vercel.app/try")
    p = doc.add_paragraph()
    p.add_run("WhatsApp sales contact: ")
    add_hyperlink(p, "+971 55 115 0068", "https://wa.me/971551150068")
    p = doc.add_paragraph()
    p.add_run("Email: ")
    add_hyperlink(p, "whatsorder.ae@gmail.com", "mailto:whatsorder.ae@gmail.com")

    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / "WhatsOrder_Sales_Playbook.docx"
    patch_list_numbering(doc)
    doc.save(path)
    return path


def build_one_pager() -> Path:
    doc = Document()
    configure_styles(doc, compact=True)
    sec = doc.sections[0]
    sec.top_margin = Inches(0.65)
    sec.bottom_margin = Inches(0.65)
    sec.left_margin = Inches(0.75)
    sec.right_margin = Inches(0.75)
    sec.header_distance = Inches(0.3)
    sec.footer_distance = Inches(0.3)
    set_running_furniture(doc, "WhatsOrder | Built in Ajman for UAE restaurants")

    top = doc.add_table(rows=1, cols=2)
    set_table_geometry(top, [1520, 8560], indent_dxa=0)
    set_cell_border(top.cell(0, 0), color=WHITE, size=0)
    set_cell_border(top.cell(0, 1), color=WHITE, size=0)
    lp = top.cell(0, 0).paragraphs[0]
    logo = lp.add_run().add_picture(str(LOGO), width=Inches(0.67))
    set_picture_alt(logo, title="WhatsOrder logo", description="WhatsOrder receipt and chat logo")
    rp = top.cell(0, 1).paragraphs[0]
    rp.paragraph_format.space_after = Pt(0)
    r = rp.add_run("WhatsOrder")
    set_run_font(r, size=20, bold=True, color=PINE)
    rp2 = top.cell(0, 1).add_paragraph()
    rp2.paragraph_format.space_after = Pt(0)
    r = rp2.add_run("Commission-free, WhatsApp-first ordering and lightweight restaurant operations")
    set_run_font(r, size=9.5, color=MUTED)

    hp = doc.add_paragraph()
    hp.paragraph_format.space_before = Pt(8)
    hp.paragraph_format.space_after = Pt(5)
    hr = hp.add_run("WhatsApp takes the order. WhatsOrder runs everything after it.")
    set_run_font(hr, size=24, bold=True, color=PINE)
    sp = doc.add_paragraph()
    sp.paragraph_format.space_after = Pt(10)
    sr = sp.add_run("Give customers a professional menu and give your team one clear workflow - without asking anyone to download an app.")
    set_run_font(sr, size=12.5, color=MUTED)

    add_callout(doc, "The result", "Clearer direct orders. Faster repeat ordering. Customer relationships that stay with your restaurant. No commission on your sales.")

    doc.add_heading("How it works", level=2)
    flow = doc.add_table(rows=1, cols=3)
    set_table_geometry(flow, [3120, 3120, 3120], indent_dxa=120)
    flow_items = [
        ("1. Share", "Send your menu link or display the QR code."),
        ("2. Customer orders", "They browse, choose and check out on their phone."),
        ("3. Your team runs it", "One structured WhatsApp message plus a live order dashboard."),
    ]
    for idx, (title, body) in enumerate(flow_items):
        cell = flow.rows[0].cells[idx]
        set_cell_shading(cell, PALE if idx != 1 else CREAM)
        set_cell_border(cell, color=LINE)
        p = cell.paragraphs[0]
        p.paragraph_format.space_after = Pt(3)
        tr = p.add_run(title)
        set_run_font(tr, size=10, bold=True, color=PINE)
        p2 = cell.add_paragraph()
        p2.paragraph_format.space_after = Pt(0)
        br = p2.add_run(body)
        set_run_font(br, size=9, color=INK)

    doc.add_heading("Built for real restaurant work", level=2)
    features = doc.add_table(rows=3, cols=2)
    set_table_geometry(features, [4680, 4680], indent_dxa=120)
    items = [
        ("Digital menu + QR", "Photos, prices, categories and availability you can update."),
        ("Structured WhatsApp orders", "Items, quantities, fulfilment, address, notes and payment preference."),
        ("Live order board", "Track New, Preparing and Completed orders; support kitchen printing."),
        ("Customers + loyalty", "See new, repeat, VIP and inactive customers; reward regulars."),
        ("Sales + AI daily recap", "See revenue, basket value, top items and a suggested growth move."),
        ("Shifts + cash", "Track opening float, cash sales, supplier payouts and variance."),
    ]
    for cell, (title, body) in zip([c for row in features.rows for c in row.cells], items):
        set_cell_border(cell, color=LINE)
        p = cell.paragraphs[0]
        p.paragraph_format.space_after = Pt(2)
        tr = p.add_run(title)
        set_run_font(tr, size=9.5, bold=True, color=PINE)
        p2 = cell.add_paragraph()
        p2.paragraph_format.space_after = Pt(0)
        br = p2.add_run(body)
        set_run_font(br, size=8.6, color=MUTED)

    price = doc.add_table(rows=1, cols=2)
    set_table_geometry(price, [5440, 3920], indent_dxa=120)
    left, right = price.rows[0].cells
    set_cell_shading(left, PINE)
    set_cell_shading(right, KARAK)
    set_cell_border(left, color=PINE)
    set_cell_border(right, color=KARAK)
    p = left.paragraphs[0]
    p.paragraph_format.space_after = Pt(2)
    r = p.add_run("FOUNDING OFFER")
    set_run_font(r, size=8.5, bold=True, color=WHITE)
    p2 = left.add_paragraph()
    p2.paragraph_format.space_after = Pt(1)
    r = p2.add_run("Starts at AED 2/day")
    set_run_font(r, size=18, bold=True, color=WHITE)
    p3 = left.add_paragraph()
    p3.paragraph_format.space_after = Pt(0)
    r = p3.add_run("About AED 60/month. Flat fee, no sales commission. Free setup included. Confirm current terms.")
    set_run_font(r, size=8.5, color=WHITE)
    rp = right.paragraphs[0]
    rp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    rp.paragraph_format.space_after = Pt(2)
    r = rp.add_run("SEE YOUR MENU LIVE")
    set_run_font(r, size=8.5, bold=True, color=PINE)
    rp2 = right.add_paragraph()
    rp2.alignment = WD_ALIGN_PARAGRAPH.CENTER
    rp2.paragraph_format.space_after = Pt(0)
    add_hyperlink(rp2, "Build a free demo in 2 minutes", "https://whatsorder-taupe.vercel.app/try", color=PINE, bold=True)

    proof = doc.add_paragraph()
    proof.paragraph_format.space_before = Pt(8)
    proof.paragraph_format.space_after = Pt(2)
    rr = proof.add_run("See the live Chai Xpress ordering flow: ")
    set_run_font(rr, size=9, bold=True, color=PINE)
    add_hyperlink(proof, "whatsorder-taupe.vercel.app/r/chaixpress", "https://whatsorder-taupe.vercel.app/r/chaixpress", color=EMERALD)
    contact = doc.add_paragraph()
    contact.paragraph_format.space_after = Pt(0)
    rr = contact.add_run("Book a demo: ")
    set_run_font(rr, size=9, bold=True, color=PINE)
    add_hyperlink(contact, "+971 55 115 0068", "https://wa.me/971551150068", color=EMERALD)
    rr = contact.add_run("  |  ")
    set_run_font(rr, size=9, color=MUTED)
    add_hyperlink(contact, "whatsorder.ae@gmail.com", "mailto:whatsorder.ae@gmail.com", color=EMERALD)

    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / "WhatsOrder_Owner_One_Pager.docx"
    patch_list_numbering(doc)
    doc.save(path)
    return path


if __name__ == "__main__":
    for built in (build_playbook(), build_one_pager()):
        print(built)
