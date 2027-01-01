interface ImportMetaEnv {
  readonly DEV: boolean;
  readonly VITE_PRODUCT_NAME?: string;
  readonly VITE_LOGO_URL?: string;
  readonly VITE_DOMAIN?: string;
  readonly VITE_STUDIO_URL?: string;
  readonly VITE_SITE_URL?: string;
  readonly VITE_DOCS_URL?: string;
  readonly VITE_ROOMS_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
