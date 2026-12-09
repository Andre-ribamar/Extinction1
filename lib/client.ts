import { appConfig } from './app-config';
import { type Person } from './catalog';
import { legacyLocation } from './sighting-location';
export async function api(path: string, init: RequestInit = {}): Promise<any> { const r = await fetch('/api/' + path, { ...init, credentials: 'same-origin' }); let data: any; try {
    data = await r.json();
}
catch {
    throw new Error('O serviço está indisponível. Tente novamente.');
} if (!r.ok)
    throw new Error(data.error || 'Não foi possível concluir a operação.'); return data; }
export const send = (path: string, body: unknown, method = 'POST') => api(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export async function sendPhotoForm(path: 'posts' | 'profile/avatar', form: FormData) {
    const file = form.get('photo');
    if (file && typeof file !== 'string' && file.size > 4 * 1024 * 1024) {
        const ticket = await send('uploads', {
            purpose: path === 'posts' ? 'post' : 'avatar',
            size: file.size,
            type: file.type,
        });
        if (ticket.direct) {
            const response = await fetch(ticket.url, {
                method: 'PUT',
                headers: { 'Content-Type': file.type, 'Cache-Control': 'max-age=0', 'x-upsert': 'false' },
                body: file,
                credentials: 'omit',
                referrerPolicy: 'no-referrer',
            });
            if (!response.ok) throw new Error('Não foi possível enviar a foto. Tente novamente.');
            form.delete('photo');
            form.set('upload_key', ticket.key);
        }
    }
    return api(path, { method: 'POST', body: form });
}
export const initials = (name: string) => name.split(' ').filter(Boolean).slice(0, 2).map(x => x[0]).join('').toUpperCase();
export const dateText = (s: string) => new Date(s).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
export type Draft = {
    id: string;
    owner: string;
    values: Record<string, string>;
    photo: File | null;
    created_at: string;
    error?: string;
};
function openDrafts(): Promise<IDBDatabase> { return new Promise((resolve, reject) => { const r = indexedDB.open(appConfig.storagePrefix + '-offline', 1); r.onupgradeneeded = () => r.result.createObjectStore('drafts', { keyPath: 'id' }); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(new Error('Não foi possível abrir os rascunhos neste dispositivo.')); }); }
export async function drafts(owner: string): Promise<Draft[]> { const db = await openDrafts(); return new Promise((resolve, reject) => { const t = db.transaction('drafts', 'readonly'); const r = t.objectStore('drafts').getAll(); r.onsuccess = () => resolve(r.result.filter((d: Draft) => d.owner === owner)); r.onerror = () => reject(r.error); t.oncomplete = () => db.close(); }); }
export async function saveDraft(d: Draft) { const db = await openDrafts(); return new Promise<void>((resolve, reject) => { const t = db.transaction('drafts', 'readwrite'); const s = t.objectStore('drafts'); const r = s.getAll(); r.onsuccess = () => { if (r.result.filter((x: Draft) => x.owner === d.owner && x.id !== d.id).length >= 100) {
    t.abort();
    reject(new Error('O limite de 100 rascunhos foi atingido. Sincronize ou exclua um registro.'));
}
else
    s.put(d); }; t.oncomplete = () => { db.close(); resolve(); }; t.onerror = () => { db.close(); reject(new Error('Não há espaço suficiente para salvar a foto. Libere espaço no dispositivo.')); }; }); }
export async function deleteDraft(id: string) { const db = await openDrafts(); return new Promise<void>((resolve, reject) => { const t = db.transaction('drafts', 'readwrite'); t.objectStore('drafts').delete(id); t.oncomplete = () => { db.close(); resolve(); }; t.onerror = () => reject(t.error); }); }
export function draftLocation(draft: Draft) {
    return draft.values.meeting_location ?? legacyLocation(draft.values.city, draft.values.state);
}

export function draftForm(draft: Draft) {
    const form = new FormData();
    for (const field of ['title', 'description', 'observed_at', 'species_ids', 'sample_photo']) {
        if (draft.values[field] !== undefined) form.set(field, draft.values[field]);
    }
    form.set('meeting_location', draftLocation(draft));
    form.set('client_id', draft.id);
    form.set('owner_id', draft.owner);
    if (draft.photo) form.set('photo', draft.photo);
    return form;
}
export async function syncDrafts(user: Person) { let saved = 0; for (const d of await drafts(user.id)) {
    try {
        await sendPhotoForm('posts', draftForm(d));
        await deleteDraft(d.id);
        saved++;
    }
    catch (e) {
        await saveDraft({ ...d, error: (e as Error).message });
        break;
    }
} return saved; }
