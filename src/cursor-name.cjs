// Cursor now ships as Grok Build. Only display text changes: source ids, persisted
// keys, endpoints and Cursor's local files keep their original names.
const GROK_BUILD = 'Grok Build';
const CURSOR = 'Cursor';
const DISPLAY_FIELDS = ['title', 'organization', 'description', 'error', 'sourceLabel', 'connectionNote', 'allowanceNote', 'creditNote', 'coverage'];
const WORD = /\bCursor\b/g;

const normalizeCursorRename = value => value !== false;
const cursorName = settings => normalizeCursorRename(settings?.cursorAsGrokBuild) ? GROK_BUILD : CURSOR;
const renameText = (text, name) => typeof text === 'string' && name !== CURSOR ? text.replace(WORD, name) : text;
function renameCard(card, name) {
  if (!card || card.id !== 'cursor' || name === CURSOR) return card;
  const next = { ...card };
  for (const field of DISPLAY_FIELDS) if (typeof next[field] === 'string') next[field] = renameText(next[field], name);
  return next;
}

module.exports = { GROK_BUILD, CURSOR, normalizeCursorRename, cursorName, renameText, renameCard };
