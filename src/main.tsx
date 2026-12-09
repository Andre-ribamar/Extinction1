import { createRoot } from 'react-dom/client';
import BioApp from '../components/bio-app';
import 'leaflet/dist/leaflet.css';
import '../app/globals.css';
import '../app/unified.css';
import '../app/social.css';
createRoot(document.getElementById('root')!).render(<BioApp />);

