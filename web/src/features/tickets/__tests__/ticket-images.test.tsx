/*
Copyright (C) 2023-2026 QuantumNous
*/
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useRef } from 'react'
import { expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { ImageUploader, type TicketImageInput } from '../ticket-images'

vi.mock('@/lib/api', () => ({ api: { post: vi.fn() } }))

function Composer({
  images,
  onChange,
}: {
  images: string[]
  onChange: (images: string[]) => void
}) {
  const input = useRef<TicketImageInput>(null)
  return (
    <>
      <textarea onPaste={(event) => input.current?.paste(event)} />
      <ImageUploader
        ref={input}
        value={images}
        onChange={onChange}
        disabled={false}
        onUploadingChange={vi.fn()}
      />
    </>
  )
}

it('leaves normal text alone and appends a pasted screenshot only once per upload', async () => {
  const changed = vi.fn()
  vi.mocked(api.post).mockResolvedValue({
    data: { success: true, data: { url: '/screenshot.png' } },
  })
  render(<Composer images={['/first.png']} onChange={changed} />)
  const editor = screen.getByRole('textbox')
  expect(
    fireEvent.paste(editor, {
      clipboardData: { files: [], getData: () => 'hello' },
    })
  ).toBe(true)
  expect(api.post).not.toHaveBeenCalled()
  const image = new File(['image'], 'clip.png', { type: 'image/png' })
  const clipboardData = { files: [image] }
  expect(fireEvent.paste(editor, { clipboardData })).toBe(false)
  fireEvent.paste(editor, { clipboardData })
  await waitFor(() =>
    expect(changed).toHaveBeenCalledWith(['/first.png', '/screenshot.png'])
  )
  expect(api.post).toHaveBeenCalledTimes(1)
  expect(api.post).toHaveBeenCalledWith(
    '/api/ticket/upload',
    { filename: 'clip.png', image: 'data:image/png;base64,aW1hZ2U=' },
    expect.anything()
  )
})

it('enforces file type, size and the combined six-image limit before uploading', () => {
  vi.mocked(api.post).mockClear()
  const changed = vi.fn()
  const send = (...files: File[]) =>
    fireEvent.paste(screen.getByRole('textbox'), { clipboardData: { files } })
  render(<Composer images={['1', '2', '3', '4', '5']} onChange={changed} />)
  const image = new File(['ok'], 'one.jpg', { type: 'image/jpeg' })
  send(image, image)
  send(new File(['ignored'], 'invalid.svg', { type: 'image/svg+xml' }))
  send(
    new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'large.png', {
      type: 'image/png',
    })
  )
  expect(api.post).not.toHaveBeenCalled()
  expect(changed).not.toHaveBeenCalled()
})
