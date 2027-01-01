interface ImportMeta {
  readonly hot?: {
    accept(callback: () => void): void;
    on(event: string, callback: () => void): void;
    off(event: string, callback: () => void): void;
  };
}
