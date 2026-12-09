export const views = ['inicio', 'feed', 'mapa', 'campo', 'enciclopedia', 'catalogo', 'ranking', 'perfil', 'admin', 'revisoes', 'colecao', 'missoes'] as const;
export type View = typeof views[number];
const legacy: Record<string, View> = { '/v/comunidade': 'feed', '/v/atlas': 'mapa', '/v/expedicao': 'campo', '/v/acervo': 'enciclopedia' };
export function resolveView(search = '', pathname = '/'): View {
  const requested = new URLSearchParams(search).get('t');
  return requested && views.includes(requested as View) ? requested as View : legacy[pathname] || 'inicio';
}

