export const expeditionQuestions: Record<string, { question: string; options: string[]; answer: number; fact: string }> = {
  guara: { question: 'Qual fruto faz parte da alimentação do lobo-guará?', options: ['Lobeira', 'Somente carne', 'Eucalipto'], answer: 0, fact: 'Ao comer frutos, o lobo-guará também dispersa sementes pelo Cerrado.' },
  mico: { question: 'Qual ambiente o mico-leão-dourado precisa conservar?', options: ['Dunas do litoral', 'Mata Atlântica', 'Campos de gelo'], answer: 1, fact: 'A conexão entre fragmentos de Mata Atlântica ajuda os grupos a se deslocarem.' },
  onca: { question: 'Como observar uma onça-pintada com responsabilidade?', options: ['Oferecendo alimento', 'Seguindo suas pegadas de perto', 'Mantendo distância e sem persegui-la'], answer: 2, fact: 'A observação deve acontecer a uma distância segura, sem alimentar ou encurralar o animal.' },
  arara: { question: 'Qual atitude protege as araras durante a observação?', options: ['Tocar os filhotes', 'Preservar os ninhos e observar à distância', 'Usar sons para atraí-las'], answer: 1, fact: 'Preservar árvores de nidificação é essencial. Não perturbe ninhos para conseguir uma foto.' },
  tamandua: { question: 'O tamanduá-bandeira se alimenta principalmente de quê?', options: ['Peixes e algas', 'Folhas de árvores', 'Formigas e cupins'], answer: 2, fact: 'Seu focinho e sua língua são especializados na captura de formigas e cupins.' },
  araucaria: { question: 'Como são conhecidas as sementes da araucária?', options: ['Pinhões', 'Bolotas', 'Castanhas-do-pará'], answer: 0, fact: 'Os pinhões alimentam animais e têm importância cultural e ecológica no Sul do Brasil.' },
};

export const missionRules = [
  { id: 'primeiro-elo', title: 'O primeiro elo', description: 'Desbloqueie sua primeira carta de espécie.', metric: 'cards', target: 1, xp: 30, icon: 'leaf' },
  { id: 'biodiversidade', title: 'Olhar curioso', description: 'Conheça e colecione 3 espécies diferentes.', metric: 'cards', target: 3, xp: 100, icon: 'compass' },
  { id: 'album-completo', title: 'Álbum brasileiro', description: 'Complete as 6 cartas desta expedição.', metric: 'cards', target: 6, xp: 200, icon: 'trophy' },
  { id: 'primeiro-registro', title: 'Pelo seu olhar', description: 'Publique uma observação com sua própria foto.', metric: 'posts', target: 1, xp: 50, icon: 'camera' },
  { id: 'ciencia-cidada', title: 'Ciência em campo', description: 'Tenha 1 observação real validada por um especialista.', metric: 'validated', target: 1, xp: 100, icon: 'shield' },
] as const;

export type GameMission = { id: string; title: string; description: string; target: number; progress: number; xp: number; claimed: boolean; ready: boolean; icon: string };
export type GameState = {
  xp: number; level: number; levelProgress: number; nextLevelXp: number; streak: number;
  discoveries: { species_id: string; discovered_at: string }[];
  missions: GameMission[];
  challenges: Record<string, { question: string; options: string[] }>;
  badges: { id: string; title: string; description: string; unlocked: boolean }[];
};
