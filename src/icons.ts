// Inline SVG icons (stroke-based, 16px grid).

const svg = (body: string) =>
  `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const icons = {
  sidebar: svg('<rect x="1.5" y="2.5" width="13" height="11" rx="2"/><path d="M6 2.5v11"/>'),
  folder: svg('<path d="M1.5 4.5a1 1 0 0 1 1-1h3.6l1.4 1.5h5.5a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1h-10.5a1 1 0 0 1-1-1z"/>'),
  toc: svg('<path d="M2 4h1.5M2 8h1.5M2 12h1.5M6 4h8M6 8h8M6 12h8"/>'),
  follow: svg('<path d="M8 2.5v9M4 8l4 4 4-4M3 14h10"/>'),
  theme: svg('<circle cx="8" cy="8" r="5.5"/><path d="M8 2.5a5.5 5.5 0 0 0 0 11z" fill="currentColor"/>'),
  settings: svg('<path d="M2 4.5h7M12 4.5h2M2 11.5h2M7 11.5h7"/><circle cx="10.5" cy="4.5" r="1.5"/><circle cx="5.5" cy="11.5" r="1.5"/>'),
  preview: svg('<path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8s-2.4 4.5-6.5 4.5S1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>'),
  source: svg('<path d="M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5"/>'),
  split: svg('<rect x="1.5" y="2.5" width="13" height="11" rx="2"/><path d="M8 2.5v11"/>'),
  up: svg('<path d="M4 10l4-4 4 4"/>'),
  down: svg('<path d="M4 6l4 4 4-4"/>'),
  star: svg('<path d="M8 1.8l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2 .7-4.3-3.1-3 4.3-.6z"/>'),
  pin: svg('<path d="M10 1.8 14.2 6l-2.4.8-2.6 2.6.3 3.1-1.3 1.3-2.6-2.6L2.5 14l-.5-.5 2.8-3.1L2.2 7.8l1.3-1.3 3.1.3 2.6-2.6z"/>'),
  newFile: svg('<path d="M9 1.5H4a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V5.5z"/><path d="M9 1.5v4h4M8 8v4M6 10h4"/>'),
  bold: svg('<path d="M4.5 2.5h4a2.75 2.75 0 0 1 0 5.5h-4zM4.5 8h4.75a2.75 2.75 0 0 1 0 5.5H4.5z" stroke-width="1.7"/>'),
  italic: svg('<path d="M6.5 2.5h6M3.5 13.5h6M9.5 2.5l-3 11"/>'),
  strike: svg('<path d="M2 8h12M11 4.5C10.5 3.3 9.3 2.5 8 2.5c-1.9 0-3 1-3 2.4 0 .9.5 1.6 1.4 2.1M5 11.5c.5 1.2 1.7 2 3 2 1.9 0 3-1 3-2.5"/>'),
  code: svg('<path d="M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5"/>'),
  link: svg('<path d="M6.8 9.2a3 3 0 0 0 4.2 0l2-2a3 3 0 0 0-4.2-4.2l-.9.9M9.2 6.8a3 3 0 0 0-4.2 0l-2 2a3 3 0 0 0 4.2 4.2l.9-.9"/>'),
  image: svg('<rect x="1.5" y="2.5" width="13" height="11" rx="1.5"/><circle cx="5.5" cy="6" r="1.2"/><path d="m14.5 11-3.5-3.5-6.5 6"/>'),
  bullets: svg('<circle cx="3" cy="4" r=".9" fill="currentColor"/><circle cx="3" cy="8" r=".9" fill="currentColor"/><circle cx="3" cy="12" r=".9" fill="currentColor"/><path d="M6 4h8M6 8h8M6 12h8"/>'),
  numbers: svg('<path d="M2 2.8 3 2.3v3.4M2 9.3c.3-.6 2-.8 2 .3 0 .7-2 1.5-2 2.4h2M6 4h8M6 8h8M6 12h8"/>'),
  tasks: svg('<rect x="1.5" y="2.5" width="4" height="4" rx="1"/><path d="m2.5 4.5 1 1 1.5-1.8"/><rect x="1.5" y="9.5" width="4" height="4" rx="1"/><path d="M8 4.5h6M8 11.5h6"/>'),
  quote: svg('<path d="M3 3.5v9M6.5 5h7M6.5 8h7M6.5 11h5"/>'),
  codeBlock: svg('<rect x="1.5" y="2.5" width="13" height="11" rx="1.5"/><path d="m6 6.5-2 1.5 2 1.5M10 6.5l2 1.5-2 1.5"/>'),
  table: svg('<rect x="1.5" y="2.5" width="13" height="11" rx="1.5"/><path d="M1.5 6.5h13M1.5 10h13M6 6.5v7M10.5 6.5v7"/>'),
  rule: svg('<path d="M2 8h12"/><path d="M4 4.5h8M4 11.5h8" opacity=".4"/>'),
  close: svg('<path d="M4 4l8 8M12 4l-8 8"/>'),
};
