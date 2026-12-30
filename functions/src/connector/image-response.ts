// Only connector code can construct an image response. Customer text and arbitrary
// Firestore objects must not be interpreted as MCP content blocks.
export class AttachmentPreview {
  readonly details: Record<string,unknown>;
  readonly data: string;
  readonly mimeType: 'image/jpeg' | 'image/png';
  constructor(details: Record<string,unknown>, data: string, mimeType: 'image/jpeg' | 'image/png' = 'image/jpeg') {
    this.details = details;
    this.data = data;
    this.mimeType = mimeType;
  }
}
