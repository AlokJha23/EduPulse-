// Zero-API Deterministic School Health Score & Inactive Alert Radar Engine

export interface SchoolHealthRadarEntry {
  academy_id: string;
  academy_name: string;
  academy_code: string;
  academy_logo: string;
  owner_name: string;
  owner_email: string;
  owner_phone: string;
  is_active: boolean;
  health_score: number;
  health_status: 'healthy' | 'watch' | 'critical';
  attendance_freshness: {
    last_marked_date: string | null;
    days_since_last: number | null;
    total_records: number;
    overall_pct: number;
    is_inactive_7d: boolean;
  };
  test_participation: {
    tests_count: number;
    published_tests_count: number;
    total_results: number;
    participating_students: number;
    participation_pct: number;
    avg_score_pct: number;
  };
  academics: {
    active_students: number;
    avg_marks_pct: number;
    declining_students_count: number;
    open_doubts: number;
    resolved_doubts: number;
    materials_count: number;
    assignments_count: number;
  };
  alerts: string[];
}

export interface DecliningStudentAlert {
  student_id: string;
  student_code: string;
  student_name: string;
  class_name: string;
  section: string;
  academy_id: string;
  academy_name: string;
  source_label: string;
  latest_pct: number;
  previous_pct: number;
  drop_points: number;
  trend_scores: number[];
}

export interface PlatformHealthRadarReport {
  generated_at: string;
  summary: {
    total_schools: number;
    healthy_schools: number;
    watch_schools: number;
    critical_schools: number;
    avg_health_score: number;
    inactive_7d_count: number;
    declining_students_count: number;
    top_participation_school: {
      academy_id: string;
      academy_name: string;
      participation_pct: number;
      health_score: number;
    } | null;
  };
  schools: SchoolHealthRadarEntry[];
  inactive_attendance_alerts: SchoolHealthRadarEntry[];
  declining_marks_alerts: DecliningStudentAlert[];
}

function parseTimestamp(val?: string | null): number | null {
  if (!val) return null;
  const t = new Date(val).getTime();
  return Number.isFinite(t) && t > 0 ? t : null;
}

export function computePlatformHealthRadar(db: Record<string, any>, nowMs = Date.now()): PlatformHealthRadarReport {
  const teachers: any[] = Array.isArray(db?.teachers) ? db.teachers : [];
  const students: any[] = Array.isArray(db?.students) ? db.students : [];
  const attendance: any[] = Array.isArray(db?.attendance) ? db.attendance : [];
  const tests: any[] = Array.isArray(db?.tests) ? db.tests : [];
  const testResults: any[] = Array.isArray(db?.test_results) ? db.test_results : [];
  const marks: any[] = Array.isArray(db?.marks) ? db.marks : [];
  const doubts: any[] = Array.isArray(db?.doubts) ? db.doubts : [];
  const materials: any[] = Array.isArray(db?.materials) ? db.materials : [];
  const assignments: any[] = Array.isArray(db?.assignments) ? db.assignments : [];
  const users: any[] = Array.isArray(db?.users) ? db.users : [];
  const suspendedSet = new Set<string>(Array.isArray(db?.suspended_academies) ? db.suspended_academies : []);

  const schoolGroups = new Map<
    string,
    {
      academy_id: string;
      academy_name: string;
      academy_code: string;
      academy_logo: string;
      owner_name: string;
      owner_email: string;
      owner_phone: string;
      is_active: boolean;
      created_at: string;
      teacher_ids: Set<string>;
    }
  >();

  for (const t of teachers) {
    const aid = t.academy_id || t.id;
    const uRec = users.find((u) => u.id === t.user_id);
    let grp = schoolGroups.get(aid);
    if (!grp) {
      grp = {
        academy_id: aid,
        academy_name: t.academy_name || t.institution || 'Unnamed School',
        academy_code: t.academy_code || '',
        academy_logo: t.academy_logo || '',
        owner_name: t.name || 'Educator',
        owner_email: t.email || '',
        owner_phone: t.phone || '',
        is_active: !suspendedSet.has(aid),
        created_at: t.joined_at || uRec?.created_at || '',
        teacher_ids: new Set<string>([aid]),
      };
      schoolGroups.set(aid, grp);
    }
    if (t.id === aid || t.role_in_academy === 'HEAD_TEACHER' || t.is_owner) {
      grp.academy_name = t.academy_name || t.institution || grp.academy_name;
      grp.academy_code = t.academy_code || grp.academy_code;
      grp.academy_logo = t.academy_logo || grp.academy_logo;
      grp.owner_name = t.name || grp.owner_name;
      grp.owner_email = t.email || grp.owner_email;
      grp.owner_phone = t.phone || grp.owner_phone;
    }
    grp.teacher_ids.add(t.id);
  }

  const decliningAlerts: DecliningStudentAlert[] = [];
  const schoolEntries: SchoolHealthRadarEntry[] = [];

  for (const grp of schoolGroups.values()) {
    const tIds = grp.teacher_ids;
    const schoolStudents = students.filter((s) => tIds.has(s.teacher_id));
    const activeStudents = schoolStudents.filter((s) => s.is_active !== false);

    const studentIdSet = new Set<string>();
    schoolStudents.forEach((s) => {
      studentIdSet.add(s.id);
      if (s.user_id) studentIdSet.add(s.user_id);
    });

    // 1. Attendance Freshness (Last 7 Days Check)
    const schoolAtt = attendance.filter((a) => tIds.has(a.teacher_id) || studentIdSet.has(a.student_id));
    let lastAttMs: number | null = null;
    let lastAttDate: string | null = null;
    for (const rec of schoolAtt) {
      const ts = parseTimestamp(rec.date || rec.created_at);
      if (ts !== null && (lastAttMs === null || ts > lastAttMs)) {
        lastAttMs = ts;
        lastAttDate = String(rec.date || rec.created_at).split('T')[0];
      }
    }
    const daysSinceLast = lastAttMs !== null ? Math.max(0, Math.floor((nowMs - lastAttMs) / 86_400_000)) : null;
    const isInactive7d = daysSinceLast === null ? true : daysSinceLast >= 7;
    const presentAtt = schoolAtt.filter((a) => a.status === 'present').length;
    const overallAttPct = schoolAtt.length > 0 ? Math.round((presentAtt / schoolAtt.length) * 100) : 0;

    // 2. Test Participation
    const schoolTests = tests.filter((tst) => tIds.has(tst.teacher_id));
    const publishedTests = schoolTests.filter((tst) => tst.is_published !== false);
    const schoolTestIds = new Set(schoolTests.map((tst) => tst.id));
    const schoolResults = testResults.filter((tr) => schoolTestIds.has(tr.test_id) || tIds.has(tr.teacher_id));
    const participatingStudents = new Set(schoolResults.map((tr) => tr.student_id).filter(Boolean)).size;

    const denom = Math.max(1, activeStudents.length * Math.max(1, publishedTests.length));
    const participationPct =
      activeStudents.length > 0 && publishedTests.length > 0
        ? Math.min(100, Math.round((schoolResults.length / denom) * 100))
        : schoolResults.length > 0
        ? 100
        : 0;
    const avgTestPct =
      schoolResults.length > 0
        ? Math.round(schoolResults.reduce((sum, r) => sum + (Number(r.percentage) || 0), 0) / schoolResults.length)
        : 0;

    // 3. Academic Marks & Declining Student Detection
    const schoolMarks = marks.filter((mk) => tIds.has(mk.teacher_id) || studentIdSet.has(mk.student_id));
    const avgMarksPct =
      schoolMarks.length > 0
        ? Math.round(schoolMarks.reduce((sum, mk) => sum + (Number(mk.percentage) || 0), 0) / schoolMarks.length)
        : avgTestPct;

    let schoolDecliningCount = 0;
    for (const st of activeStudents) {
      const stMarks = schoolMarks
        .filter((m) => m.student_id === st.id || (st.user_id && m.student_id === st.user_id))
        .map((m) => ({
          pct: Number(m.percentage) || 0,
          ts: parseTimestamp(m.exam_date || m.created_at) || 0,
          label: `${m.subject || 'Exam'}`,
        }))
        .sort((a, b) => a.ts - b.ts);

      const stCbt = schoolResults
        .filter((r) => r.student_id === st.id || (st.user_id && r.student_id === st.user_id))
        .map((r) => ({
          pct: Number(r.percentage) || 0,
          ts: parseTimestamp(r.completed_at || r.attempted_at) || 0,
          label: r.test_title || 'CBT Test',
        }))
        .sort((a, b) => a.ts - b.ts);

      // Prefer exam marks series if >= 2, else CBT series
      const series = stMarks.length >= 2 ? stMarks : stCbt.length >= 2 ? stCbt : [];
      if (series.length >= 2) {
        const recent = series.slice(-4);
        const scores = recent.map((s) => Math.round(s.pct));
        const prev = scores[scores.length - 2];
        const latest = scores[scores.length - 1];
        const first = scores[0];
        const drop = prev - latest;
        const consecutiveDrop = scores.length >= 3 && scores[scores.length - 3] > prev && prev > latest;

        if (consecutiveDrop || drop >= 8 || (first - latest >= 12 && latest < 65)) {
          schoolDecliningCount += 1;
          decliningAlerts.push({
            student_id: st.id,
            student_code: st.student_id || '',
            student_name: st.name || 'Student',
            class_name: st.class_name || '',
            section: st.section || '',
            academy_id: grp.academy_id,
            academy_name: grp.academy_name,
            source_label: stMarks.length >= 2 ? 'Exam Marks' : 'CBT Tests',
            latest_pct: latest,
            previous_pct: prev,
            drop_points: Math.max(drop, first - latest),
            trend_scores: scores,
          });
        }
      }
    }

    // 4. Doubts & Content Engagement
    const schoolDoubts = doubts.filter((d) => studentIdSet.has(d.student_id));
    const resolvedDoubts = schoolDoubts.filter((d) => d.status === 'resolved').length;
    const openDoubts = schoolDoubts.length - resolvedDoubts;
    const schoolMaterials = materials.filter((m) => tIds.has(m.teacher_id)).length;
    const schoolAssignments = assignments.filter((a) => tIds.has(a.teacher_id)).length;

    // Composite Health Score (0..100)
    const freshnessScore =
      daysSinceLast === null ? 0 : daysSinceLast <= 2 ? 30 : daysSinceLast < 7 ? 18 : 0;
    const testScore = Math.round((participationPct / 100) * 30);
    const academicBasis = schoolAtt.length > 0 ? overallAttPct * 0.5 + (avgMarksPct || 60) * 0.5 : avgMarksPct;
    const academicScore = Math.round((Math.min(100, academicBasis) / 100) * 25);
    const doubtRatio = schoolDoubts.length > 0 ? resolvedDoubts / schoolDoubts.length : 1;
    const contentBonus = schoolMaterials + schoolAssignments > 0 ? 5 : 0;
    const engagementScore = Math.round(doubtRatio * 10) + contentBonus;

    let healthScore = Math.max(0, Math.min(100, freshnessScore + testScore + academicScore + engagementScore));
    if (!grp.is_active) {
      healthScore = Math.min(healthScore, 35);
    }

    const alerts: string[] = [];
    if (isInactive7d) {
      alerts.push(
        daysSinceLast === null
          ? 'No attendance ever recorded'
          : `Attendance inactive for ${daysSinceLast} days`
      );
    }
    if (schoolDecliningCount > 0) {
      alerts.push(`${schoolDecliningCount} student(s) with declining marks`);
    }
    if (publishedTests.length > 0 && participationPct < 40) {
      alerts.push(`Low test participation (${participationPct}%)`);
    }
    if (openDoubts >= 5) {
      alerts.push(`${openDoubts} unresolved student doubts`);
    }

    const healthStatus: 'healthy' | 'watch' | 'critical' =
      healthScore >= 70 && !isInactive7d ? 'healthy' : healthScore >= 40 ? 'watch' : 'critical';

    schoolEntries.push({
      academy_id: grp.academy_id,
      academy_name: grp.academy_name,
      academy_code: grp.academy_code,
      academy_logo: grp.academy_logo,
      owner_name: grp.owner_name,
      owner_email: grp.owner_email,
      owner_phone: grp.owner_phone,
      is_active: grp.is_active,
      health_score: healthScore,
      health_status: healthStatus,
      attendance_freshness: {
        last_marked_date: lastAttDate,
        days_since_last: daysSinceLast,
        total_records: schoolAtt.length,
        overall_pct: overallAttPct,
        is_inactive_7d: isInactive7d,
      },
      test_participation: {
        tests_count: schoolTests.length,
        published_tests_count: publishedTests.length,
        total_results: schoolResults.length,
        participating_students: participatingStudents,
        participation_pct: participationPct,
        avg_score_pct: avgTestPct,
      },
      academics: {
        active_students: activeStudents.length,
        avg_marks_pct: avgMarksPct,
        declining_students_count: schoolDecliningCount,
        open_doubts: openDoubts,
        resolved_doubts: resolvedDoubts,
        materials_count: schoolMaterials,
        assignments_count: schoolAssignments,
      },
      alerts,
    });
  }

  // Sort Health Leaderboard descending by health_score, then test participation
  schoolEntries.sort(
    (a, b) =>
      b.health_score - a.health_score ||
      b.test_participation.participation_pct - a.test_participation.participation_pct
  );

  decliningAlerts.sort((a, b) => b.drop_points - a.drop_points);

  const inactiveSchools = schoolEntries.filter((s) => s.attendance_freshness.is_inactive_7d);
  const topTestSchool =
    [...schoolEntries].sort(
      (a, b) =>
        b.test_participation.participation_pct - a.test_participation.participation_pct ||
        b.test_participation.total_results - a.test_participation.total_results
    )[0] || null;

  const avgHealth =
    schoolEntries.length > 0
      ? Math.round(schoolEntries.reduce((sum, s) => sum + s.health_score, 0) / schoolEntries.length)
      : 0;

  return {
    generated_at: new Date(nowMs).toISOString(),
    summary: {
      total_schools: schoolEntries.length,
      healthy_schools: schoolEntries.filter((s) => s.health_status === 'healthy').length,
      watch_schools: schoolEntries.filter((s) => s.health_status === 'watch').length,
      critical_schools: schoolEntries.filter((s) => s.health_status === 'critical').length,
      avg_health_score: avgHealth,
      inactive_7d_count: inactiveSchools.length,
      declining_students_count: decliningAlerts.length,
      top_participation_school: topTestSchool
        ? {
            academy_id: topTestSchool.academy_id,
            academy_name: topTestSchool.academy_name,
            participation_pct: topTestSchool.test_participation.participation_pct,
            health_score: topTestSchool.health_score,
          }
        : null,
    },
    schools: schoolEntries,
    inactive_attendance_alerts: inactiveSchools,
    declining_marks_alerts: decliningAlerts,
  };
}
