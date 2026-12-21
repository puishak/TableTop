// File type detection by extension (spec §7.2).
import { extname } from '../lib/paths';

export type Category = 'image' | 'video' | 'audio' | 'pdf' | 'markdown' | 'text' | 'unsupported';

const IMAGE = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'bmp', 'ico', 'svg'];
const VIDEO = ['mp4', 'm4v', 'webm', 'ogv', 'mov', 'mkv'];
const AUDIO = ['mp3', 'wav', 'ogg', 'oga', 'opus', 'flac', 'm4a', 'aac'];
const MARKDOWN = ['md', 'markdown', 'mdx'];
const TEXT = [
  'txt',
  'log',
  'csv',
  'tsv',
  'json',
  'jsonc',
  'yaml',
  'yml',
  'toml',
  'ini',
  'cfg',
  'conf',
  'env',
  'xml',
  'html',
  'htm',
  'css',
  'scss',
  'less',
  'js',
  'mjs',
  'cjs',
  'jsx',
  'ts',
  'tsx',
  'mts',
  'cts',
  'py',
  'cs',
  'ps1',
  'psm1',
  'sh',
  'bash',
  'zsh',
  'sql',
  'java',
  'c',
  'h',
  'cpp',
  'hpp',
  'cc',
  'go',
  'rs',
  'rb',
  'php',
  'diff',
  'patch',
  'bat',
  'cmd',
  'gitignore',
  'gitattributes',
  'editorconfig',
  'properties',
  'lock',
  'svelte',
  'vue',
];

const byExt = new Map<string, Category>();
for (const [list, cat] of [
  [IMAGE, 'image'],
  [VIDEO, 'video'],
  [AUDIO, 'audio'],
  [MARKDOWN, 'markdown'],
  [TEXT, 'text'],
] as const) {
  for (const e of list) byExt.set(e, cat);
}
byExt.set('pdf', 'pdf');

/** Extensionless names that are text by convention. */
const TEXT_NAMES = new Set(['readme', 'license', 'makefile', 'dockerfile', 'changelog', 'authors']);

export function categoryOf(name: string): Category {
  const ext = extname(name);
  const cat = byExt.get(ext);
  if (cat) return cat;
  const base = name.toLowerCase();
  if (TEXT_NAMES.has(base) || (base.startsWith('.') && !base.slice(1).includes('.'))) return 'text';
  return 'unsupported';
}

export const isMedia = (name: string) => {
  const c = categoryOf(name);
  return c === 'image' || c === 'video';
};

const MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  svg: 'image/svg+xml',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  ogv: 'video/ogg',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg; codecs=opus',
  flac: 'audio/flac',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  pdf: 'application/pdf',
};

export function mimeOf(name: string): string {
  return MIME[extname(name)] ?? '';
}

/** highlight.js language for a text file, or null for plain text. */
export function languageOf(name: string): string | null {
  const ext = extname(name);
  const map: Record<string, string> = {
    js: 'javascript',
    mjs: 'javascript',
    cjs: 'javascript',
    jsx: 'javascript',
    ts: 'typescript',
    tsx: 'typescript',
    mts: 'typescript',
    cts: 'typescript',
    json: 'json',
    jsonc: 'json',
    html: 'xml',
    htm: 'xml',
    xml: 'xml',
    svg: 'xml',
    vue: 'xml',
    svelte: 'xml',
    css: 'css',
    scss: 'css',
    less: 'css',
    py: 'python',
    cs: 'csharp',
    ps1: 'powershell',
    psm1: 'powershell',
    sh: 'bash',
    bash: 'bash',
    zsh: 'bash',
    sql: 'sql',
    yaml: 'yaml',
    yml: 'yaml',
    toml: 'ini',
    ini: 'ini',
    cfg: 'ini',
    conf: 'ini',
    properties: 'ini',
    md: 'markdown',
    markdown: 'markdown',
    mdx: 'markdown',
    java: 'java',
    c: 'c',
    h: 'c',
    cpp: 'cpp',
    hpp: 'cpp',
    cc: 'cpp',
    go: 'go',
    rs: 'rust',
    rb: 'ruby',
    php: 'php',
    diff: 'diff',
    patch: 'diff',
    bat: 'dos',
    cmd: 'dos',
  };
  return map[ext] ?? null;
}
