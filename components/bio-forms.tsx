'use client';
import { appConfig } from '@/lib/app-config';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Camera, Upload, Save, Leaf, Lock, LogIn, ImagePlus, CheckCircle2 } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogContent, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from '@/components/ui/alert-dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { type Person, type Species } from '@/lib/catalog';
import { meetingLocationMaxLength } from '@/lib/sighting-location';
import { send, sendPhotoForm, saveDraft, draftForm, type Draft } from '@/lib/client';
import { Avatar, Choice, Photo, Risk } from './bio-primitives';
const localDate = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
export function AuthDialog({ open, onOpenChange, onSigned, resetToken }: {
    open: boolean;
    onOpenChange: (b: boolean) => void;
    onSigned: () => Promise<void>;
    resetToken?: string;
}) {
    const [mode, setMode] = useState(resetToken ? 'reset' : 'login');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [remember, setRemember] = useState(false);
    const [message, setMessage] = useState('');
    useEffect(() => { if (resetToken) {
        setMode('reset');
        onOpenChange(true);
    } }, [resetToken]);
    async function submit(e: FormEvent<HTMLFormElement>) { e.preventDefault(); setBusy(true); setError(''); setMessage(''); const fields = Object.fromEntries(new FormData(e.currentTarget).entries()); try {
        const r = await send('auth/' + (mode === 'register' ? 'register' : mode === 'recover' ? 'recover' : mode === 'reset' ? 'reset' : 'login'), { ...fields, remember, token: mode === 'reset' ? resetToken : undefined });
        if (mode === 'recover') {
            setMessage(r.message);
        }
        else if (mode === 'reset') {
            setMessage('Senha atualizada. Entre com a nova senha.');
            setMode('login');
        }
        else {
            localStorage.removeItem(appConfig.storagePrefix + '-local-logout');
            await onSigned();
            onOpenChange(false);
            toast.success(mode === 'register' ? 'Sua conta foi criada.' : 'Você entrou na sua conta.');
        }
    }
    catch (e) {
        setError((e as Error).message);
    }
    finally {
        setBusy(false);
    } }
    async function demo() { setBusy(true); setError(''); try {
        await send('auth/demo', {});
        localStorage.removeItem(appConfig.storagePrefix + '-local-logout');
        await onSigned();
        onOpenChange(false);
        toast.success('Perfil de teste pronto para explorar.');
    }
    catch (e) {
        setError((e as Error).message);
    }
    finally {
        setBusy(false);
    } }
    const titles: Record<string, string> = { login: 'Bem-vindo ao ' + appConfig.name, register: 'Crie seu elo com a natureza', recover: 'Recuperar acesso', reset: 'Definir nova senha' };
    return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="bio-dialog auth-dialog"><DialogHeader><div className="auth-mark"><Leaf size={28}/></div><DialogTitle>{titles[mode]}</DialogTitle><DialogDescription>{mode === 'register' ? 'Registre descobertas e faça parte da comunidade.' : mode === 'login' ? 'Entre para publicar, curtir e guardar descobertas.' : 'Use o e-mail associado à sua conta.'}</DialogDescription></DialogHeader><form onSubmit={submit} className="form-stack">{mode === 'register' && <><label>Nome<Input name="name" autoComplete="name" minLength={3} maxLength={100} required placeholder="Seu nome"/></label><label>Data de nascimento<Input name="birth" type="date" max={new Date().toISOString().slice(0, 10)} required/><small>Idade mínima: 13 anos.</small></label></>}{mode !== 'reset' && <label>E-mail<Input name="email" type="email" required autoComplete="email" placeholder="voce@exemplo.com"/></label>}{mode !== 'recover' && <label>Senha<Input name="password" type="password" minLength={mode === 'login' ? 1 : 8} maxLength={72} pattern={mode === 'login' ? undefined : '(?=.*[a-zA-Z])(?=.*[0-9]).{8,72}'} title="8 a 72 caracteres, com letras e números" required autoComplete={mode === 'login' ? 'current-password' : 'new-password'}/>{mode !== 'login' && <small>De 8 a 72 caracteres, com letras e números.</small>}</label>}{['register', 'reset'].includes(mode) && <label>Confirmar senha<Input name="confirm" type="password" required autoComplete="new-password"/></label>}{mode === 'login' && <div className="spread"><label className="check-label"><Checkbox checked={remember} onCheckedChange={v => setRemember(v === true)}/>Lembrar por 30 dias</label><button type="button" className="text-button" onClick={() => { setMode('recover'); setError(''); }}>Esqueci a senha</button></div>}{error && <p className="form-error" role="alert">{error}</p>}{message && <p className="form-success" role="status">{message}</p>}<Button className="main-btn" type="submit" disabled={busy}>{busy ? 'Aguarde…' : mode === 'register' ? 'Criar conta' : mode === 'recover' ? 'Enviar link' : mode === 'reset' ? 'Salvar nova senha' : 'Entrar'}</Button>{mode === 'login' && <Button type="button" variant="outline" disabled={busy} onClick={demo}>Explorar com perfil de teste</Button>}<button className="text-button" type="button" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); setMessage(''); }}>{mode === 'login' ? 'Ainda não tem conta? Cadastre-se' : 'Voltar para entrar'}</button></form></DialogContent></Dialog>;
}
function emptyPostFields() {
    return { title: '', description: '', meeting_location: '', observed_at: localDate() };
}

export function PostForm({ user, species, onRequire, onDone, onQueued }: {
    user: Person | null;
    species: Species[];
    onRequire: () => void;
    onDone: (publishedId?: string) => Promise<void>;
    onQueued: () => void;
}) {
    const [file, setFile] = useState<File | null>(null);
    const [sample, setSample] = useState('');
    const [preview, setPreview] = useState('');
    const [ids, setIds] = useState<string[]>([]);
    const [values, setValues] = useState(emptyPostFields);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [cid, setCid] = useState('');
    const pick = useRef<HTMLInputElement>(null);
    const camera = useRef<HTMLInputElement>(null);

    useEffect(() => setCid(crypto.randomUUID()), []);
    useEffect(() => {
        if (!file) {
            setPreview(sample ? '/species/' + sample + '.jpg' : '');
            return;
        }
        const url = URL.createObjectURL(file);
        setPreview(url);
        return () => URL.revokeObjectURL(url);
    }, [file, sample]);

    function update(field: keyof typeof values, value: string) {
        setValues(previous => ({ ...previous, [field]: value }));
    }

    async function choose(photo?: File) {
        if (!photo) return;
        setError('');
        if (!['image/jpeg', 'image/png'].includes(photo.type)) {
            setError('Escolha uma foto JPG ou PNG.');
            return;
        }
        if (photo.size > 10 * 1024 * 1024) {
            setError('A foto deve ter até 10 MB.');
            return;
        }
        try {
            const bitmap = await createImageBitmap(photo);
            bitmap.close();
        } catch {
            setError('A imagem está corrompida ou não pode ser aberta.');
            return;
        }
        setFile(photo);
        setSample('');
    }

    function example() {
        setValues({
            title: 'Avistamento de teste no Cerrado',
            description: 'Registro de demonstração para testar o Extinction1.',
            meeting_location: 'Brasília, DF',
            observed_at: localDate(),
        });
        setFile(null);
        setSample('guara');
        setIds(['guara']);
        setError('');
    }

    async function publish(queue: boolean) {
        if (!user) {
            onRequire();
            return;
        }
        setError('');
        if (!file && !sample) {
            setError('Selecione uma foto ou preencha um exemplo.');
            return;
        }
        if (!values.title.trim() || !values.observed_at) {
            setError('Preencha título, data e horário.');
            return;
        }
        const observed = new Date(values.observed_at);
        if (Number.isNaN(observed.getTime()) || observed.getTime() > Date.now() + 60000) {
            setError('Informe uma data e horário válidos, sem data futura.');
            return;
        }
        const draft: Draft = {
            id: cid,
            owner: user.id,
            values: {
                ...values,
                meeting_location: values.meeting_location.trim(),
                observed_at: observed.toISOString(),
                species_ids: JSON.stringify(ids),
                sample_photo: sample,
            },
            photo: file,
            created_at: new Date().toISOString(),
        };

        setBusy(true);
        let publishedId: string | undefined;
        try {
            if (queue || !navigator.onLine) {
                await saveDraft(draft);
                onQueued();
                toast.success('Registro guardado neste dispositivo. Será enviado ao recuperar a conexão.');
            } else {
                const result = await sendPhotoForm('posts', draftForm(draft));
                if (result.image_inference) publishedId = result.id;
                toast.success('Avistamento publicado.');
            }
            setValues(emptyPostFields());
            setFile(null);
            setSample('');
            setIds([]);
            setCid(crypto.randomUUID());
            await onDone(publishedId);
        } catch (publishError) {
            if (!navigator.onLine) {
                try {
                    await saveDraft(draft);
                    onQueued();
                    toast.success('Conexão perdida. Registro preservado no dispositivo.');
                    await onDone();
                } catch (draftError) {
                    setError((draftError as Error).message);
                }
            } else {
                setError((publishError as Error).message);
            }
        } finally {
            setBusy(false);
        }
    }

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        void publish(false);
    }

    return (
        <form className="post-form form-stack" onSubmit={submit}>
            <div className="photo-drop" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void choose(e.dataTransfer.files[0]); }}>
                {preview ? <Photo src={preview} alt="Prévia da foto escolhida"/> : (
                    <div className="photo-prompt">
                        <ImagePlus size={36}/>
                        <strong>O que você encontrou?</strong>
                        <span>Escolha ou arraste uma foto JPG ou PNG, até 10 MB.</span>
                    </div>
                )}
                <div className="photo-controls">
                    <Button type="button" variant="outline" onClick={() => camera.current?.click()}><Camera size={16}/>Câmera</Button>
                    <Button type="button" variant="outline" onClick={() => pick.current?.click()}><Upload size={16}/>Galeria</Button>
                </div>
                <input hidden ref={pick} type="file" accept="image/jpeg,image/png" aria-label="Escolher foto do avistamento" onChange={e => void choose(e.target.files?.[0])}/>
                <input hidden ref={camera} type="file" capture="environment" accept="image/jpeg,image/png" aria-label="Fotografar avistamento" onChange={e => void choose(e.target.files?.[0])}/>
            </div>
            <button type="button" className="text-button" onClick={example}>Preencher exemplo</button>
            <label>Título
                <Input value={values.title} onChange={e => update('title', e.target.value)} maxLength={150} required placeholder="Uma descoberta na trilha"/>
            </label>
            <fieldset>
                <legend>Espécies sugeridas <span className="muted">· opcional</span></legend>
                <div className="species-checks">
                    {species.map(s => (
                        <label key={s.id} className="check-label">
                            <Checkbox checked={ids.includes(s.id)} onCheckedChange={checked => setIds(previous => checked === true ? [...previous, s.id] : previous.filter(id => id !== s.id))}/>
                            {s.common}
                        </label>
                    ))}
                </div>
            </fieldset>
            <label>Observações
                <Textarea value={values.description} onChange={e => update('description', e.target.value)} maxLength={2000} placeholder="Descreva o ambiente e o que você observou."/>
            </label>
            <label>Local do encontro <span className="muted">· opcional</span>
                <Input name="meeting_location" value={values.meeting_location} onChange={e => update('meeting_location', e.target.value)} maxLength={meetingLocationMaxLength} placeholder="Ex.: Parque da Cidade, Brasília"/>
            </label>
            <label>Data e horário do avistamento
                <Input type="datetime-local" value={values.observed_at} max={localDate()} onChange={e => update('observed_at', e.target.value)} required/>
            </label>
            {error && <p className="form-error" role="alert">{error}</p>}
            {!user && <p className="info-note">Entre ou use um perfil de teste para publicar sua descoberta.</p>}
            <div className="form-actions">
                <Button className="main-btn" type="submit" disabled={busy}>{busy ? 'Salvando…' : 'Publicar avistamento'}</Button>
                <Button type="button" variant="outline" disabled={busy} onClick={() => void publish(true)}><Save size={16}/>Guardar no dispositivo</Button>
            </div>
        </form>
    );
}
export function Profile({ user, onRefresh, onRequire, stats }: {
    user: Person | null;
    onRefresh: () => Promise<void>;
    onRequire: () => void;
    stats: {
        posts: number;
        species: number;
        validated: number;
    };
}) {
    const [name, setName] = useState(user?.name || '');
    const [bio, setBio] = useState(user?.bio || '');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [passOpen, setPassOpen] = useState(false);
    const [deleteOpen, setDeleteOpen] = useState(false);
    const [confirm, setConfirm] = useState('');
    const [password, setPassword] = useState('');
    const [proof, setProof] = useState('');
    const [proofBusy, setProofBusy] = useState(false);
    const photo = useRef<HTMLInputElement>(null);
    useEffect(() => { setName(user?.name || ''); setBio(user?.bio || ''); }, [user?.id, user?.name, user?.bio]);
    if (!user)
        return <section className="signed-empty"><LogIn size={32}/><h2>Seu espaço no Extinction1</h2><p>Entre para acompanhar suas descobertas e editar seu perfil.</p><Button className="main-btn" onClick={onRequire}>Entrar ou criar conta</Button></section>;
    async function save(e: FormEvent) { e.preventDefault(); setBusy(true); setError(''); try {
        await send('profile', { name, bio }, 'PATCH');
        await onRefresh();
        toast.success('Perfil atualizado.');
    }
    catch (e) {
        setError((e as Error).message);
    }
    finally {
        setBusy(false);
    } }
    async function upload(f?: File) { if (!f)
        return; setBusy(true); setError(''); try {
        if (!['image/jpeg', 'image/png'].includes(f.type) || f.size > 5 * 1024 * 1024)
            throw new Error('Envie uma foto JPG ou PNG de até 5 MB.');
        const fd = new FormData();
        fd.set('photo', f);
        await sendPhotoForm('profile/avatar', fd);
        await onRefresh();
        toast.success('Foto de perfil atualizada.');
    }
    catch (e) {
        setError((e as Error).message);
    }
    finally {
        setBusy(false);
    } }
    async function change(e: FormEvent<HTMLFormElement>) { e.preventDefault(); setBusy(true); setError(''); try {
        await send('profile/password', Object.fromEntries(new FormData(e.currentTarget)));
        setPassOpen(false);
        await onRefresh();
        toast.success('Senha atualizada.');
    }
    catch (e) {
        setError((e as Error).message);
    }
    finally {
        setBusy(false);
    } }
    async function remove() { setBusy(true); setError(''); try {
        await send('profile', { confirm, password }, 'DELETE');
        localStorage.removeItem(appConfig.storagePrefix + '-last-user');
        setDeleteOpen(false);
        await onRefresh();
        toast.success('Conta e publicações excluídas.');
    }
    catch (e) {
        setError((e as Error).message);
    }
    finally {
        setBusy(false);
    } }
    async function requestExpert(e: FormEvent) { e.preventDefault(); setProofBusy(true); try {
        await send('expert-request', { proof });
        setProof('');
        toast.success('Solicitação enviada para análise da administração.');
    }
    catch (e) {
        toast.error((e as Error).message);
    }
    finally {
        setProofBusy(false);
    } }
    return <div className="profile-grid"><section className="panel"><div className="profile-identity"><Avatar name={user.name} src={user.avatar} size="large"/><div><h2>{user.name}</h2><span>{user.role === 'ADMIN' ? 'Administrador' : user.role === 'CIENTISTA' ? 'Especialista' : 'Observador'}{user.is_demo ? ' · Perfil de teste' : ''}</span></div></div><div className="profile-stats"><div><strong>{stats.posts}</strong><span>registros</span></div><div><strong>{stats.species}</strong><span>espécies</span></div><div><strong>{stats.validated}</strong><span>validados</span></div></div><Button variant="outline" onClick={() => photo.current?.click()} disabled={busy}><Camera size={16}/>Alterar foto</Button><input ref={photo} hidden type="file" accept="image/jpeg,image/png" aria-label="Alterar foto de perfil" onChange={e => upload(e.target.files?.[0])}/><form className="form-stack profile-form" onSubmit={save}><label>Nome<Input value={name} minLength={3} maxLength={100} required onChange={e => setName(e.target.value)} aria-invalid={name.length < 3}/>{name.length < 3 && <small className="form-error">O nome deve conter pelo menos 3 caracteres.</small>}</label><label>E-mail<Input value={user.is_demo ? 'Perfil de teste' : user.email} disabled/></label><label>Biografia<Textarea value={bio} maxLength={255} onChange={e => setBio(e.target.value)}/><small>{bio.length}/255</small></label>{error && !passOpen && !deleteOpen && <p role="alert" className="form-error">{error}</p>}<div className="form-actions"><Button className="main-btn" disabled={busy || name.length < 3 || (name === user.name && bio === user.bio)}>{busy ? 'Salvando…' : 'Salvar alterações'}</Button><Button type="button" variant="outline" onClick={() => { setName(user.name); setBio(user.bio); setError(''); }}>Cancelar</Button></div></form></section><aside className="form-stack"><section className="panel"><h3><Lock size={18}/>Segurança da conta</h3><p className="muted">Gerencie seu acesso e seus dados.</p>{!user.is_demo && <Button variant="outline" onClick={() => { setPassOpen(true); setError(''); }}>Alterar senha</Button>}<Button className="danger-text" variant="outline" onClick={() => { setDeleteOpen(true); setConfirm(''); setPassword(''); setError(''); }}>Excluir minha conta</Button></section>{user.role === 'COMUM' && <section className="panel"><h3><CheckCircle2 size={18}/>Selo de especialista</h3><p className="muted">A administração confere o registro profissional ou vínculo acadêmico antes de conceder o selo.</p><form onSubmit={requestExpert} className="form-stack"><label>Comprovação<Textarea value={proof} minLength={10} maxLength={1000} required onChange={e => setProof(e.target.value)} placeholder="Informe instituição, registro ou vínculo e uma referência para conferência."/></label><Button variant="outline" disabled={proofBusy}>{proofBusy ? 'Enviando…' : 'Solicitar análise'}</Button></form></section>}</aside><Dialog open={passOpen} onOpenChange={setPassOpen}><DialogContent className="bio-dialog"><DialogHeader><DialogTitle>Alterar senha</DialogTitle><DialogDescription>Use pelo menos 8 caracteres, com letras e números.</DialogDescription></DialogHeader><form className="form-stack" onSubmit={change}><label>Senha atual<Input name="current" type="password" required autoComplete="current-password"/></label><label>Nova senha<Input name="password" type="password" minLength={8} maxLength={72} required autoComplete="new-password"/></label><label>Confirmar nova senha<Input name="confirm" type="password" required autoComplete="new-password"/></label>{error && <p className="form-error" role="alert">{error}</p>}<Button className="main-btn" disabled={busy}>Salvar nova senha</Button></form></DialogContent></Dialog><AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}><AlertDialogContent className="bio-dialog"><AlertDialogTitle>Excluir sua conta?</AlertDialogTitle><AlertDialogDescription>Seu perfil, suas fotos e publicações serão removidos. Esta ação não pode ser desfeita.</AlertDialogDescription><label>Digite EXCLUIR para confirmar<Input value={confirm} onChange={e => setConfirm(e.target.value)}/></label>{!user.is_demo && <label>Senha atual<Input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password"/></label>}{error && <p className="form-error" role="alert">{error}</p>}<AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction className="danger-btn" disabled={confirm !== 'EXCLUIR' || busy || (!user.is_demo && !password)} onClick={e => { e.preventDefault(); void remove(); }}>Excluir definitivamente</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog></div>;
}
