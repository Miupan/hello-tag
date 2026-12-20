// The word that starts a chat, and the one-tap link that fills it in.
// START is what the Linq challenge asks for; the note tells people they can send it as it is.

export const START_WORD = 'START';
export const START_TEXT = `${START_WORD} (send as is, no need to edit)`;

// "+16502898097" -> "+1 (650) 289-8097"; other countries stay as they are.
export function prettyPhone(e164) {
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(e164 ?? '');
  return m ? `+1 (${m[1]}) ${m[2]}-${m[3]}` : e164;
}

// sms: link that opens Messages with START_TEXT ready to send, or null without a valid E.164 number.
export function smsHref(phone) {
  return /^\+[1-9]\d{6,14}$/.test(phone ?? '') ? `sms:${phone}?&body=${encodeURIComponent(START_TEXT)}` : null;
}
