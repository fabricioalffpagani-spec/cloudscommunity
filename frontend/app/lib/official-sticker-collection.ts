const phrases = [
  "Bom dia!", "Boa noite!", "Oi, sumido!", "Partiu!", "Bora?", "Valeu!",
  "Tamo junto", "Pode contar!", "Que saudade!", "Um abraço", "Amei!", "Que fofo!",
  "Nossa!", "Socorro!", "Eu sabia!", "Chocante!", "É sério?", "Faz sentido",
  "Concordo!", "Sem chance", "Calma aí", "Tô de olho", "Só observando",
  "Deu certo!", "Parabéns!", "Merecido!", "Tô cansado", "Já volto!",
];

const subjects = [
  { id: "a", name: "Gato", colors: ["#ffb984", "#ffe8cc"], shape: "M70 76 59 27l42 27h38l42-27-10 49c19 14 22 43 6 58-24 22-91 22-114 0-16-15-12-44 7-58Z" },
  { id: "b", name: "Sapo", colors: ["#86d99d", "#dcfce7"], shape: "M53 92c0-15 10-25 23-30 0-31 35-35 44-13 10-22 44-18 44 13 13 5 23 15 23 30 16 32-11 57-67 57S37 124 53 92Z" },
  { id: "c", name: "Robô", colors: ["#94c5fc", "#dbeafe"], shape: "M114 58V36h12v22h38q15 0 15 15v12h13v29h-13v13q0 16-15 16H76q-15 0-15-16v-13H48V85h13V73q0-15 15-15Z" },
  { id: "d", name: "Café", colors: ["#c78a64", "#fee5d8"], shape: "M49 64h128v7h8c36 0 39 54 0 54h-17q-7 20-27 20H85q-24 0-31-27Zm126 20-4 27h14c19 0 18-27 0-27Z" },
  { id: "e", name: "Fantasma", colors: ["#d5baf8", "#f3e8ff"], shape: "M60 142V83a60 60 0 0 1 120 0v59l-15-8-15 15-15-12-15 12-15-12-15 12-15-15Z" },
  { id: "f", name: "Raposa", colors: ["#fa9c5d", "#ffedd5"], shape: "M51 38 105 66h30l54-28-11 59-13 26-45 30-45-30-13-26Z" },
  { id: "g", name: "Capivara", colors: ["#c69b69", "#faeddc"], shape: "M59 98V78c0-11 7-16 14-17 7-17 28-22 41-10 10-12 33-8 37 9 26 5 38 23 38 47 0 28-21 39-56 39H96c-32 0-48-21-37-48Z" },
  { id: "h", name: "Foguete", colors: ["#f695af", "#fce7f3"], shape: "M120 23c35 27 43 56 36 94l23 22-30-5-12 22h-34l-12-22-30 5 23-22c-7-38 1-67 36-94Z" },
  { id: "i", name: "Polvo", colors: ["#a49cf7", "#e0e7ff"], shape: "M64 99q-7-63 56-63t56 63c18 6 20 26 8 37-12 10-22 3-31 0-3 14-20 15-33 4-13 11-30 10-33-4-9 3-19 10-31 0-12-11-10-31 8-37Z" },
  { id: "j", name: "Saturno", colors: ["#ffd37d", "#fef3c7"], shape: "M130 41c30 4 47 26 46 49 33 1 43 17 16 32-12 6-29 10-47 9-23 20-71 10-82-19-43-7-49-28-14-39l24-5a53 53 0 0 1 57-27Zm-68 48c-19 4-20 10 0 14Zm108 26c21-6 25-11 6-13Z" },
];

export const legacyStickers = [
  "alegria", "risada", "amor", "piscadinha", "festa", "oi", "surpresa", "sono", "triste", "choro",
  "bravo", "confuso", "pensativo", "silencioso", "beijo", "legal", "brilho", "nervoso", "coracao", "vitoria",
].map((slug) => ({
  id: `clouds-official-${slug}`,
  title: `Nuvem · ${slug}`,
  theme: "cloud",
  mediaUrl: `/api/stickers/system/${slug}?v=2`,
}));

export const officialStickerThemes = [{ id: "cloud", name: "Nuvens" }, ...subjects.map(({ id, name }) => ({ id, name }))];

export const officialStickerCollection = [...legacyStickers, ...subjects.flatMap(({ id: theme, name }) =>
  phrases.map((phrase, index) => {
    const slug = `oficial-${theme}-${index + 1}`;
    return { id: slug, title: `${name} · ${phrase}`, theme, mediaUrl: `/api/stickers/system/${slug}?v=2` };
  }),
)];

export function officialStickerArt(slug: string) {
  const match = /^oficial-([a-j])-([1-9]|1[0-9]|2[0-8])$/.exec(slug);
  if (!match) return null;
  const subject = subjects.find(({ id }) => id === match[1]);
  const expression = Number(match[2]) - 1;
  if (!subject) return null;
  const [ink, paper] = subject.colors;
  const phrase = phrases[expression];
  const mouths = ["M108 112q12 15 24 0", "M106 115q14-13 28 0", "M113 111a7 7 0 1 0 14 0 7 7 0 1 0-14 0", "M111 113h18"];
  const eyes = [
    '<circle cx="100" cy="96" r="5"/><circle cx="140" cy="96" r="5"/>',
    '<path d="M92 98q8-12 16 0m24 0q8-12 16 0" fill="none" stroke="#312838" stroke-width="4"/>',
    '<circle cx="100" cy="96" r="6"/><path d="M133 97h14" stroke="#312838" stroke-width="4"/>',
  ];
  const badge = ["✦", "♡", "!", "?", "✧", "♪", "★"][expression % 7];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" role="img" aria-label="${subject.name} · ${phrase}">
    <path d="${subject.shape}" fill="${ink}" stroke="#fff" stroke-width="10" stroke-linejoin="round" fill-rule="evenodd"/>
    <path d="${subject.shape}" fill="none" stroke="#392d40" stroke-width="2.5" stroke-linejoin="round"/>
    <g fill="#312838" stroke-linecap="round">${eyes[expression % eyes.length]}</g>
    <path d="${mouths[expression % mouths.length]}" fill="none" stroke="#312838" stroke-width="4" stroke-linecap="round"/>
    <ellipse cx="89" cy="115" rx="7" ry="4" fill="#ef759c" opacity=".7"/><ellipse cx="152" cy="115" rx="7" ry="4" fill="#ef759c" opacity=".7"/>
    <circle cx="180" cy="40" r="17" fill="${paper}" stroke="#fff" stroke-width="4"/>
    <text x="180" y="47" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="20" fill="#392d40">${badge}</text>
    <rect x="22" y="161" width="196" height="46" rx="22" fill="${paper}" stroke="#fff" stroke-width="7"/>
    <text x="120" y="191" text-anchor="middle" fill="#312838" font-weight="800" font-family="sans-serif" font-size="20">${phrase}</text>
  </svg>`;
}
