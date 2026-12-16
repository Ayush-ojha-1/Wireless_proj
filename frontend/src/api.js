const API_BASE = '/api';

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`API ${res.status}: ${text}`);
  }
  return res.json();
}

export const api = {
  health: () => request('/health'),
  presets: () => request('/presets'),
  constellation: (ueLat = 28.61, ueLon = 77.21, uePreset = 'handheld', envPreset = 'rural_los') =>
    request(`/constellation?ue_lat=${ueLat}&ue_lon=${ueLon}&ue_preset=${uePreset}&env_preset=${envPreset}`),
  evaluate: (payload) =>
    request('/evaluate', { method: 'POST', body: JSON.stringify(payload) }),
  sweeps: (payload) =>
    request('/sweeps', { method: 'POST', body: JSON.stringify(payload) }),
  passTimeline: (payload) =>
    request('/pass', { method: 'POST', body: JSON.stringify(payload) }),
  handover: (payload) =>
    request('/handover', { method: 'POST', body: JSON.stringify(payload) }),
  validation: () => request('/validation'),
};
