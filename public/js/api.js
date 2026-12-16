export async function apiRequest(path, options = {}) {
  const res = await fetch(path, {
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `เกิดข้อผิดพลาด (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatThaiDate(isoDate) {
  if (!isoDate) return '-';
  const parts = String(isoDate).slice(0, 10).split('-');
  if (parts.length !== 3) return isoDate;
  const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const y = Number(parts[0]) + 543;
  const m = months[Number(parts[1]) - 1] || parts[1];
  const d = Number(parts[2]);
  return `${d} ${m} ${y}`;
}

export function qualityClass(level) {
  switch (level) {
    case 'ดีเยี่ยม':
      return 'q-excellent';
    case 'ดีมาก':
      return 'q-very-good';
    case 'ดี':
      return 'q-good';
    case 'พอใช้':
      return 'q-fair';
    default:
      return 'q-improve';
  }
}

export function statusClass(status) {
  if (status === 'ผ่านเกณฑ์/เสร็จสิ้น') return 'status-done';
  if (status === 'กำลังพัฒนา') return 'status-progress';
  return 'status-pending';
}

export function computeQuality(avg) {
  if (avg >= 4.5) return 'ดีเยี่ยม';
  if (avg >= 3.5) return 'ดีมาก';
  if (avg >= 2.5) return 'ดี';
  if (avg >= 1.5) return 'พอใช้';
  return 'ควรปรับปรุง';
}

export function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast ${type === 'success' ? 'toast-success' : type === 'error' ? 'toast-error' : ''}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 3600);
}
