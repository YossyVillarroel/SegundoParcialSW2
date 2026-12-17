import {createRoot} from 'react-dom/client';
import {App} from './App';
import {configureSession} from './auth';
configureSession();
createRoot(document.getElementById('root')!).render(<App />);
