from pathlib import Path
from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor

OUT = Path("deliverables/Elefant_WhatsApp_Order_Update_Integration_Brief.docx")
BLUE = RGBColor(18, 74, 112)
DARK = RGBColor(31, 55, 72)
GRAY = RGBColor(90, 99, 108)
LIGHT = "E8EEF5"


def font(run, size=11, bold=False, color=None, italic=False):
    run.font.name = "Calibri"
    run._element.get_or_add_rPr().rFonts.set(qn("w:ascii"), "Calibri")
    run._element.get_or_add_rPr().rFonts.set(qn("w:hAnsi"), "Calibri")
    run.font.size = Pt(size)
    run.bold = bold
    run.italic = italic
    if color:
        run.font.color.rgb = color


def shade(cell, fill):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = tc_pr.find(qn("w:shd"))
    if shd is None:
        shd = OxmlElement("w:shd")
        tc_pr.append(shd)
    shd.set(qn("w:fill"), fill)


def set_cell_margins(cell, top=80, start=120, bottom=80, end=120):
    tc = cell._tc
    tc_pr = tc.get_or_add_tcPr()
    tc_mar = tc_pr.first_child_found_in("w:tcMar")
    if tc_mar is None:
        tc_mar = OxmlElement("w:tcMar")
        tc_pr.append(tc_mar)
    for m, v in (("top", top), ("start", start), ("bottom", bottom), ("end", end)):
        node = tc_mar.find(qn(f"w:{m}"))
        if node is None:
            node = OxmlElement(f"w:{m}")
            tc_mar.append(node)
        node.set(qn("w:w"), str(v))
        node.set(qn("w:type"), "dxa")


def set_table_geometry(table, widths):
    table.autofit = False
    tbl_pr = table._tbl.tblPr
    tbl_w = tbl_pr.find(qn("w:tblW"))
    tbl_w.set(qn("w:w"), str(sum(widths)))
    tbl_w.set(qn("w:type"), "dxa")
    tbl_ind = tbl_pr.find(qn("w:tblInd"))
    if tbl_ind is None:
        tbl_ind = OxmlElement("w:tblInd")
        tbl_pr.append(tbl_ind)
    tbl_ind.set(qn("w:w"), "120")
    tbl_ind.set(qn("w:type"), "dxa")
    grid = table._tbl.tblGrid
    for child in list(grid):
        grid.remove(child)
    for width in widths:
        col = OxmlElement("w:gridCol")
        col.set(qn("w:w"), str(width))
        grid.append(col)
    for row in table.rows:
        for i, cell in enumerate(row.cells):
            tc_w = cell._tc.get_or_add_tcPr().find(qn("w:tcW"))
            tc_w.set(qn("w:w"), str(widths[i]))
            tc_w.set(qn("w:type"), "dxa")
            set_cell_margins(cell)
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER


def add_bullet(doc, text):
    p = doc.add_paragraph(style="List Bullet")
    p.paragraph_format.left_indent = Inches(0.5)
    p.paragraph_format.first_line_indent = Inches(-0.25)
    p.paragraph_format.space_after = Pt(8)
    p.paragraph_format.line_spacing = 1.167
    font(p.add_run(text))
    return p


def add_number(doc, text):
    p = doc.add_paragraph(style="List Number")
    p.paragraph_format.left_indent = Inches(0.5)
    p.paragraph_format.first_line_indent = Inches(-0.25)
    p.paragraph_format.space_after = Pt(8)
    p.paragraph_format.line_spacing = 1.167
    font(p.add_run(text))
    return p


def add_body(doc, text, bold_lead=None):
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(6)
    p.paragraph_format.line_spacing = 1.1
    if bold_lead and text.startswith(bold_lead):
        font(p.add_run(bold_lead), bold=True)
        font(p.add_run(text[len(bold_lead):]))
    else:
        font(p.add_run(text))
    return p


def heading(doc, text, level=1):
    p = doc.add_paragraph(style=f"Heading {level}")
    p.paragraph_format.keep_with_next = True
    font(p.add_run(text), size={1: 16, 2: 13, 3: 12}[level], bold=True,
         color=BLUE if level < 3 else DARK)
    return p


def add_message(doc, label, text):
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Inches(0.18)
    p.paragraph_format.right_indent = Inches(0.18)
    p.paragraph_format.space_before = Pt(3)
    p.paragraph_format.space_after = Pt(8)
    p.paragraph_format.line_spacing = 1.1
    p_pr = p._p.get_or_add_pPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:fill"), "F4F6F9")
    p_pr.append(shd)
    font(p.add_run(label + "\n"), size=10, bold=True, color=BLUE)
    font(p.add_run(text), size=10.5)


doc = Document()
sec = doc.sections[0]
sec.top_margin = sec.bottom_margin = sec.left_margin = sec.right_margin = Inches(1)
sec.header_distance = sec.footer_distance = Inches(0.492)

styles = doc.styles
normal = styles["Normal"]
normal.font.name = "Calibri"
normal.font.size = Pt(11)
normal.paragraph_format.space_after = Pt(6)
normal.paragraph_format.line_spacing = 1.1
for level, size, before, after, color in (
    (1, 16, 16, 8, BLUE), (2, 13, 12, 6, BLUE), (3, 12, 8, 4, DARK)
):
    s = styles[f"Heading {level}"]
    s.font.name = "Calibri"
    s.font.size = Pt(size)
    s.font.bold = True
    s.font.color.rgb = color
    s.paragraph_format.space_before = Pt(before)
    s.paragraph_format.space_after = Pt(after)
    s.paragraph_format.keep_with_next = True

# Quiet running header/footer.
hp = sec.header.paragraphs[0]
hp.alignment = WD_ALIGN_PARAGRAPH.LEFT
font(hp.add_run("WHATSORDER  |  ELEFANT TECHNICAL BRIEF"), size=8.5, bold=True, color=GRAY)
fp = sec.footer.paragraphs[0]
fp.alignment = WD_ALIGN_PARAGRAPH.RIGHT
font(fp.add_run("Confidential partner review  •  19 July 2026"), size=8.5, color=GRAY)

# Customer-pack opening block.
p = doc.add_paragraph()
p.paragraph_format.space_before = Pt(24)
p.paragraph_format.space_after = Pt(5)
font(p.add_run("PARTNER INTEGRATION BRIEF"), size=10, bold=True, color=BLUE)
p = doc.add_paragraph()
p.paragraph_format.space_after = Pt(5)
font(p.add_run("WhatsApp Order Updates for Elefant"), size=25, bold=True, color=DARK)
p = doc.add_paragraph()
p.paragraph_format.space_after = Pt(18)
font(p.add_run("Current WhatsOrder behavior, technical controls, and production-readiness requirements"), size=13, color=GRAY)

meta = doc.add_table(rows=4, cols=2)
meta.style = "Table Grid"
set_table_geometry(meta, [2100, 7260])
for i, (label, value) in enumerate([
    ("Prepared for", "Elefant — online toy store platform owner and technical team"),
    ("Prepared by", "WhatsOrder"),
    ("Purpose", "Explain how WhatsApp is used to share transactional order updates"),
    ("Document status", "Technical overview for review; no production credentials included"),
]):
    shade(meta.cell(i, 0), LIGHT)
    font(meta.cell(i, 0).paragraphs[0].add_run(label), size=10, bold=True, color=DARK)
    font(meta.cell(i, 1).paragraphs[0].add_run(value), size=10)

heading(doc, "Executive summary", 1)
add_body(doc, "WhatsOrder uses the official Meta WhatsApp Cloud API to send transactional order-status messages to a customer. The system does not scrape WhatsApp Web, automate a personal account, or expose Meta credentials to the browser.")
add_body(doc, "Today, automated free-form updates are deliberately limited to a customer-initiated 24-hour service window. An inbound WhatsApp message opens that window; WhatsOrder records the time and checks it before every status send. If the window is closed, no message is attempted. Paid, pre-approved template messages outside the window are not part of the current automatic order-update flow.")
add_body(doc, "Elefant production note: the current webhook contains a pilot assumption that routes inbound activity to one default tenant. Before Elefant uses its own WhatsApp number in a multi-tenant environment, WhatsOrder must map Meta’s inbound phone_number_id to the correct Elefant tenant.", bold_lead="Elefant production note:")

heading(doc, "1. Customer and order flow", 1)
for t in [
    "The customer completes an order in the web storefront. WhatsOrder saves the order and creates a structured, pre-filled WhatsApp message addressed to the merchant’s configured WhatsApp number.",
    "WhatsApp opens on the customer’s device. The customer reviews and actively sends the message; WhatsOrder does not send this initial customer message in the background.",
    "Meta sends the inbound message to WhatsOrder’s verified webhook. The webhook verifies the request signature, records the sender’s latest inbound time, and thereby records the 24-hour service window.",
    "Staff change the order status in the secured dashboard. The database validates and records the transition before notification processing begins.",
    "WhatsOrder checks the tenant setting, supported status, customer phone, tenant scope, and open service window. If all checks pass, a bilingual text update is sent through Meta’s Cloud API.",
    "The status change remains successful even if WhatsApp is unavailable. Notification delivery is best-effort and cannot block order operations."
]: add_number(doc, t)

heading(doc, "2. Statuses and message content", 1)
add_body(doc, "The customer receives concise English and Arabic text in the same message because the order record does not currently store a preferred notification language. The short order reference is the final eight characters of the internal order ID, converted to uppercase.")
add_message(doc, "ACCEPTED", "✅ Elefant confirmed your order #A1B2C3D4. We'll update you as it progresses.\nتم تأكيد طلبك #A1B2C3D4 من Elefant. سنوافيك بالتحديثات.")
add_message(doc, "READY TO SERVE / READY FOR COLLECTION", "🍽️ Your order #A1B2C3D4 at Elefant is ready!\nطلبك #A1B2C3D4 جاهز الآن في Elefant!")
add_message(doc, "OUT FOR DELIVERY", "🛵 Your order #A1B2C3D4 from Elefant is on the way.\nطلبك #A1B2C3D4 من Elefant في الطريق إليك.")
add_message(doc, "COMPLETED", "🙏 Thank you for ordering from Elefant! Order #A1B2C3D4 is complete.\nشكراً لطلبك من Elefant! تم إكمال الطلب #A1B2C3D4.")
add_message(doc, "CANCELLED", "❌ Your order #A1B2C3D4 at Elefant was cancelled. Reply here if you need help.\nتم إلغاء طلبك #A1B2C3D4 في Elefant. رد على هذه الرسالة إذا كنت بحاجة للمساعدة.")
add_body(doc, "No automated message is sent for New or Preparing. A completion message may include a loyalty/stamp-card line when that feature is enabled. For Elefant, wording such as “Ready to Serve” should be relabelled to “Ready for Collection” or another retail-appropriate status before launch.")

heading(doc, "3. Send eligibility and failure behavior", 1)
for t in [
    "Order-status notifications are enabled for the Elefant tenant.",
    "The status is Accepted, Ready to Serve, Out for Delivery, Completed, or Cancelled.",
    "The order belongs to Elefant and contains a valid normalized customer phone number.",
    "A matching Elefant service-window record exists for that phone.",
    "The last inbound message is less than 23 hours 55 minutes old. The five-minute safety margin avoids sending at Meta’s deadline.",
    "Server-side WhatsApp credentials are configured and Meta accepts the request."
]: add_bullet(doc, t)
add_body(doc, "If any eligibility check fails, the system quietly skips the WhatsApp send. If Meta returns an error or the network fails, WhatsOrder logs the event server-side and preserves the order status change. The current status-notification helper does not persist the returned WhatsApp message ID in a dedicated notification audit record; delivery and read status are captured for the chat inbox where an outbound chat message has been recorded.")

heading(doc, "4. Technical integration points", 1)
table = doc.add_table(rows=1, cols=3)
table.style = "Table Grid"
set_table_geometry(table, [2350, 3500, 3510])
for i, h in enumerate(["Component", "Current implementation", "Elefant responsibility / decision"]):
    shade(table.cell(0, i), LIGHT)
    font(table.cell(0, i).paragraphs[0].add_run(h), size=9.5, bold=True, color=DARK)
for row in [
    ("Meta product", "WhatsApp Cloud API; Graph endpoint version v21.0 in code", "Provide or approve the Elefant WhatsApp Business account, number, and Meta app ownership model."),
    ("Webhook", "GET verification and signed POST at /api/whatsapp/webhook", "Configure the production HTTPS callback and subscribe the required message events in Meta."),
    ("Secrets", "VERIFY_TOKEN, APP_SECRET, ACCESS_TOKEN, PHONE_NUMBER_ID; server-side only", "Share credentials through an approved secret channel; never email or place them in this document."),
    ("Tenant routing", "Pilot currently resolves inbound traffic to the default tenant", "Required: approve mapping of Meta phone_number_id to Elefant’s restaurant/store tenant before go-live."),
    ("Service window", "Per-tenant, per-phone last_inbound_at record; service-role only", "Confirm that automatic updates remain in-window only, or commission approved templates for outside-window sends."),
    ("Content", "English + Arabic, fixed transactional wording", "Approve retail terminology, brand name, support wording, and whether Arabic is required."),
]:
    cells = table.add_row().cells
    for i, value in enumerate(row):
        font(cells[i].paragraphs[0].add_run(value), size=9.2)
        cells[i].vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
set_table_geometry(table, [2350, 3500, 3510])

heading(doc, "5. Security, privacy, and tenant isolation", 1)
for t in [
    "Webhook authenticity: when sending is enabled, inbound POST requests fail closed unless Meta’s X-Hub-Signature-256 validates against the app secret.",
    "Credential handling: access tokens and app secrets remain in server environment variables; they are not sent to customers or browser code.",
    "Least privilege: service-window records use Row Level Security with no anonymous or authenticated policies and are accessed by server-side service-role code only.",
    "Tenant scope: order and service-window lookups include the Elefant tenant ID. Customer phone and order data must not be reused across tenants.",
    "Data minimization: status messages contain the merchant name, short order reference, status, and optional loyalty line—not item-level details, address, payment data, or full internal IDs.",
    "Abuse controls: one webhook delivery is capped at five distinct senders, twenty inbound messages, and fifty delivery-status events to prevent unbounded fan-out.",
    "Operational resilience: WhatsApp failure cannot roll back or delay the validated order-status transition."
]: add_bullet(doc, t)

heading(doc, "6. Production-readiness checklist for Elefant", 1)
for t in [
    "Create or identify Elefant’s WhatsApp Business Account and production phone number.",
    "Confirm whether Meta app and billing ownership sits with Elefant or WhatsOrder.",
    "Implement and test phone_number_id → Elefant tenant routing; remove the single-default-tenant pilot assumption.",
    "Configure production secrets in the hosting platform and verify that none are exposed in client bundles or logs.",
    "Register the webhook URL, verification token, and subscribed events in Meta; validate signed webhook traffic.",
    "Apply the service-window database migration and confirm its self-check passes.",
    "Approve retail-specific statuses and bilingual message copy; replace restaurant/café terminology.",
    "Decide whether Elefant needs updates outside the 24-hour window. If yes, design, obtain Meta approval for, and separately enable paid utility templates.",
    "Run end-to-end tests for accepted, collection-ready, dispatched, completed, cancelled, window expired, missing phone, notifications disabled, and Meta API failure.",
    "Define monitoring and support ownership for failed sends, access-token rotation, number quality, and Meta webhook incidents."
]: add_bullet(doc, "☐ " + t)

heading(doc, "7. Recommended acceptance criteria", 1)
for t in [
    "An inbound message to Elefant updates only Elefant’s service-window record.",
    "A valid in-window status change sends exactly one correct message to the order’s customer.",
    "No free-form message is attempted at or beyond the 23h55m application cutoff.",
    "A customer associated with another tenant can never receive an Elefant order update.",
    "Invalid webhook signatures return HTTP 401 when sending credentials are configured.",
    "Meta outage, token expiry, or rejected send does not prevent staff from changing the order status.",
    "All Elefant-facing wording is retail-appropriate and approved before production release."
]: add_bullet(doc, t)

heading(doc, "8. Current scope boundaries", 1)
add_body(doc, "Included now: customer-initiated click-to-WhatsApp order handoff; signed inbound webhook; 24-hour service-window tracking; automatic in-window text updates; tenant notification switch; bilingual status copy; and non-blocking failure handling.")
add_body(doc, "Not included in the automatic order-update scope: background sending of the customer’s initial order message, automatic paid templates outside the service window, per-customer language selection, guaranteed delivery, or a dedicated order-notification delivery audit with retry queue. These can be evaluated as later phases if Elefant requires them.")

heading(doc, "Technical reference", 1)
add_body(doc, "Relevant implementation modules: src/lib/order-notifications.ts; src/lib/customer-auth/whatsapp-cloud.ts; src/app/api/whatsapp/webhook/route.ts; src/app/actions.ts; src/app/admin/orders/actions.ts; and supabase/migrations/20260703150000_whatsapp_service_windows.sql.")
add_body(doc, "This brief describes the codebase reviewed on 19 July 2026. It is an implementation overview for technical due diligence, not a Meta pricing commitment, legal opinion, or guarantee of message delivery.")

OUT.parent.mkdir(parents=True, exist_ok=True)
doc.save(OUT)
print(OUT.resolve())
