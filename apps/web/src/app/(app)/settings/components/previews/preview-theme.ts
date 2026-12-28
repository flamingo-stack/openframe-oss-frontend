/**
 * The two themes a preview can be drawn in, scoped to it so the page around keeps the app's own: `.ai-preview-theme`
 * (`globals.css`) plus the core library's scope class.
 */
export const PREVIEW_THEME_CLASSES = {
  dark: 'ai-preview-theme theme-dark',
  light: 'ai-preview-theme theme-light',
} as const;

/**
 * The theme the previews are shown in. Not a setting: the client picks the theme in the Fae app, so the previews show
 * the one Fae opens in until then.
 */
export const PREVIEW_THEME_CLASS = PREVIEW_THEME_CLASSES.dark;
