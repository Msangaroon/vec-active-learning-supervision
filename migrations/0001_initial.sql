-- ระบบนิเทศติดตามกระบวนการจัดกิจกรรมการเรียนรู้แบบ Active Learning ครูอาชีวศึกษา
-- Initial SQL Schema for Cloudflare D1 (SQLite)

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS academic_terms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  academic_year TEXT NOT NULL,
  semester INTEGER NOT NULL CHECK (semester IN (1, 2, 3)),
  is_active INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS colleges (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE,
  name TEXT NOT NULL,
  province TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS departments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'อุตสาหกรรม',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS teachers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_code TEXT,
  prefix TEXT NOT NULL DEFAULT 'นาย',
  full_name TEXT NOT NULL,
  position TEXT NOT NULL DEFAULT 'ครู',
  department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  college_id INTEGER REFERENCES colleges(id) ON DELETE SET NULL,
  email TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS supervisors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  prefix TEXT NOT NULL DEFAULT 'นาย',
  full_name TEXT NOT NULL,
  role_title TEXT NOT NULL DEFAULT 'ศึกษานิเทศก์',
  affiliation TEXT DEFAULT '',
  email TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS criteria_domains (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS criteria_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  domain_id INTEGER NOT NULL REFERENCES criteria_domains(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  weight REAL NOT NULL DEFAULT 1.0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS supervisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  term_id INTEGER REFERENCES academic_terms(id) ON DELETE SET NULL,
  teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  supervisor_id INTEGER REFERENCES supervisors(id) ON DELETE SET NULL,
  college_id INTEGER REFERENCES colleges(id) ON DELETE SET NULL,
  department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  round_number INTEGER NOT NULL DEFAULT 1,
  supervision_date TEXT NOT NULL,
  course_code TEXT NOT NULL,
  course_name TEXT NOT NULL,
  class_level TEXT NOT NULL,
  lesson_topic TEXT NOT NULL,
  student_count INTEGER NOT NULL DEFAULT 25,
  active_methods TEXT NOT NULL DEFAULT '[]',
  total_score REAL NOT NULL DEFAULT 0,
  max_score REAL NOT NULL DEFAULT 60,
  average_score REAL NOT NULL DEFAULT 0,
  quality_level TEXT NOT NULL DEFAULT 'ดี',
  strengths TEXT DEFAULT '',
  improvements TEXT DEFAULT '',
  recommendations TEXT DEFAULT '',
  followup_plan TEXT DEFAULT '',
  followup_status TEXT NOT NULL DEFAULT 'รอติดตามผล',
  followup_date TEXT DEFAULT '',
  followup_notes TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS supervision_scores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  supervision_id INTEGER NOT NULL REFERENCES supervisions(id) ON DELETE CASCADE,
  criteria_id INTEGER NOT NULL REFERENCES criteria_items(id) ON DELETE CASCADE,
  score INTEGER NOT NULL CHECK (score BETWEEN 1 AND 5),
  remark TEXT DEFAULT '',
  UNIQUE(supervision_id, criteria_id)
);

CREATE INDEX IF NOT EXISTS idx_teachers_dept ON teachers(department_id);
CREATE INDEX IF NOT EXISTS idx_teachers_college ON teachers(college_id);
CREATE INDEX IF NOT EXISTS idx_criteria_domain ON criteria_items(domain_id);
CREATE INDEX IF NOT EXISTS idx_supervisions_term ON supervisions(term_id);
CREATE INDEX IF NOT EXISTS idx_supervisions_teacher ON supervisions(teacher_id);
CREATE INDEX IF NOT EXISTS idx_supervisions_dept ON supervisions(department_id);
CREATE INDEX IF NOT EXISTS idx_supervisions_date ON supervisions(supervision_date DESC);
CREATE INDEX IF NOT EXISTS idx_supervision_scores_sup ON supervision_scores(supervision_id);
