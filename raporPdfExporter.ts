import { jsPDF } from 'jspdf';
import {
    AssessmentProcessingMode,
    formatDecisionTextLines,
    getFaseLetterFromClass,
    getRomanClass,
    LockedSubjectCurriculum,
    SchoolReportProfile,
    StudentRaporRecord,
    StudentRecordExtended
} from './pengolahanSumatifHelper';

export interface RaporPdfBuildInput {
    student: StudentRecordExtended;
    record: StudentRaporRecord;
    school: SchoolReportProfile;
    className: string;
    mode: AssessmentProcessingMode;
    lockedSubjects: LockedSubjectCurriculum[];
}

const TUT_WURI_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 220" width="220" height="220">
  <polygon points="110,12 204,76 172,196 48,196 16,76" fill="#2185D0" stroke="#111827" stroke-width="5" stroke-linejoin="round"/>
  <polygon points="110,22 194,80 165,187 55,187 26,80" fill="#2B93E2" stroke="#ffffff" stroke-width="2.5" stroke-linejoin="round"/>
  <path d="M35,84 Q110,44 185,84 L177,98 Q110,61 43,98 Z" fill="#165B96"/>
  <text x="110" y="75" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="#ffffff" text-anchor="middle" letter-spacing="0.4">TUT WURI HANDAYANI</text>
  <!-- Wing left & right -->
  <path d="M110,152 C82,152 52,140 42,102 C56,112 72,115 86,112 C62,104 48,88 45,74 C63,87 80,95 96,96 L104,138 Z" fill="#ffffff" stroke="#111827" stroke-width="2.5" stroke-linejoin="round"/>
  <path d="M110,152 C138,152 168,140 178,102 C164,112 148,115 134,112 C158,104 172,88 175,74 C157,87 140,95 124,96 L116,138 Z" fill="#ffffff" stroke="#111827" stroke-width="2.5" stroke-linejoin="round"/>
  <!-- Torch / Flame -->
  <path d="M110,56 C118,68 122,78 117,88 C114,93 106,93 103,88 C98,78 102,68 110,56 Z" fill="#FBBF24" stroke="#B45309" stroke-width="2"/>
  <rect x="103" y="91" width="14" height="46" rx="3" fill="#ffffff" stroke="#111827" stroke-width="2.2"/>
  <path d="M97,94 L123,94 L118,103 L102,103 Z" fill="#F59E0B" stroke="#111827" stroke-width="2"/>
  <!-- Open book base -->
  <path d="M62,162 Q86,150 110,162 Q134,150 158,162 L154,176 Q132,166 110,176 Q88,166 66,176 Z" fill="#ffffff" stroke="#111827" stroke-width="2.5" stroke-linejoin="round"/>
  <line x1="110" y1="162" x2="110" y2="176" stroke="#111827" stroke-width="2.2"/>
</svg>`;

let cachedLogoDataUrl: string | null = null;

export const getTutWuriLogoPngDataUrl = async (): Promise<string | null> => {
    if (cachedLogoDataUrl) return cachedLogoDataUrl;
    if (typeof document === 'undefined' || typeof Image === 'undefined') {
        return null;
    }
    try {
        const svgBlob = new Blob([TUT_WURI_SVG], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(svgBlob);
        const dataUrl = await new Promise<string | null>((resolve) => {
            const img = new Image();
            img.onload = () => {
                try {
                    const canvas = document.createElement('canvas');
                    canvas.width = 440;
                    canvas.height = 440;
                    const ctx = canvas.getContext('2d');
                    if (ctx) {
                        ctx.fillStyle = '#ffffff';
                        ctx.fillRect(0, 0, canvas.width, canvas.height);
                        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                        resolve(canvas.toDataURL('image/png'));
                    } else {
                        resolve(null);
                    }
                } catch {
                    resolve(null);
                } finally {
                    URL.revokeObjectURL(url);
                }
            };
            img.onerror = () => {
                URL.revokeObjectURL(url);
                resolve(null);
            };
            img.src = url;
        });
        if (dataUrl) cachedLogoDataUrl = dataUrl;
        return dataUrl;
    } catch {
        return null;
    }
};

const cleanVal = (v?: string | null, fallback: string = '-'): string => {
    const s = String(v ?? '').trim();
    if (!s || s === '0' || s.toLowerCase().includes('jika tidak di isi')) return fallback;
    return s;
};

const formatDateIndonesian = (dateStr?: string): string => {
    const raw = String(dateStr || '').trim();
    if (!raw) return '-';
    const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return raw;
    const months = [
        'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
        'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
    ];
    const year = match[1];
    const mIdx = Math.max(0, Math.min(11, parseInt(match[2], 10) - 1));
    const day = parseInt(match[3], 10);
    return `${day} ${months[mIdx]} ${year}`;
};

const formatBirthPlaceAndDate = (place?: string, dateStr?: string): string => {
    const p = cleanVal(place, '');
    const d = formatDateIndonesian(dateStr);
    if (p && d !== '-') return `${p}, ${d}`;
    if (p) return p;
    if (d !== '-') return d;
    return '-';
};

const formatGenderLabel = (gender?: 'L' | 'P'): string => {
    if (gender === 'P') return 'Perempuan (P)';
    return 'Laki-laki (L)';
};

const formatSemesterLabelForPdf = (mode: AssessmentProcessingMode): string => {
    if (mode === 'ASAS') return 'I (Gasal / ASAS)';
    if (mode === 'ASAT') return 'II (Genap / ASAT)';
    return 'II (Genap / ASAJ)';
};

const SAGE_FILL: [number, number, number] = [198, 224, 180]; // #C6E0B4 matching sample PDF

const drawUnderlinedBoldText = (
    doc: jsPDF,
    text: string,
    x: number,
    y: number,
    align: 'left' | 'center' = 'left'
) => {
    doc.setFont(doc.getFont().fontName, 'bold');
    doc.text(text, x, y, { align });
    const textWidth = doc.getTextWidth(text);
    const startX = align === 'center' ? x - textWidth / 2 : x;
    doc.setLineWidth(0.3);
    doc.line(startX, y + 0.9, startX + textWidth, y + 0.9);
};

const appendStudentRaporToDoc = (
    doc: jsPDF,
    input: RaporPdfBuildInput,
    logoDataUrl: string | null,
    isFirstStudentInDoc: boolean
) => {
    const { student, record, school, className, mode, lockedSubjects } = input;
    const pageWidth = 210;
    const pageHeight = 297;
    const marginX = 15;
    const contentWidth = pageWidth - marginX * 2; // 180mm

    // =========================================================================
    // PAGE 1: SAMPUL / COVER RAPOR
    // =========================================================================
    if (!isFirstStudentInDoc) {
        doc.addPage();
    }

    doc.setDrawColor(15, 23, 42);
    doc.setTextColor(15, 23, 42);

    if (logoDataUrl) {
        doc.addImage(logoDataUrl, 'PNG', (pageWidth - 40) / 2, 42, 40, 40);
    } else {
        // Vector shield placeholder fallback for headless environments
        doc.setFillColor(33, 133, 208);
        doc.roundedRect((pageWidth - 36) / 2, 44, 36, 36, 4, 4, 'FD');
        doc.setTextColor(255, 255, 255);
        doc.setFont('times', 'bold');
        doc.setFontSize(9);
        doc.text('TUT WURI', pageWidth / 2, 60, { align: 'center' });
        doc.text('HANDAYANI', pageWidth / 2, 66, { align: 'center' });
        doc.setTextColor(15, 23, 42);
    }

    doc.setFont('times', 'bold');
    doc.setFontSize(15);
    doc.text('R  A  P  O  R', pageWidth / 2, 102, { align: 'center' });
    doc.text('PESERTA DIDIK', pageWidth / 2, 110, { align: 'center' });
    doc.text('SEKOLAH DASAR', pageWidth / 2, 118, { align: 'center' });
    doc.text('(SD)', pageWidth / 2, 126, { align: 'center' });

    const boxX = 27;
    const boxW = pageWidth - boxX * 2; // 156mm

    doc.setFont('times', 'normal');
    doc.setFontSize(12);
    doc.text('Nama Peserta Didik :', pageWidth / 2, 168, { align: 'center' });

    doc.setLineWidth(0.35);
    doc.rect(boxX, 174, boxW, 11);
    doc.setFont('times', 'bold');
    doc.setFontSize(13);
    doc.text(cleanVal(student.name, 'Nama Peserta Didik'), pageWidth / 2, 181.2, { align: 'center' });

    doc.rect(boxX, 190, boxW, 8.5);
    doc.setFont('times', 'normal');
    doc.setFontSize(11.5);
    doc.text('NISN', pageWidth / 2, 195.8, { align: 'center' });

    doc.rect(boxX, 203.5, boxW, 10.5);
    doc.setFont('times', 'bold');
    doc.setFontSize(13);
    doc.text(cleanVal(student.nisn, '-'), pageWidth / 2, 210.5, { align: 'center' });

    doc.setFont('times', 'bold');
    doc.setFontSize(13);
    doc.text('KEMENTERIAN PENDIDIKAN DAN KEBUDAYAAN', pageWidth / 2, 248, { align: 'center' });
    doc.text('REPUBLIK INDONESIA', pageWidth / 2, 255.5, { align: 'center' });

    // =========================================================================
    // PAGE 2: IDENTITAS SATUAN PENDIDIKAN
    // =========================================================================
    doc.addPage();
    doc.setFont('times', 'bold');
    doc.setFontSize(14);
    doc.text('R  A  P  O  R', pageWidth / 2, 42, { align: 'center' });
    doc.text('PESERTA DIDIK', pageWidth / 2, 49.5, { align: 'center' });
    doc.text('SEKOLAH DASAR ( SD )', pageWidth / 2, 57, { align: 'center' });

    const schoolRows: [string, string][] = [
        ['Nama Sekolah', cleanVal(school.schoolName)],
        ['NPSN', cleanVal(school.npsn)],
        ['Alamat Sekolah', cleanVal(school.schoolAddress)],
        ['Kode Pos', cleanVal(school.postalCode)],
        ['Desa / Kelurahan', cleanVal(school.village)],
        ['Kecamatan', cleanVal(school.district)],
        ['Kabupaten / Kota', cleanVal(school.regency)],
        ['Provinsi', cleanVal(school.province)],
        ['Website', cleanVal(school.website)],
        ['E-mail', cleanVal(school.email)]
    ];

    doc.setFont('times', 'normal');
    doc.setFontSize(12);
    let yPos = 86;
    const labelX = 34;
    const colonX = 88;
    const valueX = 93;
    schoolRows.forEach(([label, val]) => {
        doc.text(label, labelX, yPos);
        doc.text(':', colonX, yPos);
        const lines = doc.splitTextToSize(val, 95);
        doc.text(lines, valueX, yPos);
        yPos += Math.max(1, lines.length) * 6.8;
    });

    // =========================================================================
    // PAGE 3: IDENTITAS PESERTA DIDIK
    // =========================================================================
    doc.addPage();
    doc.setFont('times', 'bold');
    doc.setFontSize(14);
    doc.text('IDENTITAS PESERTA DIDIK', pageWidth / 2, 30, { align: 'center' });

    doc.setFontSize(11.5);
    const bioLabelX = 34;
    const bioColonX = 88;
    const bioValX = 93;
    let bioY = 48;

    const drawBioRow = (label: string, value: string, isSubLabel: boolean = false) => {
        doc.setFont('times', 'normal');
        doc.text(label, isSubLabel ? bioLabelX : bioLabelX, bioY);
        doc.text(':', bioColonX, bioY);
        const wrapped = doc.splitTextToSize(value, 92);
        doc.text(wrapped, bioValX, bioY);
        bioY += Math.max(1, wrapped.length) * 6.0;
    };

    const drawBioHeader = (title: string) => {
        bioY += 4.5;
        doc.setFont('times', 'normal');
        doc.text(title, bioLabelX, bioY);
        bioY += 6.2;
    };

    const nisCombined = `${cleanVal(student.nipd || student.nis)}   /   ${cleanVal(student.nisn)}`;
    drawBioRow('Nama Peserta Didik', cleanVal(student.name));
    drawBioRow('NIS / NISN', nisCombined);
    drawBioRow('Tempat, Tanggal Lahir', formatBirthPlaceAndDate(student.birthPlace, student.birthDate));
    drawBioRow('Jenis Kelamin', formatGenderLabel(student.gender));
    drawBioRow('Agama', cleanVal(student.religion, 'Islam'));
    drawBioRow('Pendidikan sebelumnya', cleanVal(student.previousEducation));
    drawBioRow('Alamat Peserta Didik', cleanVal(student.address));

    drawBioHeader('Nama Orang Tua');
    drawBioRow('Ayah', cleanVal(student.fatherName), true);
    drawBioRow('Ibu', cleanVal(student.motherName), true);

    drawBioHeader('Pekerjaan Orang Tua');
    drawBioRow('Ayah', cleanVal(student.fatherJob), true);
    drawBioRow('Ibu', cleanVal(student.motherJob), true);

    drawBioHeader('Alamat Orang Tua');
    drawBioRow('Jalan', cleanVal(student.parentStreet || student.address), true);
    drawBioRow('Kelurahan/Desa', cleanVal(student.parentVillage || school.village), true);
    drawBioRow('Kecamatan', cleanVal(student.parentDistrict || school.district), true);
    drawBioRow('Kabupaten / Kota', cleanVal(student.parentRegency || school.regency), true);
    drawBioRow('Provinsi', cleanVal(student.parentProvince || school.province), true);

    bioY += 4.5;
    drawBioRow('Wali Peserta Didik', cleanVal(student.guardianName));
    drawBioRow('Nama', cleanVal(student.guardianName), true);
    drawBioRow('Pekerjaan', cleanVal(student.guardianJob), true);
    drawBioRow('Alamat', cleanVal(student.guardianAddress), true);

    const sigBlockY = Math.max(bioY + 12, 224);
    const sigRightX = 128;
    doc.setFont('times', 'normal');
    doc.setFontSize(11.5);
    doc.text(`${cleanVal(school.reportLocation, 'Sukatinggal')}, ${cleanVal(school.reportDateText, 'Juni 2026')}`, sigRightX, sigBlockY);
    doc.text('Kepala Sekolah,', sigRightX, sigBlockY + 6);
    drawUnderlinedBoldText(doc, cleanVal(school.headmasterName, 'Kepala Sekolah'), sigRightX, sigBlockY + 29);
    doc.setFont('times', 'normal');
    doc.text(`NIP. ${cleanVal(school.headmasterNip)}`, sigRightX, sigBlockY + 35);

    // =========================================================================
    // PAGE 4+: LAPORAN HASIL BELAJAR (RAPOR)
    // =========================================================================
    doc.addPage();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('LAPORAN HASIL BELAJAR', pageWidth / 2, 22, { align: 'center' });
    doc.text('(RAPOR)', pageWidth / 2, 28, { align: 'center' });

    // Top 2-column metadata grid
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    const metaStartY = 38;
    const leftMeta: [string, string][] = [
        ['Nama Peserta Didik', cleanVal(student.name)],
        ['NISN', cleanVal(student.nisn)],
        ['Sekolah', cleanVal(school.schoolName)],
        ['Alamat', cleanVal(school.schoolAddress)]
    ];
    const rightMeta: [string, string][] = [
        ['Kelas', getRomanClass(className)],
        ['Fase', getFaseLetterFromClass(className)],
        ['Semester', formatSemesterLabelForPdf(mode)],
        ['Tahun Pelajaran', cleanVal(school.academicYear)]
    ];

    leftMeta.forEach(([lbl, val], i) => {
        const y = metaStartY + i * 5.2;
        doc.text(lbl, marginX + 2, y);
        doc.text(':', marginX + 38, y);
        const valLines = doc.splitTextToSize(val, 62);
        doc.text(valLines[0] || '-', marginX + 41, y);
    });

    rightMeta.forEach(([lbl, val], i) => {
        const y = metaStartY + i * 5.2;
        doc.text(lbl, 122, y);
        doc.text(':', 152, y);
        doc.text(val, 155, y);
    });

    // Table geometry: total 180mm
    const colWidths = {
        no: 10,
        subj: 36,
        score: 18,
        comp: 116
    };
    const colX = {
        no: marginX,
        subj: marginX + colWidths.no,
        score: marginX + colWidths.no + colWidths.subj,
        comp: marginX + colWidths.no + colWidths.subj + colWidths.score
    };

    const drawGradesTableHeader = (y: number): number => {
        const headerH = 11;
        doc.setFillColor(SAGE_FILL[0], SAGE_FILL[1], SAGE_FILL[2]);
        doc.setLineWidth(0.25);
        doc.rect(colX.no, y, colWidths.no, headerH, 'FD');
        doc.rect(colX.subj, y, colWidths.subj, headerH, 'FD');
        doc.rect(colX.score, y, colWidths.score, headerH, 'FD');
        doc.rect(colX.comp, y, colWidths.comp, headerH, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.text('No', colX.no + colWidths.no / 2, y + 6.8, { align: 'center' });
        doc.text('Mata Pelajaran', colX.subj + colWidths.subj / 2, y + 6.8, { align: 'center' });
        doc.text('Nilai', colX.score + colWidths.score / 2, y + 4.8, { align: 'center' });
        doc.text('Akhir', colX.score + colWidths.score / 2, y + 9.0, { align: 'center' });
        doc.text('Capaian Kompetensi', colX.comp + colWidths.comp / 2, y + 6.8, { align: 'center' });
        return y + headerH;
    };

    let tableY = drawGradesTableHeader(64);
    const pageBottomLimit = 278;

    // Gather subject rows strictly from lockedSubjects + any saved grades
    const subjectRows = lockedSubjects.map((subj) => {
        const entry = record.grades[subj.canonicalName] || Object.values(record.grades).find(
            (g) => g.subjectDisplay === subj.displayName
        );
        return {
            displayName: entry?.subjectDisplay || subj.displayName,
            score: entry?.score ?? null,
            description: (entry?.competencyDescription || '').trim()
        };
    });

    // If no locked subjects yet, render an informative placeholder row rather than crashing
    if (subjectRows.length === 0) {
        subjectRows.push({
            displayName: 'Belum ada Prota Mata Pelajaran terkunci',
            score: null,
            description: 'Silakan kunci Program Tahunan (Prota) minimal satu mata pelajaran untuk kelas ini agar daftar mata pelajaran dan Tujuan Pembelajaran tampil otomatis.'
        });
    }

    subjectRows.forEach((row, idx) => {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);

        const subjLines = doc.splitTextToSize(row.displayName, colWidths.subj - 4);
        const paragraphs = row.description
            ? row.description.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
            : [`Ananda ${cleanVal(student.name.split(/\s+/)[0], 'Peserta Didik')} telah mengikuti pembelajaran dengan baik.`];

        const wrappedParagraphs = paragraphs.map((p) => doc.splitTextToSize(p, colWidths.comp - 5) as string[]);
        const lineHeight = 4.1;
        const paraGap = 4.2;
        const totalParaLines = wrappedParagraphs.reduce((sum, lines) => sum + lines.length, 0);
        const compTextHeight =
            totalParaLines * lineHeight + Math.max(0, wrappedParagraphs.length - 1) * paraGap;
        const subjTextHeight = subjLines.length * 4.3;
        const rowH = Math.max(22, compTextHeight + 8, subjTextHeight + 8);

        if (tableY + rowH > pageBottomLimit) {
            doc.addPage();
            tableY = drawGradesTableHeader(20);
        }

        doc.setLineWidth(0.25);
        doc.rect(colX.no, tableY, colWidths.no, rowH);
        doc.rect(colX.subj, tableY, colWidths.subj, rowH);
        doc.rect(colX.score, tableY, colWidths.score, rowH);
        doc.rect(colX.comp, tableY, colWidths.comp, rowH);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        const midY = tableY + rowH / 2 + 1.2;

        doc.text(String(idx + 1), colX.no + colWidths.no / 2, midY, { align: 'center' });

        const subjStartY = tableY + Math.max(6, (rowH - subjTextHeight) / 2 + 3.2);
        doc.text(subjLines, colX.subj + 2, subjStartY);

        const scoreStr = typeof row.score === 'number' && !isNaN(row.score) ? String(row.score) : '-';
        doc.setFont('helvetica', 'bold');
        doc.text(scoreStr, colX.score + colWidths.score / 2, midY, { align: 'center' });

        doc.setFont('helvetica', 'normal');
        let compCursorY = tableY + 5.2;
        wrappedParagraphs.forEach((lines, pIdx) => {
            doc.text(lines, colX.comp + 2.5, compCursorY);
            compCursorY += lines.length * lineHeight + (pIdx < wrappedParagraphs.length - 1 ? paraGap : 0);
        });

        tableY += rowH;
    });

    // =========================================================================
    // FINAL PAGE: KOKURIKULER, EKSTRAKURIKULER, KETIDAKHADIRAN, CATATAN, KEPUTUSAN & TTD
    // =========================================================================
    doc.addPage();
    let curY = 20;

    // 1. Kokurikuler Box
    const kokuHeaderH = 8.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    const kokuLines = doc.splitTextToSize(
        cleanVal(record.kokurikulerDescription, 'Ananda menunjukkan partisipasi aktif dalam kegiatan proyek kokurikuler.'),
        contentWidth - 6
    );
    const kokuBodyH = Math.max(15, kokuLines.length * 4.2 + 6);

    doc.setFillColor(SAGE_FILL[0], SAGE_FILL[1], SAGE_FILL[2]);
    doc.setLineWidth(0.25);
    doc.rect(marginX, curY, contentWidth, kokuHeaderH, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text('Kokurikuler', pageWidth / 2, curY + 5.8, { align: 'center' });
    curY += kokuHeaderH;

    doc.rect(marginX, curY, contentWidth, kokuBodyH);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(kokuLines, marginX + 3, curY + 5.5);
    curY += kokuBodyH + 7;

    // 2. Ekstrakurikuler Table
    const ekW = { no: 10, name: 38, desc: contentWidth - 48 };
    const ekHeaderH = 7.5;
    doc.setFillColor(SAGE_FILL[0], SAGE_FILL[1], SAGE_FILL[2]);
    doc.rect(marginX, curY, ekW.no, ekHeaderH, 'FD');
    doc.rect(marginX + ekW.no, curY, ekW.name, ekHeaderH, 'FD');
    doc.rect(marginX + ekW.no + ekW.name, curY, ekW.desc, ekHeaderH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text('No', marginX + ekW.no / 2, curY + 5.1, { align: 'center' });
    doc.text('Ekstrakurikuler', marginX + ekW.no + ekW.name / 2, curY + 5.1, { align: 'center' });
    doc.text('Keterangan', marginX + ekW.no + ekW.name + ekW.desc / 2, curY + 5.1, { align: 'center' });
    curY += ekHeaderH;

    const ekRows = [
        { no: '1', item: record.extracurriculars.pramuka },
        { no: '2', item: record.extracurriculars.olahraga },
        { no: '3', item: record.extracurriculars.seni_rupa }
    ];

    ekRows.forEach(({ no, item }) => {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        const descLines = doc.splitTextToSize(cleanVal(item.description, '-'), ekW.desc - 5);
        const rowH = Math.max(8, descLines.length * 4.1 + 4);
        doc.rect(marginX, curY, ekW.no, rowH);
        doc.rect(marginX + ekW.no, curY, ekW.name, rowH);
        doc.rect(marginX + ekW.no + ekW.name, curY, ekW.desc, rowH);

        doc.text(no, marginX + ekW.no / 2, curY + 5.2, { align: 'center' });
        doc.text(item.name, marginX + ekW.no + 2.5, curY + 5.2);
        doc.text(descLines, marginX + ekW.no + ekW.name + 2.5, curY + 5.2);
        curY += rowH;
    });

    curY += 7;

    // 3. Two-column middle section: Left (Ketidakhadiran), Right (Catatan Wali Kelas)
    const leftW = 80;
    const gapW = 12;
    const rightX = marginX + leftW + gapW;
    const rightW = contentWidth - leftW - gapW; // 88mm

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    const noteLines = doc.splitTextToSize(
        cleanVal(record.teacherNote, 'Ananda menunjukkan perkembangan belajar yang baik.'),
        rightW - 6
    );
    const boxHeaderH = 7.5;
    const attendanceRowH = 7.2;
    const attendanceBodyH = attendanceRowH * 3;
    const noteBodyH = Math.max(attendanceBodyH, noteLines.length * 4.2 + 8);

    // Left: Ketidakhadiran
    doc.setFillColor(SAGE_FILL[0], SAGE_FILL[1], SAGE_FILL[2]);
    doc.rect(marginX, curY, leftW, boxHeaderH, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text('Ketidakhadiran', marginX + leftW / 2, curY + 5.1, { align: 'center' });

    const attRows: [string, number][] = [
        ['Sakit', record.attendance?.sakit ?? 0],
        ['Izin', record.attendance?.izin ?? 0],
        ['Tanpa Keterangan', record.attendance?.alfa ?? 0]
    ];
    let attY = curY + boxHeaderH;
    const attCol1 = 44;
    const attCol2 = 14;
    const attCol3 = leftW - attCol1 - attCol2;
    attRows.forEach(([lbl, days]) => {
        doc.rect(marginX, attY, attCol1, attendanceRowH);
        doc.rect(marginX + attCol1, attY, attCol2, attendanceRowH);
        doc.rect(marginX + attCol1 + attCol2, attY, attCol3, attendanceRowH);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.text(lbl, marginX + 2.5, attY + 5);
        doc.text(String(days), marginX + attCol1 + attCol2 / 2, attY + 5, { align: 'center' });
        doc.text('hari', marginX + attCol1 + attCol2 + 3, attY + 5);
        attY += attendanceRowH;
    });

    // Right: Catatan Wali Kelas
    doc.setFillColor(SAGE_FILL[0], SAGE_FILL[1], SAGE_FILL[2]);
    doc.rect(rightX, curY, rightW, boxHeaderH, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text('Catatan Wali Kelas', rightX + rightW / 2, curY + 5.1, { align: 'center' });
    doc.rect(rightX, curY + boxHeaderH, rightW, noteBodyH);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(noteLines, rightX + 3, curY + boxHeaderH + 5.5);

    curY += boxHeaderH + noteBodyH + 7;

    // 4. Two-column lower section: Left (Tanggapan Orang Tua), Right (Keputusan)
    const lowerBodyH = 26;
    doc.setFillColor(SAGE_FILL[0], SAGE_FILL[1], SAGE_FILL[2]);
    doc.rect(marginX, curY, leftW, boxHeaderH, 'FD');
    doc.rect(rightX, curY, rightW, boxHeaderH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text('Tanggapan Orang Tua/ Wali Murid', marginX + leftW / 2, curY + 5.1, { align: 'center' });
    doc.text('Keputusan :', rightX + rightW / 2, curY + 5.1, { align: 'center' });

    doc.rect(marginX, curY + boxHeaderH, leftW, lowerBodyH);
    if (record.parentFeedback && record.parentFeedback.trim()) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        const fbLines = doc.splitTextToSize(record.parentFeedback.trim(), leftW - 6);
        doc.text(fbLines, marginX + 3, curY + boxHeaderH + 5.5);
    }

    doc.rect(rightX, curY + boxHeaderH, rightW, lowerBodyH);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.text('Berdasarkan pencapaian seluruh kompetensi', rightX + 3, curY + boxHeaderH + 5.2);
    doc.text('peserta didik dinyatakan :', rightX + 3, curY + boxHeaderH + 9.8);

    const decision = formatDecisionTextLines(
        record.decisionStatus,
        mode,
        className,
        cleanVal(school.schoolName),
        record.decisionCustomText
    );
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    const headlineLines = doc.splitTextToSize(decision.headline, rightW - 6);
    doc.text(headlineLines, rightX + rightW / 2, curY + boxHeaderH + 16.5, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.text(decision.suffix, rightX + rightW / 2, curY + boxHeaderH + 22.8, { align: 'center' });

    curY += boxHeaderH + lowerBodyH + 14;

    // 5. Signature Block (Orang Tua, Wali Kelas, Kepala Sekolah)
    const parentDisplay = cleanVal(
        student.fatherName || student.motherName || student.guardianName,
        '.................................'
    );
    const leftSigX = marginX + 12;
    const rightSigX = 128;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text('Orang Tua,', leftSigX, curY + 5);
    doc.text(`${cleanVal(school.reportLocation, 'Sukatinggal')}, ${cleanVal(school.reportDateText, 'Juni 2026')}`, rightSigX, curY);
    doc.text('Wali Kelas', rightSigX, curY + 5);

    const roleSigY = curY + 25;
    doc.setFont('helvetica', 'bold');
    doc.text(parentDisplay, leftSigX, roleSigY);

    drawUnderlinedBoldText(doc, cleanVal(school.teacherName, 'Wali Kelas'), rightSigX, roleSigY);
    doc.setFont('helvetica', 'normal');
    doc.text(`NIP. ${cleanVal(school.teacherNip)}`, rightSigX, roleSigY + 5);

    const ksSigY = roleSigY + 14;
    doc.text('Mengetahui,', pageWidth / 2, ksSigY, { align: 'center' });
    doc.text('Kepala Sekolah', pageWidth / 2, ksSigY + 5, { align: 'center' });
    drawUnderlinedBoldText(doc, cleanVal(school.headmasterName, 'Kepala Sekolah'), pageWidth / 2, ksSigY + 25, 'center');
    doc.setFont('helvetica', 'normal');
    doc.text(`NIP. ${cleanVal(school.headmasterNip)}`, pageWidth / 2, ksSigY + 30, { align: 'center' });
};

export const buildSingleRaporPdfDoc = async (input: RaporPdfBuildInput): Promise<jsPDF> => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const logoDataUrl = await getTutWuriLogoPngDataUrl();
    appendStudentRaporToDoc(doc, input, logoDataUrl, true);
    return doc;
};

export const buildBatchRaporPdfDoc = async (inputs: RaporPdfBuildInput[]): Promise<jsPDF> => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const logoDataUrl = await getTutWuriLogoPngDataUrl();
    inputs.forEach((inp, idx) => {
        appendStudentRaporToDoc(doc, inp, logoDataUrl, idx === 0);
    });
    return doc;
};

export const exportSingleRaporPdf = async (input: RaporPdfBuildInput): Promise<string> => {
    const doc = await buildSingleRaporPdfDoc(input);
    const safeName = (input.student.name || 'Siswa').replace(/[^a-zA-Z0-9_-]/g, '_');
    const filename = `Rapor_${input.mode}_${input.className.replace(/\s+/g, '')}_${safeName}.pdf`;
    doc.save(filename);
    return filename;
};

export const exportBatchRaporPdf = async (inputs: RaporPdfBuildInput[], className: string, mode: AssessmentProcessingMode): Promise<string> => {
    const doc = await buildBatchRaporPdfDoc(inputs);
    const filename = `Rapor_Semua_Siswa_${mode}_${className.replace(/\s+/g, '')}.pdf`;
    doc.save(filename);
    return filename;
};
