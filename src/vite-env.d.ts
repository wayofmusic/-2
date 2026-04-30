/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_APP_NAME?: string;
  readonly VITE_APP_DESCRIPTION?: string;
  readonly VITE_APP_NAME_EN?: string;
  readonly VITE_HOST?: string;
  readonly VITE_PORT?: string;
  readonly VITE_PREVIEW_PORT?: string;
  readonly VITE_ALLOWED_HOSTS?: string;
  readonly VITE_BASE_PATH?: string;
  readonly VITE_SOURCEMAP?: string;
  readonly DISABLE_HMR?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
