import './styles/main.css';
import { OwnTVApp } from './app.js';

const root = document.getElementById('app');
const app = new OwnTVApp(root);
app.init();

// Expose for debugging on webOS Inspector
window.__owntv = app;
