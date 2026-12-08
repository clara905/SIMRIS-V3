import { api, getApiErrorMessage } from '@/lib/api'
import { toast } from 'sonner'

/**
 * Mengunduh berkas terproteksi via Axios dengan header Authorization: Bearer <token>.
 * Membaca nama berkas dari header Content-Disposition atau menggunakan fallbackName.
 */
export async function downloadAuthenticatedFile(
  url: string,
  fallbackName: string = 'dokumen_simris.pdf'
): Promise<void> {
  const toastId = toast.loading('Mengunduh berkas...')
  try {
    const response = await api.get(url, {
      responseType: 'blob',
    })

    // Ekstrak nama file dari Content-Disposition header jika ada
    let filename = fallbackName
    const disposition = response.headers['content-disposition']
    if (disposition && typeof disposition === 'string') {
      const match = disposition.match(/filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/)
      if (match && match[1]) {
        filename = match[1].replace(/['"]/g, '')
      }
    }

    // Buat Blob URL dan trigger download browser
    const contentType =
      typeof response.headers['content-type'] === 'string'
        ? response.headers['content-type']
        : 'application/octet-stream'

    const blob = new Blob([response.data], {
      type: contentType,
    })
    const downloadUrl = window.URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = downloadUrl
    link.setAttribute('download', filename)
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.URL.revokeObjectURL(downloadUrl)

    toast.success('Berkas berhasil diunduh.', { id: toastId })
  } catch (error: any) {
    console.error('Download error:', error)

    let errorMessage = 'Gagal mengunduh berkas. Pastikan Anda memiliki hak akses dokumen.'
    const blobData = error?.response?.data

    if (blobData instanceof Blob) {
      try {
        const text = await blobData.text()
        const parsed = JSON.parse(text)
        if (parsed?.message && typeof parsed.message === 'string') {
          errorMessage = parsed.message
        }
      } catch {
        // Gunakan pesan fallback jika blob bukan JSON
      }
    } else {
      errorMessage = getApiErrorMessage(error, errorMessage)
    }

    toast.error(errorMessage, { id: toastId })
  }
}
