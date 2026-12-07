import { createRoot } from 'react-dom/client';
import { LazyMotion } from 'framer-motion';
import App from './App.jsx';
// Tipografías de la plantilla EduPress, servidas desde el propio sitio (sin Google Fonts).
import '@fontsource-variable/exo/wght.css';
import '@fontsource-variable/jost/wght.css';
import './styles.css';

const loadMotionFeatures = () => import('./motion-features.js').then((module) => module.default);
createRoot(document.getElementById('root')).render(
  <LazyMotion features={loadMotionFeatures} strict>
    <App />
  </LazyMotion>,
);
