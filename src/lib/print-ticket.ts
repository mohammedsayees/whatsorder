// Browser-only helper: prints a full HTML document through a hidden iframe so
// the print dialog never navigates away from the current screen. Shared by the
// orders list and the staff punch screen. The HTML is built by
// "@/lib/order-print".

export function printHtmlDocument(
  html: string,
  onError?: (message: string) => void,
  onPrintRequested?: () => void
) {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";

  let cleanedUp = false;
  let printStarted = false;
  const cleanup = () => {
    if (cleanedUp) {
      return;
    }
    cleanedUp = true;
    // Defer removal so the print job has the document while spooling.
    window.setTimeout(() => {
      iframe.remove();
    }, 1000);
  };

  iframe.onload = () => {
    // Some browsers can dispatch more than one load event while preparing an
    // iframe. Never allow that to create a duplicate (or blank) print job.
    if (printStarted) {
      return;
    }
    printStarted = true;

    const frameWindow = iframe.contentWindow;
    if (!frameWindow) {
      onError?.("Unable to render the print preview. Please try again.");
      cleanup();
      return;
    }

    // Remove the iframe once the dialog closes (whether printed or cancelled).
    frameWindow.onafterprint = cleanup;
    frameWindow.focus();
    try {
      frameWindow.print();
      onPrintRequested?.();
    } catch {
      onError?.("The browser could not start printing. Please try again.");
      cleanup();
    }

    // Fallback cleanup for browsers that never fire onafterprint.
    window.setTimeout(cleanup, 60_000);
  };

  // Set the complete document before attaching the iframe. Appending an empty
  // iframe and then document.write()-ing into it can produce two load events:
  // one for about:blank and one for the ticket. In kiosk-printing mode that can
  // become a blank print followed by the real ticket.
  iframe.srcdoc = html;
  document.body.appendChild(iframe);
}
