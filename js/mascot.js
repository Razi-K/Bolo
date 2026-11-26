// Bolo the bulbul: original mascot drawn as inline SVG.
// Moods: 'idle', 'happy', 'cheer', 'think', 'sad'

export function mascot(mood = 'idle', size = 120) {
  const wingsUp = mood === 'cheer';
  const eyes = (() => {
    if (mood === 'happy' || mood === 'cheer') {
      return `<path d="M44 52q6-7 12 0" stroke="#1d2b36" stroke-width="4" fill="none" stroke-linecap="round"/>
              <path d="M66 52q6-7 12 0" stroke="#1d2b36" stroke-width="4" fill="none" stroke-linecap="round"/>`;
    }
    const look = mood === 'think' ? -3 : 0;
    const lid = mood === 'sad' ? `<path d="M41 44l16 4M81 44l-16 4" stroke="#1d2b36" stroke-width="3.5" stroke-linecap="round"/>` : '';
    return `<circle cx="50" cy="52" r="10" fill="#fff"/><circle cx="72" cy="52" r="10" fill="#fff"/>
            <circle cx="${51 + look}" cy="${53 + look}" r="5.5" fill="#1d2b36"/><circle cx="${73 + look}" cy="${53 + look}" r="5.5" fill="#1d2b36"/>
            <circle cx="${53 + look}" cy="${51 + look}" r="1.8" fill="#fff"/><circle cx="${75 + look}" cy="${51 + look}" r="1.8" fill="#fff"/>${lid}`;
  })();
  const leftWing = wingsUp
    ? `<path d="M30 70 C10 60 8 40 14 32 C22 44 30 52 38 60z" fill="#0b7f80"/>`
    : `<path d="M30 66 C18 74 18 92 30 98 C34 88 38 78 38 70z" fill="#0b7f80"/>`;
  const rightWing = wingsUp
    ? `<path d="M90 70 C110 60 112 40 106 32 C98 44 90 52 82 60z" fill="#0b7f80"/>`
    : `<path d="M90 66 C102 74 102 92 90 98 C86 88 82 78 82 70z" fill="#0b7f80"/>`;
  const mouth = mood === 'cheer' || mood === 'happy'
    ? `<path d="M55 66 L61 74 L67 66 Z" fill="#F5A524"/><path d="M57 70q4 6 8 0" fill="#e5484d"/>`
    : mood === 'sad'
      ? `<path d="M55 68 L61 64 L67 68 L61 72 Z" fill="#F5A524"/>`
      : `<path d="M54 64 L61 74 L68 64 Z" fill="#F5A524"/>`;
  return `<svg class="mascot mascot-${mood}" width="${size}" height="${size}" viewBox="0 0 120 120" aria-hidden="true">
    <ellipse cx="60" cy="114" rx="26" ry="4" fill="#000" opacity=".08"/>
    <path d="M50 22 C46 6 60 2 70 8 C64 10 62 14 64 20z" fill="#1d2b36"/>
    <path d="M60 16 C56 4 74 2 80 12 C72 12 68 16 68 22z" fill="#1d2b36"/>
    <path d="M60 104 C70 116 86 112 88 100z" fill="#F2555A"/>
    <path d="M60 18 C88 18 98 42 96 66 C94 92 80 106 60 106 C40 106 26 92 24 66 C22 42 32 18 60 18z" fill="#0FA3A3"/>
    <path d="M60 60 C78 60 84 76 82 88 C80 98 70 104 60 104 C50 104 40 98 38 88 C36 76 42 60 60 60z" fill="#C9F2EC"/>
    <path d="M60 18 C74 18 82 24 86 32 C76 28 44 28 34 32 C38 24 46 18 60 18z" fill="#1d2b36" opacity=".9"/>
    ${leftWing}${rightWing}
    <circle cx="40" cy="64" r="5" fill="#F2555A" opacity=".35"/><circle cx="82" cy="64" r="5" fill="#F2555A" opacity=".35"/>
    ${eyes}${mouth}
    <path d="M50 104 v8 M46 112 h8 M70 104 v8 M66 112 h8" stroke="#F5A524" stroke-width="3.5" stroke-linecap="round"/>
  </svg>`;
}

// Simple friendly avatar for dialogue characters (circle with initial, colour by name)
const COLORS = ['#F2555A', '#5B5FE0', '#E8890C', '#1690D8', '#C2409A', '#0FA3A3', '#2BB673'];
export function avatar(name, size = 44) {
  let hash = 0;
  for (const c of name) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
  const col = COLORS[hash % COLORS.length];
  const initial = name === 'You' ? '★' : name.replace(/^(Mrs|Mr|Ms)\s+/, '')[0];
  return `<svg width="${size}" height="${size}" viewBox="0 0 44 44" aria-hidden="true">
    <circle cx="22" cy="22" r="21" fill="${col}"/><circle cx="22" cy="22" r="21" fill="none" stroke="rgba(0,0,0,.12)" stroke-width="2"/>
    <text x="22" y="28.5" text-anchor="middle" font-size="18" font-weight="800" fill="#fff" font-family="ui-rounded, system-ui, sans-serif">${initial}</text>
  </svg>`;
}
