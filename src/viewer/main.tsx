import { render } from 'preact';
import '../styles/base.css';

function Viewer() {
  return <main data-testid="viewer-root">Viewer</main>;
}

const el = document.getElementById('viewer');
if (el) render(<Viewer />, el);
