export interface BackupSummary {
    totalKelasSiswa: number;
    totalSiswa: number;
    totalAgendaKalender: number;
    academicYearStart: number;
    schoolDaysCount: 5 | 6;
    totalKelasJadwal: number;
    totalSlotJadwal: number;
}

export interface ProtaConfigBackupFile {
    format: 'perangkat-ajar-sd-backup';
    version: 2;
    exportedAt: string;
    scope: ['data_siswa', 'kalender_akademik', 'jadwal_mengajar'];
    summary: BackupSummary;
    dataSiswa: {
        studentsByClass: Record<string, any[]>;
        rombelSettingsByClass: Record<string, { count?: number; labels?: string[] }>;
    };
    kalenderAkademik: {
        calendarEvents: any[];
        academicYearStart: number;
        isYearLocked: boolean;
        schoolDaysCount: 5 | 6;
    };
    jadwalMengajar: {
        weeklyRosterByClass: Record<string, Record<string, any[]>>;
        classSchedules: Record<string, string[]>;
        classDailyJP: Record<string, Record<string, number>>;
        schoolDaysCount: 5 | 6;
    };
}

export interface CollectBackupLiveState {
    calendarEvents: any[];
    academicYearStart: number;
    isYearLocked: boolean;
    schoolDaysCount: 5 | 6;
    classSchedules: Record<string, string[]>;
    classDailyJP: Record<string, Record<string, number>>;
}

export interface RestoreApplyResult {
    success: boolean;
    summary: BackupSummary;
    restoredCalendarEvents: any[];
    restoredAcademicYearStart: number;
    restoredIsYearLocked: boolean;
    restoredSchoolDaysCount: 5 | 6;
    restoredClassSchedules: Record<string, string[]>;
    restoredClassDailyJP: Record<string, Record<string, number>>;
    warnings: string[];
}

const KNOWN_CLASSES = ['Kelas 1', 'Kelas 2', 'Kelas 3', 'Kelas 4', 'Kelas 5', 'Kelas 6'];

const safeJsonParse = <T = any>(raw: string | null): T | null => {
    if (!raw || typeof raw !== 'string') return null;
    try {
        return JSON.parse(raw) as T;
    } catch {
        return null;
    }
};

const formatBackupDateStamp = (date: Date = new Date()): string => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
};

const countRosterSlots = (roster: Record<string, any[]>): number => {
    if (!roster || typeof roster !== 'object') return 0;
    return Object.values(roster).reduce((acc, slots) => {
        return acc + (Array.isArray(slots) ? slots.length : 0);
    }, 0);
};

export const collectSelectiveBackupData = (liveState: CollectBackupLiveState): ProtaConfigBackupFile => {
    const studentsByClass: Record<string, any[]> = {};
    const rombelSettingsByClass: Record<string, { count?: number; labels?: string[] }> = {};
    const weeklyRosterByClass: Record<string, Record<string, any[]>> = {};

    const storageKeys: string[] = [];
    try {
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k) storageKeys.push(k);
        }
    } catch {
        // Fallback: probe standard class keys if localStorage enumeration is restricted
        KNOWN_CLASSES.forEach((cls) => {
            storageKeys.push(
                `prota_students_${cls}`,
                `prota_rombel_settings_${cls}_count`,
                `prota_rombel_settings_${cls}_labels`,
                `prota_weekly_roster_${cls}`
            );
        });
    }

    for (const key of storageKeys) {
        if (key.startsWith('prota_students_')) {
            const cls = key.slice('prota_students_'.length).trim();
            if (!cls) continue;
            const parsed = safeJsonParse<any[]>(localStorage.getItem(key));
            if (Array.isArray(parsed)) {
                studentsByClass[cls] = parsed;
            }
        } else if (key.startsWith('prota_rombel_settings_') && key.endsWith('_count')) {
            const cls = key.slice('prota_rombel_settings_'.length, -'_count'.length).trim();
            if (!cls) continue;
            const num = parseInt(localStorage.getItem(key) || '', 10);
            if (!isNaN(num) && num > 0) {
                rombelSettingsByClass[cls] = { ...(rombelSettingsByClass[cls] || {}), count: num };
            }
        } else if (key.startsWith('prota_rombel_settings_') && key.endsWith('_labels')) {
            const cls = key.slice('prota_rombel_settings_'.length, -'_labels'.length).trim();
            if (!cls) continue;
            const parsed = safeJsonParse<string[]>(localStorage.getItem(key));
            if (Array.isArray(parsed)) {
                rombelSettingsByClass[cls] = { ...(rombelSettingsByClass[cls] || {}), labels: parsed };
            }
        } else if (key.startsWith('prota_weekly_roster_')) {
            const cls = key.slice('prota_weekly_roster_'.length).trim();
            if (!cls) continue;
            const parsed = safeJsonParse<Record<string, any[]>>(localStorage.getItem(key));
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                weeklyRosterByClass[cls] = parsed;
            }
        }
    }

    const normalizedSchoolDays: 5 | 6 = liveState.schoolDaysCount === 5 ? 5 : 6;
    const calendarEvents = Array.isArray(liveState.calendarEvents) ? liveState.calendarEvents : [];
    const academicYearStart =
        typeof liveState.academicYearStart === 'number' && !isNaN(liveState.academicYearStart)
            ? liveState.academicYearStart
            : 2026;
    const classSchedules =
        liveState.classSchedules && typeof liveState.classSchedules === 'object' ? liveState.classSchedules : {};
    const classDailyJP =
        liveState.classDailyJP && typeof liveState.classDailyJP === 'object' ? liveState.classDailyJP : {};

    const totalSiswa = Object.values(studentsByClass).reduce(
        (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
        0
    );
    const totalSlotJadwal = Object.values(weeklyRosterByClass).reduce(
        (sum, roster) => sum + countRosterSlots(roster),
        0
    );

    const summary: BackupSummary = {
        totalKelasSiswa: Object.keys(studentsByClass).length,
        totalSiswa,
        totalAgendaKalender: calendarEvents.length,
        academicYearStart,
        schoolDaysCount: normalizedSchoolDays,
        totalKelasJadwal: Object.keys(weeklyRosterByClass).length,
        totalSlotJadwal,
    };

    return {
        format: 'perangkat-ajar-sd-backup',
        version: 2,
        exportedAt: new Date().toISOString(),
        scope: ['data_siswa', 'kalender_akademik', 'jadwal_mengajar'],
        summary,
        dataSiswa: {
            studentsByClass,
            rombelSettingsByClass,
        },
        kalenderAkademik: {
            calendarEvents,
            academicYearStart,
            isYearLocked: Boolean(liveState.isYearLocked),
            schoolDaysCount: normalizedSchoolDays,
        },
        jadwalMengajar: {
            weeklyRosterByClass,
            classSchedules,
            classDailyJP,
            schoolDaysCount: normalizedSchoolDays,
        },
    };
};

export const getBackupFileName = (date: Date = new Date()): string => {
    return `backup-siswa-kalender-jadwal-${formatBackupDateStamp(date)}.json`;
};

export const serializeBackupJson = (backup: ProtaConfigBackupFile): string => {
    return JSON.stringify(backup, null, 2);
};

export const createBackupBlobAndFile = (
    backup: ProtaConfigBackupFile
): { jsonText: string; blob: Blob; fileName: string; file: File | null } => {
    const jsonText = serializeBackupJson(backup);
    const fileName = getBackupFileName();
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    let file: File | null = null;
    try {
        if (typeof File !== 'undefined') {
            file = new File([blob], fileName, { type: 'application/json' });
        }
    } catch {
        file = null;
    }
    return { jsonText, blob, fileName, file };
};

export const isLikelyIosDevice = (): boolean => {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    const isAppleMobile = /iPhone|iPad|iPod/i.test(ua);
    const isIpadOs = navigator.platform === 'MacIntel' && (navigator as any).maxTouchPoints > 1;
    return isAppleMobile || isIpadOs;
};

export const canUseNativeFileShare = (backup: ProtaConfigBackupFile): boolean => {
    try {
        if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false;
        const { file } = createBackupBlobAndFile(backup);
        if (!file) return false;
        if (typeof navigator.canShare === 'function') {
            return navigator.canShare({ files: [file] });
        }
        return false;
    } catch {
        return false;
    }
};

export const shareBackupFileCrossPlatform = async (backup: ProtaConfigBackupFile): Promise<boolean> => {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
        return false;
    }
    const { file, fileName, jsonText } = createBackupBlobAndFile(backup);
    if (file && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
        await navigator.share({
            title: 'Backup Data Siswa, Kalender & Jadwal',
            text: `File cadangan (${fileName})`,
            files: [file],
        });
        return true;
    }
    await navigator.share({
        title: 'Backup Data Siswa, Kalender & Jadwal',
        text: jsonText,
    });
    return true;
};

export const downloadBackupFileCrossPlatform = (backup: ProtaConfigBackupFile): { fileName: string; method: 'blob' | 'data-uri' } => {
    const { jsonText, blob, fileName } = createBackupBlobAndFile(backup);

    try {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.rel = 'noopener noreferrer';
        a.style.position = 'fixed';
        a.style.left = '-9999px';
        a.style.top = '-9999px';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
            try {
                if (a.parentNode) a.parentNode.removeChild(a);
            } catch {}
        }, 1000);
        // Delay revoking URL (critical for iOS Safari / Android WebView so download completes)
        setTimeout(() => {
            try {
                URL.revokeObjectURL(url);
            } catch {}
        }, 30000);
        return { fileName, method: 'blob' };
    } catch {
        const dataUri = 'data:application/json;charset=utf-8,' + encodeURIComponent(jsonText);
        const a = document.createElement('a');
        a.href = dataUri;
        a.download = fileName;
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
            try {
                if (a.parentNode) a.parentNode.removeChild(a);
            } catch {}
        }, 1000);
        return { fileName, method: 'data-uri' };
    }
};

export const readBackupFileAsText = async (file: File): Promise<string> => {
    if (typeof file.text === 'function') {
        try {
            const text = await file.text();
            if (typeof text === 'string') return text;
        } catch {
            // Fall through to FileReader fallback for older mobile browsers
        }
    }
    return new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Gagal membaca file dari perangkat.'));
        reader.readAsText(file, 'UTF-8');
    });
};

export const parseAndValidateSelectiveBackup = (rawText: string): ProtaConfigBackupFile => {
    if (!rawText || typeof rawText !== 'string') {
        throw new Error('Isi file backup kosong.');
    }

    // Strip UTF-8 BOM and stray whitespace commonly added by mobile file editors / messaging apps
    const cleanedText = rawText.replace(/^\uFEFF/, '').trim();
    if (!cleanedText) {
        throw new Error('File backup tidak berisi data.');
    }

    let parsed: any;
    try {
        parsed = JSON.parse(cleanedText);
    } catch {
        throw new Error('Format file bukan JSON yang valid. Pastikan Anda memilih file backup (.json) yang benar.');
    }

    if (Array.isArray(parsed)) {
        throw new Error(
            'File ini adalah format backup riwayat lama. Silakan buat file backup baru melalui tombol "Backup Data" yang memuat Data Siswa, Kalender Akademik, dan Jadwal Mengajar.'
        );
    }

    if (!parsed || typeof parsed !== 'object') {
        throw new Error('Struktur file backup tidak dikenali.');
    }

    const hasStudentSection = parsed.dataSiswa && typeof parsed.dataSiswa === 'object';
    const hasCalendarSection = parsed.kalenderAkademik && typeof parsed.kalenderAkademik === 'object';
    const hasScheduleSection = parsed.jadwalMengajar && typeof parsed.jadwalMengajar === 'object';

    if (!hasStudentSection && !hasCalendarSection && !hasScheduleSection) {
        throw new Error(
            'File tidak mengandung data konfigurasi (Data Siswa, Kalender Akademik, atau Jadwal Mengajar).'
        );
    }

    const rawStudentsByClass = hasStudentSection && parsed.dataSiswa.studentsByClass && typeof parsed.dataSiswa.studentsByClass === 'object'
        ? parsed.dataSiswa.studentsByClass
        : {};
    const studentsByClass: Record<string, any[]> = {};
    for (const [cls, list] of Object.entries(rawStudentsByClass)) {
        if (cls.trim() && Array.isArray(list)) {
            studentsByClass[cls.trim()] = list;
        }
    }

    const rawRombelByClass = hasStudentSection && parsed.dataSiswa.rombelSettingsByClass && typeof parsed.dataSiswa.rombelSettingsByClass === 'object'
        ? parsed.dataSiswa.rombelSettingsByClass
        : {};
    const rombelSettingsByClass: Record<string, { count?: number; labels?: string[] }> = {};
    for (const [cls, cfg] of Object.entries(rawRombelByClass)) {
        if (!cls.trim() || !cfg || typeof cfg !== 'object') continue;
        const c = cfg as any;
        const cleanCfg: { count?: number; labels?: string[] } = {};
        if (typeof c.count === 'number' && c.count > 0) cleanCfg.count = c.count;
        if (Array.isArray(c.labels)) cleanCfg.labels = c.labels.map((l: any) => String(l));
        rombelSettingsByClass[cls.trim()] = cleanCfg;
    }

    const rawCal = hasCalendarSection ? parsed.kalenderAkademik : {};
    const calendarEvents = Array.isArray(rawCal.calendarEvents)
        ? rawCal.calendarEvents.filter((ev: any) => ev && typeof ev === 'object' && ev.start && ev.end)
        : [];
    const academicYearStart =
        typeof rawCal.academicYearStart === 'number' && rawCal.academicYearStart >= 2020 && rawCal.academicYearStart <= 2100
            ? rawCal.academicYearStart
            : 2026;
    const isYearLocked = Boolean(rawCal.isYearLocked);

    const rawSched = hasScheduleSection ? parsed.jadwalMengajar : {};
    const rawSchoolDays = rawSched.schoolDaysCount ?? rawCal.schoolDaysCount;
    const schoolDaysCount: 5 | 6 = rawSchoolDays === 5 ? 5 : 6;

    const weeklyRosterByClass: Record<string, Record<string, any[]>> = {};
    if (rawSched.weeklyRosterByClass && typeof rawSched.weeklyRosterByClass === 'object') {
        for (const [cls, roster] of Object.entries(rawSched.weeklyRosterByClass)) {
            if (cls.trim() && roster && typeof roster === 'object' && !Array.isArray(roster)) {
                weeklyRosterByClass[cls.trim()] = roster as Record<string, any[]>;
            }
        }
    }

    const classSchedules: Record<string, string[]> = {};
    if (rawSched.classSchedules && typeof rawSched.classSchedules === 'object') {
        for (const [cls, days] of Object.entries(rawSched.classSchedules)) {
            if (cls.trim() && Array.isArray(days)) {
                classSchedules[cls.trim()] = days.map((d: any) => String(d));
            }
        }
    }

    const classDailyJP: Record<string, Record<string, number>> = {};
    if (rawSched.classDailyJP && typeof rawSched.classDailyJP === 'object') {
        for (const [cls, dayMap] of Object.entries(rawSched.classDailyJP)) {
            if (cls.trim() && dayMap && typeof dayMap === 'object') {
                const cleanDayMap: Record<string, number> = {};
                for (const [day, jp] of Object.entries(dayMap as Record<string, any>)) {
                    const n = Number(jp);
                    if (!isNaN(n) && n >= 0) cleanDayMap[day] = n;
                }
                classDailyJP[cls.trim()] = cleanDayMap;
            }
        }
    }

    const totalSiswa = Object.values(studentsByClass).reduce((sum, arr) => sum + arr.length, 0);
    const totalSlotJadwal = Object.values(weeklyRosterByClass).reduce(
        (sum, roster) => sum + countRosterSlots(roster),
        0
    );

    return {
        format: 'perangkat-ajar-sd-backup',
        version: 2,
        exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
        scope: ['data_siswa', 'kalender_akademik', 'jadwal_mengajar'],
        summary: {
            totalKelasSiswa: Object.keys(studentsByClass).length,
            totalSiswa,
            totalAgendaKalender: calendarEvents.length,
            academicYearStart,
            schoolDaysCount,
            totalKelasJadwal: Object.keys(weeklyRosterByClass).length,
            totalSlotJadwal,
        },
        dataSiswa: {
            studentsByClass,
            rombelSettingsByClass,
        },
        kalenderAkademik: {
            calendarEvents,
            academicYearStart,
            isYearLocked,
            schoolDaysCount,
        },
        jadwalMengajar: {
            weeklyRosterByClass,
            classSchedules,
            classDailyJP,
            schoolDaysCount,
        },
    };
};

export const applySelectiveBackupToStorage = (backup: ProtaConfigBackupFile): RestoreApplyResult => {
    const warnings: string[] = [];

    const existingKeys: string[] = [];
    try {
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k) existingKeys.push(k);
        }
    } catch {}

    // 1. Restore Data Siswa (clear old student & rombel keys first only when backup has student/rombel entries)
    const studentClasses = Object.keys(backup.dataSiswa.studentsByClass);
    const rombelClasses = Object.keys(backup.dataSiswa.rombelSettingsByClass);
    if (studentClasses.length > 0 || rombelClasses.length > 0) {
        existingKeys.forEach((k) => {
            if (k.startsWith('prota_students_') || k.startsWith('prota_rombel_settings_')) {
                try {
                    localStorage.removeItem(k);
                } catch {}
            }
        });
    }

    for (const [cls, list] of Object.entries(backup.dataSiswa.studentsByClass)) {
        const key = `prota_students_${cls}`;
        try {
            localStorage.setItem(key, JSON.stringify(list));
        } catch {
            // Mobile Safari / tight localStorage fallback: strip embedded base64 photos if storage quota is exceeded
            try {
                const compactList = list.map((item: any) =>
                    item && typeof item === 'object' ? { ...item, photo: '' } : item
                );
                localStorage.setItem(key, JSON.stringify(compactList));
                warnings.push(
                    `Foto siswa pada ${cls} dilewati karena batas penyimpanan browser perangkat penuh, namun seluruh data teks siswa berhasil dipulihkan.`
                );
            } catch {
                warnings.push(`Gagal menyimpan data siswa ${cls} karena ruang penyimpanan browser penuh.`);
            }
        }
    }

    for (const [cls, cfg] of Object.entries(backup.dataSiswa.rombelSettingsByClass)) {
        try {
            if (typeof cfg.count === 'number' && cfg.count > 0) {
                localStorage.setItem(`prota_rombel_settings_${cls}_count`, String(cfg.count));
            }
            if (Array.isArray(cfg.labels)) {
                localStorage.setItem(`prota_rombel_settings_${cls}_labels`, JSON.stringify(cfg.labels));
            }
        } catch {}
    }

    // 2. Restore Kalender Akademik
    const cal = backup.kalenderAkademik;
    try {
        localStorage.setItem('prota_calendar_events', JSON.stringify(cal.calendarEvents));
        localStorage.setItem('prota_academic_year_start', String(cal.academicYearStart));
        localStorage.setItem('prota_academic_year', `${cal.academicYearStart}/${cal.academicYearStart + 1}`);
        if (cal.isYearLocked) {
            localStorage.setItem('prota_academic_year_locked', 'true');
        } else {
            localStorage.removeItem('prota_academic_year_locked');
        }
    } catch {
        warnings.push('Gagal menyimpan sebagian data kalender akademik ke penyimpanan lokal.');
    }

    // 3. Restore Jadwal Mengajar
    const sched = backup.jadwalMengajar;
    const resolvedSchoolDays: 5 | 6 = sched.schoolDaysCount === 5 ? 5 : 6;
    const rosterClasses = Object.keys(sched.weeklyRosterByClass);
    if (rosterClasses.length > 0) {
        existingKeys.forEach((k) => {
            if (k.startsWith('prota_weekly_roster_')) {
                try {
                    localStorage.removeItem(k);
                } catch {}
            }
        });
    }

    for (const [cls, roster] of Object.entries(sched.weeklyRosterByClass)) {
        try {
            localStorage.setItem(`prota_weekly_roster_${cls}`, JSON.stringify(roster));
        } catch {
            warnings.push(`Gagal menyimpan jadwal mengajar ${cls} ke penyimpanan lokal.`);
        }
    }

    try {
        localStorage.setItem('prota_class_schedules', JSON.stringify(sched.classSchedules));
        localStorage.setItem('prota_class_daily_jp', JSON.stringify(sched.classDailyJP));
        localStorage.setItem('prota_school_days_count', String(resolvedSchoolDays));
    } catch {
        warnings.push('Gagal menyimpan pengaturan hari efektif / JP jadwal.');
    }

    return {
        success: true,
        summary: backup.summary,
        restoredCalendarEvents: cal.calendarEvents,
        restoredAcademicYearStart: cal.academicYearStart,
        restoredIsYearLocked: cal.isYearLocked,
        restoredSchoolDaysCount: resolvedSchoolDays,
        restoredClassSchedules: sched.classSchedules,
        restoredClassDailyJP: sched.classDailyJP,
        warnings,
    };
};
