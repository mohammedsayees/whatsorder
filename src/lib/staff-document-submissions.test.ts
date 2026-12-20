import { describe, expect, it } from "vitest";
import {
  documentSubmittedAlert,
  submissionDisplayName,
  submissionRejectedMessage,
  validateSubmissionInput
} from "./staff-document-submissions";

describe("staff document submissions", () => {
  it("validates the document kind, a name for other documents, and trims the note", () => {
    expect(validateSubmissionInput({ documentType: "passport", documentLabel: "x", staffNote: "  back page " })).toEqual({
      ok: true,
      value: { documentType: "passport", documentLabel: null, staffNote: "back page" }
    });
    expect(validateSubmissionInput({ documentType: "other", documentLabel: " ", staffNote: "" })).toMatchObject({ ok: false });
    expect(validateSubmissionInput({ documentType: "other", documentLabel: "Gym pass", staffNote: "" })).toMatchObject({
      ok: true,
      value: { documentLabel: "Gym pass", staffNote: null }
    });
    expect(validateSubmissionInput({ documentType: "payslip", documentLabel: "", staffNote: "" })).toMatchObject({ ok: false });
  });

  it("names uploads like documents", () => {
    expect(submissionDisplayName({ document_type: "iloe", document_label: null })).toBe("Unemployment insurance (ILOE)");
    expect(submissionDisplayName({ document_type: "other", document_label: " Gym pass " })).toBe("Gym pass");
  });

  it("keeps alerts to names and document kinds, linking to the review page", () => {
    const alert = documentSubmittedAlert({
      staffName: "Ali Khan",
      restaurantName: "Chai Xpress",
      documentName: "Passport",
      appUrl: "https://app.example/"
    });
    expect(alert).toBe(
      "📄 Chai Xpress: Ali Khan sent their Passport for you to check. Review it in Staff: https://app.example/admin/staff/documents"
    );
  });

  it("tells the staff member why an upload was sent back", () => {
    expect(
      submissionRejectedMessage({
        staffName: "Ali Khan",
        restaurantName: "Chai Xpress",
        documentName: "Emirates ID",
        reason: "Photo is blurry."
      })
    ).toBe(
      "Hi Ali, the Emirates ID you sent to Chai Xpress was not accepted.\nReason: Photo is blurry.\n\nPlease send it again from your staff page."
    );
  });
});
