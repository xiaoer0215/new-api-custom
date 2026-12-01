import {
  BookOpen,
  KeyRound,
  Terminal,
  ReceiptText,
  LifeBuoy,
  Copy,
  Check,
  Braces,
} from 'lucide-react'
import { useState } from 'react'
import { createRoot } from 'react-dom/client'

import { Button } from '@/components/ui/button'
import { copyToClipboard } from '@/lib/copy-to-clipboard'

import './style.css'

const sections = [
  { id: 'prepare', title: '准备密钥和模型', icon: KeyRound },
  { id: 'request', title: '发送第一次请求', icon: Terminal },
  { id: 'billing', title: '查看用量和费用', icon: ReceiptText },
  { id: 'errors', title: '排查常见错误', icon: LifeBuoy },
]

const samples = {
  cURL: [
    'curl "$API_BASE_URL/chat/completions" \\',
    '  -H "Authorization: Bearer $NEW_API_KEY" \\',
    '  -H "Content-Type: application/json" \\',
    '  -d "{\\"model\\":\\"$MODEL_ID\\",\\"messages\\":[{\\"role\\":\\"user\\",\\"content\\":\\"你好\\"}]}"',
  ].join('\n'),
  Python: [
    'import os, json, urllib.request',
    '',
    'body = {"model": os.environ["MODEL_ID"],',
    '        "messages": [{"role": "user", "content": "你好"}]}',
    'req = urllib.request.Request(',
    '    os.environ["API_BASE_URL"] + "/chat/completions",',
    '    data=json.dumps(body).encode(),',
    '    headers={"Authorization": "Bearer " + os.environ["NEW_API_KEY"],',
    '             "Content-Type": "application/json"},',
    ')',
    'with urllib.request.urlopen(req) as response:',
    '    print(json.load(response)["choices"][0]["message"]["content"])',
  ].join('\n'),
}

function Docs() {
  const [language, setLanguage] = useState<keyof typeof samples>('cURL')
  const [feedback, setFeedback] = useState('')
  return (
    <>
      <header className='border-b bg-white'>
        <div className='mx-auto flex max-w-6xl items-center gap-3 px-5 py-4'>
          <BookOpen className='text-rose-700' />
          <strong>开发者文档</strong>
          <span className='ml-auto text-xs text-slate-500'>中文预览稿</span>
        </div>
      </header>
      <main className='mx-auto grid max-w-6xl gap-8 px-5 py-7 md:grid-cols-[192px_minmax(0,1fr)] lg:gap-16'>
        <nav aria-label='文档目录' className='self-start md:sticky md:top-6'>
          <p className='mb-3 text-xs font-bold text-slate-500'>本文目录</p>
          <div className='grid grid-cols-2 gap-1 md:grid-cols-1'>
            {sections.map(({ id, title, icon: Icon }) => (
              <a
                key={id}
                className='flex items-center gap-2 rounded-md p-2 text-sm hover:bg-rose-50 hover:text-rose-800'
                href={'#' + id}
              >
                <Icon size={16} />
                {title}
              </a>
            ))}
          </div>
        </nav>
        <article className='max-w-3xl min-w-0'>
          <p className='mb-3 text-sm font-medium text-rose-700'>
            接入指南 / 快速开始
          </p>
          <h1 className='text-3xl font-bold tracking-tight sm:text-4xl'>
            发送你的第一个 API 请求
          </h1>
          <p className='mt-3 leading-7 text-slate-600'>
            使用支持 Chat Completions
            的模型发送一条消息，读取回复，再到控制台核对本次调用。
          </p>
          <section id='prepare'>
            <h2>准备密钥和模型</h2>
            <dl>
              {[
                [
                  'NEW_API_KEY',
                  '在控制台的「API 密钥」中创建密钥，选择可用分组，并将密钥保存为服务端环境变量。',
                ],
                [
                  'MODEL_ID',
                  '在模型目录中选择支持 /v1/chat/completions 的模型，确认密钥所属分组可用，复制模型 ID。',
                ],
                [
                  'API_BASE_URL',
                  '从模型详情的调用示例中取得本站 API 地址，保留末尾的 /v1，例如 https://api.example.com/v1。',
                ],
              ].map(([key, value]) => (
                <div
                  key={key}
                  className='grid gap-1 border-b border-slate-200 py-3 sm:grid-cols-[145px_1fr]'
                >
                  <dt>
                    <code>{key}</code>
                  </dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </section>
          <section id='request'>
            <h2>发送第一次请求</h2>
            <p>
              设置好以上三个环境变量后，在终端运行示例。cURL 命令使用 Bash
              语法，Python 示例仅使用标准库。
            </p>
            <div className='mt-4 overflow-hidden rounded-md bg-[#121a29] text-slate-100'>
              <div className='flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 p-2'>
                <div className='flex gap-1'>
                  {(['cURL', 'Python'] as const).map((value) => (
                    <Button
                      key={value}
                      variant='ghost'
                      aria-pressed={value === language}
                      className='hover:bg-slate-700 aria-pressed:bg-slate-700'
                      onClick={() => {
                        setLanguage(value)
                        setFeedback('')
                      }}
                    >
                      {value}
                    </Button>
                  ))}
                </div>
                <Button
                  variant='ghost'
                  className='hover:bg-slate-700'
                  onClick={async () =>
                    setFeedback(
                      (await copyToClipboard(samples[language]))
                        ? '已复制'
                        : '复制失败，请手动选中代码'
                    )
                  }
                >
                  {feedback === '已复制' ? <Check /> : <Copy />}
                  <span role='status'>{feedback || '复制代码'}</span>
                </Button>
              </div>
              <pre className='overflow-x-auto p-4 text-xs leading-6 text-sky-100 sm:text-sm'>
                {samples[language]}
              </pre>
            </div>
            <p className='mt-4 flex items-center gap-2 font-semibold'>
              <Braces size={16} />
              读取回复
            </p>
            <p>
              成功响应中的 <code>choices[0].message.content</code>{' '}
              是模型回复的正文。下方为响应节选示例。
            </p>
            <pre className='mt-2 overflow-x-auto rounded-md border bg-white p-3 text-xs'>
              {
                '{ "choices": [{ "message": { "role": "assistant", "content": "你好！" } }] }'
              }
            </pre>
          </section>
          <section id='billing'>
            <h2>查看用量和费用</h2>
            <p>
              进入控制台的「使用日志」，按刚刚调用的模型和时间找到记录。按 token
              计费的模型可对照输入、输出和缓存用量查看费用。按请求计费的模型请查看每次请求单价。模型详情可以切换分组比较价格，密钥所属分组在密钥设置中管理。
            </p>
          </section>
          <section id='errors'>
            <h2>排查常见错误</h2>
            {[
              [
                '401 · 身份验证失败',
                '检查密钥是否有效，以及 Authorization 请求头是否包含 Bearer 和完整密钥。',
              ],
              ['403 · 无权访问', '核对密钥的权限、模型限制与所属分组。'],
              [
                '429 · 请求受限',
                '先查看响应中的错误信息。遇到频率限制时降低并发并延迟重试，遇到配额限制时检查密钥额度和账户余额。',
              ],
            ].map(([title, body]) => (
              <details key={title} className='border-b border-slate-200 py-3'>
                <summary className='cursor-pointer font-medium'>
                  {title}
                </summary>
                <p className='mt-2'>{body}</p>
              </details>
            ))}
          </section>
        </article>
      </main>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<Docs />)
