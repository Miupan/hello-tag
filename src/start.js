// The word that starts a chat, and the one-tap link that fills it in.
// START is what the Linq challenge asks for; the note tells people they can send it as it is.

export const START_WORD = 'START';
export const START_TEXT = `${START_WORD} (send as is, no need to edit)`;

// sms: link that opens Messages with START_TEXT ready to send, or null without a valid E.164 number.
export function smsHref(phone) {
  return /^\+[1-9]\d{6,14}$/.test(phone ?? '') ? `sms:${phone}?&body=${encodeURIComponent(START_TEXT)}` : null;
}
