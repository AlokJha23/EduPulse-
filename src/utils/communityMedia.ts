import { CommunityAttachment, CommunityAttachmentType } from '../types';
import { readImageFileAsDataUrl } from './imageUpload';

export const COMMUNITY_MAX_FILE_BYTES = 5 * 1024 * 1024; // 5MB offline-friendly cap

export function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function detectCommunityAttachmentType(fileName: string, mimeType = ''): CommunityAttachmentType {
  const name = (fileName || '').toLowerCase();
  const mime = (mimeType || '').toLowerCase();

  if (mime.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg|bmp|ico|avif|jfif)$/i.test(name)) {
    return 'image';
  }
  if (mime === 'application/pdf' || /\.pdf$/i.test(name)) {
    return 'pdf';
  }
  if (
    mime.includes('wordprocessingml') ||
    mime === 'application/msword' ||
    /\.(docx?|rtf|odt)$/i.test(name)
  ) {
    return 'doc';
  }
  if (
    mime.includes('presentationml') ||
    mime === 'application/vnd.ms-powerpoint' ||
    /\.(pptx?|odp|key)$/i.test(name)
  ) {
    return 'slides';
  }
  if (
    mime.includes('spreadsheetml') ||
    mime === 'application/vnd.ms-excel' ||
    mime === 'text/csv' ||
    /\.(xlsx?|csv|ods|tsv)$/i.test(name)
  ) {
    return 'spreadsheet';
  }
  if (mime.startsWith('audio/') || /\.(mp3|wav|m4a|ogg|aac|flac)$/i.test(name)) {
    return 'audio';
  }
  if (mime.startsWith('text/') || /\.(txt|md|json|xml|html|py|js|ts|java|cpp|c)$/i.test(name)) {
    return 'text';
  }
  return 'other';
}

export async function readCommunityAttachmentFile(file: File): Promise<CommunityAttachment> {
  const type = detectCommunityAttachmentType(file.name, file.type);

  if (type === 'image') {
    const dataUrl = await readImageFileAsDataUrl(file, 1280);
    return {
      id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      type: 'image',
      name: file.name,
      mime_type: file.type || 'image/png',
      size: formatBytes(file.size),
      size_bytes: file.size,
      dataUrl,
    };
  }

  if (file.size > COMMUNITY_MAX_FILE_BYTES) {
    throw new Error(`"${file.name}" exceeds the 5 MB offline-safe limit. Please choose a smaller file.`);
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Unable to read "${file.name}".`));
    reader.readAsDataURL(file);
  });

  return {
    id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    type,
    name: file.name,
    mime_type: file.type || 'application/octet-stream',
    size: formatBytes(file.size),
    size_bytes: file.size,
    dataUrl,
  };
}

export function downloadCommunityAttachment(att: CommunityAttachment): void {
  const source = att.dataUrl || att.url;
  if (!source) return;

  const anchor = document.createElement('a');
  anchor.href = source;
  anchor.download = att.name || 'study-resource';
  anchor.rel = 'noopener noreferrer';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

export function getAttachmentTypeLabel(type: CommunityAttachmentType): string {
  switch (type) {
    case 'image':
      return 'Photo';
    case 'pdf':
      return 'PDF';
    case 'doc':
      return 'Document';
    case 'slides':
      return 'Slides';
    case 'spreadsheet':
      return 'Sheet / CSV';
    case 'audio':
      return 'Voice / Audio';
    case 'text':
      return 'Notes Text';
    case 'link':
      return 'Web Link';
    default:
      return 'File';
  }
}
