/** 主站的分頁。介紹頁的選單也用這一份，兩邊才會長得一樣 */
export const TABS = [
  { id: 'pokemon', label: '寶可夢', league: true },
  { id: 'types', label: '屬性', league: true },
  { id: 'moves', label: '招式', league: false },
  { id: 'team', label: '隊伍', league: true },
  { id: 'cup', label: '特別盃', league: true },
  { id: 'sim', label: '對戰模擬', league: true },
  { id: 'box', label: '箱子', league: true },
] as const;

export type TabId = (typeof TABS)[number]['id'];
