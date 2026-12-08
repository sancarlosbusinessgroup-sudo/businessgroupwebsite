// Member Recap choices (owner, 2026-12-08): visitors an admin leaves out, and the admin's own message at the bottom with
// download links to files uploaded to the website. Pure helpers, shared by the email, the preview and the admin page.

/** A visitor's key in `meeting_recap_options.hidden_visitors`: a guest request or a Zoom-only visitor. */
export const guestKey = (guestId: string) => `g:${guestId}`;
export const zoomKey = (participantId: string) => `z:${participantId}`;
export const isVisitorKey = (k: string) => /^[gz]:[0-9a-f-]{36}$/i.test(k);

/** The message split into paragraphs at blank lines (line breaks inside a paragraph are kept). */
export function messageParagraphs(message: string | null | undefined): string[] {
  return (message ?? '')
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

/** Where an uploaded file is downloaded from: a link on the website, so it works for visitors too. */
export const recapFileHref = (siteUrl: string, id: string) => `${siteUrl}/files/${id}`;

/** File types admins may upload for the recap, by extension (the browser's type is not always set for Office files). */
export const RECAP_FILE_TYPES: Record<string, { type: string; label: string }> = {
  pdf: { type: 'application/pdf', label: 'PDF' },
  doc: { type: 'application/msword', label: 'Word' },
  docx: { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', label: 'Word' },
  xls: { type: 'application/vnd.ms-excel', label: 'Excel' },
  xlsx: { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', label: 'Excel' },
  ppt: { type: 'application/vnd.ms-powerpoint', label: 'PowerPoint' },
  pptx: { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', label: 'PowerPoint' },
  jpg: { type: 'image/jpeg', label: 'Image' },
  jpeg: { type: 'image/jpeg', label: 'Image' },
  png: { type: 'image/png', label: 'Image' },
  txt: { type: 'text/plain', label: 'Text' },
};
export const RECAP_FILE_MAX_BYTES = 20 * 1024 * 1024;

export const fileExtension = (name: string) => name.toLowerCase().match(/\.([a-z0-9]{2,5})$/)?.[1] ?? '';

/** "Membership application (PDF)". */
export function fileLinkLabel(title: string, fileName: string): string {
  const kind = RECAP_FILE_TYPES[fileExtension(fileName)]?.label;
  return kind ? `${title} (${kind})` : title;
}

/** "240 KB", "1.4 MB". */
export function fileSize(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
