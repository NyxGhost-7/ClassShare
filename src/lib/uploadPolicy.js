
export const UPLOAD_POLICY = {
  documents: {
    extensions: [
      "pdf", "docx", "pptx",
      "xlsx", "txt", "md"
    ],
    maxSize: 100 * 1024 * 1024
  },

  archives: {
    extensions: ["zip", "tar", "gz", "7z"],
    maxSize: 100 * 1024 * 1024,
    maxEntries: 1000,
    maxExpandedSize: 500 * 1024 * 1024
  },

  images: {
    extensions: ["png", "jpg", "jpeg", "webp"],
    maxSize: 20 * 1024 * 1024
  },

  videos: {
    extensions: ["mp4", "webm", "mov"],
    maxSize: 100 * 1024 * 1024
  },

  audio: {
    extensions: ["mp3", "wav", "m4a"],
    maxSize: 50 * 1024 * 1024
  },

  maxFilesPerRequest: 10
};
