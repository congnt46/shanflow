// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
const READERS = new Set(['ls', 'cat', 'head', 'tail', 'wc', 'nl', 'grep', 'egrep', 'fgrep', 'rg', 'find', 'tree', 'stat', 'du', 'pwd', 'echo', 'sort', 'cut', 'tr', 'basename', 'dirname', 'realpath', 'sed', 'git'])
const GIT_READS = new Set(['grep', 'log', 'show', 'diff', 'status', 'ls-files', 'blame', 'rev-parse'])
const RUNS_OR_WRITES: Record<string, RegExp> = {
  rg: /^--(pre|hostname-bin)/,
  find: /^-(exec|execdir|ok|okdir|delete|fprint|fprint0|fprintf|fls)$/,
  git: /^(-O|--open-files-in-pager|--output|--ext-diff)/,
  tree: /^-o/,
  sort: /^(-\w*o|--o|--co)/
}
const QUIET = /(^|\s)2>(\/dev\/null|&1)(?=\s|$|[|;&])/g
const DOT_GLOB = /(^|\/)\.[^/]*[*?[]/

interface Word {
  text: string
  glob: string
}

export function readOnlyCommand(line: string, inside: (path: string) => boolean): boolean {
  const commands = commandsOf(line.replace(QUIET, '$1'))
  return !!commands?.length && commands.every((words) => reads(words, inside))
}

function reads(words: Word[], inside: (path: string) => boolean): boolean {
  const [name, ...args] = words.map((w) => w.text)
  if (!name || !READERS.has(name)) return false
  if (name === 'git' && !GIT_READS.has(args[0] ?? '')) return false
  if (name === 'sed' && !(args[0] === '-n' && /^\d+(,\d+)?p$/.test(args[1] ?? ''))) return false
  const banned = RUNS_OR_WRITES[name]
  if (banned && args.some((a) => banned.test(a))) return false
  if (words.some((w) => DOT_GLOB.test(w.glob))) return false
  return args.every((a) => pathsIn(a).every(inside))
}

function pathsIn(word: string): string[] {
  const paths = [word]
  const eq = word.indexOf('=')
  if (eq >= 0) paths.push(word.slice(eq + 1))
  const at = word.search(/[/~]/)
  if (word.startsWith('-') && at > 0) paths.push(word.slice(at))
  return paths.filter(Boolean)
}

function commandsOf(line: string): Word[][] | undefined {
  return new Splitter(line).run()
}

class Splitter {
  private readonly commands: Word[][] = []
  private words: Word[] = []
  private word: Word | undefined
  private plain = true
  private quote = ''

  public constructor(private readonly line: string) {}

  public run(): Word[][] | undefined {
    for (let i = 0; i < this.line.length && this.plain; i++) i = this.quote ? this.quoted(i) : this.bare(i)
    if (this.quote || !this.plain) return undefined
    this.next()
    return this.commands.every((w) => w.length) ? this.commands : undefined
  }

  private quoted(i: number): number {
    const c = this.line[i]!
    const after = this.line[i + 1] ?? ''
    const double = this.quote === '"'
    if (c === this.quote) this.quote = ''
    else if (double && (c === '$' || c === '`')) this.plain = false
    else if (double && c === '\\' && '$`"\\'.includes(after)) return this.add(after), i + 1
    else this.add(c)
    return i
  }

  private bare(i: number): number {
    const c = this.line[i]!
    if (c === '|' || c === '&') return this.join(i)
    if (c === '\\') return this.add(this.line[i + 1] ?? ''), i + 1
    if (c === "'" || c === '"') this.quote = c
    if (c === ' ' || c === '\t') this.end()
    else if (c === ';') this.next()
    else if ('$`()<>\n\r'.includes(c)) this.plain = false
    else this.add(this.quote ? '' : c, !this.quote)
    return i
  }

  private join(i: number): number {
    const c = this.line[i]
    const doubled = this.line[i + 1] === c
    if (c === '&' && !doubled) this.plain = false
    this.next()
    return doubled ? i + 1 : i
  }

  private add(text: string, unquoted = false): void {
    this.word ??= { text: '', glob: '' }
    this.word.text += text
    if (unquoted) this.word.glob += text
  }

  private end(): void {
    if (this.word) this.words.push(this.word)
    this.word = undefined
  }

  private next(): void {
    this.end()
    this.commands.push(this.words)
    this.words = []
  }
}
