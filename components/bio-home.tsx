import { ArrowUpRight, BookOpen, Compass, MapPin, Users, Plus, ShieldCheck, CloudUpload, Leaf } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Photo, Risk } from './bio-primitives';
import type { Person, Post, Species } from '@/lib/catalog';

type Props = {
  posts: Post[]; species: Species[]; user: Person | null;
  stats: { posts: number; species: number; validated: number };
  drafts: number; onNavigate: (view: string) => void; onRegister: () => void;
  onPost: (post: Post) => void; onSpecies: (species: Species) => void;
};
export default function BioHome({ posts, species, user, stats, drafts, onNavigate, onRegister, onPost, onSpecies }: Props) {
  const modules = [
    { view: 'feed', name: 'Comunidade', label: 'Compartilhar e conversar', text: 'Fotos, encontros e conhecimento construído em conjunto.', icon: Users },
    { view: 'mapa', name: 'Atlas', label: 'Explorar o território', text: 'Veja os registros com localização liberada no mapa.', icon: MapPin },
    { view: 'campo', name: 'Expedição', label: 'Registrar uma descoberta', text: 'Foto, data, local e rascunhos para levar ao campo.', icon: Compass },
    { view: 'enciclopedia', name: 'Acervo', label: 'Conhecer as espécies', text: 'Fichas, fotografias e fontes para observar melhor.', icon: BookOpen },
  ];
  const feature = species.find(s => s.id === 'mico') || species[0];
  return <div className="unified-home">
    <section className="unified-hero">
      <div><span className="hero-kicker"><Leaf size={16}/> PESSOAS, NATUREZA E CONHECIMENTO</span>
        <h2>Uma descoberta.<br/>Muitas conexões.</h2>
        <p>Registre o que você encontra, explore o mapa e conheça a biodiversidade brasileira. Tudo no seu Extinction1.</p>
        <div className="hero-actions"><Button className="main-btn" onClick={onRegister}><Plus size={17}/>Registrar descoberta</Button><Button variant="outline" onClick={() => onNavigate('mapa')}>Explorar o Atlas<ArrowUpRight size={17}/></Button></div>
      </div>
      <div className="hero-photo"><Photo src="/species/onca.jpg" alt="Fotografia de referência de uma onça-pintada"/><span>Observar. Conhecer. Conservar.</span></div>
    </section>
    <section className="module-shortcuts" aria-label="Áreas do Extinction1">{modules.map(m => <button key={m.view} onClick={() => onNavigate(m.view)}><div className="module-top"><m.icon size={23}/><ArrowUpRight size={18}/></div><small>{m.name}</small><h3>{m.label}</h3><p>{m.text}</p></button>)}</section>
    <div className="unified-columns">
      <section><div className="section-heading"><div><span className="eyebrow">PELOS OLHARES DA COMUNIDADE</span><h2>Descobertas recentes</h2></div><button className="text-button" onClick={() => onNavigate('feed')}>Ver todas<ArrowUpRight size={16}/></button></div>
        <div className="home-posts">{posts.slice(0,4).map(p => <button className="home-post" key={p.id} onClick={() => onPost(p)}><div className="home-post-photo"><Photo src={p.image} alt={p.title}/>{!!p.is_demo && <span className="sample-label">Exemplo fictício</span>}</div><div className="home-post-body">{p.meeting_location && <small><MapPin size={12}/>{p.meeting_location}</small>}<h3>{p.title}</h3><span>{p.author_name}</span>{!!p.validated_by && <small className="validated"><ShieldCheck size={13}/>Identificação validada</small>}</div></button>)}</div>
        {!posts.length && <div className="panel"><p>Ainda não há registros carregados. Você pode começar uma descoberta no caderno de campo.</p><Button variant="outline" onClick={() => onNavigate('campo')}>Abrir Expedição</Button></div>}
      </section>
      <aside className="home-aside"><section className="panel personal-overview"><span className="eyebrow">SEU ELO COM A NATUREZA</span><h3>{user ? 'Olá, ' + user.name.split(' ')[0] + '.' : 'Seu caderno começa aqui.'}</h3><p>{user ? 'Acompanhe suas observações em todas as áreas do aplicativo.' : 'Entre para publicar, guardar favoritos e levar suas observações para o campo.'}</p>
        {user && <div className="overview-numbers"><div><strong>{stats.posts}</strong><span>registros</span></div><div><strong>{stats.validated}</strong><span>validados</span></div></div>}
        <Button variant="outline" onClick={() => onNavigate(user ? 'catalogo' : 'perfil')}>{user ? 'Abrir meu catálogo' : 'Entrar ou criar conta'}</Button>
        {drafts > 0 && <button className="draft-shortcut" onClick={() => onNavigate('campo')}><CloudUpload size={17}/>{drafts} rascunho(s) aguardando envio</button>}
      </section>
      {feature && <section className="panel home-species"><div className="spread"><h3>Uma espécie para conhecer</h3><BookOpen size={18}/></div><button onClick={() => onSpecies(feature)}><Photo src={feature.photo} alt={feature.common}/><h3>{feature.common}</h3><em>{feature.scientific}</em><Risk code={feature.risk}/></button></section>}
      </aside>
    </div>
  </div>;
}

