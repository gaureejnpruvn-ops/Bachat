import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import { formatDateDDMMYYYY, todayISO } from './formatters';

export interface ExportColumn {
  header: string;
  key: string;
  align?: 'left' | 'right';
}

/**
 * Exports tabular data to a genuine .xlsx Excel workbook
 */
export function exportToExcel(
  filename: string,
  sheetName: string,
  columns: ExportColumn[],
  rows: Array<Record<string, string | number>>
): void {
  const headerRow = columns.map((c) => c.header);
  const dataRows = rows.map((row) => columns.map((c) => row[c.key] ?? ''));
  const worksheet = XLSX.utils.aoa_to_sheet([headerRow, ...dataRows]);
  worksheet['!cols'] = columns.map((c) => ({
    wch: Math.max(c.header.length + 4, 16),
  }));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
  XLSX.writeFile(workbook, `${filename}_${formatDateDDMMYYYY(todayISO())}.xlsx`);
}

/**
 * Renders Marathi Unicode tables cleanly using browser Canvas font shaping
 * and embeds crisp high-DPI pages into a genuine downloadable PDF file.
 */
export function exportToPDF(params: {
  filename: string;
  title: string;
  subtitle: string;
  groupName: string;
  columns: ExportColumn[];
  rows: Array<Record<string, string | number>>;
  summaryLines?: string[];
  lang?: 'mr' | 'en';
}): void {
  const { filename, title, subtitle, groupName, columns, rows, summaryLines = [], lang = 'mr' } = params;
  const isEn = lang === 'en';

  const pageW = 1240;
  const pageH = 1754; // A4 @ ~150dpi
  const margin = 56;
  const contentW = pageW - margin * 2;
  const rowH = 38;
  const headerH = 44;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });

  const renderPage = (pageRows: Array<Record<string, string | number>>, pageNum: number, totalPages: number, isFirst: boolean, isLast: boolean) => {
    const canvas = document.createElement('canvas');
    canvas.width = pageW;
    canvas.height = pageH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, pageW, pageH);

    // Top emerald accent bar
    ctx.fillStyle = '#065f46';
    ctx.fillRect(0, 0, pageW, 14);

    let y = 58;

    // Header block
    ctx.fillStyle = '#065f46';
    ctx.font = '700 28px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';
    ctx.fillText(groupName || (isEn ? 'BACHAT' : 'बचत (BACHAT)'), margin, y);

    ctx.fillStyle = '#475569';
    ctx.font = '500 16px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(
      isEn
        ? `Date: ${formatDateDDMMYYYY(todayISO())}  |  Page ${pageNum} / ${totalPages}`
        : `दिनांक: ${formatDateDDMMYYYY(todayISO())}  |  पृष्ठ ${pageNum} / ${totalPages}`,
      pageW - margin,
      y
    );
    ctx.textAlign = 'left';

    y += 32;
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 22px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';
    ctx.fillText(title, margin, y);

    y += 24;
    ctx.fillStyle = '#64748b';
    ctx.font = '400 15px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';
    ctx.fillText(subtitle, margin, y);

    y += 18;
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(margin, y);
    ctx.lineTo(pageW - margin, y);
    ctx.stroke();

    y += 20;

    if (isFirst && summaryLines.length > 0) {
      ctx.fillStyle = '#f0fdf4';
      ctx.strokeStyle = '#bbf7d0';
      const boxH = summaryLines.length * 24 + 20;
      ctx.fillRect(margin, y, contentW, boxH);
      ctx.strokeRect(margin, y, contentW, boxH);
      ctx.fillStyle = '#065f46';
      ctx.font = '600 15px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';
      summaryLines.forEach((line, idx) => {
        ctx.fillText(line, margin + 16, y + 26 + idx * 24);
      });
      y += boxH + 18;
    }

    // Table Header
    const colW = contentW / columns.length;
    ctx.fillStyle = '#065f46';
    ctx.fillRect(margin, y, contentW, headerH);
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 14px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';

    columns.forEach((col, i) => {
      const x = col.align === 'right' ? margin + (i + 1) * colW - 10 : margin + i * colW + 10;
      ctx.textAlign = col.align === 'right' ? 'right' : 'left';
      ctx.fillText(String(col.header).slice(0, 24), x, y + 27);
    });

    y += headerH;

    // Rows
    pageRows.forEach((row, rIdx) => {
      ctx.fillStyle = rIdx % 2 === 0 ? '#ffffff' : '#f8fafc';
      ctx.fillRect(margin, y, contentW, rowH);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(margin, y + rowH);
      ctx.lineTo(pageW - margin, y + rowH);
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.font = '400 14px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';

      columns.forEach((col, i) => {
        const val = String(row[col.key] ?? '-');
        const x = col.align === 'right' ? margin + (i + 1) * colW - 10 : margin + i * colW + 10;
        ctx.textAlign = col.align === 'right' ? 'right' : 'left';
        ctx.fillText(val.slice(0, 28), x, y + 24);
      });

      y += rowH;
    });

    if (isLast) {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#64748b';
      ctx.font = '400 13px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';
      ctx.fillText(
        isEn
          ? 'BACHAT — Our Savings, Our Responsibility! | System Generated Report'
          : 'बचत (BACHAT) — आपली बचत, आपली जबाबदारी! | संगणकीय प्रत',
        margin,
        pageH - 36
      );
    }

    const imgData = canvas.toDataURL('image/png');
    if (pageNum > 1) doc.addPage();
    doc.addImage(imgData, 'PNG', 0, 0, 595.28, 841.89);
  };

  const rowsPerFirstPage = summaryLines.length > 0 ? 28 : 34;
  const rowsPerLaterPage = 34;
  const chunks: Array<Array<Record<string, string | number>>> = [];
  if (rows.length === 0) {
    chunks.push([]);
  } else {
    let idx = 0;
    chunks.push(rows.slice(0, rowsPerFirstPage));
    idx = rowsPerFirstPage;
    while (idx < rows.length) {
      chunks.push(rows.slice(idx, idx + rowsPerLaterPage));
      idx += rowsPerLaterPage;
    }
  }

  chunks.forEach((chunk, idx) => {
    renderPage(chunk, idx + 1, chunks.length, idx === 0, idx === chunks.length - 1);
  });

  doc.save(`${filename}_${formatDateDDMMYYYY(todayISO())}.pdf`);
}

/**
 * Generates a dedicated single-page PDF Payment Receipt in Marathi or English
 */
export function exportReceiptPDF(params: {
  groupName: string;
  groupAddress: string;
  receiptNo: string;
  receiptTitle: string;
  date: string;
  memberCode: string;
  memberName: string;
  amountFormatted: string;
  paymentMode: string;
  referenceNo: string;
  details: Array<{ label: string; value: string }>;
  lang?: 'mr' | 'en';
}): void {
  const isEn = params.lang === 'en';
  const pageW = 1000;
  const pageH = 720;
  const canvas = document.createElement('canvas');
  canvas.width = pageW;
  canvas.height = pageH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, pageW, pageH);

  ctx.strokeStyle = '#065f46';
  ctx.lineWidth = 4;
  ctx.strokeRect(24, 24, pageW - 48, pageH - 48);

  ctx.fillStyle = '#065f46';
  ctx.fillRect(24, 24, pageW - 48, 96);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 28px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(params.groupName || (isEn ? 'BACHAT' : 'बचत (BACHAT)'), 52, 68);
  ctx.font = '400 15px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    params.groupAddress || (isEn ? 'Our Savings, Our Responsibility!' : 'आपली बचत, आपली जबाबदारी!'),
    52,
    98
  );

  ctx.textAlign = 'right';
  ctx.font = '700 20px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(params.receiptTitle, pageW - 52, 68);
  ctx.font = '500 15px "JetBrains Mono", monospace';
  ctx.fillText(`${isEn ? 'Receipt No.:' : 'पावती क्र.:'} ${params.receiptNo}`, pageW - 52, 98);
  ctx.textAlign = 'left';

  let y = 166;
  ctx.fillStyle = '#0f172a';
  ctx.font = '600 18px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`${isEn ? 'Member' : 'सदस्य'}: ${params.memberName} (${params.memberCode})`, 52, y);
  ctx.textAlign = 'right';
  ctx.fillText(`${isEn ? 'Date' : 'दिनांक'}: ${formatDateDDMMYYYY(params.date)}`, pageW - 52, y);
  ctx.textAlign = 'left';

  y += 24;
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(52, y);
  ctx.lineTo(pageW - 52, y);
  ctx.stroke();

  y += 38;
  ctx.fillStyle = '#ecfdf5';
  ctx.fillRect(52, y - 24, pageW - 104, 62);
  ctx.fillStyle = '#065f46';
  ctx.font = '700 24px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`${isEn ? 'Amount Received' : 'प्राप्त रक्कम'}: ${params.amountFormatted}`, 72, y + 14);
  ctx.textAlign = 'right';
  ctx.font = '500 16px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `${isEn ? 'Mode' : 'माध्यम'}: ${params.paymentMode} | ${isEn ? 'Ref' : 'संदर्भ'}: ${params.referenceNo || '-'}`,
    pageW - 72,
    y + 14
  );
  ctx.textAlign = 'left';

  y += 74;
  params.details.forEach((d) => {
    ctx.fillStyle = '#475569';
    ctx.font = '500 16px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';
    ctx.fillText(d.label, 56, y);
    ctx.fillStyle = '#0f172a';
    ctx.font = '600 16px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';
    ctx.fillText(d.value, 320, y);
    y += 34;
  });

  ctx.fillStyle = '#64748b';
  ctx.font = '400 14px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    isEn
      ? 'Authorized Digital Receipt — BACHAT'
      : 'अधिकृत स्वाक्षरी / डिजिटल पावती — बचत (BACHAT)',
    52,
    pageH - 54
  );

  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: [720, 518] });
  doc.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, 720, 518);
  doc.save(`Receipt_${params.receiptNo}.pdf`);
}

/**
 * Generates an official PDF Payment Receipt for verified member payment submissions.
 * Must only be called after approval and successful accounting posting.
 */
export function exportVerifiedPaymentReceiptPDF(params: {
  groupName: string;
  groupAddress: string;
  receiptNo: string;
  memberCode: string;
  memberName: string;
  paymentMonthLabel: string;
  paymentDate: string;
  savingsFormatted: string;
  principalFormatted: string;
  interestFormatted: string;
  otherChargesFormatted: string;
  totalFormatted: string;
  transactionId: string;
  paymentMode: string;
  verifiedBy: string;
  approvalDate: string;
  paymentRefNo?: string;
  lang?: 'mr' | 'en';
}): void {
  const isEn = params.lang === 'en';
  const pageW = 1040;
  const pageH = 780;
  const canvas = document.createElement('canvas');
  canvas.width = pageW;
  canvas.height = pageH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, pageW, pageH);

  // Outer border
  ctx.strokeStyle = '#065f46';
  ctx.lineWidth = 4;
  ctx.strokeRect(24, 24, pageW - 48, pageH - 48);

  // Header band
  ctx.fillStyle = '#065f46';
  ctx.fillRect(24, 24, pageW - 48, 102);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 28px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';
  ctx.fillText('बचत (BACHAT)', 52, 64);
  ctx.font = '500 15px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(params.groupName || 'आपली बचत, आपली जबाबदारी!', 52, 92);
  ctx.font = '400 13px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(params.groupAddress || '', 52, 114);

  ctx.textAlign = 'right';
  ctx.font = '700 19px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(isEn ? 'OFFICIAL PAYMENT RECEIPT' : 'अधिकृत पेमेंट पावती', pageW - 52, 64);
  ctx.font = '600 15px "JetBrains Mono", monospace';
  ctx.fillText(`${isEn ? 'Receipt No' : 'पावती क्र.'}: ${params.receiptNo}`, pageW - 52, 92);
  ctx.font = '400 13px "JetBrains Mono", monospace';
  if (params.paymentRefNo) {
    ctx.fillText(`Ref: ${params.paymentRefNo}`, pageW - 52, 114);
  }
  ctx.textAlign = 'left';

  // Verified Badge
  ctx.fillStyle = '#ecfdf5';
  ctx.strokeStyle = '#10b981';
  ctx.lineWidth = 2;
  ctx.fillRect(52, 146, pageW - 104, 48);
  ctx.strokeRect(52, 146, pageW - 104, 48);

  ctx.fillStyle = '#047857';
  ctx.font = '700 20px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    isEn ? '✓ Payment Verified' : '✓ Payment Verified (पेमेंट सत्यापित व मंजूर)',
    72,
    177
  );
  ctx.textAlign = 'right';
  ctx.font = '600 15px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `${isEn ? 'Approval Date' : 'मंजुरी दिनांक'}: ${formatDateDDMMYYYY(params.approvalDate)}`,
    pageW - 72,
    177
  );
  ctx.textAlign = 'left';

  const rows: Array<[string, string]> = [
    [isEn ? 'Member ID' : 'सदस्य आयडी (Member ID)', params.memberCode],
    [isEn ? 'Member Name' : 'सदस्याचे नाव (Member Name)', params.memberName],
    [isEn ? 'Payment Month' : 'पेमेंट महिना (Payment Month)', params.paymentMonthLabel],
    [isEn ? 'Payment Date' : 'पेमेंट दिनांक (Payment Date)', formatDateDDMMYYYY(params.paymentDate)],
    [isEn ? 'Monthly Savings Amount' : 'मासिक बचत रक्कम (Savings)', params.savingsFormatted],
    [isEn ? 'Loan Principal Repaid' : 'कर्ज मुद्दल परतफेड (Principal Repaid)', params.principalFormatted],
    [isEn ? 'Loan Interest Paid' : 'कर्ज व्याज (Interest Paid)', params.interestFormatted],
    [isEn ? 'Other Charges' : 'इतर शुल्क (Other Charges)', params.otherChargesFormatted],
    [isEn ? 'Transaction ID / UTR' : 'ट्रान्झॅक्शन आयडी / UTR', params.transactionId || '-'],
    [isEn ? 'Payment Mode' : 'पेमेंट माध्यम (Mode)', params.paymentMode],
    [isEn ? 'Verified By' : 'सत्यापित करणारे (Verified By)', params.verifiedBy],
  ];

  let y = 232;
  rows.forEach(([label, val], idx) => {
    if (idx % 2 === 0) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(52, y - 22, pageW - 104, 34);
    }
    ctx.fillStyle = '#475569';
    ctx.font = '500 15px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';
    ctx.fillText(label, 68, y);

    ctx.fillStyle = '#0f172a';
    ctx.font = '600 15px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';
    ctx.fillText(val, 420, y);
    y += 36;
  });

  // Total Paid highlight bar
  y += 10;
  ctx.fillStyle = '#065f46';
  ctx.fillRect(52, y - 26, pageW - 104, 54);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 20px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(isEn ? 'Total Approved Amount' : 'एकूण मंजूर रक्कम (Total Amount)', 72, y + 7);
  ctx.textAlign = 'right';
  ctx.font = '700 24px "JetBrains Mono", monospace';
  ctx.fillText(params.totalFormatted, pageW - 72, y + 9);
  ctx.textAlign = 'left';

  // Footer
  ctx.fillStyle = '#64748b';
  ctx.font = '400 13px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    isEn
      ? 'BACHAT — Our Savings, Our Responsibility! | Digitally Verified & Accounting Posted'
      : 'बचत (BACHAT) — आपली बचत, आपली जबाबदारी! | अधिकृत व खात्यात नोंदवलेली डिजिटल पावती',
    52,
    pageH - 46
  );

  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: [740, 555] });
  doc.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, 740, 555);
  doc.save(`Bachat_Receipt_${params.receiptNo}.pdf`);
}
