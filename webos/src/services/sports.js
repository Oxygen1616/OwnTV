/**
 * OwnTV webOS Sports Hub — ESPN Public Scoreboard API
 * Fetches live & upcoming matches (no API key required).
 */

export const SPORTS_LEAGUES = [
  { id: 'eng.1', sport: 'soccer', group: 'Football', name: 'Premier League' },
  { id: 'uefa.champions', sport: 'soccer', group: 'Football', name: 'Champions League' },
  { id: 'esp.1', sport: 'soccer', group: 'Football', name: 'La Liga' },
  { id: 'ita.1', sport: 'soccer', group: 'Football', name: 'Serie A' },
  { id: 'ger.1', sport: 'soccer', group: 'Football', name: 'Bundesliga' },
  { id: 'nba', sport: 'basketball', group: 'Basketball', name: 'NBA' },
  { id: 'nfl', sport: 'football', group: 'NFL', name: 'NFL' }
];

export async function fetchSportsMatches(groupFilter = 'ALL') {
  const leagues = groupFilter === 'ALL'
    ? SPORTS_LEAGUES
    : SPORTS_LEAGUES.filter((l) => l.group === groupFilter);

  const results = await Promise.all(
    leagues.map(async (lg) => {
      try {
        const url = `https://site.api.espn.com/apis/site/v2/sports/${lg.sport}/${lg.id}/scoreboard`;
        const res = await fetch(url);
        if (!res.ok) return [];
        const data = await res.json();
        const events = Array.isArray(data.events) ? data.events : [];
        return events.map((ev) => {
          const comp = ev.competitions?.[0] || {};
          const competitors = comp.competitors || [];
          const home = competitors.find((c) => c.homeAway === 'home') || competitors[0] || {};
          const away = competitors.find((c) => c.homeAway === 'away') || competitors[1] || {};
          const status = ev.status?.type || {};
          return {
            id: ev.id,
            league: lg.name,
            group: lg.group,
            date: ev.date,
            state: status.state || 'pre', // 'pre' | 'in' | 'post'
            statusText: status.shortDetail || status.description || '',
            venue: [comp.venue?.fullName, comp.venue?.address?.city].filter(Boolean).join(', '),
            home: {
              name: home.team?.shortDisplayName || home.team?.displayName || 'Home',
              logo: home.team?.logo || '',
              score: home.score ?? ''
            },
            away: {
              name: away.team?.shortDisplayName || away.team?.displayName || 'Away',
              logo: away.team?.logo || '',
              score: away.score ?? ''
            }
          };
        });
      } catch {
        return [];
      }
    })
  );

  return results.flat().sort((a, b) => {
    const rank = (s) => (s === 'in' ? 0 : s === 'pre' ? 1 : 2);
    const r = rank(a.state) - rank(b.state);
    if (r !== 0) return r;
    return new Date(a.date).getTime() - new Date(b.date).getTime();
  });
}
