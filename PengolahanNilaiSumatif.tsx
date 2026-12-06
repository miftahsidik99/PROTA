import React, { useEffect, useMemo, useState } from 'react';
import {
    Award,
    BookOpen,
    Check,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    ClipboardList,
    Download,
    Eye,
    FileSpreadsheet,
    FileText,
    Lock,
    Plus,
    RefreshCw,
    Save,
    School,
    Sparkles,
    UserCheck,
    Users,
    AlertCircle
} from 'lucide-react';
import { CurriculumData } from './curriculumHelper';
import {
    AssessmentProcessingMode,
    buildExtracurricularPresets,
    buildSmartTeacherNote,
    extractAttendanceFromPresensi,
    extractLockedSubjectsAndTps,
    formatDecisionTextLines,
    formatKokurikulerText,
    generateAutoSubjectGradeFromScore,
    generateAutoSubjectGradeFromTpScores,
    getAvailableSumatifModes,
    getDecisionDefaultForMode,
    getFaseLetterFromClass,
    getGradeNumberFromClass,
    getKokurikulerPresets,
    getRomanClass,
    getSumatifStorageKey,
    getTpsForAssessmentMode,
    LockedSubjectCurriculum,
    PengolahanSumatifState,
    sanitizeSumatifModeForClass,
    SCHOOL_REPORT_PROFILE_STORAGE_KEY,
    SchoolReportProfile,
    StudentRaporRecord,
    StudentRecordExtended,
    SubjectGradeEntry,
    TpScoreCalculationMode
} from './pengolahanSumatifHelper';
import { exportBatchRaporPdf, exportSingleRaporPdf } from './raporPdfExporter';

interface PengolahanNilaiSumatifProps {
    user: any;
    userIdentity: {
        authorName: string;
        nip?: string;
        institutionName: string;
        npsn?: string;
        kepalaSekolah?: string;
        nipKepalaSekolah?: string;
        academicYear: string;
        semester: string;
        assignedClass: string;
        location?: string;
        city?: string;
        [key: string]: any;
    };
    selectedClass: string;
    activities: any[];
    lockedProtas: Record<string, boolean>;
    currentProtaData: CurriculumData | null;
    onNavigate: (view: any) => void;
    notify: (message: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

type ActiveTab = 'kelengkapan' | 'nilai_tp' | 'ekstra_catatan' | 'pratinjau_pdf';
type GradeViewMode = 'per_siswa' | 'rekap_tabel';

const safeReadJson = <T,>(key: string, fallback: T): T => {
    try {
        const raw = localStorage.getItem(key);
        if (!raw) return fallback;
        return JSON.parse(raw) as T;
    } catch {
        return fallback;
    }
};

const cleanDisplayVal = (val?: string | null, fallback = '-'): string => {
    const s = String(val ?? '').trim();
    if (!s || s === '0' || s.toLowerCase().includes('jika tidak di isi')) return fallback;
    return s;
};

const formatIndoDateDisplay = (dateStr?: string): string => {
    const raw = String(dateStr || '').trim();
    if (!raw) return '-';
    const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return raw;
    const months = [
        'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
        'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
    ];
    const mIdx = Math.max(0, Math.min(11, parseInt(match[2], 10) - 1));
    return `${parseInt(match[3], 10)} ${months[mIdx]} ${match[1]}`;
};

export const PengolahanNilaiSumatif: React.FC<PengolahanNilaiSumatifProps> = ({
    user,
    userIdentity,
    selectedClass,
    activities,
    lockedProtas,
    currentProtaData,
    onNavigate,
    notify
}) => {
    // User's registered class locked from profile/registration
    const activeClass = userIdentity?.assignedClass || user?.assignedClass || selectedClass || 'Kelas 1';
    const gradeNum = getGradeNumberFromClass(activeClass);
    const isClass6 = gradeNum === 6;
    const romanClass = getRomanClass(activeClass);
    const faseLetter = getFaseLetterFromClass(activeClass);

    const availableModes = useMemo(() => getAvailableSumatifModes(activeClass), [activeClass]);
    const defaultModeFromProfile = useMemo<AssessmentProcessingMode>(() => {
        const semLower = String(userIdentity?.semester || '').toLowerCase();
        if (semLower.includes('genap') || semLower.includes('2')) {
            return isClass6 ? 'ASAJ' : 'ASAT';
        }
        return 'ASAS';
    }, [userIdentity?.semester, isClass6]);

    const [mode, setMode] = useState<AssessmentProcessingMode>(() =>
        sanitizeSumatifModeForClass(defaultModeFromProfile, activeClass)
    );

    useEffect(() => {
        setMode((prev) => sanitizeSumatifModeForClass(prev, activeClass));
    }, [activeClass]);

    const activeModeMeta = useMemo(
        () => availableModes.find((m) => m.id === mode) || availableModes[0],
        [availableModes, mode]
    );

    const [activeTab, setActiveTab] = useState<ActiveTab>('nilai_tp');
    const [gradeViewMode, setGradeViewMode] = useState<GradeViewMode>('per_siswa');
    const [selectedMatrixSubjectKey, setSelectedMatrixSubjectKey] = useState<string>('');
    const [tpScoreMode, setTpScoreMode] = useState<TpScoreCalculationMode>('average');

    // 1. Locked Prota Subjects & TPs for activeClass
    const lockedSubjects = useMemo<LockedSubjectCurriculum[]>(
        () => extractLockedSubjectsAndTps(activeClass, activities, lockedProtas, currentProtaData),
        [activeClass, activities, lockedProtas, currentProtaData]
    );

    useEffect(() => {
        if (lockedSubjects.length === 0) {
            setSelectedMatrixSubjectKey('__ALL__');
        } else if (
            selectedMatrixSubjectKey !== '__ALL__' &&
            !lockedSubjects.some((s) => s.canonicalName === selectedMatrixSubjectKey)
        ) {
            setSelectedMatrixSubjectKey(lockedSubjects[0].canonicalName);
        }
    }, [lockedSubjects, selectedMatrixSubjectKey]);

    const activeMatrixSubject = useMemo(
        () => lockedSubjects.find((s) => s.canonicalName === selectedMatrixSubjectKey) || null,
        [lockedSubjects, selectedMatrixSubjectKey]
    );

    // 2. Extracurricular & Kokurikuler Presets (Class-scoped + Locked-Prota TP-linked)
    const extraPresets = useMemo(
        () => buildExtracurricularPresets(activeClass, lockedSubjects),
        [activeClass, lockedSubjects]
    );
    const kokuPresets = useMemo(() => getKokurikulerPresets(activeClass), [activeClass]);

    // 3. School Report Profile (synced with userIdentity + extended Page 2 fields)
    const [schoolProfile, setSchoolProfile] = useState<SchoolReportProfile>(() => {
        const saved = safeReadJson<Partial<SchoolReportProfile>>(SCHOOL_REPORT_PROFILE_STORAGE_KEY, {});
        const defaultLoc = userIdentity?.location || userIdentity?.city || 'Sukatinggal';
        return {
            schoolName: userIdentity?.institutionName || saved.schoolName || 'SDN SUKATINGGAL',
            npsn: userIdentity?.npsn || saved.npsn || '20206022',
            schoolAddress: saved.schoolAddress || `Kp. ${defaultLoc}`,
            postalCode: saved.postalCode || '40386',
            village: saved.village || defaultLoc,
            district: saved.district || 'Kertasari',
            regency: saved.regency || 'Bandung',
            province: saved.province || 'Jawa Barat',
            website: saved.website || '-',
            email: saved.email || '-',
            reportLocation: saved.reportLocation || defaultLoc,
            reportDateText: saved.reportDateText || (mode === 'ASAS' ? 'Desember 2026' : 'Juni 2027'),
            academicYear: userIdentity?.academicYear || saved.academicYear || '2026/2027',
            teacherName: userIdentity?.authorName || saved.teacherName || 'Guru Kelas, S.Pd.',
            teacherNip: userIdentity?.nip || saved.teacherNip || '-',
            headmasterName: userIdentity?.kepalaSekolah || saved.headmasterName || 'Kepala Sekolah, S.Pd.',
            headmasterNip: userIdentity?.nipKepalaSekolah || saved.headmasterNip || '-'
        };
    });

    // Keep core profile fields synced when userIdentity updates
    useEffect(() => {
        setSchoolProfile((prev) => ({
            ...prev,
            schoolName: userIdentity?.institutionName || prev.schoolName,
            npsn: userIdentity?.npsn || prev.npsn,
            academicYear: userIdentity?.academicYear || prev.academicYear,
            teacherName: userIdentity?.authorName || prev.teacherName,
            teacherNip: userIdentity?.nip || prev.teacherNip,
            headmasterName: userIdentity?.kepalaSekolah || prev.headmasterName,
            headmasterNip: userIdentity?.nipKepalaSekolah || prev.headmasterNip,
            reportLocation: userIdentity?.location || userIdentity?.city || prev.reportLocation
        }));
    }, [userIdentity]);

    const saveSchoolProfile = (next: SchoolReportProfile) => {
        setSchoolProfile(next);
        try {
            localStorage.setItem(SCHOOL_REPORT_PROFILE_STORAGE_KEY, JSON.stringify(next));
        } catch {}
    };

    // 4. Students List synced with Daftar Siswa (`prota_students_${activeClass}`)
    const studentStorageKey = `prota_students_${activeClass}`;
    const [students, setStudents] = useState<StudentRecordExtended[]>(() =>
        safeReadJson<StudentRecordExtended[]>(studentStorageKey, [])
    );

    useEffect(() => {
        setStudents(safeReadJson<StudentRecordExtended[]>(studentStorageKey, []));
    }, [studentStorageKey]);

    const persistStudents = (nextList: StudentRecordExtended[]) => {
        setStudents(nextList);
        try {
            localStorage.setItem(studentStorageKey, JSON.stringify(nextList));
        } catch {}
    };

    const [selectedStudentId, setSelectedStudentId] = useState<string>('');
    useEffect(() => {
        if (students.length === 0) {
            setSelectedStudentId('');
        } else if (!students.some((s) => s.id === selectedStudentId)) {
            setSelectedStudentId(students[0].id);
        }
    }, [students, selectedStudentId]);

    const selectedStudent = useMemo(
        () => students.find((s) => s.id === selectedStudentId) || students[0] || null,
        [students, selectedStudentId]
    );

    // 5. Summative Rapor Records State (`prota_pengolahan_sumatif_${activeClass}_${mode}`)
    const sumatifStorageKey = getSumatifStorageKey(activeClass, mode);
    const [recordsByStudentId, setRecordsByStudentId] = useState<Record<string, StudentRaporRecord>>(() => {
        const saved = safeReadJson<PengolahanSumatifState | null>(sumatifStorageKey, null);
        return saved?.recordsByStudentId || {};
    });

    useEffect(() => {
        const saved = safeReadJson<PengolahanSumatifState | null>(sumatifStorageKey, null);
        setRecordsByStudentId(saved?.recordsByStudentId || {});
    }, [sumatifStorageKey]);

    const persistRecords = (nextMap: Record<string, StudentRaporRecord>) => {
        setRecordsByStudentId(nextMap);
        try {
            const payload: PengolahanSumatifState = {
                mode,
                recordsByStudentId: nextMap,
                updatedAt: new Date().toISOString()
            };
            localStorage.setItem(sumatifStorageKey, JSON.stringify(payload));
        } catch {}
    };

    // Helper: create a complete initialized StudentRaporRecord for any student
    const createDefaultRecordForStudent = (student: StudentRecordExtended): StudentRaporRecord => {
        const grades: Record<string, SubjectGradeEntry> = {};
        lockedSubjects.forEach((subj) => {
            grades[subj.canonicalName] = generateAutoSubjectGradeFromScore(student.name, subj, mode, null);
        });

        const defaultKoku = kokuPresets[0];
        const defaultPramuka = extraPresets.pramuka[1] || extraPresets.pramuka[0];
        const defaultOlahraga = extraPresets.olahraga[1] || extraPresets.olahraga[0];
        const defaultSeni = extraPresets.seni_rupa[1] || extraPresets.seni_rupa[0];
        const presensi = extractAttendanceFromPresensi(activeClass, student.id);

        return {
            studentId: student.id,
            grades,
            kokurikulerPresetId: defaultKoku?.id || '',
            kokurikulerDescription: defaultKoku ? formatKokurikulerText(defaultKoku.descriptionTemplate, student.name) : '',
            extracurriculars: {
                pramuka: {
                    id: 'pramuka',
                    name: 'Pramuka',
                    presetId: defaultPramuka?.id || '',
                    linkedTp: defaultPramuka?.linkedTp || '',
                    description: defaultPramuka?.description || ''
                },
                olahraga: {
                    id: 'olahraga',
                    name: 'Olahraga',
                    presetId: defaultOlahraga?.id || '',
                    linkedTp: defaultOlahraga?.linkedTp || '',
                    description: defaultOlahraga?.description || ''
                },
                seni_rupa: {
                    id: 'seni_rupa',
                    name: 'Seni Rupa',
                    presetId: defaultSeni?.id || '',
                    linkedTp: defaultSeni?.linkedTp || '',
                    description: defaultSeni?.description || ''
                }
            },
            attendance: presensi,
            teacherNote: buildSmartTeacherNote(student.name, grades, mode, activeClass),
            parentFeedback: '',
            decisionStatus: getDecisionDefaultForMode(mode)
        };
    };

    const getResolvedRecord = (student: StudentRecordExtended): StudentRaporRecord => {
        const existing = recordsByStudentId[student.id];
        if (!existing) {
            return createDefaultRecordForStudent(student);
        }
        // Ensure every locked subject uses period-appropriate TPs (Juli-Des for ASAS; Juli-Juni for ASAT/ASAJ)
        const mergedGrades: Record<string, SubjectGradeEntry> = { ...existing.grades };
        lockedSubjects.forEach((subj) => {
            const existingEntry = mergedGrades[subj.canonicalName];
            if (!existingEntry) {
                mergedGrades[subj.canonicalName] = generateAutoSubjectGradeFromScore(student.name, subj, mode, null);
            } else {
                const hasTpScores =
                    existingEntry.tpScores &&
                    Object.values(existingEntry.tpScores).some((v) => typeof v === 'number' && !isNaN(v));
                if (hasTpScores) {
                    mergedGrades[subj.canonicalName] = generateAutoSubjectGradeFromTpScores(
                        student.name,
                        subj,
                        mode,
                        existingEntry.tpScores || {},
                        existingEntry.tpScoreMode || tpScoreMode,
                        existingEntry.score
                    );
                } else {
                    mergedGrades[subj.canonicalName] = generateAutoSubjectGradeFromScore(
                        student.name,
                        subj,
                        mode,
                        existingEntry.score,
                        existingEntry.tpScores,
                        existingEntry.tpScoreMode || tpScoreMode
                    );
                }
            }
        });

        // Keep decision valid for mode
        let decisionStatus = existing.decisionStatus;
        if (mode === 'ASAJ' && decisionStatus !== 'LULUS' && decisionStatus !== 'TIDAK_LULUS') {
            decisionStatus = 'LULUS';
        } else if (mode === 'ASAT' && decisionStatus !== 'NAIK' && decisionStatus !== 'TINGGAL') {
            decisionStatus = 'NAIK';
        } else if (mode === 'ASAS' && decisionStatus !== 'LANJUT_SEMESTER') {
            decisionStatus = 'LANJUT_SEMESTER';
        }

        return {
            ...existing,
            grades: mergedGrades,
            decisionStatus
        };
    };

    const updateStudentRecord = (student: StudentRecordExtended, updater: (rec: StudentRaporRecord) => StudentRaporRecord) => {
        const current = getResolvedRecord(student);
        const next = updater(current);
        persistRecords({
            ...recordsByStudentId,
            [student.id]: next
        });
    };

    const updateStudentField = (studentId: string, field: keyof StudentRecordExtended, value: any) => {
        const nextList = students.map((s) => {
            if (s.id !== studentId) return s;
            const updated: StudentRecordExtended = { ...s, [field]: value };
            if (field === 'nipd') updated.nis = value;
            return updated;
        });
        persistStudents(nextList);
    };

    const handleAddStudentQuick = () => {
        const newStudent: StudentRecordExtended = {
            id: `stu_${Date.now()}`,
            name: `Peserta Didik ${students.length + 1}`,
            nipd: '',
            nis: '',
            nisn: '',
            gender: 'L',
            birthPlace: schoolProfile.regency || '',
            birthDate: '',
            religion: 'Islam',
            address: schoolProfile.schoolAddress || '',
            previousEducation: '-',
            fatherName: '',
            motherName: '',
            fatherJob: '',
            motherJob: '',
            parentStreet: '',
            parentVillage: schoolProfile.village || '',
            parentDistrict: schoolProfile.district || '',
            parentRegency: schoolProfile.regency || '',
            parentProvince: schoolProfile.province || '',
            guardianName: '',
            guardianJob: '',
            guardianAddress: ''
        };
        const nextList = [...students, newStudent];
        persistStudents(nextList);
        setSelectedStudentId(newStudent.id);
        notify('Baris peserta didik baru ditambahkan dan disinkronkan ke Daftar Siswa.', 'success');
    };

    // Grade update + fully automatic competency description from input score & period TPs
    const handleSubjectScoreChange = (
        student: StudentRecordExtended,
        subj: LockedSubjectCurriculum,
        rawVal: string
    ) => {
        const trimmed = rawVal.trim();
        let numVal: number | null = null;
        if (trimmed !== '') {
            const parsed = Number(trimmed);
            if (!isNaN(parsed)) {
                numVal = Math.max(0, Math.min(100, Math.round(parsed)));
            }
        }

        updateStudentRecord(student, (rec) => {
            const nextEntry = generateAutoSubjectGradeFromScore(
                student.name,
                subj,
                mode,
                numVal,
                undefined,
                tpScoreMode
            );
            const nextGrades: Record<string, SubjectGradeEntry> = {
                ...rec.grades,
                [subj.canonicalName]: nextEntry
            };
            return {
                ...rec,
                grades: nextGrades,
                teacherNote: buildSmartTeacherNote(student.name, nextGrades, mode, activeClass)
            };
        });
    };

    // Per-TP Score update -> auto computes Nilai Akhir (0-100) + selects highest/lowest TP descriptions
    const handleSubjectTpScoreChange = (
        student: StudentRecordExtended,
        subj: LockedSubjectCurriculum,
        tpId: string,
        rawVal: string,
        calcMode: TpScoreCalculationMode = tpScoreMode
    ) => {
        const trimmed = rawVal.trim();
        let numVal: number | null = null;
        if (trimmed !== '') {
            const parsed = Number(trimmed);
            if (!isNaN(parsed)) {
                numVal = Math.max(0, Math.min(100, Math.round(parsed)));
            }
        }

        updateStudentRecord(student, (rec) => {
            const prevEntry = rec.grades[subj.canonicalName];
            const nextTpScores: Record<string, number | null> = {
                ...(prevEntry?.tpScores || {}),
                [tpId]: numVal
            };
            const nextEntry = generateAutoSubjectGradeFromTpScores(
                student.name,
                subj,
                mode,
                nextTpScores,
                calcMode,
                null
            );
            const nextGrades: Record<string, SubjectGradeEntry> = {
                ...rec.grades,
                [subj.canonicalName]: nextEntry
            };
            return {
                ...rec,
                grades: nextGrades,
                teacherNote: buildSmartTeacherNote(student.name, nextGrades, mode, activeClass)
            };
        });
    };

    const handleTpCalculationModeChange = (
        nextCalcMode: TpScoreCalculationMode,
        targetSubject?: LockedSubjectCurriculum | null
    ) => {
        setTpScoreMode(nextCalcMode);
        if (students.length === 0) return;
        const subjectsToRecalc = targetSubject ? [targetSubject] : lockedSubjects;
        const nextMap: Record<string, StudentRaporRecord> = { ...recordsByStudentId };
        let changed = false;

        students.forEach((stu) => {
            const rec = getResolvedRecord(stu);
            const nextGrades = { ...rec.grades };
            let stuChanged = false;
            subjectsToRecalc.forEach((subj) => {
                const entry = nextGrades[subj.canonicalName];
                const hasTpScores =
                    entry?.tpScores &&
                    Object.values(entry.tpScores).some((v) => typeof v === 'number' && !isNaN(v));
                if (hasTpScores) {
                    nextGrades[subj.canonicalName] = generateAutoSubjectGradeFromTpScores(
                        stu.name,
                        subj,
                        mode,
                        entry.tpScores || {},
                        nextCalcMode,
                        entry.score
                    );
                    stuChanged = true;
                }
            });
            if (stuChanged) {
                nextMap[stu.id] = {
                    ...rec,
                    grades: nextGrades,
                    teacherNote: buildSmartTeacherNote(stu.name, nextGrades, mode, activeClass)
                };
                changed = true;
            }
        });

        if (changed) {
            persistRecords(nextMap);
        }
    };

    const handleAutoGenerateDescriptionsForStudent = (student: StudentRecordExtended) => {
        updateStudentRecord(student, (rec) => {
            const nextGrades = { ...rec.grades };
            lockedSubjects.forEach((subj) => {
                const existingEntry = nextGrades[subj.canonicalName];
                const hasTpScores =
                    existingEntry?.tpScores &&
                    Object.values(existingEntry.tpScores).some((v) => typeof v === 'number' && !isNaN(v));
                if (hasTpScores) {
                    nextGrades[subj.canonicalName] = generateAutoSubjectGradeFromTpScores(
                        student.name,
                        subj,
                        mode,
                        existingEntry.tpScores || {},
                        existingEntry.tpScoreMode || tpScoreMode,
                        existingEntry.score
                    );
                } else {
                    nextGrades[subj.canonicalName] = generateAutoSubjectGradeFromScore(
                        student.name,
                        subj,
                        mode,
                        existingEntry?.score ?? null,
                        existingEntry?.tpScores,
                        existingEntry?.tpScoreMode || tpScoreMode
                    );
                }
            });
            return {
                ...rec,
                grades: nextGrades,
                teacherNote: buildSmartTeacherNote(student.name, nextGrades, mode, activeClass)
            };
        });
        notify(`Deskripsi capaian kompetensi ${student.name} berhasil disinkronkan otomatis dari nilai & TP periode.`, 'success');
    };

    const handleAutoGenerateAllClass = () => {
        if (students.length === 0) return;
        const nextMap: Record<string, StudentRaporRecord> = { ...recordsByStudentId };
        students.forEach((stu) => {
            const rec = getResolvedRecord(stu);
            const nextGrades = { ...rec.grades };
            lockedSubjects.forEach((subj) => {
                const existingEntry = nextGrades[subj.canonicalName];
                const hasTpScores =
                    existingEntry?.tpScores &&
                    Object.values(existingEntry.tpScores).some((v) => typeof v === 'number' && !isNaN(v));
                if (hasTpScores) {
                    nextGrades[subj.canonicalName] = generateAutoSubjectGradeFromTpScores(
                        stu.name,
                        subj,
                        mode,
                        existingEntry.tpScores || {},
                        existingEntry.tpScoreMode || tpScoreMode,
                        existingEntry.score
                    );
                } else {
                    nextGrades[subj.canonicalName] = generateAutoSubjectGradeFromScore(
                        stu.name,
                        subj,
                        mode,
                        existingEntry?.score ?? null,
                        existingEntry?.tpScores,
                        existingEntry?.tpScoreMode || tpScoreMode
                    );
                }
            });
            nextMap[stu.id] = {
                ...rec,
                grades: nextGrades,
                teacherNote: buildSmartTeacherNote(stu.name, nextGrades, mode, activeClass)
            };
        });
        persistRecords(nextMap);
        notify(`Seluruh deskripsi otomatis & catatan untuk ${students.length} siswa telah diperbarui sesuai periode ${mode}.`, 'success');
    };

    const handleSyncAllAttendanceFromPresensi = () => {
        if (students.length === 0) return;
        const nextMap: Record<string, StudentRaporRecord> = { ...recordsByStudentId };
        students.forEach((stu) => {
            const rec = getResolvedRecord(stu);
            const summary = extractAttendanceFromPresensi(activeClass, stu.id);
            nextMap[stu.id] = { ...rec, attendance: summary };
        });
        persistRecords(nextMap);
        notify(`Rekap ketidakhadiran (Sakit/Izin/Alfa) ${students.length} siswa berhasil ditarik dari Presensi Siswa.`, 'success');
    };

    const [isExportingPdf, setIsExportingPdf] = useState(false);

    const handleExportSinglePdf = async () => {
        if (!selectedStudent) {
            notify('Pilih peserta didik terlebih dahulu.', 'warning');
            return;
        }
        setIsExportingPdf(true);
        try {
            const rec = getResolvedRecord(selectedStudent);
            const fname = await exportSingleRaporPdf({
                student: selectedStudent,
                record: rec,
                school: schoolProfile,
                className: activeClass,
                mode,
                lockedSubjects
            });
            notify(`PDF Rapor (${fname}) berhasil diunduh.`, 'success');
        } catch (err: any) {
            notify(`Gagal membuat PDF Rapor: ${err?.message || 'Error tidak diketahui'}`, 'error');
        } finally {
            setIsExportingPdf(false);
        }
    };

    const handleExportBatchPdf = async () => {
        if (students.length === 0) {
            notify('Belum ada data siswa di kelas ini.', 'warning');
            return;
        }
        setIsExportingPdf(true);
        try {
            const inputs = students.map((stu) => ({
                student: stu,
                record: getResolvedRecord(stu),
                school: schoolProfile,
                className: activeClass,
                mode,
                lockedSubjects
            }));
            const fname = await exportBatchRaporPdf(inputs, activeClass, mode);
            notify(`PDF Gabungan (${students.length} rapor siswa: ${fname}) berhasil diunduh.`, 'success');
        } catch (err: any) {
            notify(`Gagal membuat PDF gabungan: ${err?.message || 'Error tidak diketahui'}`, 'error');
        } finally {
            setIsExportingPdf(false);
        }
    };

    const selectedRecord = useMemo(
        () => (selectedStudent ? getResolvedRecord(selectedStudent) : null),
        [selectedStudent, recordsByStudentId, lockedSubjects, mode]
    );

    const studentStats = useMemo(() => {
        if (!selectedRecord) return { filledCount: 0, totalSubjects: lockedSubjects.length, average: 0 };
        const entries = lockedSubjects
            .map((s) => selectedRecord.grades[s.canonicalName]?.score)
            .filter((v): v is number => typeof v === 'number' && !isNaN(v));
        const avg = entries.length > 0 ? entries.reduce((a, b) => a + b, 0) / entries.length : 0;
        return {
            filledCount: entries.length,
            totalSubjects: lockedSubjects.length,
            average: Math.round(avg * 10) / 10
        };
    }, [selectedRecord, lockedSubjects]);

    const currentStudentIndex = students.findIndex((s) => s.id === selectedStudent?.id);
    const goPrevStudent = () => {
        if (students.length === 0) return;
        const prevIdx = currentStudentIndex <= 0 ? students.length - 1 : currentStudentIndex - 1;
        setSelectedStudentId(students[prevIdx].id);
    };
    const goNextStudent = () => {
        if (students.length === 0) return;
        const nextIdx = currentStudentIndex >= students.length - 1 ? 0 : currentStudentIndex + 1;
        setSelectedStudentId(students[nextIdx].id);
    };

    return (
        <div className="space-y-5">
            {/* Top Workspace Header & Class-Gated Assessment Selector */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                    <div>
                        <div className="text-xs font-semibold text-emerald-700 uppercase tracking-wider">
                            Pengolahan Nilai Sumatif & Rapor Resmi
                        </div>
                        <h2 className="text-xl font-bold text-slate-900 mt-0.5">
                            Rapor Hasil Belajar Peserta Didik — {activeClass} (Fase {faseLetter})
                        </h2>
                        <p className="text-xs text-slate-500 mt-1">
                            Terintegrasi langsung dengan data siswa, presensi, dan Tujuan Pembelajaran (TP) dari Prota yang telah dikunci.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 flex items-center gap-2">
                            <Lock className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Kelas Profil: {activeClass}</span>
                        </div>
                        <button
                            onClick={handleExportSinglePdf}
                            disabled={isExportingPdf || !selectedStudent}
                            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                        >
                            <Download className="w-4 h-4" />
                            <span>{isExportingPdf ? 'Menyusun PDF...' : 'Unduh Rapor PDF'}</span>
                        </button>
                    </div>
                </div>

                {/* Strict Class-Specific Assessment Mode Selector */}
                <div className="pt-3 border-t border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div>
                        <div className="text-xs font-bold text-slate-700">
                            Pilih Jenis Pengolahan Nilai Sumatif {isClass6 ? '(Khusus Kelas 6)' : `(Kelas ${gradeNum} — Fase ${faseLetter})`}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                            {isClass6
                                ? 'Pengguna Kelas 6 memiliki pilihan ASAS (Gasal) dan ASAJ (Asesmen Sumatif Akhir Jenjang - Genap).'
                                : `Untuk Kelas 1 s.d. Kelas 5 tersedia ASAS (Gasal) dan ASAT (Genap). Opsi ASAJ hanya tersedia untuk Kelas 6.`}
                        </div>
                    </div>

                    <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200 shrink-0">
                        {availableModes.map((opt) => {
                            const isActive = mode === opt.id;
                            return (
                                <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => setMode(opt.id)}
                                    className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                                        isActive
                                            ? 'bg-white text-emerald-800 shadow-2xs border border-emerald-200'
                                            : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                    {opt.shortLabel}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Key Metrics Strip (Single-Elevation, Tabular Numerals) */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
                    <div className="bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5">
                        <div className="text-[11px] font-medium text-slate-500">Mode Pengolahan Aktif</div>
                        <div className="text-sm font-bold text-slate-900 mt-0.5">{activeModeMeta.shortLabel}</div>
                    </div>
                    <div className="bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5">
                        <div className="text-[11px] font-medium text-slate-500">Peserta Didik ({activeClass})</div>
                        <div className="text-sm font-bold text-slate-900 tabular-nums mt-0.5">{students.length} Siswa</div>
                    </div>
                    <div className="bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5">
                        <div className="text-[11px] font-medium text-slate-500">Mapel Prota Terkunci</div>
                        <div className="text-sm font-bold text-slate-900 tabular-nums mt-0.5">{lockedSubjects.length} Mata Pelajaran</div>
                    </div>
                    <div className="bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5">
                        <div className="text-[11px] font-medium text-slate-500">Rata-rata Nilai Siswa Aktif</div>
                        <div className="text-sm font-bold text-emerald-700 tabular-nums mt-0.5">
                            {studentStats.filledCount > 0 ? studentStats.average : '-'} ({studentStats.filledCount}/{studentStats.totalSubjects} mapel)
                        </div>
                    </div>
                </div>
            </section>

            {/* Primary Navigation Sub-Tabs */}
            <div className="bg-white border border-slate-200 rounded-2xl p-1.5 flex flex-wrap gap-1.5">
                {[
                    { id: 'kelengkapan', label: '1. Kelengkapan Data Siswa & Sekolah', icon: Users },
                    { id: 'nilai_tp', label: '2. Input Nilai Sumatif & TP Terkunci', icon: FileSpreadsheet },
                    { id: 'ekstra_catatan', label: '3. Kokurikuler, Ekskul & Catatan', icon: ClipboardList },
                    { id: 'pratinjau_pdf', label: '4. Pratinjau & Cetak PDF Rapor', icon: Eye }
                ].map((tab) => {
                    const Icon = tab.icon;
                    const active = activeTab === tab.id;
                    return (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => setActiveTab(tab.id as ActiveTab)}
                            className={`flex-1 min-w-[200px] px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                                active
                                    ? 'bg-emerald-600 text-white'
                                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                            }`}
                        >
                            <Icon className="w-4 h-4 shrink-0" />
                            <span>{tab.label}</span>
                        </button>
                    );
                })}
            </div>

            {/* Warning Banner if no locked Prota subjects exist for activeClass */}
            {lockedSubjects.length === 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                        <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                        <div>
                            <div className="text-xs font-bold text-amber-900">
                                Belum Ada Prota Mata Pelajaran yang Dikunci untuk {activeClass}
                            </div>
                            <p className="text-xs text-amber-800 mt-0.5">
                                Deskripsi capaian kompetensi dan pilihan ekstrakurikuler mengambil Tujuan Pembelajaran (TP) dari Prota yang sudah dikunci. Silakan buka menu Program Tahunan dan klik kunci Prota pada mata pelajaran yang diampu.
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => onNavigate('generator')}
                        className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold shrink-0 cursor-pointer"
                    >
                        Buka Program Tahunan
                    </button>
                </div>
            )}

            {/* Empty Student Roster State */}
            {students.length === 0 && activeTab !== 'kelengkapan' ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
                    <Users className="w-10 h-10 text-slate-300 mx-auto" />
                    <h3 className="text-base font-bold text-slate-900">Belum Ada Data Peserta Didik untuk {activeClass}</h3>
                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                        Tambahkan siswa melalui tab Kelengkapan Data Siswa atau melalui menu Daftar Siswa agar dapat menginput nilai sumatif dan mencetak PDF rapor.
                    </p>
                    <div className="flex items-center justify-center gap-2 pt-2">
                        <button
                            type="button"
                            onClick={() => {
                                handleAddStudentQuick();
                                setActiveTab('kelengkapan');
                            }}
                            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                            <Plus className="w-4 h-4" /> Tambah Siswa Pertama
                        </button>
                        <button
                            type="button"
                            onClick={() => onNavigate('daftar_siswa')}
                            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
                        >
                            Buka Menu Daftar Siswa
                        </button>
                    </div>
                </div>
            ) : null}

            {/* ================================================================ */}
            {/* TAB 1: KELENGKAPAN DATA SISWA & SEKOLAH                          */}
            {/* ================================================================ */}
            {activeTab === 'kelengkapan' && (
                <div className="space-y-5">
                    {/* Identitas Satuan Pendidikan (Page 2 Rapor) */}
                    <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                            <div className="flex items-center gap-2.5">
                                <School className="w-5 h-5 text-emerald-600" />
                                <div>
                                    <h3 className="text-sm font-bold text-slate-900">
                                        Identitas Satuan Pendidikan & Titimangsa Rapor
                                    </h3>
                                    <p className="text-[11px] text-slate-500">
                                        Ditampilkan pada Halaman 2 (Identitas Sekolah), Halaman 3, Header Rapor, dan Blok Tanda Tangan Halaman 6.
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => {
                                    saveSchoolProfile(schoolProfile);
                                    notify('Identitas sekolah & titimangsa rapor tersimpan.', 'success');
                                }}
                                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer self-start"
                            >
                                <Save className="w-3.5 h-3.5" /> Simpan Identitas Sekolah
                            </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                            <div>
                                <label className="block font-semibold text-slate-700 mb-1">Nama Sekolah</label>
                                <input
                                    type="text"
                                    value={schoolProfile.schoolName}
                                    onChange={(e) => saveSchoolProfile({ ...schoolProfile, schoolName: e.target.value })}
                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                />
                            </div>
                            <div>
                                <label className="block font-semibold text-slate-700 mb-1">NPSN</label>
                                <input
                                    type="text"
                                    value={schoolProfile.npsn}
                                    onChange={(e) => saveSchoolProfile({ ...schoolProfile, npsn: e.target.value })}
                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none font-mono"
                                />
                            </div>
                            <div className="sm:col-span-2">
                                <label className="block font-semibold text-slate-700 mb-1">Alamat Sekolah</label>
                                <input
                                    type="text"
                                    value={schoolProfile.schoolAddress}
                                    onChange={(e) => saveSchoolProfile({ ...schoolProfile, schoolAddress: e.target.value })}
                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                />
                            </div>
                            <div>
                                <label className="block font-semibold text-slate-700 mb-1">Kode Pos</label>
                                <input
                                    type="text"
                                    value={schoolProfile.postalCode}
                                    onChange={(e) => saveSchoolProfile({ ...schoolProfile, postalCode: e.target.value })}
                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none font-mono"
                                />
                            </div>
                            <div>
                                <label className="block font-semibold text-slate-700 mb-1">Desa / Kelurahan</label>
                                <input
                                    type="text"
                                    value={schoolProfile.village}
                                    onChange={(e) => saveSchoolProfile({ ...schoolProfile, village: e.target.value })}
                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                />
                            </div>
                            <div>
                                <label className="block font-semibold text-slate-700 mb-1">Kecamatan</label>
                                <input
                                    type="text"
                                    value={schoolProfile.district}
                                    onChange={(e) => saveSchoolProfile({ ...schoolProfile, district: e.target.value })}
                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                />
                            </div>
                            <div>
                                <label className="block font-semibold text-slate-700 mb-1">Kabupaten / Kota</label>
                                <input
                                    type="text"
                                    value={schoolProfile.regency}
                                    onChange={(e) => saveSchoolProfile({ ...schoolProfile, regency: e.target.value })}
                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                />
                            </div>
                            <div>
                                <label className="block font-semibold text-slate-700 mb-1">Provinsi</label>
                                <input
                                    type="text"
                                    value={schoolProfile.province}
                                    onChange={(e) => saveSchoolProfile({ ...schoolProfile, province: e.target.value })}
                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                />
                            </div>
                            <div>
                                <label className="block font-semibold text-slate-700 mb-1">Website</label>
                                <input
                                    type="text"
                                    value={schoolProfile.website}
                                    onChange={(e) => saveSchoolProfile({ ...schoolProfile, website: e.target.value })}
                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                />
                            </div>
                            <div>
                                <label className="block font-semibold text-slate-700 mb-1">E-mail Sekolah</label>
                                <input
                                    type="text"
                                    value={schoolProfile.email}
                                    onChange={(e) => saveSchoolProfile({ ...schoolProfile, email: e.target.value })}
                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                />
                            </div>
                            <div>
                                <label className="block font-semibold text-slate-700 mb-1">Tahun Pelajaran</label>
                                <input
                                    type="text"
                                    value={schoolProfile.academicYear}
                                    onChange={(e) => saveSchoolProfile({ ...schoolProfile, academicYear: e.target.value })}
                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                />
                            </div>
                            <div>
                                <label className="block font-semibold text-slate-700 mb-1">Tempat Titimangsa</label>
                                <input
                                    type="text"
                                    value={schoolProfile.reportLocation}
                                    onChange={(e) => saveSchoolProfile({ ...schoolProfile, reportLocation: e.target.value })}
                                    placeholder="Kertasari"
                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                />
                            </div>
                            <div>
                                <label className="block font-semibold text-slate-700 mb-1">Tanggal Penetapan Rapor</label>
                                <input
                                    type="text"
                                    value={schoolProfile.reportDateText}
                                    onChange={(e) => saveSchoolProfile({ ...schoolProfile, reportDateText: e.target.value })}
                                    placeholder="Mei 2026 / 19 Juni 2026"
                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                />
                            </div>
                            <div>
                                <label className="block font-semibold text-slate-700 mb-1">Nama Wali Kelas</label>
                                <input
                                    type="text"
                                    value={schoolProfile.teacherName}
                                    onChange={(e) => saveSchoolProfile({ ...schoolProfile, teacherName: e.target.value })}
                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                />
                            </div>
                            <div>
                                <label className="block font-semibold text-slate-700 mb-1">NIP Wali Kelas</label>
                                <input
                                    type="text"
                                    value={schoolProfile.teacherNip}
                                    onChange={(e) => saveSchoolProfile({ ...schoolProfile, teacherNip: e.target.value })}
                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none font-mono"
                                />
                            </div>
                            <div>
                                <label className="block font-semibold text-slate-700 mb-1">Nama Kepala Sekolah</label>
                                <input
                                    type="text"
                                    value={schoolProfile.headmasterName}
                                    onChange={(e) => saveSchoolProfile({ ...schoolProfile, headmasterName: e.target.value })}
                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                />
                            </div>
                            <div>
                                <label className="block font-semibold text-slate-700 mb-1">NIP Kepala Sekolah</label>
                                <input
                                    type="text"
                                    value={schoolProfile.headmasterNip}
                                    onChange={(e) => saveSchoolProfile({ ...schoolProfile, headmasterNip: e.target.value })}
                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none font-mono"
                                />
                            </div>
                        </div>
                    </section>

                    {/* Database Pelengkap Siswa */}
                    <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                            <div>
                                <h3 className="text-sm font-bold text-slate-900">
                                    Database Pelengkap Identitas Peserta Didik ({activeClass})
                                </h3>
                                <p className="text-[11px] text-slate-500">
                                    Lengkapi data orang tua, pendidikan sebelumnya, dan alamat lengkap agar Halaman 3 Identitas Rapor terisi lengkap dan rapi (kolom wali opsional, otomatis tampil "-" jika dikosongkan).
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={handleAddStudentQuick}
                                className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer self-start"
                            >
                                <Plus className="w-3.5 h-3.5" /> Tambah Siswa
                            </button>
                        </div>

                        {students.length === 0 ? (
                            <div className="text-center py-8 text-xs text-slate-500">
                                Belum ada peserta didik terdaftar untuk {activeClass}. Klik tombol "Tambah Siswa" di atas untuk mulai mengisi.
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                                {/* Left Student Picker */}
                                <div className="lg:col-span-4 border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
                                    {students.map((stu, idx) => {
                                        const isSelected = stu.id === selectedStudent?.id;
                                        const hasParents = Boolean(stu.fatherName || stu.motherName);
                                        return (
                                            <button
                                                key={stu.id}
                                                type="button"
                                                onClick={() => setSelectedStudentId(stu.id)}
                                                className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                                    isSelected ? 'bg-emerald-50 text-emerald-900' : 'hover:bg-slate-50 text-slate-700'
                                                }`}
                                            >
                                                <div className="min-w-0">
                                                    <div className="text-xs font-bold truncate">
                                                        {idx + 1}. {stu.name || 'Tanpa Nama'}
                                                    </div>
                                                    <div className="text-[11px] text-slate-500 font-mono truncate">
                                                        NISN: {stu.nisn || '-'} • {stu.gender}
                                                    </div>
                                                </div>
                                                <span
                                                    className={`text-[10px] font-bold shrink-0 ${
                                                        hasParents && stu.nisn ? 'text-emerald-600' : 'text-amber-600'
                                                    }`}
                                                >
                                                    {hasParents && stu.nisn ? 'Lengkap' : 'Lengkapi'}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>

                                {/* Right Detailed Form for Selected Student */}
                                {selectedStudent && (
                                    <div className="lg:col-span-8 space-y-4 text-xs">
                                        <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5">
                                            <div>
                                                <div className="font-bold text-slate-900">{selectedStudent.name || 'Peserta Didik'}</div>
                                                <div className="text-[11px] text-slate-500">Perubahan tersimpan otomatis ke database siswa {activeClass}</div>
                                            </div>
                                            <div className="flex items-center gap-1.5">
                                                <button
                                                    type="button"
                                                    onClick={goPrevStudent}
                                                    className="p-1.5 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"
                                                >
                                                    <ChevronLeft className="w-4 h-4" />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={goNextStudent}
                                                    className="p-1.5 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"
                                                >
                                                    <ChevronRight className="w-4 h-4" />
                                                </button>
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                            <div className="sm:col-span-2">
                                                <label className="block font-semibold text-slate-700 mb-1">Nama Lengkap Peserta Didik</label>
                                                <input
                                                    type="text"
                                                    value={selectedStudent.name || ''}
                                                    onChange={(e) => updateStudentField(selectedStudent.id, 'name', e.target.value)}
                                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                                />
                                            </div>
                                            <div>
                                                <label className="block font-semibold text-slate-700 mb-1">Jenis Kelamin</label>
                                                <select
                                                    value={selectedStudent.gender || 'L'}
                                                    onChange={(e) => updateStudentField(selectedStudent.id, 'gender', e.target.value as 'L' | 'P')}
                                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                                >
                                                    <option value="L">Laki-laki (L)</option>
                                                    <option value="P">Perempuan (P)</option>
                                                </select>
                                            </div>
                                            <div>
                                                <label className="block font-semibold text-slate-700 mb-1">NIS / NIPD</label>
                                                <input
                                                    type="text"
                                                    value={selectedStudent.nipd || selectedStudent.nis || ''}
                                                    onChange={(e) => updateStudentField(selectedStudent.id, 'nipd', e.target.value)}
                                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none font-mono"
                                                />
                                            </div>
                                            <div>
                                                <label className="block font-semibold text-slate-700 mb-1">NISN</label>
                                                <input
                                                    type="text"
                                                    value={selectedStudent.nisn || ''}
                                                    onChange={(e) => updateStudentField(selectedStudent.id, 'nisn', e.target.value)}
                                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none font-mono"
                                                />
                                            </div>
                                            <div>
                                                <label className="block font-semibold text-slate-700 mb-1">Agama</label>
                                                <input
                                                    type="text"
                                                    value={selectedStudent.religion || 'Islam'}
                                                    onChange={(e) => updateStudentField(selectedStudent.id, 'religion', e.target.value)}
                                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                                />
                                            </div>
                                            <div>
                                                <label className="block font-semibold text-slate-700 mb-1">Tempat Lahir</label>
                                                <input
                                                    type="text"
                                                    value={selectedStudent.birthPlace || ''}
                                                    onChange={(e) => updateStudentField(selectedStudent.id, 'birthPlace', e.target.value)}
                                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                                />
                                            </div>
                                            <div>
                                                <label className="block font-semibold text-slate-700 mb-1">Tanggal Lahir</label>
                                                <input
                                                    type="date"
                                                    value={selectedStudent.birthDate || ''}
                                                    onChange={(e) => updateStudentField(selectedStudent.id, 'birthDate', e.target.value)}
                                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                                />
                                            </div>
                                            <div>
                                                <label className="block font-semibold text-slate-700 mb-1">Pendidikan Sebelumnya</label>
                                                <input
                                                    type="text"
                                                    value={selectedStudent.previousEducation || ''}
                                                    onChange={(e) => updateStudentField(selectedStudent.id, 'previousEducation', e.target.value)}
                                                    placeholder="TK / PAUD / -"
                                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                                />
                                            </div>
                                            <div className="sm:col-span-3">
                                                <label className="block font-semibold text-slate-700 mb-1">Alamat Peserta Didik</label>
                                                <input
                                                    type="text"
                                                    value={selectedStudent.address || ''}
                                                    onChange={(e) => updateStudentField(selectedStudent.id, 'address', e.target.value)}
                                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                                />
                                            </div>
                                        </div>

                                        <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            <div>
                                                <label className="block font-semibold text-slate-700 mb-1">Nama Ayah</label>
                                                <input
                                                    type="text"
                                                    value={selectedStudent.fatherName || ''}
                                                    onChange={(e) => updateStudentField(selectedStudent.id, 'fatherName', e.target.value)}
                                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                                />
                                            </div>
                                            <div>
                                                <label className="block font-semibold text-slate-700 mb-1">Nama Ibu</label>
                                                <input
                                                    type="text"
                                                    value={selectedStudent.motherName || ''}
                                                    onChange={(e) => updateStudentField(selectedStudent.id, 'motherName', e.target.value)}
                                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                                />
                                            </div>
                                            <div>
                                                <label className="block font-semibold text-slate-700 mb-1">Pekerjaan Ayah</label>
                                                <input
                                                    type="text"
                                                    value={selectedStudent.fatherJob || ''}
                                                    onChange={(e) => updateStudentField(selectedStudent.id, 'fatherJob', e.target.value)}
                                                    placeholder="Buruh / Petani / Wiraswasta / PNS"
                                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                                />
                                            </div>
                                            <div>
                                                <label className="block font-semibold text-slate-700 mb-1">Pekerjaan Ibu</label>
                                                <input
                                                    type="text"
                                                    value={selectedStudent.motherJob || ''}
                                                    onChange={(e) => updateStudentField(selectedStudent.id, 'motherJob', e.target.value)}
                                                    placeholder="Mengurus Rumah Tangga / Tidak bekerja / ..."
                                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                                />
                                            </div>
                                        </div>

                                        <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-3">
                                            <div>
                                                <label className="block font-semibold text-slate-700 mb-1">Alamat Ortu — Jalan</label>
                                                <input
                                                    type="text"
                                                    value={selectedStudent.parentStreet || ''}
                                                    onChange={(e) => updateStudentField(selectedStudent.id, 'parentStreet', e.target.value)}
                                                    placeholder={selectedStudent.address || 'Kp. / Jl.'}
                                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                                />
                                            </div>
                                            <div>
                                                <label className="block font-semibold text-slate-700 mb-1">Kelurahan / Desa</label>
                                                <input
                                                    type="text"
                                                    value={selectedStudent.parentVillage || ''}
                                                    onChange={(e) => updateStudentField(selectedStudent.id, 'parentVillage', e.target.value)}
                                                    placeholder={schoolProfile.village}
                                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                                />
                                            </div>
                                            <div>
                                                <label className="block font-semibold text-slate-700 mb-1">Kecamatan</label>
                                                <input
                                                    type="text"
                                                    value={selectedStudent.parentDistrict || ''}
                                                    onChange={(e) => updateStudentField(selectedStudent.id, 'parentDistrict', e.target.value)}
                                                    placeholder={schoolProfile.district}
                                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                                />
                                            </div>
                                            <div>
                                                <label className="block font-semibold text-slate-700 mb-1">Kabupaten / Kota</label>
                                                <input
                                                    type="text"
                                                    value={selectedStudent.parentRegency || ''}
                                                    onChange={(e) => updateStudentField(selectedStudent.id, 'parentRegency', e.target.value)}
                                                    placeholder={schoolProfile.regency}
                                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                                />
                                            </div>
                                            <div>
                                                <label className="block font-semibold text-slate-700 mb-1">Provinsi</label>
                                                <input
                                                    type="text"
                                                    value={selectedStudent.parentProvince || ''}
                                                    onChange={(e) => updateStudentField(selectedStudent.id, 'parentProvince', e.target.value)}
                                                    placeholder={schoolProfile.province}
                                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                                />
                                            </div>
                                        </div>

                                        <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-3">
                                            <div>
                                                <label className="block font-semibold text-slate-700 mb-1">Nama Wali (Opsional)</label>
                                                <input
                                                    type="text"
                                                    value={selectedStudent.guardianName || ''}
                                                    onChange={(e) => updateStudentField(selectedStudent.id, 'guardianName', e.target.value)}
                                                    placeholder="Kosongkan jika tinggal dengan ortu"
                                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                                />
                                            </div>
                                            <div>
                                                <label className="block font-semibold text-slate-700 mb-1">Pekerjaan Wali</label>
                                                <input
                                                    type="text"
                                                    value={selectedStudent.guardianJob || ''}
                                                    onChange={(e) => updateStudentField(selectedStudent.id, 'guardianJob', e.target.value)}
                                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                                />
                                            </div>
                                            <div>
                                                <label className="block font-semibold text-slate-700 mb-1">Alamat Wali</label>
                                                <input
                                                    type="text"
                                                    value={selectedStudent.guardianAddress || ''}
                                                    onChange={(e) => updateStudentField(selectedStudent.id, 'guardianAddress', e.target.value)}
                                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                                />
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}
                    </section>
                </div>
            )}

            {/* ================================================================ */}
            {/* TAB 2: INPUT NILAI SUMATIF & DESKRIPSI TP TERKUNCI               */}
            {/* ================================================================ */}
            {activeTab === 'nilai_tp' && students.length > 0 && (
                <div className="space-y-4">
                    <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                            <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200">
                                <button
                                    type="button"
                                    onClick={() => setGradeViewMode('per_siswa')}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                                        gradeViewMode === 'per_siswa' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                                    }`}
                                >
                                    Detail Per Siswa &amp; TP Periode
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setGradeViewMode('rekap_tabel')}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                                        gradeViewMode === 'rekap_tabel' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                                    }`}
                                >
                                    Tabel Input Nilai Semua Siswa
                                </button>
                            </div>
                            <span className="text-[11px] font-semibold text-slate-600">
                                {mode === 'ASAS'
                                    ? 'Periode TP Aktif: Juli – Desember (Semester 1)'
                                    : 'Periode TP Aktif: Juli – Juni (Seluruh Tahun Pelajaran)'}
                            </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <button
                                type="button"
                                onClick={handleAutoGenerateAllClass}
                                className="px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                            >
                                <Sparkles className="w-3.5 h-3.5" /> Sinkronkan Deskripsi Otomatis
                            </button>
                        </div>
                    </div>

                    {gradeViewMode === 'rekap_tabel' ? (
                        <div className="space-y-4">
                            {/* Subject Switcher Bar for Per-TP Input Matrix vs Rekap Semua Mapel */}
                            <section className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-3">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                    <div className="text-xs font-bold text-slate-800">
                                        Pilih Mata Pelajaran Prota Terkunci untuk Input Nilai Per TP ({activeModeMeta.shortLabel})
                                    </div>
                                    <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200 self-start sm:self-auto">
                                        <button
                                            type="button"
                                            onClick={() => handleTpCalculationModeChange('average', activeMatrixSubject)}
                                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                                                tpScoreMode === 'average' ? 'bg-white text-emerald-800 shadow-2xs' : 'text-slate-600'
                                            }`}
                                        >
                                            Rata-rata TP (Maks 100)
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleTpCalculationModeChange('sum', activeMatrixSubject)}
                                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                                                tpScoreMode === 'sum' ? 'bg-white text-emerald-800 shadow-2xs' : 'text-slate-600'
                                            }`}
                                        >
                                            Akumulasi Skor TP (Total 100)
                                        </button>
                                    </div>
                                </div>

                                <div className="flex flex-wrap gap-1.5">
                                    {lockedSubjects.map((subj) => {
                                        const periodTps = getTpsForAssessmentMode(subj.tps, mode);
                                        const isSelected = activeMatrixSubject?.canonicalName === subj.canonicalName;
                                        return (
                                            <button
                                                key={subj.canonicalName}
                                                type="button"
                                                onClick={() => setSelectedMatrixSubjectKey(subj.canonicalName)}
                                                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                                                    isSelected
                                                        ? 'bg-emerald-600 text-white border-emerald-600'
                                                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                                }`}
                                            >
                                                <span>{subj.displayName}</span>
                                                <span
                                                    className={`text-[10px] font-bold tabular-nums ${
                                                        isSelected ? 'text-emerald-100' : 'text-slate-500'
                                                    }`}
                                                >
                                                    ({periodTps.length} TP)
                                                </span>
                                            </button>
                                        );
                                    })}
                                    <button
                                        type="button"
                                        onClick={() => setSelectedMatrixSubjectKey('__ALL__')}
                                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                                            selectedMatrixSubjectKey === '__ALL__'
                                                ? 'bg-slate-900 text-white border-slate-900'
                                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                                        }`}
                                    >
                                        Rekap Nilai Akhir Semua Mapel
                                    </button>
                                </div>
                            </section>

                            {activeMatrixSubject ? (
                                (() => {
                                    const periodTps = getTpsForAssessmentMode(activeMatrixSubject.tps, mode);
                                    const recommendedMaxPerTp =
                                        periodTps.length > 0 ? Math.round((100 / periodTps.length) * 10) / 10 : 100;
                                    return (
                                        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                                            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                                <div>
                                                    <div className="text-xs font-bold text-slate-900">
                                                        Input Nilai Per TP — {activeMatrixSubject.displayName} ({activeModeMeta.shortLabel})
                                                    </div>
                                                    <div className="text-[11px] text-slate-500 mt-0.5">
                                                        {periodTps.length > 0
                                                            ? tpScoreMode === 'sum'
                                                                ? `${periodTps.length} TP (${mode === 'ASAS' ? 'Juli–Desember' : 'Juli–Juni'}) • Jumlahkan skor tiap TP hingga total 100 (rata-rata ±${recommendedMaxPerTp} poin/TP)`
                                                                : `${periodTps.length} TP (${mode === 'ASAS' ? 'Juli–Desember' : 'Juli–Juni'}) • Isi nilai 0–100 pada tiap kolom TP untuk menghitung Nilai Akhir (maks 100) & deskripsi otomatis`
                                                            : `Belum ada TP terkunci pada periode ${mode === 'ASAS' ? 'Juli–Desember' : 'Juli–Juni'} untuk mapel ini. Anda tetap dapat mengisi Nilai Akhir langsung.`}
                                                    </div>
                                                </div>
                                                <div className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg tabular-nums shrink-0">
                                                    {periodTps.length} Kolom TP Aktif
                                                </div>
                                            </div>

                                            {periodTps.length > 0 && (
                                                <div className="px-4 py-2.5 bg-slate-50/60 border-b border-slate-200">
                                                    <div className="text-[11px] font-bold text-slate-700 mb-1.5">
                                                        Keterangan Kolom Tujuan Pembelajaran ({mode === 'ASAS' ? 'Juli–Desember' : 'Juli–Juni'}):
                                                    </div>
                                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto pr-1">
                                                        {periodTps.map((tpItem, tpIdx) => (
                                                            <div
                                                                key={tpItem.id}
                                                                className="text-[11px] text-slate-700 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 leading-snug"
                                                            >
                                                                <span className="font-bold text-emerald-700 mr-1 tabular-nums">
                                                                    TP {tpIdx + 1}:
                                                                </span>
                                                                <span>{tpItem.tp}</span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}

                                            <div className="overflow-x-auto">
                                                <table className="w-full text-xs border-collapse">
                                                    <thead>
                                                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-700">
                                                            <th className="px-3 py-2.5 text-left font-bold sticky left-0 bg-slate-50 border-r border-slate-200 min-w-[190px] z-10">
                                                                Nama Peserta Didik
                                                            </th>
                                                            {periodTps.map((tpItem, tpIdx) => (
                                                                <th
                                                                    key={tpItem.id}
                                                                    title={tpItem.tp}
                                                                    className="px-2 py-2.5 text-center font-bold border-r border-slate-200 min-w-[96px]"
                                                                >
                                                                    <div className="tabular-nums text-slate-900">TP {tpIdx + 1}</div>
                                                                    <div className="text-[10px] font-normal text-slate-500 mt-0.5 line-clamp-1">
                                                                        {tpScoreMode === 'sum' ? `Maks ~${recommendedMaxPerTp}` : '0–100'}
                                                                    </div>
                                                                </th>
                                                            ))}
                                                            <th className="px-3 py-2.5 text-center font-bold border-r border-slate-200 min-w-[96px] bg-emerald-50/70 text-emerald-900">
                                                                <div>Nilai Akhir</div>
                                                                <div className="text-[10px] font-normal text-emerald-700 mt-0.5">Maks 100</div>
                                                            </th>
                                                            <th className="px-3 py-2.5 text-left font-bold min-w-[260px]">
                                                                Ringkasan Capaian Kompetensi Otomatis
                                                            </th>
                                                        </tr>
                                                    </thead>
                                                    <tbody className="divide-y divide-slate-100">
                                                        {students.map((stu, rIdx) => {
                                                            const rec = getResolvedRecord(stu);
                                                            const entry = rec.grades[activeMatrixSubject.canonicalName];
                                                            const entryTpScores = entry?.tpScores || {};
                                                            const hasTpValues = periodTps.some(
                                                                (t) => typeof entryTpScores[t.id] === 'number' && !isNaN(entryTpScores[t.id] as number)
                                                            );
                                                            const finalScore = entry?.score;
                                                            const activeCalcMode = entry?.tpScoreMode || tpScoreMode;
                                                            return (
                                                                <tr key={stu.id} className="hover:bg-slate-50/80">
                                                                    <td className="px-3 py-2 font-semibold text-slate-900 sticky left-0 bg-white border-r border-slate-200 z-10">
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => {
                                                                                setSelectedStudentId(stu.id);
                                                                                setGradeViewMode('per_siswa');
                                                                            }}
                                                                            className="text-left hover:text-emerald-700 cursor-pointer"
                                                                        >
                                                                            {rIdx + 1}. {stu.name || '-'}
                                                                        </button>
                                                                    </td>
                                                                    {periodTps.map((tpItem) => {
                                                                        const tpVal = entryTpScores[tpItem.id];
                                                                        return (
                                                                            <td key={tpItem.id} className="px-1.5 py-1.5 text-center border-r border-slate-100">
                                                                                <input
                                                                                    type="number"
                                                                                    min={0}
                                                                                    max={100}
                                                                                    value={tpVal === null || tpVal === undefined ? '' : tpVal}
                                                                                    onChange={(e) =>
                                                                                        handleSubjectTpScoreChange(
                                                                                            stu,
                                                                                            activeMatrixSubject,
                                                                                            tpItem.id,
                                                                                            e.target.value,
                                                                                            activeCalcMode
                                                                                        )
                                                                                    }
                                                                                    placeholder="-"
                                                                                    className="w-16 px-2 py-1 text-center font-semibold tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-emerald-500 outline-none"
                                                                                />
                                                                            </td>
                                                                        );
                                                                    })}
                                                                    <td className="px-2 py-1.5 text-center border-r border-slate-200 bg-emerald-50/30">
                                                                        {hasTpValues ? (
                                                                            <span className="inline-block w-16 py-1 text-center font-bold tabular-nums text-emerald-800 bg-emerald-100/80 border border-emerald-200 rounded-lg">
                                                                                {finalScore ?? '-'}
                                                                            </span>
                                                                        ) : (
                                                                            <input
                                                                                type="number"
                                                                                min={0}
                                                                                max={100}
                                                                                value={finalScore === null || finalScore === undefined ? '' : finalScore}
                                                                                onChange={(e) =>
                                                                                    handleSubjectScoreChange(
                                                                                        stu,
                                                                                        activeMatrixSubject,
                                                                                        e.target.value
                                                                                    )
                                                                                }
                                                                                placeholder="-"
                                                                                className="w-16 px-2 py-1 text-center font-bold tabular-nums bg-white border border-emerald-200 rounded-lg focus:border-emerald-500 outline-none"
                                                                            />
                                                                        )}
                                                                    </td>
                                                                    <td
                                                                        title={entry?.competencyDescription || ''}
                                                                        className="px-3 py-1.5 text-[11px] text-slate-600 leading-snug"
                                                                    >
                                                                        {entry?.competencyDescription ? (
                                                                            <div className="line-clamp-2">
                                                                                {entry.competencyDescription.replace(/\n+/g, ' ')}
                                                                            </div>
                                                                        ) : (
                                                                            <span className="text-slate-400">
                                                                                Isi skor TP untuk menyusun deskripsi
                                                                            </span>
                                                                        )}
                                                                    </td>
                                                                </tr>
                                                            );
                                                        })}
                                                    </tbody>
                                                </table>
                                            </div>
                                        </section>
                                    );
                                })()
                            ) : (
                                <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                                    <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                                        <div className="text-xs font-bold text-slate-800">
                                            Rekap Nilai Akhir Semua Mapel ({activeModeMeta.shortLabel}) — {lockedSubjects.length} Mata Pelajaran Prota Terkunci
                                        </div>
                                        <div className="text-[11px] text-slate-500">
                                            Klik nama mapel di atas untuk menginput nilai per TP
                                        </div>
                                    </div>
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-xs border-collapse">
                                            <thead>
                                                <tr className="bg-slate-50 border-b border-slate-200 text-slate-700">
                                                    <th className="px-3 py-2.5 text-left font-bold sticky left-0 bg-slate-50 border-r border-slate-200 min-w-[180px]">
                                                        Nama Peserta Didik
                                                    </th>
                                                    {lockedSubjects.map((subj) => {
                                                        const periodTps = getTpsForAssessmentMode(subj.tps, mode);
                                                        return (
                                                            <th key={subj.canonicalName} className="px-2.5 py-2.5 text-center font-bold border-r border-slate-200 min-w-[110px]">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setSelectedMatrixSubjectKey(subj.canonicalName)}
                                                                    className="hover:text-emerald-700 cursor-pointer"
                                                                >
                                                                    <div className="line-clamp-2">{subj.displayName}</div>
                                                                    <div className="text-[10px] font-normal text-emerald-700 mt-0.5 tabular-nums">
                                                                        Input {periodTps.length} TP
                                                                    </div>
                                                                </button>
                                                            </th>
                                                        );
                                                    })}
                                                    <th className="px-3 py-2.5 text-center font-bold min-w-[80px]">Rata-rata</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100">
                                                {students.map((stu, rIdx) => {
                                                    const rec = getResolvedRecord(stu);
                                                    const scores = lockedSubjects
                                                        .map((s) => rec.grades[s.canonicalName]?.score)
                                                        .filter((v): v is number => typeof v === 'number' && !isNaN(v));
                                                    const avg = scores.length > 0 ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : '-';
                                                    return (
                                                        <tr key={stu.id} className="hover:bg-slate-50/80">
                                                            <td className="px-3 py-2 font-semibold text-slate-900 sticky left-0 bg-white border-r border-slate-200">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setSelectedStudentId(stu.id);
                                                                        setGradeViewMode('per_siswa');
                                                                    }}
                                                                    className="text-left hover:text-emerald-700 cursor-pointer"
                                                                >
                                                                    {rIdx + 1}. {stu.name || '-'}
                                                                </button>
                                                            </td>
                                                            {lockedSubjects.map((subj) => {
                                                                const val = rec.grades[subj.canonicalName]?.score;
                                                                return (
                                                                    <td key={subj.canonicalName} className="px-2 py-1.5 text-center border-r border-slate-100">
                                                                        <input
                                                                            type="number"
                                                                            min={0}
                                                                            max={100}
                                                                            value={val === null || val === undefined ? '' : val}
                                                                            onChange={(e) => handleSubjectScoreChange(stu, subj, e.target.value)}
                                                                            placeholder="-"
                                                                            className="w-16 px-2 py-1 text-center font-bold tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-emerald-500 outline-none"
                                                                        />
                                                                    </td>
                                                                );
                                                            })}
                                                            <td className="px-3 py-2 text-center font-bold text-emerald-700 tabular-nums">{avg}</td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </div>
                                </section>
                            )}
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                            {/* Left Sidebar Student Selector */}
                            <div className="lg:col-span-3 bg-white border border-slate-200 rounded-2xl overflow-hidden self-start">
                                <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800">
                                    Daftar Siswa ({students.length})
                                </div>
                                <div className="divide-y divide-slate-100 max-h-[640px] overflow-y-auto">
                                    {students.map((stu, idx) => {
                                        const rec = getResolvedRecord(stu);
                                        const filled = lockedSubjects.filter(
                                            (s) => typeof rec.grades[s.canonicalName]?.score === 'number'
                                        ).length;
                                        const isSel = stu.id === selectedStudent?.id;
                                        return (
                                            <button
                                                key={stu.id}
                                                type="button"
                                                onClick={() => setSelectedStudentId(stu.id)}
                                                className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                                    isSel ? 'bg-emerald-50 text-emerald-900' : 'hover:bg-slate-50 text-slate-700'
                                                }`}
                                            >
                                                <div className="min-w-0">
                                                    <div className="text-xs font-bold truncate">{idx + 1}. {stu.name}</div>
                                                    <div className="text-[11px] text-slate-500 font-mono">NISN: {stu.nisn || '-'}</div>
                                                </div>
                                                <span className="text-[11px] font-bold tabular-nums text-slate-600 shrink-0">
                                                    {filled}/{lockedSubjects.length}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Right Main Student Grade + Locked Prota TP Selector */}
                            {selectedStudent && selectedRecord && (
                                <div className="lg:col-span-9 space-y-4">
                                    <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                        <div>
                                            <div className="text-sm font-bold text-slate-900">{selectedStudent.name}</div>
                                            <div className="text-xs text-slate-500">
                                                NISN: {selectedStudent.nisn || '-'} • {activeClass} • {activeModeMeta.shortLabel}
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={() => handleAutoGenerateDescriptionsForStudent(selectedStudent)}
                                                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                                            >
                                                <RefreshCw className="w-3.5 h-3.5" /> Reset Deskripsi dari TP Terkunci
                                            </button>
                                            <button
                                                type="button"
                                                onClick={goPrevStudent}
                                                className="p-2 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
                                            >
                                                <ChevronLeft className="w-4 h-4" />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={goNextStudent}
                                                className="p-2 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
                                            >
                                                <ChevronRight className="w-4 h-4" />
                                            </button>
                                        </div>
                                    </div>

                                    {lockedSubjects.map((subj, sIdx) => {
                                        const periodTps = getTpsForAssessmentMode(subj.tps, mode);
                                        const entry = selectedRecord.grades[subj.canonicalName] || {
                                            subjectKey: subj.canonicalName,
                                            subjectDisplay: subj.displayName,
                                            score: null,
                                            masteryTpIds: [],
                                            guidanceTpIds: [],
                                            competencyDescription: ''
                                        };
                                        const scoreVal = entry.score;
                                        const entryTpScores = entry.tpScores || {};
                                        const filledTpCount = periodTps.filter(
                                            (t) => typeof entryTpScores[t.id] === 'number' && !isNaN(entryTpScores[t.id] as number)
                                        ).length;
                                        return (
                                            <div
                                                key={subj.canonicalName}
                                                className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
                                            >
                                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                                                    <div>
                                                        <div className="text-xs font-bold text-slate-900">
                                                            {sIdx + 1}. {subj.displayName}
                                                        </div>
                                                        <div className="text-[11px] text-slate-500">
                                                            {mode === 'ASAS'
                                                                ? `TP Prota Terkunci Periode Juli–Desember (${periodTps.length} TP)`
                                                                : `TP Prota Terkunci Tahun Pelajaran Juli–Juni (${periodTps.length} TP)`}
                                                            {filledTpCount > 0 && ` • Dihitung otomatis dari ${filledTpCount}/${periodTps.length} nilai TP`}
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-2 shrink-0">
                                                        <label className="text-xs font-bold text-slate-700">Nilai Akhir:</label>
                                                        <input
                                                            type="number"
                                                            min={0}
                                                            max={100}
                                                            value={scoreVal === null || scoreVal === undefined ? '' : scoreVal}
                                                            onChange={(e) => handleSubjectScoreChange(selectedStudent, subj, e.target.value)}
                                                            placeholder="0-100"
                                                            className="w-24 px-3 py-1.5 text-center font-bold text-sm tabular-nums bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                                        />
                                                    </div>
                                                </div>

                                                {/* Period-Filtered TP List with optional per-TP score sync */}
                                                {periodTps.length > 0 ? (
                                                    <div className="space-y-1.5">
                                                        <div className="text-[11px] font-bold text-slate-700">
                                                            {mode === 'ASAS'
                                                                ? 'Daftar TP Terkunci Periode Juli – Desember (Otomatis Dipetakan dari Nilai):'
                                                                : 'Daftar TP Terkunci Tahun Pelajaran Juli – Juni (Otomatis Dipetakan dari Nilai):'}
                                                        </div>
                                                        <div className="max-h-52 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100 bg-slate-50/40">
                                                            {periodTps.map((tpItem, tpIdx) => {
                                                                const isMastery = entry.masteryTpIds.includes(tpItem.id);
                                                                const isGuidance = entry.guidanceTpIds.includes(tpItem.id);
                                                                const tpVal = entryTpScores[tpItem.id];
                                                                const normalizedForLabel =
                                                                    typeof tpVal === 'number' && !isNaN(tpVal)
                                                                        ? (entry.tpScoreMode || tpScoreMode) === 'sum'
                                                                            ? Math.round((tpVal / (100 / Math.max(1, periodTps.length))) * 100)
                                                                            : tpVal
                                                                        : scoreVal;
                                                                return (
                                                                    <div
                                                                        key={tpItem.id}
                                                                        className="px-3 py-2 flex items-center justify-between gap-3 text-xs"
                                                                    >
                                                                        <div className="text-slate-700 leading-relaxed flex-1">
                                                                            <span className="font-semibold text-slate-500 mr-1.5 tabular-nums">
                                                                                TP {tpIdx + 1}. [{tpItem.periodLabel}]
                                                                            </span>
                                                                            {tpItem.tp}
                                                                        </div>
                                                                        <div className="flex items-center gap-2 shrink-0">
                                                                            {scoreVal !== null && (isMastery || isGuidance) && (
                                                                                <span
                                                                                    className={`text-[10px] font-bold ${
                                                                                        isMastery ? 'text-emerald-700' : 'text-amber-700'
                                                                                    }`}
                                                                                >
                                                                                    {isMastery
                                                                                        ? 'Otomatis: Penguasaan'
                                                                                        : (normalizedForLabel ?? 80) >= 80
                                                                                            ? 'Otomatis: Berkembang'
                                                                                            : 'Otomatis: Penguatan'}
                                                                                </span>
                                                                            )}
                                                                            <input
                                                                                type="number"
                                                                                min={0}
                                                                                max={100}
                                                                                value={tpVal === null || tpVal === undefined ? '' : tpVal}
                                                                                onChange={(e) =>
                                                                                    handleSubjectTpScoreChange(
                                                                                        selectedStudent,
                                                                                        subj,
                                                                                        tpItem.id,
                                                                                        e.target.value,
                                                                                        entry.tpScoreMode || tpScoreMode
                                                                                    )
                                                                                }
                                                                                placeholder="TP"
                                                                                title={`Skor TP ${tpIdx + 1}`}
                                                                                className="w-14 px-1.5 py-1 text-center text-[11px] font-bold tabular-nums bg-white border border-slate-200 rounded-lg focus:border-emerald-500 outline-none"
                                                                            />
                                                                        </div>
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <div className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                                                        Belum ditemukan TP Prota terkunci pada periode {mode === 'ASAS' ? 'Juli–Desember' : 'Juli–Juni'} untuk {activeClass}. Deskripsi otomatis tetap disusun berdasarkan nilai mata pelajaran {subj.displayName}.
                                                    </div>
                                                )}

                                                <div>
                                                    <div className="flex items-center justify-between mb-1">
                                                        <label className="block text-[11px] font-bold text-slate-700">
                                                            Deskripsi Capaian Kompetensi Otomatis (Tampil pada PDF Rapor)
                                                        </label>
                                                        <span className="text-[10px] font-semibold text-emerald-700">
                                                            Otomatis dari Nilai Intrakurikuler
                                                        </span>
                                                    </div>
                                                    <div className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-800 leading-relaxed whitespace-pre-line min-h-[68px]">
                                                        {entry.competencyDescription
                                                            ? entry.competencyDescription
                                                            : 'Masukkan nilai akhir (0–100) di atas untuk menghasilkan deskripsi capaian kompetensi otomatis.'}
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            )}

            {/* ================================================================ */}
            {/* TAB 3: KOKURIKULER, EKSTRAKURIKULER (PRAMUKA, OLAHRAGA, SENI RUPA), KETIDAKHADIRAN, CATATAN & KEPUTUSAN */}
            {/* ================================================================ */}
            {activeTab === 'ekstra_catatan' && students.length > 0 && selectedStudent && selectedRecord && (
                <div className="space-y-5">
                    {/* Student Switcher Bar */}
                    <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                            <UserCheck className="w-5 h-5 text-emerald-600" />
                            <div>
                                <div className="text-xs text-slate-500 font-medium">Peserta Didik Aktif</div>
                                <select
                                    value={selectedStudent.id}
                                    onChange={(e) => setSelectedStudentId(e.target.value)}
                                    className="text-sm font-bold text-slate-900 bg-transparent outline-none cursor-pointer"
                                >
                                    {students.map((stu, idx) => (
                                        <option key={stu.id} value={stu.id}>
                                            {idx + 1}. {stu.name} (NISN: {stu.nisn || '-'})
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={handleSyncAllAttendanceFromPresensi}
                                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                            >
                                <RefreshCw className="w-3.5 h-3.5" /> Tarik Ketidakhadiran dari Presensi
                            </button>
                            <button
                                type="button"
                                onClick={goPrevStudent}
                                className="p-2 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
                            >
                                <ChevronLeft className="w-4 h-4" />
                            </button>
                            <button
                                type="button"
                                onClick={goNextStudent}
                                className="p-2 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
                            >
                                <ChevronRight className="w-4 h-4" />
                            </button>
                        </div>
                    </div>

                    {/* Kokurikuler */}
                    <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div>
                                <h3 className="text-sm font-bold text-slate-900">Capaian Kokurikuler</h3>
                                <p className="text-[11px] text-slate-500">Pilih template subdimensi pembiasaan atau sunting langsung sesuai proyek kokurikuler siswa.</p>
                            </div>
                            <select
                                value={selectedRecord.kokurikulerPresetId}
                                onChange={(e) => {
                                    const preset = kokuPresets.find((p) => p.id === e.target.value);
                                    if (!preset) return;
                                    updateStudentRecord(selectedStudent, (rec) => ({
                                        ...rec,
                                        kokurikulerPresetId: preset.id,
                                        kokurikulerDescription: formatKokurikulerText(
                                            preset.descriptionTemplate,
                                            selectedStudent.name
                                        )
                                    }));
                                }}
                                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 outline-none"
                            >
                                {kokuPresets.map((p) => (
                                    <option key={p.id} value={p.id}>
                                        {p.label}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <textarea
                            rows={3}
                            value={selectedRecord.kokurikulerDescription}
                            onChange={(e) =>
                                updateStudentRecord(selectedStudent, (rec) => ({
                                    ...rec,
                                    kokurikulerDescription: e.target.value
                                }))
                            }
                            className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none leading-relaxed"
                        />
                    </section>

                    {/* Ekstrakurikuler: Pramuka, Olahraga, Seni Rupa (Class-Scoped & Locked-Prota TP-Linked) */}
                    <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                        <div>
                            <h3 className="text-sm font-bold text-slate-900">
                                Pilihan Deskripsi Ekstrakurikuler — {activeClass} (Berbasis TP Prota Terkunci)
                            </h3>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                                Pilihan deskripsi untuk Pramuka, Olahraga, dan Seni Rupa disesuaikan untuk jenjang {activeClass} serta terhubung dengan Tujuan Pembelajaran (TP) dari Prota yang telah dikunci.
                            </p>
                        </div>

                        <div className="space-y-4">
                            {(
                                [
                                    { key: 'pramuka', title: '1. Pramuka', sourceHint: 'Terhubung ke PPKn / Karakter Fase ' + faseLetter },
                                    { key: 'olahraga', title: '2. Olahraga', sourceHint: 'Terhubung ke TP Prota PJOK Terkunci ' + activeClass },
                                    { key: 'seni_rupa', title: '3. Seni Rupa', sourceHint: 'Terhubung ke TP Prota Seni Rupa Terkunci ' + activeClass }
                                ] as const
                            ).map(({ key, title, sourceHint }) => {
                                const currentExtra = selectedRecord.extracurriculars[key];
                                const options = extraPresets[key];
                                const selectedPreset = options.find((o) => o.id === currentExtra.presetId) || options[0];

                                return (
                                    <div key={key} className="border border-slate-200 rounded-xl p-4 space-y-2.5 bg-slate-50/50">
                                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                                            <div>
                                                <div className="text-xs font-bold text-slate-900">{title}</div>
                                                <div className="text-[11px] text-slate-500">{sourceHint}</div>
                                            </div>
                                            <select
                                                value={currentExtra.presetId}
                                                onChange={(e) => {
                                                    const chosen = options.find((o) => o.id === e.target.value);
                                                    if (!chosen) return;
                                                    updateStudentRecord(selectedStudent, (rec) => ({
                                                        ...rec,
                                                        extracurriculars: {
                                                            ...rec.extracurriculars,
                                                            [key]: {
                                                                ...rec.extracurriculars[key],
                                                                presetId: chosen.id,
                                                                linkedTp: chosen.linkedTp,
                                                                description: chosen.description
                                                            }
                                                        }
                                                    }));
                                                }}
                                                className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 outline-none max-w-md"
                                            >
                                                {options.map((opt) => (
                                                    <option key={opt.id} value={opt.id}>
                                                        {opt.label} {opt.isFromLockedProta ? '(TP Prota Terkunci)' : ''}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>

                                        {selectedPreset?.linkedTp && (
                                            <div className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200/80 rounded-lg px-3 py-1.5">
                                                <span className="font-bold">Acuan TP {activeClass}:</span> {selectedPreset.linkedTp}
                                            </div>
                                        )}

                                        <textarea
                                            rows={2}
                                            value={currentExtra.description}
                                            onChange={(e) => {
                                                const val = e.target.value;
                                                updateStudentRecord(selectedStudent, (rec) => ({
                                                    ...rec,
                                                    extracurriculars: {
                                                        ...rec.extracurriculars,
                                                        [key]: {
                                                            ...rec.extracurriculars[key],
                                                            description: val
                                                        }
                                                    }
                                                }));
                                            }}
                                            className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:border-emerald-500 outline-none"
                                        />
                                    </div>
                                );
                            })}
                        </div>
                    </section>

                    {/* Ketidakhadiran, Catatan Wali Kelas, Tanggapan Ortu, Keputusan */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                            <h3 className="text-sm font-bold text-slate-900">Ketidakhadiran & Tanggapan Orang Tua</h3>
                            <div className="grid grid-cols-3 gap-3 text-xs">
                                <div>
                                    <label className="block font-semibold text-slate-700 mb-1">Sakit (hari)</label>
                                    <input
                                        type="number"
                                        min={0}
                                        value={selectedRecord.attendance.sakit}
                                        onChange={(e) =>
                                            updateStudentRecord(selectedStudent, (rec) => ({
                                                ...rec,
                                                attendance: { ...rec.attendance, sakit: Math.max(0, Number(e.target.value) || 0) }
                                            }))
                                        }
                                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold tabular-nums outline-none focus:bg-white focus:border-emerald-500"
                                    />
                                </div>
                                <div>
                                    <label className="block font-semibold text-slate-700 mb-1">Izin (hari)</label>
                                    <input
                                        type="number"
                                        min={0}
                                        value={selectedRecord.attendance.izin}
                                        onChange={(e) =>
                                            updateStudentRecord(selectedStudent, (rec) => ({
                                                ...rec,
                                                attendance: { ...rec.attendance, izin: Math.max(0, Number(e.target.value) || 0) }
                                            }))
                                        }
                                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold tabular-nums outline-none focus:bg-white focus:border-emerald-500"
                                    />
                                </div>
                                <div>
                                    <label className="block font-semibold text-slate-700 mb-1">Tanpa Ket. (hari)</label>
                                    <input
                                        type="number"
                                        min={0}
                                        value={selectedRecord.attendance.alfa}
                                        onChange={(e) =>
                                            updateStudentRecord(selectedStudent, (rec) => ({
                                                ...rec,
                                                attendance: { ...rec.attendance, alfa: Math.max(0, Number(e.target.value) || 0) }
                                            }))
                                        }
                                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold tabular-nums outline-none focus:bg-white focus:border-emerald-500"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Tanggapan Orang Tua / Wali Murid (Kosongkan jika diisi tulisan tangan saat pembagian rapor)
                                </label>
                                <textarea
                                    rows={3}
                                    value={selectedRecord.parentFeedback}
                                    onChange={(e) =>
                                        updateStudentRecord(selectedStudent, (rec) => ({
                                            ...rec,
                                            parentFeedback: e.target.value
                                        }))
                                    }
                                    placeholder="Biarkan kosong agar kolom kotak tanda tangan orang tua tetap rapi untuk ditulis manual."
                                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                />
                            </div>
                        </section>

                        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                            <div className="flex items-center justify-between">
                                <h3 className="text-sm font-bold text-slate-900">Catatan Wali Kelas & Keputusan</h3>
                                <button
                                    type="button"
                                    onClick={() =>
                                        updateStudentRecord(selectedStudent, (rec) => ({
                                            ...rec,
                                            teacherNote: buildSmartTeacherNote(selectedStudent.name, rec.grades, mode, activeClass)
                                        }))
                                    }
                                    className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                >
                                    <Sparkles className="w-3 h-3" /> Buat Catatan Otomatis
                                </button>
                            </div>

                            <textarea
                                rows={3}
                                value={selectedRecord.teacherNote}
                                onChange={(e) =>
                                    updateStudentRecord(selectedStudent, (rec) => ({
                                        ...rec,
                                        teacherNote: e.target.value
                                    }))
                                }
                                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none leading-relaxed"
                            />

                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Keputusan Akhir ({activeModeMeta.shortLabel})
                                </label>
                                <select
                                    value={selectedRecord.decisionStatus}
                                    onChange={(e) =>
                                        updateStudentRecord(selectedStudent, (rec) => ({
                                            ...rec,
                                            decisionStatus: e.target.value as StudentRaporRecord['decisionStatus']
                                        }))
                                    }
                                    className="w-full px-3 py-2 text-xs font-bold bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
                                >
                                    {mode === 'ASAJ' ? (
                                        <>
                                            <option value="LULUS">LULUS dari {schoolProfile.schoolName}</option>
                                            <option value="TIDAK_LULUS">TIDAK LULUS dari {schoolProfile.schoolName}</option>
                                        </>
                                    ) : mode === 'ASAT' ? (
                                        <>
                                            <option value="NAIK">NAIK KE KELAS {getRomanClass(`Kelas ${Math.min(6, gradeNum + 1)}`)} (Kelas {Math.min(6, gradeNum + 1)})</option>
                                            <option value="TINGGAL">TINGGAL DI KELAS {romanClass} ({activeClass})</option>
                                        </>
                                    ) : (
                                        <option value="LANJUT_SEMESTER">MELANJUTKAN KE SEMESTER II (GENAP)</option>
                                    )}
                                </select>
                            </div>
                        </section>
                    </div>
                </div>
            )}

            {/* ================================================================ */}
            {/* TAB 4: PRATINJAU & CETAK PDF RAPOR RESMI                         */}
            {/* ================================================================ */}
            {activeTab === 'pratinjau_pdf' && students.length > 0 && selectedStudent && selectedRecord && (
                <div className="space-y-4">
                    <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                            <select
                                value={selectedStudent.id}
                                onChange={(e) => setSelectedStudentId(e.target.value)}
                                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 outline-none"
                            >
                                {students.map((stu, idx) => (
                                    <option key={stu.id} value={stu.id}>
                                        {idx + 1}. {stu.name} ({stu.nisn || 'Tanpa NISN'})
                                    </option>
                                ))}
                            </select>
                            <div className="text-xs text-slate-500 hidden md:block">
                                Pratinjau layout resmi 6 halaman sesuai format Rapor SD
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <button
                                type="button"
                                onClick={handleExportSinglePdf}
                                disabled={isExportingPdf}
                                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                            >
                                <Download className="w-4 h-4" />
                                <span>Unduh PDF Siswa Ini</span>
                            </button>
                            <button
                                type="button"
                                onClick={handleExportBatchPdf}
                                disabled={isExportingPdf}
                                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                            >
                                <FileText className="w-4 h-4" />
                                <span>Unduh Semua Rapor ({students.length} Siswa)</span>
                            </button>
                        </div>
                    </div>

                    {/* Visual A4 Multi-Page Rapor Preview */}
                    <div className="bg-slate-200/70 border border-slate-300 rounded-2xl p-4 md:p-8 space-y-8 overflow-x-auto">
                        {/* SHEET 1: SAMPUL */}
                        <div className="bg-white w-[740px] min-h-[1046px] mx-auto shadow-md border border-slate-300 px-16 py-20 flex flex-col items-center justify-between text-slate-900 font-serif">
                            <div className="flex flex-col items-center text-center mt-8">
                                <svg viewBox="0 0 220 220" className="w-36 h-36 mb-8">
                                    <polygon points="110,12 204,76 172,196 48,196 16,76" fill="#2185D0" stroke="#111827" strokeWidth="5" strokeLinejoin="round" />
                                    <polygon points="110,22 194,80 165,187 55,187 26,80" fill="#2B93E2" stroke="#ffffff" strokeWidth="2.5" strokeLinejoin="round" />
                                    <path d="M35,84 Q110,44 185,84 L177,98 Q110,61 43,98 Z" fill="#165B96" />
                                    <text x="110" y="75" fontFamily="Arial, sans-serif" fontSize="11.5" fontWeight="bold" fill="#ffffff" textAnchor="middle">TUT WURI HANDAYANI</text>
                                    <path d="M110,152 C82,152 52,140 42,102 C56,112 72,115 86,112 C62,104 48,88 45,74 C63,87 80,95 96,96 L104,138 Z" fill="#ffffff" stroke="#111827" strokeWidth="2.5" />
                                    <path d="M110,152 C138,152 168,140 178,102 C164,112 148,115 134,112 C158,104 172,88 175,74 C157,87 140,95 124,96 L116,138 Z" fill="#ffffff" stroke="#111827" strokeWidth="2.5" />
                                    <path d="M110,56 C118,68 122,78 117,88 C114,93 106,93 103,88 C98,78 102,68 110,56 Z" fill="#FBBF24" stroke="#B45309" strokeWidth="2" />
                                    <rect x="103" y="91" width="14" height="46" rx="3" fill="#ffffff" stroke="#111827" strokeWidth="2.2" />
                                    <path d="M62,162 Q86,150 110,162 Q134,150 158,162 L154,176 Q132,166 110,176 Q88,166 66,176 Z" fill="#ffffff" stroke="#111827" strokeWidth="2.5" />
                                </svg>
                                <div className="text-xl font-bold tracking-[0.25em] leading-relaxed">R A P O R</div>
                                <div className="text-xl font-bold leading-relaxed">PESERTA DIDIK</div>
                                <div className="text-xl font-bold leading-relaxed">SEKOLAH DASAR</div>
                                <div className="text-xl font-bold leading-relaxed">(SD)</div>
                            </div>

                            <div className="w-full max-w-lg space-y-3 text-center">
                                <div className="text-base">Nama Peserta Didik :</div>
                                <div className="border border-slate-900 py-2.5 px-4 text-lg font-bold">
                                    {cleanDisplayVal(selectedStudent.name)}
                                </div>
                                <div className="border border-slate-900 py-1.5 px-4 text-base">NISN</div>
                                <div className="border border-slate-900 py-2.5 px-4 text-lg font-bold font-mono">
                                    {cleanDisplayVal(selectedStudent.nisn)}
                                </div>
                            </div>

                            <div className="text-center font-bold text-lg leading-relaxed mb-8">
                                <div>KEMENTERIAN PENDIDIKAN DAN KEBUDAYAAN</div>
                                <div>REPUBLIK INDONESIA</div>
                            </div>
                        </div>

                        {/* SHEET 2: IDENTITAS SATUAN PENDIDIKAN */}
                        <div className="bg-white w-[740px] min-h-[1046px] mx-auto shadow-md border border-slate-300 px-20 py-20 text-slate-900 font-serif">
                            <div className="text-center mb-16">
                                <div className="text-xl font-bold tracking-[0.25em]">R A P O R</div>
                                <div className="text-xl font-bold mt-1">PESERTA DIDIK</div>
                                <div className="text-xl font-bold mt-1">SEKOLAH DASAR ( SD )</div>
                            </div>

                            <div className="space-y-4 text-base max-w-xl mx-auto">
                                {[
                                    ['Nama Sekolah', schoolProfile.schoolName],
                                    ['NPSN', schoolProfile.npsn],
                                    ['Alamat Sekolah', schoolProfile.schoolAddress],
                                    ['Kode Pos', schoolProfile.postalCode],
                                    ['Desa / Kelurahan', schoolProfile.village],
                                    ['Kecamatan', schoolProfile.district],
                                    ['Kabupaten / Kota', schoolProfile.regency],
                                    ['Provinsi', schoolProfile.province],
                                    ['Website', schoolProfile.website],
                                    ['E-mail', schoolProfile.email]
                                ].map(([lbl, val]) => (
                                    <div key={lbl} className="grid grid-cols-12">
                                        <div className="col-span-5">{lbl}</div>
                                        <div className="col-span-1 text-center">:</div>
                                        <div className="col-span-6">{cleanDisplayVal(val)}</div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* SHEET 3: IDENTITAS PESERTA DIDIK */}
                        <div className="bg-white w-[740px] min-h-[1046px] mx-auto shadow-md border border-slate-300 px-16 py-14 text-slate-900 font-serif text-sm">
                            <h3 className="text-center text-lg font-bold mb-10">IDENTITAS PESERTA DIDIK</h3>

                            <div className="space-y-1.5 max-w-xl mx-auto">
                                {[
                                    ['Nama Peserta Didik', cleanDisplayVal(selectedStudent.name)],
                                    ['NIS / NISN', `${cleanDisplayVal(selectedStudent.nipd || selectedStudent.nis)}   /   ${cleanDisplayVal(selectedStudent.nisn)}`],
                                    ['Tempat, Tanggal Lahir', `${cleanDisplayVal(selectedStudent.birthPlace, '')}${selectedStudent.birthDate ? `, ${formatIndoDateDisplay(selectedStudent.birthDate)}` : ''}` || '-'],
                                    ['Jenis Kelamin', selectedStudent.gender === 'P' ? 'Perempuan (P)' : 'Laki-laki (L)'],
                                    ['Agama', cleanDisplayVal(selectedStudent.religion, 'Islam')],
                                    ['Pendidikan sebelumnya', cleanDisplayVal(selectedStudent.previousEducation)],
                                    ['Alamat Peserta Didik', cleanDisplayVal(selectedStudent.address)]
                                ].map(([lbl, val]) => (
                                    <div key={lbl} className="grid grid-cols-12">
                                        <div className="col-span-5">{lbl}</div>
                                        <div className="col-span-1 text-center">:</div>
                                        <div className="col-span-6">{val}</div>
                                    </div>
                                ))}

                                <div className="pt-3 font-semibold">Nama Orang Tua</div>
                                {[
                                    ['Ayah', cleanDisplayVal(selectedStudent.fatherName)],
                                    ['Ibu', cleanDisplayVal(selectedStudent.motherName)]
                                ].map(([lbl, val]) => (
                                    <div key={`nama_${lbl}`} className="grid grid-cols-12">
                                        <div className="col-span-5">{lbl}</div>
                                        <div className="col-span-1 text-center">:</div>
                                        <div className="col-span-6">{val}</div>
                                    </div>
                                ))}

                                <div className="pt-3 font-semibold">Pekerjaan Orang Tua</div>
                                {[
                                    ['Ayah', cleanDisplayVal(selectedStudent.fatherJob)],
                                    ['Ibu', cleanDisplayVal(selectedStudent.motherJob)]
                                ].map(([lbl, val]) => (
                                    <div key={`job_${lbl}`} className="grid grid-cols-12">
                                        <div className="col-span-5">{lbl}</div>
                                        <div className="col-span-1 text-center">:</div>
                                        <div className="col-span-6">{val}</div>
                                    </div>
                                ))}

                                <div className="pt-3 font-semibold">Alamat Orang Tua</div>
                                {[
                                    ['Jalan', cleanDisplayVal(selectedStudent.parentStreet || selectedStudent.address)],
                                    ['Kelurahan/Desa', cleanDisplayVal(selectedStudent.parentVillage || schoolProfile.village)],
                                    ['Kecamatan', cleanDisplayVal(selectedStudent.parentDistrict || schoolProfile.district)],
                                    ['Kabupaten / Kota', cleanDisplayVal(selectedStudent.parentRegency || schoolProfile.regency)],
                                    ['Provinsi', cleanDisplayVal(selectedStudent.parentProvince || schoolProfile.province)]
                                ].map(([lbl, val]) => (
                                    <div key={`addr_${lbl}`} className="grid grid-cols-12">
                                        <div className="col-span-5">{lbl}</div>
                                        <div className="col-span-1 text-center">:</div>
                                        <div className="col-span-6">{val}</div>
                                    </div>
                                ))}

                                <div className="pt-3" />
                                {[
                                    ['Wali Peserta Didik', cleanDisplayVal(selectedStudent.guardianName)],
                                    ['Nama', cleanDisplayVal(selectedStudent.guardianName)],
                                    ['Pekerjaan', cleanDisplayVal(selectedStudent.guardianJob)],
                                    ['Alamat', cleanDisplayVal(selectedStudent.guardianAddress)]
                                ].map(([lbl, val], idx) => (
                                    <div key={`wali_${idx}`} className="grid grid-cols-12">
                                        <div className="col-span-5">{lbl}</div>
                                        <div className="col-span-1 text-center">:</div>
                                        <div className="col-span-6">{val}</div>
                                    </div>
                                ))}
                            </div>

                            <div className="mt-16 flex justify-end pr-8">
                                <div className="w-60">
                                    <div>{schoolProfile.reportLocation}, {schoolProfile.reportDateText}</div>
                                    <div>Kepala Sekolah,</div>
                                    <div className="h-16" />
                                    <div className="font-bold underline">{schoolProfile.headmasterName}</div>
                                    <div>NIP. {cleanDisplayVal(schoolProfile.headmasterNip)}</div>
                                </div>
                            </div>
                        </div>

                        {/* SHEET 4: LAPORAN HASIL BELAJAR */}
                        <div className="bg-white w-[740px] min-h-[1046px] mx-auto shadow-md border border-slate-300 px-12 py-12 text-slate-900 font-sans text-xs">
                            <div className="text-center font-bold text-sm mb-6">
                                <div>LAPORAN HASIL BELAJAR</div>
                                <div>(RAPOR)</div>
                            </div>

                            <div className="grid grid-cols-2 gap-6 mb-5 text-[11px]">
                                <div className="space-y-1">
                                    <div className="grid grid-cols-12">
                                        <span className="col-span-5">Nama Peserta Didik</span>
                                        <span className="col-span-1">:</span>
                                        <span className="col-span-6 font-semibold">{cleanDisplayVal(selectedStudent.name)}</span>
                                    </div>
                                    <div className="grid grid-cols-12">
                                        <span className="col-span-5">NISN</span>
                                        <span className="col-span-1">:</span>
                                        <span className="col-span-6">{cleanDisplayVal(selectedStudent.nisn)}</span>
                                    </div>
                                    <div className="grid grid-cols-12">
                                        <span className="col-span-5">Sekolah</span>
                                        <span className="col-span-1">:</span>
                                        <span className="col-span-6">{cleanDisplayVal(schoolProfile.schoolName)}</span>
                                    </div>
                                    <div className="grid grid-cols-12">
                                        <span className="col-span-5">Alamat</span>
                                        <span className="col-span-1">:</span>
                                        <span className="col-span-6">{cleanDisplayVal(schoolProfile.schoolAddress)}</span>
                                    </div>
                                </div>
                                <div className="space-y-1">
                                    <div className="grid grid-cols-12">
                                        <span className="col-span-5">Kelas</span>
                                        <span className="col-span-1">:</span>
                                        <span className="col-span-6">{romanClass}</span>
                                    </div>
                                    <div className="grid grid-cols-12">
                                        <span className="col-span-5">Fase</span>
                                        <span className="col-span-1">:</span>
                                        <span className="col-span-6">{faseLetter}</span>
                                    </div>
                                    <div className="grid grid-cols-12">
                                        <span className="col-span-5">Semester</span>
                                        <span className="col-span-1">:</span>
                                        <span className="col-span-6">{activeModeMeta.semesterLabel} ({mode})</span>
                                    </div>
                                    <div className="grid grid-cols-12">
                                        <span className="col-span-5">Tahun Pelajaran</span>
                                        <span className="col-span-1">:</span>
                                        <span className="col-span-6">{cleanDisplayVal(schoolProfile.academicYear)}</span>
                                    </div>
                                </div>
                            </div>

                            <table className="w-full border-collapse border border-slate-900 text-[11px]">
                                <thead>
                                    <tr style={{ backgroundColor: '#C6E0B4' }}>
                                        <th className="border border-slate-900 px-2 py-2 w-10 text-center">No</th>
                                        <th className="border border-slate-900 px-2 py-2 w-36 text-center">Mata Pelajaran</th>
                                        <th className="border border-slate-900 px-2 py-2 w-16 text-center">Nilai<br />Akhir</th>
                                        <th className="border border-slate-900 px-2 py-2 text-center">Capaian Kompetensi</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {lockedSubjects.map((subj, idx) => {
                                        const entry = selectedRecord.grades[subj.canonicalName];
                                        const paragraphs = (entry?.competencyDescription || '')
                                            .split(/\n{2,}/)
                                            .map((p) => p.trim())
                                            .filter(Boolean);
                                        return (
                                            <tr key={subj.canonicalName}>
                                                <td className="border border-slate-900 px-2 py-3 text-center align-middle tabular-nums">{idx + 1}</td>
                                                <td className="border border-slate-900 px-2.5 py-3 align-middle">{subj.displayName}</td>
                                                <td className="border border-slate-900 px-2 py-3 text-center align-middle font-bold tabular-nums">
                                                    {typeof entry?.score === 'number' ? entry.score : '-'}
                                                </td>
                                                <td className="border border-slate-900 px-3 py-3 align-top space-y-3 leading-relaxed">
                                                    {paragraphs.length > 0 ? (
                                                        paragraphs.map((p, pIdx) => <p key={pIdx}>{p}</p>)
                                                    ) : (
                                                        <p>Ananda menunjukkan penguasaan kompetensi dasar pada mata pelajaran {subj.displayName}.</p>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>

                        {/* SHEET 5: PENUTUP RAPOR */}
                        <div className="bg-white w-[740px] min-h-[1046px] mx-auto shadow-md border border-slate-300 px-12 py-12 text-slate-900 font-sans text-[11px] space-y-6">
                            {/* Kokurikuler */}
                            <table className="w-full border-collapse border border-slate-900">
                                <thead>
                                    <tr style={{ backgroundColor: '#C6E0B4' }}>
                                        <th className="border border-slate-900 py-2 text-center font-bold">Kokurikuler</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr>
                                        <td className="border border-slate-900 px-3 py-3 leading-relaxed">
                                            {cleanDisplayVal(selectedRecord.kokurikulerDescription)}
                                        </td>
                                    </tr>
                                </tbody>
                            </table>

                            {/* Ekstrakurikuler */}
                            <table className="w-full border-collapse border border-slate-900">
                                <thead>
                                    <tr style={{ backgroundColor: '#C6E0B4' }}>
                                        <th className="border border-slate-900 py-1.5 w-10 text-center">No</th>
                                        <th className="border border-slate-900 py-1.5 w-36 text-center">Ekstrakurikuler</th>
                                        <th className="border border-slate-900 py-1.5 text-center">Keterangan</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {[
                                        { no: 1, item: selectedRecord.extracurriculars.pramuka },
                                        { no: 2, item: selectedRecord.extracurriculars.olahraga },
                                        { no: 3, item: selectedRecord.extracurriculars.seni_rupa }
                                    ].map((row) => (
                                        <tr key={row.no}>
                                            <td className="border border-slate-900 px-2 py-2 text-center tabular-nums">{row.no}</td>
                                            <td className="border border-slate-900 px-2.5 py-2">{row.item.name}</td>
                                            <td className="border border-slate-900 px-2.5 py-2">{cleanDisplayVal(row.item.description)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>

                            {/* Ketidakhadiran & Catatan Wali Kelas */}
                            <div className="grid grid-cols-12 gap-6">
                                <div className="col-span-5">
                                    <table className="w-full border-collapse border border-slate-900">
                                        <thead>
                                            <tr style={{ backgroundColor: '#C6E0B4' }}>
                                                <th colSpan={3} className="border border-slate-900 py-1.5 text-center">Ketidakhadiran</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {[
                                                ['Sakit', selectedRecord.attendance.sakit],
                                                ['Izin', selectedRecord.attendance.izin],
                                                ['Tanpa Keterangan', selectedRecord.attendance.alfa]
                                            ].map(([lbl, val]) => (
                                                <tr key={String(lbl)}>
                                                    <td className="border border-slate-900 px-2.5 py-1.5">{lbl}</td>
                                                    <td className="border border-slate-900 px-2 py-1.5 w-12 text-center tabular-nums">{val}</td>
                                                    <td className="border border-slate-900 px-2 py-1.5 w-14">hari</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                                <div className="col-span-7">
                                    <table className="w-full h-full border-collapse border border-slate-900">
                                        <thead>
                                            <tr style={{ backgroundColor: '#C6E0B4' }}>
                                                <th className="border border-slate-900 py-1.5 text-center">Catatan Wali Kelas</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            <tr>
                                                <td className="border border-slate-900 px-3 py-2.5 align-top leading-relaxed">
                                                    {cleanDisplayVal(selectedRecord.teacherNote)}
                                                </td>
                                            </tr>
                                        </tbody>
                                    </table>
                                </div>
                            </div>

                            {/* Tanggapan Orang Tua & Keputusan */}
                            <div className="grid grid-cols-12 gap-6">
                                <div className="col-span-5">
                                    <table className="w-full border-collapse border border-slate-900">
                                        <thead>
                                            <tr style={{ backgroundColor: '#C6E0B4' }}>
                                                <th className="border border-slate-900 py-1.5 text-center">Tanggapan Orang Tua/ Wali Murid</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            <tr>
                                                <td className="border border-slate-900 px-3 py-3 h-20 align-top">
                                                    {selectedRecord.parentFeedback || ''}
                                                </td>
                                            </tr>
                                        </tbody>
                                    </table>
                                </div>
                                <div className="col-span-7">
                                    <table className="w-full border-collapse border border-slate-900">
                                        <thead>
                                            <tr style={{ backgroundColor: '#C6E0B4' }}>
                                                <th className="border border-slate-900 py-1.5 text-center">Keputusan :</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            <tr>
                                                <td className="border border-slate-900 px-3 py-2.5 h-20 align-top">
                                                    <div>Berdasarkan pencapaian seluruh kompetensi peserta didik dinyatakan :</div>
                                                    {(() => {
                                                        const dec = formatDecisionTextLines(
                                                            selectedRecord.decisionStatus,
                                                            mode,
                                                            activeClass,
                                                            schoolProfile.schoolName,
                                                            selectedRecord.decisionCustomText
                                                        );
                                                        return (
                                                            <div className="text-center mt-2">
                                                                <div className="font-bold text-xs">{dec.headline}</div>
                                                                <div>{dec.suffix}</div>
                                                            </div>
                                                        );
                                                    })()}
                                                </td>
                                            </tr>
                                        </tbody>
                                    </table>
                                </div>
                            </div>

                            {/* 3-Role Signature Block */}
                            <div className="pt-6 space-y-6">
                                <div className="grid grid-cols-2 px-6">
                                    <div>
                                        <div>Orang Tua,</div>
                                        <div className="h-14" />
                                        <div className="font-bold">
                                            {cleanDisplayVal(
                                                selectedStudent.fatherName || selectedStudent.motherName || selectedStudent.guardianName,
                                                '.................................'
                                            )}
                                        </div>
                                    </div>
                                    <div className="pl-12">
                                        <div>{schoolProfile.reportLocation}, {schoolProfile.reportDateText}</div>
                                        <div>Wali Kelas</div>
                                        <div className="h-12" />
                                        <div className="font-bold underline">{schoolProfile.teacherName}</div>
                                        <div>NIP. {cleanDisplayVal(schoolProfile.teacherNip)}</div>
                                    </div>
                                </div>

                                <div className="text-center">
                                    <div>Mengetahui,</div>
                                    <div>Kepala Sekolah</div>
                                    <div className="h-14" />
                                    <div className="font-bold underline">{schoolProfile.headmasterName}</div>
                                    <div>NIP. {cleanDisplayVal(schoolProfile.headmasterNip)}</div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
