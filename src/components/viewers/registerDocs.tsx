// Markdown and text files open in DocumentView (M4) instead of the read-only TextView.
import { setRenderer } from './FileViewer';
import { DocumentView } from '../DocumentView';

setRenderer('markdown', ({ loaded, loc, reload }) => (
  <DocumentView key={loc.path} loaded={loaded} loc={loc} reload={reload} kind="markdown" />
));
setRenderer('text', ({ loaded, loc, reload }) => (
  <DocumentView key={loc.path} loaded={loaded} loc={loc} reload={reload} kind="text" />
));
