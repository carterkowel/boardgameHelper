import './style.css';
import { mountCribbageCounter } from './cribbage/counter-ui';

const app = document.querySelector<HTMLElement>('#app');
if (!app) throw new Error('#app element is missing from index.html');
mountCribbageCounter(app);
