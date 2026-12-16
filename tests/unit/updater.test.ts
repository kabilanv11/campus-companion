import { describe, expect, it } from 'vitest'
import { buildNumber } from '@/native/updater'

describe('buildNumber', () => {
  it('reads release tags v<run number> and ignores anything else', () => {
    expect(buildNumber('v42')).toBe(42)
    expect(buildNumber('v1.2')).toBeNull()
    expect(buildNumber('latest')).toBeNull()
  })
})
