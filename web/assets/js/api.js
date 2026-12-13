let csrfToken = null;

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function fetchCsrf(force = false) {
  if (!force && csrfToken) return csrfToken;
  const response = await fetch('/api/csrf', { credentials: 'same-origin' });
  if (!response.ok) throw new ApiError(response.status, 'CSRF_ERROR', '无法获取安全令牌');
  const payload = await response.json();
  csrfToken = payload.data.csrfToken;
  return csrfToken;
}

function redirectForPasswordChange() {
  if (!window.location.pathname.endsWith('/change-password.html')) {
    window.location.href = '/change-password.html';
  }
}

async function request(method, path, body, options = {}) {
  const { headers = {}, retry = true, raw = false } = options;
  const init = {
    method,
    credentials: 'same-origin',
    headers: { ...headers }
  };

  if (body !== undefined && body !== null) {
    if (body instanceof FormData) {
      init.body = body;
    } else {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
  }

  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    init.headers['X-CSRF-Token'] = await fetchCsrf();
  }

  const response = await fetch(path, init);
  const contentType = response.headers.get('content-type') || '';
  const payload = contentType.includes('application/json') ? await response.json() : null;

  if (!response.ok) {
    const error = payload?.error || {};
    if (response.status === 403 && error.code === 'CSRF_INVALID' && retry) {
      csrfToken = null;
      await fetchCsrf(true);
      return request(method, path, body, { ...options, retry: false });
    }
    if (response.status === 403 && error.code === 'PASSWORD_CHANGE_REQUIRED') {
      redirectForPasswordChange();
    }
    throw new ApiError(
      response.status,
      error.code || 'HTTP_ERROR',
      error.message || `请求失败（${response.status}）`,
      error.details
    );
  }

  return raw ? payload : (payload?.data ?? payload);
}

export const api = {
  get(path) {
    return request('GET', path);
  },
  getRaw(path) {
    return request('GET', path, undefined, { raw: true });
  },
  post(path, body) {
    return request('POST', path, body);
  },
  patch(path, body) {
    return request('PATCH', path, body);
  },
  delete(path) {
    return request('DELETE', path);
  },
  async upload(path, formData, onProgress) {
    const token = await fetchCsrf();
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', path);
      xhr.withCredentials = true;
      xhr.setRequestHeader('X-CSRF-Token', token);
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && onProgress) {
          onProgress(Math.round((event.loaded / event.total) * 100));
        }
      };
      xhr.onload = () => {
        let payload = null;
        try {
          payload = JSON.parse(xhr.responseText || 'null');
        } catch {
          payload = null;
        }
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(payload?.data ?? payload);
          return;
        }
        const error = payload?.error || {};
        if (xhr.status === 403 && error.code === 'PASSWORD_CHANGE_REQUIRED') {
          redirectForPasswordChange();
        }
        reject(new ApiError(
          xhr.status,
          error.code || 'HTTP_ERROR',
          error.message || `上传失败（${xhr.status}）`,
          error.details
        ));
      };
      xhr.onerror = () => reject(new ApiError(0, 'NETWORK_ERROR', '网络错误，请稍后重试'));
      xhr.send(formData);
    });
  }
};
