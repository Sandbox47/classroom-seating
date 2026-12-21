import { jsPDF } from 'jspdf';
import { DEFAULT_SETTINGS } from '../constants/settings';
import type {
  Classroom,
  ClassroomPerspective,
  SchoolClass,
  StudentProfile,
  TeacherProfile,
  WeeklySeatingPlan,
} from '../types/classroom';
import type { AppSettings } from '../types/schedule';
import {
  getCellWallType,
  getEffectiveFrontWallForPerspective,
  getTableOrientation,
  transformCoordForPerspective,
  transformRotationForPerspective,
} from './classroomGeometry';
import { formatReadableDate } from './exams';
import { sanitizePdfText } from './pdfExport';

export interface BuildSeatingPdfParams {
  plan: WeeklySeatingPlan;
  schoolClass: SchoolClass;
  classroom?: Classroom | null;
  teacher?: TeacherProfile | null;
  studentsById: Map<string, StudentProfile>;
  perspective: ClassroomPerspective;
  targetDateIso?: string;
  settings?: AppSettings;
}

export function buildSeatingPlanPdf(params: BuildSeatingPdfParams): jsPDF {
  const {
    plan,
    schoolClass,
    classroom,
    teacher,
    studentsById,
    perspective,
    targetDateIso,
    settings = DEFAULT_SETTINGS,
  } = params;

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: settings.pdfPaperSize,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const layout = plan.layoutSnapshot;
  const { nx, ny } = layout;

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  const titleText = schoolClass.shortCode
    ? `${schoolClass.name} (${schoolClass.shortCode})`
    : schoolClass.name;
  doc.text(sanitizePdfText(titleText), marginX, 14);

  const dateLabel = targetDateIso
    ? `Date: ${formatReadableDate(targetDateIso, {
        includeYear: true,
        dateFormat: settings.dateFormat,
        weekday: 'short',
      })}  |  Week of ${formatReadableDate(plan.weekStartDate, {
        includeYear: true,
        dateFormat: settings.dateFormat,
      })}`
    : `Week of ${formatReadableDate(plan.weekStartDate, {
        includeYear: true,
        dateFormat: settings.dateFormat,
      })}`;

  const roomName = classroom?.name ?? 'Classroom';
  const teacherName = teacher?.name ?? 'Unassigned';
  const povLabel =
    perspective === 'teacher-pov'
      ? "Teacher's Perspective (180 deg flipped)"
      : 'Standard View (Front at Top)';

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    sanitizePdfText(
      `Room: ${roomName}   |   Teacher: ${teacherName}   |   ${dateLabel}`
    ),
    marginX,
    20.5
  );
  doc.text(sanitizePdfText(povLabel), pageWidth - marginX, 14, {
    align: 'right',
  });

  // Grid bounds
  const gridCols = nx + 2;
  const gridRows = ny + 2;
  const topY = 29;
  const footerReserve = 18;
  const availW = pageWidth - marginX * 2;
  const availH = pageHeight - topY - footerReserve;
  const cellSize = Math.min(availW / gridCols, availH / gridRows, 24);

  const totalGridW = cellSize * gridCols;
  const totalGridH = cellSize * gridRows;
  const originX = (pageWidth - totalGridW) / 2;
  const originY = topY + (availH - totalGridH) / 2;

  // Front wall label
  const effectiveFront = getEffectiveFrontWallForPerspective(
    layout.frontWall,
    perspective
  );
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(5, 150, 105);
  if (effectiveFront === 'top') {
    doc.text('FRONT', originX + totalGridW / 2, originY - 2, { align: 'center' });
  } else if (effectiveFront === 'bottom') {
    doc.text('FRONT', originX + totalGridW / 2, originY + totalGridH + 4, {
      align: 'center',
    });
  } else if (effectiveFront === 'left') {
    doc.text('FRONT', originX - 2.5, originY + totalGridH / 2, { align: 'right' });
  } else {
    doc.text('FRONT', originX + totalGridW + 2.5, originY + totalGridH / 2, {
      align: 'left',
    });
  }

  // Draw all (nx+2) x (ny+2) cells
  for (let rawY = 0; rawY < gridRows; rawY++) {
    for (let rawX = 0; rawX < gridCols; rawX++) {
      const displayCoord = transformCoordForPerspective(
        rawX,
        rawY,
        nx,
        ny,
        perspective
      );
      const px = originX + displayCoord.x * cellSize;
      const py = originY + displayCoord.y * cellSize;

      const wallType = getCellWallType(layout, rawX, rawY);

      if (wallType === 'wall') {
        doc.setFillColor(100, 116, 139);
        doc.setDrawColor(71, 85, 105);
        doc.setLineWidth(0.2);
        doc.rect(px, py, cellSize, cellSize, 'FD');
      } else if (wallType === 'window') {
        doc.setFillColor(186, 230, 253);
        doc.setDrawColor(2, 132, 199);
        doc.setLineWidth(0.3);
        doc.rect(px, py, cellSize, cellSize, 'FD');
        doc.setDrawColor(14, 165, 233);
        doc.line(
          px + cellSize * 0.15,
          py + cellSize * 0.5,
          px + cellSize * 0.85,
          py + cellSize * 0.5
        );
      } else if (wallType === 'door') {
        doc.setFillColor(254, 243, 199);
        doc.setDrawColor(217, 119, 6);
        doc.setLineWidth(0.3);
        doc.rect(px, py, cellSize, cellSize, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(Math.max(4.5, cellSize * 0.23));
        doc.setTextColor(146, 64, 14);
        doc.text('DOOR', px + cellSize / 2, py + cellSize * 0.56, {
          align: 'center',
        });
      } else if (wallType === 'board') {
        doc.setFillColor(6, 78, 59);
        doc.setDrawColor(4, 120, 87);
        doc.setLineWidth(0.25);
        doc.rect(px, py, cellSize, cellSize, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(Math.max(4.2, cellSize * 0.2));
        doc.setTextColor(236, 253, 245);
        doc.text('BOARD', px + cellSize / 2, py + cellSize * 0.56, {
          align: 'center',
        });
      } else {
        // Interior open floor cell
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.15);
        doc.rect(px, py, cellSize, cellSize, 'FD');
      }
    }
  }

  // Draw tables inside cells
  for (const tbl of layout.tables) {
    const pos = transformCoordForPerspective(tbl.x, tbl.y, nx, ny, perspective);
    const effRot = transformRotationForPerspective(tbl.rotation, perspective);
    const orient = getTableOrientation(effRot);

    const cellX = originX + pos.x * cellSize;
    const cellY = originY + pos.y * cellSize;

    const wFrac = orient === 'horizontal' ? 0.86 : 0.56;
    const hFrac = orient === 'horizontal' ? 0.56 : 0.86;
    const rectW = cellSize * wFrac;
    const rectH = cellSize * hFrac;

    // Slight shift opposite the chair edge so chair indicator fits cleanly
    let offsetX = (cellSize - rectW) / 2;
    let offsetY = (cellSize - rectH) / 2;
    if (effRot === 0) offsetY -= cellSize * 0.06;
    if (effRot === 180) offsetY += cellSize * 0.06;
    if (effRot === 90) offsetX += cellSize * 0.06;
    if (effRot === 270) offsetX -= cellSize * 0.06;

    const tx = cellX + offsetX;
    const ty = cellY + offsetY;

    // Chair indicator dot/pill on seat side
    const chairW = orient === 'horizontal' ? cellSize * 0.34 : cellSize * 0.14;
    const chairH = orient === 'horizontal' ? cellSize * 0.14 : cellSize * 0.34;
    let cx = cellX + (cellSize - chairW) / 2;
    let cy = cellY + (cellSize - chairH) / 2;
    if (effRot === 0) cy = ty + rectH + cellSize * 0.02;
    if (effRot === 180) cy = ty - chairH - cellSize * 0.02;
    if (effRot === 90) cx = tx - chairW - cellSize * 0.02;
    if (effRot === 270) cx = tx + rectW + cellSize * 0.02;

    doc.setFillColor(
      tbl.kind === 'teacher' ? 79 : 148,
      tbl.kind === 'teacher' ? 70 : 163,
      tbl.kind === 'teacher' ? 229 : 184
    );
    doc.roundedRect(cx, cy, chairW, chairH, 0.7, 0.7, 'F');

    // Table body
    if (tbl.kind === 'teacher') {
      doc.setFillColor(238, 242, 255);
      doc.setDrawColor(79, 70, 229);
      doc.setLineWidth(0.45);
      doc.roundedRect(tx, ty, rectW, rectH, 1, 1, 'FD');

      doc.setFont('helvetica', 'bold');
      const label = teacher?.name ? sanitizePdfText(teacher.name) : 'Teacher';
      const fontSize = Math.max(4.8, Math.min(7.5, cellSize * 0.25));
      doc.setFontSize(fontSize);
      doc.setTextColor(49, 46, 129);
      const lines = doc.splitTextToSize(label, rectW - 1.5).slice(0, 2);
      const lineH = fontSize * 0.42;
      const startY =
        ty + rectH / 2 - ((lines.length - 1) * lineH) / 2 + fontSize * 0.14;
      doc.text(lines, tx + rectW / 2, startY, { align: 'center' });
    } else {
      const studentId = plan.assignments[tbl.id];
      const student = studentId ? studentsById.get(studentId) : undefined;
      const isPinned = Boolean(
        studentId && schoolClass.pinnedTables?.[studentId] === tbl.id
      );

      if (student) {
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(
          isPinned ? 79 : 100,
          isPinned ? 70 : 116,
          isPinned ? 229 : 139
        );
        doc.setLineWidth(isPinned ? 0.5 : 0.3);
        doc.roundedRect(tx, ty, rectW, rectH, 0.9, 0.9, 'FD');

        doc.setFont('helvetica', 'bold');
        const fontSize = Math.max(4.6, Math.min(7.5, cellSize * 0.26));
        doc.setFontSize(fontSize);
        doc.setTextColor(15, 23, 42);
        const safeName = sanitizePdfText(student.name);
        const lines = doc.splitTextToSize(safeName, rectW - 1.4).slice(0, 2);
        const lineH = fontSize * 0.43;
        const startY =
          ty + rectH / 2 - ((lines.length - 1) * lineH) / 2 + fontSize * 0.14;
        doc.text(lines, tx + rectW / 2, startY, { align: 'center' });
      } else {
        doc.setFillColor(241, 245, 249);
        doc.setDrawColor(148, 163, 184);
        doc.setLineWidth(0.2);
        doc.roundedRect(tx, ty, rectW, rectH, 0.9, 0.9, 'FD');

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(Math.max(4.2, Math.min(6.2, cellSize * 0.22)));
        doc.setTextColor(148, 163, 184);
        doc.text('Empty', tx + rectW / 2, ty + rectH / 2 + 0.8, {
          align: 'center',
        });
      }
    }
  }

  // Footer summary
  const totalSeats = layout.tables.filter((t) => t.kind === 'student').length;
  const seatedCount = Object.keys(plan.assignments).length;
  const footerY = pageHeight - 9;

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.line(marginX, footerY - 5, pageWidth - marginX, footerY - 5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  const summaryParts = [
    `Seated: ${seatedCount}/${totalSeats}`,
    `Preferences: ${plan.summary.preferenceScorePct}%`,
    `Variety: ${plan.summary.noveltyScorePct}%`,
    `Slider: ${plan.varietyWeight}% variety`,
  ];
  if (plan.summary.hardViolationCount > 0) {
    summaryParts.push(`Hard violations: ${plan.summary.hardViolationCount}`);
  }
  doc.text(sanitizePdfText(summaryParts.join('   |   ')), marginX, footerY);

  if (plan.summary.unseatedStudentIds.length > 0) {
    const names = plan.summary.unseatedStudentIds
      .map((id) => studentsById.get(id)?.name ?? id)
      .join(', ');
    doc.setTextColor(190, 18, 60);
    doc.text(
      sanitizePdfText(`Unseated: ${names}`),
      pageWidth - marginX,
      footerY,
      { align: 'right' }
    );
  } else {
    doc.setTextColor(148, 163, 184);
    doc.text('Generated by Schedulus', pageWidth - marginX, footerY, {
      align: 'right',
    });
  }

  return doc;
}

export function exportSeatingPlanToPdf(params: BuildSeatingPdfParams): void {
  const doc = buildSeatingPlanPdf(params);
  const slug = params.schoolClass.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  doc.save(`${slug || 'class'}-seating-${params.plan.weekStartDate}.pdf`);
}
