export const siteUsageScript = `({
  request: { url: "${location.origin}/api/usage/token/", method: "GET", headers: { Authorization: "Bearer {{apiKey}}" } },
  extractor: function(response) {
    const data = response.data;
    const remaining = data && (data.unlimited_quota ? data.user_quota?.total_available : data.total_available);
    return { isValid: response.code === true, remaining, unit: "quota" };
  }
})`
