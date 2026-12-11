/** 触发浏览器下载一个 Blob */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename

  // 必须先挂到 DOM 再 click。只在内存里创建的 <a> 在部分浏览器里点了没反应。
  document.body.appendChild(a)
  a.click()
  a.remove()

  // 不要同步 revoke：浏览器启动下载是异步的，过早回收会和下载抢时序，
  // 表现为"偶尔下载不下来"这种很难复现的 bug。
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** 拼一个带时间戳、不含非法字符的文件名 */
export function buildFileName(baseName: string): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
  const safe = baseName.replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 40) || 'photo'
  return `${safe}_圣诞帽_${stamp}.png`
}
