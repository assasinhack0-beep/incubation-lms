export type Mode = { kind: 'student'; studentId: string } | { kind: 'admin'; studentId: string }

export const isUrl = (s: string) => /^https?:\/\/\S+$/i.test(s.trim())
