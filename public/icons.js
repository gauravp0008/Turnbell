const shapes = {
  desk: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M10 9v12"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/>',
  display: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
  gear: '<path d="m10 2-.6 2.4-2 .9-2.2-1.1L2.6 8l1.8 1.9v4.2L2.6 16l2.6 3.8 2.2-1.1 2 .9.6 2.4h4l.6-2.4 2-.9 2.2 1.1 2.6-3.8-1.8-1.9V9.9L21.4 8l-2.6-3.8-2.2 1.1-2-.9L14 2z"/><circle cx="12" cy="12" r="3.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>',
  timer: '<circle cx="12" cy="14" r="8"/><path d="M10 2h4M12 14l3-3M18 7l1.5-1.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  pause: '<path d="M8.5 5v14M15.5 5v14" stroke-width="3"/>',
  play: '<path d="M6 4v16l13-8z"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  done: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  people: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20v-1.5A4.5 4.5 0 0 1 6.5 14h5a4.5 4.5 0 0 1 4.5 4.5V20M16 5a3.5 3.5 0 0 1 0 6.5M18 14.3c2 .5 4 1.8 4 4.2V20"/>',
  qr: '<path d="M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15h2v2h-2zM21 14v3M15 21h2M21 21h-1"/>',
  menu: '<path d="M5 12h.1M12 12h.1M19 12h.1" stroke-width="3.3"/>',
  audio: '<path d="M3 10v4m4.5-8v12M12 3v18m4.5-14v10M21 10v4" stroke-width="2.2"/>',
  bell: '<path d="M18 9a6 6 0 1 0-12 0c0 6-3 6-3 8h18c0-2-3-2-3-8M10 21h4"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  print: '<path d="M6 8V3h12v5M6 17H3V8h18v9h-3M6 14h12v7H6zM17 11h1"/>',
  bind: '<rect x="5" y="3" width="15" height="18" rx="2"/><path d="M3 7h4M3 12h4M3 17h4M11 8h5M11 12h4"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2"/>',
  search: '<circle cx="10" cy="10" r="6.5"/><path d="m15 15 5 5"/>',
  swap: '<path d="M3 7h17m-5-5 5 5-5 5M21 17H4m5-5-5 5 5 5"/>',
  expand: '<path d="M8 3H3v5M16 3h5v5M3 16v5h5M21 16v5h-5"/>',
  ticket: '<path d="M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4zM14 6v2m0 3v2m0 3v2"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4M17 3v4M3 10h18"/>',
  skip: '<path d="M5 5v14l11-7zM19 5v14"/>',
  link: '<path d="M9 15l6-6M11 6l2-2a5 5 0 1 1 7 7l-2 2M6 11l-2 2a5 5 0 1 0 7 7l2-2"/>'
};

export function icon(name, size = 18) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes[name]}</svg>`;
}

// Smooth, interleaving curves keep the ticket recognizable at a distance.
export function waves() {
  const paths = Array.from({length: 42}, (_,i) => {
    const d = `M -10 ${262 + i*1.9} C 118 ${270 - i*3.7}, 120 ${-50 + i*8}, 226 ${102 + i*3.8}
      S 330 ${320 - i*9.1}, 440 ${-52 + i*3.4}`;
    return `<path d="${d}"/>`;
  }).join('');
  return `<svg class="waves" viewBox="0 0 420 260" preserveAspectRatio="none" aria-hidden="true"
    fill="none" stroke="currentColor" stroke-width="1">${paths}</svg>`;
}

export function illustration() {
  return `<svg viewBox="0 0 300 135" class="phone-art" aria-hidden="true">
    <g fill="none" stroke="#a5c4aa" stroke-width="1.4" stroke-dasharray="4 5">
      <path d="M-5 94Q32 55 66 91t65-14T239 67q39 20 80-10"/>
      <circle cx="152" cy="96" r="85"/><circle cx="152" cy="96" r="66"/>
    </g>
    <g transform="rotate(9 155 92)">
      <rect x="110" y="21" width="86" height="156" rx="15" fill="#bbdc9a" stroke="#154a3c" stroke-width="3"/>
      <rect x="106" y="21" width="86" height="156" rx="15" fill="#164f40" stroke="#154a3c" stroke-width="3"/>
      <rect x="110" y="25" width="78" height="144" rx="12" fill="#fbfff4"/>
      <rect x="136" y="30" width="26" height="5" rx="3" fill="#164f40"/>
      <path d="M124 48h50M124 55h34M124 122h50M124 129h34" stroke="#bcd6c1" stroke-width="3.5" stroke-linecap="round"/>
    </g>
    <g transform="rotate(-9 154 84)">
      <path d="M98 57h105a5 5 0 0 1 5 5v13a8 8 0 0 0 0 16v13a5 5 0 0 1-5 5H98a5 5 0 0 1-5-5V91a8 8 0 0 0 0-16V62a5 5 0 0 1 5-5Z" fill="#d0f79a" stroke="#154a3c" stroke-width="2.4"/>
      <path d="M178 58v50" stroke="#164f40" stroke-width="1.8" stroke-dasharray="4 4"/>
      <text x="110" y="92" fill="#103f36" font-size="26" font-weight="700">A031</text>
      <path d="M187 72v22m4-22v22m4-22v22" stroke="#164f40" stroke-width="2"/>
    </g>
    <path d="m73 37 4 10 10 4-10 4-4 10-4-10-10-4 10-4zM237 93l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="#fff" stroke="#15533d" stroke-width="1.8"/>
    <path d="m220 47 8-10m-3 19 14-4m-27-11 2-11" stroke="#15533d" stroke-width="3" stroke-linecap="round"/>
  </svg>`;
}
