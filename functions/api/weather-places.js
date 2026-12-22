import { findPlaces } from '../_lib/weather-places.js';

export async function onRequest({ request, env }) {
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } });
  const params = new URL(request.url).searchParams;
  const language = params.get('language');
  const query = params.get('name') || '';
  const locale = ['ru', 'de', 'uk', 'en'].includes(language) ? language : 'de';
  const matches = query.length > 100 ? [] : await findPlaces({ request, env }, query, locale);
  const results = matches.map(({ name, region, country, countryCode, timezone, latitude, longitude, postcode }) => ({
    name, admin1: region, country, country_code: countryCode, timezone, latitude, longitude, postcode,
  }));
  return Response.json({ results }, { headers: { 'Cache-Control': 'private, no-store' } });
}
