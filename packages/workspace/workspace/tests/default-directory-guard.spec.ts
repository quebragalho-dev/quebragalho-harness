/** Default-folder guard: system, ancestral, and protected directories never back the default Workspace. */
import { describe, expect, it } from 'vitest'
import {
  assertPermittedDefaultDirectory,
  MACOS_SYSTEM_DIRECTORIES,
  LINUX_SYSTEM_DIRECTORIES,
} from '../src/default-directory-guard.ts'

describe('assertPermittedDefaultDirectory', () => {
  it('allows the personal folder itself and ordinary subdirectories', () => {
    expect(() => { assertPermittedDefaultDirectory('/Users/a', '/Users/a', 'darwin') }).not.toThrow()
    expect(() => { assertPermittedDefaultDirectory('/Users/a/work', '/Users/a', 'darwin') }).not.toThrow()
    expect(() => { assertPermittedDefaultDirectory('C:\\Users\\a', 'C:\\Users\\a', 'win32') }).not.toThrow()
    expect(() => { assertPermittedDefaultDirectory('C:\\Users\\a\\work', 'C:\\Users\\a', 'win32') }).not.toThrow()
    expect(() => { assertPermittedDefaultDirectory('/opt/stuff', '/home/u', 'linux') }).not.toThrow()
    expect(() => { assertPermittedDefaultDirectory('/Applications', '/Users/a', 'darwin') }).not.toThrow()
    expect(() => { assertPermittedDefaultDirectory('/var/www', '/home/u', 'linux') }).not.toThrow()
    expect(() => { assertPermittedDefaultDirectory('/private/var/folders/xx', '/Users/a', 'darwin') }).not.toThrow()
    expect(() => { assertPermittedDefaultDirectory('/private/tmp/dsh-work', '/Users/a', 'darwin') }).not.toThrow()
  })

  it('rejects ancestors of denied directories', () => {
    expect(() => { assertPermittedDefaultDirectory('/private', '/Users/a', 'darwin') }).toThrow('ancestor')
    expect(() => { assertPermittedDefaultDirectory('/Library', '/Users/a', 'darwin') }).toThrow('system')
    expect(() => { assertPermittedDefaultDirectory('/home', '/home/u', 'linux') }).toThrow('personal folder')
    expect(() => { assertPermittedDefaultDirectory('/etc', '/home/u', 'linux') }).toThrow('system')
    expect(() => { assertPermittedDefaultDirectory('C:\\', 'C:\\Users\\a', 'win32') }).toThrow('filesystem root')
  })

  it('rejects /dev on macOS and /root on Linux', () => {
    expect(() => { assertPermittedDefaultDirectory('/dev', '/Users/a', 'darwin') }).toThrow('system')
    expect(() => { assertPermittedDefaultDirectory('/dev/null', '/Users/a', 'darwin') }).toThrow('system')
    expect(() => { assertPermittedDefaultDirectory('/root', '/home/u', 'linux') }).toThrow('system')
    expect(() => { assertPermittedDefaultDirectory('/root/.ssh', '/home/u', 'linux') }).toThrow('system')
  })

  it('rejects filesystem roots on every platform', () => {
    expect(() => { assertPermittedDefaultDirectory('/', '/Users/a', 'darwin') }).toThrow('filesystem root')
    expect(() => { assertPermittedDefaultDirectory('/', '/home/u', 'linux') }).toThrow('filesystem root')
    expect(() => { assertPermittedDefaultDirectory('C:\\', 'C:\\Users\\a', 'win32') }).toThrow('filesystem root')
    expect(() => { assertPermittedDefaultDirectory('D:\\', 'D:\\work', 'win32') }).toThrow('filesystem root')
  })

  it('rejects strict ancestors of the personal folder and matches case-insensitively on macOS and Windows', () => {
    expect(() => { assertPermittedDefaultDirectory('/Users', '/Users/a', 'darwin') }).toThrow('personal folder')
    expect(() => { assertPermittedDefaultDirectory('/USERS', '/Users/a', 'darwin') }).toThrow('personal folder')
    expect(() => { assertPermittedDefaultDirectory('/home', '/home/u', 'linux') }).toThrow('personal folder')
    expect(() => { assertPermittedDefaultDirectory('/HOME', '/home/u', 'linux') }).not.toThrow()
    expect(() => { assertPermittedDefaultDirectory('C:\\Users', 'C:\\Users\\a', 'win32') }).toThrow('personal folder')
    expect(() => { assertPermittedDefaultDirectory('c:\\users', 'C:\\Users\\a', 'win32') }).toThrow('personal folder')
  })

  it('rejects protected personal-folder directories and anything inside them', () => {
    for (const entry of ['.qg-code', '.ssh', '.aws', '.gnupg', '.config']) {
      expect(() => { assertPermittedDefaultDirectory(`/home/u/${entry}`, '/home/u', 'linux') })
        .toThrow('protected')
      expect(() => { assertPermittedDefaultDirectory(`/home/u/${entry}/nested`, '/home/u', 'linux') })
        .toThrow('protected')
    }
    expect(() => { assertPermittedDefaultDirectory('/Users/a/Library/Keychains', '/Users/a', 'darwin') })
      .toThrow('protected')
    expect(() => { assertPermittedDefaultDirectory('/Users/a/Library/Keychains/login.keychain-db', '/Users/a', 'darwin') })
      .toThrow('protected')
    expect(() => { assertPermittedDefaultDirectory('C:\\Users\\a\\.ssh', 'C:\\Users\\a', 'win32') })
      .toThrow('protected')
    expect(() => { assertPermittedDefaultDirectory('C:\\Users\\a\\.ssh\\config', 'C:\\Users\\a', 'win32') })
      .toThrow('protected')
  })

  it('rejects system directories of the running platform', () => {
    for (const dir of MACOS_SYSTEM_DIRECTORIES) {
      expect(() => { assertPermittedDefaultDirectory(dir, '/Users/a', 'darwin') }).toThrow('system')
    }
    for (const dir of LINUX_SYSTEM_DIRECTORIES) {
      expect(() => { assertPermittedDefaultDirectory(dir, '/home/u', 'linux') }).toThrow('system')
    }
    expect(() => { assertPermittedDefaultDirectory('/System/Library/x', '/Users/a', 'darwin') }).toThrow('system')
    expect(() => { assertPermittedDefaultDirectory('/proc/1', '/home/u', 'linux') }).toThrow('system')
    for (const dir of ['C:\\Windows', 'C:\\Windows\\System32', 'D:\\Program Files\\app', 'd:\\windows']) {
      expect(() => { assertPermittedDefaultDirectory(dir, 'C:\\Users\\a', 'win32') }).toThrow('system')
    }
  })
})
