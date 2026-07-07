/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_DRIVE_ENABLED?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
