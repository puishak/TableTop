// Local declarations for dependencies that ship no types (instead of adding @types packages).
declare module 'markdown-it-task-lists' {
  import type MarkdownIt from 'markdown-it';
  const taskLists: (
    md: MarkdownIt,
    opts?: { enabled?: boolean; label?: boolean; labelAfter?: boolean },
  ) => void;
  export default taskLists;
}
