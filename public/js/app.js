import {
  apiRequest,
  computeQuality,
  escapeHtml,
  formatThaiDate,
  qualityClass,
  showToast,
  statusClass,
} from './api.js';
import { createAdminController } from './admin.js';

const state = {
  view: 'overview',
  isAdmin: false,
  bootstrap: {
    settings: {},
    terms: [],
    colleges: [],
    departments: [],
    teachers: [],
    supervisors: [],
    domains: [],
    criteria: [],
    activeMethods: [],
  },
  analytics: null,
  supervisions: [],
  editingSupervisionId: null,
};

const adminController = createAdminController({
  state,
  reloadAll,
  openSupervisionDetail,
  editSupervision,
  startNewSupervision,
});

// ============================================================================
// Navigation & View Switching
// ============================================================================

function switchView(viewName) {
  if (viewName === 'admin' && !state.isAdmin) {
    openLoginModal();
    return;
  }
  state.view = viewName;
  document.querySelectorAll('.view-section').forEach((sec) => {
    sec.classList.toggle('hidden', sec.id !== `view-${viewName}`);
  });
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });

  if (viewName === 'overview') {
    loadAnalytics();
  } else if (viewName === 'records') {
    loadSupervisions();
  } else if (viewName === 'admin') {
    loadSupervisions().then(() => adminController.render());
  }
}

function updateAdminUI() {
  const navAdmin = document.getElementById('nav-admin');
  const btnAuth = document.getElementById('btn-admin-auth');
  const sessionBar = document.getElementById('admin-session-bar');

  navAdmin.classList.toggle('hidden', !state.isAdmin);
  btnAuth.classList.toggle('hidden', state.isAdmin);
  sessionBar.classList.toggle('hidden', !state.isAdmin);

  if (!state.isAdmin && state.view === 'admin') {
    switchView('overview');
  }
}

// ============================================================================
// Data Loading
// ============================================================================

async function loadBootstrap() {
  const data = await apiRequest('/api/bootstrap');
  state.bootstrap = data;
  state.isAdmin = Boolean(data.isAdmin);

  document.getElementById('header-system-title').textContent =
    data.settings.system_title || 'ระบบนิเทศติดตาม Active Learning';
  document.getElementById('header-org-name').textContent =
    data.settings.org_name || 'สำนักงานคณะกรรมการการอาชีวศึกษา (สอศ.)';

  updateAdminUI();
  populateFilterSelects();
  populateSupervisionFormLookups();
  renderRubricForm();
}

async function loadAnalytics() {
  const termId = document.getElementById('overview-term-filter').value;
  const deptId = document.getElementById('overview-dept-filter').value;
  const qs = new URLSearchParams();
  if (termId) qs.set('term_id', termId);
  if (deptId) qs.set('department_id', deptId);

  const data = await apiRequest(`/api/analytics?${qs.toString()}`);
  state.analytics = data;
  renderOverview(data);
}

async function loadSupervisions() {
  const qs = new URLSearchParams();
  const termId = document.getElementById('rec-term-filter').value;
  const deptId = document.getElementById('rec-dept-filter').value;
  const status = document.getElementById('rec-status-filter').value;
  const q = document.getElementById('rec-search').value.trim();

  if (termId) qs.set('term_id', termId);
  if (deptId) qs.set('department_id', deptId);
  if (status) qs.set('status', status);
  if (q) qs.set('q', q);

  const data = await apiRequest(`/api/supervisions?${qs.toString()}`);
  state.supervisions = data.items || [];
  renderRecordsTable();
}

async function reloadAll() {
  await loadBootstrap();
  await Promise.all([loadAnalytics(), loadSupervisions()]);
}

// ============================================================================
// Overview Rendering
// ============================================================================

function populateFilterSelects() {
  const { terms, departments } = state.bootstrap;
  const termHtml = `<option value="">ทุกภาคเรียน</option>` +
    terms.map((t) => `<option value="${t.id}">${escapeHtml(t.name)}${t.is_active ? ' (ปัจจุบัน)' : ''}</option>`).join('');
  const deptHtml = `<option value="">ทุกแผนกวิชา</option>` +
    departments.map((d) => `<option value="${d.id}">${escapeHtml(d.name)}</option>`).join('');

  ['overview-term-filter', 'rec-term-filter'].forEach((id) => {
    const el = document.getElementById(id);
    const prev = el.value;
    el.innerHTML = termHtml;
    if (prev) el.value = prev;
  });

  ['overview-dept-filter', 'rec-dept-filter'].forEach((id) => {
    const el = document.getElementById(id);
    const prev = el.value;
    el.innerHTML = deptHtml;
    if (prev) el.value = prev;
  });
}

function renderOverview(data) {
  const s = data.summary;
  document.getElementById('kpi-total').textContent = String(s.total_supervisions);
  document.getElementById('kpi-avg').textContent = Number(s.overall_average).toFixed(2);
  document.getElementById('kpi-quality').textContent = `ระดับคุณภาพ: ${s.overall_quality}`;
  document.getElementById('kpi-teachers').textContent = String(s.supervised_teachers);
  document.getElementById('kpi-teachers-total').textContent = `/ ${s.total_teachers} คน`;
  const coverage = s.total_teachers > 0 ? Math.round((s.supervised_teachers / s.total_teachers) * 100) : 0;
  document.getElementById('kpi-coverage').textContent = `ความครอบคลุม ${coverage}%`;

  const completedPct = s.total_supervisions > 0 ? Math.round((s.completed_count / s.total_supervisions) * 100) : 0;
  document.getElementById('kpi-completed').textContent = String(s.completed_count);
  document.getElementById('kpi-completed-pct').textContent = `(${completedPct}%)`;
  document.getElementById('kpi-pending-count').textContent = `กำลังพัฒนา ${s.in_progress_count} • รอติดตาม ${s.pending_count}`;

  // Domain bars
  const domainEl = document.getElementById('chart-domains');
  if (!data.domainStats.length) {
    domainEl.innerHTML = `<div class="empty-state">ยังไม่มีข้อมูลเกณฑ์การประเมิน</div>`;
  } else {
    domainEl.innerHTML = data.domainStats
      .map((d) => {
        const pct = Math.min(100, (Number(d.avg_score) / 5) * 100);
        return `
          <div class="bar-row">
            <div class="bar-row-top">
              <span class="bar-label">${escapeHtml(d.title)}</span>
              <span class="bar-score">${Number(d.avg_score).toFixed(2)} / 5.00</span>
            </div>
            <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
          </div>`;
      })
      .join('');
  }

  // Department bars
  const deptEl = document.getElementById('chart-departments');
  if (!data.departmentStats.length) {
    deptEl.innerHTML = `<div class="empty-state">ยังไม่มีข้อมูลผลนิเทศแยกตามแผนกวิชา</div>`;
  } else {
    deptEl.innerHTML = data.departmentStats
      .map((d) => {
        const pct = Math.min(100, (Number(d.avg_score) / 5) * 100);
        return `
          <div class="bar-row">
            <div class="bar-row-top">
              <span class="bar-label">${escapeHtml(d.name)} <span class="text-muted">(${d.supervision_count} ครั้ง)</span></span>
              <span class="bar-score">${Number(d.avg_score).toFixed(2)}</span>
            </div>
            <div class="bar-track"><div class="bar-fill warm" style="width:${pct}%"></div></div>
          </div>`;
      })
      .join('');
  }

  // Active Learning methods
  const methodsEl = document.getElementById('chart-methods');
  if (!data.methodStats.length) {
    methodsEl.innerHTML = `<div class="empty-state">ยังไม่มีข้อมูลเทคนิค Active Learning</div>`;
  } else {
    methodsEl.innerHTML = data.methodStats
      .slice(0, 7)
      .map(
        (m) => `
        <div class="method-item">
          <span class="method-name">${escapeHtml(m.name)}</span>
          <span class="method-count">${m.count} ครั้ง</span>
        </div>`
      )
      .join('');
  }

  // Recent supervisions
  const tbody = document.getElementById('recent-supervisions-body');
  if (!data.recentSupervisions.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty-state">ยังไม่มีบันทึกการนิเทศในเงื่อนไขที่เลือก</td></tr>`;
  } else {
    tbody.innerHTML = data.recentSupervisions
      .map(
        (s) => `
        <tr>
          <td>
            <span class="cell-primary">${formatThaiDate(s.supervision_date)}</span>
            <span class="cell-sub">ครั้งที่ ${escapeHtml(s.round_number)}</span>
          </td>
          <td><span class="cell-primary">${escapeHtml(s.teacher_prefix)}${escapeHtml(s.teacher_name)}</span></td>
          <td>
            <span class="cell-primary">${escapeHtml(s.course_code)} ${escapeHtml(s.course_name)}</span>
            <span class="cell-sub">${escapeHtml(s.department_name || '-')} • ${escapeHtml(s.class_level)}</span>
          </td>
          <td class="text-right">
            <span class="cell-primary">${Number(s.average_score).toFixed(2)}</span>
            <span class="quality-badge ${qualityClass(s.quality_level)}">${escapeHtml(s.quality_level)}</span>
          </td>
          <td><span class="status-tag ${statusClass(s.followup_status)}">${escapeHtml(s.followup_status)}</span></td>
          <td class="text-right">
            <button class="btn btn-outline btn-xs" data-view-detail="${s.id}">ดูรายงาน</button>
          </td>
        </tr>`
      )
      .join('');

    tbody.querySelectorAll('[data-view-detail]').forEach((btn) =>
      btn.addEventListener('click', () => openSupervisionDetail(Number(btn.dataset.viewDetail)))
    );
  }
}

// ============================================================================
// Supervision Form (Create & Edit)
// ============================================================================

function populateSupervisionFormLookups() {
  const { terms, teachers, supervisors, activeMethods } = state.bootstrap;

  const termSel = document.getElementById('sup-term');
  termSel.innerHTML = terms
    .map((t) => `<option value="${t.id}" ${t.is_active ? 'selected' : ''}>${escapeHtml(t.name)}</option>`)
    .join('');

  const teacherSel = document.getElementById('sup-teacher');
  teacherSel.innerHTML =
    `<option value="">-- เลือกครูผู้รับการนิเทศ --</option>` +
    teachers
      .map(
        (t) =>
          `<option value="${t.id}">${escapeHtml(t.prefix)}${escapeHtml(t.full_name)} (${escapeHtml(t.department_name || 'ไม่ระบุแผนก')})</option>`
      )
      .join('');

  const supvSel = document.getElementById('sup-supervisor');
  supvSel.innerHTML =
    `<option value="">-- เลือกผู้นิเทศ --</option>` +
    supervisors
      .map((s) => `<option value="${s.id}">${escapeHtml(s.prefix)}${escapeHtml(s.full_name)} — ${escapeHtml(s.role_title)}</option>`)
      .join('');

  const chipGroup = document.getElementById('sup-methods-group');
  chipGroup.innerHTML = activeMethods
    .map(
      (m) => `
      <label class="method-chip">
        <input type="checkbox" name="active_method" value="${escapeHtml(m)}" />
        <span>${escapeHtml(m)}</span>
      </label>`
    )
    .join('');

  chipGroup.querySelectorAll('.method-chip input').forEach((input) => {
    input.addEventListener('change', () => {
      input.closest('.method-chip').classList.toggle('selected', input.checked);
    });
  });

  const dateInput = document.getElementById('sup-date');
  if (!dateInput.value) {
    dateInput.value = new Date().toISOString().slice(0, 10);
  }
}

function renderRubricForm(presetScores = new Map()) {
  const container = document.getElementById('rubric-container');
  const activeItems = state.bootstrap.criteria.filter((c) => c.is_active === 1 || presetScores.has(c.id));
  const byDomain = new Map();

  for (const dom of state.bootstrap.domains) {
    const items = activeItems.filter((i) => i.domain_id === dom.id);
    if (items.length) {
      byDomain.set(dom.id, { domain: dom, items });
    }
  }

  container.innerHTML = Array.from(byDomain.values())
    .map(
      ({ domain, items }) => `
      <div class="rubric-domain">
        <div class="rubric-domain-head">
          <h3 class="rubric-domain-title">${escapeHtml(domain.title)}</h3>
          <p class="rubric-domain-desc">${escapeHtml(domain.description || '')}</p>
        </div>
        ${items
          .map((item) => {
            const val = presetScores.get(item.id) || 0;
            return `
            <div class="rubric-row" data-criteria-id="${item.id}">
              <div>
                <div class="rubric-item-title">
                  <span class="rubric-item-code">${escapeHtml(item.code)}</span>${escapeHtml(item.title)}
                </div>
                <div class="rubric-item-desc">${escapeHtml(item.description || '')}</div>
              </div>
              <div class="rating-scale" role="radiogroup" aria-label="${escapeHtml(item.title)}">
                ${[5, 4, 3, 2, 1]
                  .map(
                    (score) => `
                  <label class="rating-option" title="ระดับ ${score}">
                    <input type="radio" name="crit_${item.id}" value="${score}" ${val === score ? 'checked' : ''} required />
                    <span>${score}</span>
                  </label>`
                  )
                  .join('')}
              </div>
            </div>`;
          })
          .join('')}
      </div>`
    )
    .join('');

  container.querySelectorAll('input[type="radio"]').forEach((r) => {
    r.addEventListener('change', updateLiveScoreSummary);
  });
  updateLiveScoreSummary();
}

function updateLiveScoreSummary() {
  const rows = document.querySelectorAll('#rubric-container .rubric-row');
  let sum = 0;
  let count = 0;
  rows.forEach((row) => {
    const checked = row.querySelector('input[type="radio"]:checked');
    if (checked) {
      sum += Number(checked.value);
      count++;
    }
  });
  const max = rows.length * 5;
  const avg = count > 0 ? sum / count : 0;
  const quality = count > 0 ? computeQuality(avg) : 'รอประเมิน';

  document.getElementById('live-avg-score').textContent = avg.toFixed(2);
  document.getElementById('live-total-score').textContent = `${sum} / ${max}`;
  const badge = document.getElementById('live-quality-badge');
  badge.textContent = quality;
  badge.className = `quality-badge ${count > 0 ? qualityClass(quality) : ''}`;
}

function resetSupervisionForm() {
  state.editingSupervisionId = null;
  document.getElementById('sup-id').value = '';
  document.getElementById('supervision-form').reset();
  document.getElementById('form-page-title').textContent = 'บันทึกแบบนิเทศการจัดการเรียนรู้แบบ Active Learning';
  document.getElementById('btn-submit-supervision').textContent = 'บันทึกผลการนิเทศลงฐานข้อมูล';
  document.getElementById('btn-cancel-edit-supervision').classList.add('hidden');

  const activeTerm = state.bootstrap.terms.find((t) => t.is_active);
  if (activeTerm) document.getElementById('sup-term').value = String(activeTerm.id);
  document.getElementById('sup-date').value = new Date().toISOString().slice(0, 10);

  document.querySelectorAll('#sup-methods-group .method-chip').forEach((chip) => {
    chip.classList.remove('selected');
    chip.querySelector('input').checked = false;
  });
  renderRubricForm();
}

function startNewSupervision() {
  resetSupervisionForm();
  switchView('supervise');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function editSupervision(id) {
  if (!state.isAdmin) {
    openLoginModal();
    return;
  }
  try {
    const rec = await apiRequest(`/api/supervisions/${id}`);
    state.editingSupervisionId = id;
    document.getElementById('sup-id').value = String(id);
    document.getElementById('form-page-title').textContent = `แก้ไขบันทึกการนิเทศ #${id} — ${rec.teacher_prefix}${rec.teacher_name}`;
    document.getElementById('btn-submit-supervision').textContent = 'บันทึกการแก้ไข (Admin)';
    document.getElementById('btn-cancel-edit-supervision').classList.remove('hidden');

    document.getElementById('sup-term').value = rec.term_id ? String(rec.term_id) : '';
    document.getElementById('sup-date').value = String(rec.supervision_date || '').slice(0, 10);
    document.getElementById('sup-round').value = String(rec.round_number || 1);
    document.getElementById('sup-teacher').value = String(rec.teacher_id);
    document.getElementById('sup-supervisor').value = rec.supervisor_id ? String(rec.supervisor_id) : '';
    document.getElementById('sup-class-level').value = rec.class_level;
    document.getElementById('sup-course-code').value = rec.course_code;
    document.getElementById('sup-course-name').value = rec.course_name;
    document.getElementById('sup-students').value = String(rec.student_count || 25);
    document.getElementById('sup-topic').value = rec.lesson_topic;
    document.getElementById('sup-strengths').value = rec.strengths || '';
    document.getElementById('sup-improvements').value = rec.improvements || '';
    document.getElementById('sup-recommendations').value = rec.recommendations || '';
    document.getElementById('sup-followup-plan').value = rec.followup_plan || '';
    document.getElementById('sup-followup-status').value = rec.followup_status || 'รอติดตามผล';
    document.getElementById('sup-followup-date').value = rec.followup_date || '';
    document.getElementById('sup-followup-notes').value = rec.followup_notes || '';

    const selectedMethods = new Set(rec.active_methods || []);
    document.querySelectorAll('#sup-methods-group .method-chip').forEach((chip) => {
      const input = chip.querySelector('input');
      const isSelected = selectedMethods.has(input.value);
      input.checked = isSelected;
      chip.classList.toggle('selected', isSelected);
    });

    const scoreMap = new Map();
    for (const sc of rec.scores || []) {
      scoreMap.set(sc.criteria_id, sc.score);
    }
    renderRubricForm(scoreMap);
    switchView('supervise');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function handleSupervisionSubmit(e) {
  e.preventDefault();
  const scores = [];
  let missing = false;
  document.querySelectorAll('#rubric-container .rubric-row').forEach((row) => {
    const cid = Number(row.dataset.criteriaId);
    const checked = row.querySelector('input[type="radio"]:checked');
    if (!checked) {
      missing = true;
    } else {
      scores.push({ criteria_id: cid, score: Number(checked.value) });
    }
  });

  if (missing) {
    showToast('กรุณาให้คะแนนประเมินครบทุกตัวชี้วัด', 'error');
    return;
  }

  const activeMethods = Array.from(document.querySelectorAll('#sup-methods-group input:checked')).map((i) => i.value);
  const payload = {
    term_id: document.getElementById('sup-term').value ? Number(document.getElementById('sup-term').value) : null,
    teacher_id: Number(document.getElementById('sup-teacher').value),
    supervisor_id: document.getElementById('sup-supervisor').value ? Number(document.getElementById('sup-supervisor').value) : null,
    round_number: Number(document.getElementById('sup-round').value),
    supervision_date: document.getElementById('sup-date').value,
    course_code: document.getElementById('sup-course-code').value,
    course_name: document.getElementById('sup-course-name').value,
    class_level: document.getElementById('sup-class-level').value,
    lesson_topic: document.getElementById('sup-topic').value,
    student_count: Number(document.getElementById('sup-students').value),
    active_methods: activeMethods,
    strengths: document.getElementById('sup-strengths').value,
    improvements: document.getElementById('sup-improvements').value,
    recommendations: document.getElementById('sup-recommendations').value,
    followup_plan: document.getElementById('sup-followup-plan').value,
    followup_status: document.getElementById('sup-followup-status').value,
    followup_date: document.getElementById('sup-followup-date').value,
    followup_notes: document.getElementById('sup-followup-notes').value,
    scores,
  };

  const btn = document.getElementById('btn-submit-supervision');
  btn.disabled = true;
  try {
    if (state.editingSupervisionId) {
      await apiRequest(`/api/supervisions/${state.editingSupervisionId}`, { method: 'PUT', body: payload });
      showToast('บันทึกการแก้ไขผลการนิเทศเรียบร้อยแล้ว', 'success');
    } else {
      await apiRequest('/api/supervisions', { method: 'POST', body: payload });
      showToast('บันทึกผลการนิเทศลงฐานข้อมูล SQL เรียบร้อยแล้ว', 'success');
    }
    resetSupervisionForm();
    await Promise.all([loadAnalytics(), loadSupervisions()]);
    switchView('records');
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btn.disabled = false;
  }
}

// ============================================================================
// Records Table & CSV Export
// ============================================================================

function renderRecordsTable() {
  const tbody = document.getElementById('records-table-body');
  if (!state.supervisions.length) {
    tbody.innerHTML = `<tr><td colspan="8" class="empty-state">ไม่พบข้อมูลบันทึกการนิเทศที่ตรงกับเงื่อนไขการค้นหา</td></tr>`;
    return;
  }

  tbody.innerHTML = state.supervisions
    .map(
      (s) => `
      <tr>
        <td>
          <span class="cell-primary">${formatThaiDate(s.supervision_date)}</span>
          <span class="cell-sub">ครั้งที่ ${escapeHtml(s.round_number)} • ${escapeHtml(s.term_name || '')}</span>
        </td>
        <td>
          <span class="cell-primary">${escapeHtml(s.teacher_prefix)}${escapeHtml(s.teacher_name)}</span>
          <span class="cell-sub">${escapeHtml(s.teacher_position || '')}</span>
        </td>
        <td>
          <span class="cell-primary">${escapeHtml(s.department_name || '-')}</span>
          <span class="cell-sub">${escapeHtml(s.college_name || '')}</span>
        </td>
        <td>
          <span class="cell-primary">${escapeHtml(s.course_code)} ${escapeHtml(s.course_name)} (${escapeHtml(s.class_level)})</span>
          <span class="cell-sub">${escapeHtml(s.lesson_topic)}</span>
        </td>
        <td><span class="cell-sub">${escapeHtml((s.supervisor_prefix || '') + (s.supervisor_name || '-'))}</span></td>
        <td class="text-right">
          <span class="cell-primary">${Number(s.average_score).toFixed(2)}</span>
          <span class="quality-badge ${qualityClass(s.quality_level)}">${escapeHtml(s.quality_level)}</span>
        </td>
        <td><span class="status-tag ${statusClass(s.followup_status)}">${escapeHtml(s.followup_status)}</span></td>
        <td class="text-right">
          <div class="row-actions">
            <button class="btn btn-outline btn-xs" data-rec-view="${s.id}">รายงาน</button>
            ${
              state.isAdmin
                ? `<button class="btn btn-ghost btn-xs" data-rec-edit="${s.id}">แก้ไข</button>
                   <button class="btn btn-danger btn-xs" data-rec-del="${s.id}" data-label="${escapeHtml(s.teacher_name)}">ลบ</button>`
                : ''
            }
          </div>
        </td>
      </tr>`
    )
    .join('');

  tbody.querySelectorAll('[data-rec-view]').forEach((b) =>
    b.addEventListener('click', () => openSupervisionDetail(Number(b.dataset.recView)))
  );
  tbody.querySelectorAll('[data-rec-edit]').forEach((b) =>
    b.addEventListener('click', () => editSupervision(Number(b.dataset.recEdit)))
  );
  tbody.querySelectorAll('[data-rec-del]').forEach((b) =>
    b.addEventListener('click', async () => {
      if (!window.confirm(`ยืนยันการลบบันทึกการนิเทศของ "${b.dataset.label}"?`)) return;
      try {
        await apiRequest(`/api/supervisions/${b.dataset.recDel}`, { method: 'DELETE' });
        showToast('ลบบันทึกการนิเทศเรียบร้อยแล้ว', 'success');
        await Promise.all([loadAnalytics(), loadSupervisions()]);
      } catch (err) {
        showToast(err.message, 'error');
      }
    })
  );
}

function exportRecordsCsv() {
  if (!state.supervisions.length) {
    showToast('ไม่มีข้อมูลสำหรับส่งออก CSV', 'error');
    return;
  }
  const headers = [
    'วันที่นิเทศ',
    'ภาคเรียน',
    'ครั้งที่',
    'ครูผู้รับการนิเทศ',
    'แผนกวิชา',
    'สถานศึกษา',
    'รหัสวิชา',
    'ชื่อรายวิชา',
    'ระดับชั้น',
    'เรื่องที่สอน',
    'เทคนิค Active Learning',
    'คะแนนรวม',
    'คะแนนเต็ม',
    'คะแนนเฉลี่ย',
    'ระดับคุณภาพ',
    'สถานะติดตามผล',
    'ผู้นิเทศ',
  ];
  const csvEscape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = state.supervisions.map((s) =>
    [
      s.supervision_date,
      s.term_name,
      s.round_number,
      `${s.teacher_prefix}${s.teacher_name}`,
      s.department_name,
      s.college_name,
      s.course_code,
      s.course_name,
      s.class_level,
      s.lesson_topic,
      (s.active_methods || []).join('; '),
      s.total_score,
      s.max_score,
      Number(s.average_score).toFixed(2),
      s.quality_level,
      s.followup_status,
      `${s.supervisor_prefix || ''}${s.supervisor_name || ''}`,
    ]
      .map(csvEscape)
      .join(',')
  );

  const csvContent = '\uFEFF' + [headers.map(csvEscape).join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `active-learning-supervisions-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// ============================================================================
// Printable Supervision Report Modal
// ============================================================================

async function openSupervisionDetail(id) {
  const modal = document.getElementById('modal-supervision-detail');
  const body = document.getElementById('supervision-detail-body');
  body.innerHTML = `<div class="empty-state">กำลังโหลดรายงานผลการนิเทศ...</div>`;
  modal.classList.remove('hidden');

  try {
    const rec = await apiRequest(`/api/supervisions/${id}`);
    const orgName = state.bootstrap.settings.org_name || 'สำนักงานคณะกรรมการการอาชีวศึกษา (สอศ.)';

    body.innerHTML = `
      <div class="report-sheet">
        <div class="report-banner">
          <h2>แบบรายงานผลการนิเทศติดตามการจัดการเรียนรู้แบบ Active Learning</h2>
          <p>${escapeHtml(orgName)} • ${escapeHtml(rec.term_name || '')} (นิเทศครั้งที่ ${escapeHtml(rec.round_number)})</p>
        </div>

        <div class="report-meta-grid">
          <div class="report-meta-item"><strong>ครูผู้รับการนิเทศ:</strong>${escapeHtml(rec.teacher_prefix)}${escapeHtml(rec.teacher_name)} (${escapeHtml(rec.teacher_position || '')})</div>
          <div class="report-meta-item"><strong>วันที่นิเทศ:</strong>${formatThaiDate(rec.supervision_date)}</div>
          <div class="report-meta-item"><strong>แผนกวิชา:</strong>${escapeHtml(rec.department_name || '-')}</div>
          <div class="report-meta-item"><strong>สถานศึกษา:</strong>${escapeHtml(rec.college_name || '-')}</div>
          <div class="report-meta-item"><strong>รายวิชา:</strong>${escapeHtml(rec.course_code)} ${escapeHtml(rec.course_name)} (${escapeHtml(rec.class_level)})</div>
          <div class="report-meta-item"><strong>จำนวนผู้เรียน:</strong>${escapeHtml(rec.student_count)} คน</div>
          <div class="report-meta-item" style="grid-column:1 / -1"><strong>หน่วย/เรื่องที่สอน:</strong>${escapeHtml(rec.lesson_topic)}</div>
          <div class="report-meta-item" style="grid-column:1 / -1"><strong>เทคนิค Active Learning:</strong>${(rec.active_methods || []).length ? escapeHtml(rec.active_methods.join(' • ')) : '-'}</div>
        </div>

        <div class="report-summary-strip">
          <div><strong>คะแนนรวม:</strong> ${rec.total_score} / ${rec.max_score} คะแนน</div>
          <div><strong>คะแนนเฉลี่ย:</strong> ${Number(rec.average_score).toFixed(2)} / 5.00</div>
          <div><strong>ระดับคุณภาพ:</strong> <span class="quality-badge ${qualityClass(rec.quality_level)}">${escapeHtml(rec.quality_level)}</span></div>
          <div><strong>สถานะติดตาม:</strong> <span class="status-tag ${statusClass(rec.followup_status)}">${escapeHtml(rec.followup_status)}</span></div>
        </div>

        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>รหัส</th>
                <th>รายการตัวชี้วัดการนิเทศ</th>
                <th class="text-right">คะแนน (เต็ม 5)</th>
              </tr>
            </thead>
            <tbody>
              ${(rec.scores || [])
                .map(
                  (sc) => `
                <tr>
                  <td><strong>${escapeHtml(sc.criteria_code)}</strong></td>
                  <td>
                    <span class="cell-primary">${escapeHtml(sc.criteria_title)}</span>
                    <span class="cell-sub">${escapeHtml(sc.domain_title)}</span>
                  </td>
                  <td class="text-right"><strong>${sc.score}</strong></td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>

        <div class="report-feedback-grid">
          <div class="report-feedback-box">
            <h4>จุดเด่น / แบบอย่างที่ดี (Strengths)</h4>
            <p>${escapeHtml(rec.strengths || '-')}</p>
          </div>
          <div class="report-feedback-box">
            <h4>ประเด็นที่ควรพัฒนา (Areas for Improvement)</h4>
            <p>${escapeHtml(rec.improvements || '-')}</p>
          </div>
          <div class="report-feedback-box">
            <h4>ข้อเสนอแนะเชิงสร้างสรรค์จากผู้นิเทศ</h4>
            <p>${escapeHtml(rec.recommendations || '-')}</p>
          </div>
          <div class="report-feedback-box">
            <h4>แนวทางและบันทึกการติดตามผล</h4>
            <p>${escapeHtml(rec.followup_plan || '-')}${rec.followup_notes ? `\n\n[ผลการติดตาม] ${escapeHtml(rec.followup_notes)}` : ''}</p>
          </div>
        </div>

        <div class="report-signatures">
          <div>
            <div class="sig-line"></div>
            <div>(${escapeHtml(rec.teacher_prefix)}${escapeHtml(rec.teacher_name)})</div>
            <div class="text-muted">ครูผู้รับการนิเทศ</div>
          </div>
          <div>
            <div class="sig-line"></div>
            <div>(${escapeHtml((rec.supervisor_prefix || '') + (rec.supervisor_name || '................................'))})</div>
            <div class="text-muted">${escapeHtml(rec.supervisor_role || 'ผู้นิเทศ')}</div>
          </div>
        </div>
      </div>
    `;
  } catch (err) {
    body.innerHTML = `<div class="empty-state">${escapeHtml(err.message)}</div>`;
  }
}

// ============================================================================
// Admin Login / Logout
// ============================================================================

function openLoginModal() {
  document.getElementById('admin-login-error').classList.add('hidden');
  document.getElementById('admin-password-input').value = '';
  document.getElementById('modal-admin-login').classList.remove('hidden');
  setTimeout(() => document.getElementById('admin-password-input').focus(), 40);
}

async function handleAdminLogin(e) {
  e.preventDefault();
  const pw = document.getElementById('admin-password-input').value;
  const errEl = document.getElementById('admin-login-error');
  const btn = document.getElementById('btn-submit-login');
  errEl.classList.add('hidden');
  btn.disabled = true;

  try {
    await apiRequest('/api/admin/login', { method: 'POST', body: { password: pw } });
    state.isAdmin = true;
    updateAdminUI();
    document.getElementById('modal-admin-login').classList.add('hidden');
    showToast('เข้าสู่ระบบผู้ดูแลระบบ (Admin) เรียบร้อยแล้ว', 'success');
    await loadSupervisions();
    switchView('admin');
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove('hidden');
  } finally {
    btn.disabled = false;
  }
}

async function handleAdminLogout() {
  try {
    await apiRequest('/api/admin/logout', { method: 'POST' });
    state.isAdmin = false;
    updateAdminUI();
    renderRecordsTable();
    showToast('ออกจากระบบ Admin แล้ว', 'info');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ============================================================================
// Event Bindings & Boot
// ============================================================================

function bindEvents() {
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  document.getElementById('brand-home').addEventListener('click', () => switchView('overview'));
  document.getElementById('btn-quick-new-supervision').addEventListener('click', startNewSupervision);
  document.getElementById('btn-see-all-records').addEventListener('click', () => switchView('records'));

  document.getElementById('overview-term-filter').addEventListener('change', loadAnalytics);
  document.getElementById('overview-dept-filter').addEventListener('change', loadAnalytics);

  let searchTimer;
  document.getElementById('rec-search').addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(loadSupervisions, 220);
  });
  document.getElementById('rec-term-filter').addEventListener('change', loadSupervisions);
  document.getElementById('rec-dept-filter').addEventListener('change', loadSupervisions);
  document.getElementById('rec-status-filter').addEventListener('change', loadSupervisions);
  document.getElementById('btn-export-csv').addEventListener('click', exportRecordsCsv);

  document.getElementById('supervision-form').addEventListener('submit', handleSupervisionSubmit);
  document.getElementById('btn-reset-supervision-form').addEventListener('click', resetSupervisionForm);
  document.getElementById('btn-cancel-edit-supervision').addEventListener('click', () => {
    resetSupervisionForm();
    switchView('admin');
  });

  document.querySelectorAll('[data-quick-score]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = btn.dataset.quickScore;
      document.querySelectorAll('#rubric-container .rubric-row').forEach((row) => {
        const target = row.querySelector(`input[type="radio"][value="${val}"]`);
        if (target) target.checked = true;
      });
      updateLiveScoreSummary();
    });
  });

  document.getElementById('btn-admin-auth').addEventListener('click', openLoginModal);
  document.getElementById('admin-login-form').addEventListener('submit', handleAdminLogin);
  document.getElementById('btn-admin-logout').addEventListener('click', handleAdminLogout);

  document.getElementById('btn-print-report').addEventListener('click', () => window.print());

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById(btn.dataset.closeModal).classList.add('hidden');
    });
  });

  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.classList.add('hidden');
    });
  });
}

async function init() {
  bindEvents();
  try {
    await reloadAll();
  } catch (err) {
    showToast(`ไม่สามารถโหลดข้อมูลเริ่มต้นได้: ${err.message}`, 'error');
  }
}

init();
