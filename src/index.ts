import {
  buildAdminClearCookie,
  buildAdminSetCookie,
  createAdminSessionToken,
  hashAdminPassword,
  isRequestAdmin,
  verifyAdminPassword,
} from './auth';

const ACTIVE_LEARNING_METHODS = [
  'MIAP',
  'Project-Based Learning (PjBL)',
  'Problem-Based Learning (PBL)',
  'Workshop / ปฏิบัติการจริง',
  'Work-Integrated Learning (WIL)',
  'Simulation / สถานการณ์จำลอง',
  'Role Play / บทบาทสมมติ',
  'Collaborative Learning',
  'Inquiry-Based Learning',
  'Case Study / กรณีศึกษา',
  'Flipped Classroom',
  'Gamification',
];

function json(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...(extraHeaders || {}),
    },
  });
}

function computeQualityLevel(average: number): string {
  if (average >= 4.5) return 'ดีเยี่ยม';
  if (average >= 3.5) return 'ดีมาก';
  if (average >= 2.5) return 'ดี';
  if (average >= 1.5) return 'พอใช้';
  return 'ควรปรับปรุง';
}

function parseJsonArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function asInt(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) ? Math.trunc(num) : fallback;
}

function asTrimmed(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.trim() : fallback;
}

async function readJson<T = Record<string, unknown>>(request: Request): Promise<T> {
  return (await request.json().catch(() => ({}))) as T;
}

interface SupervisionPayload {
  term_id?: number | null;
  teacher_id: number;
  supervisor_id?: number | null;
  round_number?: number;
  supervision_date: string;
  course_code: string;
  course_name: string;
  class_level: string;
  lesson_topic: string;
  student_count?: number;
  active_methods?: string[];
  strengths?: string;
  improvements?: string;
  recommendations?: string;
  followup_plan?: string;
  followup_status?: string;
  followup_date?: string;
  followup_notes?: string;
  scores: Array<{ criteria_id: number; score: number; remark?: string }>;
}

function validateAndSummarizeScores(scores: SupervisionPayload['scores']) {
  if (!Array.isArray(scores) || scores.length === 0) {
    throw new Error('กรุณาประเมินคะแนนอย่างน้อย 1 ตัวชี้วัด');
  }
  const cleanScores: Array<{ criteria_id: number; score: number; remark: string }> = [];
  let total = 0;
  for (const item of scores) {
    const cid = asInt(item.criteria_id);
    const sc = asInt(item.score);
    if (cid <= 0 || sc < 1 || sc > 5) {
      throw new Error('คะแนนประเมินต้องอยู่ระหว่าง 1 ถึง 5');
    }
    total += sc;
    cleanScores.push({ criteria_id: cid, score: sc, remark: asTrimmed(item.remark) });
  }
  const maxScore = cleanScores.length * 5;
  const average = Math.round((total / cleanScores.length) * 100) / 100;
  return {
    cleanScores,
    totalScore: total,
    maxScore,
    averageScore: average,
    qualityLevel: computeQualityLevel(average),
  };
}

async function handleApi(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();
  const db = env.DB;

  // Health
  if (method === 'GET' && path === '/api/health') {
    const check = await db.prepare('SELECT 1 AS ok').first<{ ok: number }>();
    return json({ status: 'ok', database: check?.ok === 1 ? 'connected' : 'error' });
  }

  // Bootstrap
  if (method === 'GET' && path === '/api/bootstrap') {
    const [settingsRes, termsRes, collegesRes, deptsRes, teachersRes, supervisorsRes, domainsRes, itemsRes, isAdmin] =
      await Promise.all([
        db.prepare("SELECT key, value FROM app_settings WHERE key != 'admin_password_hash'").all<{ key: string; value: string }>(),
        db.prepare('SELECT * FROM academic_terms ORDER BY is_active DESC, academic_year DESC, semester DESC').all(),
        db.prepare('SELECT * FROM colleges ORDER BY name ASC').all(),
        db.prepare('SELECT * FROM departments ORDER BY code ASC, name ASC').all(),
        db
          .prepare(
            `SELECT t.*, d.name AS department_name, c.name AS college_name
             FROM teachers t
             LEFT JOIN departments d ON t.department_id = d.id
             LEFT JOIN colleges c ON t.college_id = c.id
             ORDER BY t.full_name ASC`
          )
          .all(),
        db.prepare('SELECT * FROM supervisors ORDER BY full_name ASC').all(),
        db.prepare('SELECT * FROM criteria_domains ORDER BY sort_order ASC, id ASC').all(),
        db
          .prepare(
            `SELECT ci.*, cd.title AS domain_title, cd.code AS domain_code
             FROM criteria_items ci
             JOIN criteria_domains cd ON ci.domain_id = cd.id
             ORDER BY cd.sort_order ASC, ci.sort_order ASC, ci.id ASC`
          )
          .all(),
        isRequestAdmin(request, db),
      ]);

    const settings: Record<string, string> = {};
    for (const row of settingsRes.results) settings[row.key] = row.value;

    return json({
      isAdmin,
      settings,
      terms: termsRes.results,
      colleges: collegesRes.results,
      departments: deptsRes.results,
      teachers: teachersRes.results,
      supervisors: supervisorsRes.results,
      domains: domainsRes.results,
      criteria: itemsRes.results,
      activeMethods: ACTIVE_LEARNING_METHODS,
    });
  }

  // Analytics
  if (method === 'GET' && path === '/api/analytics') {
    const termId = url.searchParams.get('term_id');
    const deptId = url.searchParams.get('department_id');
    const conditions: string[] = [];
    const params: (string | number)[] = [];
    if (termId) {
      conditions.push('s.term_id = ?');
      params.push(asInt(termId));
    }
    if (deptId) {
      conditions.push('s.department_id = ?');
      params.push(asInt(deptId));
    }
    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const [summaryRow, totalTeachersRow, domainStatsRes, deptStatsRes, recentRes, methodsRes] = await Promise.all([
      db
        .prepare(
          `SELECT
             COUNT(*) AS total_supervisions,
             ROUND(COALESCE(AVG(s.average_score), 0), 2) AS overall_average,
             COUNT(DISTINCT s.teacher_id) AS supervised_teachers,
             SUM(CASE WHEN s.followup_status = 'ผ่านเกณฑ์/เสร็จสิ้น' THEN 1 ELSE 0 END) AS completed_count,
             SUM(CASE WHEN s.followup_status = 'กำลังพัฒนา' THEN 1 ELSE 0 END) AS in_progress_count,
             SUM(CASE WHEN s.followup_status = 'รอติดตามผล' THEN 1 ELSE 0 END) AS pending_count
           FROM supervisions s ${whereClause}`
        )
        .bind(...params)
        .first<{
          total_supervisions: number;
          overall_average: number;
          supervised_teachers: number;
          completed_count: number;
          in_progress_count: number;
          pending_count: number;
        }>(),
      deptId
        ? db.prepare('SELECT COUNT(*) AS cnt FROM teachers WHERE is_active = 1 AND department_id = ?').bind(asInt(deptId)).first<{ cnt: number }>()
        : db.prepare('SELECT COUNT(*) AS cnt FROM teachers WHERE is_active = 1').first<{ cnt: number }>(),
      db
        .prepare(
          `SELECT
             cd.id, cd.code, cd.title,
             ROUND(COALESCE(AVG(ss.score), 0), 2) AS avg_score,
             COUNT(ss.id) AS score_count
           FROM criteria_domains cd
           LEFT JOIN criteria_items ci ON ci.domain_id = cd.id
           LEFT JOIN supervision_scores ss ON ss.criteria_id = ci.id
             AND ss.supervision_id IN (SELECT s.id FROM supervisions s ${whereClause})
           GROUP BY cd.id
           ORDER BY cd.sort_order ASC, cd.id ASC`
        )
        .bind(...params)
        .all(),
      db
        .prepare(
          `SELECT
             d.id, d.name,
             COUNT(s.id) AS supervision_count,
             ROUND(COALESCE(AVG(s.average_score), 0), 2) AS avg_score
           FROM departments d
           JOIN supervisions s ON s.department_id = d.id
           ${whereClause}
           GROUP BY d.id
           ORDER BY avg_score DESC, supervision_count DESC`
        )
        .bind(...params)
        .all(),
      db
        .prepare(
          `SELECT
             s.id, s.round_number, s.supervision_date, s.course_code, s.course_name,
             s.class_level, s.lesson_topic, s.average_score, s.total_score, s.max_score,
             s.quality_level, s.followup_status,
             t.prefix AS teacher_prefix, t.full_name AS teacher_name,
             d.name AS department_name,
             sup.prefix AS supervisor_prefix, sup.full_name AS supervisor_name
           FROM supervisions s
           JOIN teachers t ON s.teacher_id = t.id
           LEFT JOIN departments d ON s.department_id = d.id
           LEFT JOIN supervisors sup ON s.supervisor_id = sup.id
           ${whereClause}
           ORDER BY s.supervision_date DESC, s.id DESC
           LIMIT 8`
        )
        .bind(...params)
        .all(),
      db.prepare(`SELECT s.active_methods FROM supervisions s ${whereClause}`).bind(...params).all<{ active_methods: string }>(),
    ]);

    const methodFreq = new Map<string, number>();
    for (const row of methodsRes.results) {
      for (const m of parseJsonArray(row.active_methods)) {
        methodFreq.set(m, (methodFreq.get(m) ?? 0) + 1);
      }
    }
    const methodStats = Array.from(methodFreq.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
    const overallAvg = summaryRow?.overall_average ?? 0;

    return json({
      summary: {
        total_supervisions: summaryRow?.total_supervisions ?? 0,
        overall_average: overallAvg,
        overall_quality: summaryRow?.total_supervisions ? computeQualityLevel(overallAvg) : '-',
        supervised_teachers: summaryRow?.supervised_teachers ?? 0,
        total_teachers: totalTeachersRow?.cnt ?? 0,
        completed_count: summaryRow?.completed_count ?? 0,
        in_progress_count: summaryRow?.in_progress_count ?? 0,
        pending_count: summaryRow?.pending_count ?? 0,
      },
      domainStats: domainStatsRes.results,
      departmentStats: deptStatsRes.results,
      methodStats,
      recentSupervisions: recentRes.results,
    });
  }

  // Admin Auth
  if (method === 'POST' && path === '/api/admin/login') {
    const body = await readJson<{ password?: string }>(request);
    const valid = await verifyAdminPassword(db, typeof body.password === 'string' ? body.password : '');
    if (!valid) return json({ error: 'รหัสผ่านผู้ดูแลระบบไม่ถูกต้อง' }, 401);
    const token = await createAdminSessionToken(db);
    return json({ ok: true, isAdmin: true, token }, 200, { 'Set-Cookie': buildAdminSetCookie(request, token) });
  }

  if (method === 'POST' && path === '/api/admin/logout') {
    return json({ ok: true, isAdmin: false }, 200, { 'Set-Cookie': buildAdminClearCookie() });
  }

  if (method === 'GET' && path === '/api/admin/me') {
    return json({ isAdmin: await isRequestAdmin(request, db) });
  }

  // Supervisions list & create
  if (path === '/api/supervisions') {
    if (method === 'GET') {
      const termId = url.searchParams.get('term_id');
      const deptId = url.searchParams.get('department_id');
      const status = url.searchParams.get('status');
      const q = asTrimmed(url.searchParams.get('q'));
      const conditions: string[] = [];
      const params: (string | number)[] = [];
      if (termId) {
        conditions.push('s.term_id = ?');
        params.push(asInt(termId));
      }
      if (deptId) {
        conditions.push('s.department_id = ?');
        params.push(asInt(deptId));
      }
      if (status) {
        conditions.push('s.followup_status = ?');
        params.push(status);
      }
      if (q) {
        const like = `%${q}%`;
        conditions.push('(t.full_name LIKE ? OR s.course_code LIKE ? OR s.course_name LIKE ? OR s.lesson_topic LIKE ?)');
        params.push(like, like, like, like);
      }
      const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
      const res = await db
        .prepare(
          `SELECT
             s.*,
             at.name AS term_name,
             t.prefix AS teacher_prefix, t.full_name AS teacher_name, t.position AS teacher_position,
             d.name AS department_name,
             col.name AS college_name,
             sup.prefix AS supervisor_prefix, sup.full_name AS supervisor_name, sup.role_title AS supervisor_role
           FROM supervisions s
           JOIN teachers t ON s.teacher_id = t.id
           LEFT JOIN academic_terms at ON s.term_id = at.id
           LEFT JOIN departments d ON s.department_id = d.id
           LEFT JOIN colleges col ON s.college_id = col.id
           LEFT JOIN supervisors sup ON s.supervisor_id = sup.id
           ${whereClause}
           ORDER BY s.supervision_date DESC, s.id DESC`
        )
        .bind(...params)
        .all();

      return json({
        items: res.results.map((r) => ({ ...r, active_methods: parseJsonArray(r.active_methods as string) })),
      });
    }

    if (method === 'POST') {
      const body = await readJson<SupervisionPayload>(request);
      const teacherId = asInt(body.teacher_id);
      const courseCode = asTrimmed(body.course_code);
      const courseName = asTrimmed(body.course_name);
      const classLevel = asTrimmed(body.class_level);
      const lessonTopic = asTrimmed(body.lesson_topic);
      const supervisionDate = asTrimmed(body.supervision_date);
      if (!teacherId || !courseCode || !courseName || !classLevel || !lessonTopic || !supervisionDate) {
        return json({ error: 'กรุณากรอกข้อมูลการนิเทศที่จำเป็นให้ครบถ้วน' }, 400);
      }
      let scoreSummary;
      try {
        scoreSummary = validateAndSummarizeScores(body.scores);
      } catch (e) {
        return json({ error: (e as Error).message }, 400);
      }
      const teacher = await db
        .prepare('SELECT id, department_id, college_id FROM teachers WHERE id = ?')
        .bind(teacherId)
        .first<{ id: number; department_id: number | null; college_id: number | null }>();
      if (!teacher) return json({ error: 'ไม่พบข้อมูลครูผู้รับการนิเทศ' }, 400);

      const methods = Array.isArray(body.active_methods)
        ? body.active_methods.filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
        : [];
      const insertRes = await db
        .prepare(
          `INSERT INTO supervisions (
             term_id, teacher_id, supervisor_id, college_id, department_id,
             round_number, supervision_date, course_code, course_name, class_level,
             lesson_topic, student_count, active_methods,
             total_score, max_score, average_score, quality_level,
             strengths, improvements, recommendations, followup_plan,
             followup_status, followup_date, followup_notes
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          body.term_id ? asInt(body.term_id) : null,
          teacherId,
          body.supervisor_id ? asInt(body.supervisor_id) : null,
          teacher.college_id,
          teacher.department_id,
          Math.max(1, asInt(body.round_number, 1)),
          supervisionDate,
          courseCode,
          courseName,
          classLevel,
          lessonTopic,
          Math.max(1, asInt(body.student_count, 25)),
          JSON.stringify(methods),
          scoreSummary.totalScore,
          scoreSummary.maxScore,
          scoreSummary.averageScore,
          scoreSummary.qualityLevel,
          asTrimmed(body.strengths),
          asTrimmed(body.improvements),
          asTrimmed(body.recommendations),
          asTrimmed(body.followup_plan),
          asTrimmed(body.followup_status, 'รอติดตามผล'),
          asTrimmed(body.followup_date),
          asTrimmed(body.followup_notes)
        )
        .run();

      const supervisionId = Number(insertRes.meta.last_row_id);
      if (scoreSummary.cleanScores.length) {
        await db.batch(
          scoreSummary.cleanScores.map((s) =>
            db
              .prepare('INSERT INTO supervision_scores (supervision_id, criteria_id, score, remark) VALUES (?, ?, ?, ?)')
              .bind(supervisionId, s.criteria_id, s.score, s.remark)
          )
        );
      }
      return json({ id: supervisionId, average_score: scoreSummary.averageScore, quality_level: scoreSummary.qualityLevel }, 201);
    }
  }

  // Supervision by ID
  const supMatch = path.match(/^\/api\/supervisions\/(\d+)$/);
  if (supMatch) {
    const id = asInt(supMatch[1]);
    if (method === 'GET') {
      const [record, scoresRes] = await Promise.all([
        db
          .prepare(
            `SELECT
               s.*,
               at.name AS term_name,
               t.prefix AS teacher_prefix, t.full_name AS teacher_name, t.position AS teacher_position,
               d.name AS department_name,
               col.name AS college_name,
               sup.prefix AS supervisor_prefix, sup.full_name AS supervisor_name, sup.role_title AS supervisor_role
             FROM supervisions s
             JOIN teachers t ON s.teacher_id = t.id
             LEFT JOIN academic_terms at ON s.term_id = at.id
             LEFT JOIN departments d ON s.department_id = d.id
             LEFT JOIN colleges col ON s.college_id = col.id
             LEFT JOIN supervisors sup ON s.supervisor_id = sup.id
             WHERE s.id = ?`
          )
          .bind(id)
          .first(),
        db
          .prepare(
            `SELECT
               ss.criteria_id, ss.score, ss.remark,
               ci.code AS criteria_code, ci.title AS criteria_title, ci.domain_id,
               cd.code AS domain_code, cd.title AS domain_title
             FROM supervision_scores ss
             JOIN criteria_items ci ON ss.criteria_id = ci.id
             JOIN criteria_domains cd ON ci.domain_id = cd.id
             WHERE ss.supervision_id = ?
             ORDER BY cd.sort_order ASC, ci.sort_order ASC, ci.id ASC`
          )
          .bind(id)
          .all(),
      ]);
      if (!record) return json({ error: 'ไม่พบข้อมูลการนิเทศที่ระบุ' }, 404);
      return json({ ...record, active_methods: parseJsonArray(record.active_methods as string), scores: scoresRes.results });
    }

    if (!(await isRequestAdmin(request, db))) {
      return json({ error: 'ต้องเข้าสู่ระบบผู้ดูแลระบบ (Admin) ก่อนดำเนินการ' }, 401);
    }

    if (method === 'PUT') {
      const body = await readJson<SupervisionPayload>(request);
      const existing = await db.prepare('SELECT id FROM supervisions WHERE id = ?').bind(id).first();
      if (!existing) return json({ error: 'ไม่พบข้อมูลการนิเทศที่ต้องการแก้ไข' }, 404);

      const teacherId = asInt(body.teacher_id);
      const teacher = await db
        .prepare('SELECT id, department_id, college_id FROM teachers WHERE id = ?')
        .bind(teacherId)
        .first<{ id: number; department_id: number | null; college_id: number | null }>();
      if (!teacher) return json({ error: 'ไม่พบข้อมูลครูผู้รับการนิเทศ' }, 400);

      let scoreSummary;
      try {
        scoreSummary = validateAndSummarizeScores(body.scores);
      } catch (e) {
        return json({ error: (e as Error).message }, 400);
      }
      const methods = Array.isArray(body.active_methods)
        ? body.active_methods.filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
        : [];

      await db.batch([
        db
          .prepare(
            `UPDATE supervisions SET
               term_id = ?, teacher_id = ?, supervisor_id = ?, college_id = ?, department_id = ?,
               round_number = ?, supervision_date = ?, course_code = ?, course_name = ?,
               class_level = ?, lesson_topic = ?, student_count = ?, active_methods = ?,
               total_score = ?, max_score = ?, average_score = ?, quality_level = ?,
               strengths = ?, improvements = ?, recommendations = ?, followup_plan = ?,
               followup_status = ?, followup_date = ?, followup_notes = ?,
               updated_at = datetime('now')
             WHERE id = ?`
          )
          .bind(
            body.term_id ? asInt(body.term_id) : null,
            teacherId,
            body.supervisor_id ? asInt(body.supervisor_id) : null,
            teacher.college_id,
            teacher.department_id,
            Math.max(1, asInt(body.round_number, 1)),
            asTrimmed(body.supervision_date),
            asTrimmed(body.course_code),
            asTrimmed(body.course_name),
            asTrimmed(body.class_level),
            asTrimmed(body.lesson_topic),
            Math.max(1, asInt(body.student_count, 25)),
            JSON.stringify(methods),
            scoreSummary.totalScore,
            scoreSummary.maxScore,
            scoreSummary.averageScore,
            scoreSummary.qualityLevel,
            asTrimmed(body.strengths),
            asTrimmed(body.improvements),
            asTrimmed(body.recommendations),
            asTrimmed(body.followup_plan),
            asTrimmed(body.followup_status, 'รอติดตามผล'),
            asTrimmed(body.followup_date),
            asTrimmed(body.followup_notes),
            id
          ),
        db.prepare('DELETE FROM supervision_scores WHERE supervision_id = ?').bind(id),
        ...scoreSummary.cleanScores.map((s) =>
          db
            .prepare('INSERT INTO supervision_scores (supervision_id, criteria_id, score, remark) VALUES (?, ?, ?, ?)')
            .bind(id, s.criteria_id, s.score, s.remark)
        ),
      ]);
      return json({ ok: true, id, average_score: scoreSummary.averageScore, quality_level: scoreSummary.qualityLevel });
    }

    if (method === 'DELETE') {
      const res = await db.prepare('DELETE FROM supervisions WHERE id = ?').bind(id).run();
      if (!res.meta.changes) return json({ error: 'ไม่พบข้อมูลการนิเทศที่ต้องการลบ' }, 404);
      return json({ ok: true });
    }
  }

  // Protected Admin Master Data Routes
  if (path.startsWith('/api/admin/')) {
    if (!(await isRequestAdmin(request, db))) {
      return json({ error: 'ต้องเข้าสู่ระบบผู้ดูแลระบบ (Admin) ก่อนดำเนินการ' }, 401);
    }

    // Teachers
    if (path === '/api/admin/teachers' && method === 'POST') {
      const b = await readJson(request);
      const fullName = asTrimmed(b.full_name);
      if (!fullName) return json({ error: 'กรุณาระบุชื่อ-สกุลครู' }, 400);
      const res = await db
        .prepare('INSERT INTO teachers (employee_code, prefix, full_name, position, department_id, college_id, email, phone) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(asTrimmed(b.employee_code), asTrimmed(b.prefix, 'นาย'), fullName, asTrimmed(b.position, 'ครู'), b.department_id ? asInt(b.department_id) : null, b.college_id ? asInt(b.college_id) : null, asTrimmed(b.email), asTrimmed(b.phone))
        .run();
      return json({ id: Number(res.meta.last_row_id) }, 201);
    }
    const teacherM = path.match(/^\/api\/admin\/teachers\/(\d+)$/);
    if (teacherM) {
      const id = asInt(teacherM[1]);
      if (method === 'PUT') {
        const b = await readJson(request);
        const fullName = asTrimmed(b.full_name);
        if (!fullName) return json({ error: 'กรุณาระบุชื่อ-สกุลครู' }, 400);
        await db
          .prepare('UPDATE teachers SET employee_code = ?, prefix = ?, full_name = ?, position = ?, department_id = ?, college_id = ?, email = ?, phone = ?, is_active = ? WHERE id = ?')
          .bind(asTrimmed(b.employee_code), asTrimmed(b.prefix, 'นาย'), fullName, asTrimmed(b.position, 'ครู'), b.department_id ? asInt(b.department_id) : null, b.college_id ? asInt(b.college_id) : null, asTrimmed(b.email), asTrimmed(b.phone), b.is_active === false || b.is_active === 0 ? 0 : 1, id)
          .run();
        return json({ ok: true });
      }
      if (method === 'DELETE') {
        await db.prepare('DELETE FROM teachers WHERE id = ?').bind(id).run();
        return json({ ok: true });
      }
    }

    // Supervisors
    if (path === '/api/admin/supervisors' && method === 'POST') {
      const b = await readJson(request);
      const fullName = asTrimmed(b.full_name);
      if (!fullName) return json({ error: 'กรุณาระบุชื่อ-สกุลผู้นิเทศ' }, 400);
      const res = await db
        .prepare('INSERT INTO supervisors (prefix, full_name, role_title, affiliation, email, phone) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(asTrimmed(b.prefix, 'นาย'), fullName, asTrimmed(b.role_title, 'ศึกษานิเทศก์'), asTrimmed(b.affiliation), asTrimmed(b.email), asTrimmed(b.phone))
        .run();
      return json({ id: Number(res.meta.last_row_id) }, 201);
    }
    const supvM = path.match(/^\/api\/admin\/supervisors\/(\d+)$/);
    if (supvM) {
      const id = asInt(supvM[1]);
      if (method === 'PUT') {
        const b = await readJson(request);
        const fullName = asTrimmed(b.full_name);
        if (!fullName) return json({ error: 'กรุณาระบุชื่อ-สกุลผู้นิเทศ' }, 400);
        await db
          .prepare('UPDATE supervisors SET prefix = ?, full_name = ?, role_title = ?, affiliation = ?, email = ?, phone = ? WHERE id = ?')
          .bind(asTrimmed(b.prefix, 'นาย'), fullName, asTrimmed(b.role_title, 'ศึกษานิเทศก์'), asTrimmed(b.affiliation), asTrimmed(b.email), asTrimmed(b.phone), id)
          .run();
        return json({ ok: true });
      }
      if (method === 'DELETE') {
        await db.prepare('DELETE FROM supervisors WHERE id = ?').bind(id).run();
        return json({ ok: true });
      }
    }

    // Departments
    if (path === '/api/admin/departments' && method === 'POST') {
      const b = await readJson(request);
      const name = asTrimmed(b.name);
      if (!name) return json({ error: 'กรุณาระบุชื่อแผนกวิชา' }, 400);
      const res = await db
        .prepare('INSERT INTO departments (code, name, category) VALUES (?, ?, ?)')
        .bind(asTrimmed(b.code) || null, name, asTrimmed(b.category, 'อุตสาหกรรม'))
        .run();
      return json({ id: Number(res.meta.last_row_id) }, 201);
    }
    const deptM = path.match(/^\/api\/admin\/departments\/(\d+)$/);
    if (deptM) {
      const id = asInt(deptM[1]);
      if (method === 'PUT') {
        const b = await readJson(request);
        const name = asTrimmed(b.name);
        if (!name) return json({ error: 'กรุณาระบุชื่อแผนกวิชา' }, 400);
        await db.prepare('UPDATE departments SET code = ?, name = ?, category = ? WHERE id = ?').bind(asTrimmed(b.code) || null, name, asTrimmed(b.category, 'อุตสาหกรรม'), id).run();
        return json({ ok: true });
      }
      if (method === 'DELETE') {
        await db.prepare('DELETE FROM departments WHERE id = ?').bind(id).run();
        return json({ ok: true });
      }
    }

    // Colleges
    if (path === '/api/admin/colleges' && method === 'POST') {
      const b = await readJson(request);
      const name = asTrimmed(b.name);
      if (!name) return json({ error: 'กรุณาระบุชื่อสถานศึกษา' }, 400);
      const res = await db
        .prepare('INSERT INTO colleges (code, name, province) VALUES (?, ?, ?)')
        .bind(asTrimmed(b.code) || null, name, asTrimmed(b.province))
        .run();
      return json({ id: Number(res.meta.last_row_id) }, 201);
    }
    const colM = path.match(/^\/api\/admin\/colleges\/(\d+)$/);
    if (colM) {
      const id = asInt(colM[1]);
      if (method === 'PUT') {
        const b = await readJson(request);
        const name = asTrimmed(b.name);
        if (!name) return json({ error: 'กรุณาระบุชื่อสถานศึกษา' }, 400);
        await db.prepare('UPDATE colleges SET code = ?, name = ?, province = ? WHERE id = ?').bind(asTrimmed(b.code) || null, name, asTrimmed(b.province), id).run();
        return json({ ok: true });
      }
      if (method === 'DELETE') {
        await db.prepare('DELETE FROM colleges WHERE id = ?').bind(id).run();
        return json({ ok: true });
      }
    }

    // Domains
    if (path === '/api/admin/domains' && method === 'POST') {
      const b = await readJson(request);
      const code = asTrimmed(b.code);
      const title = asTrimmed(b.title);
      if (!code || !title) return json({ error: 'กรุณาระบุรหัสและชื่อด้านการนิเทศ' }, 400);
      const res = await db
        .prepare('INSERT INTO criteria_domains (code, title, description, sort_order) VALUES (?, ?, ?, ?)')
        .bind(code, title, asTrimmed(b.description), asInt(b.sort_order, 10))
        .run();
      return json({ id: Number(res.meta.last_row_id) }, 201);
    }
    const domM = path.match(/^\/api\/admin\/domains\/(\d+)$/);
    if (domM) {
      const id = asInt(domM[1]);
      if (method === 'PUT') {
        const b = await readJson(request);
        const code = asTrimmed(b.code);
        const title = asTrimmed(b.title);
        if (!code || !title) return json({ error: 'กรุณาระบุรหัสและชื่อด้านการนิเทศ' }, 400);
        await db.prepare('UPDATE criteria_domains SET code = ?, title = ?, description = ?, sort_order = ? WHERE id = ?').bind(code, title, asTrimmed(b.description), asInt(b.sort_order, 10), id).run();
        return json({ ok: true });
      }
      if (method === 'DELETE') {
        await db.prepare('DELETE FROM criteria_domains WHERE id = ?').bind(id).run();
        return json({ ok: true });
      }
    }

    // Criteria Items
    if (path === '/api/admin/criteria' && method === 'POST') {
      const b = await readJson(request);
      const domainId = asInt(b.domain_id);
      const code = asTrimmed(b.code);
      const title = asTrimmed(b.title);
      if (!domainId || !code || !title) return json({ error: 'กรุณาระบุหมวด รหัส และชื่อตัวชี้วัด' }, 400);
      const res = await db
        .prepare('INSERT INTO criteria_items (domain_id, code, title, description, sort_order, is_active) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(domainId, code, title, asTrimmed(b.description), asInt(b.sort_order, 99), b.is_active === false || b.is_active === 0 ? 0 : 1)
        .run();
      return json({ id: Number(res.meta.last_row_id) }, 201);
    }
    const critM = path.match(/^\/api\/admin\/criteria\/(\d+)$/);
    if (critM) {
      const id = asInt(critM[1]);
      if (method === 'PUT') {
        const b = await readJson(request);
        const domainId = asInt(b.domain_id);
        const code = asTrimmed(b.code);
        const title = asTrimmed(b.title);
        if (!domainId || !code || !title) return json({ error: 'กรุณาระบุหมวด รหัส และชื่อตัวชี้วัด' }, 400);
        await db
          .prepare('UPDATE criteria_items SET domain_id = ?, code = ?, title = ?, description = ?, sort_order = ?, is_active = ? WHERE id = ?')
          .bind(domainId, code, title, asTrimmed(b.description), asInt(b.sort_order, 99), b.is_active === false || b.is_active === 0 ? 0 : 1, id)
          .run();
        return json({ ok: true });
      }
      if (method === 'DELETE') {
        await db.prepare('DELETE FROM criteria_items WHERE id = ?').bind(id).run();
        return json({ ok: true });
      }
    }

    // Academic Terms
    if (path === '/api/admin/terms' && method === 'POST') {
      const b = await readJson(request);
      const name = asTrimmed(b.name);
      const year = asTrimmed(b.academic_year);
      const semester = asInt(b.semester, 1);
      const isActive = b.is_active === true || b.is_active === 1 ? 1 : 0;
      if (!name || !year) return json({ error: 'กรุณาระบุชื่อภาคเรียนและปีการศึกษา' }, 400);
      if (isActive === 1) await db.prepare('UPDATE academic_terms SET is_active = 0').run();
      const res = await db
        .prepare('INSERT INTO academic_terms (name, academic_year, semester, is_active) VALUES (?, ?, ?, ?)')
        .bind(name, year, semester, isActive)
        .run();
      return json({ id: Number(res.meta.last_row_id) }, 201);
    }
    const termM = path.match(/^\/api\/admin\/terms\/(\d+)$/);
    if (termM) {
      const id = asInt(termM[1]);
      if (method === 'PUT') {
        const b = await readJson(request);
        const isActive = b.is_active === true || b.is_active === 1 ? 1 : 0;
        if (isActive === 1) await db.prepare('UPDATE academic_terms SET is_active = 0').run();
        if (b.name && b.academic_year) {
          await db.prepare('UPDATE academic_terms SET name = ?, academic_year = ?, semester = ?, is_active = ? WHERE id = ?').bind(asTrimmed(b.name), asTrimmed(b.academic_year), asInt(b.semester, 1), isActive, id).run();
        } else {
          await db.prepare('UPDATE academic_terms SET is_active = ? WHERE id = ?').bind(isActive, id).run();
        }
        return json({ ok: true });
      }
      if (method === 'DELETE') {
        await db.prepare('DELETE FROM academic_terms WHERE id = ?').bind(id).run();
        return json({ ok: true });
      }
    }

    // System Settings & Password
    if (path === '/api/admin/settings' && method === 'PUT') {
      const b = await readJson<{ system_title?: string; org_name?: string; new_password?: string }>(request);
      const stmts: D1PreparedStatement[] = [];
      if (typeof b.system_title === 'string' && b.system_title.trim()) {
        stmts.push(
          db.prepare("INSERT INTO app_settings (key, value, updated_at) VALUES ('system_title', ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')").bind(b.system_title.trim())
        );
      }
      if (typeof b.org_name === 'string' && b.org_name.trim()) {
        stmts.push(
          db.prepare("INSERT INTO app_settings (key, value, updated_at) VALUES ('org_name', ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')").bind(b.org_name.trim())
        );
      }
      let passwordChanged = false;
      if (typeof b.new_password === 'string' && b.new_password.trim().length > 0) {
        if (b.new_password.trim().length < 4) return json({ error: 'รหัสผ่านใหม่ต้องมีอย่างน้อย 4 ตัวอักษร' }, 400);
        const newHash = await hashAdminPassword(b.new_password.trim());
        stmts.push(
          db.prepare("INSERT INTO app_settings (key, value, updated_at) VALUES ('admin_password_hash', ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')").bind(newHash)
        );
        passwordChanged = true;
      }
      if (stmts.length) await db.batch(stmts);
      if (passwordChanged) {
        const freshToken = await createAdminSessionToken(db);
        return json({ ok: true, passwordChanged }, 200, { 'Set-Cookie': buildAdminSetCookie(request, freshToken) });
      }
      return json({ ok: true, passwordChanged });
    }
  }

  return json({ error: 'ไม่พบ API endpoint ที่ร้องขอ' }, 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleApi(request, env);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(JSON.stringify({ level: 'error', path: url.pathname, message: msg }));
        return json({ error: 'เกิดข้อผิดพลาดภายในระบบฐานข้อมูล', detail: msg }, 500);
      }
    }
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
