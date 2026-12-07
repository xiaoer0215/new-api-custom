import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { expect, it, vi } from 'vitest'

import {
  EditableChannelName,
  RenameChannelDialog,
} from '../editable-channel-name'

function ChannelRow({ onSave }: { onSave: (name: string) => Promise<void> }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <EditableChannelName name='Original' onEdit={() => setOpen(true)} />
      {open && (
        <RenameChannelDialog
          name='Original'
          onClose={() => setOpen(false)}
          onSave={onSave}
        />
      )}
    </>
  )
}

it('opens the name on double click and submits the trimmed draft with Enter', async () => {
  const user = userEvent.setup()
  const save = vi.fn().mockResolvedValue(undefined)
  render(<ChannelRow onSave={save} />)
  await user.dblClick(screen.getByRole('button', { name: 'Original' }))
  const input = screen.getByRole('textbox', { name: 'Channel name' })
  expect(input).toHaveValue('Original')
  await user.clear(input)
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  await user.type(input, '  Updated  {Enter}')
  expect(save).toHaveBeenCalledExactlyOnceWith('Updated')
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  )
})

it('keeps a failed draft editable and discards it on Escape', async () => {
  const user = userEvent.setup()
  const save = vi.fn().mockRejectedValue(new Error('Save failed'))
  render(<ChannelRow onSave={save} />)
  const trigger = screen.getByRole('button', { name: 'Original' })
  trigger.focus()
  await user.keyboard('{Enter}')
  const input = screen.getByRole('textbox')
  await user.clear(input)
  await user.type(input, 'Draft{Enter}')
  expect(await screen.findByRole('alert')).toHaveTextContent('Save failed')
  expect(input).toHaveValue('Draft')
  await user.keyboard('{Escape}')
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  )
  await user.dblClick(trigger)
  expect(screen.getByRole('textbox')).toHaveValue('Original')
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(save).toHaveBeenCalledTimes(1)
})
