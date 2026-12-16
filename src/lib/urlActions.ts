// Which ?action= and ?view= values the app understands. Home-screen shortcuts must only use these.
export const URL_ACTIONS = ['task', 'expense', 'income', 'asset', 'sub', 'quick'] as const
export const URL_VIEWS = ['today'] as const
/** Where a sign-in screen parks the link the app was opened with. */
export const PENDING_URL_KEY = 'remember.pendingUrl'
