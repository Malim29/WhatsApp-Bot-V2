import { jidNormalizedUser } from "baileys";

// Stable id for access lists: LID when known, otherwise the phone JID. Groups pass through.
export async function userId(sock, jid) {
  jid = jidNormalizedUser(jid);
  if (jid.endsWith("@lid") || jid.endsWith("@g.us")) return jid;
  return (await sock.signalRepository.lidMapping.getLIDForPN(jid)) ?? jid;
}

// Phone number digits for a LID, when WhatsApp has told us the mapping.
export async function phoneOf(sock, jid) {
  if (!jid.endsWith("@lid")) return jid.split(/[:@]/)[0];
  return (await sock.signalRepository.lidMapping.getPNForLID(jid))?.split(/[:@]/)[0];
}
