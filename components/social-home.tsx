'use client';
import { useState, type ReactNode } from 'react';
import { ArrowUpRight, Compass, Leaf, Plus, Sparkles, Target, Trophy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Avatar, Photo } from './bio-primitives';
import type { Person, Post, Species } from '@/lib/catalog';
import type { GameState } from '@/lib/game-rules';
import { JourneyCard, MissionCard } from './expedition-ui';

type Props = {
  posts: Post[]; species: Species[]; user: Person | null; game: GameState | null;
  onNavigate: (view: string) => void; onRegister: () => void;
  onEncounter: (species: Species) => void; onClaim: (id: string) => Promise<void>;
  renderPost: (post: Post) => ReactNode;
};
export default function SocialHome({ posts, species, user, game, onNavigate, onRegister, onEncounter, onClaim, renderPost }: Props) {
  const [tab, setTab] = useState('recentes');
  const shown = tab === 'destaques' ? [...posts].sort((a, b) => (b.likes + b.comments_count) - (a.likes + a.comments_count)) : posts;
  const ready = game?.missions.find(m => m.ready && !m.claimed) || game?.missions.find(m => !m.claimed);
  return <div className="social-home">
    <div className="social-welcome"><div><p className="social-kicker"><span className="live-dot"/> CONECTE-SE AO QUE É VIVO</p><h1>Seu mundo. <span>Mais vivo.</span></h1><p>Descubra lá fora. Compartilhe por aqui.</p></div><button className="season-tag" onClick={() => onNavigate('missoes')}><Sparkles size={17}/><span>EXPEDIÇÃO 01<strong>Brasil em foco</strong></span><ArrowUpRight size={16}/></button></div>
    <div className="social-columns"><div className="social-main">
      <section className="story-section" aria-label="Encontros educativos"><div className="story-section-title"><span>NO SEU RADAR</span><button onClick={() => onNavigate('colecao')}>Ver coleção <ArrowUpRight size={13}/></button></div><div className="story-row"><button className="story-button your-story" onClick={onRegister}><span className="story-circle"><span><Avatar name={user?.name || 'Você'} src={user?.avatar}/><i><Plus size={14}/></i></span></span><span>Seu registro</span></button>{species.map(s => <button className={'story-button '+(game?.discoveries.some(c => c.species_id === s.id) ? 'story-collected' : '')} key={s.id} onClick={() => onEncounter(s)} aria-label={'Conhecer '+s.common}><span className="story-circle"><span><Photo src={s.photo} alt={s.common}/></span></span><span>{s.id === 'mico' ? 'Mico-leão' : s.id === 'tamandua' ? 'Tamanduá' : s.common}</span></button>)}</div></section>
      <button className="field-invitation" onClick={() => onNavigate('mapa')}><span className="invitation-icon"><Compass size={23}/></span><span><strong>Sua próxima descoberta começa aqui.</strong><small>Abra o mapa, conheça espécies e complete missões.</small></span><ArrowUpRight size={20}/></button>
      <div className="feed-tabs"><div role="tablist" aria-label="Ordenação do feed"><button role="tab" aria-selected={tab === 'recentes'} className={tab === 'recentes' ? 'active' : ''} onClick={() => setTab('recentes')}>Para você</button><button role="tab" aria-selected={tab === 'destaques'} className={tab === 'destaques' ? 'active' : ''} onClick={() => setTab('destaques')}>Em destaque</button></div><span><Leaf size={13}/> Um olhar faz diferença</span></div>
      <div className="social-feed">{shown.map(p => renderPost(p))}{!shown.length && <section className="panel social-empty"><Leaf size={30}/><h2>O feed começa com um olhar.</h2><p>Publique a primeira observação da comunidade.</p><Button onClick={onRegister}>Registrar uma descoberta</Button></section>}</div>
    </div><aside className="social-aside">
      <JourneyCard user={user} game={game} onNavigate={onNavigate}/>
      <section className="expedition-promo"><Photo src="/species/guara.jpg" alt="Lobo-guará, espécie da expedição educativa"/><div><span>O MUNDO É SEU CAMPO</span><h2>Uma trilha.<br/>Seis descobertas.</h2><p>Um álbum da biodiversidade brasileira para chamar de seu.</p><button onClick={() => onNavigate('mapa')}>Começar a explorar<ArrowUpRight size={17}/></button></div><span className="promo-index">E / 01</span></section>
      <section className="aside-missions"><div className="aside-section-heading"><h3><Target size={17}/>Sua próxima missão</h3><button onClick={() => onNavigate('missoes')}>Ver todas</button></div>{ready ? <MissionCard mission={ready} onClaim={onClaim} onAction={() => onNavigate(ready.id.includes('registro') || ready.id === 'ciencia-cidada' ? 'campo' : 'colecao')} compact/> : <div className="panel"><Trophy size={24}/><p>Todas as missões concluídas. Continue compartilhando descobertas.</p></div>}</section>
      <div className="field-note"><Leaf size={16}/><p>Observe, fotografe e preserve.<br/><strong>Colecione conhecimento, deixe a natureza livre.</strong></p></div>
      <div className="social-credits"><span>EXTINCTION1 © 2026</span><span>Feito de encontros.</span></div>
    </aside></div>
  </div>;
}
