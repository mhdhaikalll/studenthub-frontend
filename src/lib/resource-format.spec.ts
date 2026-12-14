import { describe, expect, it } from 'vitest'
import { fileExtension, fileTypeSpec, formatFileSize, sizeShare } from '@/lib/resource-format'
import { RESOURCE_LIMITS } from '@/lib/resources-api'

describe('formatFileSize', () => {
  it('formats KB and MB with one decimal', () => {
    expect(formatFileSize(512)).toBe('0.5 KB')
    expect(formatFileSize(2048)).toBe('2.0 KB')
    expect(formatFileSize(204_800)).toBe('200.0 KB')
    expect(formatFileSize(5 * 1024 * 1024)).toBe('5.0 MB')
  })

  it('never renders a negative or non-numeric size', () => {
    expect(formatFileSize(-1)).toBe('—')
    expect(formatFileSize(Number.NaN)).toBe('—')
  })
})

describe('sizeShare', () => {
  it('reads against the 20 MB ceiling', () => {
    expect(sizeShare(RESOURCE_LIMITS.fileMaxBytes, RESOURCE_LIMITS.fileMaxBytes)).toBe(100)
    expect(sizeShare(0, RESOURCE_LIMITS.fileMaxBytes)).toBe(0)
    expect(sizeShare(RESOURCE_LIMITS.fileMaxBytes * 2, RESOURCE_LIMITS.fileMaxBytes)).toBe(100)
  })
})

describe('fileExtension', () => {
  it('reads the real extension and falls back to the stored type', () => {
    expect(fileExtension('CSC584 week 6.pdf', 'docx')).toBe('pdf')
    expect(fileExtension('weird', 'docx')).toBe('docx')
    expect(fileExtension('a.b.PPTX', 'pdf')).toBe('pptx')
  })
})

describe('fileTypeSpec', () => {
  it('names each supported type in a student’s words', () => {
    expect(fileTypeSpec('pdf').label).toBe('PDF')
    expect(fileTypeSpec('csv').label).toBe('CSV')
  })

  it('degrades safely for an unexpected type', () => {
    expect(fileTypeSpec('exe').label).toBe('EXE')
  })
})
