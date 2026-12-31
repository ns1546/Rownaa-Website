// =========================================================
// ROWNAA PRICING DATA STORE
// Connects to Pricing Microservice API & Synchronous Local Store
// Ensures immediate multi-tab sync between Admin, Customer, and Owner dashboards
// =========================================================

async function getPricingConfig() {
  let cached = null;
  try {
    const raw = localStorage.getItem('rownaa_master_pricing');
    if (raw) cached = JSON.parse(raw);
  } catch (e) {}

  if (typeof window !== 'undefined' && window.location && window.location.protocol === 'file:') {
    return cached || DEFAULT_PRICING_CONFIG;
  }

  try {
    const headers = {};
    try {
      const token = localStorage.getItem('rownaa_token') || localStorage.getItem('rownaa_session_token');
      if (token) headers['Authorization'] = `Bearer ${token}`;
    } catch (e) {}

    const res = await fetch('/api/pricing', { credentials: 'include', headers });
    if (res.ok) {
      const live = await res.json();
      if (live && live.hourly && live.hourly.categories) {
        try {
          localStorage.setItem('rownaa_master_pricing', JSON.stringify(live));
        } catch (e) {}
        if (window.PricingEngine) window.PricingEngine.config = live;
        return live;
      }
    }
  } catch (e) {
    // Network or offline fallback
  }

  if (cached) return cached;
  if (window.PricingEngine && window.PricingEngine.config) return window.PricingEngine.config;
  return null;
}

async function savePricingConfig(data) {
  if (!data) return;

  const commitLocalSync = (confirmedData) => {
    try {
      localStorage.setItem('rownaa_master_pricing', JSON.stringify(confirmedData));
      localStorage.setItem('rownaa_pricing_updated_timestamp', String(Date.now()));
    } catch (e) {}
    if (window.PricingEngine) {
      window.PricingEngine.config = confirmedData;
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pricingUpdated', { detail: confirmedData }));
      try {
        if (typeof BroadcastChannel !== 'undefined') {
          const bc = new BroadcastChannel('rownaa_pricing_channel');
          bc.postMessage({ type: 'PRICING_UPDATED', config: confirmedData });
          setTimeout(() => { try { bc.close(); } catch(e) {} }, 100);
        }
      } catch (e) {}
    }
  };

  if (typeof window !== 'undefined' && window.location && window.location.protocol === 'file:') {
    commitLocalSync(data);
    return data;
  }

  // Persist to backend database FIRST — only update localStorage & broadcast on server success
  try {
    const headers = { 'Content-Type': 'application/json' };
    try {
      const token = localStorage.getItem('rownaa_token') || localStorage.getItem('rownaa_session_token');
      if (token) headers['Authorization'] = `Bearer ${token}`;
    } catch (e) {}

    const res = await fetch('/api/pricing', {
      method: 'POST',
      headers,
      credentials: 'include',
      body: JSON.stringify(data)
    });
    if (res.ok) {
      const resData = await res.json();
      const confirmed = resData.config || data;
      window.lastPricingSaveError = null;
      commitLocalSync(confirmed);
      return confirmed;
    }
    const errJson = await res.json().catch(() => ({}));
    window.lastPricingSaveError = errJson.error || errJson.message || `Server error (HTTP ${res.status})`;
    return null;
  } catch (e) {
    window.lastPricingSaveError = 'Network error saving pricing configuration.';
    console.warn("Pricing backend sync failed:", e);
    return null;
  }
}

// Expose to window for modules
window.getPricingConfig = getPricingConfig;
window.savePricingConfig = savePricingConfig;
