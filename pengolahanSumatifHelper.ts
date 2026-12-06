import { CurriculumData, isSameClass, isSameSubject, getSubjectKey } from './curriculumHelper';

export type AssessmentProcessingMode = 'ASAS' | 'ASAT' | 'ASAJ';

export interface SumatifModeOption {
    id: AssessmentProcessingMode;
    label: string;
    shortLabel: string;
    semesterLabel: string;
    semesterNum: 1 | 2;
    description: string;
}

export interface StudentRecordExtended {
    id: string;
    nisn: string;
    nis: string;
    nipd?: string;
    name: string;
    gender: 'L' | 'P';
    birthPlace?: string;
    birthDate?: string;
    nik?: string;
    religion?: string;
    address?: string;
    photo?: string;
    notes?: string;
    // Supplementary Rapor Identity fields
    previousEducation?: string;
    fatherName?: string;
    motherName?: string;
    fatherJob?: string;
    motherJob?: string;
    parentStreet?: string;
    parentVillage?: string;
    parentDistrict?: string;
    parentRegency?: string;
    parentProvince?: string;
    guardianName?: string;
    guardianJob?: string;
    guardianAddress?: string;
}

export interface SchoolReportProfile {
    schoolName: string;
    npsn: string;
    schoolAddress: string;
    postalCode: string;
    village: string;
    district: string;
    regency: string;
    province: string;
    website: string;
    email: string;
    reportLocation: string;
    reportDateText: string;
    academicYear: string;
    teacherName: string;
    teacherNip: string;
    headmasterName: string;
    headmasterNip: string;
}

export interface LockedSubjectTpItem {
    id: string;
    element: string;
    cp: string;
    tp: string;
    semester: 1 | 2;
    inJulDec: boolean;
    inJanJun: boolean;
    periodLabel: string;
}

export interface LockedSubjectCurriculum {
    canonicalName: string;
    displayName: string;
    isLocked: boolean;
    sourceClass: string;
    tps: LockedSubjectTpItem[];
}

export type TpScoreCalculationMode = 'average' | 'sum';

export interface SubjectGradeEntry {
    subjectKey: string;
    subjectDisplay: string;
    score: number | null;
    tpScores?: Record<string, number | null>;
    tpScoreMode?: TpScoreCalculationMode;
    masteryTpIds: string[];
    guidanceTpIds: string[];
    customMasteryText?: string;
    customGuidanceText?: string;
    competencyDescription: string;
}

export interface ExtracurricularEntry {
    id: 'pramuka' | 'olahraga' | 'seni_rupa';
    name: string;
    presetId: string;
    linkedTp?: string;
    description: string;
}

export interface AttendanceSummary {
    sakit: number;
    izin: number;
    alfa: number;
}

export interface StudentRaporRecord {
    studentId: string;
    grades: Record<string, SubjectGradeEntry>;
    kokurikulerPresetId: string;
    kokurikulerDescription: string;
    extracurriculars: {
        pramuka: ExtracurricularEntry;
        olahraga: ExtracurricularEntry;
        seni_rupa: ExtracurricularEntry;
    };
    attendance: AttendanceSummary;
    teacherNote: string;
    parentFeedback: string;
    decisionStatus: 'NAIK' | 'TINGGAL' | 'LULUS' | 'TIDAK_LULUS' | 'LANJUT_SEMESTER';
    decisionCustomText?: string;
}

export interface PengolahanSumatifState {
    mode: AssessmentProcessingMode;
    recordsByStudentId: Record<string, StudentRaporRecord>;
    updatedAt: string;
}

export interface ExtracurricularPresetOption {
    id: string;
    category: 'pramuka' | 'olahraga' | 'seni_rupa';
    label: string;
    level: 'Sangat Baik' | 'Baik' | 'Cukup';
    linkedTp: string;
    isFromLockedProta: boolean;
    description: string;
}

export interface KokurikulerPresetOption {
    id: string;
    label: string;
    descriptionTemplate: string; // Uses {{nama}} placeholder
}

export const getGradeNumberFromClass = (className: string): number => {
    const raw = String(className || '').trim().toLowerCase();
    const numMatch = raw.match(/[1-6]/);
    if (numMatch) return parseInt(numMatch[0], 10);
    if (raw.includes('vi')) return 6;
    if (raw.includes('iv')) return 4;
    if (raw.includes('v')) return 5;
    if (raw.includes('iii')) return 3;
    if (raw.includes('ii')) return 2;
    if (raw.includes('i')) return 1;
    return 1;
};

export const getRomanClass = (className: string): string => {
    const num = getGradeNumberFromClass(className);
    const map: Record<number, string> = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V', 6: 'VI' };
    return map[num] || 'I';
};

export const getFaseLetterFromClass = (className: string): 'A' | 'B' | 'C' => {
    const num = getGradeNumberFromClass(className);
    if (num <= 2) return 'A';
    if (num <= 4) return 'B';
    return 'C';
};

/**
 * Strict Class-Specific Sumatif Mode Rules:
 * - Kelas 1 - 5: ASAS (GASAL) or ASAT (GENAP). ASAJ is NEVER available.
 * - Kelas 6 ONLY: ASAS (GASAL) or ASAJ (GENAP). ASAT is NOT shown.
 */
export const getAvailableSumatifModes = (className: string): SumatifModeOption[] => {
    const grade = getGradeNumberFromClass(className);
    const asasOption: SumatifModeOption = {
        id: 'ASAS',
        label: 'ASAS (GASAL) — Asesmen Sumatif Akhir Semester',
        shortLabel: 'ASAS (GASAL)',
        semesterLabel: 'I (Gasal)',
        semesterNum: 1,
        description: 'Pengolahan nilai rapor Semester I (Gasal) untuk semua mata pelajaran Prota terkunci.'
    };

    if (grade === 6) {
        return [
            asasOption,
            {
                id: 'ASAJ',
                label: 'ASAJ (GENAP) — Asesmen Sumatif Akhir Jenjang',
                shortLabel: 'ASAJ (GENAP)',
                semesterLabel: 'II (Genap / Akhir Jenjang)',
                semesterNum: 2,
                description: 'Khusus Kelas 6: Pengolahan nilai akhir jenjang SD/MI & penetapan kelulusan peserta didik.'
            }
        ];
    }

    return [
        asasOption,
        {
            id: 'ASAT',
            label: 'ASAT (GENAP) — Asesmen Sumatif Akhir Tahun',
            shortLabel: 'ASAT (GENAP)',
            semesterLabel: 'II (Genap)',
            semesterNum: 2,
            description: `Pengolahan nilai akhir tahun Semester II (Genap) & kenaikan kelas untuk ${className || 'Kelas 1-5'}.`
        }
    ];
};

export const sanitizeSumatifModeForClass = (
    mode: AssessmentProcessingMode,
    className: string
): AssessmentProcessingMode => {
    const allowed = getAvailableSumatifModes(className).map((m) => m.id);
    if (allowed.includes(mode)) return mode;
    return allowed[0];
};

const CANONICAL_RAPOR_SUBJECT_ORDER: string[] = [
    'Pendidikan Agama Islam',
    'Pendidikan Agama Kristen',
    'Pendidikan Agama Katolik',
    'Pendidikan Agama Hindu',
    'Pendidikan Agama Buddha',
    'Pendidikan Agama Khonghucu',
    'PPKn (Pendidikan Pancasila)',
    'Bahasa Indonesia',
    'Matematika',
    'IPAS (Ilmu Pengetahuan Alam dan Sosial)',
    'Seni Rupa',
    'Seni Budaya',
    'Seni Musik',
    'Seni Tari',
    'Seni Teater',
    'PJOK (Pendidikan Jasmani, Olahraga, dan Kesehatan)',
    'Bahasa Inggris',
    'Muatan Lokal',
    'Koding & Kecerdasan Artifisial'
];

export const formatSubjectDisplayForRapor = (rawSubject: string): string => {
    const lower = String(rawSubject || '').toLowerCase();
    if (lower.includes('agama islam') || lower.includes('paibp')) return 'Pendidikan Agama dan Budi Pekerti';
    if (lower.includes('pancasila') || lower.includes('ppkn')) return 'Pendidikan Pancasila';
    if (lower.includes('bahasa indonesia')) return 'Bahasa Indonesia';
    if (lower.includes('matematika')) return 'Matematika';
    if (lower.includes('ipas') || lower.includes('alam dan sosial')) return 'IPAS';
    if (lower.includes('seni rupa')) return 'Seni Budaya (Seni Rupa)';
    if (lower.includes('seni musik')) return 'Seni Budaya (Seni Musik)';
    if (lower.includes('seni tari')) return 'Seni Budaya (Seni Tari)';
    if (lower.includes('seni teater')) return 'Seni Budaya (Seni Teater)';
    if (lower.includes('seni budaya')) return 'Seni Budaya';
    if (lower.includes('pjok') || lower.includes('jasmani')) return 'PJOK';
    if (lower.includes('inggris')) return 'Bahasa Inggris';
    if (lower.includes('sunda')) return 'Bahasa Sunda';
    if (lower.includes('muatan lokal') || lower.includes('bahasa daerah')) return rawSubject.includes('(') ? rawSubject : 'Muatan Lokal (Bahasa Daerah)';
    if (lower.includes('koding') || lower.includes('artifisial') || lower.includes('kka')) return 'KKA (Koding & Kecerdasan Artifisial)';
    return rawSubject;
};

const isKeyLockedForClass = (
    lockedProtas: Record<string, boolean>,
    subject: string,
    className: string
): boolean => {
    if (!lockedProtas || !subject || !className) return false;
    if (lockedProtas[`${subject}_${className}`]) return true;
    return Object.entries(lockedProtas).some(([k, val]) => {
        if (!val) return false;
        const lastUnderscore = k.lastIndexOf('_');
        if (lastUnderscore === -1) return false;
        const kSubj = k.slice(0, lastUnderscore);
        const kClass = k.slice(lastUnderscore + 1);
        return isSameSubject(kSubj, subject) && isSameClass(kClass, className);
    });
};

const cleanTpString = (raw: string): string => {
    return String(raw || '')
        .replace(/^\d+[\.\)]\s*/, '')
        .replace(/^(TP\s*\d+[:.\-\s]*)/i, '')
        .replace(/\s+/g, ' ')
        .trim();
};

const getMonthFromPlanDate = (planDate?: string): number | null => {
    const raw = String(planDate || '').trim();
    if (!raw) return null;
    const isoMatch = raw.match(/^\d{4}-(\d{2})-\d{2}/);
    if (isoMatch) {
        const m = parseInt(isoMatch[1], 10);
        return m >= 1 && m <= 12 ? m : null;
    }
    const parsed = new Date(raw);
    if (!isNaN(parsed.getTime())) {
        return parsed.getMonth() + 1; // 1..12
    }
    return null;
};

const extractTpsFromCurriculumSnapshot = (
    dataSnap: CurriculumData,
    activeClass: string
): LockedSubjectTpItem[] => {
    if (!dataSnap || !Array.isArray(dataSnap.elements)) return [];
    const faseLetter = getFaseLetterFromClass(activeClass);
    const snapFase = String(dataSnap.fase || '').toLowerCase();
    const isSnapSameFase = !snapFase || snapFase.includes(`fase ${faseLetter.toLowerCase()}`) || snapFase === faseLetter.toLowerCase();
    const hasExactAlloc = dataSnap.elements.some((el) =>
        (el.allocations || []).some((a) => a.className && isSameClass(a.className, activeClass))
    );
    if (!hasExactAlloc && !isSnapSameFase) return [];

    const tps: LockedSubjectTpItem[] = [];
    const seenTexts = new Set<string>();
    let idx = 1;

    dataSnap.elements.forEach((el) => {
        (el.allocations || []).forEach((alloc) => {
            const matches = alloc.className ? isSameClass(alloc.className, activeClass) : isSnapSameFase;
            if (!matches) return;

            if (Array.isArray(alloc.structuredAtp) && alloc.structuredAtp.length > 0) {
                const totalGrps = alloc.structuredAtp.length;
                alloc.structuredAtp.forEach((grp, gIdx) => {
                    const cleaned = cleanTpString(grp.tp);
                    if (!cleaned || cleaned === '0' || cleaned.length < 4) return;
                    const normKey = cleaned.toLowerCase();
                    if (seenTexts.has(normKey)) return;
                    seenTexts.add(normKey);

                    let hasJulDec = false;
                    let hasJanJun = false;
                    const items = Array.isArray(grp.atpItems) ? grp.atpItems : [];

                    items.forEach((item) => {
                        const month1Based = getMonthFromPlanDate(item?.planDate);
                        if (month1Based !== null) {
                            if (month1Based >= 7) hasJulDec = true;
                            else hasJanJun = true;
                        } else if (item?.semester === 1) {
                            hasJulDec = true;
                        } else if (item?.semester === 2) {
                            hasJanJun = true;
                        }
                    });

                    if (!hasJulDec && !hasJanJun) {
                        if (gIdx < Math.ceil(totalGrps / 2)) hasJulDec = true;
                        else hasJanJun = true;
                    }

                    const semVal: 1 | 2 = hasJulDec ? 1 : 2;
                    const periodLabel =
                        hasJulDec && hasJanJun
                            ? 'Jul–Jun (Sem 1 & 2)'
                            : hasJulDec
                                ? 'Jul–Des (Sem 1)'
                                : 'Jan–Jun (Sem 2)';

                    tps.push({
                        id: `tp_${idx++}`,
                        element: el.elementName || 'Umum',
                        cp: el.capaianPembelajaran || '',
                        tp: cleaned,
                        semester: semVal,
                        inJulDec: hasJulDec,
                        inJanJun: hasJanJun,
                        periodLabel
                    });
                });
            } else if (Array.isArray(alloc.tujuanPembelajaran)) {
                const total = alloc.tujuanPembelajaran.length;
                alloc.tujuanPembelajaran.forEach((tpStr, i) => {
                    const cleaned = cleanTpString(tpStr);
                    if (!cleaned || cleaned === '0' || cleaned.length < 4) return;
                    const normKey = cleaned.toLowerCase();
                    if (seenTexts.has(normKey)) return;
                    seenTexts.add(normKey);
                    const isFirstHalf = i < Math.ceil(total / 2);
                    tps.push({
                        id: `tp_${idx++}`,
                        element: el.elementName || 'Umum',
                        cp: el.capaianPembelajaran || '',
                        tp: cleaned,
                        semester: isFirstHalf ? 1 : 2,
                        inJulDec: isFirstHalf,
                        inJanJun: !isFirstHalf,
                        periodLabel: isFirstHalf ? 'Jul–Des (Sem 1)' : 'Jan–Jun (Sem 2)'
                    });
                });
            }
        });
    });

    return tps;
};

/**
 * Returns TPs strictly matching the assessment period:
 * - ASAS: only TPs from Juli–Desember (Semester 1)
 * - ASAT / ASAJ: all TPs across the entire academic year from Juli–Juni (Semester 1 + Semester 2)
 */
export const getTpsForAssessmentMode = (
    tps: LockedSubjectTpItem[],
    mode: AssessmentProcessingMode
): LockedSubjectTpItem[] => {
    if (!Array.isArray(tps) || tps.length === 0) return [];
    if (mode === 'ASAS') {
        return tps.filter((t) => t.inJulDec || t.semester === 1);
    }
    return tps;
};

/**
 * Extracts all locked Prota subjects and their Tujuan Pembelajaran (TP) for the active class.
 * Prioritizes subjects locked via `lockedProtas` for `activeClass`.
 */
export const extractLockedSubjectsAndTps = (
    activeClass: string,
    activities: any[],
    lockedProtas: Record<string, boolean>,
    currentProtaData: CurriculumData | null
): LockedSubjectCurriculum[] => {
    const gradeNum = getGradeNumberFromClass(activeClass);
    const byCanon = new Map<string, LockedSubjectCurriculum & { priority: number }>();

    const registerCandidate = (subjRaw: string, snapClass: string, dataSnap: CurriculumData) => {
        if (!subjRaw || !dataSnap || !Array.isArray(dataSnap.elements)) return;
        const lower = subjRaw.toLowerCase();
        if (lower.includes('kokurikuler') || lower.includes('kebiasaan') || lower.includes('pramuka')) return;
        // Skip IPAS for Kelas 1 & 2 unless explicitly locked
        const canon = getSubjectKey(subjRaw) || subjRaw.trim();
        if (gradeNum <= 2 && canon === 'IPAS (Ilmu Pengetahuan Alam dan Sosial)' && !isKeyLockedForClass(lockedProtas, subjRaw, activeClass)) {
            return;
        }

        const isLocked =
            isKeyLockedForClass(lockedProtas, subjRaw, activeClass) ||
            isKeyLockedForClass(lockedProtas, dataSnap.subject || subjRaw, activeClass) ||
            (Boolean(snapClass) && isSameClass(snapClass, activeClass) && isKeyLockedForClass(lockedProtas, subjRaw, snapClass));

        if (!isLocked) return;

        const tps = extractTpsFromCurriculumSnapshot(dataSnap, activeClass);
        const hasExactClass = dataSnap.elements.some((el) =>
            (el.allocations || []).some((a) => a.className && isSameClass(a.className, activeClass))
        );
        const priority = (hasExactClass ? 10 : 0) + (tps.length > 0 ? 5 : 0) + tps.length * 0.01;

        const existing = byCanon.get(canon);
        if (!existing || priority > existing.priority) {
            byCanon.set(canon, {
                canonicalName: canon,
                displayName: formatSubjectDisplayForRapor(subjRaw),
                isLocked: true,
                sourceClass: activeClass,
                tps,
                priority
            });
        }
    };

    if (currentProtaData && currentProtaData.elements) {
        registerCandidate(currentProtaData.subject || '', (currentProtaData as any).className || '', currentProtaData);
    }

    if (Array.isArray(activities)) {
        activities.forEach((act) => {
            if ((act?.type === 'ATP_JP' || act?.type === 'CP_TP') && act?.dataSnapshot?.elements) {
                registerCandidate(
                    act.subject || act.dataSnapshot.subject || '',
                    act.dataSnapshot.className || '',
                    act.dataSnapshot
                );
            }
        });
    }

    // Also include locked keys that might not have a saved snapshot yet so teachers see every locked subject
    Object.entries(lockedProtas || {}).forEach(([k, val]) => {
        if (!val) return;
        const lastIdx = k.lastIndexOf('_');
        if (lastIdx === -1) return;
        const kSubj = k.slice(0, lastIdx);
        const kClass = k.slice(lastIdx + 1);
        if (!isSameClass(kClass, activeClass)) return;
        const lower = kSubj.toLowerCase();
        if (lower.includes('kokurikuler') || lower.includes('kebiasaan') || lower.includes('pramuka')) return;

        const canon = getSubjectKey(kSubj) || kSubj.trim();
        if (!byCanon.has(canon)) {
            byCanon.set(canon, {
                canonicalName: canon,
                displayName: formatSubjectDisplayForRapor(kSubj),
                isLocked: true,
                sourceClass: activeClass,
                tps: [],
                priority: 0
            });
        }
    });

    const list = Array.from(byCanon.values()).map(({ priority: _p, ...rest }) => rest);
    list.sort((a, b) => {
        const idxA = CANONICAL_RAPOR_SUBJECT_ORDER.findIndex((s) => isSameSubject(s, a.canonicalName));
        const idxB = CANONICAL_RAPOR_SUBJECT_ORDER.findIndex((s) => isSameSubject(s, b.canonicalName));
        const orderA = idxA === -1 ? 999 : idxA;
        const orderB = idxB === -1 ? 999 : idxB;
        if (orderA !== orderB) return orderA - orderB;
        return a.displayName.localeCompare(b.displayName);
    });

    return list;
};

export const getFirstName = (fullName: string): string => {
    const clean = String(fullName || '').trim();
    if (!clean) return 'Peserta Didik';
    const parts = clean.split(/\s+/);
    return parts[0] || 'Peserta Didik';
};

const formatTpPhraseForSentence = (tpText: string): string => {
    const cleaned = cleanTpString(tpText)
        .replace(/^peserta didik (mampu|dapat)\s+/i, '')
        .replace(/^siswa (mampu|dapat)\s+/i, '')
        .replace(/^mampu\s+/i, '')
        .replace(/^dapat\s+/i, '')
        .replace(/\.+$/, '')
        .trim();
    if (!cleaned || cleaned === '0') return '';
    return cleaned.charAt(0).toLowerCase() + cleaned.slice(1);
};

/**
 * Generates clean two-paragraph Capaian Kompetensi narrative strictly anchored to Locked Prota TPs
 * and responsive to the numeric score input. Never produces literal "0" artifacts.
 */
export const buildCompetencyDescription = (
    studentFullName: string,
    score: number | null,
    masteryTpTexts: string[],
    guidanceTpTexts: string[],
    subjectDisplay: string,
    guidanceScoreOverride?: number | null
): string => {
    const firstName = getFirstName(studentFullName);
    const cleanMastery = masteryTpTexts.map(formatTpPhraseForSentence).filter(Boolean);
    const cleanGuidance = guidanceTpTexts.map(formatTpPhraseForSentence).filter(Boolean);

    const paragraphs: string[] = [];
    const numScore = typeof score === 'number' && !isNaN(score) ? score : null;

    if (numScore === null) {
        return '';
    }

    if (cleanMastery.length > 0) {
        const masteryJoined = cleanMastery.join(', serta ');
        if (numScore >= 90) {
            paragraphs.push(`Ananda ${firstName} menunjukkan penguasaan yang sangat baik dalam ${masteryJoined}.`);
        } else if (numScore >= 80) {
            paragraphs.push(`Ananda ${firstName} menunjukkan penguasaan dalam ${masteryJoined}.`);
        } else if (numScore >= 70) {
            paragraphs.push(`Ananda ${firstName} menunjukkan pemahaman dalam ${masteryJoined}.`);
        } else {
            paragraphs.push(`Ananda ${firstName} menunjukkan peningkatan dalam ${masteryJoined}.`);
        }
    } else {
        if (numScore >= 85) {
            paragraphs.push(`Ananda ${firstName} menunjukkan penguasaan yang sangat baik pada kompetensi mata pelajaran ${subjectDisplay}.`);
        } else {
            paragraphs.push(`Ananda ${firstName} menunjukkan penguasaan kompetensi dasar pada mata pelajaran ${subjectDisplay}.`);
        }
    }

    const effectiveGuidanceScore =
        typeof guidanceScoreOverride === 'number' && !isNaN(guidanceScoreOverride)
            ? guidanceScoreOverride
            : numScore;

    if (cleanGuidance.length > 0) {
        const guidanceJoined = cleanGuidance.join(', serta ');
        if (effectiveGuidanceScore >= 90) {
            paragraphs.push(`Ananda ${firstName} sudah berkembang sangat baik dalam ${guidanceJoined}.`);
        } else if (effectiveGuidanceScore >= 80) {
            paragraphs.push(`Ananda ${firstName} sudah berkembang dalam ${guidanceJoined}.`);
        } else if (effectiveGuidanceScore >= 70) {
            paragraphs.push(`Ananda ${firstName} membutuhkan penguatan dalam ${guidanceJoined}.`);
        } else {
            paragraphs.push(`Ananda ${firstName} membutuhkan bimbingan lebih lanjut dalam ${guidanceJoined}.`);
        }
    } else if (cleanMastery.length === 0 && numScore < 75) {
        paragraphs.push(
            `Ananda ${firstName} membutuhkan bimbingan lebih lanjut dalam memahami dan mempraktikkan materi ${subjectDisplay}.`
        );
    }

    return paragraphs.join('\n\n');
};

/**
 * Automatically selects Mastery TP and Developing/Guidance TP from period-filtered Locked Prota TPs
 * purely based on the score and assessment mode (Juli-Desember for ASAS; Juli-Juni for ASAT/ASAJ).
 */
export const autoAssignTpsForSubject = (
    tps: LockedSubjectTpItem[],
    mode: AssessmentProcessingMode,
    score: number | null
): { masteryIds: string[]; guidanceIds: string[] } => {
    const pool = getTpsForAssessmentMode(tps, mode);
    if (pool.length === 0 || score === null || isNaN(score)) {
        return { masteryIds: [], guidanceIds: [] };
    }

    if (pool.length === 1) {
        return { masteryIds: [pool[0].id], guidanceIds: [] };
    }

    const masteryIds: string[] = [];
    const guidanceIds: string[] = [];

    if (score >= 90) {
        // High mastery across the period (Juli-Des for ASAS, or across Juli-Juni for ASAT/ASAJ)
        masteryIds.push(pool[0].id);
        if (pool.length >= 4) {
            masteryIds.push(pool[Math.floor(pool.length / 2)].id);
        } else if (pool.length >= 3) {
            masteryIds.push(pool[1].id);
        }
        guidanceIds.push(pool[pool.length - 1].id);
    } else if (score >= 80) {
        masteryIds.push(pool[0].id);
        if (pool.length >= 5) {
            masteryIds.push(pool[Math.floor(pool.length / 2)].id);
        }
        guidanceIds.push(pool[pool.length - 1].id);
    } else if (score >= 70) {
        masteryIds.push(pool[0].id);
        guidanceIds.push(pool[pool.length - 1].id);
    } else {
        // Score < 70: 1 foundational TP mastered/improved, complex/last TPs need guidance
        masteryIds.push(pool[0].id);
        if (pool.length >= 3) {
            guidanceIds.push(pool[pool.length - 2].id, pool[pool.length - 1].id);
        } else {
            guidanceIds.push(pool[pool.length - 1].id);
        }
    }

    return { masteryIds, guidanceIds };
};

export const generateAutoSubjectGradeFromScore = (
    studentFullName: string,
    subj: LockedSubjectCurriculum,
    mode: AssessmentProcessingMode,
    score: number | null,
    existingTpScores?: Record<string, number | null>,
    tpScoreMode: TpScoreCalculationMode = 'average'
): SubjectGradeEntry => {
    const periodTps = getTpsForAssessmentMode(subj.tps, mode);
    const assigned = autoAssignTpsForSubject(subj.tps, mode, score);
    const masteryTexts = assigned.masteryIds
        .map((id) => periodTps.find((t) => t.id === id)?.tp || '')
        .filter(Boolean);
    const guidanceTexts = assigned.guidanceIds
        .map((id) => periodTps.find((t) => t.id === id)?.tp || '')
        .filter(Boolean);

    return {
        subjectKey: subj.canonicalName,
        subjectDisplay: subj.displayName,
        score,
        tpScores: existingTpScores,
        tpScoreMode,
        masteryTpIds: assigned.masteryIds,
        guidanceTpIds: assigned.guidanceIds,
        competencyDescription: buildCompetencyDescription(
            studentFullName,
            score,
            masteryTexts,
            guidanceTexts,
            subj.displayName
        )
    };
};

/**
 * Computes Nilai Akhir (0-100) and automatically picks Highest Mastery TP(s) vs Lowest Guidance/Developing TP
 * directly from individual per-TP scores entered in "Tabel Input Nilai Semua Siswa".
 */
export const generateAutoSubjectGradeFromTpScores = (
    studentFullName: string,
    subj: LockedSubjectCurriculum,
    mode: AssessmentProcessingMode,
    tpScores: Record<string, number | null>,
    tpScoreMode: TpScoreCalculationMode = 'average',
    fallbackAggregateScore: number | null = null
): SubjectGradeEntry => {
    const periodTps = getTpsForAssessmentMode(subj.tps, mode);
    const entered = periodTps
        .map((tpItem) => ({
            tpItem,
            val: tpScores[tpItem.id]
        }))
        .filter((x): x is { tpItem: LockedSubjectTpItem; val: number } => typeof x.val === 'number' && !isNaN(x.val));

    if (entered.length === 0) {
        return generateAutoSubjectGradeFromScore(
            studentFullName,
            subj,
            mode,
            fallbackAggregateScore,
            tpScores,
            tpScoreMode
        );
    }

    const total = entered.reduce((acc, item) => acc + item.val, 0);
    const finalScore =
        tpScoreMode === 'sum'
            ? Math.min(100, Math.max(0, Math.round(total)))
            : Math.min(100, Math.max(0, Math.round(total / entered.length)));

    const sortedDesc = [...entered].sort((a, b) => b.val - a.val);
    const highest = sortedDesc[0];
    const masteryIds: string[] = [highest.tpItem.id];

    const idealMaxPerTp = tpScoreMode === 'sum' ? 100 / Math.max(1, periodTps.length) : 100;
    if (sortedDesc.length >= 3) {
        const second = sortedDesc[1];
        if (second.val >= idealMaxPerTp * 0.85) {
            masteryIds.push(second.tpItem.id);
        }
    }

    const guidanceIds: string[] = [];
    let normalizedLowestScore: number | null = null;

    if (sortedDesc.length >= 2) {
        const lowest = sortedDesc[sortedDesc.length - 1];
        if (!masteryIds.includes(lowest.tpItem.id)) {
            guidanceIds.push(lowest.tpItem.id);
            normalizedLowestScore =
                tpScoreMode === 'sum'
                    ? Math.min(100, Math.round((lowest.val / idealMaxPerTp) * 100))
                    : lowest.val;
        }
    }

    const masteryTexts = masteryIds
        .map((id) => periodTps.find((t) => t.id === id)?.tp || '')
        .filter(Boolean);
    const guidanceTexts = guidanceIds
        .map((id) => periodTps.find((t) => t.id === id)?.tp || '')
        .filter(Boolean);

    return {
        subjectKey: subj.canonicalName,
        subjectDisplay: subj.displayName,
        score: finalScore,
        tpScores,
        tpScoreMode,
        masteryTpIds: masteryIds,
        guidanceTpIds: guidanceIds,
        competencyDescription: buildCompetencyDescription(
            studentFullName,
            finalScore,
            masteryTexts,
            guidanceTexts,
            subj.displayName,
            normalizedLowestScore
        )
    };
};

/**
 * Generates class-specific AND locked-Prota TP-linked selectable Extracurricular presets
 * for Pramuka, Olahraga, and Seni Rupa.
 */
export const buildExtracurricularPresets = (
    className: string,
    lockedSubjects: LockedSubjectCurriculum[]
): Record<'pramuka' | 'olahraga' | 'seni_rupa', ExtracurricularPresetOption[]> => {
    const grade = getGradeNumberFromClass(className);
    const fase = getFaseLetterFromClass(className);
    const pramukaLevel = grade <= 4 ? 'Siaga' : 'Penggalang Pemula';

    const findTpsBySubjectMatch = (keywords: string[]): LockedSubjectTpItem[] => {
        const matched = lockedSubjects.find((s) =>
            keywords.some((kw) => s.canonicalName.toLowerCase().includes(kw) || s.displayName.toLowerCase().includes(kw))
        );
        return matched ? matched.tps : [];
    };

    const pjokTps = findTpsBySubjectMatch(['pjok', 'jasmani', 'olahraga']);
    const seniTps = findTpsBySubjectMatch(['seni rupa', 'seni budaya']);
    const ppknTps = findTpsBySubjectMatch(['pancasila', 'ppkn']);

    // 1. PRAMUKA presets (Kelas-scoped + linked to Pendidikan Pancasila locked Prota TPs if available)
    const ppknTp1 = ppknTps[0]?.tp ? formatTpPhraseForSentence(ppknTps[0].tp) : '';
    const ppknTp2 = ppknTps[1]?.tp ? formatTpPhraseForSentence(ppknTps[1].tp) : '';

    const pramukaClassFocus =
        grade <= 2
            ? `kegiatan kepramukaan Siaga Mula Kelas ${grade} (baris-berbaris sederhana, bernyanyi lagu wajib, dan kerapian diri)`
            : grade <= 4
                ? `kegiatan kepramukaan ${pramukaLevel} Kelas ${grade} (kerja sama regu, tali-temali dasar, dan kecakapan SKU)`
                : `kegiatan kepramukaan ${pramukaLevel} Kelas ${grade} (kepemimpinan regu, sandi/kompas, dan bakti masyarakat)`;

    const pramukaPresets: ExtracurricularPresetOption[] = [
        {
            id: `pramuka_sb_k${grade}`,
            category: 'pramuka',
            label: `Sangat Baik — Disiplin & Kepemimpinan (Kelas ${grade})`,
            level: 'Sangat Baik',
            linkedTp: ppknTps[0]?.tp || `Standar Pramuka ${pramukaLevel} Kelas ${grade} (Fase ${fase})`,
            isFromLockedProta: Boolean(ppknTp1),
            description: ppknTp1
                ? `Sangat aktif dan menunjukkan sikap disiplin, tanggung jawab, serta kerja sama yang sangat baik dalam ${pramukaClassFocus}, selaras dengan capaian ${ppknTp1}.`
                : `Sangat aktif dan menunjukkan sikap disiplin, tanggung jawab, serta kerja sama regu yang sangat baik dalam ${pramukaClassFocus}.`
        },
        {
            id: `pramuka_b_k${grade}`,
            category: 'pramuka',
            label: `Baik — Kerja Sama & Kemandirian (Kelas ${grade})`,
            level: 'Baik',
            linkedTp: ppknTps[1]?.tp || ppknTps[0]?.tp || `Standar Pramuka ${pramukaLevel} Kelas ${grade}`,
            isFromLockedProta: Boolean(ppknTp2 || ppknTp1),
            description: (ppknTp2 || ppknTp1)
                ? `Menunjukkan sikap disiplin, tanggung jawab, dan kerja sama yang baik dalam ${pramukaClassFocus} serta mampu menerapkan ${ppknTp2 || ppknTp1}.`
                : `Menunjukkan sikap disiplin, tanggung jawab, dan kerja sama yang baik dalam mengikuti seluruh kegiatan kepramukaan ${pramukaLevel} Kelas ${grade}.`
        },
        {
            id: `pramuka_c_k${grade}`,
            category: 'pramuka',
            label: `Cukup — Berkembang dalam Kemandirian (Kelas ${grade})`,
            level: 'Cukup',
            linkedTp: ppknTps[0]?.tp || `Standar Pramuka ${pramukaLevel} Kelas ${grade}`,
            isFromLockedProta: Boolean(ppknTp1),
            description: `Mengikuti ${pramukaClassFocus} dengan cukup baik dan terus berkembang dalam kemandirian serta ketertiban berbaris.`
        }
    ];

    // 2. OLAHRAGA presets (Kelas-scoped + linked to PJOK locked Prota TPs)
    const pjokTp1 = pjokTps[0]?.tp ? formatTpPhraseForSentence(pjokTps[0].tp) : '';
    const pjokTp2 = pjokTps[1]?.tp ? formatTpPhraseForSentence(pjokTps[1].tp) : '';
    const olahragaFallbackFocus =
        grade <= 2
            ? `gerak dasar lokomotor, non-lokomotor, dan manipulatif Kelas ${grade}`
            : grade <= 4
                ? `kombinasi pola gerak dasar permainan bola kecil/besar dan kebugaran jasmani Kelas ${grade}`
                : `variasi dan kombinasi gerak permainan tim, atletik, dan sportivitas Kelas ${grade}`;

    const olahragaPresets: ExtracurricularPresetOption[] = [
        {
            id: `olahraga_sb_k${grade}`,
            category: 'olahraga',
            label: `Sangat Baik — Terampil & Sportif (Kelas ${grade})`,
            level: 'Sangat Baik',
            linkedTp: pjokTps[0]?.tp || olahragaFallbackFocus,
            isFromLockedProta: Boolean(pjokTp1),
            description: pjokTp1
                ? `Sangat aktif mengikuti kegiatan olahraga dengan semangat tinggi, sportif, dan terampil dalam ${pjokTp1}.`
                : `Sangat aktif mengikuti kegiatan olahraga dengan semangat tinggi, menjunjung sportivitas, dan menguasai ${olahragaFallbackFocus}.`
        },
        {
            id: `olahraga_b_k${grade}`,
            category: 'olahraga',
            label: `Baik — Aktif & Gerak Dasar Baik (Kelas ${grade})`,
            level: 'Baik',
            linkedTp: pjokTps[1]?.tp || pjokTps[0]?.tp || olahragaFallbackFocus,
            isFromLockedProta: Boolean(pjokTp2 || pjokTp1),
            description: (pjokTp2 || pjokTp1)
                ? `Aktif mengikuti kegiatan olahraga dengan semangat dan menunjukkan kemampuan yang baik dalam ${pjokTp2 || pjokTp1}.`
                : `Aktif mengikuti kegiatan olahraga dengan semangat dan memiliki kemampuan ${olahragaFallbackFocus} yang baik.`
        },
        {
            id: `olahraga_c_k${grade}`,
            category: 'olahraga',
            label: `Cukup — Perlu Pembiasaan Rutin (Kelas ${grade})`,
            level: 'Cukup',
            linkedTp: pjokTps[0]?.tp || olahragaFallbackFocus,
            isFromLockedProta: Boolean(pjokTp1),
            description: pjokTp1
                ? `Cukup aktif berpartisipasi dalam latihan olahraga Kelas ${grade} dan terus berlatih meningkatkan koordinasi gerak pada ${pjokTp1}.`
                : `Cukup aktif berpartisipasi dalam kegiatan olahraga Kelas ${grade} dan perlu terus membiasakan latihan kelenturan serta kebugaran.`
        }
    ];

    // 3. SENI RUPA presets (Kelas-scoped + linked to Seni Rupa / Seni Budaya locked Prota TPs)
    const seniTp1 = seniTps[0]?.tp ? formatTpPhraseForSentence(seniTps[0].tp) : '';
    const seniTp2 = seniTps[1]?.tp ? formatTpPhraseForSentence(seniTps[1].tp) : '';
    const seniFallbackFocus =
        grade <= 2
            ? `menggambar bentuk sederhana, mewarnai rapi, dan kolase dasar Kelas ${grade}`
            : grade <= 4
                ? `menggambar perspektif/dekoratif, komposisi warna, dan karya kriya Kelas ${grade}`
                : `menerapkan prinsip desain keseimbangan, proporsi objek, dan kreasi seni rupa terapan Kelas ${grade}`;

    const seniPresets: ExtracurricularPresetOption[] = [
        {
            id: `seni_sb_k${grade}`,
            category: 'seni_rupa',
            label: `Sangat Baik — Kreatif & Estetis (Kelas ${grade})`,
            level: 'Sangat Baik',
            linkedTp: seniTps[0]?.tp || seniFallbackFocus,
            isFromLockedProta: Boolean(seniTp1),
            description: seniTp1
                ? `Sangat kreatif dan teliti dalam mengekspresikan ide karya seni rupa serta sangat terampil dalam ${seniTp1}.`
                : `Sangat kreatif, teliti, dan mampu mengekspresikan ide estetis dalam ${seniFallbackFocus} dengan hasil sangat rapi.`
        },
        {
            id: `seni_b_k${grade}`,
            category: 'seni_rupa',
            label: `Baik — Karya Rapi & Imajinatif (Kelas ${grade})`,
            level: 'Baik',
            linkedTp: seniTps[1]?.tp || seniTps[0]?.tp || seniFallbackFocus,
            isFromLockedProta: Boolean(seniTp2 || seniTp1),
            description: (seniTp2 || seniTp1)
                ? `Mampu mengekspresikan ide melalui karya seni rupa dengan cukup kreatif dan rapi, khususnya dalam ${seniTp2 || seniTp1}.`
                : `Mampu mengekspresikan ide melalui karya seni rupa dengan kreatif dan rapi pada kegiatan ${seniFallbackFocus}.`
        },
        {
            id: `seni_c_k${grade}`,
            category: 'seni_rupa',
            label: `Cukup — Berkembang dalam Ketelitian (Kelas ${grade})`,
            level: 'Cukup',
            linkedTp: seniTps[0]?.tp || seniFallbackFocus,
            isFromLockedProta: Boolean(seniTp1),
            description: seniTp1
                ? `Mampu menyelesaikan karya seni rupa dengan cukup baik dan perlu meningkatkan ketelitian serta kerapian dalam ${seniTp1}.`
                : `Mampu mengikuti kegiatan seni rupa Kelas ${grade} dengan cukup baik serta terus berlatih kerapian dan perpaduan warna.`
        }
    ];

    // Also add extra options per individual locked PJOK / Seni Rupa TP if the locked Prota has > 2 TPs!
    pjokTps.slice(2, 5).forEach((tpItem, idx) => {
        const phrase = formatTpPhraseForSentence(tpItem.tp);
        if (!phrase) return;
        olahragaPresets.push({
            id: `olahraga_tp_locked_${idx + 3}_k${grade}`,
            category: 'olahraga',
            label: `TP Prota #${idx + 3}: ${tpItem.tp.slice(0, 48)}${tpItem.tp.length > 48 ? '...' : ''}`,
            level: 'Baik',
            linkedTp: tpItem.tp,
            isFromLockedProta: true,
            description: `Aktif dan antusias mengikuti kegiatan olahraga Kelas ${grade}, khususnya dalam ${phrase}.`
        });
    });

    seniTps.slice(2, 5).forEach((tpItem, idx) => {
        const phrase = formatTpPhraseForSentence(tpItem.tp);
        if (!phrase) return;
        seniPresets.push({
            id: `seni_tp_locked_${idx + 3}_k${grade}`,
            category: 'seni_rupa',
            label: `TP Prota #${idx + 3}: ${tpItem.tp.slice(0, 48)}${tpItem.tp.length > 48 ? '...' : ''}`,
            level: 'Baik',
            linkedTp: tpItem.tp,
            isFromLockedProta: true,
            description: `Kreatif dalam berkarya seni rupa Kelas ${grade}, ditunjukkan melalui kemampuan ${phrase}.`
        });
    });

    return {
        pramuka: pramukaPresets,
        olahraga: olahragaPresets,
        seni_rupa: seniPresets
    };
};

export const getKokurikulerPresets = (className: string): KokurikulerPresetOption[] => {
    const grade = getGradeNumberFromClass(className);
    return [
        {
            id: 'koku_lingkungan_k' + grade,
            label: 'Peduli Lingkungan & Tanggung Jawab (Gerakan Sekolah Bersih)',
            descriptionTemplate:
                'Ananda {{nama}} sudah mahir dalam penerapan subdimensi Kemandirian dan Kerja Sama pada kegiatan Pembiasaan 7 Kebiasaan Anak Indonesia Hebat, dan sudah mulai berkembang dalam penerapan subdimensi Peduli Lingkungan serta Tanggung Jawab yang terlihat pada kegiatan Gerakan Sekolah Bersih dan Pengelolaan Sampah.'
        },
        {
            id: 'koku_hebat_k' + grade,
            label: '7 Kebiasaan Anak Indonesia Hebat (Disiplin & Gemar Belajar)',
            descriptionTemplate:
                'Ananda {{nama}} menunjukkan konsistensi yang sangat baik dalam penerapan subdimensi Bangun Pagi, Beribadah, dan Gemar Belajar, serta terus berkembang dalam penerapan subdimensi Bermasyarakat pada proyek kokurikuler Kelas ' + grade + '.'
        },
        {
            id: 'koku_pancasila_k' + grade,
            label: 'Gotong Royong & Kreativitas Proyek Kelas ' + grade,
            descriptionTemplate:
                'Ananda {{nama}} sudah mahir dalam bekerja sama dan menghargai pendapat teman saat kegiatan proyek kokurikuler Kelas ' + grade + ', serta menunjukkan perkembangan positif dalam kemandirian dan kreativitas menghasilkan karya sederhana.'
        }
    ];
};

export const formatKokurikulerText = (template: string, studentFullName: string): string => {
    const first = getFirstName(studentFullName);
    return template.replace(/\{\{nama\}\}/g, first);
};

export const buildSmartTeacherNote = (
    studentFullName: string,
    grades: Record<string, SubjectGradeEntry>,
    mode: AssessmentProcessingMode,
    className: string
): string => {
    const first = getFirstName(studentFullName);
    const entries = Object.values(grades).filter((g) => typeof g.score === 'number' && !isNaN(g.score));
    if (entries.length === 0) {
        return `Ananda ${first} menunjukkan semangat belajar yang baik selama mengikuti pembelajaran di ${className}. Pertahankan sikap disiplin dan terus giat berlatih di sekolah maupun di rumah.`;
    }
    const sorted = [...entries].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
    const best = sorted[0];
    const lowest = sorted[sorted.length - 1];
    const avg = sorted.reduce((sum, g) => sum + (g.score ?? 0), 0) / sorted.length;

    if (mode === 'ASAJ') {
        if (avg >= 85) {
            return `Selamat atas kelulusan Ananda ${first}. Prestasi belajar sangat baik terutama pada mata pelajaran ${best.subjectDisplay}. Teruslah bersemangat melanjutkan pendidikan ke jenjang SMP/MTs.`;
        }
        return `Ananda ${first} telah menyelesaikan seluruh rangkaian pembelajaran jenjang SD dengan baik, terutama pada mata pelajaran ${best.subjectDisplay}. Tetap tingkatkan fokus belajar pada ${lowest.subjectDisplay} untuk jenjang berikutnya.`;
    }

    if (avg >= 85) {
        return `Ananda ${first} menunjukkan perkembangan belajar yang sangat baik dan konsisten, terutama pada mata pelajaran ${best.subjectDisplay}. Pertahankan semangat belajar dan ketekunan Ananda.`;
    }
    if (best.subjectKey !== lowest.subjectKey && (lowest.score ?? 100) < 78) {
        return `Ananda ${first} sudah menunjukkan kemajuan belajar yang baik pada ${best.subjectDisplay}, namun perlu meningkatkan fokus serta latihan rutin pada mata pelajaran ${lowest.subjectDisplay}.`;
    }
    return `Ananda ${first} menunjukkan banyak perkembangan dalam kemampuan belajar, terutama pada mata pelajaran ${best.subjectDisplay}. Tingkatkan fokus Ananda dalam mengikuti setiap kegiatan pembelajaran.`;
};

/**
 * Sums Sakit / Izin / Alfa across all attendance matrix storage keys for `activeClass`.
 */
export const extractAttendanceFromPresensi = (
    activeClass: string,
    studentId: string
): AttendanceSummary => {
    let sakit = 0;
    let izin = 0;
    let alfa = 0;
    try {
        const prefix = `prota_attendance_matrix_${activeClass}_`;
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (!key || !key.startsWith(prefix)) continue;
            const raw = localStorage.getItem(key);
            if (!raw) continue;
            const matrix = JSON.parse(raw);
            const studentMap = matrix?.[studentId];
            if (!studentMap || typeof studentMap !== 'object') continue;
            Object.values(studentMap).forEach((val) => {
                if (val === 'S') sakit += 1;
                else if (val === 'I') izin += 1;
                else if (val === 'A') alfa += 1;
            });
        }
    } catch {
        // Safe fallback if localStorage inaccessible
    }
    return { sakit, izin, alfa };
};

export const getDecisionDefaultForMode = (
    mode: AssessmentProcessingMode
): StudentRaporRecord['decisionStatus'] => {
    if (mode === 'ASAJ') return 'LULUS';
    if (mode === 'ASAT') return 'NAIK';
    return 'LANJUT_SEMESTER';
};

export const formatDecisionTextLines = (
    decisionStatus: StudentRaporRecord['decisionStatus'],
    mode: AssessmentProcessingMode,
    className: string,
    schoolName: string,
    customText?: string
): { headline: string; suffix: string } => {
    if (customText && customText.trim()) {
        return { headline: customText.trim(), suffix: `dari ${schoolName}` };
    }
    const grade = getGradeNumberFromClass(className);
    const nextGrade = Math.min(6, grade + 1);
    const nextRomanMap: Record<number, string> = { 2: 'II', 3: 'III', 4: 'IV', 5: 'V', 6: 'VI' };
    const currentRoman = getRomanClass(className);

    if (mode === 'ASAJ' || decisionStatus === 'LULUS' || decisionStatus === 'TIDAK_LULUS') {
        return {
            headline: decisionStatus === 'TIDAK_LULUS' ? 'TIDAK LULUS' : 'LULUS',
            suffix: `dari ${schoolName}`
        };
    }

    if (mode === 'ASAT') {
        if (decisionStatus === 'TINGGAL') {
            return {
                headline: `TINGGAL DI KELAS ${currentRoman} (${className.toUpperCase()})`,
                suffix: `di ${schoolName}`
            };
        }
        return {
            headline: `NAIK KE KELAS ${nextRomanMap[nextGrade] || nextGrade} (KELAS ${nextGrade})`,
            suffix: `di ${schoolName}`
        };
    }

    return {
        headline: `MELANJUTKAN KE SEMESTER II (GENAP)`,
        suffix: `di Kelas ${currentRoman} ${schoolName}`
    };
};

export const getSumatifStorageKey = (className: string, mode: AssessmentProcessingMode): string => {
    const cleanClass = String(className || 'Kelas 1').trim();
    return `prota_pengolahan_sumatif_${cleanClass}_${mode}`;
};

export const SCHOOL_REPORT_PROFILE_STORAGE_KEY = 'prota_school_report_profile_v1';
