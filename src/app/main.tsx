import { render } from 'preact';
import '../styles/base.css';
import './app.css';
import { App } from './App';

const el = document.getElementById('app');
if (el) render(<App />, el);
