import {
  ArrowRight,
  BookOpen,
  ChevronDown,
  Copy,
  Menu,
  Search,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'

import { Button } from '@/components/ui/button'
import { copyToClipboard } from '@/lib/copy-to-clipboard'

import { pages, protocols, python } from './content'

import './style.css'

function CopyButton({ label, read }: { label: string; read: () => string }) {
  const [message, setMessage] = useState('')
  useEffect(() => {
    if (!message) return
    const timer = window.setTimeout(() => setMessage(''), 1800)
    return () => window.clearTimeout(timer)
  }, [message])
  return (
    <Button
      variant='ghost'
      size='sm'
      onClick={async () =>
        setMessage((await copyToClipboard(read())) ? '已复制' : '请手动复制')
      }
    >
      <Copy size={14} />
      <span aria-live='polite'>{message || label}</span>
    </Button>
  )
}

function Samples() {
  const [index, setIndex] = useState(0)
  const protocol = protocols[index]
  const body = JSON.stringify(protocol.body, null, 2)
  const command =
    [
      'curl "$API_ORIGIN' + protocol.path + '"',
      ...[...protocol.headers, 'Content-Type: application/json'].map(
        (h) => '  -H "' + h + '"'
      ),
      '  --data-binary @- <<JSON',
    ].join(' \\\n') +
    '\n' +
    body +
    '\nJSON'
  return (
    <div className='sample'>
      <div className='tools'>
        <div>
          {protocols.map((p, i) => (
            <button
              key={p.name}
              aria-pressed={i === index}
              onClick={() => setIndex(i)}
            >
              {p.name}
            </button>
          ))}
        </div>
        <CopyButton label='复制' read={() => command} />
      </div>
      <pre>
        <code>
          {command.split('\n').map((line, i) => (
            <span
              key={i}
              className={
                line.startsWith('curl')
                  ? 'verb'
                  : line.includes('"')
                    ? 'arg'
                    : ''
              }
            >
              {line}
              {'\n'}
            </span>
          ))}
        </code>
      </pre>
    </div>
  )
}

function Portal() {
  const [route, setRoute] = useState(location.hash.slice(1))
  const [mobileNav, setMobileNav] = useState(false)
  const [query, setQuery] = useState('')
  const search = useRef<HTMLInputElement>(null)
  const article = useRef<HTMLElement>(null)
  const [id, section] = route.split('/')
  const page = pages.find((p) => p.id === id) || pages[0]
  const peers = pages.filter((p) => p.area === page.area)
  const hits = query.trim()
    ? pages.filter((p) =>
        JSON.stringify(p).toLowerCase().includes(query.trim().toLowerCase())
      )
    : []
  useEffect(() => {
    const change = () => {
      setRoute(location.hash.slice(1))
      setMobileNav(false)
      setQuery('')
    }
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        search.current?.focus()
      }
      if (e.key === 'Escape') {
        setQuery('')
        setMobileNav(false)
      }
    }
    window.addEventListener('hashchange', change)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('hashchange', change)
      window.removeEventListener('keydown', key)
    }
  }, [])
  useEffect(() => {
    document.title = page.heading + ' · 开发者文档'
    const target = document.getElementById('part-' + section)
    if (target) target.scrollIntoView()
    else window.scrollTo(0, 0)
  }, [page, section])
  return (
    <>
      <header>
        <div className='bar'>
          <a className='brand' href='#home'>
            <BookOpen size={23} />
            UoCode <small>文档</small>
          </a>
          <nav aria-label='文档栏目'>
            {['开发文档', 'API 参考', '工具集成'].map((area) => (
              <a
                key={area}
                aria-current={page.area === area ? 'page' : undefined}
                href={'#' + pages.find((p) => p.area === area)!.id}
              >
                {area}
              </a>
            ))}
          </nav>
          <div className='finder'>
            <Search size={15} />
            <input
              ref={search}
              aria-label='搜索文档'
              placeholder='搜索文档'
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <kbd>Ctrl K</kbd>
            {query.trim() && (
              <div className='results'>
                {hits.length ? (
                  hits.map((p) => (
                    <a
                      key={p.id}
                      href={'#' + p.id}
                      onClick={() => setQuery('')}
                    >
                      {p.title}
                      <small>{p.area}</small>
                    </a>
                  ))
                ) : (
                  <p>没有匹配的文档</p>
                )}
              </div>
            )}
          </div>
          <a
            className='console'
            href='http://127.0.0.1:5173/zh/dashboard/overview'
          >
            控制台
          </a>
        </div>
      </header>
      <main className='layout'>
        <aside className='side'>
          <Button
            variant='ghost'
            className='mobile-toggle'
            aria-expanded={mobileNav}
            onClick={() => setMobileNav(!mobileNav)}
          >
            <Menu />
            文档目录
          </Button>
          <nav className={mobileNav ? 'expanded' : ''} aria-label='章节'>
            {[...new Set(peers.map((p) => p.group))].map((group) => (
              <details key={page.id + group} open={page.group === group}>
                <summary>
                  {group}
                  <ChevronDown size={14} />
                </summary>
                <div>
                  {peers
                    .filter((p) => p.group === group)
                    .map((p) => (
                      <a
                        key={p.id}
                        href={'#' + p.id}
                        aria-current={page.id === p.id ? 'page' : undefined}
                      >
                        {p.title}
                      </a>
                    ))}
                </div>
              </details>
            ))}
          </nav>
        </aside>
        <article ref={article}>
          <div className='eyebrow'>
            <span>{page.area}</span>
            <CopyButton
              label='复制本页'
              read={() => article.current?.innerText || ''}
            />
          </div>
          <h1>{page.heading}</h1>
          <p className='intro'>{page.intro}</p>
          {page.sections.map(([title, body], i) => (
            <section key={page.id + i} id={'part-' + i}>
              <h2>{title}</h2>
              <p>{body}</p>
              {(((page.id === 'home' || page.id === 'endpoints') && i === 0) ||
                (page.id === 'start' && i === 1)) && <Samples />}
              {((page.id === 'home' && i === 0) ||
                (page.id === 'endpoints' && i === 1)) && (
                <div className='table-wrap'>
                  <table>
                    <thead>
                      <tr>
                        {['协议', '请求路径', '认证头'].map((t) => (
                          <th key={t}>{t}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {protocols.map((p) => (
                        <tr key={p.name}>
                          <td>{p.name}</td>
                          <td>
                            <code>{p.path}</code>
                          </td>
                          <td>
                            <code>{p.auth}</code>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {page.id === 'home' && i === 1 && (
                <div className='next'>
                  {[pages[1], pages[6]].map((p) => (
                    <a key={p.id} href={'#' + p.id}>
                      {p.heading}
                      <ArrowRight size={15} />
                    </a>
                  ))}
                </div>
              )}
              {page.id === 'sdk' && i === 1 && (
                <div className='sample'>
                  <div className='tools'>
                    <strong>Python</strong>
                    <CopyButton label='复制代码' read={() => python} />
                  </div>
                  <pre>{python}</pre>
                </div>
              )}
            </section>
          ))}
        </article>
        <nav className='outline' aria-label='本页内容'>
          <strong>本页内容</strong>
          {page.sections.map(([title], i) => (
            <a
              key={title}
              href={'#' + page.id + '/' + i}
              aria-current={
                (section || '0') === String(i) ? 'location' : undefined
              }
            >
              {title}
            </a>
          ))}
        </nav>
      </main>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<Portal />)
