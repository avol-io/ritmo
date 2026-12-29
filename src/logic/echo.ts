export interface Rhythm { name?: string; hits: number[] }

/** Otto caselle: 1 e 2 e 3 e 4 e. */
const r = (s: string, name?: string): Rhythm => ({ name, hits: [...s].flatMap((c, i) => (c === 'x' ? [i / 2] : [])) })

export const LEVELS: { name: string; rhythms: Rhythm[] }[] = [
  { name: 'Semplice', rhythms: ['x.x.x.x.', 'x...x...', 'x.x.x...', '..x...x.', 'x.x...x.', 'x...x.x.', '..x.x.x.'].map((s) => r(s)) },
  {
    name: 'Con i levare',
    rhythms: [r('x.x.xxx.', 'Passo passo triple step'), r('xxx.x.x.'), r('xxx.xxx.', 'Due triple step'), r('x.xxx.x.'), r('x...xxx.'), r('..x.xxx.'), r('xxx...x.')],
  },
  {
    name: 'Sincopato',
    rhythms: [r('x..x....', 'Charleston'), r('x..x..x.'), r('x..xx...'), r('.x.xx.x.'), r('x..x.xx.'), r('.xx..xx.'), r('xx.xx.x.')],
  },
]

export function pick(level: number, not: Rhythm | null, rnd = Math.random): Rhythm {
  const pool = LEVELS[level].rhythms.filter((x) => x !== not)
  return pool[Math.floor(rnd() * pool.length)]
}
