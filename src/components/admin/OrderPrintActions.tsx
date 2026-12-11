"use client";

import { useEffect, useState } from "react";
import { FileMinus, Files, Printer, ReceiptText } from "lucide-react";
import { recordOrderPrintEventsAction } from "@/app/actions";
import { stampClaimQrForOrderAction } from "@/app/admin/orders/actions";
import { issueTaxInvoiceForReceiptAction, listOrderTaxDocumentsAction } from "@/app/admin/orders/tax-actions";
import { renderOrderTickets, renderTaxCreditNote, type PrintKind } from "@/lib/order-print";
import { printHtmlDocument } from "@/lib/print-ticket";
import { formatTaxMoney, type IssuedTaxInvoice, type TaxDocument } from "@/lib/tax-invoice";
import type { Order, Restaurant } from "@/lib/types";

type PrintSelection = PrintKind | "both";

export function OrderPrintActions({
  order,
  restaurant
}: {
  order: Order;
  restaurant: Restaurant;
}) {
  const storagePrefix = `whatsorder-printed:${restaurant.id}:${order.id}`;
  const [printed, setPrinted] = useState<Record<PrintKind, boolean>>({
    kot: false,
    receipt: false
  });
  const [printError, setPrintError] = useState<string | null>(null);
  const [isPrinting, setIsPrinting] = useState(false);
  // Loaded on demand: tax invoices and credit notes issued for this order.
  const [taxDocuments, setTaxDocuments] = useState<TaxDocument[] | null>(null);
  const [taxDocumentsOpen, setTaxDocumentsOpen] = useState(false);
  const kotAllowed = order.status !== "New" && order.status !== "Cancelled";
  const receiptAllowed = order.status !== "Cancelled";

  useEffect(() => {
    const initializationTimer = window.setTimeout(() => {
      try {
        setPrinted({
          kot: window.localStorage.getItem(`${storagePrefix}:kot`) === "true",
          receipt: window.localStorage.getItem(`${storagePrefix}:receipt`) === "true"
        });
      } catch {
        // Printing still works when local storage is unavailable.
      }
    }, 0);

    return () => {
      window.clearTimeout(initializationTimer);
    };
  }, [storagePrefix]);

  function markPrinted(kinds: PrintKind[]) {
    setPrinted((current) => {
      const next = { ...current };

      for (const kind of kinds) {
        next[kind] = true;

        try {
          window.localStorage.setItem(`${storagePrefix}:${kind}`, "true");
        } catch {
          // Reprint state is best-effort on this browser.
        }
      }

      return next;
    });
  }

  async function print(selection: PrintSelection) {
    if (isPrinting) {
      return;
    }

    setIsPrinting(true);
    setPrintError(null);
    const kinds: PrintKind[] = selection === "both" ? ["kot", "receipt"] : [selection];

    // Customer copy carries the "scan to collect your stamp" QR for orders
    // without a phone. Best-effort: printing never waits on it failing.
    // VAT-registered restaurants: the customer copy is the tax invoice,
    // issued on first print and returned again (as a COPY) on reprints. If it
    // can't be issued (offline), a plain receipt prints and staff are told.
    const wantsReceipt = kinds.includes("receipt");
    const [stampClaimQr, taxResult] = wantsReceipt
      ? await Promise.all([
          stampClaimQrForOrderAction(order.id).catch(() => null),
          issueTaxInvoiceForReceiptAction(order.id).catch(() => ({
            ok: false as const,
            error: "The tax invoice could not be issued. A plain receipt was printed; reprint when online."
          }))
        ])
      : [null, null];
    const taxInvoice: IssuedTaxInvoice | null = taxResult?.ok ? taxResult.invoice : null;

    printHtmlDocument(
      renderOrderTickets({ order, restaurant, kinds, reprint: printed, stampClaimQr, taxInvoice }),
      setPrintError
    );
    if (taxResult && !taxResult.ok) {
      setPrintError(taxResult.error);
    }
    if (taxInvoice) {
      setTaxDocuments(null);
    }

    markPrinted(kinds);
    window.setTimeout(() => setIsPrinting(false), 1_000);

    void recordOrderPrintEventsAction(
      order.id,
      kinds.map((kind) => ({ kind, isReprint: printed[kind] })),
      navigator.userAgent
    )
      .then((trackingResult) => {
        if (!trackingResult.ok) {
          setPrintError(trackingResult.error);
        }
      })
      .catch(() => {
        setPrintError("The print opened, but tracking could not be saved.");
      });
  }

  async function toggleTaxDocuments() {
    const opening = !taxDocumentsOpen;
    setTaxDocumentsOpen(opening);
    if (!opening || taxDocuments) {
      return;
    }
    const result = await listOrderTaxDocumentsAction(order.id).catch(() => null);
    if (result?.ok) {
      setTaxDocuments(result.documents);
    } else {
      setPrintError(result?.error ?? "Tax documents could not be loaded.");
      setTaxDocumentsOpen(false);
    }
  }

  function printCreditNote(creditNote: TaxDocument) {
    printHtmlDocument(renderTaxCreditNote({ creditNote, order, restaurant }), setPrintError);
  }

  return (
    <div className="mt-2">
      {/* Stacked full-width: the Actions column is narrow on counter
          touchscreens, and side-by-side labels wrapped onto two lines. */}
      <div className="grid gap-2">
        <button
          className="focus-ring inline-flex min-h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-stone-200 px-3 py-2 text-sm font-black text-stone-700 hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-45"
          disabled={!kotAllowed || isPrinting}
          onClick={() => void print("kot")}
          title={kotAllowed ? "Print kitchen order ticket" : "Accept the order before printing the KOT"}
          type="button"
        >
          <Printer size={15} />
          {printed.kot ? "Reprint KOT" : "Print KOT"}
        </button>
        <button
          className="focus-ring inline-flex min-h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-stone-200 px-3 py-2 text-sm font-black text-stone-700 hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-45"
          disabled={!receiptAllowed || isPrinting}
          onClick={() => void print("receipt")}
          type="button"
        >
          <ReceiptText size={15} />
          {printed.receipt ? "Reprint Receipt" : "Print Receipt"}
        </button>
      </div>
      <button
        className="focus-ring mt-2 inline-flex min-h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-stone-100 px-3 py-2 text-sm font-black text-stone-700 hover:bg-stone-200 disabled:cursor-not-allowed disabled:opacity-45"
        disabled={!kotAllowed || !receiptAllowed || isPrinting}
        onClick={() => void print("both")}
        title={kotAllowed ? "Print kitchen and customer copies" : "Accept the order before printing both copies"}
        type="button"
      >
        <Files size={15} />
        Print Both
      </button>
      {!kotAllowed && order.status === "New" ? (
        <p className="mt-2 text-center text-xs font-semibold text-stone-500">
          Accept the order to print the kitchen copy.
        </p>
      ) : null}
      <button
        aria-expanded={taxDocumentsOpen}
        className="focus-ring mt-2 min-h-9 w-full rounded-lg text-center text-xs font-bold text-stone-500 underline underline-offset-2 hover:text-stone-700"
        onClick={() => void toggleTaxDocuments()}
        type="button"
      >
        {taxDocumentsOpen ? "Hide tax documents" : "Tax invoices & credit notes"}
      </button>
      {taxDocumentsOpen ? (
        <div className="mt-2 rounded-lg border border-stone-200 p-2 text-xs">
          {taxDocuments === null ? (
            <p className="text-center text-stone-500">Loading…</p>
          ) : taxDocuments.length === 0 ? (
            <p className="text-center text-stone-500">No tax invoice issued for this order yet.</p>
          ) : (
            <ul className="space-y-1">
              {taxDocuments.map((document) => (
                <li className="flex items-center justify-between gap-2" key={document.id}>
                  <span>
                    <span className="font-black">{document.doc_label}</span>{" "}
                    <span className="text-stone-500">
                      {document.doc_type === "invoice" ? "Invoice" : `Credit note · ${document.reason ?? ""}`} ·{" "}
                      {formatTaxMoney(document.gross_amount)}
                    </span>
                  </span>
                  {document.doc_type === "credit_note" ? (
                    <button
                      className="focus-ring inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2 py-1 font-black text-stone-700 hover:bg-stone-50"
                      onClick={() => printCreditNote(document)}
                      type="button"
                    >
                      <FileMinus size={13} />
                      Print
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
      {printError ? (
        <p className="mt-2 text-center text-xs font-semibold text-rose-600">{printError}</p>
      ) : null}
    </div>
  );
}
