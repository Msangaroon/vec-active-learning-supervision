import { apiRequest, escapeHtml, formatThaiDate, qualityClass, showToast, statusClass } from './api.js';

export function createAdminController(ctx) {
  let activeTab = 'supervisions';

  const container = document.getElementById('admin-tab-content');
  const editorModal = document.getElementById('modal-admin-editor');
  const editorTitle = document.getElementById('editor-modal-title');
  const editorForm = document.getElementById('admin-editor-form');

  let currentSubmitHandler = null;

  editorForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!currentSubmitHandler) return;
    const submitBtn = editorForm.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;
    try {
      await currentSubmitHandler(new FormData(editorForm));
      editorModal.classList.add('hidden');
      await ctx.reloadAll();
      render();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  document.querySelectorAll('.admin-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.adminTab;
      document.querySelectorAll('.admin-tab').forEach((b) => b.classList.toggle('active', b === btn));
      render();
    });
  });

  function openEditor(title, fieldsHtml, onSubmit) {
    editorTitle.textContent = title;
    editorForm.innerHTML = `
      ${fieldsHtml}
      <div class="modal-footer">
        <button type="button" class="btn btn-outline" id="editor-cancel-btn">ยกเลิก</button>
        <button type="submit" class="btn btn-primary">บันทึกข้อมูล</button>
      </div>
    `;
    editorForm.querySelector('#editor-cancel-btn').addEventListener('click', () => {
      editorModal.classList.add('hidden');
    });
    currentSubmitHandler = onSubmit;
    editorModal.classList.remove('hidden');
  }

  async function confirmDelete(label, url) {
    if (!window.confirm(`ยืนยันการลบ "${label}" ออกจากฐานข้อมูล SQL?\nการลบไม่สามารถย้อนกลับได้`)) return;
    try {
      await apiRequest(url, { method: 'DELETE' });
      showToast(`ลบ "${label}" เรียบร้อยแล้ว`, 'success');
      await ctx.reloadAll();
      render();
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function renderSupervisionsTab() {
    const items = ctx.state.supervisions;
    container.innerHTML = `
      <section class="panel">
        <div class="admin-toolbar">
          <div>
            <h2 class="panel-title">จัดการบันทึกผลการนิเทศ (${items.length} รายการ)</h2>
            <p class="panel-subtitle">เพิ่ม แก้ไขคะแนน/ข้อเสนอแนะ อัปเดตสถานะติดตามผล หรือลบรายการนิเทศ</p>
          </div>
          <button class="btn btn-primary btn-sm" id="adm-new-sup">+ เพิ่มบันทึกการนิเทศใหม่</button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>วันที่ / ครั้งที่</th>
                <th>ครูผู้รับการนิเทศ</th>
                <th>รายวิชา / แผนก</th>
                <th class="text-right">คะแนนเฉลี่ย</th>
                <th>สถานะติดตามผล</th>
                <th class="text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody>
              ${
                items.length
                  ? items
                      .map(
                        (s) => `
                  <tr>
                    <td>
                      <span class="cell-primary">${formatThaiDate(s.supervision_date)}</span>
                      <span class="cell-sub">ครั้งที่ ${escapeHtml(s.round_number)} • ${escapeHtml(s.term_name || '')}</span>
                    </td>
                    <td>
                      <span class="cell-primary">${escapeHtml(s.teacher_prefix)}${escapeHtml(s.teacher_name)}</span>
                      <span class="cell-sub">${escapeHtml(s.college_name || '-')}</span>
                    </td>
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
                      <div class="row-actions">
                        <button class="btn btn-ghost btn-xs" data-adm-view-sup="${s.id}">ดู</button>
                        <button class="btn btn-outline btn-xs" data-adm-edit-sup="${s.id}">แก้ไข</button>
                        <button class="btn btn-danger btn-xs" data-adm-del-sup="${s.id}" data-label="${escapeHtml(s.teacher_name)} (${escapeHtml(s.course_code)})">ลบ</button>
                      </div>
                    </td>
                  </tr>`
                      )
                      .join('')
                  : `<tr><td colspan="6" class="empty-state">ยังไม่มีข้อมูลการนิเทศในระบบ</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </section>
    `;

    container.querySelector('#adm-new-sup').addEventListener('click', () => {
      ctx.startNewSupervision();
    });
    container.querySelectorAll('[data-adm-view-sup]').forEach((b) =>
      b.addEventListener('click', () => ctx.openSupervisionDetail(Number(b.dataset.admViewSup)))
    );
    container.querySelectorAll('[data-adm-edit-sup]').forEach((b) =>
      b.addEventListener('click', () => ctx.editSupervision(Number(b.dataset.admEditSup)))
    );
    container.querySelectorAll('[data-adm-del-sup]').forEach((b) =>
      b.addEventListener('click', () => confirmDelete(b.dataset.label, `/api/supervisions/${b.dataset.admDelSup}`))
    );
  }

  function renderTeachersTab() {
    const teachers = ctx.state.bootstrap.teachers;
    const departments = ctx.state.bootstrap.departments;
    const colleges = ctx.state.bootstrap.colleges;

    container.innerHTML = `
      <section class="panel">
        <div class="admin-toolbar">
          <div>
            <h2 class="panel-title">จัดการรายชื่อครูผู้รับการนิเทศ (${teachers.length} คน)</h2>
            <p class="panel-subtitle">เพิ่ม แก้ไข หรือลบข้อมูลครูผู้สอนอาชีวศึกษา</p>
          </div>
          <button class="btn btn-primary btn-sm" id="adm-add-teacher">+ เพิ่มครูใหม่</button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>รหัส</th>
                <th>ชื่อ-สกุล</th>
                <th>ตำแหน่ง/วิทยฐานะ</th>
                <th>แผนกวิชา</th>
                <th>สถานศึกษา</th>
                <th>ติดต่อ</th>
                <th class="text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody>
              ${
                teachers.length
                  ? teachers
                      .map(
                        (t) => `
                  <tr>
                    <td>${escapeHtml(t.employee_code || '-')}</td>
                    <td><span class="cell-primary">${escapeHtml(t.prefix)}${escapeHtml(t.full_name)}</span></td>
                    <td>${escapeHtml(t.position)}</td>
                    <td>${escapeHtml(t.department_name || '-')}</td>
                    <td>${escapeHtml(t.college_name || '-')}</td>
                    <td><span class="cell-sub">${escapeHtml(t.phone || '-')}</span><span class="cell-sub">${escapeHtml(t.email || '')}</span></td>
                    <td class="text-right">
                      <div class="row-actions">
                        <button class="btn btn-outline btn-xs" data-edit-teacher="${t.id}">แก้ไข</button>
                        <button class="btn btn-danger btn-xs" data-del-teacher="${t.id}" data-label="${escapeHtml(t.prefix + t.full_name)}">ลบ</button>
                      </div>
                    </td>
                  </tr>`
                      )
                      .join('')
                  : `<tr><td colspan="7" class="empty-state">ยังไม่มีรายชื่อครู</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </section>
    `;

    const openTeacherModal = (t = null) => {
      const deptOpts = departments
        .map((d) => `<option value="${d.id}" ${t && Number(t.department_id) === d.id ? 'selected' : ''}>${escapeHtml(d.name)}</option>`)
        .join('');
      const colOpts = colleges
        .map((c) => `<option value="${c.id}" ${t && Number(t.college_id) === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`)
        .join('');

      openEditor(
        t ? 'แก้ไขข้อมูลครูผู้รับการนิเทศ' : 'เพิ่มครูผู้รับการนิเทศใหม่',
        `
        <div class="form-grid form-grid-2">
          <div class="field">
            <label>รหัสประจำตัวครู</label>
            <input name="employee_code" value="${escapeHtml(t?.employee_code || '')}" placeholder="เช่น T-6909" />
          </div>
          <div class="field">
            <label>คำนำหน้า *</label>
            <select name="prefix">
              ${['นาย', 'นาง', 'นางสาว', 'ว่าที่ ร.ต.', 'ดร.'].map((p) => `<option value="${p}" ${t?.prefix === p ? 'selected' : ''}>${p}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>ชื่อ-สกุล *</label>
            <input name="full_name" required value="${escapeHtml(t?.full_name || '')}" placeholder="ชื่อ นามสกุล" />
          </div>
          <div class="field">
            <label>ตำแหน่ง / วิทยฐานะ *</label>
            <input name="position" required value="${escapeHtml(t?.position || 'ครู (คศ.1)')}" placeholder="เช่น ครูชำนาญการ (คศ.2)" />
          </div>
          <div class="field">
            <label>แผนกวิชา</label>
            <select name="department_id"><option value="">-- เลือกแผนกวิชา --</option>${deptOpts}</select>
          </div>
          <div class="field">
            <label>สถานศึกษา / วิทยาลัย</label>
            <select name="college_id"><option value="">-- เลือกสถานศึกษา --</option>${colOpts}</select>
          </div>
          <div class="field">
            <label>เบอร์โทรศัพท์</label>
            <input name="phone" value="${escapeHtml(t?.phone || '')}" placeholder="08x-xxx-xxxx" />
          </div>
          <div class="field">
            <label>อีเมล</label>
            <input name="email" type="email" value="${escapeHtml(t?.email || '')}" placeholder="teacher@vec.ac.th" />
          </div>
        </div>`,
        async (fd) => {
          const payload = Object.fromEntries(fd.entries());
          if (t) {
            await apiRequest(`/api/admin/teachers/${t.id}`, { method: 'PUT', body: payload });
            showToast('แก้ไขข้อมูลครูเรียบร้อยแล้ว', 'success');
          } else {
            await apiRequest('/api/admin/teachers', { method: 'POST', body: payload });
            showToast('เพิ่มข้อมูลครูเรียบร้อยแล้ว', 'success');
          }
        }
      );
    };

    container.querySelector('#adm-add-teacher').addEventListener('click', () => openTeacherModal());
    container.querySelectorAll('[data-edit-teacher]').forEach((b) =>
      b.addEventListener('click', () => {
        const found = teachers.find((x) => x.id === Number(b.dataset.editTeacher));
        if (found) openTeacherModal(found);
      })
    );
    container.querySelectorAll('[data-del-teacher]').forEach((b) =>
      b.addEventListener('click', () => confirmDelete(b.dataset.label, `/api/admin/teachers/${b.dataset.delTeacher}`))
    );
  }

  function renderSupervisorsTab() {
    const supervisors = ctx.state.bootstrap.supervisors;
    container.innerHTML = `
      <section class="panel">
        <div class="admin-toolbar">
          <div>
            <h2 class="panel-title">จัดการรายชื่อผู้นิเทศ / ศึกษานิเทศก์ (${supervisors.length} คน)</h2>
            <p class="panel-subtitle">ศึกษานิเทศก์ ผู้บริหาร และหัวหน้าแผนกวิชาที่ทำหน้าที่นิเทศติดตาม</p>
          </div>
          <button class="btn btn-primary btn-sm" id="adm-add-supv">+ เพิ่มผู้นิเทศใหม่</button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>ชื่อ-สกุล</th>
                <th>ตำแหน่งหน้าที่</th>
                <th>สังกัด / หน่วยงาน</th>
                <th>ติดต่อ</th>
                <th class="text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody>
              ${
                supervisors.length
                  ? supervisors
                      .map(
                        (s) => `
                  <tr>
                    <td><span class="cell-primary">${escapeHtml(s.prefix)}${escapeHtml(s.full_name)}</span></td>
                    <td>${escapeHtml(s.role_title)}</td>
                    <td>${escapeHtml(s.affiliation || '-')}</td>
                    <td><span class="cell-sub">${escapeHtml(s.phone || '-')}</span><span class="cell-sub">${escapeHtml(s.email || '')}</span></td>
                    <td class="text-right">
                      <div class="row-actions">
                        <button class="btn btn-outline btn-xs" data-edit-supv="${s.id}">แก้ไข</button>
                        <button class="btn btn-danger btn-xs" data-del-supv="${s.id}" data-label="${escapeHtml(s.prefix + s.full_name)}">ลบ</button>
                      </div>
                    </td>
                  </tr>`
                      )
                      .join('')
                  : `<tr><td colspan="5" class="empty-state">ยังไม่มีรายชื่อผู้นิเทศ</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </section>
    `;

    const openSupvModal = (s = null) => {
      openEditor(
        s ? 'แก้ไขข้อมูลผู้นิเทศ' : 'เพิ่มผู้นิเทศใหม่',
        `
        <div class="form-grid form-grid-2">
          <div class="field">
            <label>คำนำหน้า *</label>
            <select name="prefix">
              ${['ดร.', 'นาย', 'นาง', 'นางสาว', 'ผศ.ดร.'].map((p) => `<option value="${p}" ${s?.prefix === p ? 'selected' : ''}>${p}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>ชื่อ-สกุล *</label>
            <input name="full_name" required value="${escapeHtml(s?.full_name || '')}" />
          </div>
          <div class="field">
            <label>ตำแหน่ง *</label>
            <input name="role_title" required value="${escapeHtml(s?.role_title || 'ศึกษานิเทศก์')}" />
          </div>
          <div class="field">
            <label>สังกัด / หน่วยงาน</label>
            <input name="affiliation" value="${escapeHtml(s?.affiliation || '')}" />
          </div>
          <div class="field">
            <label>เบอร์โทรศัพท์</label>
            <input name="phone" value="${escapeHtml(s?.phone || '')}" />
          </div>
          <div class="field">
            <label>อีเมล</label>
            <input name="email" type="email" value="${escapeHtml(s?.email || '')}" />
          </div>
        </div>`,
        async (fd) => {
          const payload = Object.fromEntries(fd.entries());
          if (s) {
            await apiRequest(`/api/admin/supervisors/${s.id}`, { method: 'PUT', body: payload });
            showToast('แก้ไขข้อมูลผู้นิเทศเรียบร้อยแล้ว', 'success');
          } else {
            await apiRequest('/api/admin/supervisors', { method: 'POST', body: payload });
            showToast('เพิ่มข้อมูลผู้นิเทศเรียบร้อยแล้ว', 'success');
          }
        }
      );
    };

    container.querySelector('#adm-add-supv').addEventListener('click', () => openSupvModal());
    container.querySelectorAll('[data-edit-supv]').forEach((b) =>
      b.addEventListener('click', () => {
        const found = supervisors.find((x) => x.id === Number(b.dataset.editSupv));
        if (found) openSupvModal(found);
      })
    );
    container.querySelectorAll('[data-del-supv]').forEach((b) =>
      b.addEventListener('click', () => confirmDelete(b.dataset.label, `/api/admin/supervisors/${b.dataset.delSupv}`))
    );
  }

  function renderOrgTab() {
    const { departments, colleges } = ctx.state.bootstrap;
    container.innerHTML = `
      <div class="split-panels">
        <section class="panel">
          <div class="admin-toolbar">
            <div>
              <h2 class="panel-title">แผนกวิชา / สาขาวิชา (${departments.length})</h2>
              <p class="panel-subtitle">หมวดวิชาชีพในสถานศึกษาอาชีวศึกษา</p>
            </div>
            <button class="btn btn-primary btn-sm" id="adm-add-dept">+ เพิ่มแผนกวิชา</button>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>รหัส</th><th>ชื่อแผนกวิชา</th><th>ประเภทวิชา</th><th class="text-right">จัดการ</th></tr></thead>
              <tbody>
                ${departments
                  .map(
                    (d) => `
                  <tr>
                    <td>${escapeHtml(d.code || '-')}</td>
                    <td><span class="cell-primary">${escapeHtml(d.name)}</span></td>
                    <td>${escapeHtml(d.category)}</td>
                    <td class="text-right">
                      <div class="row-actions">
                        <button class="btn btn-outline btn-xs" data-edit-dept="${d.id}">แก้ไข</button>
                        <button class="btn btn-danger btn-xs" data-del-dept="${d.id}" data-label="${escapeHtml(d.name)}">ลบ</button>
                      </div>
                    </td>
                  </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </section>

        <section class="panel">
          <div class="admin-toolbar">
            <div>
              <h2 class="panel-title">สถานศึกษา / วิทยาลัย (${colleges.length})</h2>
              <p class="panel-subtitle">วิทยาลัยในเครือข่ายการนิเทศ</p>
            </div>
            <button class="btn btn-primary btn-sm" id="adm-add-college">+ เพิ่มสถานศึกษา</button>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>รหัส</th><th>ชื่อสถานศึกษา</th><th>จังหวัด</th><th class="text-right">จัดการ</th></tr></thead>
              <tbody>
                ${colleges
                  .map(
                    (c) => `
                  <tr>
                    <td>${escapeHtml(c.code || '-')}</td>
                    <td><span class="cell-primary">${escapeHtml(c.name)}</span></td>
                    <td>${escapeHtml(c.province || '-')}</td>
                    <td class="text-right">
                      <div class="row-actions">
                        <button class="btn btn-outline btn-xs" data-edit-col="${c.id}">แก้ไข</button>
                        <button class="btn btn-danger btn-xs" data-del-col="${c.id}" data-label="${escapeHtml(c.name)}">ลบ</button>
                      </div>
                    </td>
                  </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    `;

    const openDeptModal = (d = null) => {
      openEditor(
        d ? 'แก้ไขแผนกวิชา' : 'เพิ่มแผนกวิชาใหม่',
        `
        <div class="form-grid">
          <div class="field"><label>รหัสแผนก/สาขา</label><input name="code" value="${escapeHtml(d?.code || '')}" placeholder="เช่น 20101" /></div>
          <div class="field"><label>ชื่อแผนกวิชา *</label><input name="name" required value="${escapeHtml(d?.name || '')}" placeholder="เช่น ช่างเชื่อมโลหะ" /></div>
          <div class="field">
            <label>ประเภทวิชา</label>
            <select name="category">
              ${['อุตสาหกรรม', 'พาณิชยกรรม/บริหารธุรกิจ', 'เทคโนโลยีสารสนเทศและการสื่อสาร', 'คหกรรม', 'อุตสาหกรรมการท่องเที่ยว', 'เกษตรกรรม', 'ศิลปกรรมและเศรษฐกิจสร้างสรรค์']
                .map((cat) => `<option value="${cat}" ${d?.category === cat ? 'selected' : ''}>${cat}</option>`)
                .join('')}
            </select>
          </div>
        </div>`,
        async (fd) => {
          const payload = Object.fromEntries(fd.entries());
          if (d) {
            await apiRequest(`/api/admin/departments/${d.id}`, { method: 'PUT', body: payload });
            showToast('แก้ไขแผนกวิชาเรียบร้อยแล้ว', 'success');
          } else {
            await apiRequest('/api/admin/departments', { method: 'POST', body: payload });
            showToast('เพิ่มแผนกวิชาเรียบร้อยแล้ว', 'success');
          }
        }
      );
    };

    const openCollegeModal = (c = null) => {
      openEditor(
        c ? 'แก้ไขข้อมูลสถานศึกษา' : 'เพิ่มสถานศึกษาใหม่',
        `
        <div class="form-grid">
          <div class="field"><label>รหัสสถานศึกษา</label><input name="code" value="${escapeHtml(c?.code || '')}" placeholder="เช่น VEC-04" /></div>
          <div class="field"><label>ชื่อสถานศึกษา *</label><input name="name" required value="${escapeHtml(c?.name || '')}" placeholder="เช่น วิทยาลัยเทคนิค..." /></div>
          <div class="field"><label>จังหวัด</label><input name="province" value="${escapeHtml(c?.province || '')}" placeholder="เช่น ชลบุรี" /></div>
        </div>`,
        async (fd) => {
          const payload = Object.fromEntries(fd.entries());
          if (c) {
            await apiRequest(`/api/admin/colleges/${c.id}`, { method: 'PUT', body: payload });
            showToast('แก้ไขสถานศึกษาเรียบร้อยแล้ว', 'success');
          } else {
            await apiRequest('/api/admin/colleges', { method: 'POST', body: payload });
            showToast('เพิ่มสถานศึกษาเรียบร้อยแล้ว', 'success');
          }
        }
      );
    };

    container.querySelector('#adm-add-dept').addEventListener('click', () => openDeptModal());
    container.querySelectorAll('[data-edit-dept]').forEach((b) =>
      b.addEventListener('click', () => openDeptModal(departments.find((x) => x.id === Number(b.dataset.editDept))))
    );
    container.querySelectorAll('[data-del-dept]').forEach((b) =>
      b.addEventListener('click', () => confirmDelete(b.dataset.label, `/api/admin/departments/${b.dataset.delDept}`))
    );

    container.querySelector('#adm-add-college').addEventListener('click', () => openCollegeModal());
    container.querySelectorAll('[data-edit-col]').forEach((b) =>
      b.addEventListener('click', () => openCollegeModal(colleges.find((x) => x.id === Number(b.dataset.editCol))))
    );
    container.querySelectorAll('[data-del-col]').forEach((b) =>
      b.addEventListener('click', () => confirmDelete(b.dataset.label, `/api/admin/colleges/${b.dataset.delCol}`))
    );
  }

  function renderCriteriaTab() {
    const { domains, criteria } = ctx.state.bootstrap;
    container.innerHTML = `
      <section class="panel">
        <div class="admin-toolbar">
          <div>
            <h2 class="panel-title">จัดการด้านและตัวชี้วัดการนิเทศ Active Learning (${criteria.length} ข้อ)</h2>
            <p class="panel-subtitle">ปรับปรุงเกณฑ์การประเมินการนิเทศให้สอดคล้องกับนโยบายและบริบทสถานศึกษา</p>
          </div>
          <div class="row-actions">
            <button class="btn btn-outline btn-sm" id="adm-add-domain">+ เพิ่มด้านการนิเทศ</button>
            <button class="btn btn-primary btn-sm" id="adm-add-criteria">+ เพิ่มตัวชี้วัดใหม่</button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>รหัส</th>
                <th>ด้านการนิเทศ</th>
                <th>รายละเอียดตัวชี้วัด</th>
                <th>สถานะ</th>
                <th class="text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody>
              ${criteria
                .map(
                  (ci) => `
                <tr>
                  <td><strong>${escapeHtml(ci.code)}</strong></td>
                  <td><span class="cell-sub">${escapeHtml(ci.domain_title)}</span></td>
                  <td>
                    <span class="cell-primary">${escapeHtml(ci.title)}</span>
                    <span class="cell-sub">${escapeHtml(ci.description || '')}</span>
                  </td>
                  <td>
                    <span class="status-tag ${ci.is_active ? 'status-done' : 'status-progress'}">
                      ${ci.is_active ? 'ใช้งาน' : 'ปิดใช้งาน'}
                    </span>
                  </td>
                  <td class="text-right">
                    <div class="row-actions">
                      <button class="btn btn-outline btn-xs" data-edit-crit="${ci.id}">แก้ไข</button>
                      <button class="btn btn-danger btn-xs" data-del-crit="${ci.id}" data-label="${escapeHtml(ci.code + ' ' + ci.title)}">ลบ</button>
                    </div>
                  </td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </section>
    `;

    const openDomainModal = () => {
      openEditor(
        'เพิ่มด้านการนิเทศใหม่',
        `
        <div class="form-grid">
          <div class="field"><label>รหัสด้าน *</label><input name="code" required placeholder="เช่น D5" /></div>
          <div class="field"><label>ชื่อด้านการนิเทศ *</label><input name="title" required placeholder="เช่น ด้านที่ 5 นวัตกรรมและสื่อการเรียนรู้" /></div>
          <div class="field"><label>คำอธิบาย</label><textarea name="description"></textarea></div>
          <div class="field"><label>ลำดับแสดงผล</label><input name="sort_order" type="number" value="${domains.length + 1}" /></div>
        </div>`,
        async (fd) => {
          await apiRequest('/api/admin/domains', { method: 'POST', body: Object.fromEntries(fd.entries()) });
          showToast('เพิ่มด้านการนิเทศเรียบร้อยแล้ว', 'success');
        }
      );
    };

    const openCritModal = (ci = null) => {
      const domOpts = domains
        .map((d) => `<option value="${d.id}" ${ci && Number(ci.domain_id) === d.id ? 'selected' : ''}>${escapeHtml(d.title)}</option>`)
        .join('');
      openEditor(
        ci ? 'แก้ไขตัวชี้วัดการนิเทศ' : 'เพิ่มตัวชี้วัดการนิเทศใหม่',
        `
        <div class="form-grid">
          <div class="field"><label>ด้านการนิเทศ *</label><select name="domain_id" required>${domOpts}</select></div>
          <div class="form-grid form-grid-2">
            <div class="field"><label>รหัสตัวชี้วัด *</label><input name="code" required value="${escapeHtml(ci?.code || '')}" placeholder="เช่น 4.4" /></div>
            <div class="field"><label>ลำดับแสดงผล</label><input name="sort_order" type="number" value="${escapeHtml(ci?.sort_order ?? criteria.length + 1)}" /></div>
          </div>
          <div class="field"><label>ชื่อตัวชี้วัด *</label><input name="title" required value="${escapeHtml(ci?.title || '')}" /></div>
          <div class="field"><label>คำอธิบายเกณฑ์การพิจารณา</label><textarea name="description">${escapeHtml(ci?.description || '')}</textarea></div>
          <div class="field">
            <label>สถานะการใช้งาน</label>
            <select name="is_active">
              <option value="1" ${!ci || ci.is_active ? 'selected' : ''}>เปิดใช้งานในแบบนิเทศ</option>
              <option value="0" ${ci && !ci.is_active ? 'selected' : ''}>ปิดใช้งานชั่วคราว</option>
            </select>
          </div>
        </div>`,
        async (fd) => {
          const raw = Object.fromEntries(fd.entries());
          raw.is_active = Number(raw.is_active);
          if (ci) {
            await apiRequest(`/api/admin/criteria/${ci.id}`, { method: 'PUT', body: raw });
            showToast('แก้ไขตัวชี้วัดเรียบร้อยแล้ว', 'success');
          } else {
            await apiRequest('/api/admin/criteria', { method: 'POST', body: raw });
            showToast('เพิ่มตัวชี้วัดเรียบร้อยแล้ว', 'success');
          }
        }
      );
    };

    container.querySelector('#adm-add-domain').addEventListener('click', openDomainModal);
    container.querySelector('#adm-add-criteria').addEventListener('click', () => openCritModal());
    container.querySelectorAll('[data-edit-crit]').forEach((b) =>
      b.addEventListener('click', () => openCritModal(criteria.find((x) => x.id === Number(b.dataset.editCrit))))
    );
    container.querySelectorAll('[data-del-crit]').forEach((b) =>
      b.addEventListener('click', () => confirmDelete(b.dataset.label, `/api/admin/criteria/${b.dataset.delCrit}`))
    );
  }

  function renderSettingsTab() {
    const { terms, settings } = ctx.state.bootstrap;
    container.innerHTML = `
      <div class="split-panels">
        <section class="panel">
          <div class="admin-toolbar">
            <div>
              <h2 class="panel-title">ปีการศึกษาและภาคเรียน (${terms.length})</h2>
              <p class="panel-subtitle">กำหนดภาคเรียนปัจจุบันสำหรับบันทึกการนิเทศ</p>
            </div>
            <button class="btn btn-primary btn-sm" id="adm-add-term">+ เพิ่มภาคเรียน</button>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>ภาคเรียน</th><th>ปีการศึกษา</th><th>สถานะ</th><th class="text-right">จัดการ</th></tr></thead>
              <tbody>
                ${terms
                  .map(
                    (t) => `
                  <tr>
                    <td><span class="cell-primary">${escapeHtml(t.name)}</span></td>
                    <td>${escapeHtml(t.academic_year)}</td>
                    <td>${t.is_active ? '<span class="status-tag status-done">ภาคเรียนปัจจุบัน</span>' : '<span class="cell-sub">ปกติ</span>'}</td>
                    <td class="text-right">
                      <div class="row-actions">
                        ${!t.is_active ? `<button class="btn btn-outline btn-xs" data-activate-term="${t.id}">ตั้งเป็นปัจจุบัน</button>` : ''}
                        <button class="btn btn-danger btn-xs" data-del-term="${t.id}" data-label="${escapeHtml(t.name)}">ลบ</button>
                      </div>
                    </td>
                  </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </section>

        <section class="panel">
          <div class="panel-header">
            <div>
              <h2 class="panel-title">ตั้งค่าทั่วไปและรหัสผ่านผู้ดูแลระบบ</h2>
              <p class="panel-subtitle">ปรับชื่อระบบ ชื่อหน่วยงาน และเปลี่ยนรหัสผ่าน Admin ได้จากที่นี่</p>
            </div>
          </div>
          <form id="adm-settings-form" class="form-grid">
            <div class="field">
              <label for="set-sys-title">ชื่อระบบบนแถบด้านบน</label>
              <input id="set-sys-title" name="system_title" value="${escapeHtml(settings.system_title || '')}" required />
            </div>
            <div class="field">
              <label for="set-org-name">ชื่อหน่วยงาน / สถานศึกษาหลัก</label>
              <input id="set-org-name" name="org_name" value="${escapeHtml(settings.org_name || '')}" required />
            </div>
            <div class="field">
              <label for="set-new-pw">เปลี่ยนรหัสผ่าน Admin ใหม่ (เว้นว่างไว้หากไม่ต้องการเปลี่ยน)</label>
              <input id="set-new-pw" name="new_password" type="password" placeholder="กรอกรหัสผ่านใหม่ (อย่างน้อย 4 ตัวอักษร)" />
            </div>
            <div class="form-footer" style="margin-top:8px;padding-top:12px;">
              <button type="submit" class="btn btn-primary">บันทึกการตั้งค่า</button>
            </div>
          </form>
        </section>
      </div>
    `;

    container.querySelector('#adm-add-term').addEventListener('click', () => {
      openEditor(
        'เพิ่มปีการศึกษา / ภาคเรียน',
        `
        <div class="form-grid">
          <div class="field"><label>ชื่อภาคเรียน *</label><input name="name" required placeholder="เช่น ภาคเรียนที่ 2/2569" /></div>
          <div class="form-grid form-grid-2">
            <div class="field"><label>ปีการศึกษา *</label><input name="academic_year" required value="2569" /></div>
            <div class="field"><label>ภาคเรียนที่</label><select name="semester"><option value="1">1</option><option value="2">2</option><option value="3">ภาคฤดูร้อน (3)</option></select></div>
          </div>
          <div class="field">
            <label>ตั้งเป็นภาคเรียนปัจจุบัน</label>
            <select name="is_active"><option value="1">ใช่ ตั้งเป็นภาคเรียนปัจจุบัน</option><option value="0">ไม่</option></select>
          </div>
        </div>`,
        async (fd) => {
          const raw = Object.fromEntries(fd.entries());
          raw.is_active = Number(raw.is_active);
          await apiRequest('/api/admin/terms', { method: 'POST', body: raw });
          showToast('เพิ่มภาคเรียนเรียบร้อยแล้ว', 'success');
        }
      );
    });

    container.querySelectorAll('[data-activate-term]').forEach((b) =>
      b.addEventListener('click', async () => {
        try {
          await apiRequest(`/api/admin/terms/${b.dataset.activateTerm}`, { method: 'PUT', body: { is_active: 1 } });
          showToast('อัปเดตภาคเรียนปัจจุบันแล้ว', 'success');
          await ctx.reloadAll();
          render();
        } catch (err) {
          showToast(err.message, 'error');
        }
      })
    );

    container.querySelectorAll('[data-del-term]').forEach((b) =>
      b.addEventListener('click', () => confirmDelete(b.dataset.label, `/api/admin/terms/${b.dataset.delTerm}`))
    );

    container.querySelector('#adm-settings-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      try {
        const res = await apiRequest('/api/admin/settings', {
          method: 'PUT',
          body: Object.fromEntries(fd.entries()),
        });
        showToast(res.passwordChanged ? 'บันทึกการตั้งค่าและเปลี่ยนรหัสผ่าน Admin เรียบร้อยแล้ว' : 'บันทึกการตั้งค่าเรียบร้อยแล้ว', 'success');
        await ctx.reloadAll();
        render();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  function render() {
    if (!ctx.state.isAdmin) {
      container.innerHTML = `<div class="panel empty-state">กรุณาเข้าสู่ระบบผู้ดูแลระบบ (Admin) ก่อนเข้าใช้งานส่วนนี้</div>`;
      return;
    }
    if (activeTab === 'supervisions') return renderSupervisionsTab();
    if (activeTab === 'teachers') return renderTeachersTab();
    if (activeTab === 'supervisors') return renderSupervisorsTab();
    if (activeTab === 'org') return renderOrgTab();
    if (activeTab === 'criteria') return renderCriteriaTab();
    if (activeTab === 'settings') return renderSettingsTab();
  }

  return { render };
}
