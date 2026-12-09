import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import { indexedDB } from 'fake-indexeddb';
import { createTestServer } from './test-server.mjs';

const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'bioelo-ui-'));
const { close, origin, storage } = await createTestServer(temporary);
const referenceDate = '2026-02-01T00:00:00Z';
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: origin, pretendToBeVisual: true });
const window = dom.window;
for (const name of ['window', 'document', 'location', 'history', 'navigator', 'localStorage', 'HTMLElement', 'HTMLInputElement', 'HTMLButtonElement', 'HTMLFormElement', 'HTMLTextAreaElement', 'Element', 'Node', 'NodeFilter', 'DocumentFragment', 'MutationObserver', 'CustomEvent', 'Event', 'MouseEvent', 'KeyboardEvent', 'FocusEvent', 'SVGElement', 'HTMLSelectElement']) {
  Object.defineProperty(globalThis, name, { configurable: true, value: name === 'window' ? window : window[name] });
}
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
globalThis.requestAnimationFrame = window.requestAnimationFrame.bind(window);
globalThis.cancelAnimationFrame = window.cancelAnimationFrame.bind(window);
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
globalThis.indexedDB = indexedDB;
window.ResizeObserver = globalThis.ResizeObserver;
window.scrollTo = () => {};
window.matchMedia = query => ({ matches: false, media: query, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } });
window.HTMLElement.prototype.scrollIntoView = () => {};
window.HTMLElement.prototype.hasPointerCapture = () => false;
window.HTMLElement.prototype.setPointerCapture = () => {};
window.HTMLElement.prototype.releasePointerCapture = () => {};
globalThis.PointerEvent = window.MouseEvent;
const NativeFormData = globalThis.FormData;
globalThis.FormData = class FormData extends NativeFormData {
  constructor(form) {
    super();
    if (!form) return;
    for (const input of form.elements) {
      if (!input.name || input.disabled || ['submit', 'button'].includes(input.type)) continue;
      if (['checkbox', 'radio'].includes(input.type) && !input.checked) continue;
      this.append(input.name, input.value);
    }
  }
};
const nativeFetch = globalThis.fetch;
let cookie = '';
let apiOffline = false;
const requests = new Set();
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url, origin);
  if (apiOffline) throw new Error('Servidor indisponível durante o teste offline.');
  if (url.origin !== origin) throw new Error('Serviço externo desativado no teste de interface.');
  requests.add(url.pathname);
  const headers = new Headers(init.headers);
  if (cookie) headers.set('Cookie', cookie);
  const response = await nativeFetch(url, { ...init, headers });
  const value = response.headers.get('set-cookie');
  if (value) cookie = value.split(';')[0];
  return response;
};
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { act, createElement } = await import('react');
const { createRoot } = await import('react-dom/client');
await build({ entryPoints: ['components/bio-app.tsx'], outfile: 'dist/ui-test.mjs', bundle: true, format: 'esm', platform: 'node', packages: 'external', alias: { '@': process.cwd() }, target: 'node24' });
const { default: BioApp } = await import('../dist/ui-test.mjs');
let root = createRoot(document.getElementById('root'));
const results = [];
const text = () => document.body.textContent.replace(/\s+/g, ' ').trim();
async function waitFor(predicate, label) {
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 35)); });
    if (predicate()) return;
  }
  throw new Error(label + '\nInterface: ' + text().slice(-1800));
}
async function click(label, within = document) {
  const button = [...within.querySelectorAll('button')].find(el => el.textContent.replace(/\s+/g, ' ').trim() === label);
  assert.ok(button, 'Botão não encontrado: ' + label);
  await act(async () => button.click());
}
async function fill(selector, value) {
  const input = document.querySelector(selector);
  assert.ok(input, 'Campo não encontrado: ' + selector);
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
    input.dispatchEvent(new window.Event('change', { bubbles: true }));
  });
}
try {
  await storage.db.prepare(`UPDATE species SET data=jsonb_set(data::jsonb,'{reference_date}',to_jsonb($1::text))::text WHERE id='arara'`).bind(referenceDate).run();
  await act(async () => root.render(createElement(BioApp)));
  await waitFor(() => document.querySelector('.social-home'), 'Página inicial não carregou.');
  assert.equal(document.querySelectorAll('.story-button').length, 7);
  results.push('início com acesso às quatro áreas');

  await click('Entrar');
  await waitFor(() => document.querySelector('[role="dialog"]'), 'Login não abriu.');
  await click('Ainda não tem conta? Cadastre-se');
  await fill('input[name="name"]', 'Observador da interface');
  await fill('input[name="birth"]', '2000-01-10');
  await fill('input[name="email"]', 'interface@example.invalid');
  await fill('input[name="password"]', 'Interface1234');
  await fill('input[name="confirm"]', 'Interface1234');
  const form = document.querySelector('[role="dialog"] form');
  await act(async () => form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
  await waitFor(() => document.querySelector('.profile-menu') && !document.querySelector('[role="dialog"]'), 'Cadastro não foi concluído.');
  results.push('cadastro pela interface e sessão compartilhada');
  const draftIdentityKey = 'bioelo-final-last-user';
  const draftIdentity = JSON.parse(localStorage.getItem(draftIdentityKey));
  assert.deepEqual(Object.keys(draftIdentity).sort(), ['id', 'is_demo', 'name']);

  await click('Novo registro');
  await waitFor(() => document.querySelector('.post-form'), 'Caderno de campo não abriu.');
  const locationInput = '.post-form input[name="meeting_location"]';
  assert.equal(document.querySelector(locationInput).required, false);
  assert.doesNotMatch(document.querySelector('.post-form').textContent, /Latitude|Longitude|Solicitar identificação/i);
  await click('Preencher exemplo');
  const title = 'Registro integrado da interface';
  await fill('.post-form input[placeholder="Uma descoberta na trilha"]', title);
  await fill(locationInput, '');
  await act(async () => document.querySelector('.post-form [role="checkbox"][aria-checked="true"]').click());
  await act(async () => document.querySelector('.post-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
  await waitFor(() => !document.querySelector('.post-form button[type="submit"]')?.disabled, 'Publicação não foi concluída.');
  await waitFor(() => requests.has('/api/posts'), 'Publicação não chegou ao servidor.');
  const feed = await (await globalThis.fetch('/api/feed')).json();
  const created = feed.posts.find(post => post.title === title);
  assert.ok(created, 'Registro publicado não foi encontrado no feed.');
  assert.equal(created.meeting_location, null);
  assert.deepEqual(created.species_ids, []);
  results.push('publicação sem local e sem sugestão de espécie pela interface');

  await click('Feed');
  await waitFor(() => document.querySelector('.social-feed')?.textContent.includes(title), 'Feed não mostrou o registro da Expedição.');
  await click('Registros e salvos');
  await waitFor(() => document.querySelector('.posts-grid')?.textContent.includes(title), 'Catálogo não mostrou o registro da Expedição.');
  results.push('mesmo registro na Comunidade e no catálogo');

  await click('Espécies');
  await waitFor(() => document.querySelectorAll('.species-card').length === 6, 'Acervo não carregou as fichas.');
  await act(async () => document.querySelector('.species-card').click());
  await waitFor(() => document.querySelector('.species-sheet'), 'Ficha da espécie não abriu.');
  assert.ok(document.querySelector('.species-sheet a.source-link'));
  assert.equal(document.querySelector('.species-sheet time')?.getAttribute('datetime'), referenceDate);
  await act(async () => document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  await waitFor(() => !document.querySelector('[role="dialog"]'), 'Ficha não fechou.');
  results.push('Acervo e ficha com fonte científica e data de referência');

  await click('Explorar');
  await waitFor(() => document.querySelector('.explore-posts')?.textContent.includes('Brasília'), 'Atlas não carregou os avistamentos.');
  assert.ok(document.querySelector('.explore-banner'));
  assert.ok(document.querySelector('.live-map'));
  results.push('Atlas com indicadores e lista integrada');

  await click('Minha coleção');
  await waitFor(() => document.querySelectorAll('.wildlife-card').length === 6, 'Álbum não carregou.');
  await act(async () => document.querySelector('[aria-label="Desbloquear carta de Lobo-guará"]').click());
  await waitFor(() => document.querySelector('.encounter-dialog'), 'Desafio não abriu.');
  await click('ALobeira');
  await click('Desbloquear carta · +40 XP');
  await waitFor(() => document.querySelector('.encounter-success')?.textContent.includes('+40 XP'), 'XP não foi persistido.');
  await click('Ver minha coleção');
  await waitFor(() => document.querySelectorAll('.wildlife-card.is-collected').length === 1, 'Carta não foi desbloqueada.');
  await click('Missões');
  await waitFor(() => document.querySelector('.claim-mission'), 'Missão não ficou disponível.');
  await click('Resgatar XP');
  await waitFor(() => document.querySelector('.mission-claimed') && document.querySelector('.mission-hero')?.textContent.includes('70'), 'Recompensa não foi persistida.');
  results.push('desafio, carta e missão com 70 XP persistidos pela interface');

  await click('Novo registro');
  await click('Preencher exemplo');
  await fill('.post-form input[placeholder="Uma descoberta na trilha"]', 'Rascunho da interface');
  await click('Guardar no dispositivo');
  await waitFor(() => document.querySelector('.outbox')?.textContent.includes('Rascunho da interface'), 'Rascunho não ficou disponível no caderno.');
  results.push('rascunho guardado pelo formulário');

  await act(async () => root.unmount());
  apiOffline = true;
  localStorage.setItem(draftIdentityKey, JSON.stringify({
    ...draftIdentity, email: 'interface@example.invalid', birth: '2000-01-10', avatar: '/avatar', bio: 'Biografia', role: 'ADMIN',
  }));
  root = createRoot(document.getElementById('root'));
  await act(async () => root.render(createElement(BioApp)));
  await waitFor(() => document.querySelector('.data-error') && document.querySelector('.profile-menu'), 'Sessão local não foi restaurada sem servidor.');
  await click('Espécies');
  await waitFor(() => document.querySelectorAll('.species-card').length === 6, 'Fichas não ficaram disponíveis sem servidor.');
  await click('Novo registro');
  await waitFor(() => document.querySelector('.outbox')?.textContent.includes('Rascunho da interface'), 'Rascunho não permaneceu disponível após reabrir.');
  results.push('reabertura offline com fichas e rascunho preservado');
  assert.deepEqual(JSON.parse(localStorage.getItem(draftIdentityKey)), draftIdentity);
  assert.doesNotMatch(document.body.textContent, /interface@example\.invalid/);
  results.push('cache de rascunhos reduzido e dados antigos removidos');

  await act(async () => root.unmount());
  const resetLocation = '/v/acervo?ref=a&reset=token-sintetico&ref=b#especies';
  history.replaceState({ area: 'acervo' }, '', resetLocation);
  root = createRoot(document.getElementById('root'));
  await act(async () => root.render(createElement(BioApp)));
  await waitFor(() => document.querySelector('.auth-dialog')?.textContent.includes('Definir nova senha'), 'Recuperação não abriu ao receber um link.');
  assert.equal(location.pathname, '/v/acervo');
  assert.equal(location.search, '?ref=a&ref=b');
  assert.equal(location.hash, '#especies');
  assert.deepEqual(history.state, { area: 'acervo' });
  results.push('recuperação captura o token e preserva os demais parâmetros');
  assert.equal(document.querySelectorAll('.species-card').length, 6);
  results.push('rota direta do Acervo abre as fichas');
  console.log(JSON.stringify({ ok: true, verified: results, checks: results.length }));
} finally {
  await act(async () => root.unmount());
  globalThis.fetch = nativeFetch;
  await close();
  dom.window.close();
  await fs.rm(temporary, { recursive: true, force: true });
  await fs.rm('dist/ui-test.mjs', { force: true });
}

