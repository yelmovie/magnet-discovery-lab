export interface TagWords { title: string; same: string; differ: string; close: string }
export function predictionTag(predicted: string | null | undefined, matched: boolean | null | undefined, words: TagWords): { predicted: string; matched: boolean; stamp: string } | null;
export function showPredictionTag(host: HTMLElement, predicted: string | null | undefined, matched: boolean | null | undefined, words: TagWords, options?: { className?: string; ms?: number }): HTMLButtonElement | null;
