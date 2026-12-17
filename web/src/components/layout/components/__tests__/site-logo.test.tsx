/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { HeaderLogo } from '../header-logo'
import { SiteLogo } from '../site-logo'

describe('SiteLogo', () => {
  it('falls back to the bundled logo and retries a replacement custom image', () => {
    const { rerender } = render(
      <SiteLogo src='/missing.png' alt='Logo' custom />
    )
    const image = screen.getByRole('img', { name: 'Logo' })
    fireEvent.error(image)
    expect(image).toHaveAttribute('src', '/logo.png')
    rerender(<SiteLogo src='/new.png' alt='Logo' custom />)
    expect(image).toHaveAttribute('src', '/new.png')
  })

  it.each(['white', 'transparent'] as const)(
    'crops %s margins from a custom logo and resets when its source changes',
    (background) => {
      const pixels = new Uint8ClampedArray(12 * 12 * 4)
      if (background === 'white') pixels.fill(255)
      for (let y = 4; y < 8; y++) {
        for (let x = 4; x < 8; x++) {
          pixels.set([0, 0, 0, 255], (y * 12 + x) * 4)
        }
      }
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
        drawImage: vi.fn(),
        getImageData: () => ({ data: pixels }),
      } as unknown as CanvasRenderingContext2D)
      vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(
        function (this: HTMLCanvasElement) {
          return `data:image/png;base64,${this.width}x${this.height}`
        }
      )

      const src = `/logo-${background}.png`
      const { rerender } = render(<SiteLogo src={src} alt='Logo' custom />)
      const image = screen.getByRole('img', { name: 'Logo' })
      Object.defineProperties(image, {
        naturalWidth: { value: 12 },
        naturalHeight: { value: 12 },
      })
      fireEvent.load(image)

      expect(image).toHaveAttribute('src', 'data:image/png;base64,8x8')
      rerender(<SiteLogo src='/replacement.png' alt='Logo' custom />)
      expect(image).toHaveAttribute('src', '/replacement.png')
    }
  )

  it('keeps an external logo visible when canvas access is blocked', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: vi.fn(),
      getImageData: () => {
        throw new DOMException('Tainted canvas', 'SecurityError')
      },
    } as unknown as CanvasRenderingContext2D)
    render(<SiteLogo src='https://example.test/logo.png' alt='Logo' custom />)
    const image = screen.getByRole('img', { name: 'Logo' })
    Object.defineProperties(image, {
      naturalWidth: { value: 12 },
      naturalHeight: { value: 12 },
    })
    fireEvent.load(image)
    expect(image).toHaveAttribute('src', 'https://example.test/logo.png')
    expect(image).toBeVisible()
  })

  it('displays the default emblem with its original outline and source', () => {
    const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
    render(<HeaderLogo src='/logo.png' loading={false} logoLoaded />)
    const image = screen.getByRole('img', { name: 'logo' })
    fireEvent.load(image)
    expect(image).toHaveAttribute('src', '/logo.png')
    expect(image).not.toHaveClass('rounded-full')
    expect(image).toHaveClass('object-contain')
    expect(canvas).not.toHaveBeenCalled()
  })
})
