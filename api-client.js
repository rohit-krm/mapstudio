(function () {
  // भविष्य में अपना Google Apps Script Web App URL यहाँ पेस्ट करें:
  const APPS_SCRIPT_URL = '';

  async function syncRouteToSheet(routePayload) {
    if (!APPS_SCRIPT_URL) return { skipped: true };
    try {
      const res = await fetch(APPS_SCRIPT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'save_route',
          payload: routePayload
        })
      });
      return await res.json();
    } catch (err) {
      console.warn('Sheet sync skipped:', err);
      return { error: err.message };
    }
  }

  async function askGeminiRouteInsights(startName, endName, distanceKm) {
    if (!APPS_SCRIPT_URL) return null;
    try {
      const res = await fetch(APPS_SCRIPT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'gemini_route_insights',
          start: startName,
          end: endName,
          distanceKm
        })
      });
      return await res.json();
    } catch (err) {
      console.warn('Gemini insights skipped:', err);
      return null;
    }
  }

  window.ApiClient = {
    isConnected: () => Boolean(APPS_SCRIPT_URL),
    syncRouteToSheet,
    askGeminiRouteInsights
  };
})();
