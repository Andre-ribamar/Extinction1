import { rawDb } from './store';
import { expeditionQuestions, missionRules } from './game-rules';
import type { GameState } from './game-rules';

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
function streak(dates: (string | Date)[]) {
  const day = (s: string | Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date(s));
  const days = new Set(dates.map(day));
  const today = day(new Date().toISOString());
  let cursor = Date.parse(today + 'T12:00:00Z');
  if (!days.has(today)) cursor -= 86400000;
  let count = 0;
  while (days.has(new Date(cursor).toISOString().slice(0, 10))) { count++; cursor -= 86400000; }
  return count;
}
export async function gameState(userId?: string): Promise<GameState> {
  const d = rawDb();
  const [cards, claims, observations] = userId ? await Promise.all([
    d.prepare('SELECT species_id,discovered_at FROM expedition_cards WHERE user_id=$1 ORDER BY discovered_at DESC').bind(userId).all<{ species_id: string; discovered_at: Date }>(),
    d.prepare('SELECT mission_id FROM expedition_claims WHERE user_id=$1').bind(userId).all<{ mission_id: string }>(),
    d.prepare('SELECT p.id,p.created_at,p.validated_by FROM posts p WHERE p.author_id=$1 AND p.is_demo=0').bind(userId).all<{ id: string; created_at: Date; validated_by: string | null }>(),
  ]) : [{ results: [] }, { results: [] }, { results: [] }];
  const discoveries = cards.results.map(row => ({ species_id: row.species_id, discovered_at: row.discovered_at.toISOString() }));
  const claimed = new Set(claims.results.map(x => x.mission_id));
  const metrics: Record<string, number> = { cards: discoveries.length, posts: observations.results.length, validated: observations.results.filter(p => p.validated_by).length };
  const missions = missionRules.map(m => ({ ...m, progress: Math.min(m.target, metrics[m.metric]), claimed: claimed.has(m.id), ready: metrics[m.metric] >= m.target }));
  const xp = discoveries.length * 40 + missions.filter(m => m.claimed).reduce((n, m) => n + m.xp, 0);
  const challenges = Object.fromEntries(Object.entries(expeditionQuestions).map(([id, { question, options }]) => [id, { question, options }]));
  return {
    xp, level: Math.floor(xp / 150) + 1, levelProgress: xp % 150, nextLevelXp: 150,
    streak: streak([...discoveries.map(x => x.discovered_at), ...observations.results.map(x => x.created_at)]), discoveries, missions, challenges,
    badges: [
      { id: 'curioso', title: 'Primeiro encontro', description: 'Conheceu uma espécie.', unlocked: discoveries.length >= 1 },
      { id: 'explorador', title: 'Explorador', description: 'Colecionou três espécies.', unlocked: discoveries.length >= 3 },
      { id: 'guardiao', title: 'Guardião do álbum', description: 'Completou as seis cartas.', unlocked: discoveries.length >= 6 },
      { id: 'observador', title: 'Olhar científico', description: 'Tem uma observação real validada.', unlocked: metrics.validated > 0 },
    ],
  };
}
export async function gameRoute(req: Request, userId: string | undefined, path: string[]) {
  if (req.method === 'GET' && path.length === 1) return json(await gameState(userId));
  if (req.method !== 'POST' || path.length !== 2 || !['discover', 'claim'].includes(path[1])) return json({ error: 'Recurso não encontrado.' }, 404);
  if (!userId) return json({ error: 'Entre para salvar sua expedição.' }, 401);
  let body: any;
  try { body = await req.json(); } catch { return json({ error: 'Envie um desafio válido.' }, 400); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'Envie um desafio válido.' }, 400);
  const d = rawDb();
  if (path[1] === 'discover') {
    const id = typeof body.species_id === 'string' ? body.species_id : '';
    if (!Object.hasOwn(expeditionQuestions, id)) return json({ error: 'Espécie não encontrada.' }, 400);
    const challenge = expeditionQuestions[id];
    if (!Number.isInteger(body.answer) || body.answer !== challenge.answer) return json({ error: 'Ainda não é essa. Consulte a ficha e tente novamente.' }, 400);
    const result = await d.prepare('INSERT INTO expedition_cards(user_id,species_id,discovered_at) VALUES($1,$2,$3) ON CONFLICT DO NOTHING').bind(userId, id, new Date().toISOString()).run();
    return json({ game: await gameState(userId), earned: result.meta.changes ? 40 : 0, fact: challenge.fact });
  }
  const current = await gameState(userId);
  const mission = current.missions.find(m => m.id === body.mission_id);
  if (!mission) return json({ error: 'Missão não encontrada.' }, 400);
  if (!mission.ready && !mission.claimed) return json({ error: 'Complete a missão antes de resgatar o XP.' }, 409);
  const result = await d.prepare('INSERT INTO expedition_claims(user_id,mission_id,claimed_at) VALUES($1,$2,$3) ON CONFLICT DO NOTHING').bind(userId, mission.id, new Date().toISOString()).run();
  return json({ game: await gameState(userId), earned: result.meta.changes ? mission.xp : 0 });
}
