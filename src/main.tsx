import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { registerCreateBioWebMcpTools } from './lib/webmcp';

registerCreateBioWebMcpTools();

createRoot(document.getElementById('root')!).render(<App />);
