'use client';
import { useEffect, useRef, useState } from 'react';
import { Download, Smartphone, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { appConfig } from '@/lib/app-config';
type InstallPrompt = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };

export default function InstallApp() {
  const prompt = useRef<InstallPrompt | null>(null);
  const [installed, setInstalled] = useState(false);
  const [help, setHelp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [embedded, setEmbedded] = useState(false);
  useEffect(() => {
    const display = window.matchMedia('(display-mode: standalone)');
    const update = () => setInstalled(display.matches || !!(navigator as Navigator & { standalone?: boolean }).standalone);
    const ready = (event: Event) => { event.preventDefault(); prompt.current = event as InstallPrompt; };
    const complete = () => { prompt.current = null; setInstalled(true); setHelp(false); };
    update(); setEmbedded(window.self !== window.top);
    display.addEventListener('change', update);
    window.addEventListener('beforeinstallprompt', ready);
    window.addEventListener('appinstalled', complete);
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => {});
    return () => { display.removeEventListener('change', update); window.removeEventListener('beforeinstallprompt', ready); window.removeEventListener('appinstalled', complete); };
  }, []);
  async function install() {
    const pending = prompt.current;
    if (!pending) { setHelp(true); return; }
    setError(''); setBusy(true);
    try { await pending.prompt(); await pending.userChoice; prompt.current = null; }
    catch { setError('Abra o aplicativo diretamente no Chrome ou Edge e tente instalar pelo menu do navegador.'); setHelp(true); }
    finally { setBusy(false); }
  }
  return <>
    <Button className="install-app-button" variant="outline" aria-label={installed ? 'Aplicativo instalado' : 'Instalar aplicativo'} onClick={() => installed ? setHelp(true) : void install()} disabled={busy}>
      {installed ? <CheckCircle2 size={17} /> : <Download size={17} />}<span>{installed ? 'Instalado' : busy ? 'Abrindo…' : 'Instalar app'}</span>
    </Button>
    <Dialog open={help} onOpenChange={setHelp}><DialogContent className="bio-dialog install-app-dialog">
      <DialogHeader><DialogTitle><Smartphone size={22} />{appConfig.name} no celular e no PC</DialogTitle><DialogDescription>Adicione à tela inicial e abra em uma janela própria, como um aplicativo.</DialogDescription></DialogHeader>
      {installed ? <p>Você já está usando a versão instalada.</p> : <>
        <div className="install-platforms"><section><h3>Android</h3><p>Abra no Chrome, toque no menu ⋮ e escolha <strong>Instalar aplicativo</strong> ou <strong>Adicionar à tela inicial</strong>.</p></section><section><h3>iPhone e iPad</h3><p>Abra no Safari, toque em <strong>Compartilhar</strong> e depois em <strong>Adicionar à Tela de Início</strong>.</p></section><section><h3>Computador</h3><p>Abra no Chrome ou Edge e use o ícone de instalação da barra de endereço ou a opção <strong>Instalar aplicativo</strong> no menu.</p></section></div>
        {embedded && <Button asChild className="main-btn"><a href="/" target="_blank" rel="noopener noreferrer">Abrir em nova aba</a></Button>}
        <Button variant="outline" onClick={() => void install()} disabled={busy}>Tentar instalar</Button>
      </>}
      <p className="muted">A versão mobile é uma PWA instalável. Após o primeiro acesso, as fichas e a base do mapa ficam disponíveis offline; os rascunhos permanecem neste dispositivo. Entrar, publicar, salvar cartas e sincronizar exigem conexão. Câmera e GPS dependem das permissões do navegador.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
    </DialogContent></Dialog>
  </>;
}
