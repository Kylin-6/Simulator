import './mobile/device';
import './mobile/phone.css';
import {createRoot} from 'react-dom/client';
import './style.css';
import {Launcher} from './Launcher';
createRoot(document.getElementById('root')!).render(<Launcher/>);
