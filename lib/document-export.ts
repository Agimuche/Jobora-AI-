'use client';

import { jsPDF } from 'jspdf';
import { Document, Packer, Paragraph, TextRun, HeadingLevel } from 'docx';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportMarkdownToPdf(title: string, markdown: string, fileName: string) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 48;
  const maxWidth = pageWidth - margin * 2;
  let y = 52;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 48) {
      doc.addPage();
      y = 52;
    }
  };

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  const titleLines = doc.splitTextToSize(title, maxWidth) as string[];
  for (const line of titleLines) {
    ensureSpace(22);
    doc.text(line, margin, y);
    y += 22;
  }
  y += 6;
  doc.setDrawColor(203, 213, 225);
  doc.line(margin, y, pageWidth - margin, y);
  y += 18;

  const lines = markdown.split(/\r?\n/);
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      y += 8;
      continue;
    }

    if (trimmed.startsWith('## ')) {
      ensureSpace(24);
      y += 6;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(30, 64, 175);
      doc.text(trimmed.replace(/^##\s+/, ''), margin, y);
      y += 16;
    } else if (trimmed.startsWith('# ')) {
      ensureSpace(26);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(15, 23, 42);
      doc.text(trimmed.replace(/^#\s+/, ''), margin, y);
      y += 18;
    } else if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(51, 65, 85);
      const bulletText = `• ${trimmed.slice(2).replace(/\*\*/g, '')}`;
      const wrapped = doc.splitTextToSize(bulletText, maxWidth - 10) as string[];
      for (const w of wrapped) {
        ensureSpace(14);
        doc.text(w, margin + 8, y);
        y += 14;
      }
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(51, 65, 85);
      const clean = trimmed.replace(/\*\*/g, '');
      const wrapped = doc.splitTextToSize(clean, maxWidth) as string[];
      for (const w of wrapped) {
        ensureSpace(14);
        doc.text(w, margin, y);
        y += 14;
      }
    }
  }

  const pdfBlob = doc.output('blob');
  triggerDownload(pdfBlob, fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`);
}

export async function exportMarkdownToDocx(title: string, markdown: string, fileName: string) {
  const children: Paragraph[] = [
    new Paragraph({
      text: title,
      heading: HeadingLevel.TITLE,
      spacing: { after: 200 },
    }),
  ];

  const lines = markdown.split(/\r?\n/);
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      children.push(new Paragraph({ text: '' }));
      continue;
    }

    if (trimmed.startsWith('# ')) {
      children.push(
        new Paragraph({
          text: trimmed.replace(/^#\s+/, ''),
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 180, after: 80 },
        })
      );
    } else if (trimmed.startsWith('## ')) {
      children.push(
        new Paragraph({
          text: trimmed.replace(/^##\s+/, ''),
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 160, after: 60 },
        })
      );
    } else if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      children.push(
        new Paragraph({
          children: [new TextRun(trimmed.slice(2).replace(/\*\*/g, ''))],
          bullet: { level: 0 },
          spacing: { after: 60 },
        })
      );
    } else {
      children.push(
        new Paragraph({
          children: [new TextRun(trimmed.replace(/\*\*/g, ''))],
          spacing: { after: 80 },
        })
      );
    }
  }

  const doc = new Document({
    sections: [{ children }],
  });

  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, fileName.endsWith('.docx') ? fileName : `${fileName}.docx`);
}

export function exportRowsToCsv(
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>,
  fileName: string
) {
  const escape = (val: unknown) => {
    const str = val == null ? '' : String(val);
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [
    headers.map(escape).join(','),
    ...rows.map((row) => row.map(escape).join(',')),
  ].join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, fileName.endsWith('.csv') ? fileName : `${fileName}.csv`);
}

export function exportJsonFile(data: unknown, fileName: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  triggerDownload(blob, fileName.endsWith('.json') ? fileName : `${fileName}.json`);
}
