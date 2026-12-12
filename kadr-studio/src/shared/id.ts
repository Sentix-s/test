let counter = 0

/** Short, collision-resistant id (time + random + counter). */
export function uid(prefix = ''): string {
  counter = (counter + 1) % 0xffff
  const rnd = Math.floor(Math.random() * 0xffffffff).toString(36)
  return `${prefix}${Date.now().toString(36)}${rnd}${counter.toString(36)}`
}
