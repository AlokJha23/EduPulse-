import { jsPDF } from 'jspdf';
import { AdmitCardScheduleRow } from '../types';
import { hexToRgbTuple } from './schoolBranding';

async function loadImageAsPngDataUrl(src?: string, preserveAlpha = false): Promise<string | null> {
  if (!src || typeof window === 'undefined') return null;
  if (src.startsWith('data:image/png')) return src;
  return new Promise<string | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = preserveAlpha ? 220 : 140;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        if (!preserveAlpha) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, size, size);
        } else {
          ctx.clearRect(0, 0, size, size);
        }
        const pad = preserveAlpha ? 4 : 8;
        const scale = Math.min((size - pad) / (img.width || size), (size - pad) / (img.height || size));
        const w = (img.width || size) * scale;
        const h = (img.height || size) * scale;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawDocumentWatermark(doc: jsPDF, watermarkText?: string) {
  const txt = (watermarkText || '').trim().toUpperCase();
  if (!txt) return;
  doc.setTextColor(238, 236, 242);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(34);
  doc.text(txt.slice(0, 28), 105, 165, { align: 'center', angle: 35 } as any);
}

function drawVerificationMatrix(doc: jsPDF, seed: string, x: number, y: number, size: number) {
  const cells = 7;
  const cellSize = size / cells;
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(255, 255, 255);
  doc.rect(x - 1, y - 1, size + 2, size + 2, 'FD');

  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  doc.setFillColor(15, 23, 42);
  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      const isCorner = (r < 2 && c < 2) || (r < 2 && c >= cells - 2) || (r >= cells - 2 && c < 2);
      const bit = ((hash >>> ((r * cells + c) % 24)) & 1) === 1;
      if (isCorner || bit) {
        doc.rect(x + c * cellSize, y + r * cellSize, cellSize - 0.3, cellSize - 0.3, 'F');
      }
    }
  }
}

export interface PrintableStudentCardInfo {
  name: string;
  student_id: string;
  roll_number: string;
  class_name: string;
  section: string;
  batch_name?: string;
  parent_name?: string;
  parent_phone?: string;
  dob?: string;
  blood_group?: string;
  address?: string;
  profile_photo?: string;
}

export interface SchoolBrandInfo {
  academy_name: string;
  academy_code?: string;
  academy_logo?: string;
  principal_name?: string;
  contact_phone?: string;
  address?: string;
  branding_accent_color?: string;
  principal_signature_png?: string;
  official_stamp_png?: string;
  watermark_text?: string;
}

export async function generateStudentIdCardsPDF(
  students: PrintableStudentCardInfo[],
  school: SchoolBrandInfo
) {
  if (!students.length) return;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const [logoPng, stampPng, sigPng] = await Promise.all([
    loadImageAsPngDataUrl(school.academy_logo, false),
    loadImageAsPngDataUrl(school.official_stamp_png, true),
    loadImageAsPngDataUrl(school.principal_signature_png, true),
  ]);
  const [r, g, b] = hexToRgbTuple(school.branding_accent_color, [89, 33, 62]);

  const cardW = 88;
  const cardH = 56;
  const marginX = 14;
  const marginY = 14;
  const gapX = 6;
  const gapY = 8;

  for (let idx = 0; idx < students.length; idx++) {
    const slot = idx % 8; // 2 cols x 4 rows per A4 page
    if (idx > 0 && slot === 0) {
      doc.addPage();
    }
    const col = slot % 2;
    const row = Math.floor(slot / 2);
    const x = marginX + col * (cardW + gapX);
    const y = marginY + row * (cardH + gapY);

    const st = students[idx];
    const photoPng = await loadImageAsPngDataUrl(st.profile_photo, false);

    // Card frame
    doc.setDrawColor(148, 163, 184);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(x, y, cardW, cardH, 3, 3, 'FD');

    // Subtle Watermark inside card if configured
    if (school.watermark_text) {
      doc.setTextColor(242, 240, 245);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.text(school.watermark_text.toUpperCase().slice(0, 20), x + cardW / 2, y + 34, { align: 'center' });
    }

    // Header band with school's custom accent color
    doc.setFillColor(r, g, b);
    doc.roundedRect(x, y, cardW, 13, 3, 3, 'F');
    doc.rect(x, y + 8, cardW, 5, 'F');

    if (logoPng) {
      try {
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(x + 3, y + 2, 9, 9, 1.5, 1.5, 'F');
        doc.addImage(logoPng, 'PNG', x + 3.5, y + 2.5, 8, 8);
      } catch {
        // ignore logo errors
      }
    }

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text((school.academy_name || 'ACADEMIQ SCHOOL').slice(0, 32).toUpperCase(), x + (logoPng ? 14 : 4), y + 6.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    doc.text('OFFICIAL STUDENT IDENTITY CARD', x + (logoPng ? 14 : 4), y + 10.5);

    // Photo Box
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(241, 245, 249);
    doc.roundedRect(x + 4, y + 16, 20, 23, 2, 2, 'FD');
    if (photoPng) {
      try {
        doc.addImage(photoPng, 'PNG', x + 4.5, y + 16.5, 19, 22);
      } catch {
        doc.setTextColor(100, 116, 139);
        doc.setFontSize(11);
        doc.setFont('helvetica', 'bold');
        doc.text((st.name || 'S').charAt(0).toUpperCase(), x + 14, y + 29, { align: 'center' });
      }
    } else {
      doc.setTextColor(r, g, b);
      doc.setFontSize(12);
      doc.setFont('helvetica', 'bold');
      doc.text((st.name || 'S').charAt(0).toUpperCase(), x + 14, y + 29, { align: 'center' });
    }

    // Student details
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text((st.name || 'Student').slice(0, 24), x + 27, y + 20);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(71, 85, 105);
    doc.text(`ID: ${st.student_id || 'N/A'}  |  Roll: #${st.roll_number || 'N/A'}`, x + 27, y + 24.5);
    doc.text(`Class: ${st.class_name} - Sec ${st.section}`, x + 27, y + 28.5);
    doc.text(`Guardian: ${(st.parent_name || 'N/A').slice(0, 22)}`, x + 27, y + 32.5);
    doc.text(`Contact: ${st.parent_phone || 'N/A'}`, x + 27, y + 36.5);
    if (st.blood_group || st.dob) {
      doc.text(
        `${st.dob ? `DOB: ${st.dob}` : ''}${st.dob && st.blood_group ? ' • ' : ''}${st.blood_group ? `Blood: ${st.blood_group}` : ''}`,
        x + 27,
        y + 40.5
      );
    }

    // Official Round Stamp (if configured) placed near verification matrix
    if (stampPng) {
      try {
        doc.addImage(stampPng, 'PNG', x + cardW - 29, y + 31, 12, 12);
      } catch {
        // ignore
      }
    }

    // Verification matrix on right
    drawVerificationMatrix(doc, `${st.student_id}-${school.academy_code || 'ACAD'}`, x + cardW - 16, y + 28, 12);

    // Footer strip
    doc.setFillColor(248, 250, 252);
    doc.rect(x + 0.5, y + cardH - 9, cardW - 1, 8.5, 'F');

    // Principal signature PNG tucked neatly above signatory title
    if (sigPng) {
      try {
        doc.addImage(sigPng, 'PNG', x + cardW - 24, y + cardH - 12.5, 18, 6.5);
      } catch {
        // ignore
      }
    }

    doc.setTextColor(100, 116, 139);
    doc.setFontSize(5.8);
    doc.text(
      school.contact_phone ? `Helpline: ${school.contact_phone}` : `Code: ${school.academy_code || 'VERIFIED'}`,
      x + 4,
      y + cardH - 3.5
    );
    doc.setFont('helvetica', 'bold');
    doc.text(school.principal_name ? `Principal: ${school.principal_name}` : 'Authorized Signatory', x + cardW - 4, y + cardH - 3.5, {
      align: 'right',
    });
  }

  const fileSlug = students.length === 1 ? students[0].name.replace(/\s+/g, '_') : 'Batch';
  doc.save(`${fileSlug}_Student_ID_Card.pdf`);
}

export async function generateAdmitCardPDF(params: {
  student: PrintableStudentCardInfo;
  school: SchoolBrandInfo;
  exam_name: string;
  center_name?: string;
  reporting_time?: string;
  instructions?: string;
  schedule: AdmitCardScheduleRow[];
}) {
  const { student, school, exam_name, center_name, reporting_time, instructions, schedule } = params;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const [logoPng, photoPng, stampPng, sigPng] = await Promise.all([
    loadImageAsPngDataUrl(school.academy_logo, false),
    loadImageAsPngDataUrl(student.profile_photo, false),
    loadImageAsPngDataUrl(school.official_stamp_png, true),
    loadImageAsPngDataUrl(school.principal_signature_png, true),
  ]);
  const [r, g, b] = hexToRgbTuple(school.branding_accent_color, [89, 33, 62]);

  // Faint Background Watermark
  drawDocumentWatermark(doc, school.watermark_text || school.academy_code);

  // Header
  doc.setFillColor(r, g, b);
  doc.rect(0, 0, 210, 34, 'F');

  if (logoPng) {
    try {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(14, 6, 22, 22, 3, 3, 'F');
      doc.addImage(logoPng, 'PNG', 15, 7, 20, 20);
    } catch {
      // ignore
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text((school.academy_name || 'ACADEMIQ ACADEMY').toUpperCase(), 105, 14, { align: 'center' });
  doc.setFontSize(10.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`EXAMINATION ADMIT CARD / HALL TICKET — ${exam_name.toUpperCase()}`, 105, 23, { align: 'center' });
  if (school.address) {
    doc.setFontSize(8);
    doc.text(school.address.slice(0, 75), 105, 29, { align: 'center' });
  }

  // Candidate Detail Box
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(14, 42, 182, 46, 3, 3, 'FD');

  // Photo inside box
  doc.setDrawColor(148, 163, 184);
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(160, 47, 30, 35, 2, 2, 'FD');
  if (photoPng) {
    try {
      doc.addImage(photoPng, 'PNG', 161, 48, 28, 33);
    } catch {
      doc.setTextColor(100, 116, 139);
      doc.setFontSize(9);
      doc.text('PHOTO', 175, 66, { align: 'center' });
    }
  } else {
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(8);
    doc.text('PASSPORT\nPHOTO', 175, 63, { align: 'center' });
  }

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  const rows: Array<[string, string]> = [
    ['Candidate Name:', student.name],
    ['Student ID / Roll No:', `${student.student_id}  (Roll #${student.roll_number})`],
    ['Class & Section:', `${student.class_name} - Section ${student.section}`],
    ['Father / Guardian:', student.parent_name || 'N/A'],
    ['Exam Center:', center_name || school.academy_name || 'Main Campus'],
    ['Reporting Time:', reporting_time || '09:00 AM'],
  ];

  let y = 50;
  rows.forEach(([label, val]) => {
    doc.setFont('helvetica', 'bold');
    doc.text(label, 19, y);
    doc.setFont('helvetica', 'normal');
    doc.text(String(val).slice(0, 45), 62, y);
    y += 6.5;
  });

  // Exam Timetable Table
  let tableY = 98;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('Examination Date Sheet & Subject Schedule', 14, tableY);
  tableY += 5;

  doc.setFillColor(r, g, b);
  doc.rect(14, tableY, 182, 9, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(9);
  doc.text('SUBJECT', 18, tableY + 6);
  doc.text('EXAM DATE', 95, tableY + 6);
  doc.text('TIMING', 140, tableY + 6);
  doc.text('INVIGILATOR SIGN', 168, tableY + 6);

  tableY += 9;
  doc.setTextColor(30, 41, 59);
  doc.setFont('helvetica', 'normal');
  const safeSchedule = schedule && schedule.length > 0 ? schedule : [{ subject: 'As per School Notice', date: 'TBA', time: reporting_time || '09:30 AM' }];
  safeSchedule.forEach((row, i) => {
    if (i % 2 === 0) {
      doc.setFillColor(248, 250, 252);
      doc.rect(14, tableY, 182, 9, 'F');
    }
    doc.setDrawColor(226, 232, 240);
    doc.rect(14, tableY, 182, 9, 'S');
    doc.text(String(row.subject || '').slice(0, 32), 18, tableY + 6);
    doc.text(String(row.date || ''), 95, tableY + 6);
    doc.text(String(row.time || ''), 140, tableY + 6);
    doc.text('_____________', 168, tableY + 6);
    tableY += 9;
  });

  // Instructions
  tableY += 10;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('Important Candidate Instructions:', 14, tableY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const instrLines = doc.splitTextToSize(
    instructions ||
      '1. Carry this printed Admit Card along with your School ID Card to the examination hall.\n2. Reach the examination center at least 30 minutes prior to the reporting time.\n3. Electronic gadgets, calculators, or smartwatches are strictly prohibited unless permitted.',
    180
  );
  doc.text(instrLines, 14, tableY + 6);

  // Signatures, Official Round Seal & verification matrix
  drawVerificationMatrix(doc, `ADMIT-${student.student_id}-${exam_name}`, 14, 242, 18);

  if (stampPng) {
    try {
      doc.addImage(stampPng, 'PNG', 128, 231, 24, 24);
    } catch {
      // ignore
    }
  }
  if (sigPng) {
    try {
      doc.addImage(sigPng, 'PNG', 150, 239, 38, 15);
    } catch {
      // ignore
    }
  }

  doc.setDrawColor(148, 163, 184);
  doc.line(70, 256, 125, 256);
  doc.line(142, 256, 196, 256);
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  doc.text('Candidate Signature', 97, 261, { align: 'center' });
  doc.text(school.principal_name ? `Controller / Principal (${school.principal_name})` : 'Controller of Examinations', 169, 261, {
    align: 'center',
  });

  doc.save(`${student.name.replace(/\s+/g, '_')}_Admit_Card.pdf`);
}

export async function generateParentWeeklySummaryPDF(report: {
  student_name: string;
  student_id: string;
  roll_number: string;
  class_name: string;
  section: string;
  parent_name?: string;
  school_name: string;
  school_logo?: string;
  branding_accent_color?: string;
  principal_signature_png?: string;
  official_stamp_png?: string;
  watermark_text?: string;
  principal_name?: string;
  attendance_percentage: number;
  weekly_present: number;
  weekly_total: number;
  assignments_completed: number;
  assignments_total: number;
  avg_marks_percentage: number;
  cbt_avg_percentage: number;
  latest_rank?: number | null;
  recent_marks: Array<{ subject: string; exam_name: string; obtained: number; max: number; grade: string }>;
  recent_tests: Array<{ title: string; score: number; max: number; percentage: number; rank?: number }>;
}) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const [logoPng, stampPng, sigPng] = await Promise.all([
    loadImageAsPngDataUrl(report.school_logo, false),
    loadImageAsPngDataUrl(report.official_stamp_png, true),
    loadImageAsPngDataUrl(report.principal_signature_png, true),
  ]);
  const [r, g, b] = hexToRgbTuple(report.branding_accent_color, [89, 33, 62]);

  drawDocumentWatermark(doc, report.watermark_text);

  doc.setFillColor(r, g, b);
  doc.rect(0, 0, 210, 34, 'F');
  if (logoPng) {
    try {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(14, 6, 22, 22, 3, 3, 'F');
      doc.addImage(logoPng, 'PNG', 15, 7, 20, 20);
    } catch {
      // ignore
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text((report.school_name || 'ACADEMIQ SCHOOL').toUpperCase(), 105, 14, { align: 'center' });
  doc.setFontSize(10.5);
  doc.setFont('helvetica', 'normal');
  doc.text('PARENT WEEKLY ACADEMIC & ATTENDANCE SUMMARY', 105, 23, { align: 'center' });

  doc.setTextColor(15, 23, 42);
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(14, 42, 182, 28, 3, 3, 'FD');

  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.text(`Student: ${report.student_name} (${report.student_id})`, 18, 50);
  doc.text(`Parent / Guardian: ${report.parent_name || 'Parent'}`, 18, 57);
  doc.setFont('helvetica', 'normal');
  doc.text(`Class: ${report.class_name} - Sec ${report.section} | Roll #${report.roll_number}`, 18, 64);
  doc.text(`Report Date: ${new Date().toLocaleDateString()}`, 145, 50);

  // KPI Boxes
  const kpis = [
    { label: 'Attendance', val: `${report.attendance_percentage}% (${report.weekly_present}/${report.weekly_total} 7d)` },
    { label: 'Homework Done', val: `${report.assignments_completed} / ${report.assignments_total}` },
    { label: 'Avg Exam Marks', val: `${report.avg_marks_percentage}%` },
    { label: 'CBT Avg / Rank', val: `${report.cbt_avg_percentage}%${report.latest_rank ? ` (#${report.latest_rank})` : ''}` },
  ];
  let kx = 14;
  kpis.forEach((k) => {
    doc.setFillColor(241, 245, 249);
    doc.roundedRect(kx, 76, 43, 20, 2, 2, 'F');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(k.label.toUpperCase(), kx + 3, 82);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(k.val, kx + 3, 91);
    doc.setFont('helvetica', 'normal');
    kx += 46;
  });

  let y = 108;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Recent Academic Marks', 14, y);
  y += 6;
  doc.setFontSize(9);
  if (!report.recent_marks.length) {
    doc.setFont('helvetica', 'normal');
    doc.text('No recent exam marks recorded.', 14, y);
    y += 8;
  } else {
    report.recent_marks.slice(0, 6).forEach((m) => {
      doc.setFont('helvetica', 'bold');
      doc.text(`${m.subject} (${m.exam_name})`, 14, y);
      doc.setFont('helvetica', 'normal');
      doc.text(`${m.obtained}/${m.max} • Grade ${m.grade}`, 130, y);
      y += 6.5;
    });
  }

  y += 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Recent CBT Test Scores & Rank', 14, y);
  y += 6;
  doc.setFontSize(9);
  if (!report.recent_tests.length) {
    doc.setFont('helvetica', 'normal');
    doc.text('No CBT tests completed yet.', 14, y);
  } else {
    report.recent_tests.slice(0, 6).forEach((t) => {
      doc.setFont('helvetica', 'bold');
      doc.text(t.title, 14, y);
      doc.setFont('helvetica', 'normal');
      doc.text(`${t.score}/${t.max} (${t.percentage}%)${t.rank ? ` • Rank #${t.rank}` : ''}`, 130, y);
      y += 6.5;
    });
  }

  // Official Stamp & Principal Signature above footer
  if (stampPng) {
    try {
      doc.addImage(stampPng, 'PNG', 124, 240, 24, 24);
    } catch {
      // ignore
    }
  }
  if (sigPng) {
    try {
      doc.addImage(sigPng, 'PNG', 148, 246, 38, 15);
    } catch {
      // ignore
    }
  }
  if (stampPng || sigPng) {
    doc.setDrawColor(148, 163, 184);
    doc.line(144, 263, 194, 263);
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(report.principal_name ? `Principal (${report.principal_name})` : 'Principal / Seal', 169, 268, {
      align: 'center',
    });
  }

  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(`Issued by ${report.school_name} • Read-Only Parent Weekly Summary`, 105, 282, { align: 'center' });

  doc.save(`${report.student_name.replace(/\s+/g, '_')}_Weekly_Parent_Report.pdf`);
}
