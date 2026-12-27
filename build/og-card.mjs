// Pure shared SVG renderer for action and product sharing cards. No filesystem/network work.
export const escapeSvg = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Hand-drawn geometric motifs, a quiet echo of Amazigh jewellery and weaving.
const heart = '<path d="M0 64C-19 48-84 7-84-39C-84-82-28-102 0-58C28-102 84-82 84-39C84 7 19 48 0 64Z"/>';
const icons = {
  heart: `<g transform="translate(0 10)">${heart}<path d="M-36-24L0-51L36-24L0 19Z" fill="none" stroke="#5d192c" stroke-width="3"/><path d="M-15-17V6M15-17V6M-27-33Q0-8 27-33M-27 21Q0-4 27 21" fill="none" stroke="#5d192c" stroke-width="4"/></g>`,
  envelope: '<rect x="-88" y="-53" width="176" height="120" rx="8"/><path d="M-82-44L0 16L82-44M-82 59L-30 13M82 59L30 13"/><path d="M0-85L8-74L0-63L-8-74Z"/>',
  live: '<rect x="-21" y="-80" width="42" height="105" rx="21"/><path d="M-44-13V4C-44 66 44 66 44 4V-13M0 51V85M-28 85H28M-66-58Q-91-30-66-2M66-58Q91-30 66-2M-84-76Q-122-30-84 16M84-76Q122-30 84 16"/>',
  check: '<path d="M0-95L78-61V4C78 41 45 74 0 95C-45 74-78 41-78 4V-61Z"/><path d="M-38-4L-9 25L43-31"/>',
  rings: '<circle cx="-40" cy="7" r="58"/><circle cx="40" cy="7" r="58"/><path d="M-40-74L-27-90L-40-106L-53-90ZM40-74L53-90L40-106L27-90Z"/>',
  jewel: '<path d="M-85-39L-45-83H45L85-39L0 83Z"/><path d="M-85-39H85M-45-83L-26-39L0 83L26-39L45-83M-26-39L0-83L26-39"/><path d="M-104 34L-95 43L-104 52L-113 43ZM103-104L112-95L103-86L94-95Z"/>',
  couple: `<g transform="translate(-45 0) scale(.72)">${heart}</g><g transform="translate(45 32) scale(.72)">${heart}</g>`,
  ring: '<circle cx="0" cy="23" r="67"/><path d="M-38-78L-19-104H19L38-78L0-43ZM-38-78H38M-19-104L0-43L19-104M-89-101L-74-86M89-101L74-86M0-139V-120"/>',
  book: '<path d="M0-55Q-48-92-100-67V74Q-48 49 0 86Q48 49 100 74V-67Q48-92 0-55ZM0-55V86M-77-38Q-49-46-23-27M-77-10Q-49-18-23 1M-77 18Q-49 10-23 29M23-27Q49-46 77-38M23 1Q49-18 77-10M23 29Q49 10 77 18"/>',
  mountains: '<path d="M-108 72L-32-66L13 13L51-42L113 72ZM-54-26L-32-9L-13-31M32-14L51 1L66-17M-95 98H101"/><circle cx="58" cy="-95" r="18"/>',
};

export function cardSvg(card) {
  const top = card.top ?? (card.lines.length === 3 ? 249 : card.secondary ? 278 : 294);
  const lineHeight = card.size * 1.15;
  const lines = card.lines.map((line, i) => `<text x="86" y="${top + lineHeight * i}" font-family="Georgia, 'Times New Roman', serif" font-size="${card.size}" font-weight="bold" fill="#fffaf3">${escapeSvg(line)}</text>`).join('');
  const secondaryLines = card.secondaryLines || (card.secondary ? [card.secondary] : []);
  const secondarySize = card.secondarySize ?? (card.id === 'boutique' ? 34 : 38);
  const secondaryTop = card.secondaryTop ?? (top + lineHeight * card.lines.length + 12);
  const secondary = secondaryLines.map((line, i) => `<text x="88" y="${secondaryTop + i * secondarySize * 1.25}" font-family="Arial, sans-serif" font-size="${secondarySize}" font-weight="normal" fill="#f1d8a1">${escapeSvg(line)}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
${card.title ? `<title>${escapeSvg(card.title)}</title>` : ''}
<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2=".8"><stop stop-color="#3f0e20"/><stop offset=".62" stop-color="#7a1f35"/><stop offset="1" stop-color="#4c1325"/></linearGradient>
  <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fae9ba"/><stop offset=".43" stop-color="#dfb65e"/><stop offset="1" stop-color="#bc9149"/></linearGradient>
  <radialGradient id="glow"><stop stop-color="#d7a750" stop-opacity=".2"/><stop offset="1" stop-color="#d7a750" stop-opacity="0"/></radialGradient>
  <pattern id="weave" width="34" height="68" patternUnits="userSpaceOnUse"><path d="M17 0L32 17L17 34L2 17ZM17 34L32 51L17 68L2 51Z" fill="none" stroke="#e1bc79" stroke-width="1"/><path d="M9 17H25M17 9V25M9 51H25M17 43V59" stroke="#e1bc79" stroke-width="1"/></pattern>
</defs>
<rect width="1200" height="630" fill="url(#bg)"/>
<circle cx="960" cy="310" r="310" fill="url(#glow)"/>
<path d="M0 489C260 425 399 562 666 499S1000 421 1200 500" stroke="#e1bc79" stroke-opacity=".045" stroke-width="90" fill="none"/>
<rect x="32" y="31" width="1136" height="568" rx="3" fill="none" stroke="#d5ae65" stroke-opacity=".45"/>
<path d="M32 89V31H90M1110 31H1168V89M1168 541V599H1110M90 599H32V541" fill="none" stroke="url(#gold)" stroke-width="3"/>
<rect x="1108" y="80" width="34" height="470" fill="url(#weave)" opacity=".14"/>
<g transform="translate(104 103) scale(.20)" fill="url(#gold)">${heart}</g>
<text x="136" y="113" font-family="Arial, sans-serif" font-size="31" font-weight="bold" letter-spacing="7" fill="#efd29a">TAYRI</text>
<path d="M87 158H378" stroke="#d5ae65" stroke-width="1"/>
${lines}${secondary}
<g transform="translate(947 317)">
  <circle r="134" fill="#451022" fill-opacity=".34" stroke="#d3ab64" stroke-opacity=".35"/>
  <circle r="146" fill="none" stroke="#d3ab64" stroke-opacity=".12"/>
  <path d="M0-156L7-147L0-138L-7-147ZM0 138L7 147L0 156L-7 147Z" fill="#e2bd78"/>
  <g fill="${['heart', 'couple'].includes(card.icon) ? 'url(#gold)' : 'none'}" stroke="url(#gold)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${icons[card.icon]}</g>
</g>
<text x="88" y="552" font-family="Arial, sans-serif" font-size="22" letter-spacing="3" fill="#dfc49b">LAMIA FEMME BERBÈRE</text>
<path d="M803 552H1081" stroke="#d5ae65" stroke-opacity=".45"/>
<path d="M931 552L940 543L949 552L940 561Z" fill="#d5ae65"/>
</svg>`;
}

