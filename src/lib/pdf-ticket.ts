import { jsPDF } from "jspdf";
import QRCode from "qrcode";

export interface PdfTicketInput {
  code: string;
  hash: string;
  eventTitle: string;
  venue: string;
  dateLabel: string;
  tierName: string;
  priceLabel: string;
  receiptNumber: string;
  phoneMasked?: string;
  attendeeName?: string | null;
  seatLabel?: string | null;
  gateInstructions?: string | null;
}

/**
 * Generates and triggers a browser download of a branded PDF ticket pass (single or multi-pass order).
 */
export async function downloadTicketPdf(
  tickets: PdfTicketInput[],
  filename?: string
): Promise<void> {
  if (!tickets || tickets.length === 0) return;

  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a5",
  });

  for (let idx = 0; idx < tickets.length; idx++) {
    const t = tickets[idx];
    if (idx > 0) doc.addPage("a5", "portrait");

    const w = doc.internal.pageSize.getWidth(); // 148mm

    // Kenyan Flag architectural top ribbon
    doc.setFillColor(11, 13, 12);
    doc.rect(0, 0, w * 0.25, 3, "F");
    doc.setFillColor(200, 16, 46);
    doc.rect(w * 0.25, 0, w * 0.35, 3, "F");
    doc.setFillColor(0, 107, 63);
    doc.rect(w * 0.6, 0, w * 0.4, 3, "F");

    // Dark header card
    doc.setFillColor(11, 13, 12);
    doc.rect(0, 3, w, 40, "F");

    doc.setTextColor(255, 255, 255);
    doc.setFont("courier", "bold");
    doc.setFontSize(9);
    doc.text("TICKETPROM  |  OFFICIAL DIGITAL PASS", 12, 13);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    const titleLines = doc.splitTextToSize(t.eventTitle || "Live Event", w - 24);
    doc.text(titleLines.slice(0, 2), 12, 23);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(210, 215, 212);
    doc.text(`${t.dateLabel}  •  ${t.venue}`, 12, 37);

    // Metadata grid
    doc.setTextColor(90, 95, 92);
    doc.setFontSize(8);
    doc.text("PASS TIER", 12, 54);
    doc.text("AMOUNT", 80, 54);

    doc.setTextColor(11, 13, 12);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text(t.tierName || "General Admission", 12, 60);
    doc.text(t.priceLabel || "Verified", 80, 60);

    doc.setTextColor(90, 95, 92);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.text("M-PESA RECEIPT", 12, 71);
    doc.text(t.seatLabel ? "SEAT / ZONE" : "HOLDER", 80, 71);

    doc.setTextColor(0, 107, 63);
    doc.setFont("courier", "bold");
    doc.setFontSize(10.5);
    doc.text(t.receiptNumber || "VERIFIED", 12, 77);

    doc.setTextColor(11, 13, 12);
    doc.setFont("helvetica", "bold");
    doc.text(
      t.seatLabel || t.attendeeName || t.phoneMasked || "Verified Guest",
      80,
      77
    );

    // QR Code Matrix (contains only { code, hash } — never PII/payment creds)
    const qrPayload = JSON.stringify({
      code: t.code.trim().toUpperCase(),
      hash: t.hash,
    });
    const qrDataUrl = await QRCode.toDataURL(qrPayload, {
      width: 360,
      margin: 2,
      color: { dark: "#000000", light: "#ffffff" },
    });

    const qrSize = 62;
    const qrX = (w - qrSize) / 2;
    doc.setDrawColor(220, 224, 222);
    doc.roundedRect(qrX - 4, 86, qrSize + 8, qrSize + 18, 4, 4, "S");
    doc.addImage(qrDataUrl, "PNG", qrX, 90, qrSize, qrSize);

    doc.setTextColor(11, 13, 12);
    doc.setFont("courier", "bold");
    doc.setFontSize(13);
    doc.text(t.code, w / 2, 161, { align: "center" });

    // Gate instructions footer
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(95, 100, 98);
    const instr =
      t.gateInstructions ||
      "Present this pass at the gate for entry.";
    const instrLines = doc.splitTextToSize(instr, w - 24);
    doc.text(instrLines.slice(0, 3), w / 2, 178, { align: "center" });
  }

  const outName =
    filename ||
    (tickets.length === 1
      ? `${tickets[0].code}.pdf`
      : `TicketProm-Passes-${Date.now().toString(36)}.pdf`);
  doc.save(outName);
}
