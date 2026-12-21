import { render } from 'preact';
import '../styles/base.css';
import './app.css';
import { App } from './App';

const el = document.getElementById('app');
if (el) render(<App />, el);

// Dev/E2E-only test hooks (compiled out of production builds).
if (import.meta.env.DEV || import.meta.env.MODE === 'e2e') {
  void import('../dev/hooks').then((m) => m.installDevHooks());
}
