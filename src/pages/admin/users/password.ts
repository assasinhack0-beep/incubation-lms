export function genPassword() {
  const words = ['Swift', 'Brave', 'Bright', 'Clever', 'Rapid', 'Solid', 'Sharp', 'Happy']
  const nouns = ['Falcon', 'Tiger', 'River', 'Rocket', 'Comet', 'Cedar', 'Lion', 'Star']
  const a = crypto.getRandomValues(new Uint32Array(3))
  return `${words[a[0] % words.length]}${nouns[a[1] % nouns.length]}${1000 + (a[2] % 9000)}`
}
