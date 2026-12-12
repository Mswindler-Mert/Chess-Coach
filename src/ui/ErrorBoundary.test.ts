import { describe, expect, it } from 'vitest'
import { ErrorBoundary } from './ErrorBoundary'

describe('ErrorBoundary', () => {
  it('switches to the error state for thrown errors and non-errors', () => {
    const boom = new Error('boom')
    expect(ErrorBoundary.getDerivedStateFromError(boom)).toEqual({ error: boom })
    const fromString = ErrorBoundary.getDerivedStateFromError('oops').error
    expect(fromString).toBeInstanceOf(Error)
    expect(fromString?.message).toBe('oops')
  })
})
