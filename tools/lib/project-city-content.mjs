const outdatedCityPattern = new RegExp('\\b' + 'Ber' + 'lin' + '\\b', 'i');

// Only generated GeoNames search and reverse-lookup buckets contain city records.
function isWeatherPlaceIndex(path, content) {
  if (!/^assets\/data\/weather-places\/(?:s\d{1,3}|r-?\d{1,2}_-?\d{1,2})\.json$/u.test(path)) return false;
  try {
    const rows = JSON.parse(content);
    return Array.isArray(rows) && rows.length > 0 && rows.every(row =>
      Array.isArray(row) && row.length >= 9 && row.length <= 11 &&
      typeof row[0] === 'string' && Number.isFinite(row[1]) && Number.isFinite(row[2]) &&
      [3, 4, 5, 7, 8].every(i => typeof row[i] === 'string') && Number.isInteger(row[6]) &&
      (row[9] == null || typeof row[9] === 'string') &&
      (row[10] == null || (Array.isArray(row[10]) && row[10].every(name => typeof name === 'string')))
    );
  } catch {
    return false;
  }
}

export function hasOutdatedBusinessCity(relativePath, content) {
  const normalized = relativePath.replaceAll('\\', '/').replace(/^\.\//u, '');
  if (/^(?:docs|knowledge|memory-bank|graphify-out|tools)(?:\/|$)/iu.test(normalized) || /\.test\.[cm]?js$/iu.test(normalized)) return false;
  return outdatedCityPattern.test(content.replaceAll('Europe/Berlin', 'Europe/Timezone')) &&
    !isWeatherPlaceIndex(normalized, content);
}
