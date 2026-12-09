/** Starting password: two words + 4 random letters/digits (always has a letter and a number). */
export function genPassword() {
  const words = ['Swift', 'Brave', 'Bright', 'Clever', 'Rapid', 'Solid', 'Sharp', 'Happy', 'Calm', 'Bold', 'Keen', 'Noble']
  const nouns = ['Falcon', 'Tiger', 'River', 'Rocket', 'Comet', 'Cedar', 'Lion', 'Star', 'Maple', 'Orbit', 'Delta', 'Ember']
  const chars = 'abcdefghjkmnpqrstuvwxyz'
  const a = crypto.getRandomValues(new Uint32Array(8))
  const tail = chars[a[2] % chars.length] + chars[a[3] % chars.length] + (10 + (a[4] % 90)) + chars[a[5] % chars.length]
  return `${words[a[0] % words.length]}${nouns[a[1] % nouns.length]}-${tail}`
}
