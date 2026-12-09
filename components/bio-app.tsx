'use client';
import { useCallback, useEffect, useRef, useState, type FormEvent, type CSSProperties } from 'react';
import { BookOpen, MapPin, Compass, Users, Leaf, Heart, Bookmark, MessageCircle, Plus, Search, Bell, ChevronDown, LogOut, Grid2X2, Trophy, UserRound, SlidersHorizontal, CheckCircle2, Camera, MoreHorizontal, Pencil, Trash2, Flag, WifiOff, RefreshCw, CloudUpload, ShieldCheck, ExternalLink, X, Loader2, Map as MapIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { SidebarProvider, Sidebar, SidebarHeader, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarMenu, SidebarMenuItem, SidebarMenuButton, SidebarFooter, SidebarTrigger } from '@/components/ui/sidebar';
import { AlertDialog, AlertDialogContent, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from '@/components/ui/alert-dialog';
import { Table, TableHeader, TableHead, TableBody, TableRow, TableCell } from '@/components/ui/table';
import { Toaster } from '@/components/ui/sonner';
import { toast } from 'sonner';
import { catalog, isMappedPost, risks, type Person, type Post, type Species, type Comment } from '@/lib/catalog';
import { api, send, dateText, draftLocation, drafts, syncDrafts, deleteDraft, type Draft } from '@/lib/client';
import { Brand, Photo, Avatar, Risk, Choice } from './bio-primitives';
import { AuthDialog, PostForm, Profile } from './bio-forms';
import BioMap from './bio-map';
import InstallApp from './install-app';
import { appConfig } from '@/lib/app-config';
import SocialHome from './social-home';
import { CollectionView, EncounterDialog, MissionsView } from './expedition-ui';
import ExploreView from './explore-view';
import type { GameState } from '@/lib/game-rules';
import { Home, Layers, Target, Send, Zap, ArrowUpRight, Sparkles } from 'lucide-react';
import {resolveView, views} from '@/lib/navigation';
import { meetingLocationMaxLength } from '@/lib/sighting-location';
const normalizeText = (value: string) => value.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const draftIdentityKey = appConfig.storagePrefix + '-last-user';
const localLogoutKey = appConfig.storagePrefix + '-local-logout';

function cacheDraftIdentity({ id, name, is_demo }: Pick<Person, 'id' | 'name' | 'is_demo'>) {
    try {
        localStorage.setItem(draftIdentityKey, JSON.stringify({ id, name, is_demo }));
    } catch { }
}

function readDraftIdentity(): Person | null {
    try {
        const value = localStorage.getItem(draftIdentityKey);
        if (!value) return null;
        const cached: Partial<Person> | null = JSON.parse(value);
        if (localStorage.getItem(localLogoutKey) || typeof cached?.id !== 'string' || !cached.id || cached.id.length > 100) {
            localStorage.removeItem(draftIdentityKey);
            return null;
        }
        const identity = {
            id: cached.id,
            name: typeof cached.name === 'string' ? cached.name.slice(0, 100) : 'Explorador',
            is_demo: cached.is_demo === 1 ? 1 : 0,
        };
        cacheDraftIdentity(identity);
        return { ...identity, email: '', birth: '', bio: '', avatar: '', role: 'COMUM' };
    } catch {
        return null;
    }
}

const navigation = [{id:'inicio',label:'Feed',icon:Home}, {id:'mapa',label:'Explorar',icon:Compass}, {id:'campo',label:'Novo registro',icon:Camera}, {id:'colecao',label:'Minha coleção',icon:Layers}, {id:'missoes',label:'Missões',icon:Target}, {id:'enciclopedia',label:'Espécies',icon:BookOpen}, {id:'catalogo',label:'Registros e salvos',icon:Bookmark}, {id:'ranking',label:'Comunidade',icon:Trophy}, {id:'perfil',label:'Meu perfil',icon:UserRound}];
const headings: Record<string, string> = { inicio: 'Seu elo com a natureza', feed: 'Descobertas da comunidade', mapa: 'Onde a vida acontece', enciclopedia: 'A vida, em cada detalhe', campo: 'Seu próximo encontro', catalogo: 'Suas descobertas', ranking: 'Quem observa, contribui', perfil: 'Seu perfil', colecao: 'Minha coleção', missoes: 'Missões e conquistas', admin: 'Administração', revisoes: 'Registros para validar' };
export default function BioApp({initialView}: {initialView?: string} = {}) {
    const [view, setView] = useState<string>(() => initialView || resolveView(globalThis.location?.search, globalThis.location?.pathname));
    const [posts, setPosts] = useState<Post[]>([]);
    const [atlasPosts, setAtlasPosts] = useState<Post[] | null>(null);
    const [collection, setCollection] = useState<Post[]>([]);
    const [species, setSpecies] = useState<Species[]>([]);
    const [user, setUser] = useState<Person | null>(null);
    const [ranking, setRanking] = useState<any[]>([]);
    const [notices, setNotices] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [auth, setAuth] = useState(false);
    const [newPost, setNewPost] = useState(false);
    const [post, setPost] = useState<Post | null>(null);
    const [speciesOpen, setSpeciesOpen] = useState<Species | null>(null);
    const [game, setGame] = useState<GameState | null>(null);
    const [encounter, setEncounter] = useState<Species | null>(null);
    const [bell, setBell] = useState(false);
    const [q, setQ] = useState('');
    const [category, setCategory] = useState('all');
    const [risk, setRisk] = useState('all');
    const [state, setState] = useState('all');
    const [place, setPlace] = useState('');
    const [from, setFrom] = useState('');
    const [to, setTo] = useState('');
    const [validated, setValidated] = useState(false);
    const [filters, setFilters] = useState(false);
    const [online, setOnline] = useState(true);
    const [outbox, setOutbox] = useState<Draft[]>([]);
    const [syncing, setSyncing] = useState(false);
    const syncLock = useRef(false);
    const [resetToken, setResetToken] = useState('');
    const [more, setMore] = useState(false);
    const [collectionTab, setCollectionTab] = useState('mine');
    const [activeAction, setActiveAction] = useState('');
    const [editing, setEditing] = useState<Post | null>(null);
    const [deleting, setDeleting] = useState<Post | null>(null);
    const [reporting, setReporting] = useState<Post | null>(null);
    const [actionError, setActionError] = useState('');
    const [reports, setReports] = useState<any[]>([]);
    const [requests, setRequests] = useState<any[]>([]);
    const requireLogin = useCallback(() => setAuth(true), []);
    const refresh = useCallback(async () => { const loggedOut = localStorage.getItem(localLogoutKey); if (loggedOut) {
        try {
            await send('auth/logout', {});
            localStorage.removeItem(localLogoutKey);
        }
        catch { }
    } const [a, b, c, d, g] = await Promise.all([api('species'), api('feed'), api('me'), api('ranking'), api('game')]); setGame(g); setSpecies(a.species); setPosts(previous => previous.length > 40 ? [...b.posts, ...previous.filter(x => !b.posts.some((n: Post) => n.id === x.id))] : b.posts); setMore(b.more); if (localStorage.getItem(localLogoutKey))
        c.user = null; setUser(c.user); setNotices(c.notifications); setRanking(d.ranking); if (c.user) {
        cacheDraftIdentity(c.user);
        const r = await api('collection');
        setCollection(r.posts);
        setOutbox(await drafts(c.user.id));
    }
    else {
        setCollection([]);
        setOutbox([]);
        localStorage.removeItem(draftIdentityKey);
    } setLoadError(''); }, []);
    useEffect(() => {
        document.documentElement.dataset.bioTheme = 'comunidade';
        const pageUrl = new URL(location.href);
        const reset = pageUrl.searchParams.get('reset');
        if (reset) setResetToken(reset);
        if (reset !== null) {
            pageUrl.searchParams.delete('reset');
            history.replaceState(history.state, '', pageUrl);
        }
        const viewFromUrl = pageUrl.searchParams.get('t');
        if (viewFromUrl && views.some(view => view === viewFromUrl)) setView(viewFromUrl);
        const shared = pageUrl.searchParams.get('post');
        if (shared && /^[a-zA-Z0-9-]{1,100}$/.test(shared)) {
            void api('posts/' + shared).then(result => setPost(result.post)).catch(error => toast.error(error.message));
        }
        const offlineIdentity = readDraftIdentity();
        function restoreDrafts(identity: Person | null) {
            if (!identity) return;
            setUser(identity);
            void drafts(identity.id).then(setOutbox, () => {});
        }
        setOnline(navigator.onLine);
        if (!navigator.onLine) {
            restoreDrafts(offlineIdentity);
            setSpecies(catalog);
            setLoadError('Sem conexão. Você pode guardar novos registros neste dispositivo e sincronizar depois.');
            setLoading(false);
        } else {
            void refresh().catch(error => {
                setSpecies(catalog);
                setLoadError(error.message + ' Você pode consultar as fichas e guardar rascunhos neste dispositivo.');
                restoreDrafts(readDraftIdentity());
            }).finally(() => setLoading(false));
        }
        return () => { delete document.documentElement.dataset.bioTheme; };
    }, [refresh]);
    const runSync = useCallback(async () => { if (!user || !navigator.onLine || syncLock.current)
        return; syncLock.current = true; setSyncing(true); try {
        const count = await syncDrafts(user);
        if (count)
            toast.success(count + ' registro(s) sincronizado(s).');
        await refresh();
    }
    catch (e) {
        toast.error((e as Error).message);
    }
    finally {
        setSyncing(false);
        syncLock.current = false;
    } }, [user, refresh]);
    useEffect(() => { const goOnline = () => { setOnline(true); void runSync(); }; const goOffline = () => setOnline(false); window.addEventListener('online', goOnline); window.addEventListener('offline', goOffline); return () => { window.removeEventListener('online', goOnline); window.removeEventListener('offline', goOffline); }; }, [runSync]);
    useEffect(() => { if (user && online && !loadError)
        void drafts(user.id).then(r => { setOutbox(r); if (r.length)
            void runSync(); }); }, [user?.id, online, loadError]);
    useEffect(() => { const t = setInterval(() => { if (document.visibilityState === 'visible' && navigator.onLine && !syncLock.current)
        void refresh().catch(() => { }); }, 30000); return () => clearInterval(t); }, [refresh]);
    useEffect(() => {
        if (view !== 'mapa' || !online) return;
        const controller = new AbortController();
        void api('atlas', { signal: controller.signal }).then(result => setAtlasPosts(result.posts)).catch(error => {
            if (!controller.signal.aborted) toast.error(error.message);
        });
        return () => controller.abort();
    }, [view, online, posts]);
    useEffect(() => { if (view === 'admin' && user?.role === 'ADMIN')
        void api('admin').then(r => { setRequests(r.requests); setReports(r.reports); }).catch(e => toast.error(e.message)); }, [view, user?.id, user?.role]);
    useEffect(() => { if (post) {
        const found = [...posts, ...collection].find(x => x.id === post.id);
        if (found)
            setPost(found);
    } }, [posts, collection]);
    function navigate(v: string) { if (!views.includes(v as typeof views[number])) return; setView(v); history.pushState(null, '', '/?t=' + v); window.scrollTo({top: 0, behavior: 'smooth'}); }
    useEffect(() => {const back=()=>setView(resolveView(location.search, location.pathname)); window.addEventListener('popstate', back); return()=>window.removeEventListener('popstate',back);}, []);
    const search = normalizeText(q);
    const placeQuery = normalizeText(place.trim());
    const matches = (value: string) => normalizeText(value).includes(search);
    const shownSpecies = species.filter(s => (category === 'all' || s.category === category) && (risk === 'all' || s.risk === risk) && matches(s.common + ' ' + s.scientific + ' ' + s.biome));
    const referenceDate = speciesOpen?.reference_date;
    const referenceDateText = referenceDate && Number.isFinite(Date.parse(referenceDate))
        ? new Date(referenceDate).toLocaleDateString('pt-BR', { timeZone: 'UTC' })
        : '';
    function filterPosts(rows: Post[]) {
        return rows.filter(post => {
            const linkedSpecies = species.filter(s => post.species_ids.includes(s.id));
            const speciesNames = linkedSpecies.map(s => s.common + ' ' + s.scientific).join(' ');
            const location = post.meeting_location ?? '';
            return matches([post.title, post.description, location, speciesNames].join(' '))
                && (category === 'all' || linkedSpecies.some(s => s.category === category))
                && (risk === 'all' || linkedSpecies.some(s => s.risk === risk))
                && (state === 'all' || post.state === state)
                && normalizeText(location).includes(placeQuery)
                && (!from || new Date(post.observed_at) >= new Date(from + 'T00:00:00'))
                && (!to || new Date(post.observed_at) <= new Date(to + 'T23:59:59'))
                && (!validated || !!post.validated_by);
        });
    }
    const filtered = filterPosts(posts);
    const personal = collection.filter(p => p.author_id === user?.id);
    const saved = collection.filter(p => p.saved);
    const catalogPosts = filterPosts(collectionTab === 'mine' ? personal : saved);
    const stats = { posts: personal.length, species: new Set(personal.flatMap(p => p.species_ids)).size, validated: personal.filter(p => p.validated_by).length };
    const mapPosts = filterPosts(atlasPosts ?? posts).filter(isMappedPost);
    const mapFocus = state !== 'all' || placeQuery ? mapPosts[0]?.map_point : undefined;
    function clearFilters() { setQ(''); setCategory('all'); setRisk('all'); setState('all'); setPlace(''); setFrom(''); setTo(''); setValidated(false); }
    async function logout() { try {
        await send('auth/logout', {});
    }
    catch {
        localStorage.setItem(localLogoutKey, '1');
        toast.info('Sessão encerrada neste dispositivo.');
    } localStorage.removeItem(draftIdentityKey); setUser(null); setCollection([]); setOutbox([]); navigate('feed'); if (navigator.onLine)
        await refresh(); }
    async function interact(p: Post, kind: 'like' | 'save') { if (!user) {
        requireLogin();
        return;
    } setActiveAction(p.id + kind); try {
        await send('posts/' + p.id + '/' + kind, { active: kind === 'like' ? !p.liked : !p.saved });
        await refresh();
    }
    catch (e) {
        toast.error((e as Error).message);
    }
    finally {
        setActiveAction('');
    } }
    async function discover(id: string, answer: number) {
        const r = await send('game/discover', { species_id: id, answer });
        setGame(r.game);
        return { earned: r.earned, fact: r.fact };
    }
    async function claimMission(id: string) {
        if (!user) { requireLogin(); return; }
        try { const r = await send('game/claim', { mission_id: id }); setGame(r.game); toast.success(r.earned ? '+' + r.earned + ' XP! Missão resgatada.' : 'Esta recompensa já foi resgatada.'); }
        catch (e) { toast.error((e as Error).message); }
    }
    async function sharePost(p: Post) {
        const url = location.origin + '/?post=' + encodeURIComponent(p.id);
        try { if (navigator.share) await navigator.share({ title: p.title + ' · Extinction1', url }); else { await navigator.clipboard.writeText(url); toast.success('Link da descoberta copiado.'); } }
        catch (e) { if ((e as Error).name !== 'AbortError') toast.error('Não foi possível compartilhar. Abra a publicação e tente novamente.'); }
    }
    async function loadMore() { setActiveAction('more'); try {
        const r = await api('feed?offset=' + posts.length);
        setPosts(x => [...x, ...r.posts.filter((p: Post) => !x.some(n => n.id === p.id))]);
        setMore(r.more);
    }
    catch (e) {
        toast.error((e as Error).message);
    }
    finally {
        setActiveAction('');
    } }
    async function completed(publishedId?: string) {
        setNewPost(false);
        try {
            if (navigator.onLine) await refresh();
            if (publishedId) setPost((await api('posts/' + publishedId)).post);
        } catch (error) {
            setLoadError((error as Error).message);
        }
        if (user) setOutbox(await drafts(user.id));
    }
    async function queued() { if (user)
        setOutbox(await drafts(user.id)); }
    async function openNotice(n: any) { setBell(false); if (n.post_id) {
        const existing = [...posts, ...collection].find(p => p.id === n.post_id);
        if (existing)
            setPost(existing);
        else
            try {
                const r = await api('posts/' + n.post_id);
                setPost(r.post);
            }
            catch (e) {
                toast.error((e as Error).message);
            }
    } await send('notifications', { id: n.id }); await refresh(); }
    async function saveEdit(e: FormEvent<HTMLFormElement>) { e.preventDefault(); if (!editing)
        return; setActiveAction('edit'); setActionError(''); try {
        await send('posts/' + editing.id, Object.fromEntries(new FormData(e.currentTarget)), 'PATCH');
        setEditing(null);
        await refresh();
        toast.success('Publicação atualizada.');
    }
    catch (e) {
        setActionError((e as Error).message);
    }
    finally {
        setActiveAction('');
    } }
    async function removePost() { if (!deleting)
        return; setActiveAction('delete'); setActionError(''); try {
        await send('posts/' + deleting.id, {}, 'DELETE');
        setPosts(x => x.filter(p => p.id !== deleting.id));
        setCollection(x => x.filter(p => p.id !== deleting.id));
        if (post?.id === deleting.id)
            setPost(null);
        setDeleting(null);
        await refresh();
        toast.success('Publicação excluída.');
    }
    catch (e) {
        setActionError((e as Error).message);
    }
    finally {
        setActiveAction('');
    } }
    async function report(e: FormEvent<HTMLFormElement>) { e.preventDefault(); if (!reporting)
        return; setActiveAction('report'); setActionError(''); try {
        await send('posts/' + reporting.id + '/report', Object.fromEntries(new FormData(e.currentTarget)));
        setReporting(null);
        toast.success('Relato enviado para análise.');
    }
    catch (e) {
        setActionError((e as Error).message);
    }
    finally {
        setActiveAction('');
    } }
    function postActions(p: Post) { return <DropdownMenu><DropdownMenuTrigger asChild><Button size="icon" variant="ghost" aria-label={'Opções de ' + p.title}><MoreHorizontal size={19}/></Button></DropdownMenuTrigger><DropdownMenuContent align="end">{p.author_id === user?.id && <DropdownMenuItem onSelect={() => { setEditing(p); setActionError(''); }}><Pencil />Editar publicação</DropdownMenuItem>}{(p.author_id === user?.id || user?.role === 'ADMIN') && <DropdownMenuItem onSelect={() => { setDeleting(p); setActionError(''); }}><Trash2 />Excluir publicação</DropdownMenuItem>}<DropdownMenuItem onSelect={() => { if (!user) {
        requireLogin();
        return;
    } setReporting(p); setActionError(''); }}><Flag />Reportar publicação</DropdownMenuItem></DropdownMenuContent></DropdownMenu>; }
    function card(p: Post, compact = false) {
        const s = species.find(s => s.id === p.species_ids[0]);
        return <article key={p.id} className={'post-card social-post '+(compact ? 'compact-card' : '')}>
          <div className="post-author"><span className="post-avatar-ring"><Avatar name={p.author_name} src={p.author_avatar}/></span><div><strong>{p.author_name}{['CIENTISTA','ADMIN'].includes(p.author_role) && <CheckCircle2 size={13}/>}</strong>{p.meeting_location && <span><MapPin size={11}/>{p.meeting_location}</span>}</div><span className="post-time">{new Date(p.observed_at).toLocaleDateString('pt-BR',{day:'2-digit',month:'short'})}</span>{postActions(p)}</div>
          <button className="post-photo-button" onClick={() => setPost(p)} aria-label={'Abrir avistamento: '+p.title}><Photo src={p.image} alt={s?.common || p.title}/><span className="post-photo-tag"><Leaf size={13}/>{s?.biome || 'Uma descoberta'}</span>{!!p.is_demo && <span className="post-sample-tag">Exemplo fictício</span>}{s && <span className="photo-species"><small>ENCONTROS QUE CONECTAM</small>{s.common}<em>{s.scientific}</em></span>}</button>
          <div className="post-bottom"><button aria-label={(p.liked ? 'Descurtir ' : 'Curtir ')+p.title} aria-pressed={p.liked} className={p.liked ? 'liked' : ''} disabled={activeAction === p.id+'like'} onClick={() => interact(p,'like')}><Heart size={23} fill={p.liked ? 'currentColor' : 'none'}/><span>{p.likes}</span></button><button aria-label={'Comentários de '+p.title} onClick={() => setPost(p)}><MessageCircle size={23}/><span>{p.comments_count}</span></button><button aria-label={'Compartilhar '+p.title} onClick={() => void sharePost(p)}><Send size={22}/></button><button aria-label={(p.saved ? 'Remover dos salvos: ' : 'Salvar: ')+p.title} aria-pressed={p.saved} className={'post-save '+(p.saved ? 'saved' : '')} disabled={activeAction === p.id+'save'} onClick={() => interact(p,'save')}><Bookmark size={23} fill={p.saved ? 'currentColor' : 'none'}/></button></div>
          <div className="post-body"><button className="title-link" onClick={() => setPost(p)}><h3>{p.title}</h3></button><p><strong>{p.author_name.split(' ')[0]}</strong> {p.description}</p><div className="post-status-line">{p.validated_by ? <span className="validated"><CheckCircle2 size={13}/>Identificação validada</span> : s && <span className="pending">Espécie sugerida</span>}{s && <button onClick={() => setEncounter(s)}><Sparkles size={13}/>Desbloquear carta<ArrowUpRight size={13}/></button>}</div><button className="view-comments" onClick={() => setPost(p)}>{p.comments_count ? 'Ver os '+p.comments_count+' comentários' : 'Compartilhe seu olhar nos comentários…'}</button></div>
        </article>;
    }
    const items = [...navigation, ...(user && ['ADMIN', 'CIENTISTA'].includes(user.role) ? [{ id: 'revisoes', label: 'Validar registros', icon: ShieldCheck }] : []), ...(user?.role === 'ADMIN' ? [{ id: 'admin', label: 'Administração', icon: SlidersHorizontal }] : [])];
    const tools = <div className="filter-row"><Choice label="Categoria" value={category} onChange={setCategory} options={[['all', 'Todas as espécies'], ['Mamíferos', 'Mamíferos'], ['Aves', 'Aves'], ['Plantas', 'Plantas']]}/><Choice label="Conservação" value={risk} onChange={setRisk} options={[['all', 'Todos os níveis'], ...Object.entries(risks).map(([k, v]) => [k, v] as [
            string,
            string
        ])]}/><Button variant="outline" onClick={() => setFilters(!filters)} aria-expanded={filters}><SlidersHorizontal size={16}/>Filtros{[state !== 'all', !!place, !!from, !!to, validated].filter(Boolean).length > 0 && <span className="filter-number">{[state !== 'all', !!place, !!from, !!to, validated].filter(Boolean).length}</span>}</Button>{(q || category !== 'all' || risk !== 'all' || state !== 'all' || place || from || to || validated) && <button className="text-button" onClick={clearFilters}>Limpar</button>}<span className="results-count">{view === 'enciclopedia' ? shownSpecies.length : view === 'catalogo' ? catalogPosts.length : filtered.length} resultados</span></div>;
    const filterPanel = filters && <section className="extra-filters panel" aria-label="Filtros de avistamentos"><Choice label="Estado" value={state} onChange={setState} options={[['all', 'Todos os estados'], ...Array.from(new Set(posts.flatMap(p => p.state ? [p.state] : []))).sort().map(s => [s, s] as [
            string,
            string
        ])]}/><label>Local do encontro<Input value={place} onChange={e => setPlace(e.target.value)} placeholder="Busque por um lugar"/></label><label>A partir de<Input type="date" value={from} onChange={e => setFrom(e.target.value)}/></label><label>Até<Input type="date" value={to} onChange={e => setTo(e.target.value)}/></label><label className="check-label"><Checkbox checked={validated} onCheckedChange={v => setValidated(v === true)}/>Somente validados</label></section>;
    const empty = (message = 'Nenhum registro corresponde à sua busca.') => <section className="empty-state"><Search size={30}/><h3>{message}</h3><p>Experimente outro nome, local ou nível de conservação.</p><Button variant="outline" onClick={clearFilters}>Limpar filtros</Button></section>;
    const speciesCards = <div className="species-grid">{shownSpecies.map((s, i) => <button key={s.id} className="species-card" onClick={() => setSpeciesOpen(s)}><div className="species-photo"><Photo src={s.photo} alt={s.common}/><span className="species-number">{String(i + 1).padStart(2, '0')}</span></div><div className="species-card-body"><Risk code={s.risk}/><h3>{s.common}</h3><em>{s.scientific}</em><div className="species-meta"><span>{s.biome}</span><span>{s.category}</span></div></div></button>)}</div>;
    const outboxPanel = <section className="panel outbox"><div className="spread"><h3><CloudUpload size={18}/>Aguardando conexão</h3><span>{outbox.length}/100</span></div>{outbox.length ? <><p className="muted">Os registros abaixo serão enviados automaticamente quando a conexão voltar e sua conta estiver ativa.</p>{outbox.map(d => <div key={d.id} className="draft-row"><div><strong>{d.values.title}</strong><small>{[draftLocation(d), dateText(d.created_at)].filter(Boolean).join(' · ')}</small>{d.error && <p className="form-error">{d.error}</p>}</div><Button variant="ghost" size="icon" aria-label={'Excluir rascunho: ' + d.values.title} onClick={async () => { await deleteDraft(d.id); void queued(); }}><Trash2 size={17}/></Button></div>)}<Button variant="outline" onClick={runSync} disabled={!online || syncing}>{syncing ? 'Sincronizando…' : 'Sincronizar agora'}</Button></> : <p className="muted">Nenhum registro pendente neste dispositivo.</p>}</section>;
    const sideContent = <aside className="context-column"><section className="panel community-note"><Leaf size={26}/><h3>Cada registro conta.</h3><p>Compartilhe fotos e observações sobre a biodiversidade.</p><Button className="main-btn" onClick={() => user ? setNewPost(true) : requireLogin()}><Plus size={16}/>Registrar descoberta</Button></section><section className="panel"><div className="spread"><h3>Conheça uma espécie</h3><BookOpen size={18}/></div>{species[0] && <button className="featured-species" onClick={() => setSpeciesOpen(species.find(s => s.id === 'mico') || species[0])}><Photo src="/species/mico.jpg" alt="Mico-leão-dourado"/><h3>Mico-leão-dourado</h3><em>Leontopithecus rosalia</em><Risk code={species.find(s => s.id === 'mico')?.risk || 'EN'}/></button>}</section><p className="reference-note">Fotos e fichas de referência. Os registros iniciais com a marca “Exemplo” são fictícios.</p></aside>;
    function content() {
        if (view === 'inicio') return <SocialHome posts={filtered} species={species} user={user} game={game} onNavigate={navigate} onRegister={()=>user?setNewPost(true):requireLogin()} onEncounter={setEncounter} onClaim={claimMission} renderPost={card}/>;
        if (view === 'colecao') return <CollectionView species={species} game={game} user={user} onEncounter={setEncounter} onNavigate={navigate}/>;
        if (view === 'missoes') return <MissionsView game={game} user={user} onClaim={claimMission} onNavigate={navigate}/>;
        if (view === 'perfil')
            return <Profile user={user} onRefresh={refresh} onRequire={requireLogin} stats={stats}/>;
        if (view === 'campo')
            return <div className="field-layout"><section className="panel capture-panel"><div className="panel-heading"><Camera size={22}/><h2>Registrar avistamento</h2><span>NOVO REGISTRO</span></div><PostForm user={user} species={species} onRequire={requireLogin} onDone={completed} onQueued={() => void queued()}/></section><aside className="field-aside"><div className="field-image"><Photo src="/species/guara.jpg" alt="Lobo-guará no seu ambiente"/><div><span>CERRADO BRASILEIRO</span><h2>A natureza deixa pistas.<br />Registre as suas.</h2></div></div>{outboxPanel}<section className="panel"><h3>Seu caderno</h3><div className="field-stats"><div><strong>{stats.posts}</strong><span>registros</span></div><div><strong>{stats.species}</strong><span>espécies sugeridas</span></div></div><Button variant="outline" onClick={() => navigate('catalogo')}>Ver meu catálogo</Button></section></aside></div>;
        if (view === 'enciclopedia')
            return <>{tools}{filterPanel}{shownSpecies.length ? speciesCards : empty('Nenhuma espécie encontrada.')}<p className="reference-note">Categorias de conservação globais de referência (IUCN via iNaturalist). Consulte as fontes na ficha de cada espécie; avaliações nacionais podem ser diferentes.</p></>;
        if (view === 'mapa') return <>{tools}{filterPanel}<ExploreView posts={mapPosts} species={species} onPost={setPost} onEncounter={setEncounter} focus={mapFocus}/></>;
        if (view === 'catalogo')
            return user ? <><Tabs value={collectionTab} onValueChange={setCollectionTab}><TabsList><TabsTrigger value="mine">Meus registros · {personal.length}</TabsTrigger><TabsTrigger value="saved">Salvos · {saved.length}</TabsTrigger></TabsList></Tabs>{tools}{filterPanel}{catalogPosts.length ? <div className="posts-grid">{catalogPosts.map(p => card(p, true))}</div> : <section className="empty-state"><Bookmark size={30}/><h3>{collectionTab === 'saved' ? 'Suas descobertas favoritas ficam aqui.' : 'Seu catálogo começa com uma descoberta.'}</h3><p>{collectionTab === 'saved' ? 'Use o marcador nas publicações para guardá-las.' : 'Publique uma observação ou preencha um exemplo para testar.'}</p><Button className="main-btn" onClick={() => setNewPost(true)}>Registrar avistamento</Button></section>}</> : <section className="signed-empty"><Bookmark size={32}/><h2>Guarde suas descobertas</h2><p>Entre para ver seu catálogo e suas publicações salvas.</p><Button className="main-btn" onClick={requireLogin}>Entrar</Button></section>;
        if (view === 'ranking')
            return <section className="panel ranking-panel"><div className="ranking-intro"><Trophy size={34}/><div><h2>Contribuições confirmadas</h2><p>Somente avistamentos validados por especialistas contam para a classificação.</p></div></div><Table><TableHeader><TableRow><TableHead>Posição</TableHead><TableHead>Observador</TableHead><TableHead>Perfil</TableHead><TableHead>Registros validados</TableHead></TableRow></TableHeader><TableBody>{ranking.map((r, i) => <TableRow key={r.id}><TableCell><span className={'rank-place rank-' + i}>{String(i + 1).padStart(2, '0')}</span></TableCell><TableCell><div className="rank-person"><Avatar name={r.name} src={r.avatar}/><strong>{r.name}</strong>{r.is_demo ? <small>Exemplo</small> : null}</div></TableCell><TableCell>{r.role === 'ADMIN' ? 'Administrador' : r.role === 'CIENTISTA' ? 'Especialista' : 'Observador'}</TableCell><TableCell><strong>{r.count}</strong></TableCell></TableRow>)}</TableBody></Table>{!ranking.length && empty('Ainda não há registros validados.')}</section>;
        if (view === 'admin')
            return user?.role === 'ADMIN' ? <div className="admin-grid"><section className="panel"><h2>Solicitações de especialista</h2><p className="muted">Confira a comprovação antes de conceder o selo.</p>{requests.length ? requests.map(r => <div key={r.id} className="admin-item"><strong>{r.name}</strong><small>{r.email} · {r.status === 'pending' ? 'Em análise' : r.status === 'approved' ? 'Aprovada' : 'Recusada'}</small><p>{r.proof}</p>{r.status === 'pending' && <div className="form-actions">{[true, false].map(approve => <Button key={String(approve)} variant={approve ? 'default' : 'outline'} onClick={async () => { try {
                await send('admin/expert', { id: r.id, approve });
                const x = await api('admin');
                setRequests(x.requests);
                await refresh();
                toast.success('Decisão registrada.');
            }
            catch (e) {
                toast.error((e as Error).message);
            } }}>{approve ? 'Aprovar' : 'Recusar'}</Button>)}</div>}</div>) : <p className="muted">Nenhuma solicitação.</p>}</section><aside className="form-stack"><section className="panel"><h3>Referências científicas</h3><p className="muted">Atualize as categorias globais a partir da fonte científica.</p><Button variant="outline" disabled={activeAction === 'sync-species'} onClick={async () => { setActiveAction('sync-species'); try {
                const r = await send('admin/sync', {});
                await refresh();
                toast.success(r.updated + ' espécies atualizadas.');
            }
            catch (e) {
                toast.error((e as Error).message);
            }
            finally {
                setActiveAction('');
            } }}><RefreshCw size={16}/>{activeAction === 'sync-species' ? 'Consultando…' : 'Atualizar conservação'}</Button></section><section className="panel"><h3>Relatos da comunidade</h3>{reports.length ? reports.map(r => <button className="admin-item report-item" key={r.id} onClick={async () => { const x = await api('posts/' + r.post_id); setPost(x.post); }}><strong>{r.title}</strong><small>{r.name}</small><p>{r.reason}</p></button>) : <p className="muted">Nenhum relato recebido.</p>}</section></aside></div> : <section className="empty-state"><ShieldCheck /><h3>Acesso reservado à administração.</h3></section>;
        const rows = view === 'revisoes' ? filtered.filter(p => !p.validated_by) : filtered;
        if (view === 'revisoes' && !user?.role.match(/ADMIN|CIENTISTA/))
            return <section className="empty-state"><ShieldCheck /><h3>Entre com um perfil de especialista para validar registros.</h3></section>;
        return <>{tools}{filterPanel}<div className="feed-layout"><div className="feed-list">{rows.length ? rows.map(p => card(p)) : empty()}{more && <Button variant="outline" onClick={loadMore} disabled={activeAction === 'more'}>Carregar mais avistamentos</Button>}</div>{sideContent}</div></>;
    }
    const unread = notices.filter(n => !n.is_read).length;
    useEffect(() => { const context = (document as any).modelContext; if (!context?.registerTool)
        return; const lifecycle = new AbortController(); const register = (tool: any) => { try {
        Promise.resolve(context.registerTool(tool, { signal: lifecycle.signal })).catch(() => { });
    }
    catch { } }; register({ name: 'bioelo_search', title: 'Buscar no Extinction1', description: 'Aplica a pesquisa visível a avistamentos ou espécies.', inputSchema: { type: 'object', properties: { query: { type: 'string' }, view: { type: 'string', enum: ['feed', 'mapa', 'enciclopedia', 'catalogo'] } }, required: ['query'], additionalProperties: false }, annotations: { readOnlyHint: false }, execute(input: any) { if (!input || typeof input.query !== 'string' || input.query.length > 200 || Object.keys(input).some(k => !['query', 'view'].includes(k)) || (input.view && !['feed', 'mapa', 'enciclopedia', 'catalogo'].includes(input.view)))
            throw new Error('Pesquisa inválida.'); setQ(input.query); if (input.view)
            navigate(input.view); return { query: input.query, view: input.view || view }; } }); register({ name: 'bioelo_start_sighting', title: 'Começar avistamento', description: 'Abre o formulário de avistamento; não publica o registro.', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, annotations: { readOnlyHint: false }, execute(input: any) { if (!input || Object.keys(input).length)
            throw new Error('Este comando não aceita parâmetros.'); if (!user) {
            requireLogin();
            return { status: 'login_required' };
        } setNewPost(true); return { status: 'form_open' }; } }); return () => lifecycle.abort(); }, [user, view]);
    return <Tabs value={view} onValueChange={navigate} className={'bio-root theme-comunidade unified-app extinction-social area-' + view}><SidebarProvider style={{ '--sidebar-width': '224px' } as CSSProperties}><Sidebar className="community-sidebar"><SidebarHeader><Brand /><span className="version-label">ENCONTRE. CONECTE. PRESERVE.</span></SidebarHeader><SidebarContent><SidebarGroup><SidebarGroupContent><SidebarMenu>{items.map(x => <SidebarMenuItem key={x.id}><SidebarMenuButton isActive={view === x.id} onClick={() => navigate(x.id)}><x.icon size={20}/><span>{x.label}</span>{x.id === 'missoes' && !!game?.missions.some(m => m.ready && !m.claimed) && <i className="nav-mission-dot"/>}</SidebarMenuButton></SidebarMenuItem>)}</SidebarMenu></SidebarGroupContent></SidebarGroup></SidebarContent><SidebarFooter><button className="sidebar-expedition" onClick={() => navigate('mapa')}><Compass size={23}/><span><small>VÁ ALÉM DO FEED</small><strong>O mundo te espera.</strong></span><ArrowUpRight size={16}/></button>{user && <button className="user-rail" onClick={() => navigate('perfil')}><Avatar name={user.name} src={user.avatar}/><span><strong>{user.name}</strong><small>Nível {game?.level || 1} · {game?.xp || 0} XP</small></span></button>}</SidebarFooter></Sidebar>
    <div className="app-surface"><header className="app-header"><div className="header-brand"><SidebarTrigger className="mobile-menu"/><Brand /><span className="header-label">Descubra. Compartilhe. Conecte.</span></div><label className="global-search"><Search size={18}/><Input value={q} onChange={e => setQ(e.target.value)} aria-label="Buscar espécies, avistamentos ou locais" placeholder="Buscar espécie, descoberta ou local" onKeyDown={e=>{if(e.key==='Enter')navigate(view==='enciclopedia'?'enciclopedia':'feed');}}/>{q && <button aria-label="Limpar pesquisa" onClick={() => setQ('')}><X size={16}/></button>}</label><div className="header-actions"><button className="header-xp" onClick={() => navigate('missoes')} aria-label={'Nível '+(game?.level || 1)+', '+(game?.xp || 0)+' XP. Abrir missões'}><Zap size={15}/><b>{game?.xp || 0}</b><span>XP</span></button><InstallApp /><Button variant="ghost" size="icon" aria-label={'Notificações' + (unread ? ' · ' + unread + ' não lidas' : '')} onClick={() => user ? setBell(true) : requireLogin()}><Bell size={20}/>{unread > 0 && <span className="notice-count">{unread}</span>}</Button>{user ? <DropdownMenu><DropdownMenuTrigger asChild><button className="profile-menu" aria-label="Abrir menu de conta"><Avatar name={user.name} src={user.avatar}/><ChevronDown size={14}/></button></DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuItem onSelect={() => navigate('perfil')}><UserRound />Meu perfil</DropdownMenuItem><DropdownMenuItem onSelect={() => void logout()}><LogOut />Sair da conta</DropdownMenuItem></DropdownMenuContent></DropdownMenu> : <Button variant="outline" onClick={requireLogin}>Entrar</Button>}</div></header>
    <main className="main-content">{!online && <div className="connection-banner"><WifiOff size={17}/><span>Sem conexão · novos registros serão guardados neste dispositivo.</span></div>}<div className="page-intro"><div><p className="eyebrow">{view === 'campo' ? 'EXPEDIÇÃO / REGISTRAR / CONSERVAR' : view === 'enciclopedia' ? 'ACERVO / BIBLIOTECA DA BIODIVERSIDADE' : view === 'mapa' ? 'ATLAS / OBSERVATÓRIO DA BIODIVERSIDADE' : 'UM OLHAR PARA A NATUREZA'}</p><h1>{headings[view] || 'Extinction1'}</h1><p>{view === 'feed' ? 'Novos olhares sobre a biodiversidade brasileira.' : view === 'mapa' ? 'Explore os avistamentos e encontre a natureza perto de você.' : view === 'enciclopedia' ? 'Fauna e flora brasileiras, com informação para observar melhor.' : view === 'campo' ? 'Registre o que você encontrou na natureza.' : view === 'catalogo' ? 'Uma coleção que cresce a cada encontro com a natureza.' : view === 'ranking' ? 'Conhecimento construído em comunidade.' : view === 'revisoes' ? 'Revise as espécies observadas.' : ''}</p></div>{!['inicio', 'campo', 'perfil', 'admin'].includes(view) && <Button className="main-btn new-sighting" onClick={() => user ? setNewPost(true) : requireLogin()}><Plus size={18}/>Registrar avistamento</Button>}</div>{view === 'mapa' && <div className="atlas-metrics"><div><span>REGISTROS VISÍVEIS</span><strong>{mapPosts.length.toString().padStart(2, '0')}</strong></div><div><span>ESPÉCIES REPRESENTADAS</span><strong>{new Set(mapPosts.flatMap(p => p.species_ids)).size.toString().padStart(2, '0')}</strong></div><div><span>ESTADOS NOS RESULTADOS</span><strong>{new Set(mapPosts.flatMap(p => p.state ? [p.state] : [])).size.toString().padStart(2, '0')}</strong></div><div className="atlas-note"><MapPin size={20}/><p>Explore os pontos.<br />Clique para ver cada registro.</p></div></div>}{loadError && <div className="data-error" role="alert"><p>{loadError}</p>{online && <Button variant="outline" onClick={() => { setLoading(true); void refresh().catch(e => setLoadError(e.message)).finally(() => setLoading(false)); }}>Tentar novamente</Button>}</div>}{loading ? <div className="app-loading"><Loader2 className="spin"/><p>Carregando descobertas…</p></div> : <TabsContent value={view} className="view-content">{content()}</TabsContent>}<footer className="app-footer"><span>Extinction1 · Colecione encontros. Preserve a vida.</span><span>Registros marcados como “Exemplo” são fictícios.</span></footer></main><nav className="mobile-dock" aria-label="Navegação principal no celular">{[{id:'inicio',label:'Feed',icon:Home},{id:'mapa',label:'Explorar',icon:Compass},{id:'campo',label:'Registrar',icon:Plus},{id:'colecao',label:'Coleção',icon:Layers},{id:'perfil',label:'Perfil',icon:UserRound}].map(x => <button key={x.id} className={(view === x.id ? 'active ' : '')+(x.id === 'campo' ? 'dock-capture' : '')} aria-current={view === x.id ? 'page' : undefined} onClick={() => navigate(x.id)}><span><x.icon size={23}/></span><small>{x.label}</small></button>)}</nav></div></SidebarProvider>{encounter && <EncounterDialog key={encounter.id} species={encounter} game={game} user={user} onClose={() => setEncounter(null)} onRequire={requireLogin} onDiscover={discover} onSpecies={() => {setEncounter(null);setSpeciesOpen(encounter);}} onNavigate={navigate}/>}<AuthDialog open={auth} onOpenChange={setAuth} onSigned={refresh} resetToken={resetToken}/><Dialog open={newPost} onOpenChange={setNewPost}><DialogContent className="bio-dialog wide-dialog"><DialogHeader><DialogTitle>Registrar avistamento</DialogTitle><DialogDescription>Compartilhe uma foto e a data da sua descoberta.</DialogDescription></DialogHeader><PostForm user={user} species={species} onRequire={requireLogin} onDone={completed} onQueued={() => void queued()}/></DialogContent></Dialog><Dialog open={!!post} onOpenChange={v => !v && setPost(null)}><DialogContent className="bio-dialog detail-dialog">{post && <PostDetails key={post.id} post={post} species={species} user={user} onRequire={requireLogin} onRefresh={refresh} onSpecies={s => { setPost(null); setSpeciesOpen(s); }} actions={postActions(post)}/>}</DialogContent></Dialog><Sheet open={!!speciesOpen} onOpenChange={v => !v && setSpeciesOpen(null)}><SheetContent className="bio-sheet species-sheet">{speciesOpen && <><SheetHeader><SheetTitle>{speciesOpen.common}</SheetTitle><SheetDescription><em>{speciesOpen.scientific}</em></SheetDescription></SheetHeader><Photo src={speciesOpen.photo} alt={speciesOpen.common}/><div className="sheet-body"><Risk code={speciesOpen.risk}/><p>{speciesOpen.description}</p><dl><dt>Categoria</dt><dd>{speciesOpen.category}</dd><dt>Bioma de referência</dt><dd>{speciesOpen.biome}</dd><dt>Habitat</dt><dd>{speciesOpen.habitat}</dd>{referenceDate && referenceDateText && <><dt>Data de referência</dt><dd><time dateTime={referenceDate}>{referenceDateText}</time></dd></>}<dt>Principais ameaças</dt><dd>{speciesOpen.threats}</dd><dt>Como observar</dt><dd>{speciesOpen.tips}</dd></dl><a href={speciesOpen.source} target="_blank" rel="noopener noreferrer" className="source-link"><ExternalLink size={16}/>Consultar fonte científica</a><small className="photo-credit">{speciesOpen.credit || 'Fotografia: consulte os créditos das imagens.'}</small><a href="/species/credits.json" target="_blank" rel="noopener noreferrer" className="text-button">Créditos das fotografias</a><Button variant="outline" onClick={() => { setSpeciesOpen(null); setQ(speciesOpen.scientific); setCategory('all'); setRisk('all'); setState('all'); setPlace(''); navigate('mapa'); }}>Ver registros no mapa</Button><p className="reference-note">A ficha apresenta informação de referência. Não é uma confirmação automática da espécie em uma fotografia.</p></div></>}</SheetContent></Sheet><Sheet open={bell} onOpenChange={setBell}><SheetContent className="bio-sheet"><SheetHeader><SheetTitle>Suas notificações</SheetTitle><SheetDescription>Atualizações das suas publicações e do seu perfil.</SheetDescription></SheetHeader><div className="sheet-body">{notices.length ? notices.map(n => <button className={'notification ' + (!n.is_read ? 'unread' : '')} key={n.id} onClick={() => void openNotice(n)}><Bell size={18}/><div><p>{n.message}</p><small>{dateText(n.created_at)}</small></div></button>) : <p className="muted">Você ainda não recebeu notificações.</p>}</div></SheetContent></Sheet><Dialog open={!!editing} onOpenChange={v => !v && setEditing(null)}><DialogContent className="bio-dialog"><DialogHeader><DialogTitle>Editar publicação</DialogTitle><DialogDescription>Alterações deixam o registro disponível para nova revisão.</DialogDescription></DialogHeader>{editing && <form className="form-stack" onSubmit={saveEdit}><label>Título<Input name="title" defaultValue={editing.title} maxLength={150} required/></label><label>Observações<Textarea name="description" defaultValue={editing.description} maxLength={2000}/></label><label>Local do encontro <span className="muted">· opcional</span><Input name="meeting_location" defaultValue={editing.meeting_location ?? ''} maxLength={meetingLocationMaxLength}/></label>{actionError && <p className="form-error" role="alert">{actionError}</p>}<Button className="main-btn" disabled={activeAction === 'edit'}>Salvar publicação</Button></form>}</DialogContent></Dialog><AlertDialog open={!!deleting} onOpenChange={v => !v && setDeleting(null)}><AlertDialogContent className="bio-dialog"><AlertDialogTitle>Excluir este avistamento?</AlertDialogTitle><AlertDialogDescription>A foto e as interações desta publicação serão removidas. Esta ação não pode ser desfeita.</AlertDialogDescription>{actionError && <p className="form-error" role="alert">{actionError}</p>}<AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction className="danger-btn" disabled={activeAction === 'delete'} onClick={e => { e.preventDefault(); void removePost(); }}>Excluir avistamento</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog><Dialog open={!!reporting} onOpenChange={v => !v && setReporting(null)}><DialogContent className="bio-dialog"><DialogHeader><DialogTitle>Reportar publicação</DialogTitle><DialogDescription>Explique o problema para ajudar a administração a conferir o registro.</DialogDescription></DialogHeader><form onSubmit={report} className="form-stack"><label>Motivo<Textarea name="reason" minLength={5} maxLength={500} required/></label>{actionError && <p className="form-error" role="alert">{actionError}</p>}<Button className="main-btn" disabled={activeAction === 'report'}>Enviar relato</Button></form></DialogContent></Dialog><Toaster position="bottom-right" theme="light"/></Tabs>;
}
function PostDetails({ post, species, user, onRequire, onRefresh, onSpecies, actions }: {
    post: Post;
    species: Species[];
    user: Person | null;
    onRequire: () => void;
    onRefresh: () => Promise<void>;
    onSpecies: (s: Species) => void;
    actions: React.ReactNode;
}) {
    const [comments, setComments] = useState<Comment[]>([]);
    const [body, setBody] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [ids, setIds] = useState(post.species_ids);
    const [geoApproved, setGeoApproved] = useState(post.geo_status === 'ok');
    useEffect(() => { let cancelled = false; void api('posts/' + post.id + '/comments').then(r => !cancelled && setComments(r.comments)).catch(e => !cancelled && setError(e.message)); return () => { cancelled = true; }; }, [post.id, post.comments_count]);
    async function comment(e: FormEvent) { e.preventDefault(); if (!user) {
        onRequire();
        return;
    } setBusy(true); setError(''); try {
        await send('posts/' + post.id + '/comments', { body });
        setBody('');
        await onRefresh();
    }
    catch (e) {
        setError((e as Error).message);
    }
    finally {
        setBusy(false);
    } }
    async function validate() { setBusy(true); try {
        await send('posts/' + post.id + '/validate', { species_ids: ids, ...(post.map_point ? { geo_approved: geoApproved } : {}) });
        await onRefresh();
        toast.success(ids.length ? 'Identificação validada.' : 'Identificação removida para revisão.');
    }
    catch (e) {
        setError((e as Error).message);
    }
    finally {
        setBusy(false);
    } }
    const inference = post.image_inference;
    const automaticSpecies = inference?.species_id ? species.find(entry => entry.id === inference.species_id) : undefined;
    const score = inference?.confidence != null
        ? new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 2 }).format(inference.confidence)
        : null;
    return <><DialogHeader><div className="spread"><DialogTitle>{post.title}</DialogTitle>{actions}</div><DialogDescription>{[post.meeting_location, dateText(post.observed_at)].filter(Boolean).join(' · ')}{post.is_demo ? ' · Exemplo fictício' : ''}</DialogDescription></DialogHeader><Photo className="detail-photo" src={post.image} alt={post.title}/><div className="detail-content"><div className="post-author"><Avatar name={post.author_name} src={post.author_avatar}/><div><strong>{post.author_name}</strong><span>{post.author_role === 'CIENTISTA' ? 'Especialista' : post.author_role === 'ADMIN' ? 'Administrador' : 'Observador'}</span></div>{post.validated_by && <span className="validated"><CheckCircle2 size={15}/>Validado</span>}</div><p>{post.description}</p>{inference && <section className="info-note image-inference" aria-label="Resultado da sugestão automática">
        <strong>{inference.status === 'linked' ? 'Vínculo automático registrado' : 'Identificação pendente'}</strong>
        <p>{automaticSpecies ? automaticSpecies.common : inference.label?.split(',')[0]}</p>
        {score && <p>Escore do modelo {score} · limiar de 70%</p>}
        {inference.reason === 'unavailable' && <p>O modelo ficou indisponível. O avistamento foi salvo.</p>}
        {inference.reason === 'outside_catalog' && <p>A classe devolvida está fora do escopo da avaliação.</p>}
        {inference.reason === 'low_score' && <p>O escore ficou abaixo de 70%.</p>}
    </section>}<div className="detail-species">{post.species_ids.length ? post.species_ids.map(id => { const s = species.find(s => s.id === id); return s ? <button key={id} onClick={() => onSpecies(s)}><BookOpen size={17}/><span><strong>{s.common}</strong><em>{s.scientific}</em></span><Risk code={s.risk}/></button> : null; }) : <p className="info-note">Sem espécie informada.</p>}</div>{isMappedPost(post) && <div className="detail-map"><BioMap posts={[post]} species={species} onSelect={() => { }} focus={post.map_point}/></div>}{user && ['ADMIN', 'CIENTISTA'].includes(user.role) && <section className="validation-panel"><h3><ShieldCheck size={18}/>Revisão científica</h3><div className="species-checks">{species.map(s => <label className="check-label" key={s.id}><Checkbox checked={ids.includes(s.id)} onCheckedChange={v => setIds(x => v ? [...x, s.id] : x.filter(k => k !== s.id))}/>{s.common}</label>)}</div>{post.map_point && <label className="check-label"><Checkbox checked={geoApproved} onCheckedChange={v => setGeoApproved(v === true)}/>Conferi a localização no mapa</label>}<Button variant="outline" disabled={busy} onClick={validate}>{ids.length ? 'Confirmar identificação' : 'Remover identificação'}</Button></section>}<div className="comments-section"><h3>Comentários · {comments.length}</h3>{comments.map(c => <article className="comment" key={c.id}><Avatar name={c.name} src={c.avatar}/><div><strong>{c.name}</strong><p>{c.body}</p><small>{dateText(c.created_at)}</small></div></article>)}{!comments.length && <p className="muted">Comece a conversa sobre esta descoberta.</p>}<form className="comment-form" onSubmit={comment}><label className="sr-only" htmlFor="new-comment">Escrever comentário</label><Input id="new-comment" value={body} onChange={e => setBody(e.target.value)} maxLength={1000} placeholder="Compartilhe uma observação…" required/><Button className="main-btn" disabled={busy}>Comentar</Button></form></div>{error && <p className="form-error" role="alert">{error}</p>}</div></>;
}
