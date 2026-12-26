type SegmentsProps = {
  options: string[]
  index: number
  change: (index: number) => void
  label: string
}

export function Segments({ options, index, change, label }: SegmentsProps) {
  return (
    <div className='pills' role='group' aria-label={label}>
      {options.map((option, i) => (
        <button
          key={option}
          type='button'
          aria-pressed={index === i}
          onClick={() => change(i)}
        >
          {option}
        </button>
      ))}
    </div>
  )
}
