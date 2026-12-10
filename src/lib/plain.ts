/** Ameen prefers no emoji in the app. Text that comes from the server (old push texts, AI summaries,
 *  the '🤖 ' marker on AI feedback) goes through this before it is shown. */
const EMOJI = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}]️?(‍[\p{Extended_Pictographic}]️?)*\s*/gu

export const plain = (s: string | null | undefined) => (s ?? '').replace(EMOJI, '').replace(/\s+$/, '')

/** AI feedback is stored with a leading robot emoji so it can be told apart from a trainer's. */
export const isAiFeedback = (s: string | null | undefined) => !!s && s.startsWith('🤖')
