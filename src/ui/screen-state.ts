// What the menus remember while they are closed. It stands apart from them because the title clears it before they are downloaded (late.ts).
export type FoundryTab = 'masters' | 'keepsakes' | 'runes' | 'goals';
export type Fold = '' | 'more' | 'feats' | 'done' | 'looks';
export const metaState = { foundryTab: 'masters' as FoundryTab, /** what is open on each tab */ at: {} as Partial<Record<FoundryTab, string>> };
export const goalState = { sel: '', fold: '' as Fold, /** the gift opened on this end screen */ got: '' };
export const campaign: { at: string; /** the question before everything opens */ sure: boolean } = { at: '', sure: false };
export const settingsState = { erase: false };
