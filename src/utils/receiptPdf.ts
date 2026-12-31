import { getBaseUrl } from "@/Api/services";

export interface FallbackReceiptData {
  orderId: string | number;
  shopName: string;
  customerName: string;
  customerPhone?: string;
  customerEmail?: string;
  paymentMethod?: string;
  paymentStatus: string;
  fulfillmentType: "pickup" | "delivery";
  fulfillmentDetail: string;
  address?: string;
  pinnedLocation?: string;
  items: Array<{
    title: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    customizationNote?: string;
  }>;
  itemsSubtotal: number;
  discountAmount: number;
  discountLabel?: string;
  deliveryFee: number;
  orderTotal: number;
  amountPaid: number;
  balance: number;
  isWhitelabeled?: boolean;
  primaryColor?: string | null;
  accentColor?: string | null;
}

const hexToPdfRgb = (hex?: string | null, fallback: [number, number, number] = [0.208, 0.251, 0.561]): [number, number, number] => {
  if (!hex) return fallback;
  let clean = hex.trim().replace(/^#/, "");
  if (clean.length === 3) {
    clean = clean.split("").map((c) => c + c).join("");
  }
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return fallback;
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ];
};

const escapePdfText = (input: string): string =>
  input
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");

const wrapLine = (text: string, maxChars: number): string[] => {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [""];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += " " + word;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
};

/**
 * Pure client-side PDF 1.4 receipt generator used as a resilient fallback
 * if the backend PDF receipt endpoint is temporarily unreachable.
 */
export const buildFallbackReceiptPdfBlob = (data: FallbackReceiptData): Blob => {
  const pageWidth = 595.28; // A4 width in pt
  const pageHeight = 841.89; // A4 height in pt
  const marginX = 48;
  const contentWidth = pageWidth - marginX * 2;
  const ops: string[] = [];

  const drawText = (
    text: string,
    x: number,
    y: number,
    size = 10,
    bold = false,
    rgb: [number, number, number] = [0.1, 0.1, 0.14]
  ) => {
    const font = bold ? "F2" : "F1";
    ops.push(
      `BT ${rgb[0]} ${rgb[1]} ${rgb[2]} rg /${font} ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${escapePdfText(text)}) Tj ET`
    );
  };

  const drawRightText = (
    text: string,
    rightX: number,
    y: number,
    size = 10,
    bold = false,
    rgb: [number, number, number] = [0.1, 0.1, 0.14]
  ) => {
    // Approximate width for Helvetica glyphs (~0.54 * fontSize per char)
    const approxWidth = text.length * size * (bold ? 0.56 : 0.52);
    drawText(text, Math.max(marginX, rightX - approxWidth), y, size, bold, rgb);
  };

  const drawRule = (y: number, rgb: [number, number, number] = [0.85, 0.87, 0.91], lineWidth = 0.8) => {
    ops.push(
      `q ${rgb[0]} ${rgb[1]} ${rgb[2]} RG ${lineWidth} w ${marginX} ${y.toFixed(2)} m ${(pageWidth - marginX).toFixed(2)} ${y.toFixed(2)} l S Q`
    );
  };

  const drawRect = (x: number, y: number, w: number, h: number, rgb: [number, number, number]) => {
    ops.push(`q ${rgb[0]} ${rgb[1]} ${rgb[2]} rg ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f Q`);
  };

  const drawBorderedRect = (
    x: number,
    y: number,
    w: number,
    h: number,
    fillRgb: [number, number, number],
    strokeRgb: [number, number, number]
  ) => {
    ops.push(
      `q ${fillRgb[0]} ${fillRgb[1]} ${fillRgb[2]} rg ${strokeRgb[0]} ${strokeRgb[1]} ${strokeRgb[2]} RG 0.7 w ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re B Q`
    );
  };

  const SOKO_BLUE: [number, number, number] = [0.208, 0.251, 0.561]; // #35408F
  const SOKO_ORANGE: [number, number, number] = [0.937, 0.361, 0.165]; // #EF5C2A
  const brandPrimary: [number, number, number] = data.isWhitelabeled
    ? hexToPdfRgb(data.primaryColor, [0.07, 0.09, 0.15])
    : SOKO_BLUE;
  const brandAccent: [number, number, number] = data.isWhitelabeled
    ? hexToPdfRgb(data.accentColor, brandPrimary)
    : SOKO_ORANGE;

  const statusLower = (data.paymentStatus || "").toLowerCase();
  const isPaid = statusLower === "paid" || data.balance <= 0;
  const isPartial = !isPaid && data.amountPaid > 0;
  const isAwaiting = !isPaid && !isPartial && statusLower === "awaiting confirmation";

  const docTitle = isPaid ? "RECEIPT" : isPartial ? "PARTIAL RECEIPT & INVOICE" : "INVOICE";
  const titleRgb: [number, number, number] = isPaid ? brandPrimary : brandAccent;
  const badgeLabel = isPaid
    ? "PAID IN FULL"
    : isPartial
    ? "PARTIALLY PAID"
    : isAwaiting
    ? "AWAITING PAYMENT CONFIRMATION"
    : "UNPAID / PENDING PAYMENT";
  const badgeBg: [number, number, number] = isPaid
    ? [0.86, 0.99, 0.91]
    : isPartial || isAwaiting
    ? [1.0, 0.95, 0.78]
    : [1.0, 0.89, 0.89];
  const badgeTextRgb: [number, number, number] = isPaid
    ? [0.09, 0.4, 0.2]
    : isPartial || isAwaiting
    ? [0.57, 0.25, 0.05]
    : [0.6, 0.11, 0.11];

  // Top dual-color brand strip (72% primary + 28% accent — matching ORDER_DOCUMENT_TEMPLATE)
  const stripPrimaryW = contentWidth * 0.72;
  drawRect(marginX, pageHeight - 30, stripPrimaryW, 5, brandPrimary);
  drawRect(marginX + stripPrimaryW, pageHeight - 30, contentWidth - stripPrimaryW, 5, brandAccent);

  // Clean white header with branded primary bottom border
  if (!data.isWhitelabeled) {
    drawText("SOKO", marginX, pageHeight - 44, 8, true, SOKO_BLUE);
    drawText("JUNCTION", marginX + 25, pageHeight - 44, 8, true, SOKO_ORANGE);
  }
  drawText(data.shopName, marginX, pageHeight - 62, 19, true, brandPrimary);
  drawRightText(docTitle, pageWidth - marginX, pageHeight - 54, 16, true, titleRgb);
  drawRightText(`Order #${data.orderId}`, pageWidth - marginX, pageHeight - 71, 11, true, [0.07, 0.09, 0.15]);
  drawRule(pageHeight - 84, brandPrimary, 1.8);

  // Two side-by-side light cards with branded top borders (Billed To / Order Details)
  const cardTop = pageHeight - 98;
  const cardHeight = 104;
  const cardGap = 14;
  const cardW = (contentWidth - cardGap) / 2;
  drawBorderedRect(marginX, cardTop - cardHeight, cardW, cardHeight, [0.98, 0.98, 0.98], [0.9, 0.91, 0.92]);
  drawBorderedRect(marginX + cardW + cardGap, cardTop - cardHeight, cardW, cardHeight, [0.98, 0.98, 0.98], [0.9, 0.91, 0.92]);
  drawRect(marginX, cardTop - 3, cardW, 3, brandPrimary);
  drawRect(marginX + cardW + cardGap, cardTop - 3, cardW, 3, brandAccent);

  const leftCardX = marginX + 12;
  const rightCardX = marginX + cardW + cardGap + 12;
  let y = cardTop - 18;

  drawText("BILLED TO", leftCardX, y, 8.5, true, brandPrimary);
  drawText("ORDER DETAILS", rightCardX, y, 8.5, true, brandPrimary);
  y -= 15;

  const formattedDate = new Date().toLocaleDateString("en-KE", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const leftColLines = [
    data.customerName.trim() || "Valued Customer",
    data.address ? data.address : "",
    data.customerPhone ? `Phone: ${data.customerPhone}` : "",
    data.customerEmail ? `Email: ${data.customerEmail}` : "",
  ].filter(Boolean);

  const rightColLines = [
    `Date: ${formattedDate}`,
    `Method: ${data.paymentMethod || "N/A"}`,
    data.fulfillmentDetail || (data.fulfillmentType === "pickup" ? "Store Pickup" : "Doorstep Delivery"),
  ].filter(Boolean);

  const maxInfoRows = Math.max(leftColLines.length, rightColLines.length);
  for (let i = 0; i < Math.min(maxInfoRows, 4); i++) {
    if (leftColLines[i]) drawText(leftColLines[i].slice(0, 38), leftCardX, y, i === 0 ? 10.5 : 9, i === 0);
    if (rightColLines[i]) drawText(rightColLines[i].slice(0, 38), rightCardX, y, 9, false);
    y -= 13.5;
  }

  // Status pill inside right card
  const pillW = Math.min(cardW - 24, badgeLabel.length * 5.6 + 18);
  drawRect(rightCardX, cardTop - cardHeight + 10, pillW, 16, badgeBg);
  drawText(badgeLabel, rightCardX + 8, cardTop - cardHeight + 14.5, 8, true, badgeTextRgb);

  y = cardTop - cardHeight - 24;

  // Table header bar (matching branded primary header + accent bottom rule)
  drawRect(marginX, y - 6, contentWidth, 22, brandPrimary);
  drawRect(marginX, y - 8, contentWidth, 2, brandAccent);
  drawText("ITEM DESCRIPTION", marginX + 8, y + 1, 8.5, true, [1, 1, 1]);
  drawRightText("QTY", marginX + 320, y + 1, 8.5, true, [1, 1, 1]);
  drawRightText("UNIT PRICE", marginX + 410, y + 1, 8.5, true, [1, 1, 1]);
  drawRightText("AMOUNT", pageWidth - marginX - 8, y + 1, 8.5, true, [1, 1, 1]);
  y -= 24;

  for (const item of data.items) {
    if (y < 150) break;
    const titleLines = wrapLine(item.title, 44);
    drawText(titleLines[0], marginX + 8, y, 10, true);
    drawRightText(String(item.quantity), marginX + 320, y, 10, false);
    drawRightText(`Kes ${item.unitPrice.toLocaleString()}`, marginX + 410, y, 10, false);
    drawRightText(`Kes ${item.lineTotal.toLocaleString()}`, pageWidth - marginX - 8, y, 10, true);
    y -= 14;

    for (let k = 1; k < titleLines.length; k++) {
      drawText(titleLines[k], marginX + 8, y, 9.5, false);
      y -= 13;
    }
    if (item.customizationNote) {
      drawText(item.customizationNote.slice(0, 62), marginX + 8, y, 8.5, false, [0.55, 0.35, 0.1]);
      y -= 13;
    }
    drawRule(y + 4, [0.92, 0.93, 0.96], 0.5);
    y -= 10;
  }

  // Totals summary box (right-aligned)
  y -= 8;
  const totalsLabelX = marginX + 275;
  const totalsValX = pageWidth - marginX - 8;

  const drawTotalRow = (
    label: string,
    value: string,
    bold = false,
    rgb: [number, number, number] = [0.15, 0.18, 0.25],
    size = 10
  ) => {
    drawText(label, totalsLabelX, y, size, bold, rgb);
    drawRightText(value, totalsValX, y, size, bold, rgb);
    y -= 16;
  };

  drawTotalRow("Items Subtotal", `Kes ${data.itemsSubtotal.toLocaleString()}`);
  if (data.discountAmount > 0) {
    drawTotalRow(
      data.discountLabel || "Return Client Discount",
      `- Kes ${data.discountAmount.toLocaleString()}`,
      true,
      [0.05, 0.48, 0.25]
    );
  }
  drawTotalRow("Delivery Fee", data.deliveryFee > 0 ? `Kes ${data.deliveryFee.toLocaleString()}` : "FREE");
  drawRule(y + 6, [0.8, 0.83, 0.88], 0.8);
  y -= 4;
  drawTotalRow("Order Total", `Kes ${data.orderTotal.toLocaleString()}`, true, brandPrimary, 11.5);
  drawTotalRow("Amount Paid", `Kes ${data.amountPaid.toLocaleString()}`, true, [0.06, 0.55, 0.32], 10.5);
  drawTotalRow("Balance Remaining", `Kes ${data.balance.toLocaleString()}`, false, [0.35, 0.4, 0.5], 10);

  // Footer
  drawRule(72, [0.88, 0.9, 0.94], 0.6);
  drawText(
    `Thank you for shopping with ${data.shopName}!`,
    marginX,
    52,
    9.5,
    true,
    brandPrimary
  );
  if (!data.isWhitelabeled) {
    drawRightText("Powered by SokoJunction", pageWidth - marginX, 52, 8.5, true, SOKO_ORANGE);
  }

  const streamContent = ops.join("\n");
  const encoder = new TextEncoder();
  const streamBytesLength = encoder.encode(streamContent).length;

  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n`,
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n",
    `6 0 obj\n<< /Length ${streamBytesLength} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(encoder.encode(pdf).length);
    pdf += obj;
  }

  const xrefOffset = encoder.encode(pdf).length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return new Blob([pdf], { type: "application/pdf" });
};

const triggerPdfBlobDownload = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export interface DownloadOrderReceiptPdfOptions {
  orderId: string | number;
  authToken?: string | null;
  receiptToken?: string | null;
  guestEmail?: string | null;
  fallbackData: FallbackReceiptData;
}

/**
 * Downloads the official shop-branded PDF receipt from the Django backend
 * (`GET /cart/orders/<id>/receipt-pdf/`), falling back to a clean client-side
 * PDF receipt if the backend endpoint is unavailable.
 */
export const downloadOrderReceiptPdf = async ({
  orderId,
  authToken,
  receiptToken,
  guestEmail,
  fallbackData,
}: DownloadOrderReceiptPdfOptions): Promise<{ source: "backend" | "fallback"; filename: string }> => {
  const defaultFilename = `Receipt_Order_${orderId}.pdf`;

  try {
    const baseUrl = getBaseUrl().replace(/\/+$/, "");
    const params = new URLSearchParams();
    if (receiptToken) params.set("token", receiptToken);
    if (guestEmail) params.set("email", guestEmail);
    const query = params.toString() ? `?${params.toString()}` : "";
    const endpoint = `${baseUrl}/cart/orders/${encodeURIComponent(String(orderId))}/receipt-pdf/${query}`;

    const headers: Record<string, string> = {
      Accept: "application/pdf, */*",
    };
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }

    let res = await fetch(endpoint, {
      method: "GET",
      headers,
    });

    // If a stale Bearer cookie caused 401 while we have a guest receiptToken or email, retry without Authorization
    if (res.status === 401 && authToken && (receiptToken || guestEmail)) {
      res = await fetch(endpoint, {
        method: "GET",
        headers: { Accept: "application/pdf, */*" },
      });
    }

    if (res.ok) {
      const contentType = res.headers.get("content-type") || "";
      const blob = await res.blob();
      if (blob.size > 0 && (contentType.includes("pdf") || contentType.includes("octet-stream"))) {
        let filename = defaultFilename;
        const disposition = res.headers.get("content-disposition") || "";
        const match = disposition.match(/filename="?([^"]+)"?/i);
        if (match?.[1]) {
          filename = match[1];
        }
        triggerPdfBlobDownload(blob, filename);
        return { source: "backend", filename };
      }
    }
  } catch (err) {
    console.warn("Backend receipt PDF download unavailable, using client PDF fallback:", err);
  }

  const fallbackBlob = buildFallbackReceiptPdfBlob(fallbackData);
  triggerPdfBlobDownload(fallbackBlob, defaultFilename);
  return { source: "fallback", filename: defaultFilename };
};
